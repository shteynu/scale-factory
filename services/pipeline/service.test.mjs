import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCoordinator } from './coordinator.mjs';
import { fixedClock, runDryRun } from './dry-run.mjs';
import { blindId, itemPipeline, probeCheck, reworkCoverage } from './item-pipeline.mjs';
import { combineTranslationRatings } from './panel-translation.mjs';
import { advanceQuestionsReviewed, applyQuestionTranslations, createQuestions, optionKey, questionPipeline, setProblems } from './questions.mjs';
import { applyRework, buildReworkPackets, buildRoundReviewPacket, itemsNeedingReview, openRemarks } from './rework.mjs';
import { BLIND_SCHEMAS, blindView, checkModels, checkOrder, drive, effortOf, fillEnvelope, orderBinding, personaForm, personaView, render } from './run.mjs';
import { loadSchemas, validateFile } from './schemas.mjs';
import { buildRoundTranslationPacket, translationChecks } from './translation.mjs';
import { openRetrieval } from '../retrieval/interface.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const schemas = loadSchemas();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-service-'));
const CODE = { kind: 'code', name: 'coordinator' };
const env = (id, schema, status, inputs, content, extra = {}) => ({
  id, version: 1, schema, produced_by: { role: 'item-writing', skill: 'item-writing@draft' }, inputs, produced_at: '2026-11-26T12:00:00Z',
  status, provisional: true, content, ...extra,
});

async function dryStore() {
  const dir = tmp();
  const clock = fixedClock();
  await runDryRun({ dir, clock });
  return { dir, clock, c: createCoordinator({ dir, definition: itemPipeline, clock, contentChecks: translationChecks }) };
}

// Rework (item-writing, Rework; ADR-002)

test('a review return becomes a remark for its own writer; rejects and rights flags do not', async () => {
  const { c, clock } = await dryStore();
  assert.deepEqual(openRemarks(c.store, 'dry-run-f1-a2').map((r) => r.from), ['review']);
  assert.deepEqual(openRemarks(c.store, 'dry-run-f2-a3'), [], 'a rights flag is the owner\'s question');
  const [packet] = buildReworkPackets(c, { construct: 'dry-run', at: clock() });
  const file = c.file(packet);
  assert.deepEqual(validateFile(file, schemas), []);
  assert.equal(file.content.writer, 'writer-a');
  assert.deepEqual(file.content.items.map((i) => i.id), ['dry-run-f1-a2']);
  assert.deepEqual(buildReworkPackets(c, { construct: 'dry-run', at: clock() }), [], 'a carried remark is no longer open');
});

test('a return to draft is refused without the writer\'s rework of that version', async () => {
  const { c } = await dryStore();
  const r = c.transition('dry-run-f1-a2', 'draft', CODE, { content: c.unit('dry-run-f1-a2').content });
  assert.equal(r.refusal.reason, 'guard_failed');
  assert.match(r.refusal.detail, /rework/);
});

function answer(c, packetRef, items, writer = 'writer-a') {
  return c.intake(env(`${packetRef.id}-answer`, 'item-rework@1', 'done', [packetRef], { packet: packetRef, writer, items }));
}

test('revise makes a new draft version with the new text; it needs review again under a new blind id', async () => {
  const { c, clock } = await dryStore();
  const [packet] = buildReworkPackets(c, { construct: 'dry-run', at: clock() });
  const before = c.unit('dry-run-f1-a2');
  const rework = answer(c, packet, [{ id: 'dry-run-f1-a2', action: 'revise', text_en: 'A clearer placeholder item.', rationale: 'Clearer.', note: 'Removed the ambiguous marker.' }]);
  assert.deepEqual(applyRework(c, rework).returned, ['dry-run-f1-a2']);
  const after = c.unit('dry-run-f1-a2');
  assert.equal(after.version, before.version + 1);
  assert.equal(after.status, 'draft');
  assert.equal(after.content.text_en, 'A clearer placeholder item.');
  assert.equal(after.content.rework_notes.at(-1).previous_text_en, before.content.text_en);
  assert.deepEqual(applyRework(c, rework).returned, [], 'applying twice changes nothing');
  assert.deepEqual(itemsNeedingReview(c.store, 'dry-run'), ['dry-run-f1-a2']);
  const round = buildRoundReviewPacket(c, ['dry-run-f1-a2'], { id: 'packet-dry-run-r2', at: clock() });
  assert.equal(c.file(round).content.items[0].id, blindId('packet-dry-run-r2', 'dry-run-f1-a2'));
  assert.deepEqual(itemsNeedingReview(c.store, 'dry-run'), []);
  assert.deepEqual(openRemarks(c.store, 'dry-run-f1-a2'), [], 'remarks were about the old text');
  // A return of the new text is a second round, numbered after the packet rounds (the answer file shares the prefix).
  const rating = { item: blindId('packet-dry-run-r2', 'dry-run-f1-a2'), relevance: 3, other_facet: null, neighbor_confusion: null, clarity: 'ambiguous', double_barreled: false, leading: false, other_rule: null, verdict: 'return', remark: 'Still unclear.' };
  c.intake({ ...env('review-dry-run-r2', 'review@1', 'done', [round], { packet: round, ratings: [rating], patterns: [] }), produced_by: { role: 'item-review', skill: 'item-review@draft' } });
  const [second] = buildReworkPackets(c, { construct: 'dry-run', at: clock() });
  assert.equal(packet.id.replace(/-r1$/, '-r2'), second.id);
});

test('keep on a draft item makes a new version with the same text; another writer\'s rework is refused', async () => {
  const { c, clock } = await dryStore();
  const [packet] = buildReworkPackets(c, { construct: 'dry-run', at: clock() });
  const text = c.unit('dry-run-f1-a2').content.text_en;
  const wrong = c.intake(env('wrong-writer', 'item-rework@1', 'done', [packet], { packet, writer: 'writer-b', items: [{ id: 'dry-run-f1-a2', action: 'keep', note: 'n' }] }));
  assert.equal(applyRework(c, wrong).refused.length, 1);
  const rework = answer(c, packet, [{ id: 'dry-run-f1-a2', action: 'keep', note: 'The marker is intended.' }]);
  assert.deepEqual(applyRework(c, rework).returned, ['dry-run-f1-a2']);
  assert.equal(c.unit('dry-run-f1-a2').content.text_en, text);
  assert.deepEqual(itemsNeedingReview(c.store, 'dry-run'), ['dry-run-f1-a2']);
});

test('a rework that arrives after its item moved on applies while the text is the one it answered, and is reported stale otherwise', async () => {
  const { c, clock } = await dryStore();
  const [packet] = buildReworkPackets(c, { construct: 'dry-run', at: clock() });
  const p = c.file(packet);
  const copy = (id) => c.intake({ ...p, id, inputs: p.inputs, content: p.content });
  const late = copy('rework-dry-run-writer-a-late');
  const stale = copy('rework-dry-run-writer-a-stale');
  // The item moves on (a keep makes a new draft version with the same text) before the late answer arrives.
  applyRework(c, answer(c, packet, [{ id: 'dry-run-f1-a2', action: 'keep', note: 'Kept.' }]));
  const moved = c.unit('dry-run-f1-a2');
  assert.ok(moved.version > p.content.items[0].version);
  const r = applyRework(c, answer(c, late, [{ id: 'dry-run-f1-a2', action: 'revise', text_en: 'A late but valid revision.', rationale: 'Clearer.', note: 'n' }]));
  assert.deepEqual(r.returned, ['dry-run-f1-a2']);
  assert.equal(c.unit('dry-run-f1-a2').content.text_en, 'A late but valid revision.');
  // Now the text differs from the one the packet listed: not applied, and said so.
  const s = applyRework(c, answer(c, stale, [{ id: 'dry-run-f1-a2', action: 'revise', text_en: 'Another revision.', rationale: 'r', note: 'n' }]));
  assert.deepEqual(s.returned, []);
  assert.match(s.stale[0].reason, /other English text/);
  assert.equal(c.unit('dry-run-f1-a2').content.text_en, 'A late but valid revision.');
});

test('the rework step contract: every packet item answered once, a revision with text and rationale, keep changes nothing', async () => {
  const { c, clock } = await dryStore();
  const [packet] = buildReworkPackets(c, { construct: 'dry-run', at: clock() });
  const p = c.file(packet);
  const out = (items) => ({ content: { packet, writer: 'writer-a', items } });
  assert.deepEqual(reworkCoverage(out([{ id: 'dry-run-f1-a2', action: 'keep', note: 'n' }]), [p]), []);
  assert.match(reworkCoverage(out([]), [p]).join(), /no answer for dry-run-f1-a2/);
  assert.match(reworkCoverage(out([{ id: 'dry-run-f1-a2', action: 'revise', note: 'n' }]), [p]).join(), /needs text_en and rationale/);
  assert.match(reworkCoverage(out([{ id: 'dry-run-f1-a2', action: 'keep', text_en: 'x', note: 'n' }]), [p]).join(), /keep changes nothing/);
});

test('keep on a translated item answers its remarks without a new version', async () => {
  const { c, clock } = await dryStore();
  const translated = c.store.ids().map((id) => c.store.latest(id)).find((u) => u.schema === 'item@1' && u.status === 'translated');
  // A persona flag on the translated item, as a probe would write it.
  const decision = c.store.ids().map((id) => c.store.latest(id)).find((f) => f.schema === 'translation-decision@1' && f.content.language === 'he');
  c.intake(env('persona-flag', 'persona-report@1', 'done', [{ id: decision.id, version: 1 }], {
    decision: { id: decision.id, version: 1 }, language: 'he', simulated: true, persona: { id: 'newcomer', description: 'd', forms_read: '*/m' },
    probes: [{ unit: blindId(decision.content.packet.id, translated.id), restatement: 'r', answer: 'a', unsure: '', time_frame: 't', severity: 'uncertain' }],
    flags: [{ unit: blindId(decision.content.packet.id, translated.id), return_to: 'writer', quote: 'q', reason: 'Does not apply to a newcomer.' }], escalations: [],
  }, { produced_by: { role: 'respondent-personas', skill: 'respondent-personas@draft' } }));
  assert.equal(openRemarks(c.store, translated.id)[0].from, 'persona');
  const packets = buildReworkPackets(c, { construct: 'dry-run', at: clock() });
  const packet = packets.find((p) => c.file(p).content.items.some((i) => i.id === translated.id));
  const rework = answer(c, packet, c.file(packet).content.items.map((i) => ({ id: i.id, action: 'keep', note: 'The remark is about a reader the item does not address.' })));
  const result = applyRework(c, rework);
  assert.ok(result.kept.includes(translated.id));
  assert.equal(c.unit(translated.id).version, translated.version);
  assert.deepEqual(openRemarks(c.store, translated.id), []);
});

// Questions besides the items

const QUESTIONS = [
  { id: 'dr-q-instruction', kind: 'instruction', text_en: 'Think about your supervisor.', options: [], rationale: 'r' },
  { id: 'dr-q-screening', kind: 'screening', text_en: 'Do you have a supervisor?', options: [{ id: 'yes', text_en: 'Yes' }, { id: 'no', text_en: 'No' }], routing: 'No skips the items.', rationale: 'r' },
  { id: 'dr-q-referent-role', kind: 'referent-role', text_en: 'What is their role?', options: [{ id: 'manager', text_en: 'Manager' }, { id: 'other', text_en: 'Other' }], rationale: 'r' },
  { id: 'dr-q-referent-gender', kind: 'referent-gender', text_en: 'Is your supervisor a man or a woman?', options: [{ id: 'man', text_en: 'A man' }, { id: 'woman', text_en: 'A woman' }, { id: 'na', text_en: 'Prefer not to say' }], routing: 'na shows the masculine form', rationale: 'r' },
  { id: 'dr-q-referent-tenure', kind: 'referent-tenure', text_en: 'How long have you worked with your supervisor?', options: [{ id: 'short', text_en: 'Less than four weeks' }, { id: 'long', text_en: 'Four weeks or more' }], routing: 'short is flagged.', rationale: 'r' },
];

test('a question set needs one question of each kind, options where the kind needs them', () => {
  const set = (questions) => ({ content: { questions } });
  assert.deepEqual(setProblems(set(QUESTIONS)), []);
  assert.match(setProblems(set(QUESTIONS.slice(1))).join(), /exactly one instruction/);
  assert.match(setProblems(set([{ ...QUESTIONS[0], options: [{ id: 'x', text_en: 'x' }] }, ...QUESTIONS.slice(1)])).join(), /instruction has no options/);
});

test('questions go draft -> reviewed on an accepting review, and -> translated only when the question and all its options are decided', async () => {
  const { dir, clock } = await dryStore();
  const q = createCoordinator({ dir, definition: questionPipeline, clock, contentChecks: translationChecks });
  const items = createCoordinator({ dir, definition: itemPipeline, clock, contentChecks: translationChecks });
  const specRef = { id: 'spec-dry-run', version: 1 };
  const setRef = q.intake(env('questions-dry-run', 'question-set@1', 'draft', [specRef], { construct_spec: specRef, writer: 'writer-q', questions: QUESTIONS }));
  assert.equal(createQuestions(q, setRef).length, 5);
  assert.equal(q.transition('dr-q-screening', 'reviewed', CODE).refusal.reason, 'guard_failed');
  const rating = (item, verdict) => ({ item, relevance: 4, other_facet: null, neighbor_confusion: null, clarity: 'clear', double_barreled: false, leading: false, other_rule: null, verdict, ...(verdict === 'return' ? { remark: 'fix' } : {}) });
  const review = q.intake({ ...env('review-questions-dry-run', 'review@1', 'done', [setRef], { packet: setRef, ratings: QUESTIONS.map((x) => rating(x.id, x.kind === 'referent-role' ? 'return' : 'accept')), patterns: [] }), produced_by: { role: 'item-review', skill: 'item-review@draft' } });
  const { moved, held } = advanceQuestionsReviewed(q, QUESTIONS.map((x) => x.id), review);
  assert.equal(moved.length, 4);
  assert.deepEqual(held.map((h) => h.id), ['dr-q-referent-role']);

  const tpacket = buildRoundTranslationPacket(items, { questionIds: moved, id: 'tpacket-dry-run-r2', at: clock() });
  const packet = items.file(tpacket);
  assert.deepEqual(validateFile(packet, schemas), []);
  const options = packet.content.units.filter((u) => u.kind === 'option');
  assert.equal(options.length, 7);
  assert.ok(options.every((o) => packet.content.units.some((u) => u.id === o.of)));

  // Decisions that hold every unit except one option of the gender question.
  const missing = blindId(tpacket.id, optionKey('dr-q-referent-gender', 'na'));
  const decision = (language) => items.intake({
    ...env(`dec-q-${language}`, 'translation-decision@2', 'done', [tpacket], {
      packet: tpacket, reconciliation: tpacket, language, ratings: [tpacket, tpacket, tpacket],
      units: packet.content.units.filter((u) => u.id !== missing).map((u) => ({ unit: u.id, choices: { psychometrician: 'a', 'subject-expert': 'a', 'cross-cultural': 'a' }, final: { '*/*': `${language} ${u.id}` }, reasons: { psychometrician: 'r', 'subject-expert': 'r', 'cross-cultural': 'r' }, depends_on: [] })),
      split: [{ unit: missing, choices: { psychometrician: 'a', 'subject-expert': 'b', 'cross-cultural': 'a' }, reasons: { psychometrician: 'r', 'subject-expert': 'r', 'cross-cultural': 'r' } }],
      open_for_expert: [], queue_entry: 'dq-999',
    }), produced_by: { role: 'coordinator', skill: 'orchestration@item-pipeline.1' },
  });
  const result = applyQuestionTranslations(q, moved, [decision('he'), decision('ru')]);
  assert.deepEqual(result.moved.sort(), ['dr-q-instruction', 'dr-q-referent-tenure', 'dr-q-screening']);
  assert.match(result.held[0].reason, /split on .*na; a person decides/);
  const screening = q.unit('dr-q-screening');
  assert.equal(screening.provisional, true);
  assert.equal(screening.content.translations.he.options.no['*/*'], `he ${blindId(tpacket.id, optionKey('dr-q-screening', 'no'))}`);
});

// The panel's translation choice (methodologist-panel, Combining)

function panelFixture() {
  const unitIds = ['u-1', 'u-2', 'u-3', 'u-4'];
  const packet = { id: 'tp', version: 1, content: { units: unitIds.map((id) => ({ id })) } };
  const tr = (letter) => ({ id: `t-${letter}`, version: 1, content: { units: unitIds.map((unit) => ({ unit, forms: { '*/*': `${letter}:${unit}` }, depends_on: [] })) } });
  const reconciliation = {
    id: 'rec', version: 1, content: {
      language: 'he', translations: { a: { id: 't-a', version: 1 }, b: { id: 't-b', version: 1 } },
      units: unitIds.map((unit) => ({ unit, proposed: { '*/*': `a:${unit}` }, depends_on: [], ...(unit === 'u-3' ? { alternative: { '*/*': `b:${unit}` } } : {}) })),
    },
  };
  const rating = (panelist, choices) => ({ id: `r-${panelist}`, version: 1, content: { panelist, language: 'he', reconciliation: { id: 'rec', version: 1 }, units: unitIds.map((unit, i) => ({ unit, choice: choices[i], reason: 'r' })), open_for_expert: [`${panelist} point`] } });
  return { packet, reconciliation, translations: { a: tr('a'), b: tr('b') }, rating };
}

test('three panelists agree on a unit when their choices give the same forms, whatever the labels', () => {
  const { packet, reconciliation, translations, rating } = panelFixture();
  const combined = combineTranslationRatings([
    rating('psychometrician', ['proposed', 'b', 'alternative', 'none']),
    rating('subject-expert', ['a', 'b', 'b', 'a']),
    rating('cross-cultural', ['proposed', 'a', 'alternative', 'a']),
  ], { reconciliation, translations, packet });
  assert.deepEqual(combined.units.map((u) => u.unit), ['u-1', 'u-3'], 'proposed = a on u-1; alternative = b on u-3');
  assert.deepEqual(combined.split.map((u) => u.unit), ['u-2', 'u-4'], 'a disagreement and a none are splits');
  assert.equal(combined.units[0].final['*/*'], 'a:u-1');
  assert.equal(combined.open_for_expert.length, 3);
});

test('a choice of an alternative the reconciliation does not hold is a split; a missing panelist is an error', () => {
  const { packet, reconciliation, translations, rating } = panelFixture();
  const all = (c) => [c, c, c, c];
  const combined = combineTranslationRatings([rating('psychometrician', all('alternative')), rating('subject-expert', all('alternative')), rating('cross-cultural', all('alternative'))], { reconciliation, translations, packet });
  assert.deepEqual(combined.units.map((u) => u.unit), ['u-3']);
  assert.throws(() => combineTranslationRatings([rating('psychometrician', all('a')), rating('subject-expert', all('a'))], { reconciliation, translations, packet }), /need one rating from each/);
});

// The driver (ADR-002, Driver)

test('a brief placeholder left unfilled is an error; two independent roles on one model are refused', () => {
  assert.equal(render('Hello {{NAME}}', { NAME: 'x' }), 'Hello x');
  assert.throws(() => render('Hello {{NAME}} {{OTHER}}', { NAME: 'x' }), /OTHER/);
  assert.match(checkModels({ roles: { 'writer-a': 'm1', reviewer: 'm1' }, distinct: [['writer-a', 'reviewer']] }).join(), /must run on different models/);
  assert.deepEqual(checkModels(JSON.parse(fs.readFileSync(path.join(root, 'runs/supervisor-support/models.json'), 'utf8'))), []);
});

test('effort: every role at a level the client offers, judging work not below the work it judges, inherited when unset', () => {
  const roles = { 'writer-a': 'm1', reviewer: 'm2' };
  const pair = [['reviewer', 'writer-a']];
  assert.deepEqual(checkModels({ roles, effort: { 'writer-a': 'high', reviewer: 'high' }, effort_not_below: pair }), []);
  assert.deepEqual(checkModels({ roles, effort: { 'writer-a': 'high', reviewer: 'xhigh' }, effort_not_below: pair }), [], 'higher is allowed');
  assert.match(checkModels({ roles, effort: { 'writer-a': 'high', reviewer: 'medium' }, effort_not_below: pair }).join(), /reviewer runs at medium, below writer-a at high/);
  assert.match(checkModels({ roles, effort: { 'writer-a': 'high' } }).join(), /reviewer has no effort/);
  assert.match(checkModels({ roles, effort: { 'writer-a': 'high', reviewer: 'hard' } }).join(), /reviewer has effort "hard", not one of low, medium, high, xhigh, max/);
  assert.match(checkModels({ roles, effort: { 'writer-a': 'high', reviewer: 'high', ghost: 'low' } }).join(), /effort names ghost, which has no model/);
  assert.match(checkModels({ roles, effort: { 'writer-a': 'high', reviewer: 'high' }, effort_not_below: [['reviewer', 'ghost']] }).join(), /effort_not_below names ghost/);
  assert.match(checkModels({ roles, effort_not_below: pair }).join(), /effort_not_below is set but effort is not/);
  assert.deepEqual(checkModels({ roles }), [], 'a file without effort stays valid');
  assert.deepEqual(checkModels({ roles, effort: null }), [], 'null effort is no effort, not a crash');
  assert.match(checkModels({ roles, effort: 'high' }).join(), /effort must be an object/);
  assert.match(checkModels({ roles, effort: { 'writer-a': 'high', reviewer: 'high' }, effort_not_below: [['reviewer', 'toString']] }).join(), /names toString, which has no effort/, 'inherited object keys are not roles');
  assert.match(checkModels({ roles, effort: { 'writer-a': 'high', reviewer: 'high' }, effort_not_below: ['reviewer'] }).join(), /pair "reviewer" is not \[role, role\]/);
  assert.equal(effortOf({ roles, effort: null }, 'reviewer'), 'inherited');
  assert.equal(effortOf({ roles, effort: {} }, 'toString'), 'inherited');
  assert.equal(effortOf({ roles }, 'reviewer'), 'inherited');
  assert.equal(effortOf({ roles, effort: { reviewer: 'high' } }, 'reviewer'), 'high');
});

test('a blind view of a packet keeps its ref and content and withholds its provenance', () => {
  const packet = env('packet-x-r2', 'review-packet@1', 'ready', [{ id: 'x-writer-a-item', version: 2 }], { construct_spec: { id: 's', version: 1 }, items: [] });
  const view = blindView(packet);
  assert.deepEqual([view.id, view.version, view.schema, view.content], [packet.id, packet.version, packet.schema, packet.content]);
  assert.equal(view.inputs, undefined);
  assert.equal(view.produced_by, undefined);
  assert.ok(!JSON.stringify(view).includes('writer-a'));
});

test('a persona view holds the chosen text in the persona\'s form, the reader\'s needs and the instruction as context, nothing else', () => {
  const packet = { id: 'tp', content: { units: [
    { id: 'u1', kind: 'item', facet: 'f', text_en: 'SOURCE ONE', offers_not_needed: true },
    { id: 'u2', kind: 'question', question_kind: 'referent-gender', text_en: 'SOURCE TWO', note: 'NOTE' },
    { id: 'u3', kind: 'option', of: 'u2', text_en: 'SOURCE THREE' },
    { id: 'u4', kind: 'item', facet: 'f', text_en: 'SOURCE FOUR', offers_not_needed: false },
  ] } };
  const decision = { content: { language: 'he', units: [
    { unit: 'u1', final: { '*/m': 'm-one', '*/f': 'f-one' }, reasons: { psychometrician: 'REASON' } },
    { unit: 'u2', final: { '*/*': 'two' }, reasons: { psychometrician: 'REASON' } },
    { unit: 'u3', final: { '*/*': 'three' }, reasons: {} },
  ], split: [{ unit: 'u4', choices: {}, reasons: { psychometrician: 'REASON' } }] } };
  const v = personaView(decision, packet, { formsRead: '*/f', instruction: { form: '*/f', text: 'instruction-f' } });
  assert.deepEqual(v.units, [
    { unit: 'u1', kind: 'item', offers_not_needed: true, form: '*/f', text: 'f-one' },
    { unit: 'u2', kind: 'question', form: '*/*', text: 'two' },
    { unit: 'u3', kind: 'option', of: 'u2', form: '*/*', text: 'three' },
  ], 'the persona\'s form, else the only form; a split unit is left out');
  assert.deepEqual(v.context, { instruction: { form: '*/f', text: 'instruction-f' } });
  assert.doesNotMatch(JSON.stringify(v), /SOURCE|NOTE|REASON|facet|referent-gender/, 'no author\'s label of a question either');
  assert.equal(personaView(decision, packet, { formsRead: '*/m' }).context, undefined, 'no context when no instruction is given');
  // The form: the persona's own, then its supervisor's for any respondent, then its own with any supervisor, then one for all.
  assert.equal(personaForm({ '*/m': 'a', '*/f': 'b' }, 'f/m'), '*/m');
  assert.equal(personaForm({ 'f/*': 'a', 'm/*': 'b' }, 'f/m'), 'f/*');
  assert.equal(personaForm({ '*/*': 'a', '*/f': 'b' }, '*/m'), '*/*');
  assert.equal(personaForm({ '*/f': 'b' }, '*/m'), null, 'no form for this persona: none is guessed');
});

test('a persona report is checked against its order: the decision, the persona, one probe per decided unit, flags on those units; a redo is about the same decision', () => {
  const decision = { id: 'd', version: 1, schema: 'translation-decision@2', content: { units: [{ unit: 'u1' }, { unit: 'u2' }] } };
  const probe = (unit) => ({ unit, restatement: 'r', answer: 'a', unsure: '', time_frame: 't', severity: 'understood' });
  const report = (over = {}) => ({ content: { decision: { id: 'd', version: 1 }, persona: { id: 'newcomer' }, probes: [probe('u1'), probe('u2')], flags: [], ...over } });
  assert.deepEqual(probeCheck(report(), [decision], 'newcomer'), []);
  assert.match(probeCheck(report({ decision: { id: 'd', version: 2 } }), [decision], 'newcomer').join(), /content.decision is d@2, the input decision is d@1/);
  assert.match(probeCheck(report(), [decision], 'teacher').join(), /persona.id is newcomer, the step is teacher's/);
  assert.match(probeCheck(report({ probes: [probe('u1')] }), [decision], 'newcomer').join(), /no probe of u2/);
  assert.match(probeCheck(report({ probes: [probe('u1'), probe('u2'), probe('u2')] }), [decision], 'newcomer').join(), /units probed twice: u2/);
  assert.match(probeCheck(report({ flags: [{ unit: 'u9' }] }), [decision], 'newcomer').join(), /flags on units the decision does not hold: u9/);
  const replaced = { id: 'p', version: 1, schema: 'persona-report@1', content: { decision: { id: 'other', version: 1 }, persona: { id: 'newcomer' } } };
  assert.match(probeCheck(report(), [decision, replaced], 'newcomer').join(), /the report it replaces, p@1, is about another decision or persona/);
  // The driver fills in what a blind order leaves out; what the agent wrote there does not count.
  const filled = fillEnvelope({ id: 'p', content: { decision: { id: 'x', version: 9 }, language: 'he' } }, [{ id: 'd', version: 1 }], { decision: { id: 'd', version: 1 } });
  assert.deepEqual(filled, { id: 'p', inputs: [{ id: 'd', version: 1 }], content: { decision: { id: 'd', version: 1 }, language: 'he' } });
  assert.equal(fillEnvelope(null, [], {}), null, 'a file that is not an object is left to the step contract');
});

// The driver through round 2 of the run, with fabricated agent outputs on a temp copy (never the real run).
// The copy is the run as of a pinned commit, not the live run, so later progress of the run cannot break
// the test: at ROUND2_SNAPSHOT both b translations of round 2 are stored and neither a translation is.
// Needs that commit in the clone (not a shallow clone that lacks it).

const ROUND2_SNAPSHOT = '492a40214d7389edf11d88e525bf35d51ed629c4';

const snapshot = (commit, paths, dest) => {
  const tar = execFileSync('git', ['-C', root, 'archive', '--format=tar', commit, ...paths], { maxBuffer: 1 << 28 });
  execFileSync('tar', ['-x', '-C', dest], { input: tar });
};

// A temp copy of the run and the queue as of `commit` (never the real run): store, models, personas, queue.
function snapshotRun(commit) {
  const base = tmp();
  snapshot(commit, ['runs/supervisor-support', 'decisions/queue.yaml'], base);
  const runsDir = path.join(base, 'runs');
  const runDir = path.join(runsDir, 'supervisor-support');
  for (const sub of ['agent-output', 'agent-output-held', 'orders']) fs.rmSync(path.join(runDir, sub), { recursive: true, force: true });
  const queueFile = path.join(base, 'decisions/queue.yaml');
  return { base, runsDir, runDir, queueFile, options: { retrieval: openRetrieval({ dir: path.join(root, 'corpus') }), runsDir, queueFile, clock: fixedClock() } };
}
const driverKeys = (queueFile) => [...fs.readFileSync(queueFile, 'utf8').matchAll(/^ {2}driver_key: "(.*)"$/gm)].map((m) => m[1]);
const entryByKey = (queueFile, k) => fs.readFileSync(queueFile, 'utf8').split(/^(?=- id: )/m).find((b) => b.includes(`\n  driver_key: ${JSON.stringify(k)}\n`))?.match(/^- id: (dq-\d+)/)[1];

test('the driver resumes the run from its store: orders only for missing agent files, blind, and it converges', async () => {
  const { runDir, options } = snapshotRun(ROUND2_SNAPSHOT);
  const first = await drive('supervisor-support', options);
  assert.deepEqual(first.orders.map((o) => o.step).sort(), ['translate-he-a', 'translate-ru-a'], 'at the snapshot only the two a translations of round 2 are missing');
  assert.ok(first.orders.every((o) => o.model && o.brief));
  assert.ok(first.orders.every((o) => o.effort === 'inherited'), 'the snapshot\'s models.json sets no effort');
  const second = await drive('supervisor-support', options);
  assert.deepEqual(second.done, [], 'a second run finds nothing new to do');
  assert.equal(second.passes, 1, 'and converges at once (no step that repeats every pass)');
  assert.deepEqual(second.orders.map((o) => o.order), first.orders.map((o) => o.order));
  assert.ok(fs.readFileSync(path.join(runDir, 'orders', `${first.orders[0].order}.md`), 'utf8').includes('"model": "claude-'));
  // Blinding: no order names a packet's store file; the agent gets its blind view.
  const storeDir = path.join(runDir, 'store/files');
  for (const o of first.orders) {
    const text = fs.readFileSync(path.join(runDir, 'orders', `${o.order}.md`), 'utf8');
    assert.ok(text.includes('orders/views/tpacket-supervisor-support-r2@'), `${o.order} reads the packet's blind view`);
    for (const [, file] of text.matchAll(/store\/files\/([^`\s]+\.json)/g)) {
      assert.ok(!BLIND_SCHEMAS.includes(JSON.parse(fs.readFileSync(path.join(storeDir, file), 'utf8')).schema), `${o.order} names ${file}`);
    }
  }
});

test('items that stay in draft are reported with their reason: a capped item under its one entry, a reject under the rejected-items entry, a rights doubt under a rights entry', async () => {
  const { queueFile, options } = snapshotRun(ROUND2_SNAPSHOT);
  const capKeys = () => driverKeys(queueFile).filter((k) => k.endsWith('|rework-cap'));
  assert.deepEqual(capKeys(), ['ss-appreciation-b3|rework-cap'], 'the snapshot queue holds dq-025 under the item key');
  const report = await drive('supervisor-support', options);
  // One rework-cap entry per item, whatever its version: the run finds dq-025 again and adds none.
  assert.deepEqual(capKeys(), ['ss-appreciation-b3|rework-cap']);
  const cap = report.waiting.filter((w) => w.what.startsWith('ss-appreciation-b3:'));
  assert.deepEqual(cap.map((w) => w.queue), ['dq-025']);
  assert.match(cap[0].what, /Open now on ss-appreciation-b3@5: .*review-packet-supervisor-support-r3/);
  // Rejected items: under the entry keyed rejected-items (dq-014 in the live queue; the snapshot's dq-014 has no key yet).
  const rejectedEntry = entryByKey(queueFile, 'rejected-items');
  assert.ok(rejectedEntry);
  const rejected = report.waiting.filter((w) => /rejected by the content review/.test(w.what));
  assert.equal(rejected.length, 11);
  assert.ok(rejected.every((w) => w.queue === rejectedEntry));
  // Rights doubts: under dq-018, which is about rights and names them.
  const rights = report.waiting.filter((w) => /rights|resemblance/.test(w.what) && !/rework rounds/.test(w.what));
  assert.deepEqual(rights.map((w) => w.what.split(':')[0]).sort(), ['ss-appreciation-b2', 'ss-emotional-b1', 'ss-instrumental-b1']);
  assert.ok(rights.every((w) => w.queue === 'dq-018'));
});

test('a rights doubt gets an entry of its own unless an entry about rights names the item as a whole id', async () => {
  const { queueFile, options } = snapshotRun(ROUND2_SNAPSHOT);
  let text = fs.readFileSync(queueFile, 'utf8');
  // Take dq-018 out; name ss-emotional-b1 in an entry about something else (dq-025, the rework cap), and ss-instrumental-b1 only as
  // the prefix of another id in an entry about rights.
  text = text.split(/^(?=- id: )/m).filter((b) => !b.startsWith('- id: dq-018\n')).join('');
  text = text.replace(/^(- id: dq-025\n {2}kind: .*\n {2}question: ")/m, '$1(see ss-emotional-b1) ');
  assert.match(text, /question: "\(see ss-emotional-b1\) ss-appreciation-b3@5/);
  text += '\n- id: dq-900\n  kind: approve\n  question: "Rights question on ss-instrumental-b10 (a test entry)."\n  status: waiting\n';
  fs.writeFileSync(queueFile, text);
  const report = await drive('supervisor-support', options);
  for (const id of ['ss-appreciation-b2', 'ss-emotional-b1', 'ss-instrumental-b1']) {
    const entry = entryByKey(queueFile, `${id}|rights`);
    assert.ok(entry, `${id} gets its own rights entry`);
    assert.deepEqual(report.waiting.filter((w) => w.what.startsWith(`${id}:`)).map((w) => w.queue), [entry]);
  }
  const again = await drive('supervisor-support', options);
  assert.deepEqual(again.done, []);
  assert.equal(driverKeys(queueFile).filter((k) => k.endsWith('|rights')).length, 3, 'found again, not added again');
});

test('an item a rework packet carries to its writer is not reported as rejected while its rework is pending', async () => {
  // At db56b9b rework round 1 is ordered and not answered.
  const { runDir, options } = snapshotRun('db56b9b');
  const report = await drive('supervisor-support', options);
  const files = path.join(runDir, 'store/files');
  const carried = fs.readdirSync(files).filter((f) => /^rework-supervisor-support-writer-[ab]-r\d+@/.test(f))
    .flatMap((f) => JSON.parse(fs.readFileSync(path.join(files, f), 'utf8')).content.items.map((i) => i.id));
  assert.ok(carried.length >= 7);
  assert.deepEqual(report.orders.filter((o) => o.step.startsWith('rework-items-')).length, 2);
  for (const id of carried) assert.ok(!report.waiting.some((w) => w.what.startsWith(`${id}:`)) && !report.held.some((h) => h.unit?.startsWith(`${id}@`)), `${id} is with its writer`);
  assert.equal(report.waiting.filter((w) => /rejected by the content review/.test(w.what)).length, 11);
});

test('a rework that was not applied (stale or refused) is shown as held in every run', async () => {
  const { runDir, options } = snapshotRun(ROUND2_SNAPSHOT);
  const c = createCoordinator({ dir: path.join(runDir, 'store'), definition: itemPipeline, clock: fixedClock() });
  c.store.append('attempts', { step: 'code:apply-rework', key: 'rework-x-answer@1', ok: true, result: { stale: [{ id: 'ss-x', reason: 'ss-x: text changed since the packet' }], refused: [{ id: 'ss-y', reason: 'ss-y: refused' }] }, at: '2026-11-26T12:00:00Z' });
  for (let i = 0; i < 2; i++) {
    const report = await drive('supervisor-support', options);
    const held = report.held.filter((h) => h.step === 'apply-rework');
    assert.deepEqual(held.map((h) => h.cause).sort(), ['ss-x: text changed since the packet', 'ss-y: refused']);
  }
});

test('a specification decision is queued for confirmation, and the revision is ordered under the next version of the specification', async () => {
  const { runsDir, runDir, queueFile, options } = snapshotRun(ROUND2_SNAPSHOT);
  const files = path.join(runDir, 'store/files');
  // Keep only specification 1 and its three ratings: the driver combines them itself.
  const keep = (f) => f === 'spec-supervisor-support@1.json' || /^panel-rating-spec-supervisor-support-v1-/.test(f);
  for (const f of fs.readdirSync(files)) if (!keep(f)) fs.rmSync(path.join(files, f));
  for (const sub of ['steps', 'log']) { fs.rmSync(path.join(runDir, 'store', sub), { recursive: true, force: true }); fs.mkdirSync(path.join(runDir, 'store', sub)); }
  const report = await drive('supervisor-support', options);
  const decisionId = 'panel-decision-spec-supervisor-support-v1';
  const decision = JSON.parse(fs.readFileSync(path.join(files, `${decisionId}@1.json`), 'utf8'));
  assert.equal(decision.content.outcome, 'revise');
  const entry = entryByKey(queueFile, decisionId);
  assert.ok(entry, 'the decision has its confirmation entry');
  assert.equal(report.done.find((d) => d.code === 'panel-decision').queue, entry);
  assert.deepEqual(report.orders.map((o) => o.step), ['revise-construct']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(runDir, 'orders', `${report.orders[0].order}.json`), 'utf8')).file, { id: 'spec-supervisor-support', version: 2 });
  const count = driverKeys(queueFile).length;
  await drive('supervisor-support', { ...options, runsDir });
  assert.equal(driverKeys(queueFile).length, count, 'a rerun finds the entry again');
});

test('the driver takes round 2 to translated from agent files alone: orders bind files, every decision is queued once, a split waits', async () => {
  const base = tmp();
  snapshot(ROUND2_SNAPSHOT, ['runs/supervisor-support', 'decisions/queue.yaml'], base);
  const runsDir = path.join(base, 'runs');
  const runDir = path.join(runsDir, 'supervisor-support');
  for (const sub of ['agent-output', 'agent-output-held', 'orders']) fs.rmSync(path.join(runDir, sub), { recursive: true, force: true });
  const queueFile = path.join(base, 'decisions/queue.yaml');
  const options = { retrieval: openRetrieval({ dir: path.join(root, 'corpus') }), runsDir, queueFile, clock: fixedClock() };
  const entries = () => (fs.readFileSync(queueFile, 'utf8').match(/^- id: dq-/gm) ?? []).length;
  const storeFile = (id) => {
    const dir = path.join(runDir, 'store/files');
    const v = Math.max(...fs.readdirSync(dir).filter((f) => f.startsWith(`${id}@`)).map((f) => Number(f.slice(id.length + 1, -5))));
    return JSON.parse(fs.readFileSync(path.join(dir, `${id}@${v}.json`), 'utf8'));
  };
  const order = (name) => JSON.parse(fs.readFileSync(path.join(runDir, 'orders', `${name}.json`), 'utf8'));
  const write = (name, body) => {
    fs.mkdirSync(path.join(runDir, 'agent-output'), { recursive: true });
    fs.writeFileSync(path.join(runDir, 'agent-output', `${name}.json`), JSON.stringify(body));
  };
  const envelope = (name, content) => {
    const o = order(name);
    const s = itemPipeline.steps[o.step];
    return { id: o.file.id, version: o.file.version, schema: s.produces[0].schema, produced_by: { role: s.role, skill: s.skill }, model: o.model, inputs: o.inputs, produced_at: '2026-11-26T12:00:00Z', status: s.produces[0].status, provisional: true, content };
  };
  const packet = storeFile('tpacket-supervisor-support-r2');
  const unitIds = packet.content.units.map((u) => u.id);

  let report = await drive('supervisor-support', options);
  const ruA = 'translation-ru-a-tpacket-supervisor-support-r2';
  const heA = 'translation-he-a-tpacket-supervisor-support-r2';
  assert.ok(report.orders.some((o) => o.order === ruA) && report.orders.some((o) => o.order === heA));
  const asA = (b) => ({ ...b.content, translator: 'translator-a' });
  const ruB = storeFile('translation-ru-b-tpacket-supervisor-support-r2');
  const heB = storeFile('translation-he-b-tpacket-supervisor-support-r2');

  // A file that is not the order's (model, id, two files) is held and stores nothing.
  for (const [label, body, cause] of [
    ['model', { ...envelope(ruA, asA(ruB)), model: 'claude-sonnet-5-5' }, /assigns claude-fable-5-2/],
    ['id', { ...envelope(ruA, asA(ruB)), id: 'translation-ru-a-other' }, /asks for translation-ru-a-tpacket/],
    ['two files', [envelope(ruA, asA(ruB)), { ...envelope(ruA, asA(ruB)), version: 2 }], /exactly one file/],
    ['version', { ...envelope(ruA, asA(ruB)), version: 2 }, /asks for translation-ru-a-tpacket-supervisor-support-r2@1, the file is translation-ru-a-tpacket-supervisor-support-r2@2/],
    ['no file', [], /exactly one file, the output holds 0/],
  ]) {
    write(ruA, body);
    report = await drive('supervisor-support', options);
    const held = report.held.find((h) => h.order === ruA);
    assert.ok(held && cause.test(held.cause), `${label}: ${JSON.stringify(report.held)}`);
    assert.ok(!fs.existsSync(path.join(runDir, `store/files/${ruA}@1.json`)), `${label}: nothing stored`);
    // The agent's own check refuses what the driver holds.
    assert.ok(checkOrder('supervisor-support', ruA, { retrieval: options.retrieval, runsDir }).some((p) => cause.test(p)), `${label}: --check`);
  }
  // A held file met again is logged once; an output that is no file at all is the step contract's to report, not a crash.
  const attemptsOf = () => fs.readFileSync(path.join(runDir, 'store/log/attempts.jsonl'), 'utf8').split('\n').filter((l) => l.includes(`"key":"${ruA}"`)).length;
  const logged = attemptsOf();
  await drive('supervisor-support', options);
  assert.equal(attemptsOf(), logged);
  write(ruA, [null]);
  report = await drive('supervisor-support', options);
  assert.ok(report.held.some((h) => h.order === ruA && h.failure !== 'not_the_order'), JSON.stringify(report.held));
  write(ruA, envelope(ruA, asA(ruB)));
  write(heA, envelope(heA, asA(heB)));
  report = await drive('supervisor-support', options);
  assert.deepEqual(report.held, []);

  // Reconcilers propose translator a's forms; the Hebrew panel agrees on everything, the Russian one splits on the first unit (a `none`).
  for (const [language, a] of [['he', storeFile(heA)], ['ru', storeFile(ruA)]]) {
    const name = `reconciliation-${language}-tpacket-supervisor-support-r2`;
    write(name, envelope(name, {
      language, translations: { a: { id: a.id, version: a.version }, b: { id: `translation-${language}-b-tpacket-supervisor-support-r2`, version: 1 } },
      units: a.content.units.map((u) => ({ unit: u.unit, differences: [], proposed: u.forms, proposed_from: 'a', reason: 'a', open_points: [], depends_on: u.depends_on })),
      source_feedback: [], escalations: [],
    }));
  }
  report = await drive('supervisor-support', options);
  const before = entries();
  for (const language of ['he', 'ru']) {
    for (const panelist of ['psychometrician', 'subject-expert', 'cross-cultural']) {
      const name = `rating-${language}-${panelist}-tpacket-supervisor-support-r2`;
      const rec = storeFile(`reconciliation-${language}-tpacket-supervisor-support-r2`);
      write(name, envelope(name, {
        packet: { id: packet.id, version: packet.version }, reconciliation: { id: rec.id, version: rec.version }, language, panelist,
        units: unitIds.map((unit, i) => ({ unit, choice: language === 'ru' && panelist === 'subject-expert' && i === 0 ? 'none' : 'proposed', reason: `reason of the ${panelist} on unit ${i}, withheld from personas` })),
        open_for_expert: [],
      }));
    }
  }
  report = await drive('supervisor-support', options);
  assert.equal(entries(), before + 2, 'one queue entry per decision: the unanimous one too');
  const he = storeFile('translation-decision-tpacket-supervisor-support-r2-he');
  const ru = storeFile('translation-decision-tpacket-supervisor-support-r2-ru');
  assert.equal(he.content.split.length, 0);
  assert.equal(ru.content.split.length, 1);
  const splitUnit = ru.content.split[0].unit;
  const waiting = report.waiting.filter((w) => w.queue === ru.content.queue_entry);
  assert.equal(waiting.length, 1, 'the split unit\'s item or question waits for a person, under the decision\'s entry');
  const units = [...packet.inputs.map((r) => storeFile(r.id))];
  const splitOwner = units.find((u) => [u.id, ...(u.content.options ?? []).map((o) => optionKey(u.id, o.id))].some((k) => blindId(packet.id, k) === splitUnit));
  assert.equal(storeFile(splitOwner.id).status, 'reviewed');
  const translated = units.filter((u) => u.id !== splitOwner.id).map((u) => storeFile(u.id));
  assert.ok(translated.every((u) => u.status === 'translated' && u.provisional), 'every other unit of the round is translated, provisionally');
  // Persona orders read the packet's blind view; a rerun adds no queue entry and converges.
  const personaOrders = report.orders.filter((o) => o.step.startsWith('probe-'));
  assert.ok(personaOrders.length > 0);
  for (const o of personaOrders) assert.ok(!fs.readFileSync(path.join(runDir, 'orders', `${o.order}.md`), 'utf8').includes('store/files/tpacket-'), o.order);
  // Blind by construction: the order names no file but the skills, its view and its output, and no id of a stored
  // file (the driver fills in the inputs and content.decision); neither the order nor the view holds an English
  // source text, a note, or any reason; the view's folder holds persona views only.
  const sourceTexts = packet.content.units.flatMap((u) => [u.text_en, u.note]).filter(Boolean);
  const reasons = [he, ru].flatMap((d) => [...d.content.units, ...d.content.split].flatMap((u) => Object.values(u.reasons ?? {})));
  assert.ok(sourceTexts.length > 0 && reasons.length > 0);
  for (const o of personaOrders) {
    const md = fs.readFileSync(path.join(runDir, 'orders', `${o.order}.md`), 'utf8');
    const named = [...md.matchAll(/`([^`\s]+\.(?:json|md))`/g)].map((m) => m[1]).filter((f) => !f.startsWith('.agents/skills/') && !f.startsWith('schemas/'));
    const allowed = [`orders/persona-views/${o.order}.json`, `agent-output/${o.order}.json`];
    assert.ok(named.length > 0 && named.every((n) => allowed.some((a) => n.endsWith(`supervisor-support/${a}`))), `${o.order} names only its view and its output: ${named.join(', ')}`);
    const view = fs.readFileSync(path.join(runDir, 'orders', 'persona-views', `${o.order}.json`), 'utf8');
    const storedIds = fs.readdirSync(path.join(runDir, 'store/files')).map((n) => n.replace(/@\d+\.json$/, '')).filter((id) => !id.startsWith('personas-'));
    for (const text of [md, view]) {
      assert.ok(!/store\/files\/|orders\/views\/|reconciliation-|rating-/.test(text), `${o.order}: no path to the decision, the packet, the reconciliation or a rating`);
      for (const id of storedIds) assert.ok(!text.includes(`"${id}"`) && !text.includes(`${id}@`), `${o.order}: names no stored file (${id})`);
      for (const s of sourceTexts) assert.ok(!text.includes(s), `${o.order}: no English source text or note (${s.slice(0, 40)})`);
      for (const r of reasons) assert.ok(!text.includes(r), `${o.order}: no panelist's reason`);
    }
    const v = JSON.parse(view);
    const decision = o.order.includes('-he-') ? he : ru;
    assert.deepEqual(v.units.map((u) => u.unit), decision.content.units.map((u) => u.unit), 'the decided units, no split unit');
    for (const u of v.units) {
      assert.deepEqual(Object.keys(u).filter((k) => !['unit', 'kind', 'of', 'offers_not_needed', 'form', 'text'].includes(k)), [], 'only what a reader needs');
      assert.equal(u.text, decision.content.units.find((x) => x.unit === u.unit).final[u.form]);
    }
    const viewDir = fs.readdirSync(path.join(runDir, 'orders', 'persona-views'));
    assert.ok(viewDir.every((n) => n.startsWith('personas-')), 'the persona views\' folder holds nothing else');
    const order = JSON.parse(fs.readFileSync(path.join(runDir, 'orders', `${o.order}.json`), 'utf8'));
    assert.deepEqual(order.fills, { decision: { id: decision.id, version: decision.version } }, 'the driver, not the agent, names the decision');
  }
  const again = await drive('supervisor-support', options);
  assert.equal(entries(), before + 2);
  assert.deepEqual(again.done, []);
  assert.equal(again.passes, 1);
});

test('an agent output may not take the id of a stored file of another kind', async () => {
  const { c } = await dryStore();
  const round = buildRoundReviewPacket(c, ['dry-run-f1-a2'], { id: 'packet-shadow', at: '2026-11-26T12:00:00Z' });
  const p = c.file(round);
  const review = {
    id: 'dry-run-f1-a2', version: 99, schema: 'review@1', produced_by: { role: 'item-review', skill: 'item-review@draft' }, inputs: [round], produced_at: '2026-11-26T12:00:00Z', status: 'done', provisional: true,
    content: { packet: round, ratings: p.content.items.map((i) => ({ item: i.id, relevance: 4, other_facet: null, neighbor_confusion: null, clarity: 'clear', double_barreled: false, leading: false, other_rule: null, verdict: 'accept' })), patterns: [] },
  };
  const attempt = createCoordinator({ dir: c.store.dir, definition: itemPipeline, clock: fixedClock(), maxAttempts: 1, roles: { 'item-review': async () => [review] } });
  const r = await attempt.runStep('review-items', [round]);
  assert.equal(r.ok, false);
  assert.match(r.failure.cause, /belongs to a stored item@1/);
  assert.equal(c.unit('dry-run-f1-a2').schema, 'item@1');
});

test('the analyst\'s order asks for the specification under the id the pipeline reads', async () => {
  const runsDir = tmp();
  const runDir = path.join(runsDir, 'fresh');
  fs.mkdirSync(path.join(runDir, 'briefs'), { recursive: true });
  fs.copyFileSync(path.join(root, 'runs/supervisor-support/models.json'), path.join(runDir, 'models.json'));
  fs.copyFileSync(path.join(root, 'runs/supervisor-support/briefs/personas.json'), path.join(runDir, 'briefs/personas.json'));
  const queueFile = path.join(runsDir, 'queue.yaml');
  fs.writeFileSync(queueFile, '');
  const report = await drive('fresh', { retrieval: openRetrieval({ dir: path.join(root, 'corpus') }), runsDir, queueFile, clock: fixedClock() });
  assert.deepEqual(report.orders.map((o) => o.step), ['specify-construct']);
  const order = JSON.parse(fs.readFileSync(path.join(runDir, 'orders', `${report.orders[0].order}.json`), 'utf8'));
  assert.deepEqual(order.file, { id: 'spec-fresh', version: 1 });
  const models = JSON.parse(fs.readFileSync(path.join(runDir, 'models.json'), 'utf8'));
  assert.deepEqual([order.model, order.effort, report.orders[0].effort], [models.roles.analyst, models.effort.analyst, models.effort.analyst], 'the order carries the role\'s model and effort');
});

test('an order binds its output to one file with the order\'s id, version and model; a non-file is left to the step contract', () => {
  const want = { id: 'x', version: 2, model: 'm' };
  assert.deepEqual(orderBinding({ id: 'x', version: 2, model: 'm' }, want), []);
  assert.deepEqual(orderBinding([{ id: 'x', version: 2, model: 'm' }], want), []);
  assert.match(orderBinding([], want).join(), /holds 0/);
  assert.match(orderBinding([{ id: 'x', version: 2, model: 'm' }, { id: 'x', version: 3, model: 'm' }], want).join(), /holds 2/);
  assert.match(orderBinding({ id: 'x', version: 1, model: 'm' }, want).join(), /asks for x@2, the file is x@1/);
  assert.match(orderBinding({ id: 'y', version: 2, model: 'm' }, want).join(), /asks for x@2, the file is y@2/);
  assert.match(orderBinding({ id: 'x', version: 2, model: 'n' }, want).join(), /assigns m, the file says n/);
  assert.deepEqual(orderBinding([null], want), []);
  assert.deepEqual(orderBinding('x', want), []);
  assert.deepEqual(orderBinding({ id: 'z', version: 9, model: 'm' }, { model: 'm' }), [], 'an order without a file ref binds the model only');
});

test('a review rates every item of its packet once and names its packet', async () => {
  const { c } = await dryStore();
  const round = buildRoundReviewPacket(c, ['dry-run-f1-a2'], { id: 'packet-coverage', at: '2026-11-26T12:00:00Z' });
  const p = c.file(round);
  const rating = (item) => ({ item, relevance: 4, other_facet: null, neighbor_confusion: null, clarity: 'clear', double_barreled: false, leading: false, other_rule: null, verdict: 'accept' });
  const review = (content) => ({
    id: 'review-coverage', version: 1, schema: 'review@1', produced_by: { role: 'item-review', skill: 'item-review@draft' }, inputs: [round], produced_at: '2026-11-26T12:00:00Z', status: 'done', provisional: true,
    content: { packet: round, ratings: p.content.items.map((i) => rating(i.id)), patterns: [], ...content },
  });
  assert.deepEqual(c.checkStep('review-items', [round], [review({})]), []);
  assert.match(c.checkStep('review-items', [round], [review({ ratings: [rating('i-000000000000')] })]).join(), /missing/);
  assert.match(c.checkStep('review-items', [round], [review({ ratings: [...p.content.items.map((i) => rating(i.id)), rating('i-000000000000')] })]).join(), /rates/);
  assert.match(c.checkStep('review-items', [round], [review({ packet: { id: round.id, version: round.version + 1 } })]).join(), /names another packet/);
});
