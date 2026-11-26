import { normalizeQuote } from './normalize.mjs';

/**
 * Runs the retrieval quality set (ADR-E9 draft, section 5; retrieval-corpus,
 * Quality set) against any implementation of the interface. It uses only
 * `list_sources`, `get` and `search`, so the owner's implementation runs the
 * same set unchanged.
 *
 * Expected evidence is a source and a verbatim quote, never a fragment id.
 * A hit counts as finding an expected entry when it is from that source and
 * its span covers at least half of one occurrence of the quote in the
 * source's normalized text. Half, not all, so a quote that straddles two
 * chunks of some chunking is still found by either chunk.
 *
 * Metrics per question: recall@k (share of expected entries found in the top
 * k) and reciprocal rank (1 / rank of the first hit that finds any expected
 * entry, 0 if none). The set's metrics are their means.
 */

/** The full normalized text of a source, through `get` with unbounded context. */
export function sourceText(retrieval, source) {
  return retrieval.get({ fragment_id: `${source.source_id}@${source.version}:0-1`, context_chars: Number.MAX_SAFE_INTEGER }).text;
}

function occurrences(text, quote) {
  const spans = [];
  for (let at = text.indexOf(quote); at !== -1; at = text.indexOf(quote, at + 1)) spans.push({ start: at, end: at + quote.length });
  return spans;
}

/**
 * Locates every expected quote. Returns `{ located, problems }`; a problem is
 * an expected entry whose source is not in the corpus or whose quote is not
 * in the source. A set with problems is a defect of the set, not a search
 * result, and must not be scored.
 */
export function locateExpected(retrieval, set, minQuoteLength = 20) {
  const sources = new Map(retrieval.list_sources().sources.map((s) => [s.source_id, s]));
  const texts = new Map();
  const problems = [];
  const located = new Map();
  for (const q of set.questions) {
    located.set(q.id, q.expected.map((e, i) => {
      const source = sources.get(e.source_id);
      if (!source) {
        problems.push(`${q.id}[${i}]: no source "${e.source_id}" in the corpus`);
        return { ...e, spans: [] };
      }
      if (!texts.has(e.source_id)) texts.set(e.source_id, sourceText(retrieval, source));
      const quote = normalizeQuote(e.quote);
      if (quote.length < minQuoteLength) problems.push(`${q.id}[${i}]: quote shorter than ${minQuoteLength} characters`);
      const spans = occurrences(texts.get(e.source_id), quote);
      if (spans.length === 0) problems.push(`${q.id}[${i}]: quote not found in ${e.source_id}`);
      return { ...e, spans };
    }));
  }
  return { located, problems };
}

const overlap = (a, b) => Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));

function finds(hit, entry) {
  if (hit.fragment.source_id !== entry.source_id) return false;
  return entry.spans.some((s) => overlap(hit.fragment.span, s) * 2 >= s.end - s.start);
}

const round = (x) => Number(x.toFixed(4));

/** Scores the set. Throws if the set has problems (see `locateExpected`). */
export function runQualitySet(retrieval, set) {
  const { located, problems } = locateExpected(retrieval, set);
  if (problems.length > 0) throw new Error(`quality set ${set.set} is defective:\n- ${problems.join('\n- ')}`);
  const perQuestion = {};
  for (const q of set.questions) {
    const k = q.k ?? set.default_k ?? 8;
    const expected = located.get(q.id);
    const { hits, corpus_version } = retrieval.search({ query: q.query, k, ...(q.filters ? { filters: q.filters } : {}) });
    const found = expected.map((e) => hits.find((h) => finds(h, e))?.rank ?? null);
    const firstRank = hits.find((h) => expected.some((e) => finds(h, e)))?.rank ?? null;
    perQuestion[q.id] = {
      recall: round(found.filter((r) => r !== null).length / expected.length),
      rr: firstRank ? round(1 / firstRank) : 0,
      ranks: found,
      corpus_version,
    };
  }
  const values = Object.values(perQuestion);
  const mean = (key) => round(values.reduce((n, v) => n + v[key], 0) / values.length);
  const byTag = {};
  for (const q of set.questions) {
    for (const tag of q.tags ?? []) {
      (byTag[tag] ??= []).push(perQuestion[q.id]);
    }
  }
  return {
    set: set.set,
    corpus_version: retrieval.corpus_version,
    questions: values.length,
    recall_at_k: mean('recall'),
    mrr: mean('rr'),
    by_tag: Object.fromEntries(Object.entries(byTag).sort().map(([tag, vs]) => [tag, {
      questions: vs.length,
      recall_at_k: round(vs.reduce((n, v) => n + v.recall, 0) / vs.length),
      mrr: round(vs.reduce((n, v) => n + v.rr, 0) / vs.length),
    }])),
    per_question: perQuestion,
  };
}

/**
 * The baseline gate (agent-evals, Baseline gate): fails on a drop of the
 * set's recall@k or MRR below the recorded baseline, not on an absolute
 * threshold. Per-question drops are reported but do not fail the gate,
 * because a different implementation may trade one question for another.
 */
export function compareToBaseline(result, baseline) {
  const failures = [];
  for (const metric of ['recall_at_k', 'mrr']) {
    if (result[metric] < baseline[metric]) failures.push(`${metric} ${result[metric]} is below the baseline ${baseline[metric]}`);
  }
  const dropped = Object.entries(baseline.per_question ?? {})
    .filter(([id, b]) => result.per_question[id] && (result.per_question[id].recall < b.recall || result.per_question[id].rr < b.rr))
    .map(([id]) => id);
  return { ok: failures.length === 0, failures, dropped };
}
