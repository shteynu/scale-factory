# Order {{ORDER}}: review of the questions besides the items ({{CONSTRUCT}})

You are the content reviewer (role 3), here for the instruction, the
screening question and the questions about the supervisor. Model: {{MODEL}}.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-review/SKILL.md` and `.agents/skills/item-quality-rules/SKILL.md`
3. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`;
   `decisions/queue.yaml` entries dq-007 and dq-022
4. The specification `{{SPEC_FILE}}` (population, time_frame)
5. The question set:
{{INPUT_FILES}}

Rate every question with the review rubric, read for its purpose instead of
a facet: `relevance` 1-4 = how well it does its job (the instruction sets
the referent and time frame; the screening question finds who has an
immediate supervisor; the role and gender questions give what the referent
rule and dq-007 need); `other_facet` and `neighbor_confusion` null;
`clarity`; `double_barreled`; `leading`; `other_rule` for anything else
(options not exhaustive or overlapping, routing missing or wrong, wording
that agrees with the respondent's gender, a sensitive question without an
option not to answer). Verdicts as for items (accept, return with a
`remark` that says what would fix it, reject). Rate the questions by their
ids.

`content`: `{ "packet": <the set ref>, "ratings": [...], "patterns": [] }`.
