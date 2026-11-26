import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectRetrieval } from '../retrieval/interface.mjs';
import { checkCitations, findClaims } from './citations.mjs';

/**
 * Turns the construct analyst's working draft into a `construct-spec@1`
 * file, so that every quote is copied from a fragment the corpus returned
 * (evidence-citing, Writing a citation) instead of an id typed by hand.
 *
 * In the draft, a claim's citation is `{ query, source_id, quote }`. For
 * each, the builder runs `search(query)` restricted to that source, takes the
 * first hit whose fragment holds the whole quote (`verify_quote`), and writes
 * `{ fragment, quote, check, corpus_version, query }`. A quote no hit holds is
 * an error: the analyst rewrites the claim or marks it `not_found`; the
 * builder never picks a nearby passage.
 */
export function buildSpec(draft, retrieval, envelope) {
  const sources = new Map(retrieval.list_sources().sources.map((s) => [s.source_id, s]));
  const content = structuredClone(draft.content);
  const errors = [];
  const queries = new Set(draft.content.queries ?? []);
  for (const { at, claim } of findClaims(content)) {
    for (const q of claim.not_found ?? []) queries.add(q);
    claim.citations = claim.citations.map((cite, i) => {
      const source = sources.get(cite.source_id);
      if (!source) {
        errors.push(`${at}.citations[${i}]: no source ${cite.source_id}`);
        return cite;
      }
      const filters = { source_ids: [cite.source_id] };
      const recorded = `${cite.query} [source_ids=${cite.source_id}]`;
      queries.add(recorded);
      const { hits, corpus_version } = retrieval.search({ query: cite.query, k: 50, filters });
      const hit = hits.find((h) => retrieval.verify_quote({ fragment_id: h.fragment.fragment_id, quote: cite.quote }).ok);
      if (!hit) {
        errors.push(`${at}.citations[${i}]: no hit for "${cite.query}" in ${cite.source_id} holds "${cite.quote.slice(0, 60)}"`);
        return cite;
      }
      return { fragment: hit.fragment.fragment_id, quote: cite.quote, check: source.verification, corpus_version, query: recorded };
    });
  }
  content.queries = [...queries];
  const file = { ...envelope, content };
  if (errors.length === 0) errors.push(...checkCitations(file, retrieval));
  return { file, errors };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [draftPath, outPath] = process.argv.slice(2);
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const draft = JSON.parse(fs.readFileSync(draftPath, 'utf8'));
  const retrieval = await connectRetrieval({ dir: path.join(root, 'corpus') });
  const { file, errors } = buildSpec(draft, retrieval, draft.envelope);
  if (errors.length > 0) {
    console.error(`Specification not built:\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
  fs.writeFileSync(outPath, `${JSON.stringify(file, null, 2)}\n`);
  const claims = findClaims(file.content);
  console.log(`Built ${outPath}: ${claims.length} claims, ${claims.reduce((n, c) => n + c.claim.citations.length, 0)} citations, corpus ${retrieval.corpus_version}`);
}
