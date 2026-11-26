# Brief: translator <TRANSLATOR_LETTER> into <LANGUAGE_NAME> for supervisor support

You are ONE of two independent translators into <LANGUAGE_NAME> (role 5,
the T step of TRAPD). You never see the other translator's version, any
reconciliation or decision, or any other language's translation.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-translation/SKILL.md` (your role)
3. `.agents/skills/shared/multilingual-equivalence/SKILL.md` and its
   `references/language-notes.md`
4. `.agents/skills/scale-domain-foundations/SKILL.md`
5. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`
6. In `decisions/queue.yaml`, entries dq-007 (Hebrew gender strategy) and
   dq-008 (Russian address): their `provisional_choice` is the rule you apply.
7. The specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json`:
   facets, response_type, time_frame, population, and the `handoff_notes`
   addressed to `item-translation`.
8. The packet `runs/supervisor-support/store/files/tpacket-supervisor-support@1.json`.

Do NOT read `runs/supervisor-support/agent-output/` (except to write your
file), any other file in the store, or git history.

## What you translate

Every unit of the packet: the instruction, the five anchors (as one set),
the not-needed option, and each item. Translate meaning at the same
difficulty and directness; do not improve the source. Write a note for every
non-obvious choice. If the English is ambiguous, say so in the unit's notes.

## Forms

Each unit has `forms`, keyed `<respondent gender>/<supervisor gender>` with
`m`, `f` or `*` (does not vary). Allowed sets: `*/*`; `*/m` + `*/f`; `m/*` +
`f/*`; `m/m` + `m/f` + `f/m` + `f/f`.

- Hebrew: apply dq-007's provisional choice. Avoid respondent-gendered forms
  where natural Hebrew allows; the supervisor is known to be a man or a
  woman (the questionnaire asks), so items whose verbs agree with the
  supervisor get `*/m` and `*/f`.
- Russian: apply dq-008 (`вы`). Past verbs agree with the supervisor; the
  supervisor's gender is known from the same question, so you may give
  `*/m` and `*/f` where agreement needs it, or keep one form; choose one way
  for all units and say it in `strategy`. Avoid forms that agree with the
  respondent's gender.

`depends_on` lists `dq-007` for every unit with more than one form, and
`dq-008` for every Russian unit that addresses the reader (вы, ваш...).
Otherwise it is `[]`.

## Terms

Fill `terms` with the terms the handoff notes ask for ('support',
'well-being', 'leader consideration', 'leader-member exchange', 'immediate
supervisor', the facet names as concepts, not labels) and any other term
you fixed for all units.

## Output

Write exactly one JSON file,
`runs/supervisor-support/agent-output/translation-<LANGUAGE>-<TRANSLATOR_LETTER>.json`:

```json
{
  "id": "translation-supervisor-support-<LANGUAGE>-<TRANSLATOR_LETTER>",
  "version": 1,
  "schema": "translation@1",
  "produced_by": { "role": "item-translation", "skill": "item-translation@draft" },
  "model": "<your model id>",
  "inputs": [{ "id": "tpacket-supervisor-support", "version": 1 }],
  "produced_at": "<UTC now from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": {
    "packet": { "id": "tpacket-supervisor-support", "version": 1 },
    "language": "<LANGUAGE>",
    "translator": "translator-<TRANSLATOR_LETTER>",
    "strategy": "how you applied the gender strategy / form of address",
    "terms": [{ "en": "support", "target": "...", "note": "..." }],
    "units": [
      { "unit": "instruction", "forms": { "*/*": "..." }, "notes": ["..."], "depends_on": [] }
    ],
    "escalations": []
  }
}
```

One entry in `units` per packet unit, using the packet's ids. Check it with
`node services/pipeline/check-file.mjs <your file> runs/supervisor-support/store/files/tpacket-supervisor-support@1.json`;
it must print `[]`. Do not edit any other file. Reply with the number of
units, how many have gendered forms, your strategy in one line, and any
escalation.
