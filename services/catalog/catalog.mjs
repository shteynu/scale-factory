import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createCoordinator } from '../pipeline/coordinator.mjs';
import { blindId } from '../pipeline/item-pipeline.mjs';
import { createStore } from '../pipeline/store.mjs';

/**
 * The catalog (scale-catalog-keeping, D11; provenance-versioning, U10;
 * ADR-003). A coordinator store at `catalog/store/` whose units are catalog
 * entries: `catalog-item@1` (an item or a question of a run),
 * `catalog-form@1` (a scale form) and `catalog-card@1` (the index entry of a
 * published scale's card).
 *
 * - Entries are built by code from the run store, the cards and the decision
 *   queue. The catalog reads the run store and never writes to it: it does
 *   not change an item's content or status.
 * - A changed source makes a new entry version (`draft -> draft`) with a
 *   change log record; an unchanged source makes nothing (idempotent).
 * - `draft -> published` and `published -> deprecated` belong to the owner.
 *   A published entry is never rewritten: if its source changes, the build
 *   holds it and reports it for the owner (D11, Escalate when).
 * - The owner releases a held entry by deprecating it (`published ->
 *   deprecated`); the next build then writes the changed source as a new
 *   draft version (`deprecated -> draft`, by code), which the owner may
 *   publish. An entry the owner deprecated from draft stays deprecated: that
 *   is a retirement, not a release.
 */

export const LICENCE = "project's own; terms not set (dq-038)";
const CODE = { kind: 'code', name: 'catalog-keeping' };
const STATUSES = (schema) => ({
  name: `catalog.1-${schema.replace("@", "-")}`,
  unitSchema: schema,
  transitions: [
    { from: null, to: 'draft', by: CODE },
    { from: 'draft', to: 'draft', by: CODE },
    { from: 'draft', to: 'published', by: { kind: 'person', name: 'owner' } },
    { from: 'published', to: 'deprecated', by: { kind: 'person', name: 'owner' } },
    { from: 'draft', to: 'deprecated', by: { kind: 'person', name: 'owner' } },
    { from: 'deprecated', to: 'draft', by: CODE },
  ],
  steps: {},
});
export const definitions = Object.fromEntries(['catalog-item@1', 'catalog-form@1', 'catalog-card@1'].map((s) => [s, STATUSES(s)]));

const refKey = (r) => `${r.id}@${r.version}`;
const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** Reads every file of a run store once, with indexes by schema and by input. */
export function readRunStore(dir) {
  const store = createStore(dir);
  const files = fs.readdirSync(path.join(dir, 'files')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, 'files', f), 'utf8')));
  const bySchema = new Map();
  const byInput = new Map();
  for (const f of files) {
    if (!bySchema.has(f.schema)) bySchema.set(f.schema, []);
    bySchema.get(f.schema).push(f);
    for (const r of f.inputs) {
      if (!byInput.has(r.id)) byInput.set(r.id, []);
      byInput.get(r.id).push(f);
    }
  }
  return { dir, store, files, bySchema, byInput, of: (schema) => bySchema.get(schema) ?? [], usedBy: (id) => byInput.get(id) ?? [] };
}

/** Waiting queue entries as `{ id, text }` blocks (the queue's fixed YAML shape). */
export function readQueue(file) {
  return fs.readFileSync(file, 'utf8').split(/\n(?=- id: )/).map((block) => {
    const id = block.match(/^- id:\s*(dq-\d+)\s*$/m)?.[1];
    const status = block.match(/^ {2}status:\s*(\S+)\s*$/m)?.[1];
    return id ? { id, status, text: block } : null;
  }).filter((e) => e && e.status === 'waiting');
}

const mentions = (text, token) => new RegExp(`(^|[^a-z0-9-])${token.replace(/[-]/g, '\\-')}($|[^a-z0-9-])`, 'm').test(text);

/** The TRAPD trail of a unit: every file in the run that rated, translated, decided or probed any version of it. */
function trailOf(run, unitId, latest) {
  const packets = run.usedBy(unitId).filter((f) => ['review-packet@1', 'translation-packet@1', 'translation-packet@2', 'rework-packet@1', 'rework-packet@2', 'question-set@1'].includes(f.schema));
  const out = { reviews: [], rights_checks: [], reworks: [], translation_packets: [], translations: [], reconciliations: [], panel_ratings: [], decisions: [], persona_reports: [] };
  const add = (key, f) => { if (key && !out[key].includes(refKey(f))) out[key].push(refKey(f)); };
  const unitInPacket = (p) => p.inputs.some((r) => r.id === unitId) || (p.content?.units ?? []).some((u) => u.id === blindId(p.id, unitId) || u.of === blindId(p.id, unitId));
  for (const p of packets) {
    if (p.schema === 'review-packet@1') {
      for (const f of run.usedBy(p.id)) add(f.schema === 'review@1' ? 'reviews' : f.schema === 'rights-check@1' ? 'rights_checks' : null, f);
    } else if (p.schema.startsWith('rework-packet@')) {
      for (const f of run.usedBy(p.id)) if (f.schema === 'item-rework@1') add('reworks', f);
    } else if (p.schema.startsWith('translation-packet') && unitInPacket(p)) {
      add('translation_packets', p);
      for (const f of run.usedBy(p.id)) {
        if (f.schema === 'translation@1') add('translations', f);
        if (f.schema === 'reconciliation@1') add('reconciliations', f);
        if (f.schema.startsWith('translation-decision') || f.schema === 'translation-choice@1') add('decisions', f);
        if (f.schema === 'persona-report@1') add('persona_reports', f);
      }
    }
  }
  if (latest.schema === 'question@1') {
    const set = latest.content.set;
    for (const f of run.usedBy(set.id)) if (f.schema === 'review@1') add('reviews', f);
  }
  for (const rec of out.reconciliations) for (const f of run.usedBy(rec.split('@')[0])) if (f.schema === 'translation-rating@1') add('panel_ratings', f);
  for (const d of out.decisions) for (const f of run.usedBy(d.split('@')[0])) if (f.schema === 'persona-report@1') add('persona_reports', f);
  for (const k of Object.keys(out)) out[k].sort();

  const missing = [];
  const reached = (s) => ['translated', 'interviewed', 'in_pilot', 'verified', 'rejected'].includes(s);
  for (const lang of ['he', 'ru']) {
    const has = latest.content.translations?.[lang];
    if (!has) missing.push(reached(latest.status) ? `${lang}: no final text` : `${lang}: no final text (the unit is ${latest.status})`);
    if (!out.translations.some((t) => t.includes(`-${lang}-a`))) missing.push(`${lang}: translation a`);
    if (!out.translations.some((t) => t.includes(`-${lang}-b`))) missing.push(`${lang}: translation b`);
    if (!out.reconciliations.some((t) => t.includes(`-${lang}`))) missing.push(`${lang}: reconciliation`);
    if (!out.persona_reports.some((t) => t.includes(`-${lang}-`))) missing.push(`${lang}: persona probe`);
    missing.push(`${lang}: bilingual expert confirmation (people)`);
  }
  missing.push('cognitive interviews (live participants; not done)');
  return { files: out, missing };
}

function textsOf(latest) {
  const c = latest.content;
  const en = { text: c.text_en, options: Object.fromEntries((c.options ?? []).map((o) => [o.id, o.text_en])) };
  const lang = (l) => {
    const t = c.translations?.[l];
    if (!t) return { waiting: [`not translated: the unit is ${latest.status}`] };
    return { forms: t.forms, ...(t.options ? { options: t.options } : {}), decision: t.decision, depends_on: t.depends_on };
  };
  return { en, he: lang('he'), ru: lang('ru') };
}

/**
 * Queue entries that name the unit, a blind id of it, or a decision file of its trail; plus its translations'
 * depends_on; plus a rights question answered by a rewrite (`rights_history`), which stays open until the owner
 * has looked at the new text (ADR-004; review of dq-027, I6).
 */
function openDecisions(queue, unitId, trail, texts, run, latest) {
  const tokens = [unitId];
  for (const p of trail.files.translation_packets) tokens.push(blindId(p.split('@')[0], unitId));
  for (const p of run.usedBy(unitId).filter((f) => f.schema === 'review-packet@1')) tokens.push(blindId(p.id, unitId));
  for (const d of trail.files.decisions) tokens.push(d.split('@')[0]);
  const ids = new Set(queue.filter((e) => tokens.some((t) => mentions(e.text, t))).map((e) => e.id));
  for (const l of ['he', 'ru']) for (const d of texts[l].depends_on ?? []) ids.add(d);
  for (const h of latest?.content.rights_history ?? []) ids.add(h.queue_entry);
  ids.add('dq-038');
  return [...ids].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)));
}

export function itemEntryContent(run, queue, latest, runLabel) {
  const c = latest.content;
  const trail = trailOf(run, latest.id, latest);
  const texts = textsOf(latest);
  return {
    kind: latest.schema === 'item@1' ? 'item' : 'question',
    construct: c.construct,
    ...(c.facet ? { facet: c.facet } : {}),
    ...(c.kind ? { question_kind: c.kind } : {}),
    ...(c.response_type ? { response_type: c.response_type, keying: c.keying } : {}),
    writer: c.writer,
    source: { id: latest.id, version: latest.version },
    source_store: runLabel,
    source_status: latest.status,
    source_provisional: latest.provisional,
    // A rejection keeps its reason (scale-catalog-keeping: rejected items stay with their reasons).
    status_history: latest.transitions.map((t) => ({ from: t.from, to: t.to, by: `${t.by.kind} ${t.by.name}`, at: t.at, ...(t.provisional ? { provisional: true } : {}), ...(t.to === 'rejected' && t.remarks ? { reason: t.remarks } : {}) })),
    texts,
    trail,
    open_decisions: openDecisions(queue, latest.id, trail, texts, run, latest),
    ...(c.rights_history?.length ? { rights_marks: c.rights_history.map((h) => h.mark) } : {}),
    licence: LICENCE,
  };
}

/** The reason for a source change: the remarks of the source's transitions since the version the entry had. */
function whyChanged(latest, previousSource) {
  const since = latest.transitions.slice(previousSource ? latest.transitions.length - (latest.version - previousSource.version) : 0);
  const remarks = since.map((t) => `${t.from ?? 'none'} -> ${t.to} by ${t.by.kind} ${t.by.name}${t.remarks ? `: ${t.remarks}` : ''}`);
  return remarks.length ? remarks.join(' | ') : 'the source file changed';
}

const strip = ({ changelog, ...rest }) => rest;
// Fields that follow the run after publication (decisions get made, findings arrive); not part of what was published.
const LIVE = ['open_decisions', 'trail'];
// A form's response format carries its own open decisions (nested); they are live too.
const published = (content) => Object.fromEntries(Object.entries(strip(content)).filter(([key]) => !LIVE.includes(key))
  .map(([key, value]) => (key === 'response_format' && value && typeof value === 'object' ? [key, { ...value, open_decisions: undefined }] : [key, value])));

/**
 * Writes `content` as the next version of `entryId`, or nothing if unchanged.
 * Returns `{ action: 'created'|'updated'|'unchanged'|'held', ... }`.
 */
function upsert(coordinators, schema, entryId, content, { sourceRef, why, at, usedBy = () => [] }) {
  const co = coordinators[schema];
  const prev = co.unit(entryId);
  if (prev && JSON.stringify(strip(prev.content)) === JSON.stringify(content)) return { action: 'unchanged', entry: entryId };
  const released = prev?.status === 'deprecated' && prev.transitions?.at(-1)?.from === 'published';
  if (prev && prev.status !== 'draft' && !released) {
    if (JSON.stringify(published(prev.content)) === JSON.stringify(published(content))) return { action: 'live_fields_stale', entry: entryId, reason: `${entryId}@${prev.version} is ${prev.status}; only its open decisions or trail changed, which are read from the run and the queue, not rewritten here` };
    return { action: 'held', entry: entryId, reason: `${entryId}@${prev.version} is ${prev.status}; its published content changed (${describeChange(prev.content, content)}), and a published entry is never rewritten. A new version needs the owner (scale-catalog-keeping, Escalate when).` };
  }
  const version = prev ? prev.version + 1 : 1;
  const what = prev ? describeChange(prev.content, content) : 'first catalog version';
  const users = prev ? usedBy(`${entryId}@${prev.version}`) : [];
  const revisit = !prev ? 'no: first version' : users.length ? `yes: ${entryId}@${prev.version} was used by ${users.join(', ')}; results from it should be revisited` : `no: no bundle in the catalog used ${entryId}@${prev.version}`;
  const changelog = [...(prev?.content.changelog ?? []), { entry_version: version, at, what, why, approved_by: null, revisit_earlier_results: revisit }];
  const result = co.transition(entryId, 'draft', CODE, { content: { ...content, changelog }, inputs: sourceRef ? [sourceRef] : [], provisional: content.source_provisional ?? true });
  if (!result.ok) throw new Error(`${entryId}: ${result.refusal.detail}`);
  return { action: prev ? 'updated' : 'created', entry: `${entryId}@${version}` };
}

function describeChange(before, after) {
  const parts = [];
  for (const key of Object.keys(after)) {
    if (key === 'changelog') continue;
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    if (key === 'source') parts.push(`source ${refKey(before.source)} -> ${refKey(after.source)}`);
    else if (key === 'source_status') parts.push(`status ${before.source_status} -> ${after.source_status}`);
    else parts.push(`${key} changed`);
  }
  return parts.join('; ') || 'content changed';
}

/** A narrow reader of the card YAML (CARD_SCHEMA.md): top-level scalars, and the licence and language blocks. */
export function readCard(text) {
  const top = {};
  const block = {};
  let current = null, lang = null;
  for (const line of text.split('\n')) {
    const t = line.match(/^([a-z_]+):\s*(.*?)\s*$/);
    if (t) {
      current = t[1];
      lang = null;
      if (t[2] !== '' && !t[2].startsWith('>')) top[current] = t[2].replace(/^"(.*)"$/, '$1').replace(/\s+#.*$/, '');
      continue;
    }
    const l2 = line.match(/^ {2}([a-z_]+):\s*(.*?)\s*$/);
    if (l2 && current === 'license') (block.license ??= {})[l2[1]] = l2[2].replace(/^"(.*)"$/, '$1');
    if (l2 && current === 'languages') lang = l2[1];
    const l4 = line.match(/^ {4}status:\s*(\S+)/);
    if (l4 && current === 'languages' && lang) (block.languages ??= {})[lang] = l4[1];
  }
  const openQuestions = text.split(/\nopen_questions:/)[1]?.split('\n').filter((l) => /^\s*- /.test(l)).length ?? 0;
  return { top, license: block.license ?? {}, languages: block.languages ?? {}, open_questions: openQuestions };
}

const normalize = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export function cardEntryContent(file, root, comparison) {
  const text = fs.readFileSync(file, 'utf8');
  const card = readCard(text);
  const norm = normalize(text);
  const quoted = comparison.items.filter((i) => normalize(i.quote).length >= 20 && norm.includes(normalize(i.quote)));
  if (quoted.length) throw new Error(`${path.basename(file)} quotes item texts of a published scale (${quoted.map((q) => `${q.card}/${q.label}`).join(', ')}); a card never holds item texts`);
  const val = (v) => (v === undefined || v === '' ? 'not stated on the card' : v);
  return {
    card: card.top.id,
    path: path.relative(root, file),
    sha256: sha256(text),
    name: card.top.name,
    ...(card.top.abbreviation ? { abbreviation: card.top.abbreviation } : {}),
    items_total: /^\d+$/.test(card.top.items_total ?? '') ? Number(card.top.items_total) : val(card.top.items_total),
    licence: { commercial_use: val(card.license.commercial_use), permission_required: val(card.license.permission_required), terms_url: val(card.license.terms_url) },
    languages: { en: val(card.languages.en), he: val(card.languages.he), ru: val(card.languages.ru) },
    open_questions: card.open_questions,
  };
}

/** Scoring rules quoted from the specification's text (verbatim sentences), with the spec as source. */
function scoringFromSpec(spec) {
  const text = JSON.stringify(spec.content);
  const sentences = [...new Set(text.split(/(?<=\.)\s+|"/).map((s) => s.trim()))];
  const wanted = [/^Scores are the mean of answered items/, /no facet score is reported before then\.$/, /those without one skip the scale and are counted, not scored\.$/];
  return wanted.map((re) => sentences.find((s) => re.test(s))).filter(Boolean);
}

/**
 * The response scale of the construct's items: the English anchors and the
 * not-needed option from the first translation packet (drafted from the
 * specification), and their Hebrew and Russian versions from that packet's
 * decisions, with the queue entries that name those decisions.
 */
function responseFormat(run, queue, spec, members) {
  const types = [...new Set(members.map((u) => u.content.response_type))];
  if (types.length !== 1) throw new Error(`the form's items do not share one response type: ${types.join(', ')}`);
  const packet = run.of('translation-packet@1').find((p) => p.content.construct_spec.id === spec.id && p.content.units.some((u) => u.kind === 'anchor'));
  if (!packet) throw new Error(`no translation packet with the anchors of ${spec.id}`);
  const anchors = packet.content.units.filter((u) => u.kind === 'anchor').sort((a, b) => a.id.localeCompare(b.id));
  const notNeeded = packet.content.units.find((u) => u.kind === 'not-needed');
  const decisions = Object.fromEntries(['he', 'ru'].map((l) => [l, run.of('translation-decision@1').find((d) => d.content.language === l && d.inputs.some((r) => r.id === packet.id))]));
  const final = (l, unitId) => {
    const u = decisions[l]?.content.units.find((x) => x.unit === unitId);
    if (!u) throw new Error(`${l}: no decided version of ${unitId}`);
    return u.final;
  };
  const sources = [{ id: packet.id, version: packet.version }, ...['he', 'ru'].map((l) => ({ id: decisions[l].id, version: decisions[l].version }))];
  const ids = new Set();
  for (const s of sources.slice(1)) for (const e of queue) if (mentions(e.text, s.id)) ids.add(e.id);
  return {
    type: types[0],
    anchors: { en: anchors.map((a) => ({ '*/*': a.text_en })), he: anchors.map((a) => final('he', a.id)), ru: anchors.map((a) => final('ru', a.id)) },
    not_needed: { en: { '*/*': notNeeded.text_en }, he: final('he', notNeeded.id), ru: final('ru', notNeeded.id) },
    offered_on_facets: [...new Set(packet.content.units.filter((u) => u.kind === 'item' && u.offers_not_needed).map((u) => u.facet))].sort(),
    sources,
    open_decisions: [...ids].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3))),
  };
}

/**
 * Builds or updates the catalog. Returns a report of every entry's action.
 * `at` is the timestamp of this build.
 */
export function buildCatalog({ catalogDir, runDir, runLabel, cardsDir, queueFile, comparisonFile, root, at, decisions = new Map() }) {
  const coordinators = Object.fromEntries(Object.entries(definitions).map(([s, d]) => [s, createCoordinator({ dir: path.join(catalogDir, 'store'), definition: d, clock: () => at, decisions })]));
  const run = readRunStore(runDir);
  const queue = readQueue(queueFile);
  const report = [];
  const latestUnits = run.store.ids().map((id) => run.store.latest(id)).filter((f) => ['item@1', 'question@1'].includes(f.schema));
  const entries = new Map();
  // Which bundles in the catalog used an entry version (for the change log's revisit field): every version of every bundle.
  const filesDir = path.join(catalogDir, 'store', 'files');
  const bundles = (fs.existsSync(filesDir) ? fs.readdirSync(filesDir) : []).filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(filesDir, f), 'utf8'))).filter((f) => f.schema === 'bundle@1');
  const usedBy = (ref) => bundles.filter((b) => b.inputs.some((r) => `${r.id}@${r.version}` === ref)).map((b) => `${b.id}@${b.version}`);
  const held = new Set();
  for (const unit of latestUnits) {
    const content = itemEntryContent(run, queue, unit, runLabel ?? path.relative(root, runDir));
    const entryId = `cat-${unit.id}`;
    const prev = coordinators['catalog-item@1'].unit(entryId);
    const why = prev ? whyChanged(unit, prev.content.source) : `catalogued from ${refKey(unit)}`;
    const r = upsert(coordinators, 'catalog-item@1', entryId, content, { sourceRef: { id: unit.id, version: unit.version }, why, at, usedBy });
    report.push(r);
    if (r.action === 'held') held.add(unit.id);
    entries.set(unit.id, coordinators['catalog-item@1'].unit(entryId));
  }

  // The interview candidate form: every item of the construct on its way to cognitive interviews.
  for (const construct of [...new Set(latestUnits.map((u) => u.content.construct))]) {
    const specs = run.of('construct-spec@1').filter((s) => s.content.construct === construct && s.status === 'approved');
    if (!specs.length) continue;
    const spec = specs.sort((a, b) => b.version - a.version)[0];
    const facetOrder = spec.content.facets.map((f) => f.id);
    const entryId = `cat-form-${construct}-interview-candidate`;
    const unitsOf = latestUnits.filter((u) => u.schema === 'item@1' && u.content.construct === construct);
    const heldHere = unitsOf.filter((u) => held.has(u.id)).map((u) => u.id);
    if (heldHere.length) {
      // A form built around a held entry would pair the old entry with the new source: stop, as for the entry.
      report.push({ action: 'held', entry: entryId, reason: `members held (${heldHere.join(', ')}): the form is not rebuilt until the owner decides on them` });
      continue;
    }
    // Membership and status from the catalog entries the form names (which mirror the run's latest versions here).
    const members = unitsOf.filter((u) => ['reviewed', 'translated'].includes(entries.get(u.id).content.source_status))
      .sort((a, b) => facetOrder.indexOf(a.content.facet) - facetOrder.indexOf(b.content.facet) || a.id.localeCompare(b.id));
    const content = {
      construct,
      form: 'interview-candidate',
      rule: 'Every item of the construct whose current version is reviewed or translated, by facet in the specification\'s order, then by id. A rule of the build, not a selection: which items reach the pilot is the owner\'s admission (binding, Decisions and owners).',
      construct_spec: { id: spec.id, version: spec.version },
      items: members.map((u) => {
        const e = entries.get(u.id);
        return { entry: { id: e.id, version: e.version }, source: e.content.source, facet: e.content.facet, source_status: e.content.source_status };
      }),
      response_format: responseFormat(run, queue, spec, members),
      scoring: { rules: scoringFromSpec(spec), source: { id: spec.id, version: spec.version } },
      open_decisions: [...new Set(members.flatMap((u) => entries.get(u.id).content.open_decisions))].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3))),
      licence: LICENCE,
    };
    const prev = coordinators['catalog-form@1'].unit(entryId);
    report.push(upsert(coordinators, 'catalog-form@1', entryId, content, { why: prev ? 'its members or their versions changed' : 'first form of the construct', at, usedBy }));
  }

  const comparison = JSON.parse(fs.readFileSync(comparisonFile, 'utf8'));
  for (const f of fs.readdirSync(cardsDir).filter((x) => x.endsWith('.yaml')).sort()) {
    const content = cardEntryContent(path.join(cardsDir, f), root, comparison);
    const entryId = `cat-card-${content.card}`;
    const prev = coordinators['catalog-card@1'].unit(entryId);
    report.push(upsert(coordinators, 'catalog-card@1', entryId, content, { why: prev ? 'the card file changed (new content hash)' : 'card indexed', at, usedBy }));
  }
  return report;
}

/** Lineage, both directions, over a set of stores (U10, Lineage): what a file is made from, and what is made from it. */
export function lineage(storeDirs) {
  const files = new Map();
  for (const dir of storeDirs) for (const f of fs.readdirSync(path.join(dir, 'files'))) {
    const file = JSON.parse(fs.readFileSync(path.join(dir, 'files', f), 'utf8'));
    files.set(refKey(file), file);
  }
  const usedBy = new Map();
  for (const file of files.values()) for (const r of file.inputs) {
    if (!usedBy.has(refKey(r))) usedBy.set(refKey(r), []);
    usedBy.get(refKey(r)).push(refKey(file));
  }
  const walk = (start, next) => {
    const seen = new Set();
    const queue = [start];
    while (queue.length) {
      const k = queue.shift();
      for (const n of next(k)) if (!seen.has(n)) { seen.add(n); queue.push(n); }
    }
    return [...seen].sort();
  };
  return {
    madeFrom: (key) => walk(key, (k) => (files.get(k)?.inputs ?? []).map(refKey)),
    usedBy: (key) => walk(key, (k) => usedBy.get(k) ?? []),
    has: (key) => files.has(key),
  };
}
