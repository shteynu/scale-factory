import { createRetrieval } from '../../../../../../services/retrieval-stub/retrieval.mjs';
const r = createRetrieval({ dir: new URL('../../../../../../corpus', import.meta.url).pathname });
const [q, k = '5', src] = process.argv.slice(2);
const res = r.search({ query: q, k: Number(k), filters: src ? { source_ids: [src] } : undefined });
console.log('corpus', res.corpus_version);
for (const h of res.hits) console.log('---', h.fragment.fragment_id, h.score?.toFixed?.(2), '\n', h.fragment.text.slice(0, 1200));
