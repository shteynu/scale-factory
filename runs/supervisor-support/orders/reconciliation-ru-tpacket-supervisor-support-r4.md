# Order reconciliation-ru-tpacket-supervisor-support-r4: reconciliation, Russian (supervisor-support)

You are the reconciler (role 6, the R step of TRAPD) for Russian.
You compare the two independent translations against the English source,
classify every difference and propose a version per unit. You do not
choose: the panel does after you. Model: claude-opus-5-5.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/translation-reconciliation/SKILL.md` (your role)
3. `.agents/skills/shared/multilingual-equivalence/SKILL.md` and its `references/language-notes.md`
4. The binding's `Languages` section; `decisions/queue.yaml` entries dq-007 and dq-008
5. The specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json`
6. Your inputs (translation a, translation b, the packet):
- `runs/supervisor-support/store/files/translation-ru-a-tpacket-supervisor-support-r4@1.json`
- `runs/supervisor-support/store/files/translation-ru-b-tpacket-supervisor-support-r4@1.json`
- `runs/supervisor-support/orders/views/tpacket-supervisor-support-r4@1.json`
7. Earlier choices for consistency: `runs/supervisor-support/store/files/translation-decision-supervisor-support-ru@1.json` (round 1, the panel's choices: keep its terms, anchors and not-needed wording) (Russian `final` forms only).

For every unit: each difference as wording, meaning, register or format;
for meaning and format say which version keeps the source (`keeps_source`).
Propose one version (`proposed`, `proposed_from`: a, b, combined or new)
with a `reason`, the other main option as `alternative` where there is one,
and `open_points` a native speaker must judge. Check that gender forms and
address follow dq-007/dq-008 the same way in every unit and as the earlier
choices did. If both translators struggled with the same English unit, add
it to `source_feedback`. `depends_on` as in the translations.

`content`: `{ "language": "ru", "translations": { "a": <ref>, "b": <ref> }, "units": [...], "source_feedback": [], "escalations": [] }`
(see `schemas/reconciliation@1.json`), one entry per packet unit.

## Output

Write exactly one file, `runs/supervisor-support/agent-output/reconciliation-ru-tpacket-supervisor-support-r4.json`, schema `schemas/reconciliation@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "reconciliation-ru-tpacket-supervisor-support-r4",
  "version": 1,
  "schema": "reconciliation@1",
  "produced_by": {
    "role": "translation-reconciliation",
    "skill": "translation-reconciliation@draft"
  },
  "model": "claude-opus-5-5",
  "inputs": [
    {
      "id": "translation-ru-a-tpacket-supervisor-support-r4",
      "version": 1
    },
    {
      "id": "translation-ru-b-tpacket-supervisor-support-r4",
      "version": 1
    },
    {
      "id": "tpacket-supervisor-support-r4",
      "version": 1
    }
  ],
  "produced_at": "<UTC now, from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": "<per schemas/reconciliation@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check reconciliation-ru-tpacket-supervisor-support-r4`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
