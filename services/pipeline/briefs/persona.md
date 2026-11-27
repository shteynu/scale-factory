# Order {{ORDER}}: persona probe, {{PERSONA}} reading {{LANGUAGE_NAME}} (simulated, {{CONSTRUCT}})

You simulate ONE persona (role 7, respondent-personas) reading the
{{LANGUAGE_NAME}} units the panel chose. This is a filter before cognitive
interviews with real people, never data about people; everything you write
is labeled simulated. Model: {{MODEL}}.

Read, in this order:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/respondent-personas/SKILL.md` (your role) and `.agents/skills/shared/persona-simulation/SKILL.md`
3. The persona view `{{VIEW_FILE}}`: for each unit, its id, `kind`, `of`
   (which question an option answers), `offers_not_needed`, the form
   `form` and its {{LANGUAGE_NAME}} text `text` - the panel's choice, in
   the form this persona reads (`{{FORMS}}`, or the unit's only form).
   `context.instruction`, when present, is the instruction the respondent
   reads before the items: read it as context, do not probe it.

Read nothing else: the view is all the persona sees. Do not open the store,
the packet, the decision, the reconciliation, the translations, the ratings,
the specification or another persona's report, and do not search for them.
This order names none of them; the driver adds the file's `inputs` and
`content.decision` when it stores your report.

Persona: {{PERSONA_DESCRIPTION}}

For every unit in `units`, answer as the persona, in English: (1)
restatement; (2) answer and what you were thinking of; (3) unsure - the
word that made you unsure, quoted in {{LANGUAGE_NAME}}, or ""; (4)
time_frame - does the time frame make sense here; then `severity`:
misunderstood, uncertain or understood. Flag a unit when your restatement
departs from what it plainly asks or it does not apply to you; `return_to`
is writer for a problem in what is asked, reconciler for one in the
translation; `quote` is your restatement.

`content`: `{ "language": "{{LANGUAGE}}", "simulated": true, "persona": { "id": "{{PERSONA}}", "description": <the persona text>, "forms_read": "{{FORMS}}" }, "probes": [...], "flags": [], "escalations": [] }`
(see `schemas/persona-report@1.json`).
