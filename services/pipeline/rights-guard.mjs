import fs from 'node:fs';
import { normalizeQuote } from '../retrieval-stub/normalize.mjs';
import { sourceText } from '../retrieval-stub/quality.mjs';

/**
 * Role 4, the rights guard, as code (scale-ip-guard, Matching): similarity
 * of each item to the comparison set of published scale items the closed
 * corpus holds. Every item at or above the threshold is flagged with the
 * matching card and item label for a person to judge; a score below it is
 * not proof of independence, so the output says what the set covered.
 *
 * Similarity: before comparing, words that name the referent (organization,
 * school, supervisor, manager...) become one token, because supervisor
 * scales are adaptations of organization scales and an adapted item is
 * still a close paraphrase. The score is the larger of the Dice coefficient
 * on content words and on character trigrams.
 *
 * The threshold is open in the binding; 0.6 is a provisional choice (dq-016).
 */

export const PROVISIONAL_THRESHOLD = 0.6;

const REFERENTS = new Set(['organization', 'organisation', 'school', 'company', 'employer', 'workplace', 'supervisor', 'supervisors', 'superior', 'superiors', 'manager', 'managers', 'boss', 'principal', 'leader', 'management', 'line']);
const STOP = new Set(['a', 'an', 'the', 'my', 'your', 'me', 'i', 'you', 'to', 'of', 'in', 'at', 'on', 'for', 'is', 'are', 'was', 'were', 'do', 'does', 'did', 'and', 'or', 'it', 'its', 'that', 'this', 'with', 'if', 'by', 'from', 'be', 'has', 'have', 'had', 'would', 'about', 'how', 'what', 'when', 'who', 'immediate', 'direct']);

export function contentTokens(text) {
  return (text.toLocaleLowerCase('en').match(/\p{L}+/gu) ?? [])
    .map((t) => (REFERENTS.has(t) ? '<ref>' : t))
    .filter((t) => !STOP.has(t));
}

const dice = (a, b) => {
  if (a.size + b.size === 0) return 0;
  let shared = 0;
  for (const x of a) if (b.has(x)) shared++;
  return (2 * shared) / (a.size + b.size);
};

function trigrams(tokens) {
  const s = ` ${tokens.join(' ')} `;
  const grams = new Set();
  for (let i = 0; i + 3 <= s.length; i++) grams.add(s.slice(i, i + 3));
  return grams;
}

export function similarity(a, b) {
  const ta = contentTokens(a);
  const tb = contentTokens(b);
  return Number(Math.max(dice(new Set(ta), new Set(tb)), dice(trigrams(ta), trigrams(tb))).toFixed(3));
}

/** Loads the comparison set and checks every quote is verbatim in its corpus source. */
export function loadComparisonSet(file, retrieval) {
  const set = JSON.parse(fs.readFileSync(file, 'utf8'));
  const sources = new Map(retrieval.list_sources().sources.map((s) => [s.source_id, s]));
  const problems = [];
  const texts = new Map();
  for (const item of set.items) {
    const source = sources.get(item.source_id);
    if (!source) {
      problems.push(`${item.card}/${item.label}: no source ${item.source_id}`);
      continue;
    }
    if (!texts.has(item.source_id)) texts.set(item.source_id, sourceText(retrieval, source));
    if (!texts.get(item.source_id).includes(normalizeQuote(item.quote))) problems.push(`${item.card}/${item.label}: quote not in ${item.source_id}`);
  }
  return { set, problems };
}

export function matchItems(items, comparison, threshold = PROVISIONAL_THRESHOLD) {
  return items.map((item) => {
    let best = null;
    for (const c of comparison.items) {
      const score = similarity(item.text_en, c.stem ? `${c.stem} ${c.quote}` : c.quote);
      if (!best || score > best.score) best = { score, card: c.card, label: c.label };
    }
    return { item: item.id, best, flagged: best !== null && best.score >= threshold };
  });
}

/** The role function for the coordinator's `scale-ip-guard` step. */
export function rightsGuardRole({ retrieval, comparisonFile, at, threshold = PROVISIONAL_THRESHOLD }) {
  return async ({ inputs: [packet] }) => {
    const { set, problems } = loadComparisonSet(comparisonFile, retrieval);
    if (problems.length > 0) throw new Error(`comparison set is defective: ${problems.join('; ')}`);
    const matches = matchItems(packet.content.items, set, threshold);
    const cards = [...new Set(set.items.map((i) => i.card))].sort();
    return [{
      id: `rights-${packet.id}`,
      version: 1,
      schema: 'rights-check@1',
      produced_by: { role: 'scale-ip-guard', skill: 'scale-ip-guard@draft' },
      model: 'code: services/pipeline/rights-guard.mjs',
      inputs: [{ id: packet.id, version: packet.version }],
      produced_at: at(),
      status: 'done',
      provisional: true,
      content: {
        packet: { id: packet.id, version: packet.version },
        comparison_set: cards.map((card) => `${card}: ${set.items.filter((i) => i.card === card).map((i) => i.label).join(', ')}`),
        coverage: `Similarity (max of content-word and trigram Dice, referent words unified) against ${set.items.length} published items quoted from the corpus; threshold ${threshold}, provisional (dq-016). Not covered: ${set.not_covered.join('; ')}. A score below the threshold is not proof of independence.`,
        results: matches.map((m) => (m.flagged
          ? { item: m.item, outcome: 'flagged', match: { card: m.best.card, note: `similarity ${m.best.score} to ${m.best.card} item ${m.best.label}` } }
          : { item: m.item, outcome: 'pass' })),
        rights_questions: matches.filter((m) => m.flagged).map((m) => `Is item ${m.item} a close paraphrase of ${m.best.card} item ${m.best.label} (similarity ${m.best.score})? Until the owner answers, it stays in draft.`),
      },
    }];
  };
}
