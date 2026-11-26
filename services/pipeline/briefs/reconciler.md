# Order {{ORDER}}: reconciliation, {{LANGUAGE_NAME}} ({{CONSTRUCT}})

You are the reconciler (role 6, the R step of TRAPD) for {{LANGUAGE_NAME}}.
You compare the two independent translations against the English source,
classify every difference and propose a version per unit. You do not
choose: the panel does after you. Model: {{MODEL}}.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/translation-reconciliation/SKILL.md` (your role)
3. `.agents/skills/shared/multilingual-equivalence/SKILL.md` and its `references/language-notes.md`
4. The binding's `Languages` section; `decisions/queue.yaml` entries dq-007 and dq-008
5. The specification `{{SPEC_FILE}}`
6. Your inputs (translation a, translation b, the packet):
{{INPUT_FILES}}
7. Earlier choices for consistency: {{CONTEXT_DECISION}} ({{LANGUAGE_NAME}} `final` forms only).

For every unit: each difference as wording, meaning, register or format;
for meaning and format say which version keeps the source (`keeps_source`).
Propose one version (`proposed`, `proposed_from`: a, b, combined or new)
with a `reason`, the other main option as `alternative` where there is one,
and `open_points` a native speaker must judge. Check that gender forms and
address follow dq-007/dq-008 the same way in every unit and as the earlier
choices did. If both translators struggled with the same English unit, add
it to `source_feedback`. `depends_on` as in the translations.

`content`: `{ "language": "{{LANGUAGE}}", "translations": { "a": <ref>, "b": <ref> }, "units": [...], "source_feedback": [], "escalations": [] }`
(see `schemas/reconciliation@1.json`), one entry per packet unit.
