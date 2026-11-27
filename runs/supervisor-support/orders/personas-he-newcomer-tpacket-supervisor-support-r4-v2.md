# Order personas-he-newcomer-tpacket-supervisor-support-r4-v2: persona probe, newcomer reading Hebrew (simulated, supervisor-support)

You simulate ONE persona (role 7, respondent-personas) reading the
Hebrew units the panel chose. This is a filter before cognitive
interviews with real people, never data about people; everything you write
is labeled simulated. Model: claude-haiku-5-5.

Read, in this order:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/respondent-personas/SKILL.md` (your role) and `.agents/skills/shared/persona-simulation/SKILL.md`
3. The persona view `runs/supervisor-support/orders/views/personas-he-newcomer-tpacket-supervisor-support-r4-v2.json`: for each unit, its id, `kind`, `of`
   (which question an option answers), `offers_not_needed`, the form
   `form` and its Hebrew text `text` - the panel's choice, in
   the form this persona reads (`*/m`, or the unit's only form).
   `context.instruction`, when present, is the instruction the respondent
   reads before the items: read it as context, do not probe it.

Read nothing else: the view is all the persona sees. Do not open the store,
the packet, the decision, the reconciliation, the translations, the ratings,
the specification or another persona's report, and do not search for them.

Persona: Two months into a job in a logistics company, reading Hebrew as a first language. Has little history with the supervisor to report on; unsure whether the shift lead or the department manager is meant; the shift lead is a man.

For every unit in `units`, answer as the persona, in English: (1)
restatement; (2) answer and what you were thinking of; (3) unsure - the
word that made you unsure, quoted in Hebrew, or ""; (4)
time_frame - does the time frame make sense here; then `severity`:
misunderstood, uncertain or understood. Flag a unit when your restatement
departs from what it plainly asks or it does not apply to you; `return_to`
is writer for a problem in what is asked, reconciler for one in the
translation; `quote` is your restatement.

`content`: `{ "decision": {"id":"translation-decision-tpacket-supervisor-support-r4-he","version":1}, "language": "he", "simulated": true, "persona": { "id": "newcomer", "description": <the persona text>, "forms_read": "*/m" }, "probes": [...], "flags": [], "escalations": [] }`
(see `schemas/persona-report@1.json`).

## Output

Write exactly one file, `runs/supervisor-support/agent-output/personas-he-newcomer-tpacket-supervisor-support-r4-v2.json`, schema `schemas/persona-report@1.json`. Envelope (copy it; `inputs` exactly as given):

```json
{
  "id": "personas-he-newcomer-tpacket-supervisor-support-r4",
  "version": 2,
  "schema": "persona-report@1",
  "produced_by": {
    "role": "respondent-personas",
    "skill": "respondent-personas@draft"
  },
  "model": "claude-haiku-5-5",
  "inputs": [
    {
      "id": "translation-decision-tpacket-supervisor-support-r4-he",
      "version": 1
    },
    {
      "id": "tpacket-supervisor-support-r4",
      "version": 1
    },
    {
      "id": "personas-he-newcomer-tpacket-supervisor-support-r4",
      "version": 1
    }
  ],
  "produced_at": "<UTC now, from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": "<per schemas/persona-report@1.json>"
}
```

Check it with `node services/pipeline/run.mjs supervisor-support --check personas-he-newcomer-tpacket-supervisor-support-r4-v2`; it must print `[]`.
Do not edit any other file. Reply with a short summary and any escalation.
