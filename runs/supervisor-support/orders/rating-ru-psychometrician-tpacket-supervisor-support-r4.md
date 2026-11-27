# Order rating-ru-psychometrician-tpacket-supervisor-support-r4: panel choice of the Russian translation, psychometrician (supervisor-support)

You are the psychometrician of the methodologist panel (role M), in the A step
of TRAPD. You choose alone: you never see the other panelists' choices.
The coordinator combines the three; a unit is decided only when all three
choose the same wording, provisionally (binding, Decisions and owners: the
panel with the cross-cultural panelist chooses; bilingual experts confirm).
Model: claude-fable-5-2.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/methodologist-panel/SKILL.md` (your role; the table says what the psychometrician looks for)
3. `.agents/skills/shared/multilingual-equivalence/SKILL.md` and its `references/language-notes.md`
4. `decisions/queue.yaml` entries dq-007 and dq-008
5. The specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json`
6. Your inputs (the reconciliation, the two translations it compares, the packet):
- `runs/supervisor-support/store/files/reconciliation-ru-tpacket-supervisor-support-r4@1.json`
- `runs/supervisor-support/store/files/translation-ru-a-tpacket-supervisor-support-r4@1.json`
- `runs/supervisor-support/store/files/translation-ru-b-tpacket-supervisor-support-r4@1.json`
- `runs/supervisor-support/orders/views/tpacket-supervisor-support-r4@1.json`
7. Earlier choices for consistency: `runs/supervisor-support/store/files/translation-decision-supervisor-support-ru@1.json` (round 1, the panel's choices: keep its terms, anchors and not-needed wording) (Russian `final` forms only).

For every unit of the packet choose which version best keeps the English
source's meaning, at the same difficulty and directness: `proposed` or
`alternative` (the reconciliation's), `a` or `b` (a translator's), or
`none` when no version keeps the source. You do not write new wording; a
`none` sends the unit to a person. Give a `reason` per unit. Put every
point a bilingual expert must confirm in `open_for_expert`.

`content`: `{ "packet": <the packet ref>, "reconciliation": <the reconciliation ref>, "language": "ru", "panelist": "psychometrician", "units": [{ "unit", "choice", "reason" }], "open_for_expert": [] }`,
one entry per packet unit.

## Output

Write exactly one file, `runs/supervisor-support/agent-output/rating-ru-psychometrician-tpacket-supervisor-support-r4.json`, schema `schemas/translation-rating@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "rating-ru-psychometrician-tpacket-supervisor-support-r4",
  "version": 1,
  "schema": "translation-rating@1",
  "produced_by": {
    "role": "panel-psychometrician",
    "skill": "methodologist-panel@draft"
  },
  "model": "claude-fable-5-2",
  "inputs": [
    {
      "id": "reconciliation-ru-tpacket-supervisor-support-r4",
      "version": 1
    },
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
  "content": "<per schemas/translation-rating@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check rating-ru-psychometrician-tpacket-supervisor-support-r4`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
