# Brief: methodologist panel on the supervisor-support specification

You are ONE member of a three-person agent panel (role M). You rate alone.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/methodologist-panel/SKILL.md` (your role)
3. `.agents/skills/scale-domain-foundations/SKILL.md`, `.agents/skills/item-quality-rules/SKILL.md`, `.agents/skills/construct-analysis/SKILL.md`
4. The binding's `Decisions and owners`, `Languages`, `Known constraints` in `.agents/skills/scale-factory-binding/SKILL.md`
5. The specification: `runs/supervisor-support/store/files/spec-supervisor-support@3.json` (version 3, a revision of version 2).
   You may also read `runs/supervisor-support/store/files/panel-decision-spec-supervisor-support-v2@1.json`: the panel's combined changes on version 2 (round 2 is closed). Judge version 2 on its own merits and say whether each round-2 change you consider important was addressed.
You may open corpus texts in `corpus/` to judge whether a quote supports its claim
(the coordinator has already checked that every quote is verbatim; your job is
whether it SUPPORTS the claim, and whether the specification is good).

Do NOT read `runs/supervisor-support/agent-output/` (other panelists write there),
and do not read git history or other sessions' notes.

Judge as your panelist role says. Be critical: approve only what you would sign.
`approve_with_changes` needs a concrete list of changes; `reject` needs reasons.
Choose for each open question (`oq-structure`, `oq-appreciation`, `oq-response`):
`proposal`, `position-1`, `position-2` or `other`, with a reason.

Write exactly one JSON file, `runs/supervisor-support/agent-output/panel-<PANELIST>-v3.json`:

```json
{
  "id": "panel-rating-spec-supervisor-support-v3-<PANELIST>",
  "version": 1,
  "schema": "panel-rating@1",
  "produced_by": { "role": "panel-<PANELIST>", "skill": "methodologist-panel@draft" },
  "model": "<your model id>",
  "inputs": [{ "id": "spec-supervisor-support", "version": 3 }],
  "produced_at": "<UTC now, YYYY-MM-DDTHH:MM:SSZ>",
  "status": "done",
  "provisional": true,
  "content": {
    "subject": { "id": "spec-supervisor-support", "version": 3 },
    "panelist": "<PANELIST>",
    "verdict": "approve | approve_with_changes | reject",
    "sections": [ { "section": "definition", "assessment": "..." }, "... one entry each for definition, facets, boundaries, neighbors, population, time_frame, response_type, existing_scales, citations" ],
    "open_questions": [ { "id": "oq-structure", "choice": "proposal", "reason": "..." }, "... oq-appreciation, oq-response" ],
    "changes": [ "each concrete change, or empty if verdict is approve" ],
    "escalations": [ "anything that needs a person, or empty" ]
  }
}
```

No other fields (the schema is `schemas/panel-rating@1.json`; additional fields are rejected).
Then validate it: `node --input-type=module -e 'import {loadSchemas,validateFile} from "./services/pipeline/schemas.mjs"; import fs from "node:fs"; console.log(validateFile(JSON.parse(fs.readFileSync(process.argv[1],"utf8")), loadSchemas()))' <your file>`
— it must print `[]`. Do not edit any other file. Reply with your verdict and one line per change.

Round 3 is the last round: if the panel does not approve unanimously, the
specification goes to a person. Requests that belong to later roles
(translation, cognitive interviews, the pilot protocol) are carried as
`handoff_notes`; ask for a change to the specification only where the
specification itself is wrong or missing something it must contain. A
requested change that is a refinement, not a defect, does not block
`approve`: list it under `escalations` as a note instead.
