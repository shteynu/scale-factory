# Order questions-supervisor-support-v3: the questions besides the items, writer-q (supervisor-support)

You are the writer (role 2) of the questionnaire units that are not items:
the instruction, the screening question, and the two questions about the
supervisor. Model: claude-sonnet-5-5.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-writing/SKILL.md` and `.agents/skills/item-quality-rules/SKILL.md`
3. `.agents/skills/scale-domain-foundations/SKILL.md`
4. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`;
   `decisions/queue.yaml` entries dq-007 (Hebrew gender strategy; its
   provisional choice says the questionnaire asks the supervisor's gender
   once) and dq-022 (the supervisor definition for teachers; provisional
   choice: keep one definition)
5. The approved specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json`: population (the referent
   rule, the screening, the role question), time_frame, response_type,
   handoff_notes
6. Your inputs:
- `runs/supervisor-support/store/files/questions-supervisor-support@2.json`
- `runs/supervisor-support/store/files/review-questions-supervisor-support-v2@1.json`

The file's id is `questions-supervisor-support` and its version is 3: a new version of the set, answering the review `runs/supervisor-support/store/files/review-questions-supervisor-support-v2@1.json`.

Write exactly five questions, one of each `kind`:
- `instruction`: what the items are about and the time frame; no options.
  The coordinator drafted this text in phase 3, no writer or reviewer has
  seen it: "The questions below are about your immediate supervisor: the one person who assigns and oversees most of your daily work. Thinking about the past three months, how often did your supervisor do each of the following? If you have worked with this supervisor for less than three months, think about the time since you started.". Remarks on it:
- he persona teacher (simulated): Simulated teacher: the definition of the supervisor as the person who assigns most daily work does not fit a school teacher, whose daily work comes from the timetable and the principal. The subject coordinator is the immediate supervisor, but she does not assign most of the work. Phrase: 'האדם האחד שמטיל עליך את רוב העבודה היומיומית שלך'. (from `runs/supervisor-support/store/files/persona-report-supervisor-support-he-teacher@1.json`)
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

`content`: `{ "construct_spec": <the spec ref>, "writer": "writer-q", "questions": [{ "id", "kind", "text_en", "options": [{ "id", "text_en" }], "routing"?, "rationale" }] }`.
Question ids: `<construct abbreviation>-q-<kind>`.

## Output

Write exactly one file, `runs/supervisor-support/agent-output/questions-supervisor-support-v3.json`, schema `schemas/question-set@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "questions-supervisor-support",
  "version": 3,
  "schema": "question-set@1",
  "produced_by": {
    "role": "item-writing",
    "skill": "item-writing@draft"
  },
  "model": "claude-sonnet-5-5",
  "inputs": [
    {
      "id": "questions-supervisor-support",
      "version": 2
    },
    {
      "id": "review-questions-supervisor-support-v2",
      "version": 1
    }
  ],
  "produced_at": "<UTC now, from `date -u +%FT%TZ`>",
  "status": "draft",
  "provisional": true,
  "content": "<per schemas/question-set@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check questions-supervisor-support-v3`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
