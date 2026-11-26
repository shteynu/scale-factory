import { decisionMark } from './decisions.mjs';
import { blindId } from './item-pipeline.mjs';

/**
 * Rework of returned items (item-writing, Rework; scale-domain-foundations,
 * Item statuses: any status before `verified` -> `draft`, the original
 * writer reworks it). All of it is code between role steps:
 *
 * - `remarkIndex` collects, from the stored files, every remark addressed to
 *   an item's English text: a review rating with verdict `return`, a persona
 *   flag with `return_to: writer`, a reconciliation's `source_feedback`. A
 *   `reject` is not a remark (dq-014); a rights flag is the owner's question
 *   (dq-018), not a writer's.
 * - A remark is open while the item still has the text it was about and no
 *   rework packet has carried it to the writer yet.
 * - `buildReworkPackets` writes one `rework-packet@1` (@2 when it carries a person's decision) per writer, with only
 *   that writer's items (item-writing, Independence).
 * - `applyRework` turns the writer's `item-rework@1` into new versions:
 *   `revise` -> a new version in `draft` with the new text and without the
 *   old translations; `keep` -> a new version in `draft` with the same text
 *   if the item is in draft (it is reviewed again), otherwise nothing changes
 *   and the remark counts as answered (ADR-002, open question 1).
 * - `buildRoundReviewPacket` puts the items that need review into a blind
 *   review packet of their own round.
 *
 * Remarks are also collected for the source units that are not items (the
 * instruction): `sourceRemarks`, for the writer of the questions.
 */

const ref = (f) => ({ id: f.id, version: f.version });
const key = (r) => `${r.id}@${r.version}`;

function latestFiles(store) {
  return store.ids().map((id) => store.latest(id)).filter(Boolean);
}

/** item id -> { alias, text_en } for the units of a review or translation packet. */
function packetUnits(store, packet) {
  const out = new Map();
  const itemIds = packet.inputs.flatMap((r) => {
    const input = store.get(r.id, r.version);
    if (input?.schema === 'item-pool@1') return input.content.items.map((i) => i.id);
    if (input?.schema === 'item@1') return [input.id];
    return [];
  });
  const units = packet.schema === 'review-packet@1' ? packet.content.items : packet.content.units;
  for (const itemId of itemIds) {
    const alias = blindId(packet.id, itemId);
    const unit = units.find((u) => u.id === alias);
    if (unit) out.set(itemId, { alias, text_en: unit.text_en });
  }
  // A question of a later round and its options: remarks go to `source:<question id>`, with the question's text.
  for (const r of packet.inputs) {
    const q = store.get(r.id, r.version);
    if (q?.schema !== 'question@1') continue;
    const alias = blindId(packet.id, q.id);
    if (units.some((u) => u.id === alias)) out.set(`source:${q.id}`, { alias, text_en: q.content.text_en });
    for (const o of q.content.options) {
      const optionAlias = blindId(packet.id, `${q.id}--${o.id}`);
      if (units.some((u) => u.id === optionAlias)) out.set(`source:${q.id}--${o.id}`, { alias: optionAlias, text_en: o.text_en, question: q.id });
    }
  }
  for (const unit of units) if (['instruction'].includes(unit.kind) && unit.id === unit.kind) out.set(`source:${unit.id}`, { alias: unit.id, text_en: unit.text_en });
  return out;
}

/**
 * Every remark in the store, by item id (and `source:<unit>` for source
 * units), each with the English text it was about.
 */
export function remarkIndex(store) {
  const index = new Map();
  const add = (itemId, remark) => {
    if (!index.has(itemId)) index.set(itemId, []);
    index.get(itemId).push(remark);
  };
  const byAlias = (units, alias) => [...units.entries()].find(([, u]) => u.alias === alias);
  for (const file of latestFiles(store)) {
    if (file.schema === 'review@1') {
      const packet = store.get(file.content.packet.id, file.content.packet.version);
      if (packet?.schema !== 'review-packet@1') continue;
      const units = packetUnits(store, packet);
      for (const r of file.content.ratings.filter((x) => x.verdict === 'return')) {
        const hit = byAlias(units, r.item);
        if (hit) add(hit[0], { from: 'review', file: ref(file), unit: r.item, text: r.remark ?? `returned: ${JSON.stringify({ clarity: r.clarity, other_rule: r.other_rule })}`, text_en: hit[1].text_en });
      }
    }
    if (file.schema === 'reconciliation@1') {
      const translation = store.get(file.content.translations.a.id, file.content.translations.a.version);
      const packet = translation && store.get(translation.content.packet.id, translation.content.packet.version);
      if (!packet) continue;
      const units = packetUnits(store, packet);
      for (const f of file.content.source_feedback) {
        const hit = byAlias(units, f.unit);
        if (hit) add(hit[0], { from: 'reconciliation', file: ref(file), unit: f.unit, text: `${file.content.language} reconciler: ${f.note}`, text_en: hit[1].text_en });
      }
    }
    if (file.schema === 'persona-report@1') {
      const decision = store.get(file.content.decision.id, file.content.decision.version);
      const packet = decision && store.get(decision.content.packet.id, decision.content.packet.version);
      if (!packet) continue;
      const units = packetUnits(store, packet);
      for (const f of file.content.flags.filter((x) => x.return_to === 'writer')) {
        const hit = byAlias(units, f.unit);
        if (hit) add(hit[0], { from: 'persona', file: ref(file), unit: f.unit, text: `${file.content.language} persona ${file.content.persona.id} (simulated): ${f.reason}`, text_en: hit[1].text_en });
      }
    }
  }
  return index;
}

const isReworkPacket = (f) => f?.schema === 'rework-packet@1' || f?.schema === 'rework-packet@2';

/** Remarks already carried to a writer: `<file>@<version>|<unit>`. */
function carried(store) {
  const done = new Set();
  for (const file of latestFiles(store).filter(isReworkPacket)) {
    for (const item of file.content.items) for (const r of item.remarks) if (r.file) done.add(`${key(r.file)}|${r.unit}`);
  }
  return done;
}

/**
 * Persons' decisions already carried to a writer (ADR-004): `<dl>|<item id>`
 * -> `{ packet, version }`, the packet that carried it and the item version
 * it listed. A decision is carried once per item.
 */
export function carriedDecisions(store) {
  const out = new Map();
  for (const file of latestFiles(store).filter(isReworkPacket)) {
    for (const item of file.content.items) if (item.person_decision) out.set(`${item.person_decision.id}|${item.id}`, { packet: ref(file), version: item.version });
  }
  return out;
}

/** Open remarks on the current text of an item. */
export function openRemarks(store, itemId, { index = remarkIndex(store), done = carried(store) } = {}) {
  const unit = store.latest(itemId);
  if (!unit || !['draft', 'reviewed', 'translated'].includes(unit.status)) return [];
  return (index.get(itemId) ?? [])
    .filter((r) => r.text_en === unit.content.text_en && !done.has(`${key(r.file)}|${r.unit}`))
    .map(({ text_en, ...r }) => r);
}

/** Open remarks on a source unit that is not an item (for the writer of the questions). */
export function sourceRemarks(store, unitId, { index = remarkIndex(store) } = {}) {
  return (index.get(`source:${unitId}`) ?? []).map(({ text_en, ...r }) => ({ ...r, text_en }));
}

/**
 * Code step: one rework packet per writer with open remarks. Idempotent: a
 * remark in a stored packet is no longer open. Returns the packet refs made.
 *
 * `person` (ADR-004) maps an item id to a person's decision that sends it to
 * its writer: `{ decision: { id, queue_entry, option, decided_by,
 * delegated_under, basis }, remarks? }` (a rework cap decided `rework`, a
 * rights question decided `paraphrase`). Such an item is carried with its
 * open remarks and the decision's remarks, once per decision, in a
 * rework-packet@2; `lineage` (the decision and the log entries it
 * supersedes) counts a superseded decision already carried as carried.
 */
export function buildReworkPackets(coordinator, { construct, at, skip = new Set(), person = new Map() }) {
  const store = coordinator.store;
  const index = remarkIndex(store);
  const done = carried(store);
  const decided = carriedDecisions(store);
  const byWriter = new Map();
  for (const id of store.ids()) {
    const unit = store.latest(id);
    if (unit?.schema !== 'item@1' || unit.content.construct !== construct || skip.has(id)) continue;
    const p = person.get(id);
    const decision = p && !(p.lineage ?? [p.decision.id]).some((dl) => decided.has(`${dl}|${id}`)) ? p.decision : null;
    const open = openRemarks(store, id, { index, done });
    const extra = decision ? (p.remarks ?? []) : [];
    const remarks = [...open, ...extra];
    if (decision && remarks.length === 0) remarks.push({ from: 'decision', decision: decision.id, text: `${decision.queue_entry} decided ${decision.option} in ${decisionMark(decision)}: ${decision.basis ?? '(no basis given)'}` });
    if (remarks.length === 0) continue;
    if (!byWriter.has(unit.content.writer)) byWriter.set(unit.content.writer, []);
    byWriter.get(unit.content.writer).push({ unit, remarks, decision });
  }
  const made = [];
  for (const [writer, entries] of [...byWriter.entries()].sort()) {
    const prefix = `rework-${construct}-${writer}-r`;
    // Next round after the highest packet round (not a count of ids: the writer's `-answer` files share the prefix).
    const rounds = store.ids().filter((id) => id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length))).map((id) => Number(id.slice(prefix.length)));
    const round = Math.max(0, ...rounds) + 1;
    const specs = new Set(entries.map(({ unit }) => key(coordinator.file(unit.content.pool).content.construct_spec)));
    if (specs.size !== 1) throw new Error(`${writer}: items to rework come from more than one specification`);
    const spec = coordinator.file(entries[0].unit.content.pool).content.construct_spec;
    const remarkFiles = entries.flatMap((e) => e.remarks.filter((r) => r.file).map((r) => r.file));
    const withDecision = entries.some((e) => e.decision);
    const inputs = [...entries.map((e) => ref(e.unit)), ...remarkFiles].filter((r, i, all) => all.findIndex((o) => key(o) === key(r)) === i);
    made.push(coordinator.intake({
      id: `${prefix}${round}`,
      version: 1,
      schema: withDecision ? 'rework-packet@2' : 'rework-packet@1',
      produced_by: { role: 'coordinator', skill: 'orchestration@item-pipeline.1' },
      inputs,
      produced_at: at,
      status: 'ready',
      provisional: entries.some((e) => e.unit.provisional || e.decision?.provisional),
      content: {
        construct_spec: spec,
        writer,
        items: entries.sort((a, b) => a.unit.id.localeCompare(b.unit.id)).map(({ unit, remarks, decision }) => ({
          id: unit.id, version: unit.version, status: unit.status, facet: unit.content.facet, text_en: unit.content.text_en,
          response_type: unit.content.response_type, keying: unit.content.keying, rationale: unit.content.rationale, remarks,
          ...(decision ? { person_decision: decision } : {}),
        })),
      },
    }));
  }
  return made;
}

/**
 * Code step after a writer's rework is stored: new versions as the rework
 * says. Idempotent: an item that already carries this rework in its
 * `rework_notes` is skipped. An item whose English text changed since the
 * packet is `stale` (reported, not applied).
 */
export function applyRework(coordinator, reworkRef) {
  const rework = coordinator.file(reworkRef);
  const packetRef = rework.content.packet;
  const packet = coordinator.file(packetRef);
  const returned = [];
  const kept = [];
  const refused = [];
  const stale = [];
  for (const entry of rework.content.items) {
    const listed = packet.content.items.find((i) => i.id === entry.id);
    const unit = coordinator.unit(entry.id);
    if (!listed) continue;
    if ((unit.content.rework_notes ?? []).some((n) => n.rework.id === reworkRef.id && n.rework.version === reworkRef.version)) continue;
    // The packet's text is the one the remarks were about; a later version with that text (reviewed or translated since) still takes the rework.
    if (unit.version !== listed.version && unit.content.text_en !== listed.text_en) {
      stale.push({ id: entry.id, reason: `${entry.id} has other English text than ${packetRef.id} listed (now @${unit.version}); the rework is not applied` });
      continue;
    }
    if (entry.action === 'keep' && unit.status !== 'draft') {
      kept.push(entry.id);
      continue;
    }
    const { translations, ...base } = unit.content;
    // A rewrite after a rights question (ADR-004): the writer's old resemblance flag was about the old text; the
    // writer flags the new one again if it still resembles a published item.
    const rightsRewrite = entry.action === 'revise' && listed.person_decision && listed.remarks.some((r) => r.from === 'rights');
    const { close_to_existing: oldFlag, ...rest } = base;
    // The rewrite answers a rights question no person has looked at in the new text: marked until the owner confirms.
    const d = listed.person_decision;
    const rightsHistory = rightsRewrite ? [...(rest.rights_history ?? []), {
      queue_entry: d.queue_entry, decision: d.id, option: d.option, decided_by: d.decided_by, delegated_under: d.delegated_under,
      previous_version: unit.version, previous_text_en: unit.content.text_en, mark: rightsMark(d),
    }] : rest.rights_history;
    const content = {
      ...rest,
      ...(rightsHistory ? { rights_history: rightsHistory } : {}),
      ...(oldFlag && !rightsRewrite ? { close_to_existing: oldFlag } : {}),
      ...(entry.action === 'revise' ? { text_en: entry.text_en, rationale: entry.rationale, keying: entry.keying ?? unit.content.keying } : {}),
      ...(entry.close_to_existing ? { close_to_existing: entry.close_to_existing } : {}),
      evidence: [...unit.content.evidence, reworkRef],
      rework_notes: [...(unit.content.rework_notes ?? []), { rework: reworkRef, action: entry.action, note: entry.note, previous_text_en: unit.content.text_en }],
    };
    const result = coordinator.transition(entry.id, 'draft', { kind: 'code', name: 'coordinator' }, {
      evidence: [reworkRef, packetRef],
      content,
      remarks: `Rework by ${rework.content.writer} (${entry.action}): ${entry.note}`,
    });
    if (result.ok) returned.push(entry.id);
    else refused.push({ id: entry.id, reason: result.refusal.detail });
  }
  return { returned, kept, refused, stale };
}

/** The mark on a version rewritten after a rights question (review of dq-027, I6). */
export function rightsMark(d) {
  return `Rewritten after the rights question ${d.queue_entry} was answered by a rewrite under ${decisionMark(d)}; the new text passed only the automated check, not the owner.`;
}

/**
 * Content checks for the rework packets beyond their schemas (ADR-004): a
 * remark from a file names the file (and, for a blind source, its unit), a
 * remark from a decision names the decision, and a rework-packet@2 carries a
 * person's decision on at least one item.
 */
function remarkProblems(where, r, { unitFrom }) {
  const out = [];
  if (r.from === 'decision' && !r.decision) out.push(`${where}: a remark from a decision names its decision`);
  if (r.from !== 'decision' && !r.file) out.push(`${where}: a remark from ${r.from} names its file`);
  if (unitFrom.includes(r.from) && !r.unit) out.push(`${where}: a remark from ${r.from} names its unit`);
  return out;
}
export const packetChecks = {
  'rework-packet@2': (file) => [
    ...file.content.items.flatMap((i) => i.remarks.flatMap((r, n) => remarkProblems(`${i.id} remark ${n + 1}`, r, { unitFrom: ['review', 'reconciliation', 'persona'] }))),
    ...(file.content.items.some((i) => i.person_decision) ? [] : ['a rework-packet@2 carries a person\'s decision on at least one item (else it is a rework-packet@1)']),
  ],
  'question-rework-packet@1': (file) => file.content.questions.flatMap((q) => q.remarks.flatMap((r, n) => remarkProblems(`${q.id} remark ${n + 1}`, r, { unitFrom: ['reconciliation', 'persona'] }))),
};

/** Item versions in a review packet: items @1 for a packet built from pools, else its item inputs. */
export function reviewedVersions(store, packet) {
  return packet.inputs.flatMap((r) => {
    const input = store.get(r.id, r.version);
    if (input?.schema === 'item-pool@1') return input.content.items.map((i) => `${i.id}@1`);
    if (input?.schema === 'item@1') return [key(r)];
    return [];
  });
}

/** Draft items of a construct whose current version has been in no review packet. */
export function itemsNeedingReview(store, construct) {
  const packets = latestFiles(store).filter((f) => f.schema === 'review-packet@1');
  const covered = new Set(packets.flatMap((p) => {
    const all = [];
    for (let v = 1; v <= p.version; v++) {
      const file = store.get(p.id, v);
      if (file) all.push(...reviewedVersions(store, file));
    }
    return all;
  }));
  return store.ids()
    .map((id) => store.latest(id))
    .filter((u) => u?.schema === 'item@1' && u.content.construct === construct && u.status === 'draft' && !covered.has(key(u)))
    .map((u) => u.id);
}

/** Code step: a blind review packet of a later round, from item versions. */
export function buildRoundReviewPacket(coordinator, itemIds, { id, at }) {
  const units = itemIds.map((itemId) => coordinator.unit(itemId));
  const specs = new Set(units.map((u) => key(coordinator.file(u.content.pool).content.construct_spec)));
  if (specs.size !== 1) throw new Error(`${id}: items from more than one specification`);
  const items = units
    .map((u) => ({ id: blindId(id, u.id), facet: u.content.facet, text_en: u.content.text_en, response_type: u.content.response_type, keying: u.content.keying }))
    .sort((a, b) => a.id.localeCompare(b.id));
  return coordinator.intake({
    id,
    version: 1,
    schema: 'review-packet@1',
    produced_by: { role: 'coordinator', skill: 'orchestration@item-pipeline.1' },
    inputs: units.map(ref),
    produced_at: at,
    status: 'ready',
    provisional: units.some((u) => u.provisional),
    content: { construct_spec: coordinator.file(units[0].content.pool).content.construct_spec, items },
  });
}
