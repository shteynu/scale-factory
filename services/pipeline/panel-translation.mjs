import { TRANSLATION_PANELISTS } from './item-pipeline.mjs';

/**
 * The A step of TRAPD by the methodologist panel (binding, Decisions and
 * owners: choose a translation - the panel with the cross-cultural
 * panelist, provisionally; methodologist-panel, Combining). Three panelists
 * each choose, alone, per unit, among the versions the reconciliation and
 * the two translations hold; the coordinator combines:
 *
 * - all three choices resolve to the same forms -> the unit is decided,
 *   provisionally, with all three reasons;
 * - anything else (a `none`, a disagreement, a choice of an alternative the
 *   reconciliation does not hold) -> the unit is split: no decision, and the
 *   items or questions that need it wait for a person (queue entry).
 *
 * Forms are compared, not labels: `proposed` and `a` agree when the
 * reconciler proposed translator a's wording unchanged.
 */

const ref = (f) => ({ id: f.id, version: f.version });
const canonical = (forms) => JSON.stringify(Object.keys(forms).sort().map((k) => [k, forms[k]]));

/** The forms and depends_on a choice names for one unit, or null. */
export function resolveChoice(choice, unitId, { reconciliation, translations }) {
  const rec = reconciliation.content.units.find((u) => u.unit === unitId);
  if (choice === 'proposed' && rec) return { forms: rec.proposed, depends_on: rec.depends_on };
  if (choice === 'alternative' && rec?.alternative) return { forms: rec.alternative, depends_on: rec.depends_on };
  if (choice === 'a' || choice === 'b') {
    const u = translations[choice].content.units.find((x) => x.unit === unitId);
    if (u) return { forms: u.forms, depends_on: u.depends_on };
  }
  return null;
}

/** Combines three translation-rating@1 files of one language into `{ units, split, open_for_expert }`. */
export function combineTranslationRatings(ratings, { reconciliation, translations, packet }) {
  const byPanelist = new Map(ratings.map((r) => [r.content.panelist, r]));
  if (byPanelist.size !== TRANSLATION_PANELISTS.length || !TRANSLATION_PANELISTS.every((p) => byPanelist.has(p))) {
    throw new Error(`combine: need one rating from each of ${TRANSLATION_PANELISTS.join(', ')}`);
  }
  const languages = new Set(ratings.map((r) => r.content.language));
  if (languages.size !== 1 || !languages.has(reconciliation.content.language)) throw new Error('combine: the ratings and the reconciliation are of different languages');
  for (const r of ratings) {
    if (r.content.reconciliation.id !== reconciliation.id || r.content.reconciliation.version !== reconciliation.version) throw new Error(`combine: ${r.id} rates another reconciliation`);
  }
  const units = [];
  const split = [];
  for (const { id: unitId } of packet.content.units) {
    const per = Object.fromEntries(TRANSLATION_PANELISTS.map((p) => [p, byPanelist.get(p).content.units.find((u) => u.unit === unitId)]));
    if (Object.values(per).some((u) => !u)) throw new Error(`combine: a rating misses ${unitId}`);
    const choices = Object.fromEntries(TRANSLATION_PANELISTS.map((p) => [p, per[p].choice]));
    const reasons = Object.fromEntries(TRANSLATION_PANELISTS.map((p) => [p, per[p].reason]));
    const resolved = TRANSLATION_PANELISTS.map((p) => resolveChoice(per[p].choice, unitId, { reconciliation, translations }));
    const agreed = resolved.every((r) => r) && new Set(resolved.map((r) => canonical(r.forms))).size === 1;
    if (agreed) {
      const dependsOn = [...new Set(resolved.flatMap((r) => r.depends_on))].sort();
      units.push({ unit: unitId, choices, final: resolved[0].forms, reasons, depends_on: dependsOn });
    } else {
      split.push({ unit: unitId, choices, reasons });
    }
  }
  const openForExpert = TRANSLATION_PANELISTS.flatMap((p) => byPanelist.get(p).content.open_for_expert.map((o) => `${p}: ${o}`));
  return { units, split, open_for_expert: openForExpert };
}

/**
 * Code step: writes translation-decision@2 for one language from the three
 * rating refs. `queueEntry` names the queue entry for the split units (null
 * when nothing is split).
 */
export function recordTranslationDecision(coordinator, ratingRefs, { id, at, queueEntry = null }) {
  const ratings = ratingRefs.map((r) => coordinator.file(r));
  const recRef = ratings[0].content.reconciliation;
  const reconciliation = coordinator.file(recRef);
  const packet = coordinator.file(ratings[0].content.packet);
  const translations = { a: coordinator.file(reconciliation.content.translations.a), b: coordinator.file(reconciliation.content.translations.b) };
  const combined = combineTranslationRatings(ratings, { reconciliation, translations, packet });
  if (combined.split.length && !queueEntry) throw new Error(`${id}: ${combined.split.length} split units need a queue entry`);
  return coordinator.intake({
    id,
    version: 1,
    schema: 'translation-decision@2',
    produced_by: { role: 'coordinator', skill: 'orchestration@item-pipeline.1' },
    inputs: [...ratingRefs, recRef, ref(packet)],
    produced_at: at,
    status: 'done',
    provisional: true,
    content: {
      packet: ref(packet),
      reconciliation: recRef,
      language: reconciliation.content.language,
      ratings: ratingRefs,
      ...combined,
      queue_entry: combined.split.length ? queueEntry : null,
    },
  });
}
