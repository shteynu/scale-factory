import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openRetrieval } from '../retrieval/interface.mjs';
import { rightsGuardRole } from '../pipeline/rights-guard.mjs';
import { compareSetToBaseline, gradeSet } from './graders.mjs';

/**
 * Runs or grades the role evaluation sets in `evals/roles/<role>/`
 * (agent-evals). Code roles (the rights guard) run live on each case.
 * Agent roles are run outside this script, by a session that gives each case
 * to the role's assigned model and stores the output in
 * `evals/roles/<role>/runs/<run-id>/<case id>.json`; this script grades
 * them. A baseline (`baseline.json`) records the graded run, its model and
 * date; the gate is a drop from it.
 *
 *   node services/evals/run-evals.mjs <role> [run-id] [--record]
 */

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const rolesDir = path.join(root, 'evals', 'roles');

// The baselines were recorded on the stub, so the evaluations run on it
// whatever SCALE_FACTORY_RETRIEVAL names; after a swap, the baselines are
// recorded again on the new implementation (ADR-002, open questions).
export function context() {
  const retrieval = openRetrieval({ dir: path.join(root, 'corpus') });
  return { retrieval, comparisonFile: path.join(root, 'corpus', 'comparison', 'comparison-set.json') };
}

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

/** Runs the code rights guard on every case of its set into `runDir`. */
export async function runRightsGuard(set, runDir, ctx) {
  fs.mkdirSync(runDir, { recursive: true });
  const role = rightsGuardRole({ retrieval: ctx.retrieval, comparisonFile: ctx.comparisonFile, at: () => '2026-11-26T12:00:00Z' });
  for (const c of set.cases) {
    const packet = { id: `packet-${c.id}`, version: 1, content: { construct_spec: { id: 'spec-eval', version: 1 }, items: c.input.items.map((i) => ({ ...i, facet: 'emotional', response_type: 'frequency', keying: 'positive' })) } };
    const [out] = await role({ inputs: [packet] });
    fs.writeFileSync(path.join(runDir, `${c.id}.json`), `${JSON.stringify(out, null, 2)}\n`);
  }
}

export async function evaluate(roleName, runId, ctx = context()) {
  const set = readJson(path.join(rolesDir, roleName, 'set.json'));
  const runDir = path.join(rolesDir, roleName, 'runs', runId);
  if (roleName === 'scale-ip-guard') await runRightsGuard(set, runDir, ctx);
  return gradeSet(set, runDir, ctx);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [roleName, runId = 'live', flag] = process.argv.slice(2);
  const result = await evaluate(roleName, runId);
  const baselineFile = path.join(rolesDir, roleName, 'baseline.json');
  if (flag === '--record') {
    const meta = fs.existsSync(path.join(rolesDir, roleName, 'runs', runId, 'run.json')) ? readJson(path.join(rolesDir, roleName, 'runs', runId, 'run.json')) : {};
    fs.writeFileSync(baselineFile, `${JSON.stringify({ ...meta, run: runId, recorded_at: new Date().toISOString().slice(0, 10), ...result }, null, 2)}\n`);
  }
  const gate = fs.existsSync(baselineFile) ? compareSetToBaseline(result, readJson(baselineFile)) : { ok: true, failures: ['no baseline'] };
  console.log(JSON.stringify({ ...result, gate }, null, 2));
}
