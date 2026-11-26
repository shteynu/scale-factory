import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCoordinator } from './coordinator.mjs';
import { fixedClock, runDryRun } from './dry-run.mjs';
import { blindId, itemPipeline, reworkCoverage } from './item-pipeline.mjs';
import { combineTranslationRatings } from './panel-translation.mjs';
import { advanceQuestionsReviewed, applyQuestionTranslations, createQuestions, optionKey, questionPipeline, setProblems } from './questions.mjs';
import { applyRework, buildReworkPackets, buildRoundReviewPacket, itemsNeedingReview, openRemarks } from './rework.mjs';
import { BLIND_SCHEMAS, blindView, checkModels, drive, render } from './run.mjs';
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

test('the driver resumes the supervisor-support run from its store: rework orders per writer and the questions, nothing else invented', async () => {
  const runsDir = tmp();
  fs.cpSync(path.join(root, 'runs/supervisor-support'), path.join(runsDir, 'supervisor-support'), { recursive: true });
  for (const sub of ['agent-output', 'orders']) fs.rmSync(path.join(runsDir, 'supervisor-support', sub), { recursive: true, force: true });
  const queueFile = path.join(runsDir, 'queue.yaml');
  fs.copyFileSync(path.join(root, 'decisions/queue.yaml'), queueFile);
  const retrieval = openRetrieval({ dir: path.join(root, 'corpus') });
  const options = { retrieval, runsDir, queueFile, clock: fixedClock() };
  const first = await drive('supervisor-support', options);
  // State already reached before the driver existed may be recorded once
  // (rework packets, a code-step record); only new work produces orders.
  const atPhase3End = !fs.readdirSync(path.join(root, 'runs/supervisor-support/store/files')).some((f) => f.startsWith('rework-'));
  if (atPhase3End) {
    assert.deepEqual(first.orders.map((o) => o.step).sort(), ['rework-items-a', 'rework-items-b', 'write-questions']);
    assert.deepEqual(first.waiting, []);
  }
  assert.ok(first.orders.every((o) => o.model && o.brief));
  const second = await drive('supervisor-support', options);
  assert.deepEqual(second.done, [], 'a second run finds nothing new to do');
  assert.equal(second.passes, 1, 'and converges at once (no step that repeats every pass)');
  assert.deepEqual(second.orders.map((o) => o.order), first.orders.map((o) => o.order));
  if (first.orders.length) assert.ok(fs.readFileSync(path.join(runsDir, 'supervisor-support/orders', `${first.orders[0].order}.md`), 'utf8').includes('"model": "claude-'));
  // Blinding: no order names a packet's store file; the agent gets its blind view.
  const storeDir = path.join(runsDir, 'supervisor-support/store/files');
  for (const o of first.orders) {
    const text = fs.readFileSync(path.join(runsDir, 'supervisor-support/orders', `${o.order}.md`), 'utf8');
    for (const [, file] of text.matchAll(/store\/files\/([^`\s]+\.json)/g)) {
      assert.ok(!BLIND_SCHEMAS.includes(JSON.parse(fs.readFileSync(path.join(storeDir, file), 'utf8')).schema), `${o.order} names ${file}`);
    }
  }
});

test('a blind view of a packet keeps its ref and content and withholds its provenance', () => {
  const packet = env('packet-x-r2', 'review-packet@1', 'ready', [{ id: 'x-writer-a-item', version: 2 }], { construct_spec: { id: 's', version: 1 }, items: [] });
  const view = blindView(packet);
  assert.deepEqual([view.id, view.version, view.schema, view.content], [packet.id, packet.version, packet.schema, packet.content]);
  assert.equal(view.inputs, undefined);
  assert.equal(view.produced_by, undefined);
  assert.ok(!JSON.stringify(view).includes('writer-a'));
});
