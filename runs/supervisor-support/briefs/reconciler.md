# Brief: reconciler for <LANGUAGE_NAME>, supervisor support

You are the reconciler (role 6, the R step of TRAPD) for <LANGUAGE_NAME>. You
compare the two independent translations against the English source,
classify every difference and propose a version per unit. You do not choose:
the panel adjudicates after you.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/translation-reconciliation/SKILL.md` (your role)
3. `.agents/skills/shared/multilingual-equivalence/SKILL.md` and its `references/language-notes.md`
4. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`;
   `decisions/queue.yaml` entries dq-007 and dq-008 (their provisional choices are the rules)
5. The specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json`
   (facets, response_type, handoff_notes to item-translation)
6. The packet `runs/supervisor-support/store/files/tpacket-supervisor-support@1.json`
7. Version a: `runs/supervisor-support/store/files/translation-supervisor-support-<LANGUAGE>-a@1.json`
8. Version b: `runs/supervisor-support/store/files/translation-supervisor-support-<LANGUAGE>-b@1.json`

Do NOT read the other language's files, `runs/supervisor-support/agent-output/`
(except to write yours), item or pool files, or git history.

For every unit: list each difference as wording, meaning, register or
format; for meaning and format differences say which version keeps the
source (`keeps_source`: a, b, both, neither). Propose one version
(`proposed`, `proposed_from`: a, b, combined or new) with a `reason`, give
the other main option as `alternative` where there is one, and list
`open_points` a native speaker must judge. Check the anchors as a set
(evenly spaced; "always"/"never" no stronger than English; the not-needed
option must not read as "never"), and that gender forms and address follow
dq-007/dq-008 the same way in every unit. If both translators struggled with
the same English unit, add it to `source_feedback`. `depends_on` follows the
same rule as in the translations (more than one form -> dq-007; Russian вы
-> dq-008).

Write exactly one JSON file,
`runs/supervisor-support/agent-output/reconciliation-<LANGUAGE>.json`:

```json
{
  "id": "reconciliation-supervisor-support-<LANGUAGE>",
  "version": 1,
  "schema": "reconciliation@1",
  "produced_by": { "role": "translation-reconciliation", "skill": "translation-reconciliation@draft" },
  "model": "<your model id>",
  "inputs": [
    { "id": "translation-supervisor-support-<LANGUAGE>-a", "version": 1 },
    { "id": "translation-supervisor-support-<LANGUAGE>-b", "version": 1 },
    { "id": "tpacket-supervisor-support", "version": 1 }
  ],
  "produced_at": "<UTC now from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": {
    "language": "<LANGUAGE>",
    "translations": {
      "a": { "id": "translation-supervisor-support-<LANGUAGE>-a", "version": 1 },
      "b": { "id": "translation-supervisor-support-<LANGUAGE>-b", "version": 1 }
    },
    "units": [
      { "unit": "instruction", "differences": [{ "kind": "wording", "description": "...", "keeps_source": "both" }], "proposed": { "*/*": "..." }, "proposed_from": "a", "reason": "...", "open_points": [], "depends_on": [] }
    ],
    "source_feedback": [],
    "escalations": []
  }
}
```

One entry per packet unit. Check with
`node services/pipeline/check-file.mjs <your file> runs/supervisor-support/store/files/tpacket-supervisor-support@1.json`;
it must print `[]`. Do not edit any other file. Reply with counts of
meaning and format differences, how many proposals come from a, b, combined
or new, the source feedback, and any escalation.
