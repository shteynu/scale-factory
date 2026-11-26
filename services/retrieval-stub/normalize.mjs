/**
 * Text normalization shared by the corpus, fragment spans and the quote
 * check (ADR-E9 draft, section 4). Both the stub and the owner's
 * implementation must produce the same output for the examples in
 * `normalize.test.mjs`; the normalizer's version is part of the corpus
 * version.
 */

export const NORMALIZER_VERSION = 'n1';

// Hebrew cantillation and vowel points; maqaf (05BE), paseq (05C0), sof
// pasuq (05C3) and nun hafukha (05C6) are punctuation and stay.
const HEBREW_MARKS = /[֑-ׇֽֿׁׂׅׄ]/gu;
// Directional marks and controls: LRM, RLM, ALM, embeddings, isolates.
const DIRECTION_MARKS = /[‎‏؜‪-‮⁦-⁩]/gu;

export function normalize(text) {
  return text
    .normalize('NFC')
    .replace(/­/gu, '')
    .replace(/(\p{L})-[ \t]*\r?\n[ \t]*(\p{L})/gu, '$1$2')
    .replace(HEBREW_MARKS, '')
    .replace(DIRECTION_MARKS, '')
    .replace(/[“”«»„״]/gu, '"')
    .replace(/[’‘׳]/gu, "'")
    .replace(/[–—]/gu, '-')
    .replace(/\s+/gu, ' ');
}

/** A quote is normalized like the text, and trimmed. */
export function normalizeQuote(quote) {
  return normalize(quote).trim();
}
