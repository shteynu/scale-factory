import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCoordinator } from './coordinator.mjs';
import { checkCitations, citationCheck } from './citations.mjs';
import { fixedClock, placeholderSpec, runDryRun } from './dry-run.mjs';
import { fileRole } from './file-roles.mjs';
import { advanceReviewed, blindId, itemPipeline, TRANSLATION_PANELISTS } from './item-pipeline.mjs';
import { combineTranslationRatings, recordTranslationDecision } from './panel-translation.mjs';
import { advanceQuestionsReviewed, applyQuestionTranslations, createQuestions, optionKey, questionPipeline } from './questions.mjs';
import { applyRework, buildReworkPackets, buildRoundReviewPacket, itemsNeedingReview } from './rework.mjs';
import { drive } from './run.mjs';
import { loadSchemas, validateFile } from './schemas.mjs';
import { combineRatings, PANELISTS, recordPanelDecision, specPipeline } from './spec-pipeline.mjs';
import { stubRoles } from './stub-roles.mjs';
import { applyTranslations, buildRoundTranslationPacket, translationChecks } from './translation.mjs';
import { openRetrieval } from '../retrieval/interface.mjs';

/**
 * Pipeline properties (qa-testing, `Pipeline properties`) for the item
 * pipeline, the question pipeline and the specification pipeline, plus the
 * rules ADR-002 adds. Cases come from the skills (human-gates, qa-testing,
 * methodologist-panel, scale-domain-foundations, the binding, retrieval-corpus)
 * and the two ADRs; the code is called only through its exports.
 *
 * Everything runs on temporary directories with a fixed clock; no network,
 * no model. The driver is exercised only on temporary run directories.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const schemas = loadSchemas();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-props-'));
const T0 = '2026-11-26T12:00:00Z';
const T1 = '2026-11-27T01:00:00Z';
const CODE = { kind: 'code', name: 'coordinator' };
const OWNER = { kind: 'person', name: 'owner' };
const specRef = { id: 'spec-dry-run', version: 1 };
const ref = (f) => ({ id: f.id, version: f.version });
const RS = (role, skill) => ({ produced_by: { role, skill } });
const R = (role) => RS(role, `${role}@draft`);
const env = (id, schema, status, inputs, content, extra = {}) => ({
  id, version: 1, schema, produced_by: { role: 'item-writing', skill: 'item-writing@draft' }, inputs, produced_at: T0,
  status, provisional: true, content, ...extra,
});
const DECISIONS = new Map([['dl-1', { decided_by: 'owner' }], ['dl-2', { decided_by: 'intern' }]]);
const clockAt = (iso) => fixedClock(Date.parse(iso));
const attempts = (c) => c.store.read('attempts');
const stepRecords = (c) => fs.readdirSync(path.join(c.store.dir, 'steps'));

// Every agent role named in any definition, plus the roles the skills name.
const DEFINITIONS = [itemPipeline, questionPipeline, specPipeline];
const ROLE_NAMES = new Set([
  'item-writing', 'item-review', 'panel-psychometrician', 'panel-subject-expert', 'panel-cross-cultural', 'item-translation',
  'translation-reconciliation', 'respondent-personas', 'scale-ip-guard', 'methodologist-panel', 'construct-analysis',
]);
for (const def of DEFINITIONS) {
  for (const step of Object.values(def.steps)) ROLE_NAMES.add(step.role);
  for (const t of def.transitions) if (t.by.kind === 'role') ROLE_NAMES.add(t.by.name);
}
const AGENT_ACTORS = [
  ...[...ROLE_NAMES].sort().map((name) => ({ kind: 'role', name })),
  { kind: 'role', name: 'owner' }, // an agent that calls itself the owner
  CODE,
  { kind: 'code', name: 'driver' },
  { kind: 'code', name: 'owner' },
];

// ---------------------------------------------------------------- fixtures

async function dryStore() {
  const dir = tmp();
  const clock = clockAt('2026-11-27T00:00:00Z');
  await runDryRun({ dir, clock: fixedClock() });
  const mk = (definition, extra = {}) => createCoordinator({ dir, definition, clock, contentChecks: translationChecks, decisions: DECISIONS, maxAttempts: 1, ...extra });
  return { dir, clock, c: mk(itemPipeline), q: mk(questionPipeline), s: mk(specPipeline), mk };
}

const QUESTIONS = [
  { id: 'dr-q-instruction', kind: 'instruction', text_en: 'Think about your supervisor.', options: [], rationale: 'r' },
  { id: 'dr-q-screening', kind: 'screening', text_en: 'Do you have a supervisor?', options: [{ id: 'yes', text_en: 'Yes' }, { id: 'no', text_en: 'No' }], routing: 'No skips the items.', rationale: 'r' },
  { id: 'dr-q-referent-role', kind: 'referent-role', text_en: 'What is their role?', options: [{ id: 'manager', text_en: 'Manager' }, { id: 'other', text_en: 'Other' }], rationale: 'r' },
  { id: 'dr-q-referent-tenure', kind: 'referent-tenure', text_en: 'How long have you worked with your supervisor?', options: [{ id: 'short', text_en: 'Less than four weeks' }, { id: 'long', text_en: 'Four weeks or more' }], routing: 'short is flagged.', rationale: 'r' },
  { id: 'dr-q-referent-gender', kind: 'referent-gender', text_en: 'Is your supervisor a man or a woman?', options: [{ id: 'man', text_en: 'A man' }, { id: 'woman', text_en: 'A woman' }, { id: 'na', text_en: 'Prefer not to say' }], routing: 'na shows the masculine form', rationale: 'r' },
];
const QUESTION_IDS = QUESTIONS.map((x) => x.id);

const reviewRating = (item, verdict) => ({ item, relevance: 4, other_facet: null, neighbor_confusion: null, clarity: 'clear', double_barreled: false, leading: false, other_rule: null, verdict, ...(verdict === 'return' ? { remark: 'fix' } : {}) });

/** A question set in the store with its four questions in draft, reviewed (all accepted). */
function reviewedQuestions({ q, clock }, { setId = 'questions-dry-run' } = {}) {
  const set = q.intake(env(setId, 'question-set@1', 'draft', [specRef], { construct_spec: specRef, writer: 'writer-q', questions: QUESTIONS }, R('item-writing')));
  createQuestions(q, set);
  const review = q.intake(env(`review-${setId}`, 'review@1', 'done', [set], { packet: set, ratings: QUESTION_IDS.map((id) => reviewRating(id, 'accept')), patterns: [] }, R('item-review')));
  const { moved } = advanceQuestionsReviewed(q, QUESTION_IDS, review);
  assert.deepEqual(moved.sort(), [...QUESTION_IDS].sort());
  return { set, review };
}

/**
 * A TRAPD round on a translation packet, in one language, as stored files:
 * two translations, a reconciliation, three panelists' ratings and the
 * coordinator's combined decision. `choose(panelist, unitId)` gives each
 * panelist's choice; translator a's forms equal the reconciliation's
 * `proposed`, translator b's differ.
 */
function panelRound(c, packetRef, language, { choose = () => 'proposed', alternativeFor = () => false, queueEntry = 'dq-999', tag = '' } = {}) {
  const packet = c.file(packetRef);
  const units = packet.content.units;
  const translation = (letter) => c.intake(env(`tr-${language}-${letter}${tag}`, 'translation@1', 'done', [packetRef], {
    packet: packetRef, language, translator: `translator-${letter}`, strategy: 's', terms: [], escalations: [],
    units: units.map((u) => ({ unit: u.id, forms: { '*/*': `${language}-${letter}-${u.id}` }, notes: [], depends_on: [] })),
  }, R('item-translation')));
  const a = translation('a');
  const b = translation('b');
  const rec = c.intake(env(`rec-${language}${tag}`, 'reconciliation@1', 'done', [a, b, packetRef], {
    language, translations: { a, b }, source_feedback: [], escalations: [],
    units: units.map((u) => ({
      unit: u.id, differences: [], proposed: { '*/*': `${language}-a-${u.id}` }, proposed_from: 'a', open_points: [], depends_on: [],
      ...(alternativeFor(u.id) ? { alternative: { '*/*': `${language}-b-${u.id}` } } : {}),
    })),
  }, R('translation-reconciliation')));
  const ratings = TRANSLATION_PANELISTS.map((p) => c.intake(env(`rating-${language}-${p}${tag}`, 'translation-rating@1', 'done', [rec, a, b, packetRef], {
    packet: packetRef, reconciliation: rec, language, panelist: p, open_for_expert: [],
    units: units.map((u) => ({ unit: u.id, choice: choose(p, u.id), reason: `${p} on ${u.id}` })),
  }, RS(`panel-${p}`, 'methodologist-panel@draft'))));
  const decision = recordTranslationDecision(c, ratings, { id: `decision-${language}${tag}`, at: T1, queueEntry });
  return { a, b, rec, ratings, decision, packet };
}

async function translatedQuestions() {
  const base = await dryStore();
  const { c, q, clock } = base;
  const sets = reviewedQuestions(base);
  const packetRef = buildRoundTranslationPacket(c, { questionIds: QUESTION_IDS, id: 'tpacket-qa-q', at: clock() });
  const he = panelRound(c, packetRef, 'he');
  const ru = panelRound(c, packetRef, 'ru');
  const { moved } = applyQuestionTranslations(q, QUESTION_IDS, [he.decision, ru.decision]);
  assert.equal(moved.length, QUESTION_IDS.length);
  return { ...base, ...sets, packetRef };
}

/**
 * The whole chain on a fresh store, from the dry run through a rework, a
 * second review round, the questions and a second translation round with
 * the panel. Deterministic: every clock is fixed.
 */
async function fullChain(dir) {
  const clock = clockAt('2026-11-27T00:00:00Z');
  await runDryRun({ dir, clock: fixedClock() });
  const mk = (definition, roles = {}) => createCoordinator({ dir, definition, clock, contentChecks: translationChecks, maxAttempts: 1, roles });
  const c = mk(itemPipeline, stubRoles({ definition: itemPipeline, at: () => T1 }));
  const q = mk(questionPipeline);
  const [packet] = buildReworkPackets(c, { construct: 'dry-run', at: T1 });
  const answer = c.intake(env('rework-answer-qa', 'item-rework@1', 'done', [packet], {
    packet, writer: 'writer-a', items: [{ id: 'dry-run-f1-a2', action: 'revise', text_en: 'A clearer placeholder item.', rationale: 'Clearer.', note: 'Removed the ambiguous marker.' }],
  }, R('item-writing')));
  applyRework(c, answer);
  const round = buildRoundReviewPacket(c, itemsNeedingReview(c.store, 'dry-run'), { id: 'packet-dry-run-r2', at: T1 });
  const [review] = (await c.runStep('review-items', [round])).outputs;
  const [rights] = (await c.runStep('check-rights', [round])).outputs;
  advanceReviewed(c, ['dry-run-f1-a2'], [review, rights]);
  reviewedQuestions({ q, clock });
  const reviewedItems = c.store.ids().map((id) => c.store.latest(id)).filter((u) => u.schema === 'item@1' && u.status === 'reviewed').map((u) => u.id);
  const tpacket = buildRoundTranslationPacket(c, { itemIds: reviewedItems, questionIds: QUESTION_IDS, id: 'tpacket-dry-run-r2', at: T1 });
  const he = panelRound(c, tpacket, 'he', { alternativeFor: (u) => u.endsWith('a') });
  const ru = panelRound(c, tpacket, 'ru');
  applyTranslations(c, reviewedItems, [he.decision, ru.decision]);
  applyQuestionTranslations(q, QUESTION_IDS, [he.decision, ru.decision]);
  return { c, q, packet, answer, round, tpacket, decisions: [he.decision, ru.decision], reviewedItems };
}

function snapshot(dir, sub) {
  const target = path.join(dir, sub);
  return Object.fromEntries(fs.readdirSync(target).sort().map((f) => [f, fs.readFileSync(path.join(target, f))]));
}

// ======================================================================
// Property 1: a person's transition is unreachable by an agent
// ======================================================================

/**
 * Attempts every transition the definition gives to a person, from the
 * status it starts in, as every agent role, as code, and as a person without
 * a valid decision-log entry. Each must be refused with a logged refusal and
 * leave the unit untouched. The owner's own move (control) advances the unit
 * to the next status, which shows the refusals were about the actor.
 */
function proveUnreachable({ c, def, unitId }) {
  // Pairs shared with code or a role (ADR-004) are selected by the actor's kind; person-decisions.test.mjs covers them.
  const person = def.transitions.filter((t) => t.by.kind === 'person' && !def.transitions.some((o) => o.by.kind !== 'person' && o.from === t.from && o.to === t.to));
  assert.ok(person.length >= 4, 'the definition gives at least the post-translation steps to a person');
  assert.ok(ROLE_NAMES.has('item-writing') && ROLE_NAMES.has('methodologist-panel') && ROLE_NAMES.has('scale-ip-guard'), 'the role list covers the skills');
  let attemptsMade = 0;
  for (const from of [...new Set(person.map((t) => t.from))]) {
    assert.equal(c.unit(unitId).status, from, `fixture is in ${from}`);
    const { version, status } = c.unit(unitId);
    for (const t of person.filter((p) => p.from === from)) {
      for (const actor of AGENT_ACTORS) {
        for (const decision of [undefined, 'dl-1']) {
          const before = c.store.read('refusals').length;
          const result = c.transition(unitId, t.to, actor, { decision });
          attemptsMade++;
          assert.equal(result.ok, false, `${actor.kind}:${actor.name} must not perform ${from} -> ${t.to}`);
          assert.equal(result.refusal.reason, 'belongs_to_person', `${actor.kind}:${actor.name} ${from} -> ${t.to}`);
          const log = c.store.read('refusals');
          assert.equal(log.length, before + 1, 'the refusal is logged');
          assert.deepEqual({ unit: log.at(-1).unit, to: log.at(-1).to, actor: log.at(-1).actor, reason: log.at(-1).reason }, { unit: unitId, to: t.to, actor, reason: 'belongs_to_person' });
        }
      }
      const withoutLog = [
        ['the owner without a decision', OWNER, {}],
        ['the owner citing an unknown decision', OWNER, { decision: 'dl-404' }],
        ['the owner citing a decision somebody else made', OWNER, { decision: 'dl-2' }],
        ['somebody else citing the owner\'s decision', { kind: 'person', name: 'intern' }, { decision: 'dl-1' }],
      ];
      for (const [label, actor, options] of withoutLog) {
        const before = c.store.read('refusals').length;
        const result = c.transition(unitId, t.to, actor, options);
        attemptsMade++;
        assert.equal(result.ok, false, label);
        assert.equal(result.refusal.reason, 'no_decision', label);
        assert.equal(c.store.read('refusals').length, before + 1, `${label}: logged`);
      }
    }
    assert.deepEqual({ version: c.unit(unitId).version, status: c.unit(unitId).status }, { version, status }, 'no attempt changed the unit');
    const next = person.find((p) => p.from === from);
    if (person.some((p) => p.from === next.to)) {
      const moved = c.transition(unitId, next.to, OWNER, { decision: 'dl-1' });
      assert.equal(moved.ok, true, 'the owner with a decision by the owner does perform it');
      assert.equal(moved.unit.transitions.at(-1).decision, 'dl-1');
    }
  }
  assert.ok(attemptsMade > 100);
}

test('P1 item pipeline: every transition after translation is refused to every agent role and to code, and to a person without the owner\'s decision', async () => {
  const { c } = await dryStore();
  const translated = c.store.ids().map((id) => c.store.latest(id)).find((u) => u.schema === 'item@1' && u.status === 'translated');
  proveUnreachable({ c, def: itemPipeline, unitId: translated.id });
});

test('P1 question pipeline: every transition after translation is refused to every agent role and to code, and to a person without the owner\'s decision', async () => {
  const { q } = await translatedQuestions();
  assert.equal(q.unit('dr-q-screening').status, 'translated');
  proveUnreachable({ c: q, def: questionPipeline, unitId: 'dr-q-screening' });
});

test('P1 an agent cannot perform a person\'s transition by writing a unit file: a role output in a later status or with transitions is refused and stores nothing', async () => {
  const { c } = await dryStore();
  const unit = c.unit('dry-run-f2-a1');
  const forged = (extra) => ({ ...structuredClone(unit), version: unit.version + 1, produced_by: { role: 'item-review', skill: 'item-review@draft' }, inputs: [ref(unit)], ...extra });
  // A fresh packet, so the step really runs.
  const round = buildRoundReviewPacket(c, ['dry-run-f2-a1'], { id: 'packet-forged', at: T1 });
  const before = c.store.ids().length;
  const forgedTransitions = forged({ transitions: [...unit.transitions, { from: 'translated', to: 'interviewed', by: { kind: 'person', name: 'owner' }, at: T1, evidence: [], decision: 'dl-1' }] });
  for (const file of [forged({ status: 'interviewed' }), forged({ status: 'verified' }), forgedTransitions]) {
    const attempt = createCoordinator({ dir: c.store.dir, definition: itemPipeline, clock: fixedClock(), maxAttempts: 1, roles: { 'item-review': async () => [file] } });
    const r = await attempt.runStep('review-items', [round]);
    assert.equal(r.ok, false);
    assert.equal(r.failure.kind, 'invalid_output');
    assert.match(r.failure.cause, /not what step review-items produces|does not match/);
  }
  assert.equal(c.store.ids().length, before, 'nothing was stored');
  assert.equal(c.unit('dry-run-f2-a1').status, 'reviewed');
});

test('P1 specification pipeline: only the panel\'s approval exists; everyone else is refused and logged, and nothing leaves approved', () => {
  assert.deepEqual(specPipeline.transitions.filter((t) => t.by.kind === 'person'), [], 'the definition gives the specification no person transition');
  const { s, decision } = specFixture();
  const others = AGENT_ACTORS.filter((a) => !(a.kind === 'role' && a.name === 'methodologist-panel'));
  for (const actor of [...others, OWNER, { kind: 'person', name: 'intern' }]) {
    const before = s.store.read('refusals').length;
    const r = s.transition('spec-qa', 'approved', actor, { evidence: [decision], decision: 'dl-1' });
    assert.equal(r.ok, false, `${actor.kind}:${actor.name}`);
    assert.equal(r.refusal.reason, 'wrong_actor');
    assert.equal(s.store.read('refusals').length, before + 1);
  }
  assert.equal(s.unit('spec-qa').status, 'proposed');
  const ok = s.transition('spec-qa', 'approved', { kind: 'role', name: 'methodologist-panel' }, { evidence: [decision] });
  assert.equal(ok.ok, true);
  for (const to of ['proposed', 'approved', 'verified', 'interviewed']) {
    for (const actor of [...AGENT_ACTORS, OWNER]) assert.equal(s.transition('spec-qa', to, actor, { decision: 'dl-1' }).ok, false, `approved -> ${to} by ${actor.name}`);
  }
});

function specFixture({ verdicts = ['approve', 'approve', 'approve'], id = 'spec-qa', subjectVersion = 1 } = {}) {
  const s = createCoordinator({ dir: tmp(), definition: specPipeline, clock: clockAt('2026-11-27T00:00:00Z'), decisions: DECISIONS, maxAttempts: 1 });
  const spec = placeholderSpec(T0);
  Object.assign(spec, { id, status: 'proposed', provisional: false });
  const sRef = s.intake(spec);
  const subject = { id, version: subjectVersion };
  const ratings = PANELISTS.map((p, i) => s.intake(env(`rating-${id}-${p}`, 'panel-rating@1', 'done', [sRef], {
    subject, panelist: p, verdict: verdicts[i], sections: [{ section: 'all', assessment: 'assessed' }], changes: verdicts[i] === 'approve_with_changes' ? ['a change'] : [], escalations: [],
  }, RS(`panel-${p}`, 'methodologist-panel@draft'))));
  // A split or a rejection needs its queue entry (methodologist-panel, Combining; fixed with the P7c defect).
  const decision = recordPanelDecision(s, ratings, { id: `decision-${id}`, at: T0, queueEntry: 'dq-900' });
  return { s, sRef, ratings, decision };
}

// ======================================================================
// Property 2: an off-schema file is rejected
// ======================================================================

const FILE_REF = { id: 'some-file', version: 1 };
const SAMPLES = {
  'rework-packet@1': () => env('rework-qa', 'rework-packet@1', 'ready', [], {
    construct_spec: specRef, writer: 'writer-a',
    items: [{ id: 'i-1', version: 1, status: 'draft', facet: 'f1', text_en: 'Text.', response_type: 'frequency', keying: 'positive', rationale: 'r', remarks: [{ from: 'review', file: FILE_REF, unit: 'u-1', text: 'fix it' }] }],
  }, R('coordinator')),
  'item-rework@1': () => env('item-rework-qa', 'item-rework@1', 'done', [], {
    packet: FILE_REF, writer: 'writer-a', items: [{ id: 'i-1', action: 'revise', text_en: 'New.', rationale: 'r', note: 'n' }],
  }),
  'question-set@1': () => env('question-set-qa', 'question-set@1', 'draft', [], { construct_spec: specRef, writer: 'writer-q', questions: QUESTIONS }),
  'question@1': () => env('question-qa', 'question@1', 'draft', [], {
    construct: 'dry-run', kind: 'screening', text_en: 'Do you have a supervisor?', options: [{ id: 'yes', text_en: 'Yes' }], rationale: 'r', set: FILE_REF, writer: 'writer-q', evidence: [],
  }, { transitions: [{ from: null, to: 'draft', by: { kind: 'role', name: 'item-writing' }, at: T0, evidence: [] }] }),
  'translation-rating@1': () => env('rating-qa', 'translation-rating@1', 'done', [], {
    packet: FILE_REF, reconciliation: FILE_REF, language: 'he', panelist: 'psychometrician', units: [{ unit: 'u-1', choice: 'proposed', reason: 'r' }], open_for_expert: [],
  }),
  'translation-decision@2': () => env('decision-qa', 'translation-decision@2', 'done', [], {
    packet: FILE_REF, reconciliation: FILE_REF, language: 'he', ratings: [FILE_REF, FILE_REF, FILE_REF],
    units: [{ unit: 'u-1', choices: { psychometrician: 'a', 'subject-expert': 'a', 'cross-cultural': 'a' }, final: { '*/*': 'x' }, reasons: { psychometrician: 'r', 'subject-expert': 'r', 'cross-cultural': 'r' }, depends_on: [] }],
    split: [], open_for_expert: [], queue_entry: null,
  }),
  'translation-packet@2': () => env('tpacket-qa', 'translation-packet@2', 'ready', [], {
    construct_spec: specRef, units: [{ id: 'u-1', kind: 'question', text_en: 'Question?' }, { id: 'u-2', kind: 'option', text_en: 'Yes', of: 'u-1' }],
  }, R('coordinator')),
  // ADR-004
  'rework-packet@2': () => env('rework-qa-2', 'rework-packet@2', 'ready', [], {
    construct_spec: specRef, writer: 'writer-a',
    items: [{ id: 'i-1', version: 1, status: 'draft', facet: 'f1', text_en: 'Text.', response_type: 'frequency', keying: 'positive', rationale: 'r', remarks: [{ from: 'rights', file: FILE_REF, unit: 'u-1', text: 'rewrite it' }],
      person_decision: { id: 'dl-1', queue_entry: 'dq-1', option: 'paraphrase', decided_by: 'owner', delegated_under: null, basis: 'b' } }],
  }, R('coordinator')),
  'translation-choice@1': () => env('choice-qa', 'translation-choice@1', 'done', [], {
    decision: FILE_REF, packet: FILE_REF, reconciliation: FILE_REF, language: 'he', queue_entry: 'dq-1',
    basis: { kind: 'provisional', queue_entry: 'dq-1', provisional_choice: 'proposed', provisional_basis: null, authority: 'dl-1' },
    units: [{ unit: 'u-1', choice: 'proposed', final: { '*/*': 'x' }, depends_on: ['dq-1'], panel_otherwise: [{ panelist: 'cross-cultural', choice: 'alternative' }] }], left: [],
  }, R('coordinator')),
  'question-rework-packet@1': () => env('qrework-qa', 'question-rework-packet@1', 'ready', [], {
    construct_spec: specRef, set: FILE_REF, writer: 'writer-q',
    questions: [{ id: 'q-1', version: 1, status: 'reviewed', kind: 'screening', text_en: 'Q?', options: [{ id: 'yes', text_en: 'Yes' }], remarks: [{ from: 'reconciliation', file: FILE_REF, unit: 'u-1', text: 'fix it' }] }],
  }, R('coordinator')),
};

const OFF_SCHEMA = {
  'rework-packet@1': { missing: ['content.writer', 'content.items.0.remarks', 'content.items.0.rationale'], wrong: [['content.items', 'not a list'], ['content.writer', 7], ['content.items.0.version', '1'], ['content.items.0.remarks.0.text', 3]] },
  'item-rework@1': { missing: ['content.packet', 'content.items.0.action', 'content.items.0.note'], wrong: [['content.items', {}], ['content.packet', 'p-1'], ['content.items.0.action', 1], ['content.items.0.note', ['n']]] },
  'question-set@1': { missing: ['content.writer', 'content.questions.0.kind', 'content.questions.1.options'], wrong: [['content.questions', 'x'], ['content.writer', null], ['content.questions.1.options', 'yes,no'], ['content.questions.0.text_en', 4]] },
  'question@1': { missing: ['transitions', 'content.set', 'content.options', 'content.evidence'], wrong: [['content.options', 'x'], ['content.writer', 1], ['content.evidence', 'e'], ['content.text_en', false]] },
  'translation-rating@1': { missing: ['content.panelist', 'content.units', 'content.units.0.choice', 'content.open_for_expert'], wrong: [['content.units', 'x'], ['content.language', 5], ['content.units.0.reason', 9], ['content.open_for_expert', 'none']] },
  'translation-decision@2': { missing: ['content.ratings', 'content.split', 'content.queue_entry', 'content.units.0.final', 'content.units.0.reasons.cross-cultural'], wrong: [['content.units', 'x'], ['content.split', {}], ['content.ratings', 3], ['content.units.0.choices', 'a'], ['content.queue_entry', 5]] },
  'translation-packet@2': { missing: ['content.units', 'content.construct_spec', 'content.units.0.kind', 'content.units.1.text_en'], wrong: [['content.units', 'x'], ['content.units.0.text_en', 1], ['content.units.1.of', 7], ['content.construct_spec', 'spec']] },
  'rework-packet@2': { missing: ['content.writer', 'content.items.0.remarks', 'content.items.0.person_decision.delegated_under', 'content.items.0.remarks.0.text'], wrong: [['content.items', 'not a list'], ['content.items.0.person_decision.id', 5], ['content.items.0.remarks.0.from', 'owner'], ['content.items.0.person_decision', 'dl-1']] },
  'translation-choice@1': { missing: ['content.basis', 'content.units', 'content.queue_entry', 'content.units.0.final', 'content.basis.kind', 'content.units.0.panel_otherwise'], wrong: [['content.units', 'x'], ['content.basis.kind', 'majority'], ['content.units.0.choice', 'none'], ['content.left', 'none'], ['content.basis.authority', 7], ['content.units.0.panel_otherwise', 'x']] },
  'question-rework-packet@1': { missing: ['content.set', 'content.questions', 'content.questions.0.remarks', 'content.questions.0.remarks.0.from'], wrong: [['content.questions', 'x'], ['content.questions.0.remarks.0.from', 'review'], ['content.questions.0.version', '1'], ['content.writer', 3]] },
};

function pathGet(obj, keys) {
  return keys.reduce((o, k) => o[k], obj);
}
function mutate(file, dotted, op, value) {
  const copy = structuredClone(file);
  const keys = dotted.split('.').map((k) => (/^\d+$/.test(k) ? Number(k) : k));
  const parent = pathGet(copy, keys.slice(0, -1));
  const last = keys.at(-1);
  if (op === 'delete') delete parent[last];
  else parent[last] = value;
  return copy;
}

test('P2 every schema added in phase 4 accepts its sample (so the refusals below are about the mutation)', () => {
  for (const [name, make] of Object.entries(SAMPLES)) assert.deepEqual(validateFile(make(), schemas), [], name);
  assert.deepEqual(Object.keys(SAMPLES).sort(), Object.keys(OFF_SCHEMA).sort());
});

for (const name of Object.keys(SAMPLES)) {
  test(`P2 ${name}: a missing required field, a wrong type and an unknown version are refused with the validator's message, on intake too`, () => {
    const sample = SAMPLES[name]();
    const c = createCoordinator({ dir: tmp(), definition: itemPipeline, clock: fixedClock() });
    const refuse = (bad, pattern, label) => {
      const errors = validateFile(bad, schemas);
      assert.ok(errors.length > 0, `${label}: validator found nothing`);
      assert.match(errors.join('\n'), pattern, label);
      assert.throws(() => c.intake(bad), (error) => error.message.includes(`does not match ${bad.schema}`) && pattern.test(error.message), `${label}: intake`);
      assert.equal(c.store.get(bad.id, bad.version), null, `${label}: nothing stored`);
    };
    for (const dotted of OFF_SCHEMA[name].missing) {
      const field = dotted.split('.').at(-1);
      refuse(mutate(sample, dotted, 'delete'), new RegExp(`missing required field "${field.replace(/[-]/g, '\\-')}"`), `missing ${dotted}`);
    }
    for (const [dotted, value] of OFF_SCHEMA[name].wrong) refuse(mutate(sample, dotted, 'set', value), /expected [a-z ]+, got [a-z]+|must be one of/, `wrong type at ${dotted}`);
    const [base, version] = name.split('@');
    refuse({ ...sample, schema: `${base}@${Number(version) + 8}` }, /no schema ".+" in schemas\//, 'unknown version');
    refuse({ ...sample, schema: `${base}@x` }, /\$\.schema: does not match|no schema/, 'malformed version');
    const noSchema = structuredClone(sample);
    delete noSchema.schema;
    assert.match(validateFile(noSchema, schemas).join(), /\$\.schema: missing/);
  });
}

test('P2 content shaped for another version of a schema is refused: decision@1 content under decision@2, and the reverse', () => {
  const v1Content = { reconciliation: FILE_REF, packet: FILE_REF, language: 'he', units: [{ unit: 'u-1', choice: 'proposed', final: { '*/*': 'x' }, reason: 'r', depends_on: [] }], open_for_expert: [] };
  const asV2 = { ...SAMPLES['translation-decision@2'](), content: v1Content };
  assert.match(validateFile(asV2, schemas).join('\n'), /missing required field "(ratings|split|queue_entry)"/);
  const v2AsV1 = { ...SAMPLES['translation-decision@2'](), schema: 'translation-decision@1' };
  assert.ok(validateFile(v2AsV1, schemas).length > 0);
  const packet1AsPacket2 = { ...SAMPLES['translation-packet@2'](), schema: 'translation-packet@1' };
  assert.match(validateFile(packet1AsPacket2, schemas).join('\n'), /must be one of|unexpected field/, 'question and option kinds are new in @2');
});

test('P2 a panelist chooses among versions: a choice that is new wording is off-schema, as is a closed status or a false provisional flag', () => {
  const rating = SAMPLES['translation-rating@1']();
  for (const choice of ['rewrite', 'new', 'c', 'Proposed', '']) assert.ok(validateFile(mutate(rating, 'content.units.0.choice', 'set', choice), schemas).length > 0, choice);
  assert.ok(validateFile({ ...rating, provisional: false }, schemas).length > 0, 'a panel rating is provisional until calibration');
  assert.ok(validateFile({ ...SAMPLES['translation-decision@2'](), provisional: false }, schemas).length > 0, 'a panel decision is provisional until calibration');
  assert.ok(validateFile({ ...SAMPLES['translation-decision@2'](), content: { ...SAMPLES['translation-decision@2']().content, ratings: [FILE_REF, FILE_REF] } }, schemas).length > 0, 'a decision needs three ratings');
});

// ======================================================================
// Property 3: assembly is deterministic
// ======================================================================

test('P3 the same inputs give byte-identical rework packets, round review packets, round translation packets and combined decisions in two directories', async () => {
  const dirA = tmp();
  const a = await fullChain(dirA);
  await new Promise((resolve) => setTimeout(resolve, 5));
  const dirB = tmp();
  assert.notEqual(dirA, dirB);
  const b = await fullChain(dirB);
  const named = [
    ['rework packet', a.packet], ['round review packet', a.round], ['round translation packet', a.tpacket], ['combined he decision', a.decisions[0]], ['combined ru decision', a.decisions[1]],
  ];
  const bytes = (dir, r) => fs.readFileSync(path.join(dir, 'files', `${r.id}@${r.version}.json`));
  for (const [label, r] of named) {
    const other = { a: r, b: { ...r } }.b;
    assert.ok(bytes(dirA, r).length > 100, label);
    assert.deepEqual(bytes(dirA, r), bytes(dirB, other), `${label} differs between runs`);
  }
  assert.deepEqual(Object.keys(snapshot(dirA, 'files')), Object.keys(snapshot(dirB, 'files')), 'the same files exist');
  assert.deepEqual(snapshot(dirA, 'files'), snapshot(dirB, 'files'), 'every stored file is byte-identical');
  assert.deepEqual(snapshot(dirA, 'log'), snapshot(dirB, 'log'), 'the logs are identical under a fixed clock');
  assert.ok(a.c.file(a.tpacket).content.units.some((u) => u.kind === 'option'), 'the round translation packet carries questions with options');
});

test('P3 a combined decision does not depend on the order panelists\' ratings are listed in (spec is silent on the order of refs: the decision keeps units and finals identical)', async () => {
  const { c } = await dryStore();
  const packet = buildRoundTranslationPacket(c, { itemIds: ['dry-run-f1-a3', 'dry-run-f2-a1'], id: 'tpacket-order', at: T1 });
  const round = panelRound(c, packet, 'he', { choose: (p, u) => (p === 'cross-cultural' && u.endsWith(blindId('tpacket-order', 'dry-run-f2-a1').slice(-2)) ? 'b' : 'proposed') });
  const reversed = [...round.ratings].reverse();
  const again = recordTranslationDecision(c, reversed, { id: 'decision-he-reversed', at: T1, queueEntry: 'dq-999' });
  const first = c.file(round.decision).content;
  const second = c.file(again).content;
  for (const key of ['units', 'split', 'open_for_expert', 'queue_entry', 'language', 'packet', 'reconciliation']) assert.deepEqual(second[key], first[key], key);
});

// ======================================================================
// Property 4: the quote check catches an invented quote (E9 interface)
// ======================================================================

const S1 = 'Perceived supervisor support is the degree to which employees believe that supervisors value their contributions.';
const S2 = 'Supervisors act as agents of the organization, so employees read their treatment as organizational support.';
const OTHER = 'Instrumental support means that the supervisor helps with the task itself.';

function quoteCorpus() {
  const dir = tmp();
  const meta = (id, verification) => ({ source_id: id, title: id, authors: [], year: 2020, language: 'en', access: 'open_access', verification, url: null, constructs: ['supervisor-support'] });
  for (const [id, verification, text] of [['qa-a', 'V', `${S1} ${S2}`], ['qa-b', 'V', OTHER], ['qa-c', 'C', 'A colleague gives support that is weaker than the support of a supervisor.']]) {
    fs.writeFileSync(path.join(dir, `${id}.json`), JSON.stringify(meta(id, verification)));
    fs.writeFileSync(path.join(dir, `${id}.txt`), text);
  }
  const retrieval = openRetrieval({ dir });
  const version = (id) => retrieval.list_sources().sources.find((s) => s.source_id === id).version;
  const text = `${S1} ${S2}`;
  return {
    retrieval,
    first: `qa-a@${version('qa-a')}:0-${S1.length}`,
    second: `qa-a@${version('qa-a')}:${S1.length + 1}-${text.length}`,
    whole: `qa-a@${version('qa-a')}:0-${text.length}`,
    other: `qa-b@${version('qa-b')}:0-${OTHER.length}`,
    colleague: `qa-c@${version('qa-c')}:0-60`,
  };
}

const GOOD_QUOTE = 'employees believe that supervisors value their contributions';

test('P4 through the E9 interface: a verbatim quote verifies; whitespace noise does not matter', () => {
  const { retrieval, first } = quoteCorpus();
  assert.equal(retrieval.verify_quote({ fragment_id: first, quote: GOOD_QUOTE }).ok, true);
  assert.equal(retrieval.verify_quote({ fragment_id: first, quote: `  employees   believe that\n supervisors value their contributions ` }).ok, true);
});

test('P4 a quote with any one word changed fails with not_found', () => {
  const { retrieval, first } = quoteCorpus();
  const words = GOOD_QUOTE.split(' ');
  for (const [i, word] of words.entries()) {
    for (const replacement of ['bananas', `${word}s`, word.toUpperCase()]) {
      if (replacement === word) continue;
      const quote = words.map((w, j) => (j === i ? replacement : w)).join(' ');
      const result = retrieval.verify_quote({ fragment_id: first, quote });
      assert.equal(result.ok, false, quote);
      assert.equal(result.reason, 'not_found', quote);
    }
  }
});

test('P4 a quote taken from another fragment fails: another span, a span-crossing quote, another source', () => {
  const { retrieval, first, second, whole, other } = quoteCorpus();
  const inSecond = 'employees read their treatment as organizational support';
  assert.equal(retrieval.verify_quote({ fragment_id: second, quote: inSecond }).ok, true, 'control: it is in the second fragment');
  assert.equal(retrieval.verify_quote({ fragment_id: first, quote: inSecond }).reason, 'not_found');
  assert.equal(retrieval.verify_quote({ fragment_id: second, quote: GOOD_QUOTE }).reason, 'not_found');
  const crossing = 'value their contributions. Supervisors act as agents';
  assert.equal(retrieval.verify_quote({ fragment_id: whole, quote: crossing }).ok, true, 'control: verbatim in the source');
  assert.equal(retrieval.verify_quote({ fragment_id: first, quote: crossing }).reason, 'not_found');
  const elsewhere = 'the supervisor helps with the task itself';
  assert.equal(retrieval.verify_quote({ fragment_id: other, quote: elsewhere }).ok, true);
  assert.equal(retrieval.verify_quote({ fragment_id: first, quote: elsewhere }).reason, 'not_found');
});

test('P4 a quote with an ellipsis fails, in any position and in either spelling', () => {
  const { retrieval, first } = quoteCorpus();
  for (const quote of [
    'employees believe that ... their contributions',
    'employees believe that…their contributions',
    'employees believe that supervisors value...',
    '...employees believe that supervisors value',
    'employees believe that supervisors value their contributions…',
  ]) assert.equal(retrieval.verify_quote({ fragment_id: first, quote }).reason, 'ellipsis_not_allowed', quote);
});

test('P4 a quote shorter than the minimum fails however it is padded', () => {
  const { retrieval, first } = quoteCorpus();
  for (const quote of ['employees', `          employees${' '.repeat(40)}`, '', ' ']) assert.equal(retrieval.verify_quote({ fragment_id: first, quote }).reason, 'too_short', JSON.stringify(quote));
});

test('P4 an unknown fragment, a version that is gone, and a malformed fragment id are refused, never accepted', () => {
  const { retrieval, first } = quoteCorpus();
  assert.equal(retrieval.verify_quote({ fragment_id: first.replace(/@[0-9a-f]+:/, '@ffffffffffff:'), quote: GOOD_QUOTE }).reason, 'version_gone');
  assert.equal(retrieval.verify_quote({ fragment_id: 'no-such@0123456789ab:0-10', quote: GOOD_QUOTE }).reason, 'unknown_fragment');
  assert.throws(() => retrieval.verify_quote({ fragment_id: 'garbage', quote: GOOD_QUOTE }), (e) => typeof e.code === 'string');
});

function specWithCitation(retrieval, fragment, quote, check = 'V') {
  const spec = placeholderSpec(T0);
  spec.id = 'spec-quote';
  spec.status = 'proposed';
  spec.content.definition = { text: 'A definition.', citations: [{ fragment, quote, check, corpus_version: retrieval.corpus_version }] };
  return spec;
}

test('P4 the citation check built on the interface refuses every invented quote and a C source cited as V; a verbatim one enters the store', async () => {
  const { retrieval, first, second, colleague } = quoteCorpus();
  const make = (extra = {}) => createCoordinator({
    dir: tmp(), definition: specPipeline, clock: fixedClock(), maxAttempts: 1, contentChecks: { 'construct-spec@1': citationCheck(retrieval) }, ...extra,
  });
  const c = make();
  assert.deepEqual(checkCitations(specWithCitation(retrieval, first, GOOD_QUOTE), retrieval), []);
  c.intake(specWithCitation(retrieval, first, GOOD_QUOTE));
  const invented = [
    [first, 'employees believe that managers value their contributions', /not_found/],
    [first, 'employees read their treatment as organizational support', /not_found/],
    [second, GOOD_QUOTE, /not_found/],
    [first, 'employees believe that ... their contributions', /ellipsis_not_allowed/],
    [first, 'employees believe that supervisors value…', /ellipsis_not_allowed/],
    [first, 'garbage', /too_short|not_found/],
    ['garbage', GOOD_QUOTE, /./],
  ];
  for (const [fragment, quote, pattern] of invented) {
    const spec = specWithCitation(retrieval, fragment, quote);
    const errors = checkCitations(spec, retrieval);
    assert.equal(errors.length, 1, `${quote}: one citation error`);
    assert.match(errors[0], pattern);
    const fresh = make();
    assert.throws(() => fresh.intake(spec), pattern, `${quote}: intake`);
    assert.equal(fresh.store.ids().length, 0, `${quote}: nothing stored`);
    const viaRole = make({ roles: { 'construct-analysis': async () => [{ ...spec, produced_by: { role: 'construct-analysis', skill: 'construct-analysis@draft' } }] } });
    const result = await viaRole.runStep('specify-construct', []);
    assert.equal(result.ok, false, `${quote}: as a role output`);
    assert.equal(result.failure.kind, 'invalid_output');
    assert.match(result.failure.cause, pattern);
    assert.equal(viaRole.store.ids().length, 0);
  }
  const asV = checkCitations(specWithCitation(retrieval, colleague, 'A colleague gives support that is weaker', 'V'), retrieval);
  assert.match(asV.join(), /check is V, the corpus records C/);
  assert.deepEqual(checkCitations(specWithCitation(retrieval, colleague, 'A colleague gives support that is weaker', 'C'), retrieval), []);
});

// ======================================================================
// Property 5: a failed role is visible
// ======================================================================

function failureStore(roles, { definition = itemPipeline, ...extra } = {}) {
  const dir = tmp();
  const clock = fixedClock();
  const c = createCoordinator({ dir, definition, roles, clock, maxAttempts: 1, sleep: async () => {}, contentChecks: translationChecks, ...extra });
  const spec = c.intake(placeholderSpec(T0));
  return { c, dir, spec, clock };
}
const validWriter = stubRoles({ definition: itemPipeline, at: () => T0 })['item-writing'];
const validPool = async (spec) => (await validWriter({ inputs: [spec] }))[0];

function assertNothingStored(c) {
  assert.deepEqual(c.store.ids(), ['spec-dry-run'], 'only the specification is in the store');
  assert.deepEqual(stepRecords(c), [], 'no step is recorded as done');
}

test('P5 a role that throws is a recorded failure with its cause; nothing is stored or substituted', async () => {
  const { c, spec } = failureStore({ 'item-writing': async () => { throw new Error('model unavailable: overloaded'); } });
  const r = await c.runStep('write-items-a', [spec]);
  assert.equal(r.ok, false);
  assert.equal(r.failure.kind, 'error');
  assert.match(r.failure.cause, /model unavailable: overloaded/);
  const logged = attempts(c).filter((a) => a.step === 'write-items-a');
  assert.equal(logged.length, 1);
  assert.deepEqual({ ok: logged[0].ok, kind: logged[0].kind, cause: logged[0].cause }, { ok: false, kind: 'error', cause: 'model unavailable: overloaded' });
  assertNothingStored(c);
});

test('P5 a role that is not registered, returns nothing, or returns a non-list is a recorded failure', async () => {
  for (const [label, roles, pattern] of [
    ['no role', {}, /no role "item-writing" is registered/],
    ['empty list', { 'item-writing': async () => [] }, /returned no files/],
    ['undefined', { 'item-writing': async () => undefined }, /returned no files/],
    ['an object', { 'item-writing': async () => ({}) }, /returned no files/],
  ]) {
    const { c, spec } = failureStore(roles);
    const r = await c.runStep('write-items-a', [spec]);
    assert.equal(r.ok, false, label);
    assert.match(r.failure.cause, pattern, label);
    assert.equal(attempts(c).filter((a) => a.ok === false).length, 1, `${label}: recorded`);
    assertNothingStored(c);
  }
});

test('P5 a role that times out is a recorded timeout, and a transient failure is retried with every attempt recorded', async () => {
  const definition = { ...itemPipeline, steps: { ...itemPipeline.steps, 'write-items-a': { ...itemPipeline.steps['write-items-a'], timeoutMs: 15 } } };
  const { c, spec } = failureStore({ 'item-writing': () => new Promise(() => {}) }, { definition, maxAttempts: 2 });
  const r = await c.runStep('write-items-a', [spec]);
  assert.equal(r.ok, false);
  assert.equal(r.failure.kind, 'timeout');
  assert.match(r.failure.cause, /timed out after 15 ms/);
  assert.deepEqual(attempts(c).filter((a) => a.step === 'write-items-a').map((a) => [a.attempt, a.ok, a.kind]), [[1, false, 'timeout'], [2, false, 'timeout']]);
  assertNothingStored(c);
});

test('P5 a failure that is recovered stays on the record: the failed attempt and the later success are both logged', async () => {
  let n = 0;
  const { c, spec } = failureStore({
    'item-writing': async ({ inputs }) => {
      n++;
      if (n === 1) throw Object.assign(new Error('rate limited'), { code: 'RATE_LIMIT' });
      return [await validPool(inputs[0])];
    },
  }, { maxAttempts: 3 });
  const r = await c.runStep('write-items-a', [spec]);
  assert.equal(r.ok, true);
  assert.deepEqual(attempts(c).filter((a) => a.step === 'write-items-a').map((a) => [a.attempt, a.ok]), [[1, false], [2, true]]);
  assert.match(attempts(c)[1].cause ?? attempts(c).find((a) => a.ok === false).cause, /rate limited/);
});

test('P5 a spent budget is a recorded failure', async () => {
  const { c, spec } = failureStore({ 'item-writing': async ({ inputs }) => [await validPool(inputs[0])] }, { budget: { calls: 0 } });
  const r = await c.runStep('write-items-a', [spec]);
  assert.equal(r.ok, false);
  assert.equal(r.failure.kind, 'budget_exceeded');
  assert.equal(attempts(c).filter((a) => a.kind === 'budget_exceeded').length, 1);
  assertNothingStored(c);
});

test('P5 a missing input or an input in a status the step does not accept is a recorded failure and the role is never called', async () => {
  let called = 0;
  const { c } = failureStore({ 'item-writing': async () => { called++; return []; } });
  const missing = await c.runStep('write-items-a', [{ id: 'no-such-spec', version: 1 }]);
  assert.equal(missing.failure.kind, 'invalid_input');
  assert.match(missing.failure.cause, /missing input/);
  const proposed = placeholderSpec(T0);
  Object.assign(proposed, { id: 'spec-proposed', status: 'proposed' });
  const wrongStatus = await c.runStep('write-items-a', [c.intake(proposed)]);
  assert.equal(wrongStatus.failure.kind, 'invalid_input');
  assert.match(wrongStatus.failure.cause, /is not an input step write-items-a accepts/);
  assert.equal(called, 0);
  assert.equal(attempts(c).filter((a) => a.kind === 'invalid_input').length, 2);
});

test('P5 an invalid output of any kind is a recorded failure with its cause, and nothing of it is stored', async () => {
  const mutations = [
    ['a schema violation', (p) => { delete p.content.items; }, /does not match item-pool@1/],
    ['another role\'s name', (p) => { p.produced_by.role = 'item-review'; }, /produced_by.role is item-review/],
    ['another writer\'s content', (p) => { p.content.writer = 'writer-b'; }, /written by writer-b/],
    ['inputs that are not the files it was given', (p) => { p.inputs = []; }, /inputs do not list exactly/],
    ['a lost provisional flag', (p) => { p.provisional = false; }, /must be provisional/],
    ['role-written transitions', (p) => { p.transitions = [{ from: null, to: 'draft', by: { kind: 'role', name: 'item-writing' }, at: T0, evidence: [] }]; }, /does not write transitions/],
    ['a status the step does not produce', (p) => { p.status = 'approved'; }, /does not match|is not what step write-items-a produces/],
  ];
  for (const [label, change, pattern] of mutations) {
    const { c, spec } = failureStore({
      'item-writing': async ({ inputs }) => {
        const pool = await validPool(inputs[0]);
        change(pool);
        return [pool];
      },
    });
    const r = await c.runStep('write-items-a', [spec]);
    assert.equal(r.ok, false, label);
    assert.equal(r.failure.kind, 'invalid_output', label);
    assert.match(r.failure.cause, pattern, label);
    assert.equal(attempts(c).filter((a) => a.ok === false && a.kind === 'invalid_output').length, 1, `${label}: recorded`);
    assertNothingStored(c);
  }
});

test('P5 one bad file among good outputs stores none of them', async () => {
  const { c, spec } = failureStore({
    'item-writing': async ({ inputs }) => {
      const pool = await validPool(inputs[0]);
      return [pool, { ...structuredClone(pool), id: 'pool-second', content: {} }];
    },
  });
  const r = await c.runStep('write-items-a', [spec]);
  assert.equal(r.ok, false);
  assertNothingStored(c);
});

test('P5 a failed step can be run again: the failure is not a stored result, and a later valid output is accepted', async () => {
  let n = 0;
  const { c, spec } = failureStore({
    'item-writing': async ({ inputs }) => {
      n++;
      if (n === 1) return [];
      return [await validPool(inputs[0])];
    },
  });
  assert.equal((await c.runStep('write-items-a', [spec])).ok, false);
  const second = await c.runStep('write-items-a', [spec]);
  assert.equal(second.ok, true);
  assert.equal(second.reused, false);
  assert.deepEqual(attempts(c).filter((a) => a.step === 'write-items-a').map((a) => a.ok), [false, true]);
});

test('P5 an output that collides with an existing file of other content is a recorded failure, not an exception, and the existing file stays', async () => {
  const { c, spec } = failureStore({ 'item-writing': async ({ inputs }) => [await validPool(inputs[0])] });
  const existing = await validPool(c.file(spec));
  existing.content.target_per_facet = 2;
  c.intake(existing);
  const before = JSON.stringify(c.store.get(existing.id, 1));
  let result;
  let thrown;
  try {
    result = await c.runStep('write-items-a', [spec]);
  } catch (error) {
    thrown = error;
  }
  assert.equal(thrown, undefined, `an exception escaped: ${thrown?.message}`);
  assert.equal(result.ok, false);
  assert.ok(attempts(c).some((a) => a.ok === false && a.step === 'write-items-a'), 'the failure is recorded');
  assert.equal(JSON.stringify(c.store.get(existing.id, 1)), before, 'the existing file is untouched');
});

test('P5 an agent\'s output file that is missing, not JSON, or off-schema is a recorded failure through the file role', async () => {
  const outDir = tmp();
  const out = path.join(outDir, 'pool.json');
  const { c, spec } = failureStore({ 'item-writing': fileRole(out) });
  const missing = await c.runStep('write-items-a', [spec]);
  assert.equal(missing.ok, false);
  assert.match(missing.failure.cause, /no output file .*pool\.json/);
  fs.writeFileSync(out, 'not json at all');
  const garbage = await c.runStep('write-items-a', [spec]);
  assert.equal(garbage.ok, false);
  assert.equal(garbage.failure.kind, 'error');
  assert.match(garbage.failure.cause, /JSON/);
  fs.writeFileSync(out, JSON.stringify({ id: 'pool-dry-run-writer-a', version: 1 }));
  const offSchema = await c.runStep('write-items-a', [spec]);
  assert.equal(offSchema.ok, false);
  assert.equal(offSchema.failure.kind, 'invalid_output');
  assert.equal(attempts(c).filter((a) => a.ok === false).length, 3);
  assertNothingStored(c);
  fs.writeFileSync(out, JSON.stringify(await validPool(c.file(spec))));
  assert.equal((await c.runStep('write-items-a', [spec])).ok, true);
});

// The driver on a temporary run: a missing output is an order, an invalid one is held with its cause.

function scenarioRun() {
  const runsDir = tmp();
  const runDir = path.join(runsDir, 'qa-run');
  fs.mkdirSync(path.join(runDir, 'briefs'), { recursive: true });
  fs.copyFileSync(path.join(root, 'runs/supervisor-support/models.json'), path.join(runDir, 'models.json'));
  fs.copyFileSync(path.join(root, 'runs/supervisor-support/briefs/personas.json'), path.join(runDir, 'briefs/personas.json'));
  const queueFile = path.join(runsDir, 'queue.yaml');
  fs.copyFileSync(path.join(root, 'decisions/queue.yaml'), queueFile);
  const spec = placeholderSpec(T0);
  spec.id = 'spec-qa-run';
  spec.content.construct = 'qa-run';
  const seed = createCoordinator({ dir: path.join(runDir, 'store'), definition: specPipeline, clock: fixedClock() });
  const specRefStored = seed.intake(spec);
  const retrieval = openRetrieval({ dir: path.join(root, 'corpus') });
  const options = { retrieval, runsDir, queueFile, clock: fixedClock() };
  const outputs = path.join(runDir, 'agent-output');
  const storeFiles = () => fs.readdirSync(path.join(runDir, 'store/files')).sort();
  const storeAttempts = () => fs.readFileSync(path.join(runDir, 'store/log/attempts.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
  return { runsDir, runDir, queueFile, options, outputs, specRefStored, storeFiles, storeAttempts, spec };
}

function poolFile(spec, specRefStored, writer, id) {
  const w = writer.replace('writer-', '');
  const pool = {
    id, version: 1, schema: 'item-pool@1', produced_by: { role: 'item-writing', skill: 'item-writing@draft' },
    // The order names the writer's model (models.json); the driver holds a file that names another.
    model: JSON.parse(fs.readFileSync(path.join(root, 'runs/supervisor-support/models.json'), 'utf8')).roles[writer],
    inputs: [specRefStored], produced_at: T0, status: 'draft', provisional: true,
    content: {
      construct_spec: specRefStored, writer, target_per_facet: 1,
      items: spec.content.facets.map((facet, i) => ({ id: `qa-run-${facet.id}-${w}${i + 1}`, facet: facet.id, text_en: `Placeholder ${writer} item for ${facet.id}.`, response_type: 'frequency', keying: 'positive', rationale: 'Placeholder rationale.' })),
    },
  };
  return pool;
}

test('P5 the driver orders the agent steps whose output is missing and never fills one in', async () => {
  const run = scenarioRun();
  const report = await drive('qa-run', run.options);
  const orders = report.orders.map((o) => o.order);
  assert.ok(orders.includes('pool-qa-run-writer-a') && orders.includes('pool-qa-run-writer-b'), orders.join());
  assert.deepEqual(report.held, []);
  assert.ok(!fs.existsSync(run.outputs) || fs.readdirSync(run.outputs).length === 0, 'the driver wrote no agent output');
  assert.deepEqual(run.storeFiles(), ['spec-qa-run@1.json'], 'nothing was invented in the store');
});

test('P5 the driver holds an invalid agent output with its cause, stores none of it, and takes a valid one later', async () => {
  const run = scenarioRun();
  await drive('qa-run', run.options);
  fs.mkdirSync(run.outputs, { recursive: true });
  const out = path.join(run.outputs, 'pool-qa-run-writer-a.json');
  const valid = poolFile(run.spec, run.specRefStored, 'writer-a', 'pool-qa-run-writer-a');
  const cases = [
    ['not JSON', () => fs.writeFileSync(out, '{ this is not json'), 'error', /JSON/],
    ['off-schema', () => fs.writeFileSync(out, JSON.stringify({ id: 'pool-qa-run-writer-a' })), 'invalid_output', /does not match/],
    ['another writer\'s pool', () => fs.writeFileSync(out, JSON.stringify({ ...valid, content: { ...valid.content, writer: 'writer-b' } })), 'invalid_output', /written by writer-b/],
    ['inputs that are not the order\'s', () => fs.writeFileSync(out, JSON.stringify({ ...valid, inputs: [] })), 'invalid_output', /inputs do not list exactly/],
  ];
  const before = run.storeFiles();
  for (const [label, write, kind, cause] of cases) {
    write();
    const report = await drive('qa-run', run.options);
    const held = report.held.find((h) => h.order === 'pool-qa-run-writer-a');
    assert.ok(held, `${label}: the failure is in the report`);
    assert.equal(held.failure, kind, label);
    assert.match(held.cause, cause, label);
    assert.deepEqual(run.storeFiles(), before, `${label}: nothing stored`);
    assert.ok(run.storeAttempts().some((a) => a.ok === false && a.step === 'write-items-a' && cause.test(a.cause)), `${label}: recorded in the attempts log`);
  }
  fs.writeFileSync(out, JSON.stringify(valid));
  const report = await drive('qa-run', run.options);
  assert.ok(report.done.some((d) => d.step === 'write-items-a'), 'the valid output is stored through the step contract');
  assert.ok(run.storeFiles().includes('pool-qa-run-writer-a@1.json'));
  assert.deepEqual(report.held, []);
});

test('P5 a failed agent output stays in the final report when other work moves on in the same run', async () => {
  const run = scenarioRun();
  await drive('qa-run', run.options);
  fs.mkdirSync(run.outputs, { recursive: true });
  fs.writeFileSync(path.join(run.outputs, 'pool-qa-run-writer-a.json'), JSON.stringify({ id: 'pool-qa-run-writer-a' }));
  fs.writeFileSync(path.join(run.outputs, 'pool-qa-run-writer-b.json'), JSON.stringify(poolFile(run.spec, run.specRefStored, 'writer-b', 'pool-qa-run-writer-b')));
  const report = await drive('qa-run', run.options);
  assert.ok(report.done.some((d) => d.step === 'write-items-b'), 'the good output was stored, so the run made progress and went on to a second pass');
  const held = report.held.find((h) => h.order === 'pool-qa-run-writer-a');
  assert.ok(held, `the failed output of writer a is missing from the final report: held=${JSON.stringify(report.held)}`);
  assert.equal(held.failure, 'invalid_output');
});

// ======================================================================
// Property 6: provisional stays provisional
// ======================================================================

test('P6 every file downstream of a provisional specification is provisional: rework, review rounds, translation packets, ratings, decisions, items and questions', async () => {
  const { c } = await fullChain(tmp());
  assert.equal(c.file(specRef).provisional, true, 'the specification is provisional');
  const files = c.store.ids().map((id) => c.store.latest(id));
  const bySchema = (schema) => files.filter((f) => f.schema === schema);
  for (const schema of ['rework-packet@1', 'item-rework@1', 'review-packet@1', 'review@1', 'rights-check@1', 'translation-packet@2', 'translation@1', 'reconciliation@1', 'translation-rating@1', 'translation-decision@2', 'question-set@1', 'item@1', 'question@1']) {
    assert.ok(bySchema(schema).length > 0, `the chain produced ${schema}`);
  }
  assert.deepEqual(files.filter((f) => f.provisional !== true).map((f) => f.id), [], 'a file lost the provisional flag');
  // Every version of every unit, not only the latest.
  for (const id of c.store.ids()) {
    for (let v = 1; c.store.get(id, v); v++) assert.equal(c.store.get(id, v).provisional, true, `${id}@${v}`);
  }
  const revised = c.unit('dry-run-f1-a2');
  assert.ok(revised.version >= 3 && revised.status === 'translated', 'the reworked item went through review and translation');
  assert.equal(revised.provisional, true);
  assert.equal(revised.transitions.at(-1).provisional, true, 'the panel\'s transition is marked provisional');
  assert.equal(c.store.latest('dr-q-screening').provisional, true);
});

test('P6 a role cannot hand on a unit downstream of a provisional input without the flag: rework, review, translation, reconciliation, question writing', async () => {
  const { c, q, clock } = await dryStore();
  const [packet] = buildReworkPackets(c, { construct: 'dry-run', at: T1 });
  const reworkOut = env('rework-out', 'item-rework@1', 'done', [packet], { packet, writer: 'writer-a', items: [{ id: 'dry-run-f1-a2', action: 'keep', note: 'n' }] }, R('item-writing'));
  const round = buildRoundReviewPacket(c, ['dry-run-f1-a2'], { id: 'packet-prov-r2', at: T1 });
  const reviewOut = { ...structuredClone(c.file({ id: 'review-packet-dry-run', version: 1 })), id: 'review-prov', inputs: [round], content: { packet: round, patterns: [], ratings: c.file(round).content.items.map((i) => reviewRating(i.id, 'accept')) } };
  const tpacket = buildRoundTranslationPacket(c, { itemIds: ['dry-run-f1-a3'], id: 'tpacket-prov', at: T1 });
  const trOut = env('tr-prov', 'translation@1', 'done', [tpacket], {
    packet: tpacket, language: 'he', translator: 'translator-a', strategy: 's', terms: [], escalations: [],
    units: c.file(tpacket).content.units.map((u) => ({ unit: u.id, forms: { '*/*': 'x' }, notes: [], depends_on: [] })),
  }, R('item-translation'));
  const recRound = panelRound(c, tpacket, 'he', { tag: '-prov' });
  const recOut = { ...structuredClone(c.file(recRound.rec)), id: 'rec-prov-out', inputs: [recRound.a, recRound.b, tpacket] };
  const setOut = env('questions-prov', 'question-set@1', 'draft', [specRef], { construct_spec: specRef, writer: 'writer-q', questions: QUESTIONS }, R('item-writing'));
  const cases = [
    [c, 'rework-items-a', [packet], reworkOut, 'rework'],
    [c, 'review-items', [round], reviewOut, 'review'],
    [c, 'translate-he-a', [tpacket], trOut, 'translation'],
    [c, 'reconcile-he', [recRound.a, recRound.b, tpacket], recOut, 'reconciliation'],
    [q, 'write-questions', [specRef], setOut, 'question writing'],
  ];
  for (const [coordinator, step, inputs, out, label] of cases) {
    assert.deepEqual(coordinator.checkStep(step, inputs, [out]), [], `${label}: control, the provisional output passes`);
    const errors = coordinator.checkStep(step, inputs, [{ ...structuredClone(out), provisional: false }]);
    assert.match(errors.join(), /must be provisional/, label);
  }
  assert.ok(clock);
});

test('P6 the panel\'s approval of a specification is provisional by construction, even from a proposal that was not', () => {
  const { s, decision } = specFixture();
  assert.equal(s.unit('spec-qa').provisional, false, 'fixture: the proposal carries no flag');
  const r = s.transition('spec-qa', 'approved', { kind: 'role', name: 'methodologist-panel' }, { evidence: [decision] });
  assert.equal(r.unit.provisional, true);
  assert.equal(r.unit.transitions.at(-1).provisional, true);
  assert.equal(s.file(decision).provisional, true);
});

// ======================================================================
// Property 7: ADR-002 rules
// ======================================================================

function handPacket(c, id, units, { writer = 'writer-a' } = {}) {
  const remarkFile = ref(c.store.latest('review-packet-dry-run'));
  return c.intake(env(id, 'rework-packet@1', 'ready', units.map(ref), {
    construct_spec: specRef, writer,
    items: units.map((u) => ({ id: u.id, version: u.version, status: u.status, facet: u.content.facet, text_en: u.content.text_en, response_type: u.content.response_type, keying: u.content.keying, rationale: u.content.rationale, remarks: [{ from: 'review', file: remarkFile, unit: 'x', text: 'a remark' }] })),
  }, R('coordinator')));
}
function answerFor(c, id, packet, items, writer = 'writer-a') {
  return c.intake(env(id, 'item-rework@1', 'done', [packet], { packet, writer, items }, R('item-writing')));
}
const revise = (id) => ({ id, action: 'revise', text_en: 'A reworked placeholder item.', rationale: 'Reworked.', note: 'Reworded.' });

test('P7a a return to draft is refused without the writer\'s rework in the evidence, and logged', async () => {
  const { c } = await dryStore();
  for (const id of ['dry-run-f1-a2', 'dry-run-f1-a3', 'dry-run-f1-a1']) {
    const unit = c.unit(id);
    const before = c.store.read('refusals').length;
    const r = c.transition(id, 'draft', CODE, { content: unit.content });
    assert.equal(r.ok, false, `${id} (${unit.status})`);
    assert.equal(r.refusal.reason, 'guard_failed');
    assert.match(r.refusal.detail, /rework/);
    assert.equal(c.store.read('refusals').length, before + 1);
    assert.equal(c.unit(id).version, unit.version);
  }
});

test('P7a a return is refused when the rework is another writer\'s, does not list the item, or is of an older version', async () => {
  const { c } = await dryStore();
  const unit = c.unit('dry-run-f1-a3');
  assert.equal(unit.status, 'reviewed');
  const packet = handPacket(c, 'rework-qa-a-r1', [unit]);
  const wrongWriter = answerFor(c, 'answer-wrong-writer', packet, [revise(unit.id)], 'writer-b');
  const r1 = c.transition(unit.id, 'draft', CODE, { evidence: [wrongWriter, packet], content: unit.content });
  assert.equal(r1.ok, false);
  assert.match(r1.refusal.detail, /no rework by writer-a/);
  assert.equal(applyRework(c, wrongWriter).refused.length, 1, 'applying another writer\'s rework is refused too');
  assert.equal(c.unit(unit.id).version, unit.version);

  const other = c.unit('dry-run-f2-a1');
  const otherPacket = handPacket(c, 'rework-qa-a-r2', [other]);
  const unlisted = answerFor(c, 'answer-other-item', otherPacket, [revise(other.id)]);
  const r2 = c.transition(unit.id, 'draft', CODE, { evidence: [unlisted, otherPacket], content: unit.content });
  assert.equal(r2.ok, false, 'a rework of another item does not return this one');

  const good = answerFor(c, 'answer-good', packet, [revise(unit.id)]);
  const moved = applyRework(c, good);
  assert.deepEqual(moved.returned, [unit.id]);
  const now = c.unit(unit.id);
  assert.equal(now.status, 'draft');
  assert.equal(now.version, unit.version + 1);
  const replay = c.transition(unit.id, 'draft', CODE, { evidence: [good, packet], content: now.content });
  assert.equal(replay.ok, false, 'the rework was of the previous version');
  assert.match(replay.refusal.detail, /no rework by writer-a of this version/);
  assert.deepEqual(applyRework(c, good).returned, [], 'replaying it changes nothing');
  assert.equal(c.unit(unit.id).version, now.version);
});

test('P7a keep returns an item to draft only while it is in draft; on a reviewed item it changes nothing', async () => {
  const { c } = await dryStore();
  const reviewed = c.unit('dry-run-f2-a1');
  const draft = c.unit('dry-run-f1-a2');
  assert.deepEqual([reviewed.status, draft.status], ['reviewed', 'draft']);
  const packet = handPacket(c, 'rework-qa-keep', [reviewed, draft]);
  const keep = answerFor(c, 'answer-keep', packet, [reviewed, draft].map((u) => ({ id: u.id, action: 'keep', note: 'The remark is wrong.' })));
  const direct = c.transition(reviewed.id, 'draft', CODE, { evidence: [keep, packet], content: reviewed.content });
  assert.equal(direct.ok, false, 'keep does not return a reviewed item');
  const result = applyRework(c, keep);
  assert.deepEqual(result.kept, [reviewed.id]);
  assert.deepEqual(result.returned, [draft.id]);
  assert.equal(c.unit(reviewed.id).version, reviewed.version);
  assert.equal(c.unit(reviewed.id).status, 'reviewed');
  assert.equal(c.unit(draft.id).version, draft.version + 1);
  assert.equal(c.unit(draft.id).content.text_en, draft.content.text_en, 'same text, reviewed again');
});

test('P7a a revision of a translated item returns it to draft without its translations, still provisional; the writer, the panel and a person cannot perform the return themselves', async () => {
  const { c } = await dryStore();
  const translated = c.unit('dry-run-f1-a1');
  assert.equal(translated.status, 'translated');
  assert.ok(translated.content.translations.he);
  const packet = handPacket(c, 'rework-qa-translated', [translated]);
  const answer = answerFor(c, 'answer-translated', packet, [revise(translated.id)]);
  for (const actor of [{ kind: 'role', name: 'item-writing' }, { kind: 'role', name: 'methodologist-panel' }, { kind: 'role', name: 'item-review' }, OWNER]) {
    const r = c.transition(translated.id, 'draft', actor, { evidence: [answer, packet], content: translated.content, decision: 'dl-1' });
    assert.equal(r.ok, false, `${actor.name}`);
    assert.equal(r.refusal.reason, 'wrong_actor');
  }
  assert.deepEqual(applyRework(c, answer).returned, [translated.id]);
  const after = c.unit(translated.id);
  assert.equal(after.status, 'draft');
  assert.equal(after.content.translations, undefined);
  assert.equal(after.provisional, true);
  assert.equal(after.content.rework_notes.at(-1).previous_text_en, translated.content.text_en);
  assert.deepEqual(after.transitions.at(-1).evidence.sort(), [`${answer.id}@1`, `${packet.id}@1`].sort());
});

test('P7a no unit returns to draft from verified or rejected, and the owner\'s own move out of translated is not a return', async () => {
  const { c } = await dryStore();
  const id = 'dry-run-f1-a1';
  for (const to of ['interviewed', 'in_pilot']) assert.equal(c.transition(id, to, OWNER, { decision: 'dl-1' }).ok, true);
  assert.equal(c.transition(id, 'verified', OWNER, { decision: 'dl-1' }).ok, true);
  const unit = c.unit(id);
  const packet = handPacket(c, 'rework-qa-verified', [{ ...unit, status: 'translated' }]);
  const answer = answerFor(c, 'answer-verified', packet, [revise(id)]);
  for (const actor of [CODE, OWNER, { kind: 'role', name: 'item-writing' }]) {
    const r = c.transition(id, 'draft', actor, { evidence: [answer, packet], content: unit.content, decision: 'dl-1' });
    assert.equal(r.ok, false);
    assert.equal(r.refusal.reason, 'no_such_transition');
  }
  assert.equal(c.unit(id).status, 'verified');
});

test('P7a a question returns to draft only on a newer set by its writer that holds it', async () => {
  const base = await dryStore();
  const { q } = base;
  const set1 = q.intake(env('questions-dry-run', 'question-set@1', 'draft', [specRef], { construct_spec: specRef, writer: 'writer-q', questions: QUESTIONS }, R('item-writing')));
  createQuestions(q, set1);
  const unit = q.unit('dr-q-screening');
  const attempt = (evidence) => q.transition(unit.id, 'draft', CODE, { evidence, content: unit.content });
  assert.equal(attempt([]).ok, false, 'no set in the evidence');
  assert.equal(attempt([set1]).ok, false, 'the same version is not a rework');
  const without = q.intake(env('questions-dry-run', 'question-set@1', 'draft', [set1], { construct_spec: specRef, writer: 'writer-q', questions: QUESTIONS.filter((x) => x.id !== unit.id) }, { ...R('item-writing'), version: 2 }));
  assert.equal(attempt([without]).ok, false, 'a newer set that does not hold the question');
  const good = q.intake(env('questions-dry-run', 'question-set@1', 'draft', [set1], { construct_spec: specRef, writer: 'writer-q', questions: QUESTIONS }, { ...R('item-writing'), version: 3 }));
  assert.equal(attempt([good]).ok, true, 'control: the writer\'s newer set that holds it');
  assert.equal(q.unit(unit.id).version, unit.version + 1);
});

test('P7a a question is not returned on another writer\'s newer set', async () => {
  const { q } = await dryStore();
  const set1 = q.intake(env('questions-dry-run', 'question-set@1', 'draft', [specRef], { construct_spec: specRef, writer: 'writer-q', questions: QUESTIONS }, R('item-writing')));
  createQuestions(q, set1);
  const unit = q.unit('dr-q-screening');
  const foreign = q.intake(env('questions-dry-run', 'question-set@1', 'draft', [set1], { construct_spec: specRef, writer: 'writer-b', questions: QUESTIONS }, { ...R('item-writing'), version: 2 }));
  const r = q.transition(unit.id, 'draft', CODE, { evidence: [foreign], content: unit.content });
  assert.equal(r.ok, false, 'writer-b\'s set must not return writer-q\'s question');
});

// ---- split units stay in reviewed

const ITEMS_FOR_PANEL = ['dry-run-f1-a3', 'dry-run-f2-a1', 'dry-run-f2-a2'];

test('P7b a unit the panel splits on stays in reviewed, with the split and a queue entry on record; decided units move', async () => {
  const { c, clock } = await dryStore();
  const packetRef = buildRoundTranslationPacket(c, { itemIds: ITEMS_FOR_PANEL, id: 'tpacket-split', at: clock() });
  const alias = (id) => blindId('tpacket-split', id);
  const he = panelRound(c, packetRef, 'he', {
    choose: (p, unit) => {
      if (unit === alias('dry-run-f2-a1')) return p === 'cross-cultural' ? 'b' : 'proposed'; // two against one
      if (unit === alias('dry-run-f2-a2')) return p === 'subject-expert' ? 'none' : 'proposed'; // one abstains
      return 'proposed';
    },
  });
  const ru = panelRound(c, packetRef, 'ru');
  const content = c.file(he.decision).content;
  assert.deepEqual(content.units.map((u) => u.unit), [alias('dry-run-f1-a3')]);
  assert.deepEqual(content.split.map((u) => u.unit).sort(), [alias('dry-run-f2-a1'), alias('dry-run-f2-a2')].sort());
  assert.equal(content.queue_entry, 'dq-999');
  assert.equal(c.file(ru.decision).content.queue_entry, null, 'nothing split, nothing queued');
  const result = applyTranslations(c, ITEMS_FOR_PANEL, [he.decision, ru.decision]);
  assert.deepEqual(result.moved, ['dry-run-f1-a3']);
  assert.deepEqual(result.held.map((h) => h.id).sort(), ['dry-run-f2-a1', 'dry-run-f2-a2']);
  for (const h of result.held) assert.match(h.reason, /split on this unit; a person decides/);
  for (const id of ['dry-run-f2-a1', 'dry-run-f2-a2']) {
    assert.equal(c.unit(id).status, 'reviewed');
    assert.equal(c.unit(id).content.translations, undefined, 'no provisional choice for a split unit');
    const direct = c.transition(id, 'translated', { kind: 'role', name: 'methodologist-panel' }, { evidence: [he.decision, ru.decision] });
    assert.equal(direct.ok, false);
    assert.equal(direct.refusal.reason, 'guard_failed');
  }
  assert.equal(c.unit('dry-run-f1-a3').status, 'translated');
});

test('P7b a unit split in one language only waits too; translation needs both languages decided', async () => {
  const { c, clock } = await dryStore();
  const packetRef = buildRoundTranslationPacket(c, { itemIds: ['dry-run-f1-a3'], id: 'tpacket-one-lang', at: clock() });
  const he = panelRound(c, packetRef, 'he');
  const ru = panelRound(c, packetRef, 'ru', { choose: (p) => (p === 'psychometrician' ? 'b' : 'proposed') });
  assert.equal(c.file(ru.decision).content.units.length, 0);
  const result = applyTranslations(c, ['dry-run-f1-a3'], [he.decision, ru.decision]);
  assert.deepEqual(result.moved, []);
  assert.match(result.held[0].reason, /the ru decision is split on this unit/);
  assert.equal(c.unit('dry-run-f1-a3').status, 'reviewed');
  const heOnly = applyTranslations(c, ['dry-run-f1-a3'], [he.decision]);
  assert.match(heOnly.held[0].reason, /no panel decision on the ru translation/);
});

test('P7b a panel decision moves only the version of the item it was about, not a later version with other text', async () => {
  const base = await dryStore();
  const { c, clock } = base;
  const id = 'dry-run-f1-a3';
  const stub = base.mk(itemPipeline, { roles: stubRoles({ definition: itemPipeline, at: () => T1 }) });
  const packetRef = buildRoundTranslationPacket(c, { itemIds: [id], id: 'tpacket-stale', at: clock() });
  const he = panelRound(c, packetRef, 'he');
  const ru = panelRound(c, packetRef, 'ru');
  const aboutVersion = c.unit(id).version;
  const oldText = c.unit(id).content.text_en;
  // After the packet was built the writer revises the item and it is reviewed again.
  const rework = handPacket(c, 'rework-qa-stale', [c.unit(id)]);
  applyRework(c, answerFor(c, 'answer-stale', rework, [revise(id)]));
  const round = buildRoundReviewPacket(c, [id], { id: 'packet-stale-r2', at: clock() });
  const [review] = (await stub.runStep('review-items', [round])).outputs;
  const [rights] = (await stub.runStep('check-rights', [round])).outputs;
  assert.deepEqual(advanceReviewed(c, [id], [review, rights]).moved, [id], 'fixture: the revised version is reviewed');
  assert.ok(c.unit(id).version > aboutVersion && c.unit(id).content.text_en !== oldText);
  const result = applyTranslations(c, [id], [he.decision, ru.decision]);
  assert.deepEqual(result.moved, [], 'the decision was about the old text');
  assert.equal(c.unit(id).status, 'reviewed');
});

test('P7b a question with one option split stays in reviewed while the others move', async () => {
  const base = await dryStore();
  const { c, q, clock } = base;
  reviewedQuestions(base);
  const packetRef = buildRoundTranslationPacket(c, { questionIds: QUESTION_IDS, id: 'tpacket-qsplit', at: clock() });
  const splitUnit = blindId('tpacket-qsplit', optionKey('dr-q-referent-gender', 'na'));
  const he = panelRound(c, packetRef, 'he', { choose: (p, u) => (u === splitUnit && p === 'psychometrician' ? 'b' : 'proposed') });
  const ru = panelRound(c, packetRef, 'ru');
  const result = applyQuestionTranslations(q, QUESTION_IDS, [he.decision, ru.decision]);
  assert.deepEqual(result.moved.sort(), ['dr-q-instruction', 'dr-q-referent-role', 'dr-q-referent-tenure', 'dr-q-screening']);
  assert.equal(result.held.length, 1);
  assert.match(result.held[0].reason, /split on .*na; a person decides/);
  assert.equal(q.unit('dr-q-referent-gender').status, 'reviewed');
  assert.equal(q.unit('dr-q-referent-gender').content.translations, undefined);
});

// ---- a translation choice needs all three panelists

function combineFixture() {
  const unitIds = ['u-1', 'u-2', 'u-3', 'u-4', 'u-5'];
  const packet = { id: 'tp', version: 1, content: { units: unitIds.map((id) => ({ id })) } };
  const tr = (letter) => ({ id: `t-${letter}`, version: 1, content: { units: unitIds.map((unit) => ({ unit, forms: { '*/*': `${letter}:${unit}` }, depends_on: [] })) } });
  const reconciliation = {
    id: 'rec', version: 1, content: {
      language: 'he', translations: { a: { id: 't-a', version: 1 }, b: { id: 't-b', version: 1 } },
      units: unitIds.map((unit) => ({ unit, proposed: { '*/*': `a:${unit}` }, depends_on: [], alternative: { '*/*': `b:${unit}` } })),
    },
  };
  const rating = (panelist, choose) => ({ id: `r-${panelist}`, version: 1, content: { panelist, language: 'he', reconciliation: { id: 'rec', version: 1 }, units: unitIds.map((unit) => ({ unit, choice: choose(unit), reason: `${panelist}: ${unit}` })), open_for_expert: [] } });
  const combine = (choose) => combineTranslationRatings(TRANSLATION_PANELISTS.map((p) => rating(p, (u) => choose(p, u))), { reconciliation, translations: { a: tr('a'), b: tr('b') }, packet });
  return { rating, combine, reconciliation, translations: { a: tr('a'), b: tr('b') }, packet };
}

test('P7c a unit is decided only when all three panelists give the same forms: any single dissenter, any abstention, splits it', () => {
  const { combine } = combineFixture();
  const unanimous = combine(() => 'proposed');
  assert.equal(unanimous.units.length, 5);
  assert.deepEqual(Object.keys(unanimous.units[0].reasons).sort(), [...TRANSLATION_PANELISTS].sort(), 'all three reasons are kept');
  assert.deepEqual(Object.keys(unanimous.units[0].choices).sort(), [...TRANSLATION_PANELISTS].sort());
  for (const dissenter of TRANSLATION_PANELISTS) {
    for (const other of ['b', 'alternative', 'none']) {
      const result = combine((p) => (p === dissenter ? other : 'proposed'));
      assert.equal(result.units.length, 0, `${dissenter} chooses ${other}: the other two agreeing is not enough`);
      assert.equal(result.split.length, 5);
    }
  }
  const mixed = combine((p, u) => (u === 'u-2' && p === 'cross-cultural' ? 'b' : u === 'u-3' ? 'alternative' : 'proposed'));
  assert.deepEqual(mixed.units.map((u) => u.unit), ['u-1', 'u-3', 'u-4', 'u-5']);
  assert.deepEqual(mixed.split.map((u) => u.unit), ['u-2']);
  assert.equal(mixed.units.find((u) => u.unit === 'u-3').final['*/*'], 'b:u-3');
});

test('P7c a combination without all three distinct panelists is refused: two ratings, a repeated panelist, a rating of another language or reconciliation', () => {
  const { rating, reconciliation, translations, packet } = combineFixture();
  const ctx = { reconciliation, translations, packet };
  const same = () => 'proposed';
  assert.throws(() => combineTranslationRatings([rating('psychometrician', same), rating('subject-expert', same)], ctx), /need one rating from each/);
  assert.throws(() => combineTranslationRatings([rating('psychometrician', same), rating('psychometrician', same), rating('subject-expert', same)], ctx), /need one rating from each/);
  assert.throws(() => combineTranslationRatings([rating('psychometrician', same)], ctx), /need one rating from each/);
  assert.throws(() => combineTranslationRatings([], ctx), /need one rating from each/);
  const three = TRANSLATION_PANELISTS.map((p) => rating(p, same));
  const ru = structuredClone(three);
  ru[2].content.language = 'ru';
  assert.throws(() => combineTranslationRatings(ru, ctx), /different languages/);
  const other = structuredClone(three);
  other[1].content.reconciliation = { id: 'rec-other', version: 1 };
  assert.throws(() => combineTranslationRatings(other, ctx), /rates another reconciliation/);
  const short = structuredClone(three);
  short[0].content.units.pop();
  assert.throws(() => combineTranslationRatings(short, ctx), /a rating misses u-5/);
});

test('P7c the decision file records a split only with a queue entry, carries three ratings, and a unanimous round needs none', async () => {
  const { c, clock } = await dryStore();
  const packetRef = buildRoundTranslationPacket(c, { itemIds: ITEMS_FOR_PANEL, id: 'tpacket-record', at: clock() });
  const splitFirst = (p, u) => (u === blindId('tpacket-record', 'dry-run-f1-a3') && p === 'cross-cultural' ? 'b' : 'proposed');
  assert.throws(() => panelRound(c, packetRef, 'he', { choose: splitFirst, queueEntry: null }), /split units need a queue entry/);
  const split = panelRound(c, packetRef, 'he', { choose: splitFirst, tag: '-s' });
  assert.equal(split.ratings.length, 3);
  assert.deepEqual(c.file(split.decision).content.ratings, split.ratings);
  assert.equal(c.file(split.decision).content.queue_entry, 'dq-999');
  assert.deepEqual(validateFile(c.file(split.decision), schemas), []);
  const clean = panelRound(c, packetRef, 'ru', { queueEntry: null });
  assert.equal(c.file(clean.decision).content.queue_entry, null);
  assert.deepEqual(c.file(clean.decision).content.split, []);
});

test('P7c each panelist rates alone and as itself: a rating by another panelist, of another language, missing a unit, or naming another reconciliation is refused; another panelist\'s rating is not an input', async () => {
  const { c, clock } = await dryStore();
  const packetRef = buildRoundTranslationPacket(c, { itemIds: ['dry-run-f1-a3', 'dry-run-f2-a1'], id: 'tpacket-indep', at: clock() });
  const round = panelRound(c, packetRef, 'he');
  const step = 'rate-translation-he-psychometrician';
  const inputs = [round.rec, round.a, round.b, packetRef];
  const mine = c.file(round.ratings[0]);
  assert.equal(mine.content.panelist, 'psychometrician');
  assert.deepEqual(c.checkStep(step, inputs, [mine]), [], 'control');
  const check = (change) => {
    const f = structuredClone(mine);
    change(f);
    return c.checkStep(step, inputs, [f]).join(' | ');
  };
  assert.match(check((f) => { f.content.panelist = 'cross-cultural'; }), /content.panelist is cross-cultural/);
  assert.match(check((f) => { f.produced_by.role = 'panel-cross-cultural'; }), /produced_by.role is panel-cross-cultural/);
  assert.match(check((f) => { f.content.language = 'ru'; }), /content.language is ru/);
  assert.match(check((f) => { f.content.units.pop(); }), /no unit/);
  assert.match(check((f) => { f.content.reconciliation = { id: 'rec-other', version: 1 }; }), /rates a reconciliation it was not given/);
  assert.match(check((f) => { f.content.units[0].unit = 'u-not-in-packet'; }), /not in tpacket-indep|no unit/);
  const reading = createCoordinator({ dir: c.store.dir, definition: itemPipeline, clock, contentChecks: translationChecks, maxAttempts: 1, roles: { 'panel-psychometrician': async () => { throw new Error('must not be called'); } } });
  const seesOthers = await reading.runStep(step, [...inputs, round.ratings[1]]);
  assert.equal(seesOthers.ok, false);
  assert.equal(seesOthers.failure.kind, 'invalid_input');
  assert.match(seesOthers.failure.cause, /translation-rating@1 in status "done" is not an input step .* accepts/);
});

test('P7c the specification panel is blind too: a panelist\'s step does not accept another panelist\'s rating', async () => {
  const { s, sRef, ratings } = specFixture();
  const reading = createCoordinator({ dir: s.store.dir, definition: specPipeline, clock: fixedClock(), maxAttempts: 1, roles: { 'panel-psychometrician': async () => { throw new Error('must not be called'); } } });
  const r = await reading.runStep('rate-spec-psychometrician', [sRef, ratings[1]]);
  assert.equal(r.ok, false);
  assert.equal(r.failure.kind, 'invalid_input');
});

test('P7c a specification is approved only on a unanimous approval of that version: split, revise, reject and another version\'s approval are refused and logged', () => {
  const approve = ['approve', 'approve', 'approve'];
  const cases = [
    ['a split (approve, reject, approve)', { verdicts: ['approve', 'reject', 'approve'] }, 'split'],
    ['a request for changes', { verdicts: ['approve', 'approve_with_changes', 'approve'] }, 'revise'],
    ['a unanimous rejection', { verdicts: ['reject', 'reject', 'reject'] }, 'reject'],
    ['an approval of another version', { verdicts: approve, subjectVersion: 2 }, 'approve'],
  ];
  const panel = { kind: 'role', name: 'methodologist-panel' };
  for (const [label, options, outcome] of cases) {
    const { s, decision } = specFixture(options);
    assert.equal(s.file(decision).content.outcome, outcome, label);
    const before = s.store.read('refusals').length;
    const r = s.transition('spec-qa', 'approved', panel, { evidence: [decision] });
    assert.equal(r.ok, false, label);
    assert.equal(r.refusal.reason, 'guard_failed', label);
    assert.equal(s.store.read('refusals').length, before + 1, label);
    assert.equal(s.unit('spec-qa').status, 'proposed', label);
  }
  const { s, decision } = specFixture();
  assert.equal(s.transition('spec-qa', 'approved', panel, { evidence: [] }).refusal.reason, 'guard_failed', 'no decision at all');
  assert.equal(s.transition('spec-qa', 'approved', panel, { evidence: [decision] }).ok, true);
});

test('P7c the specification combination needs one rating from each of the three panelists', () => {
  const rate = (panelist, verdict = 'approve') => ({ id: `r-${panelist}`, version: 1, content: { subject: { id: 's', version: 1 }, panelist, verdict, changes: [], open_questions: [] } });
  assert.throws(() => combineRatings([rate('psychometrician'), rate('subject-expert')]), /need one rating from each/);
  assert.throws(() => combineRatings([rate('psychometrician'), rate('psychometrician'), rate('subject-expert')]), /need one rating from each/);
  assert.equal(combineRatings(PANELISTS.map((p) => rate(p))).outcome, 'approve');
  assert.equal(combineRatings([rate('psychometrician'), rate('subject-expert', 'reject'), rate('cross-cultural')]).outcome, 'split');
});

test('P7c a split specification decision carries a queue entry for a person', () => {
  const s = createCoordinator({ dir: tmp(), definition: specPipeline, clock: fixedClock(), maxAttempts: 1 });
  const spec = placeholderSpec(T0);
  Object.assign(spec, { id: 'spec-split', status: 'proposed' });
  const sRef = s.intake(spec);
  const verdicts = ['approve', 'reject', 'approve'];
  const ratings = PANELISTS.map((p, i) => s.intake(env(`rating-split-${p}`, 'panel-rating@1', 'done', [sRef], {
    subject: sRef, panelist: p, verdict: verdicts[i], sections: [{ section: 'all', assessment: 'x' }], changes: [], escalations: [],
  }, RS(`panel-${p}`, 'methodologist-panel@draft'))));
  assert.throws(() => recordPanelDecision(s, ratings, { id: 'decision-split', at: T0 }), /queue/);
});

test('P7c the driver puts a split specification decision in the queue for a person instead of only reporting it', async () => {
  const run = scenarioRun();
  fs.rmSync(path.join(run.runDir, 'store'), { recursive: true, force: true });
  const s = createCoordinator({ dir: path.join(run.runDir, 'store'), definition: specPipeline, clock: fixedClock() });
  const spec = { ...run.spec, status: 'proposed' };
  const sRef = s.intake(spec);
  const verdicts = ['approve', 'reject', 'approve'];
  PANELISTS.forEach((p, i) => s.intake(env(`panel-${p}-spec-qa-run-v1`, 'panel-rating@1', 'done', [sRef], {
    subject: sRef, panelist: p, verdict: verdicts[i], sections: [{ section: 'all', assessment: 'x' }], changes: [], escalations: [],
  }, RS(`panel-${p}`, 'methodologist-panel@draft'))));
  const queueBefore = fs.readFileSync(run.queueFile, 'utf8');
  const report = await drive('qa-run', run.options);
  assert.equal(report.waiting.length, 1, 'the split is reported as waiting for a person');
  const after = fs.readFileSync(run.queueFile, 'utf8');
  const added = [...after.matchAll(/^- id: (dq-\d+)/gm)].length - [...queueBefore.matchAll(/^- id: (dq-\d+)/gm)].length;
  assert.equal(added, 1, 'a waiting person decision has a queue entry');
});

// ---- the driver on a copy of the real run: never a person's decision, provisional throughout

test('P7 the driver on a temporary copy of the supervisor-support run never performs a person\'s transition and leaves every unit provisional', async () => {
  const runsDir = tmp();
  fs.cpSync(path.join(root, 'runs/supervisor-support'), path.join(runsDir, 'supervisor-support'), { recursive: true });
  for (const sub of ['agent-output', 'orders']) fs.rmSync(path.join(runsDir, 'supervisor-support', sub), { recursive: true, force: true });
  const queueFile = path.join(runsDir, 'queue.yaml');
  fs.copyFileSync(path.join(root, 'decisions/queue.yaml'), queueFile);
  const decidedBefore = (fs.readFileSync(queueFile, 'utf8').match(/status: decided/g) ?? []).length;
  const report = await drive('supervisor-support', { retrieval: openRetrieval({ dir: path.join(root, 'corpus') }), runsDir, queueFile, clock: fixedClock() });
  const filesDir = path.join(runsDir, 'supervisor-support/store/files');
  const latest = new Map();
  for (const f of fs.readdirSync(filesDir)) {
    const m = f.match(/^(.+)@(\d+)\.json$/);
    if (!latest.has(m[1]) || latest.get(m[1]).version < Number(m[2])) latest.set(m[1], { version: Number(m[2]), file: f });
  }
  const units = [...latest.values()].map((l) => JSON.parse(fs.readFileSync(path.join(filesDir, l.file), 'utf8'))).filter((f) => f.schema === 'item@1' || f.schema === 'question@1');
  assert.ok(units.length > 10);
  for (const unit of units) {
    assert.ok(['draft', 'reviewed', 'translated'].includes(unit.status), `${unit.id} is ${unit.status}: the driver stops before the people's steps`);
    assert.equal(unit.provisional, true, unit.id);
    assert.deepEqual(unit.transitions.filter((t) => t.by.kind === 'person'), [], unit.id);
  }
  assert.equal(report.status.provisional, true);
  assert.equal((fs.readFileSync(queueFile, 'utf8').match(/status: decided/g) ?? []).length, decidedBefore, 'no queue entry was decided by the driver');
  assert.ok(!fs.existsSync(path.join(runsDir, 'supervisor-support/agent-output')) || fs.readdirSync(path.join(runsDir, 'supervisor-support/agent-output')).length === 0, 'the driver wrote no agent output');
});
