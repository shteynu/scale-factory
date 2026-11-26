import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSchemas, validateFile } from '../pipeline/schemas.mjs';
import { analyze, recodeReverse } from './analyze.mjs';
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
  // At k = 5 the group of 6 passes the primary rule: in the Hebrew table alone it is shown. In the full table it stays
  // hidden as the complement of the empty English and Russian "other" cells, which would otherwise read as zero.
  const counts = {};
  for (const r of dataset.content.respondents) (counts[r.language] ??= {})[r.role] = (counts[r.language][r.role] ?? 0) + 1;
  assert.equal(suppressCrossTab({ he: counts.he }, 5).cells.find((x) => x.id === 'he|other').n, 6);
  assert.equal(suppressCrossTab(counts, 5).cells.find((x) => x.id === 'he|other').suppressed, true);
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
  // For pilot data k is read from the log, never passed; a decision named by the caller is not believed (E3, QA D3).
  assert.throws(() => analyze(pilot, { ...criteria, status: 'fixed' }, { k: { value: 2, basis: 'decision', decision: 'dl-999' }, at: AT }), /does not pass it/);
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'log-')), 'log.yaml');
  assert.throws(() => analyze(pilot, { ...criteria, status: 'fixed' }, { at: AT, decisionLog: path.join(root, 'decisions/log.yaml') }), /dq-006, which is not made/);
  fs.writeFileSync(log, '- id: dl-100\n  queue_entry: dq-006\n  decided_by: owner\n  option: k10\n- id: dl-101\n  queue_entry: null\n  decided_by: agent\n  option: fix\n');
  assert.throws(() => analyze(pilot, criteria, { at: AT, decisionLog: log }), /criteria the owner fixed/);
  assert.throws(() => analyze(pilot, { ...criteria, status: 'fixed' }, { at: AT, decisionLog: log }), /no decision named/);
  assert.throws(() => analyze(pilot, { ...criteria, status: 'fixed', content: { ...criteria.content, decision: 'dl-101' } }, { at: AT, decisionLog: log }), /not the owner's decision/);
  assert.throws(() => analyze({ ...dataset, content: { ...dataset.content, model: undefined } }, criteria, { k, at: AT }), /model and seed/);
  assert.throws(() => analyze(dataset, criteria, { k: { value: 10, basis: 'decision', decision: 'dl-100' }, at: AT }), /declared test value/);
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

// Added after E3 (important: the risk paths had no failing case).
const variant = (change) => {
  const m = structuredClone(model);
  change(m.content);
  return m;
};

test('analysis: a planted loading shift is located as a loading, in the group it was planted', () => {
  const m = variant((c) => c.planted.push({ kind: 'loading_shift', item: 'syn-emotional-2', groups: ['ru'], shift: -0.35, note: 'test: Russian loading lower' }));
  const inv = runSynthetic(m, { k: 10 }).output.content.invariance.languages;
  const loading = inv.non_invariant.filter((x) => x.parameter === 'loading');
  assert.deepEqual(loading.map((x) => x.item), ['syn-emotional-2']);
  assert.ok(loading[0].by_group.ru < loading[0].by_group.en - 0.2, JSON.stringify(loading[0].by_group));
});

test('analysis: reverse-keyed items are recoded, so statistics read as if the items were positive', () => {
  const ds = structuredClone(dataset);
  const flip = ['syn-emotional-1', 'syn-emotional-2'];
  ds.content.items = ds.content.items.map((it) => (flip.includes(it.id) ? { ...it, keying: 'reverse' } : it));
  const idx = ds.content.items.map((it, i) => (flip.includes(it.id) ? i : -1)).filter((i) => i >= 0);
  ds.content.respondents = ds.content.respondents.map((r) => ({ ...r, answers: r.answers.map((a, i) => (Number.isInteger(a) && idx.includes(i) ? 6 - a : a)) }));
  const out = analyze(ds, criteria, { k: { value: 10, basis: 'test-value' }, at: AT }).content;
  assert.equal(out.reliability.pooled.emotional.alpha, c.reliability.pooled.emotional.alpha);
  assert.equal(out.cfa.pooled.omega.emotional, c.cfa.pooled.omega.emotional);
  assert.deepEqual(out.criteria_results.failing_items, c.criteria_results.failing_items);
  assert.deepEqual(out.method_effects.reverse_keyed_items, flip);
});

test('analysis: a language below k is hidden with a complement, and its size cannot be read from the rest of the output', () => {
  const m = variant((c) => {
    c.groups = c.groups.map((g) => (g.id === 'ru' ? { ...g, n: 7, roles: { teacher: 4, manager: 3 } } : g));
    c.planted = c.planted.filter((p) => !p.groups?.includes('ru'));
  });
  const out = runSynthetic(m, { k: 10 }).output.content;
  const cells = Object.fromEntries(out.group_counts.language_by_role.cells.map((x) => [x.id, x]));
  assert.equal(cells['ru|*'].suppressed, true);
  const visibleRows = ['en', 'he', 'ru'].filter((l) => !cells[`${l}|*`].suppressed);
  // What the hidden rows add up to, from the visible numbers, covers at least two groups and k people.
  assert.ok(visibleRows.length <= 1, `rows shown: ${visibleRows}`);
  const hiddenSum = cells['*|*'].n - visibleRows.reduce((s, l) => s + cells[`${l}|*`].n, 0);
  assert.ok(hiddenSum >= 10);
  for (const l of ['en', 'he', 'ru'].filter((x) => !visibleRows.includes(x))) {
    assert.equal(out.descriptives[l], undefined, l);
    assert.equal(out.reliability[l], undefined, l);
  }
  assert.equal(out.invariance.languages.skipped, true);
  assert.doesNotMatch(JSON.stringify(out), /"n_answered"/);
  // No language block states a count at all.
  for (const [l, r] of Object.entries(out.reliability)) if (l !== 'pooled') for (const f of Object.values(r)) assert.equal(f.n, undefined);
});

// Added after code review 2: tests that fail when the disclosure rules or the new sample rules are broken.
function rankOf(M) {
  const A = M.map((r) => [...r]);
  const n = A[0]?.length ?? 0;
  let r = 0;
  for (let col = 0; col < n && r < A.length; col++) {
    let p = -1;
    for (let i = r; i < A.length; i++) if (Math.abs(A[i][col]) > 1e-9 && (p < 0 || Math.abs(A[i][col]) > Math.abs(A[p][col]))) p = i;
    if (p < 0) continue;
    [A[r], A[p]] = [A[p], A[r]];
    for (let i = 0; i < A.length; i++) if (i !== r) { const f = A[i][col] / A[r][col]; for (let j = col; j < n; j++) A[i][j] -= f * A[r][j]; }
    r++;
  }
  return r;
}

test('disclosure: from the output alone, every shown answer count is at least k and no hidden one can be solved for', () => {
  const k = 10;
  const m = variant((cc) => { cc.not_needed_rate = 0.018; });
  const out = runSynthetic(m, { k }).output.content;
  const groups = Object.fromEntries(out.group_counts.language_by_role.cells.map((x) => [x.id, x]));
  const N = groups['*|*'].n;
  const langs = ['en', 'he', 'ru'];
  for (let i = 0; i < out.descriptives.pooled.length; i++) {
    const rows = { '*': { total: N, d: out.descriptives.pooled[i] } };
    for (const l of langs) if (out.descriptives[l]) rows[l] = { total: groups[`${l}|*`].n, d: out.descriptives[l][i] };
    const cats = (d) => [...d.distribution, d.skipped_share, d.not_needed_share];
    // Shown shares times their shown totals: true counts of at least k.
    for (const [key, { total, d }] of Object.entries(rows)) {
      for (const sh of cats(d)) if (sh !== 'suppressed') assert.ok(Math.round(sh * total) >= k, `${d.item} ${key}: a shown share is ${Math.round(sh * total)} people`);
      if (cats(d).includes('suppressed')) assert.equal(d.mean, 'suppressed', `${d.item} ${key}: mean shown next to hidden counts`);
    }
    // Unknowns: hidden cells of shown rows, and every cell of the languages without a block.
    const unknown = [];
    const idx = (key, c) => { const id = `${key}|${c}`; if (!unknown.includes(id)) unknown.push(id); return unknown.indexOf(id); };
    const C = 7;
    const eqs = [];
    const lineOver = (keys, c) => { const row = []; for (const key of keys) { const sh = rows[key] ? cats(rows[key].d)[c] : 'suppressed'; if (sh === 'suppressed') row.push(idx(key, c)); } return row; };
    for (let c = 0; c < C; c++) {
      const pooledHidden = cats(rows['*'].d)[c] === 'suppressed';
      const parts = lineOver(langs, c);
      const vec = new Array(64).fill(0);
      for (const j of parts) vec[j] -= 1;
      if (pooledHidden) vec[idx('*', c)] += 1;
      eqs.push(vec);
    }
    for (const key of Object.keys(rows)) {
      const vec = new Array(64).fill(0);
      for (let c = 0; c < C; c++) if (cats(rows[key].d)[c] === 'suppressed') vec[idx(key, c)] += 1;
      eqs.push(vec);
    }
    for (const l of langs.filter((x) => !rows[x])) {
      const vec = new Array(64).fill(0);
      for (let c = 0; c < C; c++) vec[idx(l, c)] += 1;
      if (!groups[`${l}|*`].suppressed) eqs.push(vec);
    }
    const A = eqs.map((e) => e.slice(0, unknown.length)).filter((e) => e.some((v) => v !== 0));
    if (!A.length) continue;
    const base = rankOf(A);
    for (let u = 0; u < unknown.length; u++) {
      const e = new Array(unknown.length).fill(0);
      e[u] = 1;
      assert.notEqual(rankOf([...A, e]), base, `${out.descriptives.pooled[i].item}: ${unknown[u]} can be solved for`);
    }
  }
  // Complete-case counts come only from the suppressed completeness table.
  const complete = Object.fromEntries(out.group_counts.language_by_completeness.cells.map((x) => [x.id, x]));
  assert.equal(out.model_sample.complete_cases, complete['*|complete'].suppressed ? 'suppressed' : complete['*|complete'].n);
  for (const g of out.invariance.supervisor_form_he.groups ?? []) assert.ok(g.n_model === 'suppressed' || g.n_model >= k);
});

test('sample rules: version groups need the criteria\'s full minimum; complete cases gate the per-language reliability', () => {
  const strict = structuredClone(criteria);
  strict.content.thresholds.min_group_n = 215; // the Hebrew version groups have 204 and 210 complete cases
  const out = analyze(dataset, strict, { k: { value: 10, basis: 'test-value' }, at: AT }).content;
  assert.equal(out.invariance.supervisor_form_he.skipped, true);
  assert.ok(out.escalation_signals.sample_short.includes('supervisor_form_he'));
  // A k between a language's complete cases and its rows: no reliability block for it.
  const skipping = variant((cc) => { cc.skip_rate = 0.03; });
  const ds = generate(skipping, { at: AT });
  const he = ds.content.respondents.filter((r) => r.language === 'he');
  const heComplete = he.filter((r) => r.answers.every(Number.isInteger)).length;
  const kMid = heComplete + 1;
  assert.ok(kMid <= he.length && kMid <= 500);
  const o2 = analyze(ds, criteria, { k: { value: kMid, basis: 'test-value' }, at: AT }).content;
  assert.equal(o2.reliability.he, undefined);
});

test('reverse keying: recoding uses the response scale\'s points, and the method-effects flag reads the residuals', () => {
  const ds = structuredClone(dataset);
  const flip = ['syn-emotional-1', 'syn-emotional-2'];
  ds.content.response_points = 7;
  ds.content.items = ds.content.items.map((it) => (flip.includes(it.id) ? { ...it, keying: 'reverse' } : it));
  const idx = ds.content.items.map((it, i) => (flip.includes(it.id) ? i : -1)).filter((i) => i >= 0);
  ds.content.respondents = ds.content.respondents.map((r) => ({ ...r, answers: r.answers.map((a, i) => (Number.isInteger(a) && idx.includes(i) ? 8 - a : a)) }));
  const out = analyze(ds, criteria, { k: { value: 10, basis: 'test-value' }, at: AT }).content;
  assert.equal(out.cfa.pooled.omega.emotional, c.cfa.pooled.omega.emotional);
  assert.equal(out.method_effects.applicable, true);
  assert.equal(out.method_effects.flagged, false, 'the recoded items share no method residual in data generated without one');
  assert.ok(out.descriptives.pooled.filter((d) => flip.includes(d.item)).every((d) => d.recoded === true));
});

test('reverse keying: the recoding maps 1..points onto points..1 and leaves skips and not-needed alone', () => {
  for (const points of [4, 5, 7]) {
    const items = [{ id: 'a', facet: 'f', keying: 'reverse' }, { id: 'b', facet: 'f', keying: 'positive' }];
    const answers = Array.from({ length: points }, (_, i) => i + 1);
    const respondents = [...answers.map((a) => ({ answers: [a, a] })), { answers: [null, 'nn'] }, { answers: ['nn', null] }];
    const out = recodeReverse({ items, respondents, response_points: points });
    assert.deepEqual(out.slice(0, points).map((r) => r.answers), answers.map((a) => [points + 1 - a, a]), `points ${points}`);
    assert.deepEqual(out.slice(points).map((r) => r.answers), [[null, 'nn'], ['nn', null]]);
  }
});
