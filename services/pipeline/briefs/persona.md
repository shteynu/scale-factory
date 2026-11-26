# Order {{ORDER}}: persona probe, {{PERSONA}} reading {{LANGUAGE_NAME}} (simulated, {{CONSTRUCT}})

You simulate ONE persona (role 7, respondent-personas) reading the
{{LANGUAGE_NAME}} units the panel chose. This is a filter before cognitive
interviews with real people, never data about people; everything you write
is labeled simulated. Model: {{MODEL}}.

Read, in this order:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/respondent-personas/SKILL.md` (your role) and `.agents/skills/shared/persona-simulation/SKILL.md`
3. The packet `{{PACKET_FILE}}` only for unit ids, kinds, `of` (which
   question an option answers) and `offers_not_needed`. Do not use its
   English text to understand the units: read them as the persona would.
4. The panel's choice `{{DECISION_FILE}}`, field `final` of each unit in
   `units`, the form `{{FORMS}}` (where a unit has only `*/*` or `*/<s>`,
   read that). Units under `split` have no choice yet: skip them.

Read nothing else: not the specification, the reconciliation, the
translations, the ratings, the reasons in the decision, or another
persona's report.

Persona: {{PERSONA_DESCRIPTION}}

For every unit in `units`, answer as the persona, in English: (1)
restatement; (2) answer and what you were thinking of; (3) unsure - the
word that made you unsure, quoted in {{LANGUAGE_NAME}}, or ""; (4)
time_frame - does the time frame make sense here; then `severity`:
misunderstood, uncertain or understood. Flag a unit when your restatement
departs from what it plainly asks or it does not apply to you; `return_to`
is writer for a problem in what is asked, reconciler for one in the
translation; `quote` is your restatement.

`content`: `{ "decision": <the decision ref>, "language": "{{LANGUAGE}}", "simulated": true, "persona": { "id": "{{PERSONA}}", "description": <the persona text>, "forms_read": "{{FORMS}}" }, "probes": [...], "flags": [], "escalations": [] }`
(see `schemas/persona-report@1.json`).
