# Order {{ORDER}}: the questions besides the items, {{WRITER}} ({{CONSTRUCT}})

You are the writer (role 2) of the questionnaire units that are not items:
the instruction, the screening question, and the two questions about the
supervisor. Model: {{MODEL}}.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-writing/SKILL.md` and `.agents/skills/item-quality-rules/SKILL.md`
3. `.agents/skills/scale-domain-foundations/SKILL.md`
4. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`;
   `decisions/queue.yaml` entries dq-007 (Hebrew gender strategy; its
   provisional choice says the questionnaire asks the supervisor's gender
   once) and dq-022 (the supervisor definition for teachers; provisional
   choice: keep one definition)
5. The approved specification `{{SPEC_FILE}}`: population (the referent
   rule, the screening, the role question), time_frame, response_type,
   handoff_notes
6. Your inputs:
{{INPUT_FILES}}

{{ID_NOTE}}

Write exactly five questions, one of each `kind`:
- `instruction`: what the items are about and the time frame; no options.
  The coordinator drafted this text in phase 3, no writer or reviewer has
  seen it: "{{DRAFT_INSTRUCTION}}". Remarks on it:
{{INSTRUCTION_REMARKS}}
  Rewrite or keep it; say in `rationale` what you changed and why.
- `screening`: whether the respondent has an immediate supervisor in the
  specification's sense; options and `routing` (what happens on each answer,
  for example that the supervisor-support items are skipped).
- `referent-role`: the supervisor's role, with options that fit both
  schools and businesses and an "other" option.
- `referent-gender`: the supervisor's gender, asked once, so that the Hebrew
  items can agree with it (dq-007); neutral wording, an option for not
  saying, and `routing` for that option (which form is shown).
- `referent-tenure`: how long the respondent has worked with this
  supervisor, with options that separate the specification's time-frame
  cases (under four weeks is flagged; under the time frame, the respondent
  answers about the time since they started with the supervisor), and
  `routing` that says which answer is flagged.

Every question: short, plain English that carries into Hebrew and Russian;
no question that agrees with the respondent's own gender; a one-sentence
`rationale` tied to the specification. Option ids: short lowercase words.
If you answer a review, change only what it returns and say how in each
`rationale`.

`content`: `{ "construct_spec": <the spec ref>, "writer": "{{WRITER}}", "questions": [{ "id", "kind", "text_en", "options": [{ "id", "text_en" }], "routing"?, "rationale" }] }`.
Question ids: `<construct abbreviation>-q-<kind>`.
