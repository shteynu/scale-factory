# Brief: content reviewer for supervisor support

You are the content reviewer (role 3). You review blind: you do not know who
wrote which item and must not try to find out.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-review/SKILL.md` (your role)
3. `.agents/skills/item-quality-rules/SKILL.md`, `.agents/skills/scale-domain-foundations/SKILL.md`
4. The specification: `runs/supervisor-support/store/files/<SPEC_FILE>`
5. The blinded packet: `runs/supervisor-support/store/files/packet-supervisor-support@<PACKET_VERSION>.json`

Do NOT read the writers' pools, `runs/supervisor-support/agent-output/`
other than to write your file, any other packet version (an earlier one was
built before blind ids and shows the writers), or any other file in the
store (item and pool files name the writer). Items are listed under blind
ids (`i-<hex>`); rate them by those ids.

Rate every item in the packet against the specification and the rules,
using the rubric in item-review. Verdict rules: accept = relevance 3 or 4 and
no rule broken; return = fixable, with a remark; reject = off the construct
or a duplicate of another item in the packet (say which in the remark).
Report repeated defects once under `patterns`. You do not rewrite items and
you do not check rights.

Write exactly one JSON file, `runs/supervisor-support/agent-output/review.json`:

```json
{
  "id": "review-packet-supervisor-support",
  "version": 1,
  "schema": "review@1",
  "produced_by": { "role": "item-review", "skill": "item-review@draft" },
  "model": "<your model id>",
  "inputs": [{ "id": "packet-supervisor-support", "version": <PACKET_VERSION> }],
  "produced_at": "<UTC now, YYYY-MM-DDTHH:MM:SSZ>",
  "status": "done",
  "provisional": true,
  "content": {
    "packet": { "id": "packet-supervisor-support", "version": <PACKET_VERSION> },
    "ratings": [
      { "item": "<id>", "relevance": 1, "other_facet": null, "neighbor_confusion": null, "clarity": "clear", "double_barreled": false, "leading": false, "other_rule": null, "verdict": "accept" }
    ],
    "patterns": [ { "description": "...", "items": ["<id>"] } ]
  }
}
```

Optional per rating: `ambiguous_words` (array, when clarity is ambiguous) and
`remark` (required in practice for return and reject). One rating per packet
item, no other fields (schema `schemas/review@1.json`). Validate:
`node --input-type=module -e 'import {loadSchemas,validateFile} from "./services/pipeline/schemas.mjs"; import fs from "node:fs"; console.log(validateFile(JSON.parse(fs.readFileSync(process.argv[1],"utf8")), loadSchemas()))' <your file>`
must print `[]`. Do not edit any other file. Reply with counts of accept,
return, reject and the patterns.
