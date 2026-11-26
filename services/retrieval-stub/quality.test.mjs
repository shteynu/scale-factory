import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRetrieval } from './retrieval.mjs';
import { compareToBaseline, locateExpected, runQualitySet } from './quality.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

// The harness on a fixture corpus.

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quality-'));
  const meta = (id) => ({ source_id: id, title: id, authors: [], year: null, language: 'en', access: 'open_access', verification: 'V', url: null, constructs: ['x'] });
  fs.writeFileSync(path.join(dir, 'a.json'), JSON.stringify(meta('a')));
  fs.writeFileSync(path.join(dir, 'a.txt'), 'Supervisor support is care shown by the supervisor. Unrelated sentence about lunch breaks and parking.');
  fs.writeFileSync(path.join(dir, 'b.json'), JSON.stringify(meta('b')));
  fs.writeFileSync(path.join(dir, 'b.txt'), 'Coworkers can be supportive too, in their own way, at work.');
  return createRetrieval({ dir, chunkSize: 40 });
}

test('quality: a question is scored by source and quote, not by fragment id', () => {
  const r = fixture();
  const set = { set: 't', questions: [
    { id: 'q1', query: 'supervisor support', expected: [{ source_id: 'a', quote: 'Supervisor support is care shown by the supervisor' }] },
    { id: 'q2', query: 'parking', expected: [{ source_id: 'b', quote: 'Coworkers can be supportive too' }] },
  ] };
  const result = runQualitySet(r, set);
  assert.deepEqual(result.per_question.q1.ranks, [1]);
  assert.equal(result.per_question.q1.rr, 1);
  assert.equal(result.per_question.q2.recall, 0);
  assert.equal(result.recall_at_k, 0.5);
  assert.equal(result.mrr, 0.5);
});

test('quality: a set whose quote is not in its source is defective and is not scored', () => {
  const r = fixture();
  const set = { set: 't', questions: [{ id: 'q1', query: 'x', expected: [{ source_id: 'a', quote: 'a quote that is not in the source text' }, { source_id: 'zz', quote: 'whatever is long enough here' }] }] };
  assert.deepEqual(locateExpected(r, set).problems, ['q1[0]: quote not found in a', 'q1[1]: no source "zz" in the corpus']);
  assert.throws(() => runQualitySet(r, set), /defective/);
});

test('quality: the gate fails on a drop from the baseline, not on an absolute value', () => {
  const result = { recall_at_k: 0.5, mrr: 0.4, per_question: { q1: { recall: 0, rr: 0 } } };
  assert.equal(compareToBaseline(result, { recall_at_k: 0.5, mrr: 0.4 }).ok, true);
  const drop = compareToBaseline(result, { recall_at_k: 0.6, mrr: 0.4, per_question: { q1: { recall: 1, rr: 1 } } });
  assert.equal(drop.ok, false);
  assert.deepEqual(drop.dropped, ['q1']);
});

// The supervisor-support set on the repository corpus.

const set = readJson('evals/retrieval/supervisor-support.json');
const baseline = readJson('evals/retrieval/baseline-stub.json');
const corpus = createRetrieval({ dir: path.join(root, 'corpus') });

test('quality set: every expected quote is verbatim in its source', () => {
  assert.deepEqual(locateExpected(corpus, set).problems, []);
});

test('quality set: ids are unique and every question has expected evidence', () => {
  const ids = set.questions.map((q) => q.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const q of set.questions) assert.ok(q.expected.length > 0, q.id);
});

test('quality set: the stub does not drop below its recorded baseline', () => {
  const result = runQualitySet(corpus, set);
  assert.equal(baseline.corpus_version, corpus.corpus_version, 'the corpus changed: rerun the set and record a new baseline deliberately');
  const gate = compareToBaseline(result, baseline);
  assert.ok(gate.ok, gate.failures.join('; '));
  assert.deepEqual(gate.dropped, []);
});
