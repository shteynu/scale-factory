import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTRACT_CASES, fixtureCorpus, runContract, verifyRecordedCitations } from './contract.mjs';
import { conform, connectRetrieval, openRetrieval } from './interface.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = fixtureCorpus();

for (const [name, run, meta = {}] of CONTRACT_CASES) {
  if (meta.stubGap) test(`contract on the stub: ${name}`, { todo: meta.stubGap }, () => run(() => openRetrieval({ dir })));
  else test(`contract on the stub: ${name}`, () => run(() => openRetrieval({ dir })));
}

test('the contract runner reports the stub gap as a gap and fails a broken implementation', async () => {
  const onStub = await runContract(() => openRetrieval({ dir }), { stub: true });
  assert.ok(onStub.every((r) => r.ok));
  assert.equal(onStub.filter((r) => r.gap).length, 1);
  const lying = () => {
    const real = openRetrieval({ dir });
    return { ...real, corpus_version: real.corpus_version, list_sources: (q) => real.list_sources(q), verify_quote: () => ({ ok: true }), search: (q) => real.search(q), get: (q) => real.get(q) };
  };
  const results = await runContract(lying);
  assert.ok(results.some((r) => !r.ok && /verify_quote/.test(r.name)));
});

test('conform refuses a response that breaks the contract, as unavailable', () => {
  const impl = conform({
    corpus_version: 'x',
    search: () => ({ hits: [] }),
    get: () => ({ fragment_id: 'bad' }),
    verify_quote: () => ({ ok: false, reason: 'looks_different' }),
    list_sources: () => ({ corpus_version: 'x', sources: [] }),
  });
  for (const call of [() => impl.search({ query: 'a' }), () => impl.get({ fragment_id: 'a@00000000:0-1' }), () => impl.verify_quote({})]) {
    assert.throws(call, (e) => e.code === 'unavailable');
  }
});

test('an untyped error from an implementation becomes a typed one', () => {
  const impl = conform({ corpus_version: 'x', search: () => { throw new Error('socket closed'); } });
  assert.throws(() => impl.search({ query: 'a' }), (e) => e.code === 'unavailable' && /socket closed/.test(e.message));
});

test('an implementation that cannot be loaded is a visible error, not a fallback to the stub', async () => {
  await assert.rejects(connectRetrieval({ dir, implementation: path.join(os.tmpdir(), 'no-such-retrieval.mjs') }), (e) => e.code === 'unavailable');
  const noFactory = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-impl-')), 'impl.mjs');
  fs.writeFileSync(noFactory, 'export const nothing = 1;\n');
  await assert.rejects(connectRetrieval({ dir, implementation: noFactory }), (e) => e.code === 'unavailable');
});

test('a module implementation is loaded through the same interface', async () => {
  const impl = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sf-impl-')), 'impl.mjs');
  fs.writeFileSync(impl, `export { createRetrieval } from ${JSON.stringify(path.join(root, 'services/retrieval-stub/retrieval.mjs'))};\n`);
  const results = await runContract(() => connectRetrieval({ dir, implementation: impl }), { stub: true });
  assert.ok(results.every((r) => r.ok));
});

test('every citation recorded in the supervisor-support specifications verifies through the interface', () => {
  const retrieval = openRetrieval({ dir: path.join(root, 'corpus') });
  const { checked, failures } = verifyRecordedCitations(retrieval, path.join(root, 'runs/supervisor-support/store/files'));
  assert.ok(checked > 0);
  assert.deepEqual(failures, []);
});
