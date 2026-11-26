import { blindId, decidedIn, DECISION_SCHEMAS } from './item-pipeline.mjs';

/**
 * The questionnaire units that are not items (ADR-002, Questions besides
 * the items): the instruction, the screening question (does the respondent
 * have an immediate supervisor), and the questions about the supervisor the
 * referent rule (role), the Hebrew gender strategy (gender, dq-007) and the
 * specification's time frame (tenure: under four weeks is flagged) need.
 * Each is a `question@1` unit with the same statuses as an item. A writer
 * writes them from the approved specification, the reviewer reviews them,
 * and they are translated in a TRAPD round of their own; the panel chooses,
 * provisionally.
 */

const ROLE = (name) => ({ kind: 'role', name });
const CODE = { kind: 'code', name: 'coordinator' };
const OWNER = { kind: 'person', name: 'owner' };
export const QUESTION_WRITER = 'writer-q';
const BEFORE_VERIFIED = ['draft', 'reviewed', 'translated', 'interviewed', 'in_pilot'];
const ref = (f) => ({ id: f.id, version: f.version });
const sameRef = (a, b) => a.id === b.id && a.version === b.version;

/** Translation-packet key of a question's option (blinded with the packet id like any unit). */
export const optionKey = (questionId, optionId) => `${questionId}--${optionId}`;

function questionReviewedGuard(unit, { evidence }) {
  const reviews = evidence.filter((f) => f.schema === 'review@1' && sameRef(f.content.packet, unit.content.set));
  if (reviews.length === 0) return `${unit.id}: no review of ${unit.content.set.id}@${unit.content.set.version} in the evidence`;
  const ratings = reviews.flatMap((r) => r.content.ratings.filter((x) => x.item === unit.id));
  if (ratings.length === 0) return `${unit.id}: the review does not rate it`;
  if (!ratings.every((r) => r.verdict === 'accept')) return `${unit.id}: the review did not accept it`;
  return null;
}

const questionTranslatedGuard = (unit, { evidence, read }) => decidedIn(unit.id, [unit.id, ...unit.content.options.map((o) => optionKey(unit.id, o.id))], evidence, {
  read, texts: { [unit.id]: unit.content.text_en, ...Object.fromEntries(unit.content.options.map((o) => [optionKey(unit.id, o.id), o.text_en])) },
});

/** A return to draft: a newer question set by the question's own writer that holds this question. */
function questionReturnGuard(unit, { evidence }) {
  const set = evidence.find((f) => f.schema === 'question-set@1' && f.id === unit.content.set.id && f.version > unit.content.set.version && f.content.writer === unit.content.writer);
  if (!set) return `${unit.id}: a return to draft needs a newer version of ${unit.content.set.id} in the evidence`;
  if (!set.content.questions.some((q) => q.id === unit.id)) return `${unit.id}: ${set.id}@${set.version} does not hold it`;
  return null;
}

export const questionPipeline = {
  name: 'question-pipeline.1',
  unitSchema: 'question@1',
  transitions: [
    { from: null, to: 'draft', by: ROLE('item-writing') },
    { from: 'draft', to: 'reviewed', by: CODE, guard: questionReviewedGuard },
    { from: 'reviewed', to: 'translated', by: ROLE('methodologist-panel'), provisional: true, guard: questionTranslatedGuard },
    { from: 'translated', to: 'interviewed', by: OWNER },
    { from: 'interviewed', to: 'in_pilot', by: OWNER },
    { from: 'in_pilot', to: 'verified', by: OWNER },
    { from: 'in_pilot', to: 'rejected', by: OWNER },
    ...BEFORE_VERIFIED.map((from) => ({ from, to: 'draft', by: CODE, guard: questionReturnGuard })),
  ],
  steps: {
    'write-questions': {
      role: 'item-writing',
      skill: 'item-writing@draft',
      writer: QUESTION_WRITER,
      accepts: [{ schema: 'construct-spec@1', status: 'approved' }],
      produces: [{ schema: 'question-set@1', status: 'draft' }],
      check: (out) => setProblems(out),
    },
    'review-questions': {
      role: 'item-review',
      skill: 'item-review@draft',
      accepts: [{ schema: 'question-set@1', status: 'draft' }],
      produces: [{ schema: 'review@1', status: 'done' }],
      check: (out, [set]) => {
        const want = set.content.questions.map((q) => q.id).sort().join();
        const have = out.content.ratings.map((r) => r.item).sort().join();
        const problems = want === have ? [] : [`rates ${have}, the set holds ${want}`];
        if (!sameRef(out.content.packet, set)) problems.push('names another set as its packet');
        return problems;
      },
    },
    'revise-questions': {
      role: 'item-writing',
      skill: 'item-writing@draft',
      writer: QUESTION_WRITER,
      accepts: [{ schema: 'question-set@1', status: 'draft' }, { schema: 'review@1', status: 'done' }],
      produces: [{ schema: 'question-set@1', status: 'draft' }],
      check: (out, inputs) => {
        const prev = inputs.find((f) => f.schema === 'question-set@1');
        return [...setProblems(out), ...(out.id === prev.id && out.version === prev.version + 1 ? [] : [`must be ${prev.id}@${prev.version + 1}`])];
      },
    },
  },
};

/** Shape rules the schema cannot state: unique ids, one question of each kind, options where the kind needs them. */
export function setProblems(set) {
  const problems = [];
  const ids = set.content.questions.map((q) => q.id);
  if (new Set(ids).size !== ids.length) problems.push('two questions share an id');
  for (const kind of ['instruction', 'screening', 'referent-role', 'referent-gender', 'referent-tenure']) {
    if (set.content.questions.filter((q) => q.kind === kind).length !== 1) problems.push(`needs exactly one ${kind} question`);
  }
  for (const q of set.content.questions) {
    if (q.kind === 'instruction' && q.options.length) problems.push(`${q.id}: the instruction has no options`);
    if (q.kind !== 'instruction' && q.options.length < 2) problems.push(`${q.id}: needs at least two options`);
    const optionIds = q.options.map((o) => o.id);
    if (new Set(optionIds).size !== optionIds.length) problems.push(`${q.id}: two options share an id`);
  }
  return problems;
}

/**
 * Code step after a question set is stored: each question becomes a unit in
 * `draft`, or a new draft version when its text, options or routing changed
 * (or it is still in draft). Unchanged questions already reviewed stay.
 */
export function createQuestions(coordinator, setRef) {
  const set = coordinator.file(setRef);
  const construct = coordinator.file(set.content.construct_spec).content.construct;
  const created = [];
  for (const q of set.content.questions) {
    const { id, ...fields } = q;
    const content = { construct, ...fields, set: setRef, writer: set.content.writer, evidence: [] };
    const unit = coordinator.unit(id);
    if (!unit) {
      const result = coordinator.transition(id, 'draft', ROLE('item-writing'), { inputs: [setRef], provisional: set.provisional, content });
      if (!result.ok) throw new Error(`${id}: ${result.refusal.detail}`);
      created.push(id);
      continue;
    }
    if (sameRef(unit.content.set, setRef)) continue;
    const same = ['kind', 'text_en', 'routing'].every((k) => unit.content[k] === q[k]) && JSON.stringify(unit.content.options) === JSON.stringify(q.options);
    if (same && unit.status !== 'draft') continue;
    const result = coordinator.transition(id, 'draft', CODE, { evidence: [setRef], content: { ...content, evidence: [...unit.content.evidence, setRef] } });
    if (!result.ok) throw new Error(`${id}: ${result.refusal.detail}`);
    created.push(id);
  }
  return created;
}

/** Code step after the review of a set: accepted draft questions of that set move to `reviewed`. */
export function advanceQuestionsReviewed(coordinator, questionIds, reviewRef) {
  const moved = [];
  const held = [];
  for (const id of questionIds) {
    const unit = coordinator.unit(id);
    if (unit.status !== 'draft') continue;
    const content = { ...unit.content, evidence: [...unit.content.evidence, reviewRef] };
    const result = coordinator.transition(id, 'reviewed', CODE, { evidence: [reviewRef], content });
    if (result.ok) moved.push(id);
    else held.push({ id, reason: result.refusal.detail });
  }
  return { moved, held };
}

/** Translation-packet units for reviewed questions: the question, then each option naming it in `of`. */
export function questionUnits(coordinator, questionIds, packetId) {
  return questionIds.flatMap((id) => {
    const unit = coordinator.unit(id);
    if (unit.status !== 'reviewed') throw new Error(`${id} is ${unit.status}; only reviewed questions are translated`);
    const alias = blindId(packetId, id);
    return [
      { id: alias, kind: unit.content.kind === 'instruction' ? 'instruction' : 'question', question_kind: unit.content.kind, text_en: unit.content.text_en, ...(unit.content.routing ? { note: `Routing: ${unit.content.routing}` } : {}) },
      ...unit.content.options.map((o) => ({ id: blindId(packetId, optionKey(id, o.id)), kind: 'option', of: alias, text_en: o.text_en })),
    ];
  });
}

/** Code step after the panel's decisions in both languages: questions whose every unit is decided move to `translated`. */
export function applyQuestionTranslations(coordinator, questionIds, decisionRefs) {
  const decisions = decisionRefs.map((r) => coordinator.file(r)).filter((d) => DECISION_SCHEMAS.includes(d.schema));
  const moved = [];
  const held = [];
  for (const id of questionIds) {
    const unit = coordinator.unit(id);
    const translations = {};
    for (const d of decisions) {
      const find = (k) => d.content.units.find((u) => u.unit === blindId(d.content.packet.id, k));
      const main = find(id);
      const options = Object.fromEntries(unit.content.options.map((o) => [o.id, find(optionKey(id, o.id))]));
      if (!main || Object.values(options).some((o) => !o)) continue;
      const dependsOn = [...new Set([main, ...Object.values(options)].flatMap((u) => u.depends_on))].sort();
      translations[d.content.language] = { forms: main.final, options: Object.fromEntries(Object.entries(options).map(([k, u]) => [k, u.final])), decision: ref(d), depends_on: dependsOn };
    }
    const content = { ...unit.content, translations, evidence: [...unit.content.evidence, ...decisionRefs] };
    const result = coordinator.transition(id, 'translated', ROLE('methodologist-panel'), {
      evidence: decisionRefs,
      content,
      remarks: 'Provisional: the panel of agents chose the version; the bilingual experts confirm it (binding, Decisions and owners).',
    });
    if (result.ok) moved.push(id);
    else held.push({ id, reason: result.refusal.detail });
  }
  return { moved, held };
}
