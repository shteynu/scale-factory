import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSchemas, validateFile } from '../pipeline/schemas.mjs';
import { analyze } from './analyze.mjs';
import { decidedMinimumGroupSize, suppressCrossTab, suppressTable } from './suppress.mjs';
import { generate, trueOmega } from './synthetic.mjs';
import { AT, defaultModel, knownAnswer, root, runSynthetic, testCriteria } from './run-synthetic.mjs';
import { chiSquareSurvival, spdInverse, symmetricEigen } from './numeric.mjs';

/**
 * Phase 5 check (a): the analysis, run on synthetic data with a known answer,
 * recovers that answer (psychometric-analysis, Testing the analysis).
 *
 * Tolerances (stated before the run; the estimator is ML on 1-5 scores, which
 * attenuates loadings by the categorization, ADR-003):
 *   standardized loadings (partial-scalar model across languages): within 0.10 of the true latent loadings;
 *   factor correlations (pooled CFA): within 0.10 of the true ones;
 *   omega per facet (pooled CFA): within 0.07 of the true latent omega;
 *   flagged items: exactly the known answer, per criterion and per grouping.
 */

const schemas = loadSchemas();
const model = defaultModel();
const criteria = testCriteria();
const answer = knownAnswer(model, criteria);
const { dataset, output } = runSynthetic(model, { k: 10 });
const c = output.content;

test('analysis: the model, the criteria, the dataset and the output match their schemas', () => {
  for (const f of [model, criteria, dataset, output]) assert.deepEqual(validateFile(f, schemas), [], f.id);
});

test('analysis: the known answer is what the model plants', () => {
  assert.deepEqual(answer.weak, ['syn-informational-4']);
  assert.deepEqual(answer.non_invariant.languages, ['syn-emotional-3', 'syn-instrumental-2']);
  assert.deepEqual(answer.non_invariant.supervisor_form_he, ['syn-emotional-3']);
});

test('analysis: the weak item fails loading and item-total, and only the planted items fail', () => {
  const by = (criterion) => c.criteria_results.failures.filter((f) => f.criterion === criterion).map((f) => f.item).sort();
  assert.deepEqual(by('min_std_loading'), answer.weak);
  assert.deepEqual(by('min_item_total'), answer.weak);
  const planted = [...new Set([...answer.weak, ...Object.values(answer.non_invariant).flat()])].sort();
  assert.deepEqual(c.criteria_results.failing_items, planted);
});

test('analysis: the non-invariant items are located across languages and across the supervisor-gender versions', () => {
  for (const [grouping, items] of Object.entries(answer.non_invariant)) {
    const inv = c.invariance[grouping];
    assert.ok(inv && !inv.skipped, grouping);
    assert.deepEqual(inv.non_invariant.map((x) => x.item).sort(), items, grouping);
    assert.ok(inv.non_invariant.every((x) => x.parameter === 'intercept'), grouping);
    assert.equal(inv.steps.metric.holds, true, `${grouping}: metric holds (no loading was planted)`);
    assert.equal(inv.steps.scalar.holds, false, `${grouping}: full scalar fails`);
    assert.equal(inv.level, 'partial_scalar', grouping);
    assert.equal(inv.scores_comparable, true);
  }
});

test('analysis: loadings, factor correlations and omega are recovered within the stated tolerances', () => {
  const loadings = c.invariance.languages.partial_scalar_standardized_loadings;
  for (const item of model.content.items) assert.ok(Math.abs(loadings[item.id] - item.loading) <= 0.10, `${item.id}: ${loadings[item.id]} vs ${item.loading}`);
  for (const [pair, truth] of Object.entries(model.content.factor_correlations)) {
    assert.ok(Math.abs(c.cfa.pooled.factor_correlations[pair] - truth) <= 0.10, `${pair}: ${c.cfa.pooled.factor_correlations[pair]} vs ${truth}`);
  }
  for (const f of model.content.facets) {
    const truth = trueOmega(model, f.id);
    assert.ok(Math.abs(c.cfa.pooled.omega[f.id] - truth) <= 0.07, `${f.id}: omega ${c.cfa.pooled.omega[f.id]} vs ${truth}`);
  }
});

test('analysis: the four extracted factors map one-to-one onto the four facets, and the CFA fits within the guides', () => {
  assert.deepEqual([...c.efa.factor_facets].sort(), model.content.facets.map((f) => f.id).sort());
  assert.deepEqual(c.efa.items_off_their_facet, []);
  assert.ok(Object.values(c.criteria_results.fit_guides).every((g) => g.within));
  assert.equal(c.escalation_signals.structure_differs_from_specification, false);
  assert.deepEqual(c.escalation_signals.sample_short, []);
});

test('analysis: synthetic output says so, and calls nothing pilot data', () => {
  assert.equal(c.data.kind, 'synthetic');
  assert.match(c.data.statement, /Not pilot data/);
  assert.equal(c.minimum_group_size.basis, 'test-value');
  assert.match(c.minimum_group_size.note, /dq-006/);
  assert.equal(output.provisional, true);
  const text = JSON.stringify(output);
  assert.doesNotMatch(text.replace(/Not pilot data/g, ''), /pilot data/i);
  // No respondent record leaves the analysis.
  assert.doesNotMatch(text, /"r-\d+"/);
});

test('analysis: the same model and seed give the same output', () => {
  const again = runSynthetic(model, { k: 10 }).output;
  assert.equal(JSON.stringify(again), JSON.stringify(output));
});

test('analysis: a small group is suppressed with its complement, and its size is not shown', () => {
  const cells = Object.fromEntries(c.group_counts.language_by_role.cells.map((x) => [x.id, x]));
  assert.equal(cells['he|other'].suppressed, true);
  assert.equal(cells['he|other'].n, undefined);
  const heHidden = Object.values(cells).filter((x) => x.id.startsWith('he|') && x.id !== 'he|*' && x.suppressed);
  assert.ok(heHidden.length >= 2, 'a second Hebrew cell is hidden so the first cannot be recovered from the row total');
  assert.doesNotMatch(JSON.stringify(c.group_counts), /"n":6\b/);
  // At k = 5 the same group of 6 is shown.
  const counts = {};
  for (const r of dataset.content.respondents) (counts[r.language] ??= {})[r.role] = (counts[r.language][r.role] ?? 0) + 1;
  const at5 = suppressCrossTab(counts, 5).cells.find((x) => x.id === 'he|other');
  assert.equal(at5.n, 6);
});

test('suppression: no hidden cell can be recovered from any visible total', () => {
  const counts = { a: { x: 3, y: 40, z: 50 }, b: { x: 30, y: 2, z: 60 }, c: { x: 25, y: 35, z: 45 } };
  for (const k of [5, 10]) {
    const t = suppressCrossTab(counts, k);
    const v = Object.fromEntries(t.cells.map((x) => [x.id, x]));
    const lines = [...t.rows.map((r) => [`${r}|*`, t.columns.map((col) => `${r}|${col}`)]), ...t.columns.map((col) => [`*|${col}`, t.rows.map((r) => `${r}|${col}`)]), ['*|*', t.rows.map((r) => `${r}|*`)]];
    for (const [total, parts] of lines) {
      const hidden = parts.filter((p) => v[p].suppressed).length + (v[total].suppressed ? 1 : 0);
      assert.notEqual(hidden, 1, `k=${k}: ${total} exposes one hidden value`);
    }
    assert.equal(v['a|x'].suppressed, true);
  }
  assert.throws(() => suppressTable({ cells: [{ id: 'a', n: 3 }] }, undefined), /minimum group size/);
});

test('refusals: persona reports, pilot data without dq-006 decided, pilot data with test-only criteria', () => {
  const k = { value: 10, basis: 'test-value' };
  assert.throws(() => analyze({ schema: 'persona-report@1', content: {} }, criteria, { k, at: AT }), /not a dataset/);
  const pilot = { ...dataset, content: { ...dataset.content, kind: 'pilot' } };
  assert.throws(() => analyze(pilot, { ...criteria, status: 'fixed' }, { k, at: AT }), /dq-006/);
  assert.throws(() => analyze(pilot, criteria, { k: { value: 10, basis: 'decision', decision: 'dl-999' }, at: AT }), /criteria the owner fixed/);
  assert.throws(() => analyze(dataset, criteria, { k: { value: 10, basis: 'guess' }, at: AT }), /unknown basis/);
  assert.throws(() => analyze(dataset, criteria, { at: AT }), /minimum group size is required/);
});

test('minimum group size: read only from the owner\'s decision on dq-006; waiting in this repository', () => {
  assert.deepEqual(decidedMinimumGroupSize(path.join(root, 'decisions/log.yaml')), { k: null, waiting: 'dq-006' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k-'));
  const log = path.join(dir, 'log.yaml');
  fs.writeFileSync(log, '- id: dl-100\n  queue_entry: dq-006\n  decided_by: owner\n  option: k10 (10 people)\n');
  assert.deepEqual(decidedMinimumGroupSize(log), { k: 10, decision: 'dl-100' });
  fs.writeFileSync(log, '- id: dl-100\n  queue_entry: dq-006\n  decided_by: agent\n  option: 5\n');
  assert.deepEqual(decidedMinimumGroupSize(log), { k: null, waiting: 'dq-006' });
  fs.writeFileSync(log, '- id: dl-100\n  queue_entry: dq-006\n  decided_by: owner\n  option: 5 or 10\n');
  assert.throws(() => decidedMinimumGroupSize(log), /does not state one group size/);
});

test('generator: the dataset follows the model (sizes, forms, roles, not-needed only where offered)', () => {
  const r = dataset.content.respondents;
  assert.equal(r.length, model.content.groups.reduce((s, g) => s + g.n, 0));
  assert.equal(r.filter((x) => x.language === 'he' && x.role === 'other').length, 6);
  assert.ok(r.filter((x) => x.language !== 'he').every((x) => x.supervisor_form === null));
  const appreciation = dataset.content.items.map((it, i) => (it.facet === 'appreciation' ? i : -1)).filter((i) => i >= 0);
  assert.ok(r.every((x) => appreciation.every((i) => x.answers[i] !== 'nn')));
  assert.notEqual(JSON.stringify(generate({ ...model, content: { ...model.content, seed: 'other' } }, { at: AT })), JSON.stringify(dataset));
});

test('numeric: inverse, eigenvalues and the chi-square tail', () => {
  const a = [[4, 1, 0.5], [1, 3, 0.2], [0.5, 0.2, 2]];
  const { inv, logDet } = spdInverse(a);
  const prod = a.map((row, i) => inv.map((_, j) => row.reduce((s, v, k) => s + v * inv[k][j], 0)));
  prod.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - (i === j ? 1 : 0)) < 1e-12)));
  assert.ok(Math.abs(Math.exp(logDet) - (4 * (3 * 2 - 0.04) - 1 * (2 - 0.1) + 0.5 * (0.2 - 1.5))) < 1e-9);
  assert.ok(Math.abs(symmetricEigen(a).values.reduce((s, v) => s + v, 0) - 9) < 1e-10);
  assert.ok(Math.abs(chiSquareSurvival(3.841459, 1) - 0.05) < 1e-6);
  assert.ok(Math.abs(chiSquareSurvival(18.307038, 10) - 0.05) < 1e-6);
});
