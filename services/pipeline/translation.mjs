import { blindId, unitDependsOn } from './item-pipeline.mjs';
import { questionUnits } from './questions.mjs';

/**
 * Translation in the item pipeline (TRAPD, multilingual-equivalence): the
 * coordinator builds a translation packet from reviewed items, two
 * translators per language work blind to each other (item-translation), a
 * reconciler compares and proposes (translation-reconciliation), the
 * methodologist panel chooses provisionally (binding, Decisions and owners),
 * and personas probe the chosen version as a filter (respondent-personas).
 * The guard on `reviewed -> translated` lives in item-pipeline.mjs and uses
 * `finalFor` from here.
 */

export const LANGUAGES = ['he', 'ru'];
export const TRANSLATORS = ['a', 'b'];

/** The allowed sets of form keys: respondent gender / supervisor gender, `*` = does not vary. */
const FORM_SETS = [['*/*'], ['*/f', '*/m'], ['f/*', 'm/*'], ['f/f', 'f/m', 'm/f', 'm/m']];

export function formsProblem(forms) {
  const keys = Object.keys(forms ?? {}).sort();
  return FORM_SETS.some((set) => set.join() === keys.join()) ? null : `forms ${keys.join(', ') || '(none)'} are not one of: ${FORM_SETS.map((s) => s.join('+')).join('; ')}`;
}

const RU_YOU = /(^|[^\p{L}])(вы|вас|вам|вами|ваш|ваша|ваше|ваши|вашего|вашей|вашему|вашим|вашими|ваших|вашу)(?=$|[^\p{L}])/iu;

/** Problems in one unit's forms and its depends_on, for a file in `language`. */
function unitProblems(label, forms, dependsOn, language) {
  const out = [];
  const bad = formsProblem(forms);
  if (bad) out.push(`${label}: ${bad}`);
  const gendered = Object.keys(forms ?? {}).some((k) => k !== '*/*');
  if (gendered && !dependsOn.includes('dq-007')) out.push(`${label}: gendered forms rest on the gender strategy; depends_on must name dq-007`);
  if (language === 'ru' && Object.values(forms ?? {}).some((t) => RU_YOU.test(t)) && !dependsOn.includes('dq-008')) {
    out.push(`${label}: addresses the reader as вы; depends_on must name dq-008`);
  }
  return out;
}

/** Content check for translation@1, reconciliation@1, translation-decision@1 and @2 and translation-choice@1. */
export function formsCheck(file) {
  const { language, units = [] } = file.content ?? {};
  const out = [];
  const seen = new Set();
  for (const u of units) {
    if (seen.has(u.unit)) out.push(`${u.unit}: listed twice`);
    seen.add(u.unit);
    if (file.schema === 'translation@1') out.push(...unitProblems(u.unit, u.forms, u.depends_on, language));
    if (file.schema === 'reconciliation@1') {
      out.push(...unitProblems(`${u.unit} proposed`, u.proposed, u.depends_on, language));
      if (u.alternative) out.push(...unitProblems(`${u.unit} alternative`, u.alternative, u.depends_on, language));
    }
    if (file.schema.startsWith('translation-decision@') || file.schema === 'translation-choice@1') out.push(...unitProblems(`${u.unit} final`, u.final, u.depends_on, language));
  }
  return out;
}

/**
 * Content check for translation-choice@1 beyond its schema: the basis has
 * the parts its kind needs and names the file's queue entry, and the
 * envelope's `provisional` follows the basis (a provisional choice, or a
 * decision that waits for an audit, is provisional).
 */
export function choiceCheck(file) {
  const out = formsCheck(file);
  const { basis, queue_entry: queueEntry } = file.content ?? {};
  if (!basis) return out;
  if (basis.kind === 'decision') {
    if (!basis.decision) out.push('basis: a decision basis names its decision');
    else if (basis.decision.queue_entry !== queueEntry) out.push(`basis: the decision answers ${basis.decision.queue_entry}, the choice is for ${queueEntry}`);
    for (const k of ['queue_entry', 'provisional_choice', 'provisional_basis', 'authority']) if (k in basis) out.push(`basis: a decision basis has no ${k}`);
  } else {
    for (const k of ['queue_entry', 'provisional_choice', 'authority']) if (!(k in basis)) out.push(`basis: a provisional basis names its ${k}`);
    if ('decision' in basis) out.push('basis: a provisional basis has no decision');
    if (basis.queue_entry && basis.queue_entry !== queueEntry) out.push(`basis: it names ${basis.queue_entry}, the choice is for ${queueEntry}`);
  }
  const provisional = basis.kind === 'provisional' || Boolean(basis.decision?.provisional);
  if (Boolean(file.provisional) !== provisional) out.push(`provisional is ${file.provisional}, but its basis is ${provisional ? '' : 'not '}provisional`);
  return out;
}

export const translationChecks = {
  'translation@1': formsCheck,
  'reconciliation@1': formsCheck,
  'translation-decision@1': formsCheck,
  'translation-decision@2': formsCheck,
  'translation-choice@1': choiceCheck,
};

/** Units of a translation-side file that do not match the packet's units exactly. */
export function coverageProblems(file, packet) {
  const want = new Set(packet.content.units.map((u) => u.id));
  const have = new Set((file.content.units ?? []).map((u) => u.unit));
  return [
    ...[...want].filter((id) => !have.has(id)).map((id) => `${file.id}: no unit ${id}`),
    ...[...have].filter((id) => !want.has(id)).map((id) => `${file.id}: unit ${id} is not in ${packet.id}`),
  ];
}

/**
 * The source units besides the items: the instruction, the five anchors and
 * the not-needed option, all from the specification (response_type,
 * time_frame, population); `instruction` is drafted by the coordinator.
 */
export const SUPERVISOR_SUPPORT_SOURCE = [
  {
    id: 'instruction',
    kind: 'instruction',
    text_en: 'The questions below are about your immediate supervisor: the one person who assigns and oversees most of your daily work. Thinking about the past three months, how often did your supervisor do each of the following? If you have worked with this supervisor for less than three months, think about the time since you started.',
    note: 'Drafted by the coordinator from the specification (population, time_frame, response_type); not seen by a writer or reviewer. The questionnaire also asks the supervisor\'s role and, for the Hebrew gender strategy (dq-007), the supervisor\'s gender, before this instruction.',
  },
  ...['Never', 'Rarely', 'Sometimes', 'Often', 'Always'].map((text, i) => ({
    id: `anchor-${i + 1}`,
    kind: 'anchor',
    text_en: text,
    note: 'One of five frequency anchors, translated as a set: evenly spaced, "always" and "never" no stronger than in English.',
  })),
  {
    id: 'not-needed',
    kind: 'not-needed',
    text_en: 'I did not need this / there was no occasion',
    note: 'Offered on emotional, instrumental and informational items only; it must not read as "never".',
  },
];

/** Code step: the translation packet for reviewed items, under blind ids. */
export function buildTranslationPacket(coordinator, itemIds, { id, at, source, version = 1 }) {
  const units = itemIds.map((itemId) => {
    const unit = coordinator.unit(itemId);
    if (unit.status !== 'reviewed') throw new Error(`${itemId} is ${unit.status}; only reviewed items are translated`);
    return { id: blindId(id, itemId), kind: 'item', facet: unit.content.facet, text_en: unit.content.text_en, offers_not_needed: unit.content.facet !== 'appreciation' };
  }).sort((a, b) => a.id.localeCompare(b.id));
  const specs = new Set(itemIds.map((itemId) => coordinator.file(coordinator.unit(itemId).content.pool).content.construct_spec).map((r) => `${r.id}@${r.version}`));
  if (specs.size !== 1) throw new Error('items for one translation packet must come from one specification');
  const [specKey] = specs;
  const [specId, specVersion] = specKey.split('@');
  const items = itemIds.map((itemId) => { const u = coordinator.unit(itemId); return { id: u.id, version: u.version }; });
  return coordinator.intake({
    id,
    version,
    schema: 'translation-packet@1',
    produced_by: { role: 'coordinator', skill: 'orchestration@item-pipeline.1' },
    inputs: items,
    produced_at: at,
    status: 'ready',
    provisional: items.some((r) => coordinator.file(r).provisional),
    content: { construct_spec: { id: specId, version: Number(specVersion) }, units: [...source, ...units] },
  });
}

/**
 * Code step for a later TRAPD round (translation-packet@2): reviewed items
 * not yet translated and reviewed questions with their options, under blind
 * ids. The anchors and the not-needed option were decided in round 1; the
 * translators read that round's decisions for consistency.
 */
export function buildRoundTranslationPacket(coordinator, { itemIds = [], questionIds = [], id, at }) {
  const items = itemIds.map((itemId) => {
    const unit = coordinator.unit(itemId);
    if (unit.status !== 'reviewed') throw new Error(`${itemId} is ${unit.status}; only reviewed items are translated`);
    return unit;
  });
  const questions = questionIds.map((q) => coordinator.unit(q));
  const specOf = (u) => (u.schema === 'item@1' ? coordinator.file(u.content.pool).content.construct_spec : coordinator.file(u.content.set).content.construct_spec);
  const specs = new Set([...items, ...questions].map((u) => { const r = specOf(u); return `${r.id}@${r.version}`; }));
  if (specs.size !== 1) throw new Error(`${id}: units from more than one specification`);
  const units = [
    ...items.map((u) => ({ id: blindId(id, u.id), kind: 'item', facet: u.content.facet, text_en: u.content.text_en, offers_not_needed: u.content.facet !== 'appreciation' })).sort((a, b) => a.id.localeCompare(b.id)),
    ...questionUnits(coordinator, questionIds, id),
  ];
  const all = [...items, ...questions];
  return coordinator.intake({
    id,
    version: 1,
    schema: 'translation-packet@2',
    produced_by: { role: 'coordinator', skill: 'orchestration@item-pipeline.1' },
    inputs: all.map((u) => ({ id: u.id, version: u.version })),
    produced_at: at,
    status: 'ready',
    provisional: all.some((u) => u.provisional),
    content: { construct_spec: specOf(all[0]), units },
  });
}

/** The decision's final forms for an item, by its alias in the decision's packet. */
export function finalFor(decision, itemId) {
  const alias = blindId(decision.content.packet.id, itemId);
  return decision.content.units.find((u) => u.unit === alias) ?? null;
}

/**
 * Code step after adjudication in both languages: each item gets its final
 * Hebrew and Russian forms and moves to `translated`, by the panel,
 * provisionally. Returns moved and held items. A language's version may come
 * from a choice for split units (translation-choice@1, ADR-004) instead of
 * the panel's decision; `actor`, `decision` (a log id) and `remarks` then
 * name who moves it and on what.
 */
export function applyTranslations(coordinator, itemIds, decisionRefs, { actor = { kind: 'role', name: 'methodologist-panel' }, decision, remarks } = {}) {
  const decisions = decisionRefs.map((r) => coordinator.file(r));
  const moved = [];
  // Idempotent: only items still waiting move.
  itemIds = itemIds.filter((id) => coordinator.unit(id).status === 'reviewed');
  const held = [];
  for (const id of itemIds) {
    const unit = coordinator.unit(id);
    const translations = {};
    for (const d of decisions) {
      const u = finalFor(d, id);
      if (u) translations[d.content.language] = { forms: u.final, decision: { id: d.id, version: d.version }, depends_on: unitDependsOn(u.depends_on) };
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
