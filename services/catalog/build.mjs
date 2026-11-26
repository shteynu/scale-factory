import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDecisionLog } from '../pipeline/decisions.mjs';
import { buildCatalog } from './catalog.mjs';

/**
 * Builds the catalog from a run store, the scale cards and the decision queue
 * (scale-catalog-keeping). Idempotent: an unchanged source writes nothing.
 *
 *   node services/catalog/build.mjs [construct] [--at <timestamp>]
 */
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function paths(construct = 'supervisor-support') {
  return {
    catalogDir: path.join(root, 'catalog'),
    runDir: path.join(root, 'runs', construct, 'store'),
    cardsDir: path.join(root, 'docs/scale-factory-research-2026-11-26/cards'),
    queueFile: path.join(root, 'decisions/queue.yaml'),
    comparisonFile: path.join(root, 'corpus/comparison/comparison-set.json'),
    root,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const atIdx = args.indexOf('--at');
  const at = atIdx >= 0 ? args[atIdx + 1] : new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const construct = args.find((a, i) => !a.startsWith('--') && i !== atIdx + 1) ?? 'supervisor-support';
  const report = buildCatalog({ ...paths(construct), at, decisions: loadDecisionLog(path.join(root, 'decisions/log.yaml')) });
  const count = (a) => report.filter((r) => r.action === a).length;
  console.log(JSON.stringify({ created: count('created'), updated: count('updated'), unchanged: count('unchanged'), held: report.filter((r) => r.action === 'held'), live_fields_stale: report.filter((r) => r.action === 'live_fields_stale') }, null, 2));
}
