import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalize, normalizeQuote } from './normalize.mjs';
import { chunk, createRetrieval, parseFragmentId } from './retrieval.mjs';

// Normalization: input -> output examples (ADR-E9 draft, section 4). The
// owner's implementation must pass the same table.
const EXAMPLES = [
  ['NFC', 'café', 'café'],
  ['soft hyphen', 'exhaus­tion', 'exhaustion'],
  ['line-end hyphen', 'exhaus-\ntion', 'exhaustion'],
  ['line-end hyphen with spaces and CRLF', 'exhaus- \r\n  tion', 'exhaustion'],
  ['a dash between words stays', 'well-being', 'well-being'],
  ['whitespace', 'a \t\n\n  b', 'a b'],
  ['double quotes', '“a” «b» „c” ״', '"a" "b" "c" "'],
  ['apostrophes', 'it’s ‘x’ ׳', "it's 'x' '"],
  ['dashes', 'a – b — c', 'a - b - c'],
  ['Hebrew points removed', 'שָׁלוֹם', 'שלום'],
  ['Hebrew maqaf stays', 'ב־ית', 'ב־ית'],
  ['direction marks removed', 'a‎b‏c⁧d⁩', 'abcd'],
  ['case is kept', 'Burnout BURNOUT', 'Burnout BURNOUT'],
  ['Russian unchanged', 'Выгорание — это', 'Выгорание - это'],
];

for (const [name, input, output] of EXAMPLES) {
  test(`normalize: ${name}`, () => assert.equal(normalize(input), output));
}

test('a quote is normalized and trimmed', () => {
  assert.equal(normalizeQuote('  “support”  '), '"support"');
});

// A small fixture corpus

const TEXT_A = [
  'Perceived supervisor support is the degree to which employees believe that supervisors value their contributions and care about their well-being.',
  'Supervisors act as agents of the organization.',
  'Employees therefore read supervisor support as a sign of organizational support.',
].join('\n\n');
const TEXT_B = 'Burnout is a response to chronic workplace stressors. Exhaustion is its central dimension.';
const TEXT_C = 'Поддержка руководителя связана с намерением уйти. Руководитель ценит вклад сотрудника.';

function corpus(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-corpus-'));
  for (const [id, meta, text] of files) {
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify({
      source_id: id, title: `Title ${id}`, authors: ['A. Author'], year: 2020, language: 'en', access: 'open_access',
      verification: 'V', url: null, constructs: [], ...meta,
    }));
    fs.writeFileSync(path.join(dir, `${id}.txt`), text);
  }
  return dir;
}

const standard = () => corpus([
  ['src-a', { constructs: ['supervisor-support'] }, TEXT_A],
  ['src-b', { constructs: ['burnout'], verification: 'K', access: 'paid' }, TEXT_B],
  ['src-c', { constructs: ['supervisor-support'], language: 'ru', verification: 'C' }, TEXT_C],
]);

test('search finds the defining fragment first and labels the match lexical', () => {
  const r = createRetrieval({ dir: standard() });
  const res = r.search({ query: 'supervisor support well-being' });
  assert.equal(res.corpus_version, r.corpus_version);
  assert.equal(res.hits[0].fragment.source_id, 'src-a');
  assert.deepEqual(res.hits[0].matched_by, ['lexical']);
  assert.deepEqual(res.hits.map((h) => h.rank), res.hits.map((_, i) => i + 1));
});

test('search is deterministic and breaks ties by fragment id', () => {
  const dir = corpus([['src-y', {}, 'Same words here.'], ['src-x', {}, 'Same words here.']]);
  const a = createRetrieval({ dir }).search({ query: 'same words' });
  const b = createRetrieval({ dir }).search({ query: 'same words' });
  assert.deepEqual(a, b);
  assert.deepEqual(a.hits.map((h) => h.fragment.source_id), ['src-x', 'src-y']);
});

test('search filters by language, construct, access and minimum verification', () => {
  const r = createRetrieval({ dir: standard() });
  const ids = (filters, query = 'support burnout руководителя') => [...new Set(r.search({ query, filters }).hits.map((h) => h.fragment.source_id))].sort();
  assert.deepEqual(ids({ languages: ['ru'] }), ['src-c']);
  assert.deepEqual(ids({ constructs: ['burnout'] }), ['src-b']);
  assert.deepEqual(ids({ access: ['open_access'] }), ['src-a', 'src-c']);
  assert.deepEqual(ids({ min_verification: 'C' }), ['src-a', 'src-c']);
  assert.deepEqual(ids({ min_verification: 'V' }), ['src-a']);
  assert.deepEqual(ids({ source_ids: ['src-b'] }), ['src-b']);
});

test('search refuses a bad request and a corpus version mismatch, visibly', () => {
  const r = createRetrieval({ dir: standard() });
  assert.throws(() => r.search({ query: '' }), (e) => e.code === 'invalid_request');
  assert.throws(() => r.search({ query: 'x', k: 51 }), (e) => e.code === 'invalid_request');
  assert.throws(() => r.search({ query: 'x', filters: { year: 2020 } }), (e) => e.code === 'invalid_request');
  assert.throws(() => r.search({ query: 'x', corpus_version: 'other' }), (e) => e.code === 'corpus_version_mismatch');
  assert.equal(r.search({ query: 'x', corpus_version: r.corpus_version }).hits.length, 0);
});

test('get resolves any valid span of the current version, whatever the chunking', () => {
  const dir = standard();
  const small = createRetrieval({ dir, chunkSize: 40 });
  const large = createRetrieval({ dir, chunkSize: 5000 });
  const [hit] = small.search({ query: 'agents of the organization' }).hits;
  const fromLarge = large.get({ fragment_id: hit.fragment.fragment_id });
  assert.equal(fromLarge.text, hit.fragment.text);
  const { source_id, version } = parseFragmentId(hit.fragment.fragment_id);
  const arbitrary = large.get({ fragment_id: `${source_id}@${version}:0-9` });
  assert.equal(arbitrary.text, 'Perceived');
  const wider = large.get({ fragment_id: `${source_id}@${version}:10-20`, context_chars: 10 });
  assert.deepEqual(wider.span, { start: 10, end: 20 });
  assert.equal(wider.text, 'Perceived supervisor support i');
});

test('get refuses unknown sources, spans outside the text, and versions no longer held', () => {
  const dir = standard();
  const r = createRetrieval({ dir });
  const v = r.list_sources().sources.find((s) => s.source_id === 'src-a').version;
  assert.throws(() => r.get({ fragment_id: 'nope@abcdef12:0-5' }), (e) => e.code === 'unknown_fragment');
  assert.throws(() => r.get({ fragment_id: `src-a@${v}:0-99999` }), (e) => e.code === 'unknown_fragment');
  assert.throws(() => r.get({ fragment_id: 'src-a:0-5' }), (e) => e.code === 'invalid_request');
  fs.appendFileSync(path.join(dir, 'src-a.txt'), ' A new sentence.');
  const changed = createRetrieval({ dir });
  assert.throws(() => changed.get({ fragment_id: `src-a@${v}:0-9` }), (e) => e.code === 'version_gone');
  assert.notEqual(changed.corpus_version, r.corpus_version);
});

test('verify_quote accepts a verbatim quote after normalization and gives its span', () => {
  const r = createRetrieval({ dir: standard() });
  const [hit] = r.search({ query: 'supervisors value their contributions' }).hits;
  const quote = 'supervisors value their contributions and care about their well‑being';
  const ok = r.verify_quote({ fragment_id: hit.fragment.fragment_id, quote: '  supervisors   value their\ncontributions  ' });
  assert.equal(ok.ok, true);
  const text = r.get({ fragment_id: `${hit.fragment.source_id}@${hit.fragment.source_version}:${ok.matched_span.start}-${ok.matched_span.end}` }).text;
  assert.equal(text, 'supervisors value their contributions');
  assert.equal(r.verify_quote({ fragment_id: hit.fragment.fragment_id, quote }).reason, 'not_found', 'a non-breaking hyphen is not a hyphen');
});

test('verify_quote catches an invented, short, elided or case-changed quote', () => {
  const r = createRetrieval({ dir: standard() });
  const [hit] = r.search({ query: 'supervisor support degree' }).hits;
  const id = hit.fragment.fragment_id;
  const check = (quote) => r.verify_quote({ fragment_id: id, quote }).reason;
  assert.equal(check('supervisors deeply value every single contribution'), 'not_found');
  assert.equal(check('Supervisors value their contributions'), 'not_found');
  assert.equal(check('care about'), 'too_short');
  assert.equal(check('the degree to which ... care about their well-being'), 'ellipsis_not_allowed');
  assert.equal(check('the degree to which… care about their well-being'), 'ellipsis_not_allowed');
  assert.equal(r.verify_quote({ fragment_id: 'nope@abcdef12:0-5', quote: 'x'.repeat(30) }).reason, 'unknown_fragment');
});

test('a quote must lie inside the cited fragment, not elsewhere in the source', () => {
  const r = createRetrieval({ dir: standard(), chunkSize: 40 });
  const hits = r.search({ query: 'agents of the organization', filters: { source_ids: ['src-a'] } }).hits;
  const fragment = hits.find((h) => h.fragment.text.includes('agents of the organization')).fragment;
  assert.equal(r.verify_quote({ fragment_id: fragment.fragment_id, quote: 'Perceived supervisor support is the degree' }).reason, 'not_found');
});

test('list_sources reports versions and the corpus version, and filters', () => {
  const r = createRetrieval({ dir: standard() });
  const all = r.list_sources();
  assert.equal(all.sources.length, 3);
  assert.ok(all.sources.every((s) => /^[0-9a-f]{12}$/.test(s.version)));
  assert.deepEqual(r.list_sources({ filters: { languages: ['ru'] } }).sources.map((s) => s.source_id), ['src-c']);
});

test('a source with bad metadata or no text is refused at load', () => {
  const dir = corpus([['src-a', { language: 'de' }, TEXT_A]]);
  assert.throws(() => createRetrieval({ dir }), /language/);
  const dir2 = corpus([['src-a', {}, TEXT_A]]);
  fs.rmSync(path.join(dir2, 'src-a.txt'));
  assert.throws(() => createRetrieval({ dir: dir2 }), /no text file/);
});

test('chunks cover the text in whole sentences without gaps beyond spaces', () => {
  const text = normalize(TEXT_A);
  const spans = chunk(text, 60);
  assert.ok(spans.length > 1);
  assert.equal(spans[0][0], 0);
  assert.equal(spans.at(-1)[1], text.length);
  for (let i = 1; i < spans.length; i++) assert.equal(text.slice(spans[i - 1][1], spans[i][0]).trim(), '');
});
