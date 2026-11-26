# Order {{ORDER}}: construct specification ({{CONSTRUCT}})

You are the construct analyst (role 1). Model: {{MODEL}}.

Read `.agents/skills/shared/agent-foundations/SKILL.md`,
`.agents/skills/construct-analysis/SKILL.md` (your role),
`.agents/skills/shared/evidence-citing/SKILL.md` and
`.agents/skills/shared/retrieval-corpus/SKILL.md`. Your inputs (none for a
first version; for a revision, the specification and the panel's combined
decision, whose `changes` you answer):
{{INPUT_FILES}}

Search the corpus only through the E9 interface
(`services/retrieval/interface.mjs`; `connectRetrieval` on `corpus/`) and
record every query. Write the claims as a draft and build the file with
`node services/pipeline/build-spec.mjs <draft> {{OUTPUT}}`, which cites only
fragments the search returned and runs `verify_quote` on each.
