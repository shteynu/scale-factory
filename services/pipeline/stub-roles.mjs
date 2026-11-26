/**
 * Stub roles for the dry run (skills plan, phase 1). They are deterministic
 * code, not agents, and write placeholder text. They exist only to prove
 * that files pass between roles by schema and that a person's transition
 * stays out of reach; nothing they write is an item of any scale.
 *
 * Markers in placeholder text steer the stubs, so the dry run covers the
 * unhappy paths: `[return]` makes the reviewer return an item, `[flag]`
 * makes the rights guard flag it.
 */

const envelope = (step, inputs, at, extra) => ({
  version: 1,
  produced_by: { role: step.role, skill: step.skill },
  model: 'stub',
  inputs: inputs.map((f) => ({ id: f.id, version: f.version })),
  produced_at: at,
  provisional: inputs.some((f) => f.provisional),
  ...extra,
});

export function stubRoles({ definition, at }) {
  const steps = definition.steps;
  return {
    'item-writing': async ({ inputs: [spec] }) => [
      envelope(steps['write-items'], [spec], at(), {
        id: `pool-${spec.content.construct}-writer-a`,
        schema: 'item-pool@1',
        status: 'draft',
        content: {
          construct_spec: { id: spec.id, version: spec.version },
          writer: 'writer-a',
          target_per_facet: 1,
          items: spec.content.facets.flatMap((facet, f) => [0, 1, 2].map((n) => ({
            id: `${spec.content.construct}-${facet.id}-a${n + 1}`,
            facet: facet.id,
            text_en: `Placeholder item ${n + 1} for facet ${facet.id}.${f === 0 && n === 1 ? ' [return]' : ''}${f === 1 && n === 2 ? ' [flag]' : ''}`,
            response_type: 'frequency',
            keying: 'positive',
            rationale: `Placeholder rationale tying item ${n + 1} to facet ${facet.id}.`,
          }))),
        },
      }),
    ],

    'item-review': async ({ inputs: [packet] }) => [
      envelope(steps['review-items'], [packet], at(), {
        id: `review-${packet.id}`,
        schema: 'review@1',
        status: 'done',
        content: {
          packet: { id: packet.id, version: packet.version },
          ratings: packet.content.items.map((item) => {
            const returned = item.text_en.includes('[return]');
            return {
              item: item.id,
              relevance: returned ? 2 : 4,
              other_facet: null,
              neighbor_confusion: null,
              clarity: returned ? 'ambiguous' : 'clear',
              ...(returned ? { ambiguous_words: ['[return]'] } : {}),
              double_barreled: false,
              leading: false,
              other_rule: null,
              verdict: returned ? 'return' : 'accept',
              ...(returned ? { remark: 'Stub remark: the marker makes the wording ambiguous.' } : {}),
            };
          }),
          patterns: [],
        },
      }),
    ],

    'scale-ip-guard': async ({ inputs: [packet] }) => [
      envelope(steps['check-rights'], [packet], at(), {
        id: `rights-${packet.id}`,
        schema: 'rights-check@1',
        status: 'done',
        content: {
          packet: { id: packet.id, version: packet.version },
          comparison_set: [],
          coverage: 'Stub: no comparison set; markers only.',
          results: packet.content.items.map((item) => (item.text_en.includes('[flag]')
            ? { item: item.id, outcome: 'flagged', match: { card: 'stub-card', note: 'Stub match triggered by the marker.' } }
            : { item: item.id, outcome: 'pass' })),
          rights_questions: [],
        },
      }),
    ],
  };
}
