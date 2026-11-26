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
 * Bundle properties (E4 QA, phase 5). Cases come from bundle-assembly
 * (Determinism, What a bundle may contain, Order, Client blocks, The bundle
 * specification), ADR-003 (Bundle), scale-catalog-keeping and the binding.
 * The assembler is called through `assemble(spec, catalog)`; the catalog is a
 * small in-memory object with `get(id, version)` built here, so every status
 * and routing case can be set up exactly. Two tests read the committed
 * catalog and bundle specification (read only). Temporary directories and a
 * fixed clock only; nothing is written to `catalog/`.
 *
 * A test marked `todo` shows a defect found by this suite.
 */

const schemas = loadSchemas();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-qa-bundle-'));
const ORDER = ['draft', 'reviewed', 'translated', 'interviewed', 'in_pilot', 'verified'];
const ALLOWED = { interview: 'translated', pilot: 'in_pilot', client: 'verified' };

// ---- fixtures: a catalog of synthetic entries ----

function itemEntry(id, { status = 'translated', open = ['dq-038'], kind = 'item', facet = 'f1', en = `English ${id}`, he = { '*/*': `he ${id}` }, ru = { '*/*': `ru ${id}` }, options, provisional = true, entryStatus = 'draft' } = {}) {
  const lang = (forms) => (forms ? { forms, decision: { id: `d-${id}`, version: 1 }, depends_on: [] } : { waiting: [`not translated: the unit is ${status}`] });
  return {
    id: `cat-${id}`,
    version: 1,
    schema: 'catalog-item@1',
    status: entryStatus,
    provisional,
    content: {
      kind,
      ...(facet ? { facet } : {}),
      source: { id, version: 2 },
      source_status: status,
      open_decisions: open,
      texts: { en: { text: en, options: options ?? {} }, he: lang(he), ru: lang(ru) },
    },
  };
}

function formEntry(id, members, { open = [] } = {}) {
  const a = (t) => [{ '*/*': `${t} 1` }, { '*/*': `${t} 2` }];
  return {
    id,
    version: 1,
    schema: 'catalog-form@1',
    status: 'draft',
    provisional: true,
    content: {
      construct: 'qa-construct',
      items: members.map((m) => ({ entry: { id: m.id, version: m.version }, source: m.content.source, facet: m.content.facet, source_status: m.content.source_status })),
      response_format: { type: 'frequency', anchors: { en: a('en anchor'), he: a('he anchor'), ru: a('ru anchor') }, not_needed: { en: { '*/*': 'en nn' }, he: { '*/*': 'he nn' }, ru: { '*/*': 'ru nn' } }, offered_on_facets: ['f1'], open_decisions: open },
    },
  };
}

function cardEntry(id, { commercial = 'free', permission = 'false', status = 'draft' } = {}) {
  return { id, version: 1, schema: 'catalog-card@1', status, provisional: true, content: { card: id, licence: { commercial_use: commercial, permission_required: permission, terms_url: 'x' } } };
}

const asCatalog = (entries) => {
  const m = new Map(entries.map((e) => [`${e.id}@${e.version}`, e]));
  const newest = (id) => [...m.values()].filter((e) => e.id === id).sort((a, b) => b.version - a.version)[0] ?? null;
  return { get: (id, version) => structuredClone(m.get(`${id}@${version}`) ?? null), latest: (id) => structuredClone(newest(id)) };
};
const ref = (e) => ({ id: e.id, version: e.version });

/** A ready fixture: n translated items, three questions (with the gender question) and an instruction. */
function fixture({ n = 6, itemStatus, open = ['dq-038'], purpose = 'interview', consentText = 'We ask for your consent.' } = {}) {
  const ok = ALLOWED[purpose]; // every unit has the status the purpose needs unless a test says otherwise
  const items = Array.from({ length: n }, (_, i) => itemEntry(`it-${i + 1}`, { status: itemStatus ?? ok, open, he: { '*/*': `he-${i + 1}` } }));
  const qScreen = itemEntry('q-screen', { kind: 'question', facet: null, status: ok, en: 'Do you have a supervisor?', options: { yes: 'Yes', no: 'No' } });
  const qGender = itemEntry('q-gender', { kind: 'question', facet: null, status: ok, en: 'What is your supervisor\'s gender?', options: { male: 'Male', female: 'Female', other: 'Another', nosay: 'No say' } });
  const qRole = itemEntry('q-role', { kind: 'question', facet: null, status: ok, en: 'Your role?' });
  const instruction = itemEntry('q-instr', { kind: 'question', facet: null, status: ok, en: 'Think about the last three months.' });
  const form = formEntry('cat-form-qa', items);
  const catalog = [...items, qScreen, qGender, qRole, instruction, form];
  const spec = {
    id: 'bundle-spec-qa',
    version: 1,
    schema: 'bundle-spec@1',
    produced_by: { role: 'implementer', skill: 'bundle-assembly@draft' },
    inputs: [ref(form), ref(qScreen), ref(qGender), ref(qRole), ref(instruction)],
    produced_at: '2026-11-26T17:00:00Z',
    status: 'ready',
    provisional: true,
    content: {
      purpose,
      languages: ['en', 'he', 'ru'],
      consent: { text: consentText, waiting: [] },
      questions: [qScreen, qGender, qRole].map((q) => ({ entry: ref(q) })),
      forms: [{ entry: ref(form), order: 'seeded', instruction: ref(instruction) }],
      modules: { supervisor_gender_question: { entry: ref(qGender), asked_in: ['he'], note: 'qa fixture' } },
      client_block: null,
      published_scales: [],
      seed: 'qa-seed',
      target_minutes: 10,
      seconds_per_item: 8,
      seconds_per_question: 10,
    },
  };
  return { spec, catalog: asCatalog(catalog), entries: catalog, items, form, qGender };
}

const withContent = (spec, change) => ({ ...spec, content: { ...spec.content, ...change } });
const scaleOf = (bundle, lang) => bundle.content.languages[lang].blocks.find((b) => b.kind === 'scale');
const unitIds = (block) => block.units.map((u) => u.source.id);
const refused = (spec, catalog) => { try { assemble(spec, catalog); return null; } catch (e) { assert.ok(e instanceof AssemblyRefused, `a refusal is an AssemblyRefused, got ${e}`); return e.problems; } };

// ===== Determinism =====

test('bundle D1: the same specification and catalog give byte-identical bundles and texts in every language, however often and whenever', async () => {
  const f = fixture();
  const first = assemble(f.spec, f.catalog);
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 4)); // a wall-clock value in the output would show here
    const again = assemble(structuredClone(f.spec), f.catalog);
    assert.equal(JSON.stringify(again.bundle), JSON.stringify(first.bundle));
    for (const lang of f.spec.content.languages) assert.equal(again.rendered[lang], first.rendered[lang]);
  }
  assert.equal(first.bundle.produced_at, f.spec.produced_at, 'the bundle is stamped with the specification\'s time, not the clock');
});

test('bundle D2: the specification\'s key order does not change the output', () => {
  const f = fixture();
  const reorder = (o) => (Array.isArray(o) ? o.map(reorder) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, reorder(o[k])])) : o);
  const a = assemble(f.spec, f.catalog);
  const b = assemble(reorder(f.spec), f.catalog);
  assert.equal(JSON.stringify(b.bundle), JSON.stringify(a.bundle));
  assert.deepEqual(b.rendered, a.rendered);
});

test('bundle D3: the committed specification and catalog assemble to the committed rendered texts, byte for byte', () => {
  const spec = JSON.parse(fs.readFileSync(path.join(root, 'catalog/bundle-specs/bundle-spec-supervisor-support-interview-1.json'), 'utf8'));
  const catalog = createStore(path.join(root, 'catalog/store'));
  const { bundle, rendered } = assemble(spec, catalog);
  for (const lang of spec.content.languages) {
    assert.equal(rendered[lang], fs.readFileSync(path.join(root, 'catalog/bundles', `${bundle.id}@${bundle.version}`, `${lang}.md`), 'utf8'), lang);
  }
  assert.equal(JSON.stringify(bundle), JSON.stringify(JSON.parse(fs.readFileSync(path.join(root, 'catalog/store/files', `${bundle.id}@${bundle.version}.json`), 'utf8'))));
});

test('bundle D4: a different seed changes only the order of the seeded form\'s units, the same way in every language', () => {
  const f = fixture({ n: 9 });
  const base = assemble(f.spec, f.catalog).bundle;
  const orders = new Set([unitIds(scaleOf(base, 'en')).join()]);
  for (const seed of ['s1', 's2', 's3', 's4', 'another', '']) {
    const b = assemble(withContent(f.spec, { seed }), f.catalog).bundle;
    orders.add(unitIds(scaleOf(b, 'en')).join());
    // The same order in every language: items are parallel.
    assert.deepEqual(unitIds(scaleOf(b, 'he')), unitIds(scaleOf(b, 'en')));
    assert.deepEqual(unitIds(scaleOf(b, 'ru')), unitIds(scaleOf(b, 'en')));
    // Everything else is identical once the units are sorted.
    const sorted = (x) => {
      const c = structuredClone(x);
      for (const lang of Object.keys(c.content.languages)) for (const bl of c.content.languages[lang].blocks) if (bl.kind === 'scale') bl.units.sort((p, q) => p.source.id.localeCompare(q.source.id));
      return c;
    };
    assert.deepEqual(sorted(b), sorted(base));
    assert.deepEqual(unitIds(scaleOf(b, 'en')).sort(), unitIds(scaleOf(base, 'en')).sort(), 'a permutation, nothing added or lost');
    for (const lang of ['en', 'he', 'ru']) {
      assert.deepEqual(b.content.languages[lang].blocks.filter((x) => x.kind !== 'scale'), base.content.languages[lang].blocks.filter((x) => x.kind !== 'scale'), 'consent and questions do not move');
    }
    assert.equal(b.content.estimate.minutes, base.content.estimate.minutes);
    assert.equal(b.content.fieldable, base.content.fieldable);
  }
  assert.ok(orders.size >= 4, `seeds give different orders (${orders.size})`);
});

test('bundle D5: order "catalog" keeps the form\'s order whatever the seed', () => {
  const f = fixture({ n: 7 });
  const spec = withContent(f.spec, { forms: [{ ...f.spec.content.forms[0], order: 'catalog' }] });
  for (const seed of ['a', 'b', 'c']) {
    const b = assemble(withContent(spec, { seed }), f.catalog).bundle;
    assert.deepEqual(unitIds(scaleOf(b, 'en')), f.items.map((i) => i.content.source.id));
  }
});

test('bundle D6: the committed catalog and specification - another seed reorders the scale and moves nothing else', () => {
  const spec = JSON.parse(fs.readFileSync(path.join(root, 'catalog/bundle-specs/bundle-spec-supervisor-support-interview-1.json'), 'utf8'));
  const catalog = createStore(path.join(root, 'catalog/store'));
  const a = assemble(spec, catalog).bundle;
  const b = assemble(withContent(spec, { seed: 'qa-other-seed' }), catalog).bundle;
  assert.deepEqual(unitIds(scaleOf(b, 'he')).sort(), unitIds(scaleOf(a, 'he')).sort());
  assert.notDeepEqual(unitIds(scaleOf(b, 'he')), unitIds(scaleOf(a, 'he')));
  for (const lang of spec.content.languages) assert.deepEqual(b.content.languages[lang].blocks.filter((x) => x.kind !== 'scale'), a.content.languages[lang].blocks.filter((x) => x.kind !== 'scale'));
  assert.deepEqual(b.content.waiting_on, a.content.waiting_on);
});

test('bundle D7: the bundle and the specification of a fixture validate against bundle@1 and bundle-spec@1; inputs are sorted and complete', () => {
  const f = fixture();
  const { bundle } = assemble(f.spec, f.catalog);
  assert.deepEqual(validateFile(f.spec, schemas), []);
  assert.deepEqual(validateFile(bundle, schemas), []);
  const keys = bundle.inputs.map((r) => `${r.id}@${r.version}`);
  assert.deepEqual(keys.slice(1), [...keys.slice(1)].sort(), 'catalog inputs are in a fixed order');
  assert.deepEqual(bundle.inputs[0], { id: f.spec.id, version: f.spec.version });
  for (const e of f.entries) assert.ok(keys.includes(`${e.id}@${e.version}`), `${e.id} is an input`);
  assert.equal(bundle.status, 'draft');
  assert.equal(bundle.provisional, true);
});

// ===== Purpose and status =====

/** What the skill and ADR say for a unit of status `s` in a bundle of `purpose`. */
function expected(purpose, s, pending) {
  const need = ORDER.indexOf(ALLOWED[purpose]);
  const at = ORDER.indexOf(s);
  if (at >= need) return 'ok';
  if (at === need - 1 && pending) return 'waiting';
  return 'refused';
}

test('bundle S1: for every purpose and every item status, the unit is placed, placed waiting, or the bundle is refused, as the rules say', () => {
  for (const purpose of Object.keys(ALLOWED)) {
    for (const status of [...ORDER, 'rejected']) {
      for (const pending of [false, true]) {
        const open = pending ? ['dq-038', 'dq-031'] : ['dq-038'];
        const f = fixture({ purpose, n: 3 });
        // One item has the status under test; the others are verified, so they never interfere.
        const odd = itemEntry('odd', { status, open, he: status === 'rejected' ? null : { '*/*': 'he odd' } });
        const entries = [...f.entries.filter((e) => e.schema !== 'catalog-form@1').map((e) => (e.id.startsWith('cat-it-') ? itemEntry(e.id.slice(4), { status: 'verified' }) : e)), odd];
        const form = formEntry('cat-form-qa', entries.filter((e) => e.content.facet === 'f1'));
        const catalog = asCatalog([...entries, form]);
        const want = status === 'rejected' ? 'refused' : expected(purpose, status, pending);
        const label = `${purpose} bundle, item ${status}, pending decision ${pending}`;
        if (want === 'refused') {
          const problems = refused(f.spec, catalog);
          assert.ok(problems?.some((x) => x.includes('odd')), `${label}: refused and names the unit (${problems})`);
        } else {
          const { bundle } = assemble(f.spec, catalog);
          const odds = ['en', 'he', 'ru'].map((l) => scaleOf(bundle, l).units.find((u) => u.source.id === 'odd'));
          if (want === 'ok') {
            assert.ok(odds.every((u) => !u.waiting || /* a unit of an allowed status never waits as a whole */ u.text === undefined), label);
            assert.equal(odds.filter((u) => u.waiting).length, 0, label);
          } else {
            assert.ok(odds.every((u) => u.waiting.includes('dq-031')), `${label}: waits with its queue entry in every language`);
            // Changed after E3 (blocking 1): a waiting unit shows no text in English either.
            assert.ok(odds.every((u) => u.text === undefined), `${label}: no text while it waits`);
            assert.equal(bundle.content.fieldable, false, label);
            assert.ok(bundle.content.waiting_on.includes('dq-031'), label);
          }
        }
      }
    }
  }
});

test('bundle S2: "one status below" waits only on a person\'s pending decision - dq-038 alone (the licence) is not one', () => {
  for (const purpose of Object.keys(ALLOWED)) {
    const below = ORDER[ORDER.indexOf(ALLOWED[purpose]) - 1];
    const f = fixture({ purpose, itemStatus: below, open: ['dq-038'] });
    const problems = refused(f.spec, f.catalog);
    assert.ok(problems && problems.length >= 1, `${purpose}: ${below} items with only dq-038 pending are refused`);
    assert.ok(problems.every((x) => /needs/.test(x) || /is /.test(x)));
  }
});

test('bundle S3: an unknown purpose, or one in another spelling, is refused', () => {
  const f = fixture();
  for (const purpose of ['survey', 'Pilot', 'INTERVIEW', '', undefined, null, 'validation']) {
    assert.throws(() => assemble(withContent(f.spec, { purpose }), f.catalog), AssemblyRefused, String(purpose));
  }
});

test('bundle S4: questions and the instruction obey the same status rule as items', () => {
  for (const [which, build] of [['question', (f) => f.entries.find((e) => e.id === 'cat-q-role')], ['instruction', (f) => f.entries.find((e) => e.id === 'cat-q-instr')]]) {
    const f = fixture({ purpose: 'interview' });
    const entries = f.entries.map((e) => (e === build(f) ? itemEntry(e.id.slice(4), { kind: 'question', facet: null, status: 'draft', open: ['dq-038'] }) : e));
    const problems = refused(f.spec, asCatalog(entries));
    assert.ok(problems?.some((x) => x.includes(which === 'question' ? 'q-role' : 'q-instr')), `${which}: ${problems}`);
  }
});

test('bundle S5: a version that is not in the catalog, or a deprecated one, is refused for items, forms, questions, the instruction and cards; every problem is listed', () => {
  const f = fixture();
  const missing = withContent(f.spec, { forms: [{ ...f.spec.content.forms[0], entry: { id: 'cat-form-qa', version: 9 } }] });
  assert.match(refused(missing, f.catalog).join(), /not in the catalog/);
  const q = withContent(f.spec, { questions: [...f.spec.content.questions, { entry: { id: 'cat-q-nope', version: 1 } }] });
  assert.match(refused(q, f.catalog).join(), /cat-q-nope@1 is not in the catalog/);
  for (const id of ['cat-it-2', 'cat-form-qa', 'cat-q-screen', 'cat-q-instr']) {
    const entries = f.entries.map((e) => (e.id === id ? { ...e, status: 'deprecated' } : e));
    assert.match(refused(f.spec, asCatalog(entries)).join(), new RegExp(`${id}@1 is deprecated`), id);
  }
  const several = f.entries.map((e) => (['cat-it-1', 'cat-it-3', 'cat-q-role'].includes(e.id) ? { ...e, status: 'deprecated' } : e));
  assert.equal(refused(f.spec, asCatalog(several)).length, 3, 'all problems at once, not the first only');
});

test('bundle S6: published scales need a free, no-permission card, a decision, and a card that is not deprecated', () => {
  const f = fixture();
  const card = cardEntry('cat-card-free');
  const catalog = (extra) => asCatalog([...f.entries, ...extra]);
  const spec = (ps) => withContent(f.spec, { published_scales: ps });
  assert.ok(assemble(spec([{ card: ref(card), rights_decision: 'dl-1' }]), catalog([card]), { decisions: new Map([['dl-1', { decided_by: 'owner', text: 'rights to use cat-card-free' }]]) }).bundle, 'control: a free card with the owner\'s logged decision is accepted');
  for (const rights_decision of [null, undefined, '', 0]) assert.match(refused(spec([{ card: ref(card), rights_decision }]), catalog([card])).join(), /rights decision/, String(rights_decision));
  for (const [commercial, permission] of [['no', 'false'], ['free', 'true'], ['not stated on the card', 'not stated on the card'], ['unknown', 'unknown'], ['free', 'not stated on the card'], ['restricted', 'true']]) {
    assert.match(refused(spec([{ card: ref(cardEntry('cat-card-r', { commercial, permission })), rights_decision: 'dl-1' }]), catalog([cardEntry('cat-card-r', { commercial, permission })])).join(), /does not cover/, `${commercial}/${permission}`);
  }
  assert.match(refused(spec([{ card: ref(card), rights_decision: 'dl-1' }]), catalog([{ ...card, status: 'deprecated' }])).join(), /deprecated/);
  assert.match(refused(spec([{ card: { id: 'cat-card-none', version: 1 }, rights_decision: 'dl-1' }]), catalog([])).join(), /not in the catalog/);
});

test('bundle S7 (D10, fixed): a rights decision that is not in the owner\'s log does not open a published scale', () => {
  const f = fixture();
  const card = cardEntry('cat-card-free');
  const spec = withContent(f.spec, { published_scales: [{ card: ref(card), rights_decision: 'dl-does-not-exist' }] });
  assert.ok(refused(spec, asCatalog([...f.entries, card])), 'refused without a log');
  const problems = (() => { try { assemble(spec, asCatalog([...f.entries, card]), { decisions: new Map([['dl-1', { decided_by: 'owner', text: 'rights to use cat-card-free' }]]) }); return null; } catch (e) { return e.problems; } })();
  assert.ok(problems?.some((p) => /not the owner's decision/.test(p)), 'refused with a log that lacks it');
});

// ===== Waiting and fieldable =====

const walkWaiting = (node, acc = []) => {
  if (Array.isArray(node)) node.forEach((n) => walkWaiting(n, acc));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'waiting' && Array.isArray(v)) acc.push(...v);
      else if (k !== 'open_decisions') walkWaiting(v, acc);
    }
  }
  return acc;
};

test('bundle W1: a fully ready bundle (consent text, translated items, no open routing) is fieldable and waits on nothing', () => {
  const f = fixture();
  const spec = withContent(f.spec, { modules: { supervisor_gender_question: { entry: ref(f.qGender), asked_in: ['he'], note: 'qa fixture' } } });
  const { bundle, rendered } = assemble(spec, f.catalog);
  assert.deepEqual(walkWaiting(bundle.content.languages), []);
  assert.equal(bundle.content.fieldable, true);
  assert.deepEqual(bundle.content.waiting_on, []);
  for (const t of Object.values(rendered)) assert.doesNotMatch(t, /WAITING/);
});

test('bundle W2: fieldable is false exactly when something waits, and waiting_on lists every queue entry any unit, branch, selection or the consent waits on', () => {
  const variants = {
    'consent waits': (f) => ({ spec: withContent(f.spec, { consent: { text: null, waiting: ['dq-039'] } }), catalog: f.catalog, dq: ['dq-039'] }),
    'a unit below the allowed status': (f) => {
      const odd = itemEntry('odd', { status: 'reviewed', open: ['dq-038', 'dq-031'], he: null, ru: null });
      const entries = [...f.entries.filter((e) => e.schema !== 'catalog-form@1'), odd];
      return { spec: f.spec, catalog: asCatalog([...entries, formEntry('cat-form-qa', [...f.items, odd])]), dq: ['dq-031'] };
    },
    'forms by supervisor gender': (f) => {
      const entries = f.entries.map((e) => (e.id === 'cat-it-1' ? itemEntry('it-1', { he: { '*/m': 'm', '*/f': 'f' }, ru: { '*/*': 'ru' } }) : e));
      return { spec: f.spec, catalog: asCatalog(entries), dq: ['dq-024'] };
    },
    'forms by respondent gender': (f) => {
      const entries = f.entries.map((e) => (e.id === 'cat-it-1' ? itemEntry('it-1', { he: { 'f/*': 'f', 'm/*': 'm' } }) : e));
      return { spec: f.spec, catalog: asCatalog(entries), dq: ['dq-007'] };
    },
  };
  for (const [name, make] of Object.entries(variants)) {
    const f = fixture();
    const v = make(f);
    const { bundle } = assemble(v.spec, v.catalog);
    const waits = walkWaiting(bundle.content.languages);
    assert.ok(waits.length > 0, name);
    assert.equal(bundle.content.fieldable, false, name);
    assert.deepEqual(bundle.content.waiting_on, [...new Set(waits)].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3))), name);
    for (const dq of v.dq) assert.ok(bundle.content.waiting_on.includes(dq), `${name}: ${dq}`);
    assert.equal(bundle.content.fieldable, bundle.content.waiting_on.length === 0);
  }
});

test('bundle W3: a waiting unit shows no text in the language it waits in - nothing is invented, and the rendering says WAITING', () => {
  const f = fixture();
  const odd = itemEntry('odd', { status: 'reviewed', open: ['dq-038', 'dq-031'], he: null, ru: null, en: 'The English text.' });
  const form = formEntry('cat-form-qa', [...f.items, odd]);
  const { bundle, rendered } = assemble(f.spec, asCatalog([...f.entries.filter((e) => e.schema !== 'catalog-form@1'), odd, form]));
  for (const lang of ['en', 'he', 'ru']) {
    const u = scaleOf(bundle, lang).units.find((x) => x.source.id === 'odd');
    assert.equal(u.text, undefined);
    assert.equal(u.branches, undefined);
    assert.deepEqual(u.waiting, ['dq-031']);
    assert.match(rendered[lang], /WAITING \(dq-031\)/);
    assert.ok(!rendered[lang].includes('The English text.'), 'no text while the unit waits (changed after E3 blocking 1: English included)');
  }
});

test('bundle W4: the consent block carries the given text, or what it waits on - never a text written by the assembler', () => {
  const f = fixture();
  const text = 'Participation is voluntary. (given by a person)';
  const withText = assemble(withContent(f.spec, { consent: { text, waiting: [] } }), f.catalog).bundle;
  const waiting = assemble(withContent(f.spec, { consent: { text: null, waiting: ['dq-039'] } }), f.catalog).bundle;
  for (const lang of ['en', 'he', 'ru']) {
    assert.equal(withText.content.languages[lang].blocks[0].text, text);
    assert.equal(waiting.content.languages[lang].blocks[0].text, undefined);
    assert.deepEqual(waiting.content.languages[lang].blocks[0].waiting, ['dq-039']);
  }
});

test('bundle W5 (D9a, fixed): consent with neither a text nor a waiting decision cannot make a fieldable bundle', () => {
  const f = fixture();
  const spec = withContent(f.spec, { consent: { text: null, waiting: [] } });
  const problems = refused(spec, f.catalog);
  if (problems) return;
  assert.equal(assemble(spec, f.catalog).bundle.content.fieldable, false);
});

test('bundle W6 (D9b, fixed): a client block, whose questions are untranslated in Hebrew and Russian, makes the bundle not fieldable', () => {
  const f = fixture();
  const spec = withContent(f.spec, { client_block: { title: 'Client', questions: [{ id: 'c1', text_en: 'Client question one?' }] } });
  const { bundle } = assemble(spec, f.catalog);
  assert.equal(bundle.content.fieldable, false);
});

// ===== The supervisor-gender versions (dq-007, dq-024) =====

test('bundle G1: supervisor-gender forms become branches male/female with the entry\'s exact texts; the other answers wait on dq-024; English and plain forms are plain text', () => {
  const f = fixture();
  const gendered = itemEntry('it-1', { he: { '*/m': 'HE MALE form', '*/f': 'HE FEMALE form' }, ru: { '*/m': 'RU male', '*/f': 'RU female' } });
  const catalog = asCatalog(f.entries.map((e) => (e.id === 'cat-it-1' ? gendered : e)));
  const { bundle } = assemble(f.spec, catalog);
  const he = scaleOf(bundle, 'he').units.find((u) => u.source.id === 'it-1');
  assert.equal(he.branches.male.text, 'HE MALE form');
  assert.equal(he.branches.female.text, 'HE FEMALE form');
  assert.deepEqual(he.branches.other, { waiting: ['dq-024'] });
  assert.deepEqual(he.branches.nosay, { waiting: ['dq-024'] });
  assert.equal(he.text, undefined);
  assert.equal(he.selection, undefined, 'Hebrew asks the gender question, so selection is not waiting');
  const ru = scaleOf(bundle, 'ru').units.find((u) => u.source.id === 'it-1');
  assert.deepEqual(ru.selection.waiting, ['dq-024'], 'Russian does not ask: choosing the form waits');
  assert.equal(ru.branches.male.text, 'RU male');
  assert.equal(scaleOf(bundle, 'en').units.find((u) => u.source.id === 'it-1').text, 'English it-1');
  assert.equal(scaleOf(bundle, 'he').units.find((u) => u.source.id === 'it-2').text, 'he-2');
  assert.equal(bundle.content.fieldable, false);
  assert.ok(bundle.content.waiting_on.includes('dq-024'));
  // If Russian asks the question too, its selection is no longer waiting.
  const both = assemble(withContent(f.spec, { modules: { supervisor_gender_question: { entry: ref(f.qGender), asked_in: ['he', 'ru'], note: 'qa fixture' } } }), catalog).bundle;
  assert.equal(scaleOf(both, 'ru').units.find((u) => u.source.id === 'it-1').selection, undefined);
});

test('bundle G2: only languages that ask the gender question carry it; the question must be among the bundle\'s questions', () => {
  const f = fixture();
  const { bundle } = assemble(f.spec, f.catalog);
  const ids = (lang) => bundle.content.languages[lang].blocks.find((b) => b.kind === 'questions').units.map((u) => u.source.id);
  assert.deepEqual(ids('he'), ['q-screen', 'q-gender', 'q-role']);
  assert.deepEqual(ids('en'), ['q-screen', 'q-role']);
  assert.deepEqual(ids('ru'), ['q-screen', 'q-role']);
  const without = withContent(f.spec, { questions: f.spec.content.questions.filter((q) => q.entry.id !== 'cat-q-gender') });
  assert.match(refused(without, f.catalog).join(), /does not ask/);
});

test('bundle G3: per-question language lists are honoured and questions keep the specification\'s order', () => {
  const f = fixture();
  const spec = withContent(f.spec, { questions: [{ entry: ref(f.entries.find((e) => e.id === 'cat-q-role')), languages: ['en'] }, ...f.spec.content.questions.filter((q) => q.entry.id !== 'cat-q-role')] });
  const { bundle } = assemble(spec, f.catalog);
  const q = (lang) => bundle.content.languages[lang].blocks.find((b) => b.kind === 'questions').units.map((u) => u.source.id);
  assert.deepEqual(q('en'), ['q-role', 'q-screen']);
  assert.deepEqual(q('he'), ['q-screen', 'q-gender']);
});

// ===== Order: consent first =====

test('bundle O1: consent is the first block in every language, however the bundle is configured; questions precede the scale; the instruction precedes the items', () => {
  const f = fixture();
  const configs = [
    f.spec,
    withContent(f.spec, { client_block: { title: 'C', questions: [{ id: 'c1', text_en: 'One?' }] } }),
    withContent(f.spec, { consent: { text: null, waiting: ['dq-039'] }, seed: 'z' }),
    withContent(f.spec, { languages: ['ru', 'he'] }),
    withContent(f.spec, { forms: [{ ...f.spec.content.forms[0], order: 'catalog' }] }),
  ];
  for (const spec of configs) {
    const { bundle, rendered } = assemble(spec, f.catalog);
    assert.deepEqual(Object.keys(bundle.content.languages), spec.content.languages, 'exactly the requested languages, in order');
    for (const lang of spec.content.languages) {
      const kinds = bundle.content.languages[lang].blocks.map((b) => b.kind);
      assert.equal(kinds[0], 'consent', lang);
      assert.ok(kinds.indexOf('questions') < kinds.indexOf('scale'));
      const text = rendered[lang];
      assert.ok(text.indexOf('## consent') < text.indexOf('## questions') && text.indexOf('## questions') < text.indexOf('## scale'), 'rendered order');
      assert.ok(text.indexOf('Instruction:') < text.indexOf('\n1. ', text.indexOf('## scale')), 'the instruction is before the first scale item');
      const scale = bundle.content.languages[lang].blocks.find((b) => b.kind === 'scale');
      assert.ok(scale.instruction, 'one instruction for the scale');
    }
  }
});

test('bundle O2: items of one scale stay together in one block, under one response format, in every language', () => {
  const f = fixture({ n: 8 });
  const { bundle } = assemble(f.spec, f.catalog);
  for (const lang of ['en', 'he', 'ru']) {
    const scales = bundle.content.languages[lang].blocks.filter((b) => b.kind === 'scale');
    assert.equal(scales.length, 1);
    assert.equal(scales[0].units.length, 8);
    assert.equal(scales[0].response.anchors.length, 2);
    assert.deepEqual(scales[0].form, { id: 'cat-form-qa', version: 1 });
  }
});

// ===== Client block =====

const clientBlock = { title: 'Client questions', questions: [{ id: 'c1', text_en: 'How long have you worked here?' }, { id: 'c2', text_en: 'Is parking easy?' }, { id: 'c3', text_en: 'Anything else?' }] };

test('bundle B1: a client block is last, labelled, marked unvalidated, keeps its order and wording, and invents no translation', () => {
  const f = fixture();
  const { bundle, rendered } = assemble(withContent(f.spec, { client_block: clientBlock }), f.catalog);
  for (const lang of ['en', 'he', 'ru']) {
    const blocks = bundle.content.languages[lang].blocks;
    const client = blocks.at(-1);
    assert.equal(client.kind, 'client');
    assert.equal(client.title, 'Client questions');
    assert.match(client.statement, /not reviewed, translated or validated/);
    assert.deepEqual(client.units.map((u) => u.id), ['c1', 'c2', 'c3']);
    assert.equal(blocks.filter((b) => b.kind === 'client').length, 1);
    if (lang === 'en') assert.deepEqual(client.units.map((u) => u.text), clientBlock.questions.map((q) => q.text_en));
    else for (const u of client.units) assert.equal(u.text, undefined, `${lang}: no invented translation`);
    assert.ok(rendered[lang].lastIndexOf('## client') > rendered[lang].lastIndexOf('## scale'));
    assert.match(rendered[lang], /not reviewed, translated or validated/);
  }
});

test('bundle B2: adding a client block changes nothing in the project\'s blocks - same wording, same order, in every language, for several seeds', () => {
  const f = fixture({ n: 8 });
  for (const seed of ['qa-seed', 'x', 'y']) {
    const plain = assemble(withContent(f.spec, { seed }), f.catalog);
    const withClient = assemble(withContent(f.spec, { seed, client_block: clientBlock }), f.catalog);
    for (const lang of ['en', 'he', 'ru']) {
      assert.equal(JSON.stringify(withClient.bundle.content.languages[lang].blocks.slice(0, -1)), JSON.stringify(plain.bundle.content.languages[lang].blocks), `${lang} ${seed}`);
      const head = plain.rendered[lang].trimEnd();
      assert.ok(withClient.rendered[lang].startsWith(head.split('\n').slice(1).join('\n') ? head.split('\n')[0] : head), 'same title');
      // The project's part of the rendering is the same text, line for line, up to the client heading.
      const upTo = withClient.rendered[lang].split('## client')[0].trimEnd();
      assert.equal(upTo, head, `${lang}: rendering before the client block`);
    }
  }
});

test('bundle B3: the client questions count in the time estimate and are not in the project\'s item count', () => {
  const f = fixture();
  const a = assemble(f.spec, f.catalog).bundle.content.estimate;
  const b = assemble(withContent(f.spec, { client_block: clientBlock }), f.catalog).bundle.content.estimate;
  assert.equal(b.items, a.items);
  assert.equal(b.questions, a.questions + 3);
});

test('bundle B4: the client block does not make a unit of the project appear or disappear, nor change fieldable for the project\'s own reasons', () => {
  const f = fixture();
  const spec = withContent(f.spec, { consent: { text: null, waiting: ['dq-039'] } });
  const a = assemble(spec, f.catalog).bundle;
  const b = assemble(withContent(spec, { client_block: clientBlock }), f.catalog).bundle;
  assert.deepEqual(b.content.waiting_on.filter((x) => a.content.waiting_on.includes(x)), a.content.waiting_on);
  assert.equal(b.content.fieldable, false);
});

// ===== Estimate =====

test('bundle E1: the estimate is computed from the specification\'s per-unit times, and within_target is minutes <= target (the boundary is within)', () => {
  let s = 99;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
  for (let i = 0; i < 60; i++) {
    const n = 1 + Math.floor(rnd() * 12);
    const f = fixture({ n });
    const spi = 1 + Math.floor(rnd() * 20);
    const spq = 1 + Math.floor(rnd() * 30);
    const client = rnd() < 0.5 ? { title: 'C', questions: Array.from({ length: 1 + Math.floor(rnd() * 3) }, (_, j) => ({ id: `c${j}`, text_en: `Q${j}?` })) } : null;
    const base = withContent(f.spec, { seconds_per_item: spi, seconds_per_question: spq, client_block: client, target_minutes: 100 });
    const e = assemble(base, f.catalog).bundle.content.estimate;
    const qs = 3 + 1 + (client?.questions.length ?? 0); // three questions, the instruction, the client's
    assert.equal(e.items, n);
    assert.equal(e.questions, qs);
    assert.equal(e.minutes, Math.round(((n * spi + qs * spq) / 60) * 10) / 10);
    for (const target of [e.minutes - 0.1, e.minutes, e.minutes + 0.1]) {
      assert.equal(assemble(withContent(base, { target_minutes: target }), f.catalog).bundle.content.estimate.within_target, e.minutes <= target, `minutes ${e.minutes} target ${target}`);
    }
  }
});

// ===== Writing a bundle =====

test('bundle F1: building twice into one catalog never overwrites the stored bundle or the rendered files', () => {
  const dir = tmp();
  fs.cpSync(path.join(root, 'catalog/store'), path.join(dir, 'store'), { recursive: true });
  const specFile = path.join(root, 'catalog/bundle-specs/bundle-spec-supervisor-support-interview-1.json');
  const hash = (d) => Object.fromEntries(fs.readdirSync(d).sort().map((f) => [f, fs.readFileSync(path.join(d, f), 'utf8')]));
  let first;
  try { first = buildBundle(specFile, { catalogDir: dir }); } catch (e) { /* the committed bundle is already in the copy: refusing to overwrite is the right outcome */ first = null; }
  const files = hash(path.join(dir, 'store/files'));
  const rendered = fs.existsSync(path.join(dir, 'bundles')) ? fs.readdirSync(path.join(dir, 'bundles')).map((d) => hash(path.join(dir, 'bundles', d))) : [];
  try { buildBundle(specFile, { catalogDir: dir }); } catch (e) { assert.match(String(e.message), /already exists|refus|exists/i); }
  assert.deepEqual(hash(path.join(dir, 'store/files')), files);
  assert.deepEqual(fs.existsSync(path.join(dir, 'bundles')) ? fs.readdirSync(path.join(dir, 'bundles')).map((d) => hash(path.join(dir, 'bundles', d))) : [], rendered);
  void first;
});

test('bundle F2 (D11, fixed): a new version of a specification can be built into a bundle next to the first one', () => {
  const dir = tmp();
  fs.cpSync(path.join(root, 'catalog/store'), path.join(dir, 'store'), { recursive: true });
  const spec = JSON.parse(fs.readFileSync(path.join(root, 'catalog/bundle-specs/bundle-spec-supervisor-support-interview-1.json'), 'utf8'));
  const v2 = { ...spec, id: 'bundle-spec-qa-two', version: 1, content: { ...spec.content, seed: 'one' } };
  const v2b = { ...v2, version: 2, content: { ...v2.content, seed: 'two' } };
  const f1 = path.join(tmp(), 'spec1.json');
  const f2 = path.join(tmp(), 'spec2.json');
  fs.writeFileSync(f1, JSON.stringify(v2));
  fs.writeFileSync(f2, JSON.stringify(v2b));
  buildBundle(f1, { catalogDir: dir });
  const second = buildBundle(f2, { catalogDir: dir });
  assert.ok(second.bundle.version === 2 || second.bundle.id !== 'bundle-bundle-spec-qa-two');
});

test('bundle S7b (re-review, fixed): an owner decision that does not name the card\'s scale is not a rights decision about it', () => {
  const f = fixture();
  const card = cardEntry('cat-card-free');
  const spec = withContent(f.spec, { published_scales: [{ card: ref(card), rights_decision: 'dl-1' }] });
  for (const text of ['- id: dl-1\n  option: approve the budget', 'rights to use cat-card-free-two', undefined]) {
    const problems = (() => { try { assemble(spec, asCatalog([...f.entries, card]), { decisions: new Map([['dl-1', { decided_by: 'owner', text }]]) }); return null; } catch (e) { return e.problems; } })();
    assert.ok(problems?.some((p) => /does not name the scale/.test(p)), String(text));
  }
});
