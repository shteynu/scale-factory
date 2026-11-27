import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCoordinator } from '../pipeline/coordinator.mjs';
import { loadSchemas, validateFile } from '../pipeline/schemas.mjs';
import { createStore } from '../pipeline/store.mjs';
import { buildCatalog, cardEntryContent, definitions, lineage } from './catalog.mjs';
import { pinnedPaths } from './snapshot.mjs';

/**
 * Phase 5 check (b), the catalog half (scale-catalog-keeping; provenance-
 * versioning): entries mirror the run store's real statuses, provisional
 * where they are; rebuilds are idempotent; a changed source makes a new
 * version with a change log record; publishing is the owner's; a published
 * entry is never rewritten; lineage reads both ways; cards hold no item texts.
 */

const AT = '2026-11-26T16:00:00Z';
const schemas = loadSchemas();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-'));
// The run, queue, cards and catalog as of a pinned commit (snapshot.mjs), never the live files.
const p = pinnedPaths();

function fresh({ runDir = p.runDir, decisions } = {}) {
  const catalogDir = tmp();
  const report = buildCatalog({ ...p, runDir, catalogDir, at: AT, decisions });
  return { catalogDir, report, store: createStore(path.join(catalogDir, 'store')) };
}

const built = fresh();
const run = createStore(p.runDir);
const units = run.ids().map((id) => run.latest(id)).filter((f) => ['item@1', 'question@1'].includes(f.schema));

test('catalog: every item and question of the run has an entry with its real status and provisional flag', () => {
  assert.ok(units.length >= 45);
  for (const u of units) {
    const e = built.store.latest(`cat-${u.id}`);
    assert.ok(e, u.id);
    assert.deepEqual(validateFile(e, schemas), [], u.id);
    assert.deepEqual(e.content.source, { id: u.id, version: u.version });
    assert.equal(e.content.source_status, u.status);
    assert.equal(e.content.source_provisional, u.provisional);
    assert.equal(e.provisional, true, `${u.id}: an entry of a provisional unit is provisional`);
    assert.equal(e.status, 'draft');
  }
  assert.ok(!units.some((u) => ['verified', 'in_pilot', 'interviewed'].includes(u.status)), 'no unit has reached a status after translated in this run');
  const text = JSON.stringify(built.store.ids().map((id) => built.store.latest(id).content));
  assert.doesNotMatch(text.replace(/"(to|from|source_status)":"[a-z_]+"/g, ''), /"verified"|\bvalidated scale\b/);
});

test('catalog: texts, waiting languages, the TRAPD trail with missing pieces, and open queue entries', () => {
  // The run moves on: take a translated item from the run store, not a fixed one.
  const translatedUnit = units.find((u) => u.schema === 'item@1' && u.status === 'translated');
  assert.ok(translatedUnit, 'the run has a translated item');
  const translated = built.store.latest(`cat-${translatedUnit.id}`).content;
  assert.ok(translated.texts.he.forms['*/m'] && translated.texts.he.forms['*/f']);
  assert.ok(translated.texts.he.depends_on.includes('dq-007'));
  const waits = (id) => new RegExp(`^- id: ${id}\\n(?:  .*\\n)*?  status: waiting$`, 'm').test(fs.readFileSync(p.queueFile, 'utf8'));
  const a4 = built.store.latest('cat-ss-appreciation-a4').content;
  assert.equal(a4.open_decisions.includes('dq-031'), waits('dq-031'), 'the rework-cap entry naming the item is open exactly while it waits');
  assert.ok(translated.open_decisions.includes('dq-038'), 'the licence of the project items');
  assert.ok(translated.trail.files.translations.length >= 4 && translated.trail.files.decisions.length >= 2);
  assert.ok(translated.trail.missing.includes('cognitive interviews (live participants; not done)'));
  const gender = built.store.latest('cat-ss-q-gender').content;
  const genderUnit = run.latest('ss-q-gender');
  if (genderUnit.status === 'translated') assert.ok(Object.keys(gender.texts.he.forms).length > 0, 'a translated question shows its Hebrew forms');
  else assert.deepEqual(gender.texts.he, { waiting: [`not translated: the unit is ${genderUnit.status}`] });
  assert.equal(gender.open_decisions.includes('dq-024'), waits('dq-024'));
  assert.ok(gender.open_decisions.includes('dq-029'));
  assert.equal(built.store.latest('cat-ss-appreciation-a4').content.licence, "project's own; terms not set (dq-038)");
});

test('catalog: the interview candidate form holds exactly the reviewed and translated items, with scoring quoted from the specification', () => {
  const form = built.store.latest('cat-form-supervisor-support-interview-candidate');
  assert.deepEqual(validateFile(form, schemas), []);
  const expected = units.filter((u) => u.schema === 'item@1' && ['reviewed', 'translated'].includes(u.status)).map((u) => u.id).sort();
  assert.deepEqual(form.content.items.map((i) => i.source.id).sort(), expected);
  const spec = JSON.stringify(run.get(form.content.construct_spec.id, form.content.construct_spec.version).content);
  assert.equal(form.content.scoring.rules.length, 3);
  for (const rule of form.content.scoring.rules) assert.ok(spec.includes(rule), rule);
});

test('catalog: a rebuild with nothing changed writes nothing', () => {
  const before = fs.readdirSync(path.join(built.catalogDir, 'store/files')).length;
  const again = buildCatalog({ ...p, catalogDir: built.catalogDir, at: '2026-11-26T17:00:00Z' });
  assert.ok(again.every((r) => r.action === 'unchanged'));
  assert.equal(fs.readdirSync(path.join(built.catalogDir, 'store/files')).length, before);
});

function copyRunWithNewVersion(itemId, change) {
  const dir = tmp();
  fs.cpSync(p.runDir, dir, { recursive: true });
  const s = createStore(dir);
  const latest = s.latest(itemId);
  s.put({ ...latest, version: latest.version + 1, inputs: [{ id: latest.id, version: latest.version }], transitions: [...latest.transitions, change.transition], content: { ...latest.content, ...change.content } });
  return dir;
}

test('catalog: a changed source makes a new entry version with a change log record; the old version stays', () => {
  const runDir = copyRunWithNewVersion('ss-appreciation-b3', {
    transition: { from: 'draft', to: 'draft', by: { kind: 'code', name: 'coordinator' }, at: '2026-11-26T16:30:00Z', evidence: [], remarks: 'test rework' },
    content: { text_en: 'In front of other people, my supervisor praised my contribution.' },
  });
  const catalogDir = tmp();
  buildCatalog({ ...p, catalogDir, at: AT });
  const report = buildCatalog({ ...p, runDir, runLabel: 'runs/supervisor-support/store', catalogDir, at: '2026-11-26T16:40:00Z' });
  const b3 = run.latest('ss-appreciation-b3');
  const member = ['reviewed', 'translated'].includes(b3.status);
  assert.deepEqual(report.filter((r) => r.action === 'updated').map((r) => r.entry), ['cat-ss-appreciation-b3@2', ...(member ? ['cat-form-supervisor-support-interview-candidate@2'] : [])], 'the item, and the form only when the item is its member');
  const s = createStore(path.join(catalogDir, 'store'));
  const v2 = s.get('cat-ss-appreciation-b3', 2);
  assert.ok(s.get('cat-ss-appreciation-b3', 1), 'the earlier version still resolves');
  const log = v2.content.changelog.at(-1);
  assert.equal(log.entry_version, 2);
  assert.match(log.what, new RegExp(`source ss-appreciation-b3@${b3.version} -> ss-appreciation-b3@${b3.version + 1}`));
  assert.match(log.why, /test rework/);
  assert.equal(log.approved_by, null);
  assert.deepEqual(v2.inputs.map((r) => `${r.id}@${r.version}`), ['cat-ss-appreciation-b3@1', `ss-appreciation-b3@${b3.version + 1}`]);
});

test('catalog: code cannot publish; the owner can, and a published entry is never rewritten', () => {
  const decisions = new Map([['dl-900', { decided_by: 'owner', option: 'publish' }]]);
  const catalogDir = tmp();
  buildCatalog({ ...p, catalogDir, at: AT });
  const co = createCoordinator({ dir: path.join(catalogDir, 'store'), definition: definitions['catalog-item@1'], clock: () => AT, decisions });
  const byCode = co.transition('cat-ss-appreciation-b3', 'published', { kind: 'code', name: 'catalog-keeping' });
  assert.equal(byCode.ok, false);
  assert.equal(byCode.refusal.reason, 'belongs_to_person');
  const byAgent = co.transition('cat-ss-appreciation-b3', 'published', { kind: 'role', name: 'scale-catalog-keeping' });
  assert.equal(byAgent.ok, false);
  const byOwnerNoDecision = co.transition('cat-ss-appreciation-b3', 'published', { kind: 'person', name: 'owner' });
  assert.equal(byOwnerNoDecision.refusal.reason, 'no_decision');
  assert.equal(co.transition('cat-ss-appreciation-b3', 'published', { kind: 'person', name: 'owner' }, { decision: 'dl-900' }).ok, true);
  const runDir = copyRunWithNewVersion('ss-appreciation-b3', {
    transition: { from: 'draft', to: 'draft', by: { kind: 'code', name: 'coordinator' }, at: '2026-11-26T16:30:00Z', evidence: [], remarks: 'after publication' },
    content: { text_en: 'Changed after publication.' },
  });
  const before = fs.readdirSync(path.join(catalogDir, 'store/files')).length;
  const report = buildCatalog({ ...p, runDir, runLabel: 'runs/supervisor-support/store', catalogDir, at: '2026-11-26T16:50:00Z' });
  const held = report.filter((r) => r.action === 'held');
  // The form holding the entry is held too (E3): it is not rebuilt around a held member.
  assert.deepEqual(held.map((r) => r.entry), ['cat-ss-appreciation-b3', 'cat-form-supervisor-support-interview-candidate']);
  assert.match(held[0].reason, /never rewritten/);
  assert.match(held[1].reason, /members held \(ss-appreciation-b3\)/);
  assert.equal(fs.readdirSync(path.join(catalogDir, 'store/files')).length, before);
  assert.throws(() => createStore(path.join(catalogDir, 'store')).put({ ...co.unit('cat-ss-appreciation-b3') }), /already exists/);
});

test('lineage: what an entry is made from, and what is made from a specification, by code', () => {
  const lin = lineage([p.runDir, path.join(built.catalogDir, 'store')]);
  const e = built.store.latest('cat-ss-appreciation-a4');
  const from = lin.madeFrom(`${e.id}@${e.version}`);
  assert.ok(from.includes(`ss-appreciation-a4@${run.latest('ss-appreciation-a4').version}`));
  assert.ok(from.includes('pool-supervisor-support-writer-a@1'));
  assert.ok(from.includes('spec-supervisor-support@4'));
  const used = lin.usedBy('spec-supervisor-support@4');
  assert.ok(used.includes(`${e.id}@${e.version}`));
  assert.ok(used.includes('cat-ss-q-gender@1'));
});

test('cards: every card is indexed with its hash and licence as written, and a card quoting item texts is refused', () => {
  const cards = fs.readdirSync(p.cardsDir).filter((f) => f.endsWith('.yaml'));
  for (const f of cards) {
    const e = built.store.latest(`cat-card-${f.replace(/\.yaml$/, '')}`);
    assert.ok(e, f);
    assert.deepEqual(validateFile(e, schemas), [], f);
    const text = fs.readFileSync(path.join(p.cardsDir, f), 'utf8');
    if (e.content.licence.commercial_use !== 'not stated on the card') assert.match(text, new RegExp(`commercial_use:\\s*"?${e.content.licence.commercial_use.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  }
  const comparison = JSON.parse(fs.readFileSync(p.comparisonFile, 'utf8'));
  const dir = tmp();
  const bad = path.join(dir, 'bad.yaml');
  fs.writeFileSync(bad, `id: bad\nname: Bad card\nnotes: "${comparison.items[0].quote}"\n`);
  assert.throws(() => cardEntryContent(bad, dir, comparison), /never holds item texts/);
});

test('catalog: on a published entry, a change of open decisions only is reported as stale live fields, not as a held source change', () => {
  const decisions = new Map([['dl-900', { decided_by: 'owner', option: 'publish' }]]);
  const catalogDir = tmp();
  buildCatalog({ ...p, catalogDir, at: AT });
  const co = createCoordinator({ dir: path.join(catalogDir, 'store'), definition: definitions['catalog-item@1'], clock: () => AT, decisions });
  assert.equal(co.transition('cat-ss-appreciation-b3', 'published', { kind: 'person', name: 'owner' }, { decision: 'dl-900' }).ok, true);
  const queueFile = path.join(tmp(), 'queue.yaml');
  fs.writeFileSync(queueFile, `${fs.readFileSync(p.queueFile, 'utf8')}\n- id: dq-900\n  kind: choose\n  question: 'Test entry naming ss-appreciation-b3.'\n  status: waiting\n`);
  const report = buildCatalog({ ...p, queueFile, catalogDir, at: '2026-11-26T18:00:00Z' });
  const r = report.find((x) => x.entry === 'cat-ss-appreciation-b3');
  assert.equal(r.action, 'live_fields_stale');
  assert.ok(!report.some((x) => x.action === 'held'));
});

test('catalog (re-review, test gap): an entry version a stored bundle used is marked for revisiting when its source changes, whatever the bundle\'s newest version', () => {
  const catalogDir = tmp();
  fs.cpSync(path.join(p.root, 'catalog/store'), path.join(catalogDir, 'store'), { recursive: true });
  const bundleFile = fs.readdirSync(path.join(catalogDir, 'store/files')).find((f) => f.startsWith('bundle-bundle-spec-'));
  const bundle = JSON.parse(fs.readFileSync(path.join(catalogDir, 'store/files', bundleFile), 'utf8'));
  const store0 = createStore(path.join(catalogDir, 'store'));
  const first = bundle.inputs.find((r) => r.id.startsWith('cat-ss-') && !r.id.startsWith('cat-ss-q-'));
  // The catalog may have moved past the stored bundle: a bundle version that
  // used the entry's newest version, then a later one that no longer uses it;
  // the earlier bundle version still counts.
  const used = { id: first.id, version: store0.latest(first.id).version };
  const usedBy = { ...bundle, version: bundle.version + 1, inputs: bundle.inputs.map((r) => (r.id === used.id ? used : r)) };
  store0.put(usedBy);
  store0.put({ ...bundle, version: bundle.version + 2, inputs: bundle.inputs.filter((r) => r.id !== used.id) });
  const s = createStore(path.join(catalogDir, 'store'));
  const sourceId = s.get(used.id, used.version).content.source.id;
  const runDir = copyRunWithNewVersion(sourceId, {
    transition: { from: 'translated', to: 'translated', by: { kind: 'code', name: 'coordinator' }, at: '2026-11-26T16:30:00Z', evidence: [], remarks: 'test change' },
    content: { text_en: 'Changed for the revisit test.' },
  });
  const report = buildCatalog({ ...p, runDir, runLabel: 'runs/supervisor-support/store', catalogDir, at: '2026-11-26T16:40:00Z' });
  const updated = report.find((r) => r.action === 'updated' && r.entry.startsWith(`${used.id}@`));
  assert.ok(updated, JSON.stringify(report.filter((r) => r.action !== 'unchanged')));
  const entry = createStore(path.join(catalogDir, 'store')).latest(used.id);
  assert.match(entry.content.changelog.at(-1).revisit_earlier_results, new RegExp(`^yes: ${used.id}@${used.version} was used by ${usedBy.id}@${usedBy.version}\\b`));
  const unusedEntry = report.find((r) => r.action === 'updated' && r.entry.startsWith('cat-form-'));
  assert.ok(unusedEntry, 'the form follows its member');
});

test('catalog (re-review, minor): a queue change naming a published form\'s translation decision is stale live fields, not a held form', () => {
  const decisions = new Map([['dl-900', { decided_by: 'owner', option: 'publish' }]]);
  const catalogDir = tmp();
  buildCatalog({ ...p, catalogDir, at: AT });
  const formId = 'cat-form-supervisor-support-interview-candidate';
  const dir = path.join(catalogDir, 'store');
  const forms = createCoordinator({ dir, definition: definitions['catalog-form@1'], clock: () => AT, decisions });
  const items = createCoordinator({ dir, definition: definitions['catalog-item@1'], clock: () => AT, decisions });
  // The members first, then a build so the form names their published versions, then the form.
  for (const m of forms.unit(formId).content.items) assert.equal(items.transition(m.entry.id, 'published', { kind: 'person', name: 'owner' }, { decision: 'dl-900' }).ok, true);
  buildCatalog({ ...p, catalogDir, at: '2026-11-26T17:00:00Z' });
  assert.equal(forms.unit(formId).status, 'draft');
  assert.equal(forms.transition(formId, 'published', { kind: 'person', name: 'owner' }, { decision: 'dl-900' }).ok, true);
  const he = forms.unit(formId).content.response_format.sources[1].id;
  const queueFile = path.join(tmp(), 'queue.yaml');
  fs.writeFileSync(queueFile, `${fs.readFileSync(p.queueFile, 'utf8')}\n- id: dq-901\n  kind: choose\n  question: 'Test entry naming ${he}.'\n  status: waiting\n`);
  const report = buildCatalog({ ...p, queueFile, catalogDir, at: '2026-11-26T18:00:00Z' });
  const r = report.find((x) => x.entry === formId);
  assert.equal(r.action, 'live_fields_stale', JSON.stringify(r));
});
