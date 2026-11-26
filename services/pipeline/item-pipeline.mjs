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

const BEFORE_VERIFIED = ['draft', 'reviewed', 'translated', 'interviewed', 'in_pilot'];

/** Latest rating for `itemId` in the evidence files of the given schema. */
function findings(evidence, schema, itemId, list, key = 'item') {
  return evidence.filter((f) => f.schema === schema).flatMap((f) => f.content[list]).filter((r) => r[key] === itemId);
}

function reviewedGuard(unit, { evidence }) {
  const reviews = findings(evidence, 'review@1', unit.id, 'ratings');
  const rights = findings(evidence, 'rights-check@1', unit.id, 'results');
  if (reviews.length === 0) return `${unit.id}: no content review in the evidence`;
  if (rights.length === 0) return `${unit.id}: no rights check in the evidence`;
  if (!reviews.every((r) => r.verdict === 'accept')) return `${unit.id}: the content review did not accept it`;
  if (!rights.every((r) => r.outcome === 'pass')) return `${unit.id}: the rights check flagged it`;
  return null;
}

export const itemPipeline = {
  name: 'item-pipeline.1',
  unitSchema: 'item@1',
  transitions: [
    { from: null, to: 'draft', by: ROLE('item-writing') },
    { from: 'draft', to: 'reviewed', by: CODE, guard: reviewedGuard },
    // Phase 3 adds a guard here: a reconciled translation file must be in
    // the evidence. Until then only the dry-run stub uses this transition.
    { from: 'reviewed', to: 'translated', by: ROLE('methodologist-panel'), provisional: true },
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
export function buildReviewPacket(coordinator, poolRefs, { id, at }) {
  const pools = poolRefs.map((ref) => coordinator.file(ref));
  const specs = new Set(pools.map((p) => `${p.content.construct_spec.id}@${p.content.construct_spec.version}`));
  if (specs.size !== 1) throw new Error('pools for one packet must come from the same specification');
  const order = (itemId) => createHash('sha256').update(itemId).digest('hex');
  const items = pools
    .flatMap((p) => p.content.items)
    .map(({ id: itemId, facet, text_en, response_type, keying }) => ({ id: itemId, facet, text_en, response_type, keying }))
    .sort((a, b) => order(a.id).localeCompare(order(b.id)));
  const packet = {
    id,
    version: 1,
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
