import { blindId, CHOICE_SCHEMA, choiceGuard, decidedIn, DECISION_SCHEMAS, TRANSLATION_CHOOSERS, unitDependsOn } from './item-pipeline.mjs';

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

const questionKeys = (unit) => [unit.id, ...unit.content.options.map((o) => optionKey(unit.id, o.id))];
const questionTexts = (unit) => ({ [unit.id]: unit.content.text_en, ...Object.fromEntries(unit.content.options.map((o) => [optionKey(unit.id, o.id), o.text_en])) });
const questionTranslatedGuard = (unit, { evidence, read }) => decidedIn(unit.id, questionKeys(unit), evidence, { read, texts: questionTexts(unit) });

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
    // ADR-004: a person's choice for split units, and the provisional choice the queue entry names.
    { from: 'reviewed', to: 'translated', by: TRANSLATION_CHOOSERS, guard: choiceGuard('decision', questionKeys, questionTexts) },
    { from: 'reviewed', to: 'translated', by: CODE, provisional: true, guard: choiceGuard('any', questionKeys, questionTexts) },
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
    // ADR-004 (ADR-002 open question 5): remarks from the translation stage, and a person's decision that reopens a
    // question, go back to the question writer, who answers with a new version of the set.
    'rework-questions': {
      role: 'item-writing',
      skill: 'item-writing@draft',
      writer: QUESTION_WRITER,
      accepts: [{ schema: 'question-set@1', status: 'draft' }, { schema: 'question-rework-packet@1', status: 'ready' }],
      produces: [{ schema: 'question-set@1', status: 'draft' }],
      check: (out, inputs) => {
        const prev = inputs.find((f) => f.schema === 'question-set@1');
        const packet = inputs.find((f) => f.schema === 'question-rework-packet@1');
        const problems = [...setProblems(out), ...(out.id === prev.id && out.version === prev.version + 1 ? [] : [`must be ${prev.id}@${prev.version + 1}`])];
        if (packet && !sameRef(packet.content.set, prev)) problems.push(`the packet is about ${packet.content.set.id}@${packet.content.set.version}, not ${prev.id}@${prev.version}`);
        for (const q of packet?.content.questions ?? []) if (!out.content.questions.some((x) => x.id === q.id)) problems.push(`${q.id} is in the packet but not in the new set`);
        return problems;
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

/**
 * Code step after the panel's decisions in both languages: questions whose
 * every unit is decided move to `translated`. A language's units may come
 * from more than one file (the panel's decision and a choice for its split
 * units, ADR-004); `decision` in the question names the choice when one
 * was used. `actor`, `decision` (a log id) and `remarks` default to the
 * panel's move.
 */
export function applyQuestionTranslations(coordinator, questionIds, decisionRefs, { actor = ROLE('methodologist-panel'), decision, remarks } = {}) {
  const decisions = decisionRefs.map((r) => coordinator.file(r)).filter((d) => [...DECISION_SCHEMAS, CHOICE_SCHEMA].includes(d.schema));
  const moved = [];
  const held = [];
  for (const id of questionIds) {
    const unit = coordinator.unit(id);
    const translations = {};
    for (const language of [...new Set(decisions.map((d) => d.content.language))]) {
      const files = decisions.filter((d) => d.content.language === language);
      const find = (k) => {
        for (const d of files) {
          const u = d.content.units.find((x) => x.unit === blindId(d.content.packet.id, k));
          if (u) return { u, d };
        }
        return null;
      };
      const main = find(id);
      const options = Object.fromEntries(unit.content.options.map((o) => [o.id, find(optionKey(id, o.id))]));
      if (!main || Object.values(options).some((o) => !o)) continue;
      const used = [main, ...Object.values(options)];
      const dependsOn = unitDependsOn([...new Set(used.flatMap((x) => x.u.depends_on))].sort());
      const source = used.find((x) => x.d.schema === CHOICE_SCHEMA)?.d ?? main.d;
      translations[language] = { forms: main.u.final, options: Object.fromEntries(Object.entries(options).map(([k, x]) => [k, x.u.final])), decision: ref(source), depends_on: dependsOn };
    }
    const content = { ...unit.content, translations, evidence: [...unit.content.evidence, ...decisionRefs] };
    const result = coordinator.transition(id, 'translated', actor, {
      evidence: decisionRefs,
      content,
      ...(decision ? { decision } : {}),
      remarks: remarks ?? 'Provisional: the panel of agents chose the version; the bilingual experts confirm it (binding, Decisions and owners).',
    });
    if (result.ok) moved.push(id);
    else held.push({ id, reason: result.refusal.detail });
  }
  return { moved, held };
}

/** Remarks already carried to the question writer: `<file>@<version>|<unit>` and `decision:<dl>|<question>`. */
export function carriedQuestionRemarks(store) {
  const done = new Set();
  for (const id of store.ids()) {
    const f = store.latest(id);
    if (f?.schema !== 'question-rework-packet@1') continue;
    for (const q of f.content.questions) {
      for (const r of q.remarks) {
        if (r.decision) done.add(`decision:${r.decision.id}|${q.id}`);
        else if (r.file) done.add(`${r.file.id}@${r.file.version}|${r.unit}`);
      }
    }
  }
  return done;
}

/** Question-rework packets that listed a question: its rework rounds. */
export function questionReworkRounds(store, questionId) {
  return store.ids().map((id) => store.latest(id)).filter((f) => f?.schema === 'question-rework-packet@1' && f.content.questions.some((q) => q.id === questionId)).length;
}

/**
 * Code step (ADR-004): a question-rework packet for the question writer,
 * with each question's open remarks (`remarks`: question id -> list of
 * `{ from, file?, unit?, decision?, text }`). Returns its ref.
 */
export function buildQuestionReworkPacket(coordinator, setRef, remarks, { id, at }) {
  const set = coordinator.file(setRef);
  const questions = Object.keys(remarks).sort().map((qid) => {
    const unit = coordinator.unit(qid);
    return { id: qid, version: unit.version, status: unit.status, kind: unit.content.kind, text_en: unit.content.text_en, options: unit.content.options.map((o) => ({ id: o.id, text_en: o.text_en })), remarks: remarks[qid] };
  });
  const files = Object.values(remarks).flat().filter((r) => r.file).map((r) => r.file);
  const units = questions.map((q) => ({ id: q.id, version: q.version }));
  const inputs = [setRef, ...units, ...files].filter((r, i, all) => all.findIndex((o) => o.id === r.id && o.version === r.version) === i);
  return coordinator.intake({
    id,
    version: 1,
    schema: 'question-rework-packet@1',
    produced_by: { role: 'coordinator', skill: 'orchestration@question-pipeline.1' },
    inputs,
    produced_at: at,
    status: 'ready',
    provisional: set.provisional || units.some((r) => coordinator.file(r).provisional),
    content: { construct_spec: set.content.construct_spec, set: setRef, writer: set.content.writer, questions },
  });
}
