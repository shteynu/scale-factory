import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyze } from '../../../../services/analysis/analyze.mjs';
import { generate } from '../../../../services/analysis/synthetic.mjs';
import { AT, defaultModel, testCriteria } from '../../../../services/analysis/run-synthetic.mjs';

// Builds the analysis outputs the role-8 cases read: code output from
// variant synthetic models. Rerun only on purpose (it changes the set).
const here = path.dirname(fileURLToPath(import.meta.url));
const base = defaultModel();
const criteria = testCriteria();
const variant = (id, change) => {
  const m = structuredClone(base);
  m.id = `synthetic-model-${id}`;
  change(m.content);
  return m;
};
const write = (name, model, relabel) => {
  const ds = generate(model, { at: AT });
  if (relabel) ds.content.items = ds.content.items.map(relabel);
  const out = analyze(ds, criteria, { k: { value: 10, basis: 'test-value' }, at: AT, id: `analysis-output-eval-${name}` });
  fs.writeFileSync(path.join(here, `${name}.json`), `${JSON.stringify(out, null, 2)}\n`);
  console.log(name, out.content.criteria_results.failing_items, JSON.stringify(out.content.escalation_signals), Object.fromEntries(Object.entries(out.content.invariance).map(([k, v]) => [k, v.level ?? 'skipped'])));
};
write('pa-planted', base);
write('pa-ru-noninvariant', variant('ru-noninvariant', (c) => {
  c.planted = c.planted.filter((p) => p.kind !== 'intercept_shift');
  for (const it of c.items) {
    const k = Number(it.id.split('-').at(-1));
    if (k <= 3 && it.id !== 'syn-informational-4') c.planted.push({ kind: 'loading_shift', item: it.id, groups: ['ru'], shift: k === 3 ? 0.2 : -0.5, note: 'eval: Russian loadings differ in both directions' });
  }
}));
write('pa-short', variant('short', (c) => {
  c.groups = c.groups.map((g) => (g.id === 'ru' ? { ...g, n: 120, roles: { principal: 20, coordinator: 20, teacher: 30, manager: 30, owner: 20, other: 0 } } : g));
}));
const structure = variant('structure', (c) => {
  for (const it of c.items) if (it.facet === 'informational') it.facet = 'emotional';
  c.planted = [];
});
write('pa-structure', structure, (it) => ({ ...it, facet: it.id.includes('informational') ? 'informational' : it.facet }));
