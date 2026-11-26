/**
 * The specification pipeline: construct analysis (role 1), then the
 * methodologist panel (role M) rates the specification blind and
 * independently, the coordinator combines the ratings, and a unanimous
 * approval moves the specification to `approved`, provisionally
 * (methodologist-panel; binding, Decisions and owners: approve a construct
 * specification, provisional allowed).
 *
 * The citation check is not part of this definition: it is a content check
 * the coordinator runs on every construct-spec@1 file wherever it enters the
 * store (`contentChecks`, see citations.mjs).
 */

export const PANELISTS = ['psychometrician', 'subject-expert', 'cross-cultural'];

/**
 * Panel rounds before the loop stops: after this many versions without a
 * unanimous approval, the specification goes to a person through the
 * decision queue instead of another revision (agent-foundations,
 * Escalation). A run-budget rule of this coordinator, not of the panel skill.
 */
export const MAX_SPEC_ROUNDS = 3;

const ref = (file) => ({ id: file.id, version: file.version });
const sameRef = (a, b) => a.id === b.id && a.version === b.version;

function approvedGuard(unit, { evidence }) {
  const decisions = evidence.filter((f) => f.schema === 'panel-decision@1' && sameRef(f.content.subject, unit));
  if (decisions.length === 0) return `${unit.id}@${unit.version}: no panel decision on this version in the evidence`;
  if (!decisions.every((d) => d.content.outcome === 'approve')) return `${unit.id}@${unit.version}: the panel did not approve it unanimously`;
  return null;
}

const panelStep = (panelist) => ({
  role: `panel-${panelist}`,
  skill: 'methodologist-panel@draft',
  accepts: [{ schema: 'construct-spec@1', status: 'proposed' }],
  produces: [{ schema: 'panel-rating@1', status: 'done' }],
});

export const specPipeline = {
  name: 'spec-pipeline.1',
  unitSchema: 'construct-spec@1',
  transitions: [
    // The analyst's file enters through the specify-construct step in
    // `proposed`; the only transition is the panel's approval.
    { from: 'proposed', to: 'approved', by: { kind: 'role', name: 'methodologist-panel' }, provisional: true, guard: approvedGuard },
  ],
  steps: {
    'specify-construct': {
      role: 'construct-analysis',
      skill: 'construct-analysis@draft',
      accepts: [],
      produces: [{ schema: 'construct-spec@1', status: 'proposed' }],
    },
    // After a `revise` decision the analyst writes the next version from
    // the specification and the panel's combined changes.
    'revise-construct': {
      role: 'construct-analysis',
      skill: 'construct-analysis@draft',
      accepts: [{ schema: 'construct-spec@1', status: 'proposed' }, { schema: 'panel-decision@1', status: 'done' }],
      produces: [{ schema: 'construct-spec@1', status: 'proposed' }],
    },
    ...Object.fromEntries(PANELISTS.map((p) => [`rate-spec-${p}`, panelStep(p)])),
  },
};

/**
 * Combines the three panelists' ratings of one specification version
 * (methodologist-panel, Combining). Unanimous approve -> `approve`;
 * unanimous reject -> `reject`; no reject and at least one requested change
 * -> `revise` (back to the analyst with the changes); anything else ->
 * `split`, a question for a person. Every outcome is provisional.
 */
export function combineRatings(ratings) {
  const byPanelist = new Map(ratings.map((r) => [r.content.panelist, r]));
  if (byPanelist.size !== PANELISTS.length || !PANELISTS.every((p) => byPanelist.has(p))) {
    throw new Error(`combine: need one rating from each of ${PANELISTS.join(', ')}`);
  }
  const subjects = new Set(ratings.map((r) => `${r.content.subject.id}@${r.content.subject.version}`));
  if (subjects.size !== 1) throw new Error('combine: the ratings are of different files');
  const verdicts = Object.fromEntries(PANELISTS.map((p) => [p, byPanelist.get(p).content.verdict]));
  const values = Object.values(verdicts);
  let outcome;
  if (values.every((v) => v === 'approve')) outcome = 'approve';
  else if (values.every((v) => v === 'reject')) outcome = 'reject';
  else if (!values.includes('reject')) outcome = 'revise';
  else outcome = 'split';
  const questionIds = [...new Set(ratings.flatMap((r) => (r.content.open_questions ?? []).map((q) => q.id)))].sort();
  const openQuestions = questionIds.map((id) => {
    const choices = PANELISTS.map((p) => (byPanelist.get(p).content.open_questions ?? []).find((q) => q.id === id)?.choice ?? 'none');
    return { id, choices, agreed: choices.every((c) => c === choices[0] && c !== 'none') };
  });
  return {
    subject: ratings[0].content.subject,
    ratings: PANELISTS.map((p) => ref(byPanelist.get(p))),
    verdicts,
    outcome,
    changes: PANELISTS.flatMap((p) => byPanelist.get(p).content.changes.map((c) => `${p}: ${c}`)),
    open_questions: openQuestions,
  };
}

/** Code step: writes the panel-decision@1 file for the given rating refs. */
export function recordPanelDecision(coordinator, ratingRefs, { id, at, queueEntry = null }) {
  const ratings = ratingRefs.map((r) => coordinator.file(r));
  const combined = combineRatings(ratings);
  // methodologist-panel, Combining: a split, and a rejection, go to a person through a queue entry.
  if (['split', 'reject'].includes(combined.outcome) && !queueEntry) throw new Error(`${id}: outcome ${combined.outcome} needs a queue entry for a person`);
  return coordinator.intake({
    id,
    version: 1,
    schema: 'panel-decision@1',
    produced_by: { role: 'coordinator', skill: 'orchestration@spec-pipeline.1' },
    inputs: ratingRefs,
    produced_at: at,
    status: 'done',
    provisional: true,
    content: { ...combined, queue_entry: queueEntry },
  });
}
