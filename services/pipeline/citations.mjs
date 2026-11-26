/**
 * The citation check (evidence-citing, Checking citations; ADR-E9 draft,
 * section 6): before a file with citations moves on, code runs the corpus's
 * `verify_quote` on every citation. Deterministic string matching through the
 * retrieval interface, never a model's judgment.
 *
 * A citation fails when:
 * - `verify_quote` does not return ok (the reason is reported as is);
 * - its `check` code is not the verification code the corpus records for the
 *   source, so a C source cannot be passed off as V;
 * - it names a `corpus_version` other than the corpus the check runs on.
 *
 * A claim fails when it has no citations and is marked neither as the
 * analyst's proposal nor with `not_found` queries.
 */

/** Every claim object (`{ text, citations }`) in `value`, with its JSON path. */
export function findClaims(value, at = '$', out = []) {
  if (Array.isArray(value)) {
    value.forEach((v, i) => findClaims(v, `${at}[${i}]`, out));
  } else if (value && typeof value === 'object') {
    if (typeof value.text === 'string' && Array.isArray(value.citations)) out.push({ at, claim: value });
    for (const [key, v] of Object.entries(value)) findClaims(v, `${at}.${key}`, out);
  }
  return out;
}

/** Returns a list of error messages for the citations in `file.content`; empty means every citation passed. */
export function checkCitations(file, retrieval) {
  const sources = new Map(retrieval.list_sources().sources.map((s) => [s.source_id, s]));
  const errors = [];
  for (const { at, claim } of findClaims(file.content)) {
    if (claim.citations.length === 0 && !claim.analyst_proposal && !(claim.not_found?.length > 0)) {
      errors.push(`${at}: a claim with no citation must be marked as the analyst's proposal or carry its not_found queries`);
    }
    claim.citations.forEach((c, i) => {
      const where = `${at}.citations[${i}]`;
      let result;
      try {
        result = retrieval.verify_quote({ fragment_id: c.fragment, quote: c.quote });
      } catch (error) {
        errors.push(`${where}: ${error.message}`);
        return;
      }
      if (!result.ok) errors.push(`${where}: verify_quote failed (${result.reason}) for "${c.quote.slice(0, 60)}"`);
      const sourceId = c.fragment.split('@')[0];
      const source = sources.get(sourceId);
      if (source && source.verification !== c.check) errors.push(`${where}: check is ${c.check}, the corpus records ${source.verification} for ${sourceId}`);
      if (c.corpus_version && c.corpus_version !== retrieval.corpus_version) {
        errors.push(`${where}: cites corpus ${c.corpus_version}, the check runs on ${retrieval.corpus_version}`);
      }
    });
  }
  return errors;
}

/** A content check for the coordinator's `contentChecks` option. */
export function citationCheck(retrieval) {
  return (file) => checkCitations(file, retrieval);
}
