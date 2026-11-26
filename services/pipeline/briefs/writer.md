# Order {{ORDER}}: item pool, {{WRITER}} ({{CONSTRUCT}})

You are ONE of two independent item writers (role 2). You never see the
other writer's pool, any earlier pool, or the review. Model: {{MODEL}}.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-writing/SKILL.md` (your role)
3. `.agents/skills/item-quality-rules/SKILL.md`, `.agents/skills/scale-domain-foundations/SKILL.md`
4. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`
5. The approved specification:
{{INPUT_FILES}}

Do not read `corpus/comparison/`, any published scale's items, or any other
file under `runs/`. Write from the specification alone.

Target 3 items per facet in the final scale; write 5 per facet. Every item:
one facet, English text under about 20 words, `response_type` from the
specification, `keying`, a one-sentence `rationale`. Item ids:
`<construct abbreviation>-<facet>-{{WRITER_LETTER}}<n>`. If an item reminds
you of a published scale's item, set `close_to_existing` to which one.

`content`: `{ "construct_spec": <the spec ref>, "writer": "{{WRITER}}", "target_per_facet": 3, "items": [...] }`.
