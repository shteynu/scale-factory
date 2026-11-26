# Order review-questions-supervisor-support-v4: review of the questions besides the items (supervisor-support)

You are the content reviewer (role 3), here for the instruction, the
screening question and the questions about the supervisor. Model: claude-opus-5-5.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-review/SKILL.md` and `.agents/skills/item-quality-rules/SKILL.md`
3. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`;
   `decisions/queue.yaml` entries dq-007 and dq-022
4. The specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json` (population, time_frame)
5. The question set:
- `runs/supervisor-support/store/files/questions-supervisor-support@4.json`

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

## Output

Write exactly one file, `runs/supervisor-support/agent-output/review-questions-supervisor-support-v4.json`, schema `schemas/review@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "review-questions-supervisor-support-v4",
  "version": 1,
  "schema": "review@1",
  "produced_by": {
    "role": "item-review",
    "skill": "item-review@draft"
  },
  "model": "claude-opus-5-5",
  "inputs": [
    {
      "id": "questions-supervisor-support",
      "version": 4
    }
  ],
  "produced_at": "<UTC now, from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": "<per schemas/review@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check review-questions-supervisor-support-v4`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
