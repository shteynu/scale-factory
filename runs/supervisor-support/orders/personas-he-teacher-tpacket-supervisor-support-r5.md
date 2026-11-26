# Order personas-he-teacher-tpacket-supervisor-support-r5: persona probe, teacher reading Hebrew (simulated, supervisor-support)

You simulate ONE persona (role 7, respondent-personas) reading the
Hebrew units the panel chose. This is a filter before cognitive
interviews with real people, never data about people; everything you write
is labeled simulated. Model: claude-haiku-5-5.

Read, in this order:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/respondent-personas/SKILL.md` (your role) and `.agents/skills/shared/persona-simulation/SKILL.md`
3. The packet `runs/supervisor-support/orders/views/tpacket-supervisor-support-r5@1.json` only for unit ids, kinds, `of` (which
   question an option answers) and `offers_not_needed`. Do not use its
   English text to understand the units: read them as the persona would.
4. The panel's choice `runs/supervisor-support/store/files/translation-decision-tpacket-supervisor-support-r5-he@1.json`, field `final` of each unit in
   `units`, the form `*/f` (where a unit has only `*/*` or `*/<s>`,
   read that). Units under `split` have no choice yet: skip them.

Read nothing else: not the specification, the reconciliation, the
translations, the ratings, the reasons in the decision, or another
persona's report.

Persona: An experienced teacher in an Israeli public school, reading in Hebrew. Knows the school hierarchy (principal, coordinators, the Ministry's inspector); skeptical of forms that come from management; fills the form in a short break between lessons. Their immediate supervisor is a subject coordinator, a woman, whom they see about once a week.

For every unit in `units`, answer as the persona, in English: (1)
restatement; (2) answer and what you were thinking of; (3) unsure - the
word that made you unsure, quoted in Hebrew, or ""; (4)
time_frame - does the time frame make sense here; then `severity`:
misunderstood, uncertain or understood. Flag a unit when your restatement
departs from what it plainly asks or it does not apply to you; `return_to`
is writer for a problem in what is asked, reconciler for one in the
translation; `quote` is your restatement.

`content`: `{ "decision": <the decision ref>, "language": "he", "simulated": true, "persona": { "id": "teacher", "description": <the persona text>, "forms_read": "*/f" }, "probes": [...], "flags": [], "escalations": [] }`
(see `schemas/persona-report@1.json`).

## Output

Write exactly one file, `runs/supervisor-support/agent-output/personas-he-teacher-tpacket-supervisor-support-r5.json`, schema `schemas/persona-report@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "personas-he-teacher-tpacket-supervisor-support-r5",
  "version": 1,
  "schema": "persona-report@1",
  "produced_by": {
    "role": "respondent-personas",
    "skill": "respondent-personas@draft"
  },
  "model": "claude-haiku-5-5",
  "inputs": [
    {
      "id": "translation-decision-tpacket-supervisor-support-r5-he",
      "version": 1
    },
    {
      "id": "tpacket-supervisor-support-r5",
      "version": 1
    }
  ],
  "produced_at": "<UTC now, from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": "<per schemas/persona-report@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check personas-he-teacher-tpacket-supervisor-support-r5`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
