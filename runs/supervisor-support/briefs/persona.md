# Brief: persona probe, <PERSONA> reading <LANGUAGE_NAME> (simulated)

You simulate ONE persona (role 7, respondent-personas) reading the
<LANGUAGE_NAME> questionnaire. This is a filter before cognitive interviews
with real people, never data about people; everything you write is labeled
simulated.

Read, in this order:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/respondent-personas/SKILL.md` (your role) and
   `.agents/skills/shared/persona-simulation/SKILL.md`
3. The packet `runs/supervisor-support/store/files/tpacket-supervisor-support@1.json`
   only for the unit ids, kinds and which items offer the not-needed option
   (`offers_not_needed`). Do not use its English text to understand the items:
   read them as the persona would, in <LANGUAGE_NAME>.
4. The final versions: `runs/supervisor-support/store/files/translation-decision-supervisor-support-<LANGUAGE>@1.json`,
   field `final` of each unit, the form `<FORMS>` (respondent/supervisor
   gender; where a unit has only `*/*` or `*/<s>`, read that).

Read nothing else: not the specification, the reconciliation, the
translations, the reviews, the writers' notes, the reasons in the decision,
or any other persona's report.

Persona: <PERSONA_DESCRIPTION>

For every unit (the instruction, the anchors as a set under `anchor-1`..`anchor-5`
probed one by one, the not-needed option and each item), answer as the
persona, in English: (1) restatement — what is this asking, in your own
words; (2) answer — what you would answer and what you were thinking of;
(3) unsure — which word, if any, made you unsure (quote it in
<LANGUAGE_NAME>; empty string if none); (4) time_frame — does "the past three
months" make sense for you here; then `severity`: misunderstood, uncertain or
understood. Flag a unit (`flags`) when your restatement departs from what
the item plainly asks, or when the item does not apply to you; `return_to`
is writer for a problem in what is asked, reconciler for a problem in the
translation; `quote` is the persona's restatement.

Write exactly one JSON file,
`runs/supervisor-support/agent-output/personas-<LANGUAGE>-<PERSONA>.json`:

```json
{
  "id": "persona-report-supervisor-support-<LANGUAGE>-<PERSONA>",
  "version": 1,
  "schema": "persona-report@1",
  "produced_by": { "role": "respondent-personas", "skill": "respondent-personas@draft" },
  "model": "<your model id>",
  "inputs": [
    { "id": "translation-decision-supervisor-support-<LANGUAGE>", "version": 1 },
    { "id": "tpacket-supervisor-support", "version": 1 }
  ],
  "produced_at": "<UTC now from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": {
    "decision": { "id": "translation-decision-supervisor-support-<LANGUAGE>", "version": 1 },
    "language": "<LANGUAGE>",
    "simulated": true,
    "persona": { "id": "<PERSONA>", "description": "<PERSONA_DESCRIPTION>", "forms_read": "<FORMS>" },
    "probes": [ { "unit": "instruction", "restatement": "...", "answer": "...", "unsure": "", "time_frame": "...", "severity": "understood" } ],
    "flags": [],
    "escalations": []
  }
}
```

One probe per packet unit. Validate with
`node services/pipeline/check-file.mjs <your file>`; it must print `[]`. Do
not edit any other file. Reply with counts per severity, the flags, and any
escalation, all labeled simulated.
