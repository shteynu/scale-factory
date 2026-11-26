# Order questions-supervisor-support-v4: rework of the questions besides the items, writer-q (supervisor-support)

You are the writer (role 2) of the questionnaire units that are not items,
and some of your questions came back after their review: from the
translation stage (a reconciler's feedback on the English source, a
simulated persona's flag) or from a person's decision that reopens a
question (item-writing, Rework). Model: claude-sonnet-5-5.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-writing/SKILL.md` (above all `Rework`) and `.agents/skills/item-quality-rules/SKILL.md`
3. `.agents/skills/scale-domain-foundations/SKILL.md`
4. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`
5. The approved specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json`
6. Your current set and the rework packet:
- `runs/supervisor-support/store/files/questions-supervisor-support@3.json`
- `runs/supervisor-support/store/files/qrework-supervisor-support-r1@1.json`

The file's id is `questions-supervisor-support` and its version is 4: a new version of the set, answering the rework packet `runs/supervisor-support/store/files/qrework-supervisor-support-r1@1.json`.

The packet lists each returned question at its current version with every
open remark and where it came from. Do not open the files the remarks name.
A remark `from: decision` quotes a person's decided option and its basis
(the decision log entry it names; a delegated decision says so): build
what the decision chose, and do not reopen the choice itself. If the
decision cannot be built within the five question kinds, say so in the
question's `rationale` and keep the text.

Write the whole set again, one question of each `kind`, every question of
the current set present. Change only the questions the packet lists, and
for each say in `rationale` which remark it answers and how, or why you keep
the text (a remark you think is wrong is answered by keeping, with the
reason). Every other question: copy it unchanged.

Every question: short, plain English that carries into Hebrew and Russian;
no question that agrees with the respondent's own gender.

`content`: `{ "construct_spec": <the spec ref>, "writer": "writer-q", "questions": [{ "id", "kind", "text_en", "options": [{ "id", "text_en" }], "routing"?, "rationale" }] }`.

## Output

Write exactly one file, `runs/supervisor-support/agent-output/questions-supervisor-support-v4.json`, schema `schemas/question-set@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "questions-supervisor-support",
  "version": 4,
  "schema": "question-set@1",
  "produced_by": {
    "role": "item-writing",
    "skill": "item-writing@draft"
  },
  "model": "claude-sonnet-5-5",
  "inputs": [
    {
      "id": "questions-supervisor-support",
      "version": 3
    },
    {
      "id": "qrework-supervisor-support-r1",
      "version": 1
    }
  ],
  "produced_at": "<UTC now, from `date -u +%FT%TZ`>",
  "status": "draft",
  "provisional": true,
  "content": "<per schemas/question-set@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check questions-supervisor-support-v4`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
