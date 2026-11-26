import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadSchemas, validateFile } from '../pipeline/schemas.mjs';
import { createStore } from '../pipeline/store.mjs';
import { AssemblyRefused, assemble } from './assemble.mjs';
import { buildBundle, root } from './build.mjs';

/**
 * Phase 5 check (b), the bundle half (bundle-assembly): a deterministic
 * assembler over the catalog, en/he/ru, the dq-007 provisional version
 * scheme, dq-024 open, and everything that waits on a person marked waiting.
 */

const schemas = loadSchemas();
const catalog = createStore(path.join(root, 'catalog/store'));
const specFile = path.join(root, 'catalog/bundle-specs/bundle-spec-supervisor-support-interview-1.json');
const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'));
const withContent = (change) => ({ ...spec, content: { ...spec.content, ...change } });
const { bundle, rendered } = assemble(spec, catalog);
const scale = (lang, b = bundle) => b.content.languages[lang].blocks.find((x) => x.kind === 'scale');
const questions = (lang) => bundle.content.languages[lang].blocks.find((x) => x.kind === 'questions').units;

test('bundle: the specification and the bundle match their schemas', () => {
  assert.deepEqual(validateFile(spec, schemas), []);
  assert.deepEqual(validateFile(bundle, schemas), []);
});

test('bundle: the same specification and catalog give byte-identical bundles and texts', () => {
  const again = assemble(spec, catalog);
  assert.equal(JSON.stringify(again.bundle), JSON.stringify(bundle));
  for (const lang of spec.content.languages) assert.equal(again.rendered[lang], rendered[lang]);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bundle-'));
  fs.cpSync(path.join(root, 'catalog/store'), path.join(dir, 'store'), { recursive: true });
  const built = buildBundle(specFile, { catalogDir: dir });
  for (const lang of spec.content.languages) {
    assert.equal(fs.readFileSync(path.join(built.out, `${lang}.md`), 'utf8'), fs.readFileSync(path.join(root, 'catalog/bundles', `${bundle.id}@1`, `${lang}.md`), 'utf8'), lang);
  }
});

test('bundle: item order is seeded by the specification; catalog order keeps the form', () => {
  const ids = (b) => scale('en', b).units.map((u) => u.source.id);
  const other = assemble(withContent({ seed: 'another-seed' }), catalog).bundle;
  assert.notDeepEqual(ids(other), ids(bundle));
  assert.deepEqual([...ids(other)].sort(), [...ids(bundle)].sort());
  const inCatalog = assemble(withContent({ forms: [{ ...spec.content.forms[0], order: 'catalog' }] }), catalog).bundle;
  const form = catalog.get(spec.content.forms[0].entry.id, spec.content.forms[0].entry.version);
  assert.deepEqual(ids(inCatalog), form.content.items.map((i) => i.source.id));
});

test('bundle: consent first, then the questions in routing order, then the scale; Hebrew alone asks the supervisor gender', () => {
  for (const lang of ['en', 'he', 'ru']) {
    assert.deepEqual(bundle.content.languages[lang].blocks.map((b) => b.kind), ['consent', 'questions', 'scale']);
    assert.deepEqual(bundle.content.languages[lang].blocks[0].waiting, ['dq-039']);
  }
  assert.deepEqual(questions('he').map((u) => u.source.id), ['ss-q-screening', 'ss-q-gender', 'ss-q-role', 'ss-q-tenure']);
  for (const lang of ['en', 'ru']) assert.deepEqual(questions(lang).map((u) => u.source.id), ['ss-q-screening', 'ss-q-role', 'ss-q-tenure']);
});

test('bundle: dq-007 versions branch on the supervisor-gender answer; the answers dq-024 leaves open wait; Russian form selection waits', () => {
  const he = scale('he').units.find((u) => u.source.id === 'ss-appreciation-a4');
  const entry = catalog.get(he.entry.id, he.entry.version);
  assert.equal(he.branches.male.text, entry.content.texts.he.forms['*/m']);
  assert.equal(he.branches.female.text, entry.content.texts.he.forms['*/f']);
  assert.deepEqual(he.branches.other, { waiting: ['dq-024'] });
  assert.deepEqual(he.branches.nosay, { waiting: ['dq-024'] });
  assert.equal(he.selection, undefined);
  const ru = scale('ru').units.find((u) => u.source.id === 'ss-appreciation-a4');
  assert.deepEqual(ru.selection.waiting, ['dq-024']);
  const en = scale('en').units.find((u) => u.source.id === 'ss-appreciation-a4');
  assert.equal(en.text, entry.content.texts.en.text);
});

test('bundle: every placed text is the catalog entry\'s text; nothing is invented', () => {
  for (const lang of ['he', 'ru']) {
    for (const u of [...scale(lang).units, ...questions(lang)]) {
      const e = catalog.get(u.entry.id, u.entry.version);
      if (u.text) assert.equal(u.text, e.content.texts[lang].forms['*/*'], u.source.id);
      if (u.branches) for (const [a, k] of [['male', '*/m'], ['female', '*/f']]) assert.equal(u.branches[a].text, e.content.texts[lang].forms[k], u.source.id);
      if (!u.text && !u.branches) assert.ok(u.waiting.length > 0, `${u.source.id}: no text and no queue entry`);
    }
  }
});

test('bundle: units whose translation waits on people are waiting with their entries; the bundle is not fieldable', () => {
  const form = catalog.get(spec.content.forms[0].entry.id, spec.content.forms[0].entry.version);
  const reviewed = form.content.items.filter((i) => i.source_status === 'reviewed').map((i) => i.source.id).sort();
  assert.ok(reviewed.length >= 1);
  for (const lang of ['he', 'ru']) {
    const waiting = scale(lang).units.filter((u) => u.waiting).map((u) => u.source.id).sort();
    assert.deepEqual(waiting, reviewed, lang);
  }
  for (const u of scale('en').units.filter((x) => reviewed.includes(x.source.id))) assert.ok(u.text && u.waiting_in_other_languages.length > 0);
  assert.equal(bundle.content.fieldable, false);
  for (const dq of ['dq-024', 'dq-039']) assert.ok(bundle.content.waiting_on.includes(dq), dq);
  assert.equal(bundle.status, 'draft');
  assert.equal(bundle.provisional, true);
  assert.match(rendered.he, /not for respondents/);
});

test('bundle: purposes that need interviewed, admitted or verified items are refused', () => {
  for (const purpose of ['pilot', 'client']) {
    assert.throws(() => assemble(withContent({ purpose }), catalog), (e) => e instanceof AssemblyRefused && e.problems.some((p) => /needs (in_pilot|verified)/.test(p)), purpose);
  }
  assert.throws(() => assemble(withContent({ forms: [{ ...spec.content.forms[0], entry: { id: spec.content.forms[0].entry.id, version: 99 } }] }), catalog), /not in the catalog/);
});

test('bundle: a published scale needs a covering licence and the owner\'s rights decision', () => {
  const card = (id) => ({ id: `cat-card-${id}`, version: 1 });
  assert.throws(() => assemble(withContent({ published_scales: [{ card: card('spos'), rights_decision: null }] }), catalog), /rights decision/);
  const restricted = fs.readdirSync(path.join(root, 'catalog/store/files')).filter((f) => f.startsWith('cat-card-'))
    .map((f) => JSON.parse(fs.readFileSync(path.join(root, 'catalog/store/files', f), 'utf8'))).find((c) => c.content.licence.commercial_use !== 'free');
  assert.ok(restricted, 'some card is not free for commercial use');
  assert.throws(() => assemble(withContent({ published_scales: [{ card: { id: restricted.id, version: restricted.version }, rights_decision: 'dl-999' }] }), catalog), /does not cover/);
});

test('bundle: a client block comes after the scales, marked unvalidated, and changes nothing in them', () => {
  const b = assemble(withContent({ client_block: { title: 'Client questions', questions: [{ id: 'c1', text_en: 'How long have you worked here?' }] } }), catalog).bundle;
  for (const lang of ['en', 'he', 'ru']) {
    const blocks = b.content.languages[lang].blocks;
    assert.equal(blocks.at(-1).kind, 'client');
    assert.match(blocks.at(-1).statement, /not reviewed, translated or validated/);
    assert.equal(JSON.stringify(scale(lang, b)), JSON.stringify(scale(lang)));
  }
  assert.ok(b.content.languages.he.blocks.at(-1).units[0].reason.includes('not translated'));
});

test('bundle: the completion estimate comes from the specification\'s per-unit times', () => {
  const e = bundle.content.estimate;
  const s = spec.content;
  assert.equal(e.minutes, Math.round(((e.items * s.seconds_per_item + e.questions * s.seconds_per_question) / 60) * 10) / 10);
  assert.equal(e.within_target, e.minutes <= s.target_minutes);
});
