import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCoordinator } from '../pipeline/coordinator.mjs';
import { analyze } from './analyze.mjs';
import { generate, trueIntercept } from './synthetic.mjs';

/**
 * The phase-5 check (a): generate synthetic data from a stated model, run the
 * analysis, and store the model, the criteria and the output through a
 * coordinator intake in `runs/synthetic-<construct>/store/`. The dataset
 * itself is not stored: it is regenerated exactly from the model and seed.
 *
 *   node services/analysis/run-synthetic.mjs [model.json] [--k <test value>]
 */

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const AT = '2026-11-26T15:00:00Z';
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

export const defaultModel = () => readJson(path.join(root, 'services/analysis/models/supervisor-support-1.json'));
export const testCriteria = () => readJson(path.join(root, 'services/analysis/criteria/test-only.json'));

/**
 * The known answer, derived from the model alone: the items whose true
 * loading is below the criteria's minimum, and per grouping the items whose
 * true intercept (averaged over the groups that form each comparison group,
 * weighted by size) differs between comparison groups.
 */
export function knownAnswer(modelFile, criteria) {
  const m = modelFile.content;
  const weak = m.items.filter((i) => i.loading < criteria.content.thresholds.min_std_loading).map((i) => i.id).sort();
  const differing = (partition) => m.items.filter((item) => {
    const means = Object.values(partition).map((groups) => {
      const n = groups.reduce((s, g) => s + g.n, 0);
      return groups.reduce((s, g) => s + (g.n / n) * trueIntercept(modelFile, item, g), 0);
    });
    return Math.max(...means) - Math.min(...means) > 1e-9;
  }).map((i) => i.id).sort();
  const byLanguage = {};
  for (const g of m.groups) (byLanguage[g.language] ??= []).push(g);
  const answer = { weak, non_invariant: { languages: differing(byLanguage) } };
  for (const [lang, groups] of Object.entries(byLanguage)) {
    const forms = {};
    for (const g of groups) if (g.supervisor_form) (forms[g.supervisor_form] ??= []).push(g);
    if (Object.keys(forms).length >= 2) answer.non_invariant[`supervisor_form_${lang}`] = differing(forms);
  }
  return answer;
}

export function runSynthetic(modelFile = defaultModel(), { criteria = testCriteria(), k = 10, store } = {}) {
  const dataset = generate(modelFile, { at: AT });
  const output = analyze(dataset, criteria, { k: { value: k, basis: 'test-value' }, at: AT });
  if (store) {
    const coordinator = createCoordinator({ dir: store, definition: { name: 'analysis.1', transitions: [], steps: {} }, clock: () => AT });
    for (const file of [modelFile, criteria, output]) coordinator.intake(file);
  }
  return { dataset, output };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const kAt = args.indexOf('--k');
  const k = kAt >= 0 ? Number(args[kAt + 1]) : 10;
  const modelPath = args.find((a, i) => !a.startsWith('--') && i !== kAt + 1);
  const modelFile = modelPath ? readJson(modelPath) : defaultModel();
  const construct = modelFile.content.construct_spec.id.replace(/^spec-/, '');
  const store = path.join(root, 'runs', `synthetic-${construct}`, 'store');
  const { output } = runSynthetic(modelFile, { k, store });
  const c = output.content;
  console.log(JSON.stringify({
    stored: `${output.id}@${output.version}`,
    known_answer: knownAnswer(modelFile, testCriteria()),
    failing_items: c.criteria_results.failing_items,
    invariance: Object.fromEntries(Object.entries(c.invariance).map(([key, v]) => [key, v.skipped ? 'skipped' : { level: v.level, non_invariant: v.non_invariant.map((x) => `${x.item} (${x.parameter})`) }])),
    escalation_signals: c.escalation_signals,
  }, null, 2));
}
