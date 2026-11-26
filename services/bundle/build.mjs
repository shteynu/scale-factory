import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCoordinator } from '../pipeline/coordinator.mjs';
import { loadDecisionLog } from '../pipeline/decisions.mjs';
import { createStore } from '../pipeline/store.mjs';
import { assemble } from './assemble.mjs';

/**
 * Assembles a bundle from a specification in `catalog/bundle-specs/` and the
 * catalog store; stores the specification and the bundle through a
 * coordinator intake (validated, never overwritten) and writes the rendered
 * texts to `catalog/bundles/<bundle id>@<version>/<lang>.md`.
 *
 *   node services/bundle/build.mjs <spec file>
 */
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function buildBundle(specFile, { catalogDir = path.join(root, 'catalog'), logFile = path.join(root, 'decisions/log.yaml'), root: base = root } = {}) {
  const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
  const store = createStore(path.join(catalogDir, 'store'));
  const runs = new Map();
  const sources = (storeDir, id) => {
    if (!runs.has(storeDir)) runs.set(storeDir, createStore(path.resolve(base, storeDir)));
    return runs.get(storeDir).latest(id);
  };
  const { bundle, rendered } = assemble(spec, store, { decisions: loadDecisionLog(logFile), sources });
  const co = createCoordinator({ dir: path.join(catalogDir, 'store'), definition: { name: 'bundle.1', transitions: [], steps: {} }, clock: () => spec.produced_at });
  co.intake(spec);
  co.intake(bundle);
  const out = path.join(catalogDir, 'bundles', `${bundle.id}@${bundle.version}`);
  fs.mkdirSync(out, { recursive: true });
  for (const [lang, text] of Object.entries(rendered)) fs.writeFileSync(path.join(out, `${lang}.md`), text);
  return { bundle, rendered, out };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { bundle, out } = buildBundle(path.resolve(process.argv[2]));
  console.log(JSON.stringify({ bundle: `${bundle.id}@${bundle.version}`, fieldable: bundle.content.fieldable, waiting_on: bundle.content.waiting_on, not_fieldable_because: bundle.content.not_fieldable_because, estimate: bundle.content.estimate, rendered: path.relative(root, out) }, null, 2));
}
