import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSchemas, validateFile } from '../pipeline/schemas.mjs';
import { analyze } from './analyze.mjs';
import { decidedMinimumGroupSize, suppressCrossTab, suppressTable } from './suppress.mjs';
import { generate } from './synthetic.mjs';
import { seededRandom } from './numeric.mjs';
import { AT, defaultModel, runSynthetic, testCriteria } from './run-synthetic.mjs';

/**
 * Analysis properties (E4 QA, phase 5). Cases come from personal-data-handling
 * (Aggregates and thresholds, What never goes to a model, Testing),
 * psychometric-analysis (Code computes, Criteria come first, Testing the
 * analysis, Data about people, Contract), the binding (Values: minimum group
 * size open), ADR-003 (Analysis) and provenance-versioning (provisional).
 * The code is called through its exports only; fixtures are built here.
 *
 * Everything runs on temporary directories, a fixed clock and small
 * synthetic models (about 180 respondents, 6 items). No network, no model.
 * A test marked `todo` shows a defect found by this suite; its name says which.
 */

const schemas = loadSchemas();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-qa-analysis-'));
const baseModel = defaultModel();

/** A small true model: two facets, three items each, four groups; roles sum to the group size. */
function smallModel(over = {}) {
  const c = baseModel.content;
  const items = c.items.filter((i) => ['emotional', 'instrumental'].includes(i.facet) && /-[1-3]$/.test(i.id));
  return {
    ...baseModel,
    id: 'synthetic-model-qa-small',
    content: {
      ...c,
      facets: c.facets.slice(0, 2),
      factor_correlations: { 'emotional|instrumental': 0.6 },
      items,
      planted: [],
      groups: [
        { id: 'en', language: 'en', n: 60, roles: { teacher: 30, manager: 27, other: 3 } },
        { id: 'he-m', language: 'he', supervisor_form: 'm', n: 30, roles: { teacher: 15, manager: 12, other: 3 } },
        { id: 'he-f', language: 'he', supervisor_form: 'f', n: 30, roles: { teacher: 15, manager: 12, other: 3 } },
        { id: 'ru', language: 'ru', n: 60, roles: { teacher: 30, manager: 30 } },
      ],
      ...over,
    },
  };
}
const smallCriteria = () => {
  const c = structuredClone(testCriteria());
  c.content.thresholds.min_group_n = 20;
  return c;
};
const TEST_K = (value = 5) => ({ value, basis: 'test-value' });
const FIXED = (c) => { const f = structuredClone(c); return { ...f, status: 'fixed', provisional: false, content: { ...f.content, decision: 'dl-200' } }; };
// After E3/QA D3, pilot data read k and the criteria decision from the decision log; the caller passes neither.
const PILOT_LOG = () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-qa-log-')), 'log.yaml');
  fs.writeFileSync(file, '- id: dl-100\n  queue_entry: dq-006\n  decided_by: owner\n  option: k5\n- id: dl-200\n  queue_entry: dq-037\n  decided_by: owner\n  option: fix the pilot criteria\n');
  return file;
};
const asPilot = (ds) => ({ ...structuredClone(ds), content: { ...structuredClone(ds.content), kind: 'pilot' } });

// ---- a small seeded generator for random tables (independent of the product) ----
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function randomCounts(rnd) {
  const rows = 1 + Math.floor(rnd() * 5);
  const cols = 1 + Math.floor(rnd() * 5);
  const counts = {};
  for (let r = 0; r < rows; r++) {
    counts[`r${r}`] = {};
    // Many small and zero counts, some large; a column may be absent for a row (undefined means 0).
    for (let c = 0; c < cols; c++) if (c === 0 || rnd() < 0.9) counts[`r${r}`][`c${c}`] = Math.floor(rnd() * rnd() * 40);
  }
  return counts;
}

/** The sums of a cross tab: each row, each column, grand over rows and grand over columns. */
function crossLines(t) {
  return [
    ...t.rows.map((r) => [`${r}|*`, t.columns.map((c) => `${r}|${c}`)]),
    ...t.columns.map((c) => [`*|${c}`, t.rows.map((r) => `${r}|${c}`)]),
    ['*|*', t.rows.map((r) => `${r}|*`)],
    ['*|*', t.columns.map((c) => `*|${c}`)],
  ];
}

function trueTable(counts) {
  const rows = Object.keys(counts).sort();
  const cols = [...new Set(rows.flatMap((r) => Object.keys(counts[r])))].sort();
  const v = {};
  let grand = 0;
  for (const r of rows) {
    let rt = 0;
    for (const c of cols) { const n = counts[r][c] ?? 0; v[`${r}|${c}`] = n; rt += n; v[`*|${c}`] = (v[`*|${c}`] ?? 0) + n; }
    v[`${r}|*`] = rt;
    grand += rt;
  }
  v['*|*'] = grand;
  return v;
}

/** Rank of a matrix by Gaussian elimination (entries are 0, 1, -1; tolerance is ample). */
function rank(M) {
  const A = M.map((r) => [...r]);
  const n = A[0]?.length ?? 0;
  let r = 0;
  for (let c = 0; c < n && r < A.length; c++) {
    let p = -1;
    let best = 1e-9;
    for (let i = r; i < A.length; i++) if (Math.abs(A[i][c]) > best) { best = Math.abs(A[i][c]); p = i; }
    if (p < 0) continue;
    [A[r], A[p]] = [A[p], A[r]];
    for (let i = 0; i < A.length; i++) if (i !== r) { const f = A[i][c] / A[r][c]; for (let j = c; j < n; j++) A[i][j] -= f * A[r][j]; }
    r++;
  }
  return r;
}

/** Hidden cells whose value follows from the visible cells and all the table's sums (linear algebra). */
function linearlyRecoverable(t) {
  const hidden = t.cells.filter((c) => c.suppressed).map((c) => c.id);
  if (!hidden.length) return [];
  const at = new Map(hidden.map((h, i) => [h, i]));
  const A = crossLines(t).map(([total, parts]) => {
    const row = new Array(hidden.length).fill(0);
    if (at.has(total)) row[at.get(total)] += 1;
    for (const p of parts) if (at.has(p)) row[at.get(p)] -= 1;
    return row;
  }).filter((r) => r.some((v) => v !== 0));
  if (!A.length) return [];
  const base = rank(A);
  return hidden.filter((h) => {
    const e = new Array(hidden.length).fill(0);
    e[at.get(h)] = 1;
    return rank([...A, e]) === base;
  });
}

// ===== Suppression =====

test('suppression S1: random count tables - no line has exactly one hidden value, so nothing is recovered by one subtraction', () => {
  const rnd = lcg(20261126);
  let hiddenSeen = 0;
  for (let i = 0; i < 600; i++) {
    const counts = randomCounts(rnd);
    const k = 2 + Math.floor(rnd() * 11);
    const t = suppressCrossTab(counts, k);
    const v = Object.fromEntries(t.cells.map((x) => [x.id, x]));
    for (const [total, parts] of crossLines(t)) {
      const hidden = [total, ...parts].filter((id) => v[id].suppressed).length;
      assert.notEqual(hidden, 1, `k=${k} ${JSON.stringify(counts)}: ${total} over ${parts.join(',')} exposes one hidden value`);
    }
    hiddenSeen += t.cells.filter((x) => x.suppressed).length;
  }
  assert.ok(hiddenSeen > 500, 'the generator does produce hidden cells');
});

test('suppression S2: every cell below k is hidden, zeros included; every shown cell has at least k and its true value', () => {
  const rnd = lcg(7);
  for (let i = 0; i < 600; i++) {
    const counts = randomCounts(rnd);
    const k = 2 + Math.floor(rnd() * 11);
    const t = suppressCrossTab(counts, k);
    const truth = trueTable(counts);
    assert.deepEqual(t.cells.map((c) => c.id).sort(), Object.keys(truth).sort(), 'every cell, total included, is in the output');
    for (const c of t.cells) {
      if (truth[c.id] < k) assert.equal(c.suppressed, true, `k=${k}: ${c.id} has ${truth[c.id]} and must be hidden (${JSON.stringify(counts)})`);
      if (!c.suppressed) {
        assert.ok(c.n >= k, `${c.id} shown with ${c.n} < ${k}`);
        assert.equal(c.n, truth[c.id], `${c.id} shown with a wrong value`);
      }
    }
  }
});

test('suppression S3: a zero cell is hidden, never shown as 0 (explicit zero and absent cell)', () => {
  const t = suppressCrossTab({ a: { x: 0, y: 40, z: 50 }, b: { x: 30, y: 40 } }, 5);
  const v = Object.fromEntries(t.cells.map((x) => [x.id, x]));
  assert.equal(v['a|x'].suppressed, true);
  assert.equal(v['b|z'].suppressed, true, 'a combination absent from the input counts as 0 and is hidden');
  assert.ok(!t.cells.some((c) => c.n === 0));
});

test('suppression S4: a hidden cell never carries its size, nor a value; primary and complementary look alike', () => {
  const rnd = lcg(99);
  for (let i = 0; i < 300; i++) {
    const t = suppressCrossTab(randomCounts(rnd), 2 + Math.floor(rnd() * 11));
    for (const c of t.cells.filter((x) => x.suppressed)) assert.deepEqual(c, { id: c.id, suppressed: true, shown: 'suppressed' });
  }
  // Cells that carry a value (for instance a mean) lose it with the count.
  const out = suppressTable({ cells: [{ id: 'a', n: 3, value: 4.2 }, { id: 'b', n: 30, value: 3.9 }, { id: 'c', n: 31, value: 2.2 }, { id: 't', n: 64, value: 3.1 }], sums: [{ total: 't', parts: ['a', 'b', 'c'] }] }, 10);
  const a = out.find((x) => x.id === 'a');
  assert.deepEqual(a, { id: 'a', suppressed: true, shown: 'suppressed' });
  const hidden = out.filter((x) => x.suppressed);
  assert.ok(hidden.length >= 2);
  for (const h of hidden) assert.equal(h.value, undefined);
  assert.doesNotMatch(JSON.stringify(hidden), /4\.2|"n"/);
});

test('suppression S5: arbitrary hierarchical sums (not only cross tabs) leave no line with exactly one hidden value', () => {
  const rnd = lcg(31337);
  for (let i = 0; i < 400; i++) {
    const groups = 1 + Math.floor(rnd() * 5);
    const cells = [];
    const sums = [];
    const tops = [];
    for (let g = 0; g < groups; g++) {
      const leaves = 1 + Math.floor(rnd() * 5);
      let total = 0;
      const ids = [];
      for (let l = 0; l < leaves; l++) { const n = Math.floor(rnd() * rnd() * 30); total += n; cells.push({ id: `g${g}.l${l}`, n }); ids.push(`g${g}.l${l}`); }
      cells.push({ id: `g${g}`, n: total });
      sums.push({ total: `g${g}`, parts: ids });
      tops.push(`g${g}`);
    }
    cells.push({ id: 'all', n: cells.filter((c) => /^g\d+$/.test(c.id)).reduce((s, c) => s + c.n, 0) });
    sums.push({ total: 'all', parts: tops });
    const k = 2 + Math.floor(rnd() * 9);
    const out = suppressTable({ cells, sums }, k);
    const hid = new Set(out.filter((c) => c.suppressed).map((c) => c.id));
    for (const c of cells) if (c.n < k) assert.ok(hid.has(c.id), `${c.id} (${c.n}) below ${k}`);
    for (const s of sums) assert.notEqual([s.total, ...s.parts].filter((id) => hid.has(id)).length, 1, JSON.stringify({ cells, k }));
  }
});

test('suppression S6: a minimum group size that is missing, below 2 or not an integer is refused, by both functions', () => {
  const cells = [{ id: 'a', n: 30 }, { id: 'b', n: 40 }];
  for (const k of [undefined, null, 0, 1, -1, -10, 1.5, 2.5, '5', '10', NaN, Infinity, true, [], {}]) {
    assert.throws(() => suppressTable({ cells }, k), /minimum group size/, `suppressTable k=${String(k)}`);
    assert.throws(() => suppressCrossTab({ a: { x: 30 } }, k), /minimum group size/, `suppressCrossTab k=${String(k)}`);
  }
  assert.throws(() => suppressTable({ cells }), /minimum group size/);
  assert.throws(() => suppressCrossTab({ a: { x: 30 } }), /minimum group size/);
  assert.equal(suppressTable({ cells }, 2).length, 2, 'control: 2 is the smallest accepted value');
  assert.throws(() => suppressTable({ cells, sums: [{ total: 'a', parts: ['b', 'nope'] }] }, 5), /unknown cell/);
});

test('suppression S7: the same table gives the same result whatever the insertion order of its rows and columns', () => {
  const counts = { b: { y: 3, x: 40, z: 22 }, a: { z: 31, y: 44, x: 2 }, c: { x: 50, z: 9, y: 28 } };
  const reordered = { c: { z: 9, y: 28, x: 50 }, a: { x: 2, z: 31, y: 44 }, b: { z: 22, x: 40, y: 3 } };
  for (const k of [2, 5, 10, 30]) {
    assert.equal(JSON.stringify(suppressCrossTab(counts, k)), JSON.stringify(suppressCrossTab(reordered, k)));
    assert.equal(JSON.stringify(suppressCrossTab(counts, k)), JSON.stringify(suppressCrossTab(structuredClone(counts), k)));
  }
});

test('suppression S8: nothing is shown for a table whose every cell is below k', () => {
  const t = suppressCrossTab({ a: { x: 1, y: 2 }, b: { x: 0, y: 1 } }, 5);
  assert.ok(t.cells.every((c) => c.suppressed && c.n === undefined));
});

test('suppression S9 (D1, fixed): a hidden value must not follow from the visible cells and ALL the table sums together (linear recovery)', () => {
  const known = suppressCrossTab({ r0: { c0: 5, c1: 19, c2: 5, c3: 20 }, r1: { c0: 6, c2: 3 }, r2: { c0: 21, c2: 17, c3: 6 }, r3: { c0: 2, c1: 5, c3: 3 }, r4: { c0: 30, c1: 0, c2: 24, c3: 6 } }, 3);
  assert.deepEqual(linearlyRecoverable(known), [], 'the concrete table');
  const rnd = lcg(12345);
  for (let i = 0; i < 2000; i++) {
    const counts = randomCounts(rnd);
    const k = 2 + Math.floor(rnd() * 10);
    assert.deepEqual(linearlyRecoverable(suppressCrossTab(counts, k)), [], `k=${k} ${JSON.stringify(counts)}`);
  }
});

test('suppression S10 (D2, fixed): hiding a cell must not reveal it as zero - a visible total equal to its visible parts shows the hidden parts are 0', () => {
  const rnd = lcg(777);
  const examples = [[{ r0: { c0: 0, c1: 10, c2: 0 } }, 10]];
  for (let i = 0; i < 1000; i++) examples.push([randomCounts(rnd), 2 + Math.floor(rnd() * 10)]);
  for (const [counts, k] of examples) {
    const t = suppressCrossTab(counts, k);
    const v = Object.fromEntries(t.cells.map((x) => [x.id, x]));
    for (const [total, parts] of crossLines(t)) {
      if (v[total].suppressed) continue;
      const hiddenParts = parts.filter((p) => v[p].suppressed);
      if (!hiddenParts.length) continue;
      const visibleSum = parts.filter((p) => !v[p].suppressed).reduce((s, p) => s + v[p].n, 0);
      assert.notEqual(visibleSum, v[total].n, `k=${k} ${JSON.stringify(counts)}: ${total} equals its visible parts, so ${hiddenParts.join(', ')} are 0`);
    }
  }
});

// ===== The minimum group size comes only from the owner's decision on dq-006 =====

const logWith = (entries) => {
  const dir = tmp();
  const file = path.join(dir, 'log.yaml');
  fs.writeFileSync(file, `# Decision log\n\n${entries.join('\n')}\n`);
  return file;
};
const entry = ({ id = 'dl-100', queue = 'dq-006', by = 'owner', option = '10' } = {}) => `- id: ${id}\n  queue_entry: ${queue}\n  question: What is the minimum group size?\n  decided_by: ${by}\n  decided_at: 2026-11-26\n  option: ${option}\n  overrides_provisional: false\n  reopens: []\n`;
const WAITING = { k: null, waiting: 'dq-006' };

test('minimum group size K1: no log, an empty log and a log without dq-006 give waiting, never a number', () => {
  assert.deepEqual(decidedMinimumGroupSize(path.join(tmp(), 'does-not-exist.yaml')), WAITING);
  assert.deepEqual(decidedMinimumGroupSize(logWith([])), WAITING);
  assert.deepEqual(decidedMinimumGroupSize(logWith([entry({ queue: 'dq-005', option: '10' }), entry({ id: 'dl-101', queue: 'null', option: '5' })])), WAITING);
});

test('minimum group size K2: only the owner\'s decision gives k; an agent, a role, a panel or any other decider does not', () => {
  for (const by of ['agent', 'claude', 'coordinator', 'item-writing', 'panel', 'methodologist', 'intern', 'owner-delegate', 'the owner', 'owners', 'Owner']) {
    assert.deepEqual(decidedMinimumGroupSize(logWith([entry({ by })])), WAITING, by);
  }
  assert.deepEqual(decidedMinimumGroupSize(logWith([entry({ by: 'owner' })])), { k: 10, decision: 'dl-100' }, 'control');
});

test('minimum group size K3: another queue entry never gives k, however close its id', () => {
  for (const queue of ['dq-005', 'dq-007', 'dq-0060', 'dq-06', 'dq-60', 'dq-006a', 'dq-1006', 'dq-006-b', 'null']) {
    assert.deepEqual(decidedMinimumGroupSize(logWith([entry({ queue })])), WAITING, queue);
  }
});

test('minimum group size K4: a later decision by anyone else cannot replace the owner\'s; the owner\'s latest entry wins', () => {
  const file = logWith([entry({ id: 'dl-100', option: '10' }), entry({ id: 'dl-101', by: 'agent', option: '3' })]);
  assert.deepEqual(decidedMinimumGroupSize(file), { k: 10, decision: 'dl-100' });
  const two = logWith([entry({ id: 'dl-100', option: '10' }), entry({ id: 'dl-101', option: 'k = 5' })]);
  assert.deepEqual(decidedMinimumGroupSize(two), { k: 5, decision: 'dl-101' });
});

test('minimum group size K5: an owner\'s option that does not state exactly one number is refused, not guessed', () => {
  for (const option of ['5 or 10', 'ten', 'between 5 and 10', 'k5 for schools, k10 for businesses']) {
    assert.throws(() => decidedMinimumGroupSize(logWith([entry({ option })])), /does not state one group size/, option);
  }
});

test('minimum group size K6: random logs with no owner decision on dq-006 never yield a number (no default)', () => {
  const rnd = lcg(5);
  const deciders = ['owner', 'agent', 'panel'];
  const queues = ['dq-001', 'dq-005', 'dq-007', 'dq-060', 'dq-106', 'null'];
  for (let i = 0; i < 100; i++) {
    const entries = [];
    const n = Math.floor(rnd() * 8);
    for (let j = 0; j < n; j++) {
      const queue = rnd() < 0.3 ? 'dq-006' : queues[Math.floor(rnd() * queues.length)];
      const by = queue === 'dq-006' ? 'agent' : deciders[Math.floor(rnd() * deciders.length)];
      entries.push(entry({ id: `dl-${200 + j}`, queue, by, option: String(2 + Math.floor(rnd() * 20)) }));
    }
    assert.deepEqual(decidedMinimumGroupSize(logWith(entries)), WAITING);
  }
});

test('minimum group size K7: a decided value below 2 cannot be used downstream (suppression refuses it)', () => {
  const got = decidedMinimumGroupSize(logWith([entry({ option: '1' })]));
  // Whatever the reader returns for "1", the value is refused where it would be used.
  assert.throws(() => suppressTable({ cells: [{ id: 'a', n: 30 }] }, got.k), /minimum group size/);
});

// ===== The analysis =====

const model = smallModel();
const criteria = smallCriteria();
const dataset = generate(model, { at: AT });
const run = analyze(dataset, criteria, { k: TEST_K(5), at: AT });
const content = run.content;

test('analysis A0: the small fixtures are valid files and the output matches analysis-output@1', () => {
  for (const f of [model, criteria, dataset, run]) assert.deepEqual(validateFile(f, schemas), [], f.id);
});

test('analysis A1: refusals - a file that is not a dataset (a persona report, an item, nothing), or a kind that is not analysed', () => {
  const k = TEST_K();
  for (const bad of [{ schema: 'persona-report@1', content: dataset.content }, { schema: 'item@1', content: {} }, { schema: 'dataset@2', content: dataset.content }, { content: dataset.content }]) {
    assert.throws(() => analyze(bad, criteria, { k, at: AT }), /not a dataset/, JSON.stringify(bad)?.slice(0, 40));
  }
  for (const bad of [null, undefined]) assert.throws(() => analyze(bad, criteria, { k, at: AT }), undefined, `${bad} is refused (with whatever message)`);
  for (const kind of ['persona', 'personas', 'real', 'Pilot', '', undefined, null, 'synthetic ']) {
    assert.throws(() => analyze({ ...dataset, content: { ...dataset.content, kind } }, criteria, { k, at: AT }), /is not analysed/, String(kind));
  }
  for (const bad of [null, undefined, { schema: 'analysis-criteria@2' }, { ...criteria, schema: 'question@1' }]) {
    assert.throws(() => analyze(dataset, bad, { k, at: AT }), /analysis-criteria@1/);
  }
});

test('analysis A2: pilot data are analysed only against criteria the owner fixed', () => {
  const pilot = asPilot(dataset);
  for (const status of ['test_only', 'draft', 'proposed', undefined, 'Fixed']) {
    assert.throws(() => analyze(pilot, { ...FIXED(criteria), status }, { at: AT, decisionLog: PILOT_LOG() }), /criteria the owner fixed/, String(status));
  }
});

test('analysis A3: pilot data need the minimum group size from the owner\'s decision; a test value, an unknown basis or none is refused', () => {
  const pilot = asPilot(dataset);
  const fixed = FIXED(criteria);
  assert.throws(() => analyze(pilot, fixed, { k: TEST_K(), at: AT }), /dq-006/);
  assert.throws(() => analyze(pilot, fixed, { k: { value: 5, basis: 'default' }, at: AT }), /dq-006|unknown basis/);
  assert.throws(() => analyze(pilot, fixed, { k: { value: 5 }, at: AT }), /dq-006|unknown basis/);
  // Changed after E3: for pilot data k is never passed. Changed after the
  // re-review: with no log named, the repository's log is read, where dq-006
  // and dl-200 are not owner decisions, so the analysis waits.
  assert.throws(() => analyze(pilot, fixed, { at: AT }), /dq-006|dq-037/);
  assert.throws(() => analyze(pilot, fixed, { k: null, at: AT }), /dq-006|dq-037/);
  assert.throws(() => analyze(pilot, fixed, { at: AT, decisionLog: null }), /decision log/);
  assert.throws(() => analyze(pilot, fixed, { at: AT, decisionLog: path.join(tmp(), 'none.yaml') }), /dq-006, which is not made/);
});

test('analysis A4: a minimum group size that is missing, not an integer, or below 2 is refused for every dataset kind; nothing is produced', () => {
  for (const k of [undefined, null, {}, { value: '5', basis: 'test-value' }, { value: 5.5, basis: 'test-value' }, { value: NaN, basis: 'test-value' }, { value: 0, basis: 'test-value' }, { value: 1, basis: 'test-value' }, { value: -3, basis: 'test-value' }, { value: 1, basis: 'decision', decision: 'dl-1' }]) {
    assert.throws(() => analyze(dataset, criteria, { k, at: AT }), /minimum group size/, JSON.stringify(k));
  }
  assert.throws(() => analyze(asPilot(dataset), FIXED(criteria), { k: { value: 1, basis: 'decision', decision: 'dl-1' }, at: AT }), /minimum group size/);
  const one = path.join(tmp(), 'log.yaml');
  fs.writeFileSync(one, '- id: dl-100\n  queue_entry: dq-006\n  decided_by: owner\n  option: k1\n- id: dl-200\n  queue_entry: dq-037\n  decided_by: owner\n  option: fix\n');
  assert.throws(() => analyze(asPilot(dataset), FIXED(criteria), { at: AT, decisionLog: one }), /minimum group size/);
});

test('analysis A5: a refused run stores nothing', () => {
  const store = path.join(tmp(), 'store');
  assert.throws(() => runSynthetic(model, { criteria, k: 1, store }));
  assert.equal(fs.existsSync(store) && fs.readdirSync(store).length > 0, false, 'no file is stored on a refusal');
});

test('analysis A6 (D3, fixed): pilot data with a minimum group size that claims the owner\'s decision but names none are refused', () => {
  const pilot = asPilot(dataset);
  assert.throws(() => analyze(pilot, FIXED(criteria), { k: { value: 5, basis: 'decision' }, at: AT }), /decision|dq-006/);
  assert.throws(() => analyze(pilot, FIXED(criteria), { k: { value: 5, basis: 'decision', decision: '' }, at: AT }), /decision|dq-006/);
});

test('analysis A7: the same seed gives byte-identical output; a different seed gives different data and different output', () => {
  const again = analyze(generate(smallModel(), { at: AT }), smallCriteria(), { k: TEST_K(5), at: AT });
  assert.equal(JSON.stringify(again), JSON.stringify(run));
  const other = smallModel({ seed: 'qa-other-seed' });
  const ds2 = generate(other, { at: AT });
  assert.notEqual(JSON.stringify(ds2.content.respondents), JSON.stringify(dataset.content.respondents));
  const out2 = analyze(ds2, criteria, { k: TEST_K(5), at: AT });
  assert.notEqual(JSON.stringify(out2.content.descriptives), JSON.stringify(content.descriptives));
  assert.equal(JSON.stringify(generate(smallModel(), { at: AT })), JSON.stringify(dataset), 'the generator alone is deterministic too');
});

test('analysis A8: the output does not depend on the order in which respondents are listed', () => {
  const shuffled = { ...dataset, content: { ...dataset.content, respondents: [...dataset.content.respondents].reverse() } };
  assert.equal(JSON.stringify(analyze(shuffled, criteria, { k: TEST_K(5), at: AT })), JSON.stringify(run));
});

test('analysis A9: synthetic output says it is synthetic, never calls itself pilot data, and is provisional', () => {
  assert.equal(content.data.kind, 'synthetic');
  assert.match(content.data.statement, /Not pilot data/);
  assert.equal(run.provisional, true);
  assert.equal(content.minimum_group_size.basis, 'test-value');
  assert.match(content.minimum_group_size.note, /dq-006/);
  const text = JSON.stringify(run);
  assert.doesNotMatch(text.replace(/Not pilot data/g, ''), /pilot data/i);
  assert.doesNotMatch(JSON.stringify(dataset.content.statement).replace(/Not pilot data/g, ''), /pilot data/i);
  assert.equal(dataset.content.kind, 'synthetic');
  // The same holds for a dataset with a different seed and for a declared model: the word is never the dataset's own claim.
  const other = generate(smallModel({ seed: 'qa-x' }), { at: AT });
  assert.equal(other.content.kind, 'synthetic');
  assert.match(other.content.statement, /Not pilot data/);
});

test('analysis A10 (D4, fixed): a dataset generated from a provisional model is provisional', () => {
  assert.equal(model.provisional, true, 'the model is provisional');
  assert.equal(dataset.provisional, true);
});

test('analysis A11: no respondent id, answer record or free-text field leaves the output; ids are replaced and still absent', () => {
  const ids = dataset.content.respondents.map((r) => r.id);
  const text = JSON.stringify(run);
  for (const id of ids.slice(0, 50)) assert.ok(!text.includes(id), id);
  assert.doesNotMatch(text, /"answers"|"respondents":\[|"id":"r-/);
  // Ids that are easy to find (a name-like and a long number) in a pilot dataset: none appears in the output.
  const marked = asPilot(dataset);
  marked.content.respondents = marked.content.respondents.map((r, i) => ({ ...r, id: `QAperson-${String(i).padStart(4, '0')}-zq` }));
  const out = analyze(marked, FIXED(criteria), { at: AT, decisionLog: PILOT_LOG() });
  assert.doesNotMatch(JSON.stringify(out), /QAperson|zq"/);
  assert.equal(out.content.data.kind, 'pilot');
  assert.doesNotMatch(out.content.data.statement, /[Ss]ynthetic/);
});

test('analysis A12: the stored synthetic run holds the model, criteria and output, no respondent record and no pilot claim', () => {
  const store = path.join(tmp(), 'store');
  const { output } = runSynthetic(model, { criteria, k: 5, store });
  const files = fs.readdirSync(path.join(store, 'files'));
  assert.equal(files.length, 3);
  const all = files.map((f) => fs.readFileSync(path.join(store, 'files', f), 'utf8'));
  for (const text of all) {
    assert.doesNotMatch(text, /"id":\s*"r-\d+"|"answers"/);
  }
  const stored = files.map((f) => JSON.parse(fs.readFileSync(path.join(store, 'files', f), 'utf8'))).find((x) => x.schema === 'analysis-output@1');
  assert.equal(stored.provisional, true);
  assert.equal(JSON.stringify(stored.content), JSON.stringify(output.content));
  assert.doesNotMatch(JSON.stringify(stored).replace(/Not pilot data/g, ''), /pilot data/i);
});

test('analysis A13: group counts pass through suppression - no line has one hidden value, shown values are true counts of at least k, hidden cells show no size', () => {
  const counts = {};
  for (const r of dataset.content.respondents) ((counts[r.language] ??= {})[r.role ?? 'not asked'] ??= 0, counts[r.language][r.role ?? 'not asked']++);
  for (const k of [5, 7, 25]) {
    const out = analyze(dataset, criteria, { k: TEST_K(k), at: AT }).content.group_counts.language_by_role;
    const truth = trueTable(counts);
    const v = Object.fromEntries(out.cells.map((c) => [c.id, c]));
    for (const c of out.cells) {
      if (truth[c.id] < k) assert.equal(c.suppressed, true, `k=${k} ${c.id}`);
      if (c.suppressed) assert.deepEqual(Object.keys(c).sort(), ['id', 'shown', 'suppressed']);
      else assert.equal(c.n, truth[c.id]);
    }
    for (const [total, parts] of crossLines(out)) assert.notEqual([total, ...parts].filter((id) => v[id].suppressed).length, 1, `k=${k} ${total}`);
  }
  // Changed after review 2: the supervisor-form table covers only the respondents who were asked (elsewhere its
  // cells are structural zeros); a form group below k is still hidden.
  const asked = [...new Set(dataset.content.respondents.filter((r) => r.supervisor_form).map((r) => r.language))].sort();
  const smallestForm = Math.min(...Object.values(dataset.content.respondents.filter((r) => r.supervisor_form).reduce((a, r) => ({ ...a, [`${r.language}-${r.supervisor_form}`]: (a[`${r.language}-${r.supervisor_form}`] ?? 0) + 1 }), {})));
  const forms = analyze(dataset, criteria, { k: TEST_K(25), at: AT }).content.group_counts.language_by_supervisor_form;
  assert.deepEqual(forms.rows, asked);
  const above = analyze(dataset, criteria, { k: TEST_K(smallestForm + 1), at: AT }).content.group_counts.language_by_supervisor_form;
  assert.ok(above.cells.some((c) => c.suppressed), `k = ${smallestForm + 1} hides the smallest form group`);
});

test('analysis A14: a language group smaller than k gets no language-level statistics', () => {
  const k = 45; // en 60 and ru 60 reach it; he has 60 too, so use one group below it
  const small = smallModel({ groups: [
    { id: 'en', language: 'en', n: 80, roles: { teacher: 40, manager: 40 } },
    { id: 'he-m', language: 'he', supervisor_form: 'm', n: 12, roles: { teacher: 6, manager: 6 } },
    { id: 'he-f', language: 'he', supervisor_form: 'f', n: 12, roles: { teacher: 6, manager: 6 } },
    { id: 'ru', language: 'ru', n: 80, roles: { teacher: 40, manager: 40 } },
  ] });
  const out = analyze(generate(small, { at: AT }), criteria, { k: TEST_K(k), at: AT }).content;
  // Changed after E3 (blocking 2): a language block is written only where its row total is visible in the
  // suppressed table; with Hebrew hidden, one of English and Russian is hidden as its complement.
  const visible = out.group_counts.language_by_role.cells.filter((c) => /^[a-z]{2}\|\*$/.test(c.id) && !c.suppressed).map((c) => c.id.slice(0, 2)).sort();
  assert.ok(!visible.includes('he') && visible.length >= 1);
  assert.deepEqual(Object.keys(out.descriptives).filter((x) => x !== 'pooled').sort(), visible);
  assert.deepEqual(Object.keys(out.reliability).filter((x) => x !== 'pooled').sort(), visible);
  assert.deepEqual(Object.keys(out.cfa).filter((x) => x !== 'model' && x !== 'pooled').sort(), visible);
  assert.ok(!JSON.stringify(out).includes('"he"') || !/"he":\{/.test(JSON.stringify({ d: out.descriptives, r: out.reliability, c: out.cfa })));
  assert.ok(out.group_counts.language_by_role.cells.filter((c) => c.id.startsWith('he|')).every((c) => c.suppressed), 'every Hebrew cell is hidden, total included');
  assert.equal(out.invariance.languages.skipped, true, 'languages are not compared with a group below the minimum');
});

test('analysis A15 (D5, fixed): no count below k is shown for a language group - complete-case counts included', () => {
  const skipping = generate(smallModel({ skip_rate: 0.15 }), { at: AT });
  const out = analyze(skipping, criteria, { k: TEST_K(30), at: AT }).content;
  for (const [lang, facets] of Object.entries(out.reliability)) {
    // Per-language blocks state no count after the fix; a count that is stated is at least k.
    for (const [facet, r] of Object.entries(facets)) assert.ok(r.n === undefined || r.n >= 30, `reliability.${lang}.${facet}.n = ${r.n} is below k = 30`);
  }
});

test('analysis A16 (D6, fixed): when the whole sample is below k no count of it is shown', () => {
  // After the fix the analysis refuses a sample below k: nothing is reported at all.
  assert.throws(() => analyze(dataset, criteria, { k: TEST_K(200), at: AT }), /below the minimum group size/);
});

test('analysis A17: pilot analysis on owner-fixed criteria with the owner\'s decision works, is labelled pilot, and cites the decision', () => {
  const pilot = asPilot(dataset);
  const out = analyze(pilot, FIXED(criteria), { at: AT, decisionLog: PILOT_LOG() });
  assert.equal(out.content.data.kind, 'pilot');
  assert.deepEqual(out.content.minimum_group_size, { value: 5, basis: 'decision', decision: 'dl-100' });
  assert.equal(out.content.criteria.status, 'fixed');
  assert.deepEqual(validateFile(out, schemas), []);
});

test('analysis A18 (D7, fixed): an output built on a proposed ADR and an open estimator decision (dq-036, dq-037) stays provisional', () => {
  const out = analyze(asPilot(dataset), FIXED(criteria), { at: AT, decisionLog: PILOT_LOG() });
  assert.equal(out.provisional, true);
});

test('analysis A19: the code applies the criteria it is given and never changes them or the data', () => {
  const freeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
  const ds = freeze(structuredClone(dataset));
  const cr = freeze(structuredClone(criteria));
  const before = JSON.stringify([ds, cr]);
  const out = analyze(ds, cr, { k: TEST_K(5), at: AT });
  assert.equal(JSON.stringify([ds, cr]), before);
  assert.deepEqual(out.content.criteria, { id: cr.id, version: cr.version, status: 'test_only' });
  // Every failure cites the threshold that is in the criteria file.
  const t = cr.content.thresholds;
  for (const f of out.content.criteria_results.failures) {
    const name = f.criterion.replace(/^invariance_.*/, 'invariance');
    if (name in t) assert.equal(f.threshold, t[name], f.criterion);
  }
});

test('analysis A20: changing a threshold in the criteria file changes what fails, in the direction the criterion says', () => {
  const strict = structuredClone(criteria);
  strict.content.thresholds.min_std_loading = 0.99;
  strict.content.thresholds.min_item_total = 0.99;
  const lenient = structuredClone(criteria);
  lenient.content.thresholds.min_std_loading = 0;
  lenient.content.thresholds.min_item_total = -1;
  const failing = (c, name) => analyze(dataset, c, { k: TEST_K(5), at: AT }).content.criteria_results.failures.filter((f) => f.criterion === name).map((f) => f.item).sort();
  const items = dataset.content.items.map((i) => i.id).sort();
  assert.deepEqual(failing(strict, 'min_std_loading'), items);
  assert.deepEqual(failing(lenient, 'min_std_loading'), []);
  assert.deepEqual(failing(strict, 'min_item_total'), items);
  assert.deepEqual(failing(lenient, 'min_item_total'), []);
});

test('analysis A21: the output states the estimator and its limits, and that not-needed answers are handled apart', () => {
  assert.match(content.estimator.method, /ML/);
  assert.match(content.estimator.limits, /dq-037/);
  assert.match(content.estimator.missing, /listwise/);
  for (const s of content.descriptives.pooled) assert.ok('not_needed_share' in s && 'skipped_share' in s);
});

test('analysis A22: a dataset with an unknown group basis is refused whatever the kind (basis must be decision or test-value)', () => {
  for (const basis of ['guess', 'default', '', undefined, 'Decision', 'test_value']) {
    assert.throws(() => analyze(dataset, criteria, { k: { value: 10, basis }, at: AT }), /unknown basis/, String(basis));
  }
});

test('analysis A19 (re-review, fixed): pilot criteria fixed by an owner decision on another queue entry are refused', () => {
  const other = path.join(tmp(), 'log.yaml');
  fs.writeFileSync(other, '- id: dl-100\n  queue_entry: dq-006\n  decided_by: owner\n  option: k5\n- id: dl-200\n  queue_entry: dq-041\n  decided_by: owner\n  option: role and tenure after the scale\n');
  assert.throws(() => analyze(asPilot(dataset), FIXED(criteria), { at: AT, decisionLog: other }), /not the owner's decision on dq-037/);
  const none = path.join(tmp(), 'log2.yaml');
  fs.writeFileSync(none, '- id: dl-100\n  queue_entry: dq-006\n  decided_by: owner\n  option: k5\n- id: dl-200\n  queue_entry: null\n  decided_by: owner\n  option: fix\n');
  assert.throws(() => analyze(asPilot(dataset), FIXED(criteria), { at: AT, decisionLog: none }), /not the owner's decision on dq-037/);
});

// Integer ranges of the hidden inner cells of a suppressed cross-table, by
// exhaustive search over the cells the output hides (small tables only).
function integerRanges(out, cap = 2e5) {
  const shown = new Map(out.cells.filter((c) => !c.suppressed).map((c) => [c.id, c.n]));
  const inner = out.rows.flatMap((r) => out.columns.map((c) => `${r}|${c}`));
  const hid = inner.filter((id) => !shown.has(id));
  const val = new Map(inner.filter((id) => shown.has(id)).map((id) => [id, shown.get(id)]));
  const lo = new Map(hid.map((id) => [id, Infinity]));
  const hi = new Map(hid.map((id) => [id, -Infinity]));
  const total = (cells) => cells.reduce((a, id) => a + (val.get(id) ?? 0), 0);
  const fits = (line, cells) => !shown.has(line) || shown.get(line) === total(cells);
  const row = (r) => out.columns.map((c) => `${r}|${c}`);
  const col = (c) => out.rows.map((r) => `${r}|${c}`);
  const bound = shown.has('*|*') ? shown.get('*|*') : 10 * inner.length;
  let nodes = 0;
  const dfs = (i) => {
    if (++nodes > cap) return;
    if (i === hid.length) {
      if (out.rows.every((r) => fits(`${r}|*`, row(r))) && out.columns.every((c) => fits(`*|${c}`, col(c))) && fits('*|*', inner)) {
        for (const id of hid) { lo.set(id, Math.min(lo.get(id), val.get(id))); hi.set(id, Math.max(hi.get(id), val.get(id))); }
      }
      return;
    }
    const id = hid[i];
    const [r, c] = id.split('|');
    let max = bound - total(inner);
    if (shown.has(`${r}|*`)) max = Math.min(max, shown.get(`${r}|*`) - total(row(r)));
    if (shown.has(`*|${c}`)) max = Math.min(max, shown.get(`*|${c}`) - total(col(c)));
    for (let v = 0; v <= max; v++) { val.set(id, v); dfs(i + 1); }
    val.delete(id);
  };
  dfs(0);
  return nodes > cap ? null : hid.map((id) => ({ id, lo: lo.get(id), hi: hi.get(id) }));
}

test('suppression S11 (re-review, important 1): every hidden cell keeps an integer range at least k wide; no empty cell is pinned to zero', () => {
  // The review's example: the linear audit alone pinned three empty cells to zero.
  const example = suppressCrossTab({ r0: { c0: 4, c1: 157, c2: 4 }, r1: { c0: 66, c2: 0 }, r2: { c0: 65, c2: 148 } }, 4);
  assert.ok(example.cells.filter((c) => !c.suppressed).every((c) => c.n >= 4));
  const rng = seededRandom('S11');
  const int = (a, b) => a + Math.floor(rng.uniform() * (b - a + 1));
  // 3 x 3 tables with many small cells: the shape where the linear audit alone
  // leaves ranges narrower than k (33 cells in 292 such tables in a scratch run).
  let checked = 0;
  for (let t = 0; t < 120; t++) {
    const k = int(2, 5);
    const counts = {};
    for (let r = 0; r < 3; r++) { counts[`r${r}`] = {}; for (let c = 0; c < 3; c++) counts[`r${r}`][`c${c}`] = rng.uniform() < 0.45 ? int(0, 3) : int(0, 30); }
    const columns = [...new Set(Object.values(counts).flatMap((x) => Object.keys(x)))].sort();
    if (Object.values(counts).reduce((s, x) => s + Object.values(x).reduce((a, b) => a + b, 0), 0) < k) continue;
    const ranges = integerRanges(suppressCrossTab(counts, k, { columns }), 4e5);
    if (!ranges) continue;
    checked++;
    for (const { id, lo, hi } of ranges) assert.ok(hi - lo >= k, `${JSON.stringify(counts)} k=${k}: ${id} is in ${lo}..${hi}`);
  }
  assert.ok(checked >= 30, `only ${checked} tables small enough to search`);
});
