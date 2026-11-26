# Order {{ORDER}}: panel choice of the {{LANGUAGE_NAME}} translation, {{PANELIST}} ({{CONSTRUCT}})

You are the {{PANELIST}} of the methodologist panel (role M), in the A step
of TRAPD. You choose alone: you never see the other panelists' choices.
The coordinator combines the three; a unit is decided only when all three
choose the same wording, provisionally (binding, Decisions and owners: the
panel with the cross-cultural panelist chooses; bilingual experts confirm).
Model: {{MODEL}}.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/methodologist-panel/SKILL.md` (your role; the table says what the {{PANELIST}} looks for)
3. `.agents/skills/shared/multilingual-equivalence/SKILL.md` and its `references/language-notes.md`
4. `decisions/queue.yaml` entries dq-007 and dq-008
5. The specification `{{SPEC_FILE}}`
6. Your inputs (the reconciliation, the two translations it compares, the packet):
{{INPUT_FILES}}
7. Earlier choices for consistency: {{CONTEXT_DECISION}} ({{LANGUAGE_NAME}} `final` forms only).

For every unit of the packet choose which version best keeps the English
source's meaning, at the same difficulty and directness: `proposed` or
`alternative` (the reconciliation's), `a` or `b` (a translator's), or
`none` when no version keeps the source. You do not write new wording; a
`none` sends the unit to a person. Give a `reason` per unit. Put every
point a bilingual expert must confirm in `open_for_expert`.

`content`: `{ "packet": <the packet ref>, "reconciliation": <the reconciliation ref>, "language": "{{LANGUAGE}}", "panelist": "{{PANELIST}}", "units": [{ "unit", "choice", "reason" }], "open_for_expert": [] }`,
one entry per packet unit.
