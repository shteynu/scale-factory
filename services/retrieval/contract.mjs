import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectRetrieval, normalize } from './interface.mjs';

/**
 * Contract tests of the E9 retrieval interface, for any implementation
 * (retrieval-corpus, Swapping implementations). They are written from the
 * contract draft, not from the stub: each case names the rule it holds.
 *
 *   node services/retrieval/contract.mjs <module exporting createRetrieval>
 *
 * runs them against the owner's implementation; `contract.test.mjs` runs
 * them against the stub. A case marked `stubGap` is a requirement the
 * lexical stub does not meet by design (cross-language search); it is
 * reported as a known gap for the stub and as a failure for any other
 * implementation.
 *
 * Not covered here: search quality (the quality set in `evals/retrieval/`)
 * and the recorded citations (`verifyRecordedCitations` below, run by QA
 * when an implementation is swapped in).
 */

const TEXT_EN = [
  'Perceived supervisor support is the degree to which employees believe that supervisors value their contributions and care about their well-being.',
  'Supervisors act as agents of the organization, so employees read supervisor support as a sign of organizational support.',
  'Exhaus-\ntion is the central dimension of burn­out, and “support” from a supervisor buffers it.',
].join('\n\n');
const TEXT_RU = 'Поддержка руководителя - это степень, в которой сотрудники считают, что руководитель ценит их вклад и заботится об их благополучии.';
const TEXT_TWIN = 'Instrumental support means that the supervisor helps with the task itself.';

/** Writes the fixture corpus in the `corpus/` layout and returns its directory. */
export function fixtureCorpus() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-contract-'));
  const sources = [
    ['src-en', { language: 'en', constructs: ['supervisor-support'] }, TEXT_EN],
    ['src-ru', { language: 'ru', constructs: ['supervisor-support'], access: 'paid', verification: 'C' }, TEXT_RU],
    ['twin-a', { language: 'en', constructs: ['instrumental'] }, TEXT_TWIN],
    ['twin-b', { language: 'en', constructs: ['instrumental'] }, TEXT_TWIN],
  ];
  for (const [id, meta, text] of sources) {
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({
      source_id: id, title: `Fixture ${id}`, authors: ['A. Author'], year: 2020, access: 'open_access', verification: 'V', url: null, ...meta,
    }));
    fs.writeFileSync(path.join(dir, `${id}.txt`), text);
  }
  return dir;
}

const errorCode = (fn) => {
  try {
    fn();
  } catch (error) {
    return error.code;
  }
  return null;
};
const source = (r, id) => r.list_sources().sources.find((s) => s.source_id === id);
const span = (r, id, start, end) => `${id}@${source(r, id).version}:${start}-${end}`;
const indexIn = (r, id, phrase) => r.get({ fragment_id: span(r, id, 0, 1), context_chars: 1e6 }).text.indexOf(phrase);

/** The cases; `open()` returns a fresh implementation over the fixture corpus. */
export const CONTRACT_CASES = [
  ['every response carries the same corpus_version', async (open) => {
    const r = await open();
    const v = r.list_sources().corpus_version;
    assert.ok(v);
    assert.equal(r.search({ query: 'supervisor support' }).corpus_version, v);
  }],
  ['the same request on the same corpus gives the same ordered list', async (open) => {
    const [r1, r2] = [await open(), await open()];
    const ids = (r) => r.search({ query: 'supervisor support employees', k: 10 }).hits.map((h) => h.fragment.fragment_id);
    assert.deepEqual(ids(r1), ids(r1));
    assert.deepEqual(ids(r1), ids(r2), 'a fresh load of the same corpus keeps fragment ids and order');
  }],
  ['equal scores break by fragment_id ascending', async (open) => {
    const r = await open();
    const hits = r.search({ query: 'instrumental support task', filters: { constructs: ['instrumental'] } }).hits.map((h) => h.fragment.source_id);
    assert.deepEqual(hits.slice(0, 2), ['twin-a', 'twin-b']);
  }],
  ['k is the maximum number of hits and must be 1 to 50', async (open) => {
    const r = await open();
    assert.ok(r.search({ query: 'support', k: 1 }).hits.length <= 1);
    assert.equal(errorCode(() => r.search({ query: 'support', k: 0 })), 'invalid_request');
    assert.equal(errorCode(() => r.search({ query: 'support', k: 51 })), 'invalid_request');
    assert.equal(errorCode(() => r.search({ query: '' })), 'invalid_request');
  }],
  ['a request for another corpus version is refused', async (open) => {
    const r = await open();
    assert.equal(errorCode(() => r.search({ query: 'support', corpus_version: 'not-this-one' })), 'corpus_version_mismatch');
  }],
  ['filters restrict by source language, construct and access', async (open) => {
    const r = await open();
    assert.ok(r.search({ query: 'руководителя', filters: { languages: ['ru'] } }).hits.every((h) => h.fragment.language === 'ru'));
    assert.deepEqual(r.list_sources({ filters: { access: ['paid'] } }).sources.map((s) => s.source_id), ['src-ru']);
    assert.ok(r.search({ query: 'support', filters: { constructs: ['instrumental'] } }).hits.every((h) => h.fragment.source_id.startsWith('twin-')));
  }],
  ['get resolves any valid span of a held version, whatever the chunking', async (open) => {
    const r = await open();
    const at = indexIn(r, 'src-en', 'agents of the organization');
    const fragment = r.get({ fragment_id: span(r, 'src-en', at, at + 26) });
    assert.equal(fragment.text, 'agents of the organization');
    assert.deepEqual(fragment.span, { start: at, end: at + 26 });
  }],
  ['get refuses a malformed id, an unknown source, a span outside the text and a version not held', async (open) => {
    const r = await open();
    assert.equal(errorCode(() => r.get({ fragment_id: 'no-colon' })), 'invalid_request');
    assert.equal(errorCode(() => r.get({ fragment_id: 'nobody@0123456789ab:0-5' })), 'unknown_fragment');
    assert.equal(errorCode(() => r.get({ fragment_id: span(r, 'src-en', 0, 1e7) })), 'unknown_fragment');
    assert.equal(errorCode(() => r.get({ fragment_id: 'src-en@00000000aaaa:0-5' })), 'version_gone');
  }],
  ['the text is normalized: line-end hyphens joined, soft hyphens removed, quotes unified', async (open) => {
    const r = await open();
    const text = r.get({ fragment_id: span(r, 'src-en', 0, 1), context_chars: 1e6 }).text;
    assert.equal(text, normalize(TEXT_EN));
    assert.ok(text.includes('Exhaustion is the central dimension of burnout, and "support"'));
  }],
  ['verify_quote accepts a verbatim quote after normalization and gives its span', async (open) => {
    const r = await open();
    const id = span(r, 'src-en', 0, indexIn(r, 'src-en', 'Supervisors act'));
    const result = r.verify_quote({ fragment_id: id, quote: '  employees   believe that\n supervisors value ' });
    assert.equal(result.ok, true);
    assert.ok(result.matched_span.start >= 0 && result.matched_span.end <= indexIn(r, 'src-en', 'Supervisors act'));
  }],
  ['verify_quote catches a changed word, a quote from another fragment, an ellipsis, a short quote and changed case', async (open) => {
    const r = await open();
    const first = span(r, 'src-en', 0, indexIn(r, 'src-en', 'Supervisors act'));
    const reason = (quote) => r.verify_quote({ fragment_id: first, quote }).reason;
    assert.equal(reason('employees believe that managers value their contributions'), 'not_found');
    assert.equal(reason('Supervisors act as agents of the organization'), 'not_found');
    assert.equal(reason('employees believe ... their contributions'), 'ellipsis_not_allowed');
    assert.equal(reason('employees'), 'too_short');
    assert.equal(reason('EMPLOYEES BELIEVE THAT SUPERVISORS VALUE'), 'not_found');
    assert.equal(r.verify_quote({ fragment_id: 'src-en@00000000aaaa:0-50', quote: 'Perceived supervisor support is' }).reason, 'version_gone');
  }],
  ['list_sources gives every source with its version', async (open) => {
    const r = await open();
    const { sources } = r.list_sources();
    assert.deepEqual(sources.map((s) => s.source_id).sort(), ['src-en', 'src-ru', 'twin-a', 'twin-b']);
    assert.ok(sources.every((s) => typeof s.version === 'string' && s.version.length >= 8));
  }],
  ['a query in one language finds a fragment in another', async (open) => {
    const r = await open();
    const hits = r.search({ query: 'степень, в которой руководитель ценит вклад и заботится о благополучии', filters: { languages: ['en'] }, k: 3 }).hits;
    assert.ok(hits.some((h) => h.fragment.source_id === 'src-en'), 'a Russian query finds the English definition');
  }, { stubGap: 'the stub is lexical; cross-language search is required of the real implementation' }],
];

/** Runs the cases; returns `[{ name, ok, gap?, error? }]`. */
export async function runContract(open, { stub = false } = {}) {
  const results = [];
  for (const [name, run, meta = {}] of CONTRACT_CASES) {
    try {
      await run(open);
      results.push({ name, ok: true });
    } catch (error) {
      if (stub && meta.stubGap) results.push({ name, ok: true, gap: meta.stubGap });
      else results.push({ name, ok: false, error: error.message });
    }
  }
  return results;
}

/**
 * After a swap: `verify_quote` on every citation recorded in a store's
 * construct specifications. A citation that no longer verifies is a
 * normalization defect of the new implementation, not a citation to rewrite.
 */
export function verifyRecordedCitations(retrieval, storeFilesDir) {
  const failures = [];
  let checked = 0;
  for (const name of fs.readdirSync(storeFilesDir).filter((f) => f.startsWith('spec-')).sort()) {
    const file = JSON.parse(fs.readFileSync(path.join(storeFilesDir, name), 'utf8'));
    const walk = (node) => {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      if (typeof node.fragment === 'string' && typeof node.quote === 'string') {
        checked++;
        const result = retrieval.verify_quote({ fragment_id: node.fragment, quote: node.quote });
        if (!result.ok) failures.push(`${name}: ${node.fragment}: ${result.reason}`);
      }
      Object.values(node).forEach(walk);
    };
    walk(file.content);
  }
  return { checked, failures };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const implementation = process.argv[2];
  if (!implementation) {
    console.error('usage: contract.mjs <module exporting createRetrieval({ dir })> | stub');
    process.exit(2);
  }
  const dir = fixtureCorpus();
  const results = await runContract(() => connectRetrieval({ dir, implementation }), { stub: implementation === 'stub' });
  for (const r of results) console.log(`${r.ok ? (r.gap ? 'gap ' : 'ok  ') : 'FAIL'} ${r.name}${r.error ? `: ${r.error}` : ''}${r.gap ? ` (${r.gap})` : ''}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(`${results.length - failed} of ${results.length} contract cases hold`);
  process.exit(failed ? 1 : 0);
}
