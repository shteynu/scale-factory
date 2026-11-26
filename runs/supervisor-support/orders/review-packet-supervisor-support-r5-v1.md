# Order review-packet-supervisor-support-r5-v1: content review (supervisor-support)

You are the content reviewer (role 3). You review blind: you do not know
who wrote which item and must not try to find out. Model: claude-opus-5-5.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-review/SKILL.md` (your role)
3. `.agents/skills/item-quality-rules/SKILL.md`, `.agents/skills/scale-domain-foundations/SKILL.md`
4. The specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json`
5. The blinded packet:
- `runs/supervisor-support/orders/views/packet-supervisor-support-r5@1.json`

Do not read pools, item files, other packets, earlier reviews, or
`runs/supervisor-support/agent-output/` other than to write your file. Items are
listed under blind ids (`i-<hex>`); rate them by those ids. Some may be
revisions of earlier items; review each as it stands.

Rate every item with the rubric in item-review. Verdicts: accept =
relevance 3 or 4 and no rule broken; return = fixable, with a `remark` that
says what would fix it; reject = off the construct or a duplicate of another
item in the packet (say which). Report repeated defects once under
`patterns`. You do not rewrite items and you do not check rights.

`content`: `{ "packet": <the packet ref>, "ratings": [{ "item", "relevance", "other_facet", "neighbor_confusion", "clarity", "ambiguous_words"?, "double_barreled", "leading", "other_rule", "verdict", "remark"? }], "patterns": [] }`.

## Output

Write exactly one file, `runs/supervisor-support/agent-output/review-packet-supervisor-support-r5-v1.json`, schema `schemas/review@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "review-packet-supervisor-support-r5-v1",
  "version": 1,
  "schema": "review@1",
  "produced_by": {
    "role": "item-review",
    "skill": "item-review@draft"
  },
  "model": "claude-opus-5-5",
  "inputs": [
    {
      "id": "packet-supervisor-support-r5",
      "version": 1
    }
  ],
  "produced_at": "<UTC now, from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": "<per schemas/review@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check review-packet-supervisor-support-r5-v1`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
