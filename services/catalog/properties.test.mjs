import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCoordinator } from '../pipeline/coordinator.mjs';
import { loadSchemas, validateFile } from '../pipeline/schemas.mjs';
import { createStore } from '../pipeline/store.mjs';
import { buildCatalog, cardEntryContent, definitions, lineage } from './catalog.mjs';
import { pinnedPaths } from './snapshot.mjs';

/**
 * Catalog properties (E4 QA, phase 5). Cases come from scale-catalog-keeping
 * (What the catalog holds, Publishing a version, Scale cards, Documentation,
 * The catalog code, Contract), provenance-versioning (Published is immutable,
 * Lineage), human-gates (a person's transition), the binding (who publishes)
 * and ADR-003 (Catalog). The code is called through its exports; fixtures are
 * built here on temporary directories. The repository's run store, cards,
 * queue and comparison set are only read; nothing is written to `catalog/`,
 * `runs/` or `decisions/`. Fixed clock throughout.
 *
 * A test marked `todo` shows a defect found by this suite.
 */

const schemas = loadSchemas();
// The run, queue, cards and catalog as of a pinned commit (snapshot.mjs), never the live files.
const p = pinnedPaths();
const T0 = '2026-11-26T16:00:00Z';
const T1 = '2026-11-26T17:00:00Z';
const T2 = '2026-11-26T18:00:00Z';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-qa-catalog-'));
const OWNER = { kind: 'person', name: 'owner' };
const CODE = { kind: 'code', name: 'catalog-keeping' };
const DECISIONS = new Map([['dl-900', { decided_by: 'owner', option: 'publish' }], ['dl-901', { decided_by: 'intern', option: 'publish' }]]);
const sha = (buf) => createHash('sha256').update(buf).digest('hex');

/** Hash of every file under a directory, by relative path. */
function fingerprint(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else out[path.relative(dir, f)] = sha(fs.readFileSync(f));
    }
  };
  walk(dir);
  return out;
}

/** A private copy of the real run store (2.5 MB) that tests may extend with new versions. */
function runCopy() {
  const dir = tmp();
  fs.cpSync(p.runDir, dir, { recursive: true });
  return dir;
}

/** Writes the next version of a unit in a run store copy, with one more transition. */
function bump(runDir, unitId, { to, provisional, content = {}, remarks, by = { kind: 'code', name: 'coordinator' }, at = '2026-11-26T16:30:00Z' }) {
  const s = createStore(runDir);
  const latest = s.latest(unitId);
  const transition = { from: latest.status, to: to ?? latest.status, by, at, evidence: [], ...(remarks ? { remarks } : {}) };
  const next = {
    ...latest,
    version: latest.version + 1,
    status: to ?? latest.status,
    provisional: provisional ?? latest.provisional,
    inputs: [{ id: latest.id, version: latest.version }],
    transitions: [...latest.transitions, transition],
    content: { ...latest.content, ...content },
  };
  s.put(next);
  return next;
}

/** A cards directory with copies of two real cards. */
function cardsCopy(names = ['bits.yaml', 'nsq.yaml']) {
  const dir = tmp();
  for (const n of names) fs.copyFileSync(path.join(p.cardsDir, n), path.join(dir, n));
  return dir;
}

const build = (over = {}) => {
  const catalogDir = over.catalogDir ?? tmp();
  const report = buildCatalog({ ...p, catalogDir, at: T0, ...over });
  return { catalogDir, report, store: createStore(path.join(catalogDir, 'store')) };
};
const countFiles = (catalogDir) => fs.readdirSync(path.join(catalogDir, 'store/files')).length;
const coordinatorFor = (catalogDir, schema, decisions = DECISIONS) => createCoordinator({ dir: path.join(catalogDir, 'store'), definition: definitions[schema], clock: () => T1, decisions });

const baseline = build({ cardsDir: cardsCopy() });
const runStore = createStore(p.runDir);
const sourceUnits = runStore.ids().map((id) => runStore.latest(id)).filter((f) => ['item@1', 'question@1'].includes(f.schema));

// ===== Entries mirror the source =====

test('catalog C1: every entry validates, is a draft after a build, and is made by code only', () => {
  for (const id of baseline.store.ids()) {
    const e = baseline.store.latest(id);
    assert.deepEqual(validateFile(e, schemas), [], id);
    assert.equal(e.status, 'draft', `${id}: a build never publishes`);
  }
  const log = baseline.store.read('transitions');
  assert.ok(log.length > 0);
  for (const t of log) assert.ok(t.by.kind === 'code', `${t.unit ?? t.id}: transition by ${JSON.stringify(t.by)}`);
});

test('catalog C2: an entry carries the source\'s real status and provisional flag for every status a unit can reach', () => {
  const runDir = runCopy();
  const ids = sourceUnits.filter((u) => u.schema === 'item@1').map((u) => u.id).slice(0, 8);
  const statuses = ['draft', 'reviewed', 'translated', 'interviewed', 'in_pilot', 'verified', 'rejected', 'translated'];
  ids.forEach((id, i) => bump(runDir, id, { to: statuses[i], provisional: i % 2 === 0, by: { kind: 'person', name: 'owner' }, remarks: `qa remark ${i}` }));
  const { store } = build({ runDir, cardsDir: cardsCopy() });
  ids.forEach((id, i) => {
    const src = createStore(runDir).latest(id);
    const e = store.latest(`cat-${id}`);
    assert.equal(e.content.source_status, statuses[i], id);
    assert.equal(e.content.source_provisional, i % 2 === 0, id);
    assert.equal(e.provisional, i % 2 === 0, `${id}: the entry's flag mirrors the source's`);
    assert.deepEqual(e.content.source, { id, version: src.version });
    assert.equal(e.content.status_history.at(-1).to, statuses[i]);
    assert.equal(e.status, 'draft', 'a catalog status is not the item status: the entry is a draft');
    assert.deepEqual(validateFile(e, schemas), [], id);
  });
});

test('catalog C3: the catalog never changes the run store: not a file, not a status, not a log line', () => {
  const runDir = runCopy();
  const before = fingerprint(runDir);
  build({ runDir, cardsDir: cardsCopy() });
  build({ runDir, cardsDir: cardsCopy(), at: T1 });
  assert.deepEqual(fingerprint(runDir), before);
});

test('catalog C4: no text is invented - a unit that is only draft or reviewed has no Hebrew or Russian form, only what it waits on', () => {
  for (const u of sourceUnits) {
    const e = baseline.store.latest(`cat-${u.id}`);
    for (const lang of ['he', 'ru']) {
      const t = e.content.texts[lang];
      if (['draft', 'reviewed'].includes(u.status)) {
        assert.equal(t.forms, undefined, `${u.id} (${u.status}) has an ${lang} text`);
        assert.ok(t.waiting?.length > 0, `${u.id}: nothing says why ${lang} is missing`);
      } else if (u.status === 'translated') {
        assert.ok(t.forms && Object.keys(t.forms).length > 0, `${u.id}: translated without ${lang} forms`);
      }
    }
    assert.equal(e.content.texts.en.text, u.content.text_en, `${u.id}: the English text is the source's`);
  }
});

test('catalog C5: the TRAPD trail lists what is missing - the people\'s steps are never glossed over', () => {
  for (const u of sourceUnits.filter((x) => x.schema === 'item@1')) {
    const e = baseline.store.latest(`cat-${u.id}`);
    const missing = e.content.trail.missing;
    assert.ok(missing.includes('cognitive interviews (live participants; not done)'), u.id);
    for (const lang of ['he', 'ru']) assert.ok(missing.includes(`${lang}: bilingual expert confirmation (people)`), `${u.id} ${lang}`);
    if (!u.content.translations?.he) assert.ok(missing.some((m) => m.startsWith('he: no final text')), u.id);
  }
});

test('catalog C6: the project\'s own licence reads "terms not set (dq-038)" and dq-038 is open on every item entry; the catalog decides no licence', () => {
  for (const u of sourceUnits) {
    const e = baseline.store.latest(`cat-${u.id}`);
    assert.equal(e.content.licence, "project's own; terms not set (dq-038)");
    assert.ok(e.content.open_decisions.includes('dq-038'));
  }
  const text = JSON.stringify(baseline.store.ids().map((id) => baseline.store.latest(id).content.licence));
  assert.doesNotMatch(text.replace(/"project's own; terms not set \(dq-038\)"/g, ''), /CC BY|MIT|Apache|GPL|free for/i);
});

test('catalog C7 (D8, fixed): a rejected item stays in the catalog, with its reason', () => {
  const runDir = runCopy();
  const id = sourceUnits.find((u) => u.schema === 'item@1' && u.status === 'translated').id;
  bump(runDir, id, { to: 'rejected', by: OWNER, remarks: 'dropped: double-barrelled in Russian' });
  const { store } = build({ runDir, cardsDir: cardsCopy() });
  const e = store.latest(`cat-${id}`);
  assert.equal(e.content.source_status, 'rejected', 'it stays');
  assert.match(JSON.stringify(e.content), /double-barrelled in Russian/);
});

// ===== Idempotence and versions =====

test('catalog C8: a rebuild with nothing changed writes nothing, at any later time, and the files stay byte-identical', () => {
  const cards = cardsCopy();
  const b = build({ cardsDir: cards });
  const before = fingerprint(path.join(b.catalogDir, 'store'));
  for (const at of [T1, T2, '2027-01-01T00:00:00Z']) {
    const again = buildCatalog({ ...p, cardsDir: cards, catalogDir: b.catalogDir, at });
    assert.ok(again.every((r) => r.action === 'unchanged'), JSON.stringify(again.filter((r) => r.action !== 'unchanged')));
  }
  assert.deepEqual(fingerprint(path.join(b.catalogDir, 'store')), before);
});

test('catalog C9: the same sources built twice from nothing give the same files', () => {
  const cards = cardsCopy();
  const a = build({ cardsDir: cards });
  const b = build({ cardsDir: cards });
  assert.deepEqual(fingerprint(path.join(a.catalogDir, 'store/files')), fingerprint(path.join(b.catalogDir, 'store/files')));
});

test('catalog C10: a changed source makes exactly its entry a new version; earlier versions stay; the change log grows by one record each time', () => {
  const cards = cardsCopy();
  const runDir = runCopy();
  const id = sourceUnits.find((u) => u.schema === 'item@1' && u.status === 'translated').id;
  const first = build({ runDir, cardsDir: cards });
  const v1 = first.store.latest(`cat-${id}`);
  assert.equal(v1.version, 1);
  assert.equal(v1.content.changelog.length, 1);
  bump(runDir, id, { content: { text_en: 'First changed wording of this item.' }, remarks: 'qa rework one' });
  const r2 = buildCatalog({ ...p, runDir, cardsDir: cards, catalogDir: first.catalogDir, at: T1 });
  assert.deepEqual(r2.filter((r) => r.action !== 'unchanged').map((r) => r.entry).filter((e) => e.startsWith(`cat-${id}`)), [`cat-${id}@2`]);
  bump(runDir, id, { content: { text_en: 'Second changed wording of this item.' }, remarks: 'qa rework two' });
  buildCatalog({ ...p, runDir, cardsDir: cards, catalogDir: first.catalogDir, at: T2 });
  const s = createStore(path.join(first.catalogDir, 'store'));
  assert.deepEqual(s.get(`cat-${id}`, 1), v1, 'version 1 is untouched');
  const v3 = s.latest(`cat-${id}`);
  assert.equal(v3.version, 3);
  assert.deepEqual(v3.content.changelog.map((c) => c.entry_version), [1, 2, 3]);
  for (const c of v3.content.changelog.slice(1)) {
    assert.equal(c.approved_by, null, 'the catalog approves nothing');
    assert.ok(c.what && c.why && c.revisit_earlier_results, 'what, why and whether earlier results are affected');
  }
  assert.match(v3.content.changelog[1].why, /qa rework one/);
  assert.match(v3.content.changelog[2].why, /qa rework two/);
  assert.equal(v3.content.texts.en.text, 'Second changed wording of this item.');
  assert.deepEqual(validateFile(v3, schemas), []);
  // Other entries kept their versions.
  const other = sourceUnits.find((u) => u.id !== id);
  assert.equal(s.latest(`cat-${other.id}`).version, 1);
});

test('catalog C11: a change of status alone (translated -> interviewed by the owner) is a new entry version that says so', () => {
  const cards = cardsCopy();
  const runDir = runCopy();
  const id = sourceUnits.find((u) => u.schema === 'item@1' && u.status === 'translated').id;
  const first = build({ runDir, cardsDir: cards });
  bump(runDir, id, { to: 'interviewed', by: OWNER, remarks: 'interviews done' });
  buildCatalog({ ...p, runDir, cardsDir: cards, catalogDir: first.catalogDir, at: T1 });
  const e = createStore(path.join(first.catalogDir, 'store')).latest(`cat-${id}`);
  assert.equal(e.version, 2);
  assert.equal(e.content.source_status, 'interviewed');
  assert.match(e.content.changelog.at(-1).what, /status translated -> interviewed/);
});

test('catalog C12: the interview-candidate form holds exactly the reviewed and translated items; an item that moves on leaves the next version of the form', () => {
  const cards = cardsCopy();
  const runDir = runCopy();
  const formId = 'cat-form-supervisor-support-interview-candidate';
  const first = build({ runDir, cardsDir: cards });
  const f1 = first.store.latest(formId);
  const members = f1.content.items.map((i) => i.source.id);
  const expected = createStore(runDir).ids().map((i) => createStore(runDir).latest(i)).filter((u) => u.schema === 'item@1' && ['reviewed', 'translated'].includes(u.status)).map((u) => u.id).sort();
  assert.deepEqual([...members].sort(), expected);
  const leaving = f1.content.items.find((i) => i.source_status === 'translated').source.id;
  bump(runDir, leaving, { to: 'interviewed', by: OWNER });
  buildCatalog({ ...p, runDir, cardsDir: cards, catalogDir: first.catalogDir, at: T1 });
  const f2 = createStore(path.join(first.catalogDir, 'store')).latest(formId);
  assert.equal(f2.version, 2);
  assert.ok(!f2.content.items.some((i) => i.source.id === leaving));
  assert.equal(f2.content.items.length, members.length - 1);
  assert.deepEqual(f2.content.open_decisions, [...new Set(f2.content.items.flatMap((i) => first.store.latest(i.entry.id).content.open_decisions))].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3))));
});

// ===== Who publishes =====

const draftEntries = [['catalog-item@1', 'cat-ss-appreciation-b3'], ['catalog-form@1', 'cat-form-supervisor-support-interview-candidate'], ['catalog-card@1', 'cat-card-bits']];

test('catalog P1: no agent, role, code or coordinator publishes or deprecates; each refusal is logged and the entry is untouched', () => {
  const b = build({ cardsDir: cardsCopy() });
  const actors = [
    CODE, { kind: 'code', name: 'coordinator' }, { kind: 'code', name: 'driver' },
    ...['scale-catalog-keeping', 'item-writing', 'item-review', 'methodologist-panel', 'psychometric-analysis', 'bundle-assembly', 'scale-ip-guard'].map((name) => ({ kind: 'role', name })),
    { kind: 'person', name: 'intern' }, { kind: 'person', name: 'methodologist' }, { kind: 'person', name: 'Owner' },
  ];
  for (const [schema, id] of draftEntries) {
    const co = coordinatorFor(b.catalogDir, schema);
    const before = fingerprint(path.join(b.catalogDir, 'store/files'));
    const refusals = co.store.read('refusals').length;
    let n = 0;
    for (const to of ['published', 'deprecated']) {
      for (const actor of actors) {
        for (const opts of [{}, { decision: 'dl-900' }, { decision: 'dl-901' }, { decision: 'dl-nope' }]) {
          const r = co.transition(id, to, actor, opts);
          assert.equal(r.ok, false, `${id} -> ${to} by ${JSON.stringify(actor)} ${JSON.stringify(opts)}`);
          n++;
        }
      }
    }
    assert.equal(co.store.read('refusals').length, refusals + n, `${id}: every refusal is logged`);
    assert.deepEqual(fingerprint(path.join(b.catalogDir, 'store/files')), before, `${id} untouched`);
    assert.equal(co.unit(id).status, 'draft');
  }
});

test('catalog P2: the owner needs a decision of the owner in the log; none, an unknown one and another person\'s are refused; a real one publishes', () => {
  const b = build({ cardsDir: cardsCopy() });
  for (const [schema, id] of draftEntries) {
    const co = coordinatorFor(b.catalogDir, schema);
    assert.equal(co.transition(id, 'published', OWNER).refusal.reason, 'no_decision');
    assert.equal(co.transition(id, 'published', OWNER, { decision: 'dl-nope' }).ok, false);
    assert.equal(co.transition(id, 'published', OWNER, { decision: 'dl-901' }).ok, false, 'a decision by someone who is not the owner');
    assert.equal(co.unit(id).status, 'draft');
    const ok = co.transition(id, 'published', OWNER, { decision: 'dl-900' });
    assert.equal(ok.ok, true, id);
    assert.equal(co.unit(id).status, 'published');
    assert.equal(co.transition(id, 'deprecated', OWNER, { decision: 'dl-900' }).ok, true, 'owner may deprecate with a decision');
    assert.equal(co.unit(id).status, 'deprecated');
  }
});

test('catalog P3: a published entry cannot go back to draft or be published again, by anyone', () => {
  const b = build({ cardsDir: cardsCopy() });
  const co = coordinatorFor(b.catalogDir, 'catalog-item@1');
  const id = 'cat-ss-appreciation-b3';
  assert.equal(co.transition(id, 'published', OWNER, { decision: 'dl-900' }).ok, true);
  for (const actor of [OWNER, CODE, { kind: 'role', name: 'scale-catalog-keeping' }]) {
    for (const to of ['draft', 'published']) assert.equal(co.transition(id, to, actor, { decision: 'dl-900' }).ok, false, `${actor.name} -> ${to}`);
  }
  assert.equal(co.unit(id).status, 'published');
});

// ===== Published is immutable =====

test('catalog I1: a published entry is held when its source changes, never rewritten; later builds keep holding it', () => {
  const cards = cardsCopy();
  const runDir = runCopy();
  const b = build({ runDir, cardsDir: cards });
  const id = 'ss-appreciation-b3';
  const co = coordinatorFor(b.catalogDir, 'catalog-item@1');
  assert.equal(co.transition(`cat-${id}`, 'published', OWNER, { decision: 'dl-900' }).ok, true);
  const published = createStore(path.join(b.catalogDir, 'store')).latest(`cat-${id}`);
  bump(runDir, id, { content: { text_en: 'Rewritten after publication.' }, remarks: 'after publication' });
  const before = fingerprint(path.join(b.catalogDir, 'store'));
  for (const at of [T1, T2]) {
    const report = buildCatalog({ ...p, runDir, cardsDir: cards, catalogDir: b.catalogDir, at });
    // After E3: the form that holds the entry is held with it, so it never pairs the old entry with the new source.
    const form = 'cat-form-supervisor-support-interview-candidate';
    assert.deepEqual(report.filter((r) => r.action === 'held').map((r) => r.entry), [`cat-${id}`, form]);
    assert.match(report.find((r) => r.entry === `cat-${id}`).reason, /never rewritten/);
    assert.ok(report.filter((r) => r.entry !== `cat-${id}` && r.entry !== form).every((r) => r.action === 'unchanged'), 'nothing else moves');
  }
  assert.deepEqual(fingerprint(path.join(b.catalogDir, 'store')), before, 'not one byte of the store changed');
  const s = createStore(path.join(b.catalogDir, 'store'));
  assert.deepEqual(s.latest(`cat-${id}`), published);
  assert.equal(s.latest(`cat-${id}`).status, 'published');
});

test('catalog I2: a published entry whose source did not change is not held and not rewritten', () => {
  const cards = cardsCopy();
  const b = build({ cardsDir: cards });
  // A draft item, so that no form follows its publication (the run moves on).
  const draft = sourceUnits.find((u) => u.schema === 'item@1' && u.status === 'draft');
  assert.equal(coordinatorFor(b.catalogDir, 'catalog-item@1').transition(`cat-${draft.id}`, 'published', OWNER, { decision: 'dl-900' }).ok, true);
  const report = buildCatalog({ ...p, cardsDir: cards, catalogDir: b.catalogDir, at: T1 });
  assert.ok(report.every((r) => r.action === 'unchanged'), JSON.stringify(report.filter((r) => r.action !== 'unchanged')));
});

test('catalog I3: a deprecated entry is held too, for items, forms and cards', () => {
  const cards = cardsCopy();
  const runDir = runCopy();
  const b = build({ runDir, cardsDir: cards });
  for (const [schema, id] of draftEntries) {
    const co = coordinatorFor(b.catalogDir, schema);
    assert.equal(co.transition(id, 'deprecated', OWNER, { decision: 'dl-900' }).ok, true);
  }
  const member = createStore(path.join(b.catalogDir, 'store')).latest('cat-form-supervisor-support-interview-candidate').content.items.find((i) => i.source_status === 'translated');
  bump(runDir, 'ss-appreciation-b3', { content: { text_en: 'Changed after deprecation.' } });
  bump(runDir, member.source.id, { content: { text_en: 'Changed for the form.' } });
  fs.appendFileSync(path.join(cards, 'bits.yaml'), '\nnotes_after_deprecation: changed\n');
  const before = fingerprint(path.join(b.catalogDir, 'store/files'));
  const report = buildCatalog({ ...p, runDir, cardsDir: cards, catalogDir: b.catalogDir, at: T1 });
  const held = report.filter((r) => r.action === 'held').map((r) => r.entry).sort();
  assert.ok(held.includes('cat-ss-appreciation-b3') && held.includes('cat-card-bits') && held.includes('cat-form-supervisor-support-interview-candidate'), held.join(','));
  for (const f of Object.keys(before)) assert.equal(fingerprint(path.join(b.catalogDir, 'store/files'))[f], before[f], `${f} is unchanged`);
});

test('catalog I4: a published form or card is held when a member or the card changes; the draft items beside them still update', () => {
  const cards = cardsCopy();
  const runDir = runCopy();
  const b = build({ runDir, cardsDir: cards });
  coordinatorFor(b.catalogDir, 'catalog-form@1').transition('cat-form-supervisor-support-interview-candidate', 'published', OWNER, { decision: 'dl-900' });
  coordinatorFor(b.catalogDir, 'catalog-card@1').transition('cat-card-nsq', 'published', OWNER, { decision: 'dl-900' });
  const published = createStore(path.join(b.catalogDir, 'store'));
  const versions = { form: published.latest('cat-form-supervisor-support-interview-candidate').version, card: published.latest('cat-card-nsq').version };
  const member = published.latest('cat-form-supervisor-support-interview-candidate').content.items.find((i) => i.source_status === 'translated').source.id;
  bump(runDir, member, { content: { text_en: 'Changed under a published form.' } });
  fs.appendFileSync(path.join(cards, 'nsq.yaml'), '\nextra_note: changed\n');
  const report = buildCatalog({ ...p, runDir, cardsDir: cards, catalogDir: b.catalogDir, at: T1 });
  const held = report.filter((r) => r.action === 'held').map((r) => r.entry).sort();
  assert.deepEqual(held, ['cat-card-nsq', 'cat-form-supervisor-support-interview-candidate']);
  assert.ok(report.some((r) => r.action === 'updated' && r.entry === `cat-${member}@2`), 'the member\'s own draft entry is a new version');
  const s = createStore(path.join(b.catalogDir, 'store'));
  assert.equal(s.latest('cat-card-nsq').version, versions.card);
  assert.equal(s.latest('cat-form-supervisor-support-interview-candidate').version, versions.form);
  assert.equal(s.latest('cat-card-nsq').status, 'published');
  assert.equal(s.latest('cat-form-supervisor-support-interview-candidate').status, 'published');
});

test('catalog I5: nothing can overwrite a stored version', () => {
  const b = build({ cardsDir: cardsCopy() });
  const s = createStore(path.join(b.catalogDir, 'store'));
  assert.throws(() => s.put({ ...s.latest('cat-ss-appreciation-b3') }), /already exists/);
});

// ===== Scale cards =====

const comparison = JSON.parse(fs.readFileSync(p.comparisonFile, 'utf8'));
const longQuotes = comparison.items.filter((i) => i.quote.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().length >= 20);

function cardFile(dir, name, extra = '') {
  const file = path.join(dir, name);
  fs.writeFileSync(file, `id: ${name.replace(/\.yaml$/, '')}\nname: Test card\nitems_total: 4\nlicense:\n  commercial_use: free\n  permission_required: "false"\n  terms_url: "https://example.org/terms"\nlanguages:\n  en:\n    status: original\n  he:\n    status: not_found\n  ru:\n    status: not_found\nopen_questions:\n  - nothing opened\n${extra}`);
  return file;
}

test('cards K1: a card that quotes an item text of the comparison set is refused - exact, in capitals, re-punctuated, re-wrapped, in any field', () => {
  assert.ok(longQuotes.length >= 10);
  const dir = tmp();
  for (const item of longQuotes) {
    const q = item.quote;
    const variants = [
      `notes: "${q}"\n`,
      `notes: "${q.toUpperCase()}"\n`,
      `notes: >-\n  ${q.split(' ').join('\n  ')}\n`,
      `notes: "${q.replace(/ /g, ',  ')}."\n`,
      `open_note: |\n  see: ${q}\n`,
    ];
    variants.forEach((extra, i) => {
      const file = cardFile(dir, `v${i}.yaml`, extra);
      assert.throws(() => cardEntryContent(file, dir, comparison), /never holds item texts/, `${item.card}/${item.label} variant ${i}`);
    });
  }
  const clean = cardFile(dir, 'clean.yaml');
  assert.equal(cardEntryContent(clean, dir, comparison).card, 'clean', 'control: a card without item texts is indexed');
});

test('cards K2: a build refuses a card that quotes an item text, and the card never reaches the store', () => {
  const cards = cardsCopy();
  fs.writeFileSync(path.join(cards, 'leaky.yaml'), fs.readFileSync(cardFile(tmp(), 'leaky.yaml', `notes: "${longQuotes[0].quote}"\n`), 'utf8'));
  const catalogDir = tmp();
  assert.throws(() => buildCatalog({ ...p, cardsDir: cards, catalogDir, at: T0 }), /never holds item texts/);
  assert.ok(!fs.existsSync(path.join(catalogDir, 'store/files/cat-card-leaky@1.json')));
});

test('cards K3: no entry of the catalog holds an item text of the comparison set', () => {
  const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const b = build();
  const stored = b.store.ids().map((id) => norm(JSON.stringify(b.store.latest(id).content))).join(' || ');
  for (const item of longQuotes) assert.ok(!stored.includes(norm(item.quote)), `${item.card}/${item.label}`);
  for (const id of b.store.ids().filter((x) => x.startsWith('cat-card-'))) {
    assert.deepEqual(validateFile(b.store.latest(id), schemas), [], id);
  }
});

test('cards K4: a card is indexed with its content hash; a changed card is a new entry version, an unchanged one writes nothing', () => {
  const cards = cardsCopy();
  const b = build({ cardsDir: cards });
  const e1 = b.store.latest('cat-card-bits');
  assert.equal(e1.content.sha256, sha(fs.readFileSync(path.join(cards, 'bits.yaml'))));
  assert.equal(e1.content.path, path.relative(p.root, path.join(cards, 'bits.yaml')));
  fs.appendFileSync(path.join(cards, 'bits.yaml'), '\n# a harmless trailing comment\n');
  const report = buildCatalog({ ...p, cardsDir: cards, catalogDir: b.catalogDir, at: T1 });
  assert.deepEqual(report.filter((r) => r.action === 'updated').map((r) => r.entry), ['cat-card-bits@2']);
  const e2 = createStore(path.join(b.catalogDir, 'store')).latest('cat-card-bits');
  assert.notEqual(e2.content.sha256, e1.content.sha256);
  assert.equal(e2.content.changelog.at(-1).entry_version, 2);
  assert.match(e2.content.changelog.at(-1).why, /card file changed/);
});

test('cards K5: unknown stays unknown - a card without a licence block or language statuses gets "not stated on the card", never a guess', () => {
  const dir = tmp();
  const file = path.join(dir, 'bare.yaml');
  fs.writeFileSync(file, 'id: bare\nname: Bare card\n');
  const c = cardEntryContent(file, dir, comparison);
  assert.deepEqual(c.licence, { commercial_use: 'not stated on the card', permission_required: 'not stated on the card', terms_url: 'not stated on the card' });
  assert.deepEqual(c.languages, { en: 'not stated on the card', he: 'not stated on the card', ru: 'not stated on the card' });
  assert.equal(c.items_total, 'not stated on the card');
  fs.writeFileSync(path.join(dir, 'unk.yaml'), fs.readFileSync(cardFile(dir, 'unk0.yaml'), 'utf8').replace('commercial_use: free', 'commercial_use: unknown').replace('permission_required: "false"', 'permission_required: unknown'));
  const u = cardEntryContent(path.join(dir, 'unk.yaml'), dir, comparison);
  assert.equal(u.licence.commercial_use, 'unknown', 'as written');
  assert.equal(u.licence.permission_required, 'unknown', 'as written');
});

test('cards K6: every real card is indexed once, with the licence and language statuses it states', () => {
  const b = build();
  const files = fs.readdirSync(p.cardsDir).filter((f) => f.endsWith('.yaml'));
  const ids = b.store.ids().filter((x) => x.startsWith('cat-card-'));
  assert.equal(ids.length, files.length);
  for (const f of files) {
    const text = fs.readFileSync(path.join(p.cardsDir, f), 'utf8');
    const e = b.store.latest(`cat-card-${f.replace(/\.yaml$/, '')}`);
    assert.equal(e.content.sha256, sha(Buffer.from(text)));
    for (const lang of ['en', 'he', 'ru']) {
      const m = text.match(new RegExp(`^ {2}${lang}:\\n {4}status:\\s*(\\S+)`, 'm'));
      if (m) assert.equal(e.content.languages[lang], m[1], `${f} ${lang}`);
    }
  }
});

// ===== Lineage =====

function writeStore(dir, files) {
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
  for (const f of files) fs.writeFileSync(path.join(dir, 'files', `${f.id}@${f.version}.json`), JSON.stringify({ schema: 'x@1', ...f }));
}

test('lineage L1: on random graphs over two stores, madeFrom and usedBy are the two directions of one relation and equal a brute-force closure', () => {
  let s = 4242;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
  for (let round = 0; round < 40; round++) {
    const n = 2 + Math.floor(rnd() * 14);
    const nodes = Array.from({ length: n }, (_, i) => ({ id: `n${i}`, version: 1 + Math.floor(rnd() * 3) }));
    const files = nodes.map((node, i) => ({ ...node, inputs: nodes.slice(0, i).filter(() => rnd() < 0.3).map((x) => ({ id: x.id, version: x.version })) }));
    const dirs = [tmp(), tmp()];
    writeStore(dirs[0], files.filter((_, i) => i % 2 === 0));
    writeStore(dirs[1], files.filter((_, i) => i % 2 === 1));
    const lin = lineage(dirs);
    const key = (r) => `${r.id}@${r.version}`;
    const direct = new Map(files.map((f) => [key(f), f.inputs.map(key)]));
    const closure = (start) => {
      const seen = new Set();
      const stack = [start];
      while (stack.length) for (const x of direct.get(stack.pop()) ?? []) if (!seen.has(x)) { seen.add(x); stack.push(x); }
      return [...seen].sort();
    };
    for (const f of files) {
      const k = key(f);
      assert.deepEqual(lin.madeFrom(k), closure(k), `madeFrom ${k}`);
      const used = files.map(key).filter((o) => closure(o).includes(k)).sort();
      assert.deepEqual(lin.usedBy(k), used, `usedBy ${k}`);
      for (const a of lin.madeFrom(k)) assert.ok(lin.usedBy(a).includes(k), `${k} made from ${a} but ${a} is not used by ${k}`);
      assert.ok(!lin.madeFrom(k).includes(k));
      assert.ok(lin.has(k));
    }
    assert.deepEqual(lin.madeFrom('nope@9'), []);
    assert.deepEqual(lin.usedBy('nope@9'), []);
    assert.equal(lin.has('nope@9'), false);
  }
});

test('lineage L2: every catalog entry is traceable both ways to its source and on to the specification', () => {
  const b = build();
  const lin = lineage([p.runDir, path.join(b.catalogDir, 'store')]);
  for (const u of sourceUnits) {
    const e = b.store.latest(`cat-${u.id}`);
    const ek = `${e.id}@${e.version}`;
    const sk = `${u.id}@${u.version}`;
    assert.ok(lin.madeFrom(ek).includes(sk), `${ek} is not made from ${sk}`);
    assert.ok(lin.usedBy(sk).includes(ek), `${sk} is not used by ${ek}`);
    for (const from of lin.madeFrom(sk)) assert.ok(lin.madeFrom(ek).includes(from), `${ek} lost the ancestor ${from}`);
  }
  const specs = [...new Set(sourceUnits.flatMap((u) => lineage([p.runDir]).madeFrom(`${u.id}@${u.version}`).filter((x) => x.startsWith('spec-'))))];
  assert.ok(specs.length >= 1);
  for (const spec of specs) for (const u of sourceUnits.filter((x) => lin.madeFrom(`${x.id}@${x.version}`).includes(spec))) {
    assert.ok(lin.usedBy(spec).includes(`cat-${u.id}@${b.store.latest(`cat-${u.id}`).version}`), `${spec} -> cat-${u.id}`);
  }
});

test('lineage L3: a new entry version is made from its previous version and from the new source version', () => {
  const cards = cardsCopy();
  const runDir = runCopy();
  const id = sourceUnits.find((u) => u.schema === 'item@1' && u.status === 'translated').id;
  const first = build({ runDir, cardsDir: cards });
  const next = bump(runDir, id, { content: { text_en: 'Lineage check wording.' } });
  buildCatalog({ ...p, runDir, cardsDir: cards, catalogDir: first.catalogDir, at: T1 });
  const lin = lineage([runDir, path.join(first.catalogDir, 'store')]);
  const from = lin.madeFrom(`cat-${id}@2`);
  assert.ok(from.includes(`cat-${id}@1`) && from.includes(`${id}@${next.version}`));
  assert.ok(lin.usedBy(`cat-${id}@1`).includes(`cat-${id}@2`));
});
