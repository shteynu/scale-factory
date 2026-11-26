import { createHash } from 'node:crypto';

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

/** The respondent-personas set by the language each persona reads (respondent-personas, The personas). */
export const PERSONAS = { he: ['teacher', 'sales-manager', 'newcomer'], ru: ['immigrant', 'newcomer'] };

const BEFORE_VERIFIED = ['draft', 'reviewed', 'translated', 'interviewed', 'in_pilot'];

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

/** `reviewed -> translated`: a panel decision in each target language that holds a version of this item. */
function translatedGuard(unit, { evidence }) {
  for (const language of ['he', 'ru']) {
    const decisions = evidence.filter((f) => f.schema === 'translation-decision@1' && f.content.language === language);
    if (decisions.length === 0) return `${unit.id}: no panel decision on the ${language} translation in the evidence`;
    if (!decisions.some((d) => d.content.units.some((u) => u.unit === blindId(d.content.packet.id, unit.id)))) {
      return `${unit.id}: the ${language} decision holds no version of this item`;
    }
  }
  return null;
}

export const itemPipeline = {
  name: 'item-pipeline.1',
  unitSchema: 'item@1',
  transitions: [
    { from: null, to: 'draft', by: ROLE('item-writing') },
    { from: 'draft', to: 'reviewed', by: CODE, guard: reviewedGuard },
    { from: 'reviewed', to: 'translated', by: ROLE('methodologist-panel'), provisional: true, guard: translatedGuard },
    { from: 'translated', to: 'interviewed', by: OWNER },
    { from: 'interviewed', to: 'in_pilot', by: OWNER },
    { from: 'in_pilot', to: 'verified', by: OWNER },
    { from: 'in_pilot', to: 'rejected', by: OWNER },
    ...BEFORE_VERIFIED.filter((s) => s !== 'draft').map((from) => ({ from, to: 'draft', by: CODE })),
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
    'review-items': {
      role: 'item-review',
      skill: 'item-review@draft',
      accepts: [{ schema: 'review-packet@1', status: 'ready' }],
      produces: [{ schema: 'review@1', status: 'done' }],
    },
    // TRAPD (multilingual-equivalence): two translators per language, blind
    // to each other; a reconciler per language; the panel adjudicates,
    // provisionally; personas probe the chosen version (a filter).
    ...Object.fromEntries(['he', 'ru'].flatMap((language) => ['a', 'b'].map((t) => [`translate-${language}-${t}`, {
      role: 'item-translation',
      skill: 'item-translation@draft',
      content: { language, translator: `translator-${t}` },
      accepts: [{ schema: 'translation-packet@1', status: 'ready' }],
      produces: [{ schema: 'translation@1', status: 'done' }],
    }]))),
    ...Object.fromEntries(['he', 'ru'].map((language) => [`reconcile-${language}`, {
      role: 'translation-reconciliation',
      skill: 'translation-reconciliation@draft',
      content: { language },
      accepts: [{ schema: 'translation@1', status: 'done' }, { schema: 'translation-packet@1', status: 'ready' }],
      produces: [{ schema: 'reconciliation@1', status: 'done' }],
    }])),
    ...Object.fromEntries(['he', 'ru'].map((language) => [`adjudicate-${language}`, {
      role: 'methodologist-panel',
      skill: 'methodologist-panel@draft',
      content: { language },
      accepts: [{ schema: 'reconciliation@1', status: 'done' }, { schema: 'translation-packet@1', status: 'ready' }],
      produces: [{ schema: 'translation-decision@1', status: 'done' }],
    }])),
    // One step per persona and language, so each persona runs on its own
    // (persona-simulation, Running a probe 4); the set is respondent-personas'.
    ...Object.fromEntries(Object.entries(PERSONAS).flatMap(([language, personas]) => personas.map((persona) => [`probe-${language}-${persona}`, {
      role: 'respondent-personas',
      skill: 'respondent-personas@draft',
      content: { language },
      accepts: [{ schema: 'translation-decision@1', status: 'done' }, { schema: 'translation-packet@1', status: 'ready' }],
      produces: [{ schema: 'persona-report@1', status: 'done' }],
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
export function advanceReviewed(coordinator, itemIds, evidenceRefs) {
  const moved = [];
  const held = [];
  for (const id of itemIds) {
    const unit = coordinator.unit(id);
    const content = { ...unit.content, evidence: [...unit.content.evidence, ...evidenceRefs] };
    const result = coordinator.transition(id, 'reviewed', { kind: 'code', name: 'coordinator' }, { evidence: evidenceRefs, content });
    if (result.ok) moved.push(id);
    else held.push({ id, reason: result.refusal.detail });
  }
  return { moved, held };
}
