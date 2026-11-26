import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRetrieval } from '../retrieval-stub/retrieval.mjs';
import { loadComparisonSet, matchItems, rightsGuardRole, similarity } from './rights-guard.mjs';
import { loadSchemas, validateFile } from './schemas.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const retrieval = createRetrieval({ dir: path.join(root, 'corpus') });
const comparisonFile = path.join(root, 'corpus/comparison/comparison-set.json');

test('rights: every comparison item is quoted verbatim from a corpus source', () => {
  assert.deepEqual(loadComparisonSet(comparisonFile, retrieval).problems, []);
});

test('rights: an organization item adapted to the supervisor is still a match', () => {
  assert.equal(similarity('My supervisor really cares about my well-being.', 'My organization really cares about my well-being'), 1);
});

test('rights: a close paraphrase is flagged, an independent item passes', () => {
  const { set } = loadComparisonSet(comparisonFile, retrieval);
  const [close, own] = matchItems([
    { id: 'x-1', text_en: 'How often does your supervisor listen to your problems at work?' },
    { id: 'x-2', text_en: 'When I needed it, my supervisor gave me time to finish an urgent task.' },
  ], set);
  assert.equal(close.flagged, true);
  assert.equal(close.best.card, 'copsoq-iii');
  assert.equal(own.flagged, false);
});

test('rights: the guard writes a valid rights-check with coverage and a question per flag', async () => {
  const packet = {
    id: 'packet-t', version: 1, provisional: true,
    content: { construct_spec: { id: 's', version: 2 }, items: [
      { id: 'x-1', facet: 'emotional', text_en: 'How often does your supervisor listen to your problems at work?', response_type: 'frequency', keying: 'positive' },
      { id: 'x-2', facet: 'instrumental', text_en: 'When I needed it, my supervisor gave me time to finish an urgent task.', response_type: 'frequency', keying: 'positive' },
    ] },
  };
  const [file] = await rightsGuardRole({ retrieval, comparisonFile, at: () => '2026-11-26T12:00:00Z' })({ inputs: [packet] });
  assert.deepEqual(validateFile(file, loadSchemas()), []);
  assert.deepEqual(file.content.results.map((r) => r.outcome), ['flagged', 'pass']);
  assert.equal(file.content.rights_questions.length, 1);
  assert.match(file.content.coverage, /Not covered: hse-ms-it/);
});
