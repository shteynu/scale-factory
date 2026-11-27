import { createHash } from 'node:crypto';
import { loadSchemas } from './schemas.mjs';

/**
 * The item pipeline of the scale factory, as data plus the coordinator code
 * that runs between role steps. Statuses and who performs each transition
 * follow `scale-domain-foundations`, Item statuses, and the binding's
 * `Decisions and owners`. Covered so far: writing, blind review, rights
 * check (phases 1-2). Translation and data steps come later; the panel's
 * approval of the specification is in spec-pipeline.mjs.
 */

const ROLE = (name) => ({ kind: 'role', name });
const CODE = { kind: 'code', name: 'coordinator' };
const OWNER = { kind: 'person', name: 'owner' };
/**
 * Person rules take no delegated answer unless they opt in (`delegable: true`; coordinator.mjs, personProblem).
 * None does: the answers ADR-004 lets a delegate give (a rework-cap answer, a rights `paraphrase` or `drop`) perform
 * no person transition, and the only delegated input the choosers' rule could take, a delegated `unit_choices`, is
 * refused. The rights clearance is the owner's own (binding, rights questions, owner).
 */
const OWNER_OWN = OWNER;
/** A person's choice of a translation (binding: the bilingual experts confirm or choose; the owner); never a delegated answer. */
export const TRANSLATION_CHOOSERS = { kind: 'person', name: 'bilingual experts', names: ['bilingual experts', 'owner'] };
/** The rework packets the item writers read: @2 adds a person's decision per item (ADR-004). */
export const REWORK_PACKETS = [{ schema: 'rework-packet@1', status: 'ready' }, { schema: 'rework-packet@2', status: 'ready' }];

/** The respondent-personas set by the language each persona reads (respondent-personas, The personas). */
export const PERSONAS = { he: ['teacher', 'sales-manager', 'newcomer'], ru: ['immigrant', 'newcomer'] };

const BEFORE_VERIFIED = ['draft', 'reviewed', 'translated', 'interviewed', 'in_pilot'];

/** The three panelists of the methodologist panel (spec-pipeline.mjs PANELISTS). */
export const TRANSLATION_PANELISTS = ['psychometrician', 'subject-expert', 'cross-cultural'];

export const PACKETS = [{ schema: 'translation-packet@1', status: 'ready' }, { schema: 'translation-packet@2', status: 'ready' }];
const isPacket = (f) => f.schema.startsWith('translation-packet@');

/** Units of a translation-side file that do not match its packet's units exactly. */
export function coverage(file, packet) {
  if (!packet) return ['no translation packet among the inputs'];
  const want = new Set(packet.content.units.map((u) => u.id));
  const have = new Set((file.content.units ?? []).map((u) => u.unit));
  return [
    ...[...want].filter((id) => !have.has(id)).map((id) => `no unit ${id}`),
    ...[...have].filter((id) => !want.has(id)).map((id) => `unit ${id} is not in ${packet.id}`),
  ];
}

/** A panelist's rating covers the packet and rates the reconciliation it was given, of the same language. */
function ratingInputsCheck(out, inputs) {
  const rec = inputs.find((f) => f.schema === 'reconciliation@1');
  const packet = inputs.find(isPacket);
  const problems = coverage(out, packet);
  if (!rec || out.content.reconciliation.id !== rec.id || out.content.reconciliation.version !== rec.version) problems.push('rates a reconciliation it was not given');
  if (rec && rec.content.language !== out.content.language) problems.push(`reconciliation is ${rec?.content.language}, rating is ${out.content.language}`);
  if (packet && (out.content.packet.id !== packet.id || out.content.packet.version !== packet.version)) problems.push('names another packet');
  const translations = inputs.filter((f) => f.schema === 'translation@1').map((f) => `${f.id}@${f.version}`).sort();
  const named = rec ? [rec.content.translations.a, rec.content.translations.b].map((r) => `${r.id}@${r.version}`).sort() : [];
  if (translations.join() !== named.join()) problems.push('the translations given are not the two the reconciliation compares');
  return problems;
}

/** A rework answers every item of its packet exactly once, and a revision carries the new text and rationale. */
export function reworkCoverage(out, inputs) {
  const packet = inputs.find((f) => f.schema.startsWith('rework-packet@'));
  const problems = [];
  if (!packet) return ['no rework packet among the inputs'];
  if (out.content.packet.id !== packet.id || out.content.packet.version !== packet.version) problems.push('names another packet');
  if (out.content.writer !== packet.content.writer) problems.push(`written by ${out.content.writer}, the packet is ${packet.content.writer}'s`);
  const want = packet.content.items.map((i) => i.id);
  const have = out.content.items.map((i) => i.id);
  for (const id of want) if (!have.includes(id)) problems.push(`no answer for ${id}`);
  for (const id of have) if (!want.includes(id)) problems.push(`${id} is not in the packet`);
  if (new Set(have).size !== have.length) problems.push('an item is answered twice');
  for (const i of out.content.items) {
    if (i.action === 'revise' && !(i.text_en && i.rationale)) problems.push(`${i.id}: a revision needs text_en and rationale`);
    if (i.action === 'keep' && (i.text_en || i.keying)) problems.push(`${i.id}: keep changes nothing; text_en and keying belong to a revision`);
  }
  return problems;
}

/**
 * The name an item carries in a blinded review packet. Writers' item ids can
 * show who wrote them (`ss-emotional-a1`), so the packet lists each item
 * under a hash of the packet id and the item id; review and rights files
 * rate the alias, and the guards map it back. Deterministic, so a resumed
 * run builds the same packet; not secret: independence is still by brief.
 */
export const blindId = (packetId, itemId) => `i-${createHash('sha256').update(`${packetId}|${itemId}`).digest('hex').slice(0, 12)}`;

/** Ratings of `itemId` in the evidence files of the given schema, by its alias in each file's packet. */
function findings(evidence, schema, itemId, list) {
  return evidence
    .filter((f) => f.schema === schema)
    .flatMap((f) => f.content[list].filter((r) => r.item === blindId(f.content.packet.id, itemId)));
}

/** Why an item cannot move to `reviewed` on these evidence files (null when it can). */
export const whyNotReviewed = (unit, evidence) => reviewedGuard(unit, { evidence });

/** The content reviews' verdicts on an item in the evidence files (accept, return, reject). */
export const reviewVerdicts = (unit, evidence) => findings(evidence, 'review@1', unit.id, 'ratings').map((r) => r.verdict);

function reviewedGuard(unit, { evidence }) {
  const reviews = findings(evidence, 'review@1', unit.id, 'ratings');
  const rights = findings(evidence, 'rights-check@1', unit.id, 'results');
  if (reviews.length === 0) return `${unit.id}: no content review in the evidence`;
  if (rights.length === 0) return `${unit.id}: no rights check in the evidence`;
  if (!reviews.every((r) => r.verdict === 'accept')) return `${unit.id}: the content review did not accept it`;
  if (!rights.every((r) => r.outcome === 'pass')) return `${unit.id}: the rights check flagged it`;
  // A writer's own resemblance flag is a rights doubt the code match cannot
  // clear (scale-ip-guard: a writer flags a resemblance); it goes to the owner.
  if (unit.content.close_to_existing) return `${unit.id}: the writer flagged a resemblance (${unit.content.close_to_existing}); rights question for the owner`;
  return null;
}

/**
 * `draft -> reviewed` by the owner on a rights question decided
 * `independent` (ADR-004): the content review accepted the item and a rights
 * check ran; the doubt (the check's flag, the writer's resemblance flag) is
 * what the person's decision answers.
 */
function rightsDecidedGuard(unit, { evidence }) {
  const reviews = findings(evidence, 'review@1', unit.id, 'ratings');
  const rights = findings(evidence, 'rights-check@1', unit.id, 'results');
  if (reviews.length === 0) return `${unit.id}: no content review in the evidence`;
  if (rights.length === 0) return `${unit.id}: no rights check in the evidence`;
  if (!reviews.every((r) => r.verdict === 'accept')) return `${unit.id}: the content review did not accept it; a rights decision does not override it`;
  return null;
}

export const DECISION_SCHEMAS = ['translation-decision@1', 'translation-decision@2'];
/** A choice for split units, by a person or provisional (ADR-004): it holds units like a decision. */
export const CHOICE_SCHEMA = 'translation-choice@1';

/**
 * A persona report is about the decision it was ordered for, by its step's persona, and probes each decided unit
 * once and nothing else; its flags are on those units. A redo (the report it replaces among the inputs) is about
 * the same decision and persona (review of the phase-5 fixes, important 3). The driver fills in `inputs` and
 * `content.decision` (run.mjs, the persona order), so a persona that copies a ref wrongly cannot misfile a report.
 */
export function probeCheck(out, inputs, persona) {
  const decision = inputs.find((f) => DECISION_SCHEMAS.includes(f.schema));
  if (!decision) return ['no decision among the inputs'];
  const errors = [];
  const c = out.content ?? {};
  if (c.decision?.id !== decision.id || c.decision?.version !== decision.version) errors.push(`content.decision is ${c.decision?.id}@${c.decision?.version}, the input decision is ${decision.id}@${decision.version}`);
  if (c.persona?.id !== persona) errors.push(`persona.id is ${c.persona?.id}, the step is ${persona}'s`);
  const units = decision.content.units.map((u) => u.unit);
  const probed = (c.probes ?? []).map((p) => p.unit);
  const missing = units.filter((u) => !probed.includes(u));
  const extra = probed.filter((u) => !units.includes(u));
  const twice = probed.filter((u, i) => probed.indexOf(u) !== i);
  if (missing.length) errors.push(`no probe of ${missing.join(', ')}`);
  if (extra.length) errors.push(`probes of units the decision does not hold: ${extra.join(', ')}`);
  if (twice.length) errors.push(`units probed twice: ${[...new Set(twice)].join(', ')}`);
  const flagged = (c.flags ?? []).map((x) => x.unit).filter((u) => !units.includes(u));
  if (flagged.length) errors.push(`flags on units the decision does not hold: ${flagged.join(', ')}`);
  const replaced = inputs.find((f) => f.schema === 'persona-report@1');
  if (replaced && (replaced.content.decision.id !== decision.id || replaced.content.decision.version !== decision.version || replaced.content.persona.id !== persona)) {
    errors.push(`the report it replaces, ${replaced.id}@${replaced.version}, is about another decision or persona`);
  }
  return errors;
}

/**
 * The decisions a unit's translation may name in its depends_on (the
 * translation schema's list). A choice file's depends_on also names its queue
 * entry; the unit keeps the schema's list and names the choice file as its
 * `decision`, which records the entry (ADR-004).
 */
const UNIT_DEPENDS = loadSchemas()['translation@1'].$defs.depends_on.items.enum;
export const unitDependsOn = (list) => list.filter((d) => UNIT_DEPENDS.includes(d));

/**
 * `reviewed -> translated`: a panel decision in each target language that
 * holds a version of each of `keys` (the unit's own id, and for a question
 * its options). A decision@2 lists only the units the three panelists agreed
 * on; a split unit is not there, so its unit waits for a person. With
 * `texts` (key -> current English text) and `read`, a decision counts only if
 * the packet it decided holds that text: a unit revised after its packet was
 * built is translated in a later round, never with the old text's wording.
 */
export function decidedIn(unitId, keys, evidence, { read, texts, holds = (f) => DECISION_SCHEMAS.includes(f.schema) } = {}) {
  const about = (d, key) => {
    if (!read || texts?.[key] === undefined) return true;
    const packet = read(d.content.packet);
    const unit = packet?.content.units.find((u) => u.id === blindId(packet.id, key));
    return !unit || unit.text_en === texts[key];
  };
  for (const language of ['he', 'ru']) {
    const decisions = evidence.filter((f) => holds(f) && f.content.language === language);
    if (decisions.length === 0) return `${unitId}: no panel decision on the ${language} translation in the evidence`;
    for (const key of keys) {
      const holding = decisions.filter((d) => d.content.units.some((u) => u.unit === blindId(d.content.packet.id, key)));
      if (holding.length === 0) {
        const split = decisions.some((d) => (d.content.split ?? []).some((u) => u.unit === blindId(d.content.packet.id, key)));
        return `${unitId}: the ${language} decision ${split ? 'is split on' : 'holds no version of'} ${key === unitId ? 'this unit' : key}${split ? '; a person decides' : ''}`;
      }
      if (!holding.some((d) => about(d, key))) {
        return `${unitId}: the ${language} decision ${holding.map((d) => d.id).join(', ')} is about other English text of ${key === unitId ? 'this unit' : key}; it was revised after the packet, and a later round translates it`;
      }
    }
  }
  return null;
}

const translatedGuard = (unit, { evidence, read }) => decidedIn(unit.id, [unit.id], evidence, { read, texts: { [unit.id]: unit.content.text_en } });

/**
 * A guard for `reviewed -> translated` on a choice for split units
 * (ADR-004): the unit's keys are decided by the panel's decisions or by a
 * translation-choice@1 file whose basis is of the given kind
 * (`decision`: a person's decided answer; `any`: also a provisional one),
 * at least one key by a choice, each with the packet's current English
 * text as `decidedIn` checks. A person's transition (`decision` given) needs
 * a used choice that rests on the decision it cites.
 */
export function choiceGuard(kind, keysOf, textsOf) {
  const usable = (f) => f.schema === CHOICE_SCHEMA && (kind === 'any' || f.content.basis.kind === kind);
  return (unit, { evidence, read, decision }) => {
    const keys = keysOf(unit);
    const choices = evidence.filter(usable);
    const holdsUnit = (c) => keys.some((k) => c.content.units.some((u) => u.unit === blindId(c.content.packet.id, k)));
    const used = choices.filter(holdsUnit);
    if (!used.length) return `${unit.id}: no ${kind === 'decision' ? 'decided ' : ''}translation choice in the evidence holds it`;
    if (kind === 'decision' && decision && !used.some((c) => c.content.basis.decision?.id === decision)) return `${unit.id}: no translation choice it uses rests on ${decision}`;
    return decidedIn(unit.id, keys, evidence, { read, texts: textsOf(unit), holds: (f) => DECISION_SCHEMAS.includes(f.schema) || usable(f) });
  };
}
const itemKeys = (unit) => [unit.id];
const itemTexts = (unit) => ({ [unit.id]: unit.content.text_en });

/**
 * `<any status before verified> -> draft`: a return, performed only on the
 * writer's rework of this version (item-writing, Rework): the evidence holds
 * an item-rework@1 by the item's writer whose packet lists this version (or
 * the same English text at an earlier version), and
 * revises it - or keeps it while it is still in draft, so that it is
 * reviewed again.
 */
function returnGuard(unit, { evidence, read }) {
  const reworks = evidence.filter((f) => f.schema === 'item-rework@1' && f.content.items.some((i) => i.id === unit.id));
  if (reworks.length === 0) return `${unit.id}: a return to draft needs the writer's rework in the evidence`;
  for (const rework of reworks) {
    const entry = rework.content.items.find((i) => i.id === unit.id);
    const listed = read(rework.content.packet).content.items.find((i) => i.id === unit.id);
    if (rework.content.writer !== unit.content.writer) continue;
    // The rework answers the text the packet listed: the same version, or a later one with that text (moved on by review or translation).
    if (!listed || (listed.version !== unit.version && listed.text_en !== unit.content.text_en)) continue;
    if (entry.action === 'revise' || unit.status === 'draft') return null;
  }
  return `${unit.id}@${unit.version}: no rework by ${unit.content.writer} of this version that returns it to draft`;
}

export const itemPipeline = {
  name: 'item-pipeline.1',
  unitSchema: 'item@1',
  transitions: [
    { from: null, to: 'draft', by: ROLE('item-writing') },
    { from: 'draft', to: 'reviewed', by: CODE, guard: reviewedGuard },
    { from: 'reviewed', to: 'translated', by: ROLE('methodologist-panel'), provisional: true, guard: translatedGuard },
    // ADR-004: a person's choice for split units, and the provisional choice the queue entry names (binding: a
    // provisional choice of a translation is allowed); a rights question decided `independent` by the owner.
    { from: 'reviewed', to: 'translated', by: TRANSLATION_CHOOSERS, guard: choiceGuard('decision', itemKeys, itemTexts) },
    { from: 'reviewed', to: 'translated', by: CODE, provisional: true, guard: choiceGuard('any', itemKeys, itemTexts) },
    { from: 'draft', to: 'reviewed', by: OWNER_OWN, guard: rightsDecidedGuard },
    { from: 'translated', to: 'interviewed', by: OWNER },
    { from: 'interviewed', to: 'in_pilot', by: OWNER },
    { from: 'in_pilot', to: 'verified', by: OWNER },
    { from: 'in_pilot', to: 'rejected', by: OWNER },
    ...BEFORE_VERIFIED.map((from) => ({ from, to: 'draft', by: CODE, guard: returnGuard })),
  ],
  steps: {
    'write-items': {
      role: 'item-writing',
      skill: 'item-writing@draft',
      accepts: [{ schema: 'construct-spec@1', status: 'approved' }],
      produces: [{ schema: 'item-pool@1', status: 'draft' }],
    },
    // Two writers work independently on the same specification
    // (item-writing, Independence); separate steps keep their results apart.
    ...Object.fromEntries(['a', 'b'].map((w) => [`write-items-${w}`, {
      role: 'item-writing',
      skill: 'item-writing@draft',
      writer: `writer-${w}`,
      accepts: [{ schema: 'construct-spec@1', status: 'approved' }],
      produces: [{ schema: 'item-pool@1', status: 'draft' }],
    }])),
    // Rework (item-writing, Rework): each writer gets back only their own
    // items, with the remarks, and answers with a new version or a note.
    ...Object.fromEntries(['a', 'b'].map((w) => [`rework-items-${w}`, {
      role: 'item-writing',
      skill: 'item-writing@draft',
      writer: `writer-${w}`,
      accepts: REWORK_PACKETS,
      produces: [{ schema: 'item-rework@1', status: 'done' }],
      check: reworkCoverage,
    }])),
    'review-items': {
      role: 'item-review',
      skill: 'item-review@draft',
      accepts: [{ schema: 'review-packet@1', status: 'ready' }],
      produces: [{ schema: 'review@1', status: 'done' }],
      // Every packet item rated once, and the review names its packet: an item left out would wait in draft unseen.
      check: (out, [packet]) => {
        const want = packet.content.items.map((i) => i.id).sort();
        const have = out.content.ratings.map((r) => r.item).sort();
        const problems = [];
        if (want.join() !== have.join()) problems.push(`rates ${have.length} items (${have.filter((x) => !want.includes(x)).join(', ') || 'none extra'}), the packet holds ${want.length}${want.some((x) => !have.includes(x)) ? `; missing ${want.filter((x) => !have.includes(x)).join(', ')}` : ''}`);
        if (out.content.packet.id !== packet.id || out.content.packet.version !== packet.version) problems.push('names another packet');
        return problems;
      },
    },
    // TRAPD (multilingual-equivalence): two translators per language, blind
    // to each other; a reconciler per language; the panel adjudicates,
    // provisionally; personas probe the chosen version (a filter).
    ...Object.fromEntries(['he', 'ru'].flatMap((language) => ['a', 'b'].map((t) => [`translate-${language}-${t}`, {
      role: 'item-translation',
      skill: 'item-translation@draft',
      content: { language, translator: `translator-${t}` },
      accepts: PACKETS,
      produces: [{ schema: 'translation@1', status: 'done' }],
      check: (out, inputs) => coverage(out, inputs.find(isPacket)),
    }]))),
    ...Object.fromEntries(['he', 'ru'].map((language) => [`reconcile-${language}`, {
      role: 'translation-reconciliation',
      skill: 'translation-reconciliation@draft',
      content: { language },
      accepts: [{ schema: 'translation@1', status: 'done' }, ...PACKETS],
      produces: [{ schema: 'reconciliation@1', status: 'done' }],
      check: (out, inputs) => coverage(out, inputs.find(isPacket)),
    }])),
    // The A step (binding, Decisions and owners: the panel with the
    // cross-cultural panelist chooses): each panelist alone, on its own
    // model; the coordinator combines (panel-translation.mjs). The phase-3
    // single-instance `adjudicate-<lang>` steps are retired; their files
    // stay on record (dq-021).
    ...Object.fromEntries(['he', 'ru'].flatMap((language) => TRANSLATION_PANELISTS.map((panelist) => [`rate-translation-${language}-${panelist}`, {
      role: `panel-${panelist}`,
      skill: 'methodologist-panel@draft',
      content: { language, panelist },
      accepts: [{ schema: 'reconciliation@1', status: 'done' }, { schema: 'translation@1', status: 'done' }, ...PACKETS],
      produces: [{ schema: 'translation-rating@1', status: 'done' }],
      check: ratingInputsCheck,
    }]))),
    // One step per persona and language, so each persona runs on its own
    // (persona-simulation, Running a probe 4); the set is respondent-personas'.
    ...Object.fromEntries(Object.entries(PERSONAS).flatMap(([language, personas]) => personas.map((persona) => [`probe-${language}-${persona}`, {
      role: 'respondent-personas',
      skill: 'respondent-personas@draft',
      content: { language },
      // A redo also takes the report it replaces (run.mjs, persona-redo.json), so that its key differs.
      accepts: [...DECISION_SCHEMAS.map((schema) => ({ schema, status: 'done' })), ...PACKETS, { schema: 'persona-report@1', status: 'done' }],
      produces: [{ schema: 'persona-report@1', status: 'done' }],
      check: (out, inputs) => probeCheck(out, inputs, persona),
    }]))),
    'check-rights': {
      role: 'scale-ip-guard',
      skill: 'scale-ip-guard@draft',
      accepts: [{ schema: 'review-packet@1', status: 'ready' }],
      produces: [{ schema: 'rights-check@1', status: 'done' }],
    },
  },
};

/** Code step after a writer's pool is stored: one `item@1` unit per item, in `draft`. */
export function createItems(coordinator, poolRef) {
  const pool = coordinator.file(poolRef);
  const created = [];
  for (const item of pool.content.items) {
    const { id, ...fields } = item;
    const result = coordinator.transition(id, 'draft', { kind: 'role', name: 'item-writing' }, {
      inputs: [poolRef],
      provisional: pool.provisional,
      content: { construct: specConstruct(coordinator, pool), ...fields, pool: poolRef, writer: pool.content.writer, evidence: [] },
    });
    if (!result.ok) throw new Error(`${id}: ${result.refusal.detail}`);
    created.push(id);
  }
  return created;
}

function specConstruct(coordinator, pool) {
  return coordinator.file(pool.content.construct_spec).content.construct;
}

/**
 * Code step that blinds the writers' pools for review: items of all pools
 * mixed in an order fixed by a hash of their ids, writer and rationale
 * removed (item-review, Blind review). Deterministic for the same pools.
 */
export function buildReviewPacket(coordinator, poolRefs, { id, at, version = 1 }) {
  const pools = poolRefs.map((ref) => coordinator.file(ref));
  const specs = new Set(pools.map((p) => `${p.content.construct_spec.id}@${p.content.construct_spec.version}`));
  if (specs.size !== 1) throw new Error('pools for one packet must come from the same specification');
  const items = pools
    .flatMap((p) => p.content.items)
    .map(({ id: itemId, facet, text_en, response_type, keying }) => ({ id: blindId(id, itemId), facet, text_en, response_type, keying }))
    .sort((a, b) => a.id.localeCompare(b.id));
  if (new Set(items.map((i) => i.id)).size !== items.length) throw new Error(`${id}: two items share a blind id`);
  const packet = {
    id,
    version,
    schema: 'review-packet@1',
    produced_by: { role: 'coordinator', skill: 'orchestration@item-pipeline.1' },
    inputs: poolRefs,
    produced_at: at,
    status: 'ready',
    provisional: pools.some((p) => p.provisional),
    content: { construct_spec: pools[0].content.construct_spec, items },
  };
  return coordinator.intake(packet);
}

/** Alias -> item id for a stored packet, for reports to people (the reviewer never gets it). */
export function packetKey(coordinator, packetRef) {
  const packet = coordinator.file(packetRef);
  const key = {};
  for (const ref of packet.inputs) for (const item of coordinator.file(ref).content.items) key[blindId(packet.id, item.id)] = item.id;
  return key;
}

/**
 * Code step after review and rights check: each item both accepted moves to
 * `reviewed`; the rest stay in `draft` with the evidence attached, and the
 * reason is returned so the writer gets the remarks.
 */
export function advanceReviewed(coordinator, itemIds, evidenceRefs, { decision } = {}) {
  const moved = [];
  const held = [];
  // With a person's decision (a rights question decided `independent`, ADR-004) the person performs it, in their own name.
  const actor = decision ? { kind: 'person', name: decision.decided_by } : { kind: 'code', name: 'coordinator' };
  const remarks = decision ? `Rights question ${decision.queue} decided ${decision.option} in ${decision.id}: ${decision.basis ?? '(no basis given)'}` : undefined;
  for (const id of itemIds) {
    const unit = coordinator.unit(id);
    const content = { ...unit.content, evidence: [...unit.content.evidence, ...evidenceRefs] };
    const result = coordinator.transition(id, 'reviewed', actor, { evidence: evidenceRefs, content, ...(decision ? { decision: decision.id, remarks } : {}) });
    if (result.ok) moved.push(id);
    else held.push({ id, reason: result.refusal.detail });
  }
  return { moved, held };
}
