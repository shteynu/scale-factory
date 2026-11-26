import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './store.mjs';
import { blindId } from './item-pipeline.mjs';

/**
 * The calibration sample for the human methodologist (binding, Panel
 * calibration): a code-drawn sample of items the agent reviewer rated and of
 * specification versions the agent panel decided on, which the person rates
 * blind to the agents. Drawing is deterministic (order by a hash of the seed
 * and the id), so the sample can be redrawn from the stores alone and nobody
 * picks it. The sample holds what the person needs to rate and nothing the
 * agents said; the agents' ratings are looked up only after the person rates.
 *
 * The binding's sizes are proposed (50 items, 2 specifications); a store with
 * fewer gives all it has, and the sample says so.
 */

const rank = (seed, id) => createHash('sha256').update(`${seed}|${id}`).digest('hex');

function storeFiles(store) {
  return store.ids().map((id) => store.latest(id)).filter(Boolean);
}

/** Items rated in any review@1 of the stores, with the review that rated each. */
function ratedItems(stores) {
  const out = new Map();
  for (const store of stores) {
    const all = [];
    for (const id of store.ids()) {
      for (let v = 1; ; v++) {
        const f = store.get(id, v);
        if (!f) break;
        all.push(f);
      }
    }
    for (const review of all.filter((f) => f.schema === 'review@1')) {
      const packet = store.get(review.content.packet.id, review.content.packet.version);
      const pools = packet.inputs.map((r) => store.get(r.id, r.version));
      const byAlias = new Map(pools.flatMap((p) => p.content.items.map((i) => [blindId(packet.id, i.id), i])));
      for (const rating of review.content.ratings) {
        const item = byAlias.get(rating.item);
        if (!item) continue;
        const unit = store.latest(item.id);
        out.set(item.id, {
          id: item.id,
          construct: unit.content.construct,
          spec: pools[0].content.construct_spec,
          facet: item.facet,
          text_en: item.text_en,
          response_type: item.response_type,
          rated_in: { id: review.id, version: review.version },
        });
      }
    }
  }
  return [...out.values()];
}

function decidedSpecs(stores) {
  const out = new Map();
  for (const store of stores) {
    for (const d of storeFiles(store).filter((f) => f.schema === 'panel-decision@1')) {
      const key = `${d.content.subject.id}@${d.content.subject.version}`;
      out.set(key, { ...d.content.subject, decided_in: { id: d.id, version: d.version } });
    }
  }
  return [...out.values()];
}

export function drawCalibrationSample(storeDirs, { items = 50, specs = 2, seed = 'calibration-1', at }) {
  const stores = storeDirs.map((d) => createStore(d));
  const itemPool = ratedItems(stores).sort((a, b) => rank(seed, a.id).localeCompare(rank(seed, b.id)));
  const specPool = decidedSpecs(stores).sort((a, b) => rank(seed, `${a.id}@${a.version}`).localeCompare(rank(seed, `${b.id}@${b.version}`)));
  const chosenItems = itemPool.slice(0, items);
  const chosenSpecs = specPool.slice(0, specs);
  const short = [];
  if (chosenItems.length < items) short.push(`${chosenItems.length} of ${items} items: only that many were rated`);
  if (chosenSpecs.length < specs) short.push(`${chosenSpecs.length} of ${specs} specification versions: only that many were decided`);
  return {
    seed,
    drawn_at: at,
    sizes: { items, specs, proposed_by: 'binding, Panel calibration (proposed sizes)' },
    population: { items: itemPool.length, specs: specPool.length },
    short,
    items: chosenItems.map(({ rated_in, ...rest }) => rest),
    specs: chosenSpecs.map(({ decided_in, ...rest }) => rest),
    agent_ratings: {
      items: Object.fromEntries(chosenItems.map((i) => [i.id, i.rated_in])),
      specs: Object.fromEntries(chosenSpecs.map((s) => [`${s.id}@${s.version}`, s.decided_in])),
      note: 'Where the agents\' ratings are; open only after the person has rated.',
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, ...dirs] = process.argv.slice(2);
  if (!out || dirs.length === 0) {
    console.error('usage: calibration.mjs <out.json> <store dir>...');
    process.exit(2);
  }
  const at = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const sample = drawCalibrationSample(dirs, { at });
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify(sample, null, 2)}\n`);
  console.log(JSON.stringify({ out, population: sample.population, short: sample.short }, null, 2));
}
