import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NORMALIZER_VERSION, normalize, normalizeQuote } from './normalize.mjs';

/**
 * Temporary stub of the retrieval interface (ADR-E9 draft; the kit's
 * retrieval-corpus skill). The owner writes the real search; roles depend
 * only on the four operations here, so replacing the stub changes no role.
 *
 * What the stub does not do, by design: semantic or cross-language search
 * (it is lexical BM25 only, `matched_by: ['lexical']`), page numbers and
 * section paths (null and []), and older source versions (`version_gone`).
 *
 * Corpus layout: for every source, `<source_id>.json` (the Source fields
 * except `version` and `ingested_at`) and `<source_id>.txt` (its text).
 */

export const MIN_QUOTE_LENGTH = 20;
const VERIFICATION_RANK = { V: 3, C: 2, K: 1 };
const LANGS = ['he', 'en', 'ru'];
const ACCESS = ['open_access', 'paid', 'library'];

export class RetrievalError extends Error {
  constructor(code, message) {
    super(`${code}: ${message}`);
    this.code = code;
  }
}

const sha = (text) => createHash('sha256').update(text).digest('hex');

/** Splits normalized text into fragments of whole sentences, at most `size` characters where possible. */
export function chunk(text, size = 900) {
  const spans = [];
  const boundaries = [...text.matchAll(/[.!?;:]["')\]]?(?= )/gu)].map((m) => m.index + m[0].length);
  let start = 0;
  let last = 0;
  for (const b of [...boundaries, text.length]) {
    if (b - start > size && last > start) {
      spans.push([start, last]);
      start = last;
    }
    last = b;
  }
  if (start < text.length) spans.push([start, text.length]);
  return spans
    .map(([s, e]) => {
      while (text[s] === ' ' && s < e) s++;
      while (text[e - 1] === ' ' && e > s) e--;
      return [s, e];
    })
    .filter(([s, e]) => e > s);
}

export function tokenize(text) {
  return (text.toLocaleLowerCase('und').match(/[\p{L}\p{N}]+/gu) ?? []);
}

export function parseFragmentId(id) {
  const m = typeof id === 'string' && id.match(/^([a-z0-9][a-z0-9-]*)@([0-9a-f]{8,}):(\d+)-(\d+)$/);
  if (!m) throw new RetrievalError('invalid_request', `"${id}" is not a fragment id <source_id>@<version>:<start>-<end>`);
  return { source_id: m[1], version: m[2], start: Number(m[3]), end: Number(m[4]) };
}

function checkSource(meta, file) {
  const problems = [];
  if (!/^[a-z0-9][a-z0-9-]*$/.test(meta.source_id ?? '')) problems.push('source_id');
  if (path.basename(file, '.json') !== meta.source_id) problems.push('file name differs from source_id');
  if (typeof meta.title !== 'string' || !meta.title) problems.push('title');
  if (!Array.isArray(meta.authors)) problems.push('authors');
  if (!(meta.year === null || Number.isInteger(meta.year))) problems.push('year');
  if (!LANGS.includes(meta.language)) problems.push('language');
  if (!ACCESS.includes(meta.access)) problems.push('access');
  if (!VERIFICATION_RANK[meta.verification]) problems.push('verification');
  if (!(meta.url === null || typeof meta.url === 'string')) problems.push('url');
  if (!Array.isArray(meta.constructs)) problems.push('constructs');
  if (problems.length > 0) throw new RetrievalError('invalid_request', `${file}: bad or missing ${problems.join(', ')}`);
}

/**
 * Loads the corpus in `dir` and returns the retrieval interface.
 * `ingestedAt` is fixed per load so that responses are reproducible.
 */
export function createRetrieval({ dir, ingestedAt = '1970-01-01T00:00:00Z', chunkSize = 900 }) {
  const sources = new Map();
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const meta = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    checkSource(meta, file);
    const textFile = path.join(dir, `${meta.source_id}.txt`);
    if (!fs.existsSync(textFile)) throw new RetrievalError('invalid_request', `${file}: no text file ${meta.source_id}.txt`);
    const text = normalize(fs.readFileSync(textFile, 'utf8'));
    const version = sha(text).slice(0, 12);
    sources.set(meta.source_id, { meta: { ...meta, version, ingested_at: ingestedAt }, text });
  }

  const corpusVersion = sha(JSON.stringify([NORMALIZER_VERSION, ...[...sources.values()].map((s) => `${s.meta.source_id}@${s.meta.version}`)])).slice(0, 16);

  const fragmentOf = (source, start, end, extra = 0) => {
    const from = Math.max(0, start - extra);
    const to = Math.min(source.text.length, end + extra);
    return {
      fragment_id: `${source.meta.source_id}@${source.meta.version}:${start}-${end}`,
      source_id: source.meta.source_id,
      source_version: source.meta.version,
      span: { start, end },
      text: source.text.slice(from, to),
      page_start: null,
      page_end: null,
      section_path: [],
      language: source.meta.language,
    };
  };

  // The lexical index: fragments of the current chunking, with BM25 statistics.
  const fragments = [];
  for (const source of sources.values()) {
    for (const [start, end] of chunk(source.text, chunkSize)) {
      const tokens = tokenize(source.text.slice(start, end));
      const tf = new Map();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      fragments.push({ source, start, end, tf, length: tokens.length });
    }
  }
  const df = new Map();
  for (const f of fragments) for (const t of f.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avgLength = fragments.reduce((n, f) => n + f.length, 0) / Math.max(1, fragments.length);

  function passes(meta, filters = {}) {
    if (filters.languages && !filters.languages.includes(meta.language)) return false;
    if (filters.source_ids && !filters.source_ids.includes(meta.source_id)) return false;
    if (filters.constructs && !filters.constructs.some((c) => meta.constructs.includes(c))) return false;
    if (filters.access && !filters.access.includes(meta.access)) return false;
    if (filters.min_verification && VERIFICATION_RANK[meta.verification] < VERIFICATION_RANK[filters.min_verification]) return false;
    return true;
  }

  function checkFilters(filters) {
    if (filters === undefined) return;
    const known = ['languages', 'source_ids', 'constructs', 'access', 'min_verification'];
    for (const key of Object.keys(filters)) if (!known.includes(key)) throw new RetrievalError('invalid_request', `unknown filter "${key}"`);
    if (filters.min_verification && !VERIFICATION_RANK[filters.min_verification]) throw new RetrievalError('invalid_request', 'min_verification must be V, C or K');
  }

  function checkCorpusVersion(requested) {
    if (requested !== undefined && requested !== corpusVersion) {
      throw new RetrievalError('corpus_version_mismatch', `requested ${requested}, corpus is ${corpusVersion}`);
    }
  }

  function resolve(id) {
    const { source_id, version, start, end } = parseFragmentId(id);
    const source = sources.get(source_id);
    if (!source) throw new RetrievalError('unknown_fragment', `no source "${source_id}"`);
    if (source.meta.version !== version) throw new RetrievalError('version_gone', `${source_id}@${version} is not held; current version is ${source.meta.version}`);
    if (!(start < end && end <= source.text.length)) throw new RetrievalError('unknown_fragment', `span ${start}-${end} is outside ${source_id}@${version}`);
    return { source, start, end };
  }

  return {
    corpus_version: corpusVersion,

    search({ query, k = 8, filters, corpus_version } = {}) {
      if (typeof query !== 'string' || !query.trim()) throw new RetrievalError('invalid_request', 'query must be a non-empty string');
      if (!Number.isInteger(k) || k < 1 || k > 50) throw new RetrievalError('invalid_request', 'k must be an integer from 1 to 50');
      checkFilters(filters);
      checkCorpusVersion(corpus_version);
      const terms = [...new Set(tokenize(normalize(query)))];
      const n = fragments.length;
      const scored = [];
      for (const f of fragments) {
        if (!passes(f.source.meta, filters)) continue;
        let score = 0;
        for (const t of terms) {
          const freq = f.tf.get(t);
          if (!freq) continue;
          const idf = Math.log(1 + (n - df.get(t) + 0.5) / (df.get(t) + 0.5));
          score += idf * ((freq * 2.2) / (freq + 1.2 * (0.25 + 0.75 * (f.length / avgLength))));
        }
        if (score > 0) scored.push({ fragment: fragmentOf(f.source, f.start, f.end), score });
      }
      scored.sort((a, b) => b.score - a.score || (a.fragment.fragment_id < b.fragment.fragment_id ? -1 : 1));
      return {
        corpus_version: corpusVersion,
        hits: scored.slice(0, k).map((h, i) => ({ fragment: h.fragment, rank: i + 1, score: Number(h.score.toFixed(6)), matched_by: ['lexical'] })),
      };
    },

    get({ fragment_id, context_chars = 0 } = {}) {
      if (!Number.isInteger(context_chars) || context_chars < 0) throw new RetrievalError('invalid_request', 'context_chars must be a non-negative integer');
      const { source, start, end } = resolve(fragment_id);
      return fragmentOf(source, start, end, context_chars);
    },

    verify_quote({ fragment_id, quote } = {}) {
      let resolved;
      try {
        resolved = resolve(fragment_id);
      } catch (error) {
        if (error.code === 'unknown_fragment' || error.code === 'version_gone') return { ok: false, reason: error.code };
        throw error;
      }
      if (typeof quote !== 'string') throw new RetrievalError('invalid_request', 'quote must be a string');
      const q = normalizeQuote(quote);
      if (q.includes('...') || q.includes('…')) return { ok: false, reason: 'ellipsis_not_allowed' };
      if (q.length < MIN_QUOTE_LENGTH) return { ok: false, reason: 'too_short' };
      const { source, start, end } = resolved;
      const at = source.text.slice(start, end).indexOf(q);
      if (at === -1) return { ok: false, reason: 'not_found' };
      return { ok: true, matched_span: { start: start + at, end: start + at + q.length } };
    },

    list_sources({ filters } = {}) {
      checkFilters(filters);
      return { corpus_version: corpusVersion, sources: [...sources.values()].map((s) => s.meta).filter((m) => passes(m, filters)) };
    },
  };
}
