import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openRetrieval } from './interface.mjs';

// The repository corpus (`corpus/`, binding Paths) must load through the interface, and
// every source must say where its text was opened (source-research).
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../corpus');
const r = openRetrieval({ dir });
const { sources } = r.list_sources();

test('corpus: loads, and every .json has its .txt and the reverse', () => {
  assert.ok(sources.length > 0);
  const stems = (ext) => fs.readdirSync(dir).filter((f) => f.endsWith(ext)).map((f) => f.slice(0, -ext.length)).sort();
  assert.deepEqual(stems('.json'), stems('.txt'));
});

test('corpus: every source records the URL it was opened at', () => {
  for (const s of sources) {
    assert.equal(s.retrieved?.state, 'opened', s.source_id);
    assert.equal(s.retrieved.url_opened, s.url, s.source_id);
    assert.match(s.retrieved.date, /^\d{4}-\d{2}-\d{2}$/, s.source_id);
  }
});

test('corpus: no paid source is stored', () => {
  assert.deepEqual(sources.filter((s) => s.access === 'paid').map((s) => s.source_id), []);
});

test('corpus: supervisor support is searchable and a known quote verifies', () => {
  const tagged = r.list_sources({ filters: { constructs: ['supervisor-support'] } }).sources;
  assert.ok(tagged.length >= 5);
  const { hits } = r.search({ query: 'managers support their staff', k: 3, filters: { source_ids: ['hse-management-standards-support'] } });
  assert.ok(hits.length > 0);
  const quote = 'Systems are in place to enable and encourage managers to support their staff';
  assert.deepEqual(r.verify_quote({ fragment_id: hits[0].fragment.fragment_id, quote }).ok, true);
});
