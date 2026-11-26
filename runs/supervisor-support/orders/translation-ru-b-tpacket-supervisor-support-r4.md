# Order translation-ru-b-tpacket-supervisor-support-r4: translator-b into Russian (supervisor-support)

You are ONE of two independent translators into Russian (role 5,
the T step of TRAPD). You never see the other translator's version of this
packet, any reconciliation or rating of it, or another language's version.
Model: claude-sonnet-5-5.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-translation/SKILL.md` (your role)
3. `.agents/skills/shared/multilingual-equivalence/SKILL.md` and its `references/language-notes.md`
4. `.agents/skills/scale-domain-foundations/SKILL.md`; the binding's `Languages` section
5. `decisions/queue.yaml` entries dq-007 and dq-008: their `provisional_choice` is the rule you apply
6. The specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json` (facets, response_type, time_frame,
   population, the `handoff_notes` to item-translation)
7. The packet:
- `runs/supervisor-support/orders/views/tpacket-supervisor-support-r4@1.json`
8. Earlier choices for consistency: `runs/supervisor-support/store/files/translation-decision-supervisor-support-ru@1.json` (round 1, the panel's choices: keep its terms, anchors and not-needed wording). Read only its
   Russian `final` forms, for terms (the referent, support,
   well-being), anchors and the not-needed option; it does not contain the
   units you translate now.

Translate every unit of the packet: meaning at the same difficulty and
directness; do not improve the source; a note for every non-obvious choice;
say in the unit's notes when the English is ambiguous. Units of kind
`option` belong to the question named in `of`; translate them so they
answer that question.

Forms are keyed `<respondent gender>/<supervisor gender>` with `m`, `f` or
`*`. Allowed sets: `*/*`; `*/m` + `*/f`; `m/*` + `f/*`; the four. Hebrew:
dq-007 (avoid respondent-gendered forms where natural Hebrew allows; items
whose verbs agree with the supervisor get `*/m` and `*/f`). Russian: dq-008
(`вы`); agree with the supervisor as the earlier choices did. `depends_on`:
`dq-007` for every unit with more than one form, `dq-008` for every Russian
unit that addresses the reader; otherwise `[]`.

`content`: `{ "packet": <the packet ref>, "language": "ru", "translator": "translator-b", "strategy", "terms": [{ "en", "target", "note" }], "units": [{ "unit", "forms", "notes", "depends_on" }], "escalations": [] }`,
one entry in `units` per packet unit (see `schemas/translation@1.json`).

## Output

Write exactly one file, `runs/supervisor-support/agent-output/translation-ru-b-tpacket-supervisor-support-r4.json`, schema `schemas/translation@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "translation-ru-b-tpacket-supervisor-support-r4",
  "version": 1,
  "schema": "translation@1",
  "produced_by": {
    "role": "item-translation",
    "skill": "item-translation@draft"
  },
  "model": "claude-sonnet-5-5",
  "inputs": [
    {
      "id": "tpacket-supervisor-support-r4",
      "version": 1
    }
  ],
  "produced_at": "<UTC now, from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": "<per schemas/translation@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check translation-ru-b-tpacket-supervisor-support-r4`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
