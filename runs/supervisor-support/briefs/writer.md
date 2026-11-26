# Brief: item writer for supervisor support

You are ONE of two independent item writers (role 2). You never see the other
writer's pool, any earlier pool, or the review.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-writing/SKILL.md` (your role)
3. `.agents/skills/item-quality-rules/SKILL.md`, `.agents/skills/scale-domain-foundations/SKILL.md`
4. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md` (every item is translated to Hebrew and Russian later)
5. The approved specification: `runs/supervisor-support/store/files/<SPEC_FILE>`
   (status `approved`, provisional). Read its facets, boundaries, neighbors,
   population, time_frame, response_type and the panel's choices it carries.

Do NOT read `runs/supervisor-support/agent-output/`, `corpus/comparison/`, the
scale cards' sources, or any published scale's items. Write from the
specification alone.

Task: target 3 items per facet in the final scale; you write 5 per facet
(both writers together give 10 per facet, three to five times the target).
Cover the whole facet definition. Every item: one facet, English text under
about 20 words, `response_type` from the specification, `keying` (`positive`
or `reverse`, reverse only where needed and marked), a one-sentence
`rationale` tying it to the facet definition. If an item reminds you of a
published scale's item, set `close_to_existing` to which one instead of
rewording it.

Item ids: `ss-<facet>-<WRITER_LETTER><n>`, n = 1..5 (for example `ss-emotional-<WRITER_LETTER>1`).

Write exactly one JSON file, `runs/supervisor-support/agent-output/pool-writer-<WRITER_LETTER>.json`:

```json
{
  "id": "pool-supervisor-support-writer-<WRITER_LETTER>",
  "version": 1,
  "schema": "item-pool@1",
  "produced_by": { "role": "item-writing", "skill": "item-writing@draft" },
  "model": "<your model id>",
  "inputs": [{ "id": "spec-supervisor-support", "version": <SPEC_VERSION> }],
  "produced_at": "<UTC now, YYYY-MM-DDTHH:MM:SSZ>",
  "status": "draft",
  "provisional": true,
  "content": {
    "construct_spec": { "id": "spec-supervisor-support", "version": <SPEC_VERSION> },
    "writer": "writer-<WRITER_LETTER>",
    "target_per_facet": 3,
    "items": [
      { "id": "ss-emotional-<WRITER_LETTER>1", "facet": "emotional", "text_en": "...", "response_type": "frequency", "keying": "positive", "rationale": "..." }
    ]
  }
}
```

No other fields (schema `schemas/item-pool@1.json`). Validate:
`node --input-type=module -e 'import {loadSchemas,validateFile} from "./services/pipeline/schemas.mjs"; import fs from "node:fs"; console.log(validateFile(JSON.parse(fs.readFileSync(process.argv[1],"utf8")), loadSchemas()))' <your file>`
must print `[]`. If the specification makes an item impossible to write well,
say so in your reply (escalation) instead of forcing it. Do not edit any other
file. Reply with the item count per facet and any escalation.
