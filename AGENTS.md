# AGENTS.md — scale factory

Rules for every agent working in this repository, in any client.

## What this project is

An agent pipeline that writes, reviews, translates and validates
questionnaire items for workplace scales in English, Hebrew and Russian,
for schools and businesses, and keeps a catalog of items and of published
scales. The design is in
`docs/scale-factory-research-2026-11-26/skills-plan.md` and
`docs/scale-factory-research-2026-11-26/agent-pipeline.html`.

## Rules that always apply

1. **State lives in Git; the session is replaceable.** Everything needed to
   continue is in this repository: this file, the branch's task file, the
   decision queue and log. Commit and push after each completed step.
2. **Human decisions are never performed by an agent.** Where the binding
   allows, make a provisional decision, record it in `decisions/queue.yaml`
   and continue; where it does not, wait on that line of work.
3. **Provisional is never presented as verified**, in files or reports.
4. **A block stops and notifies.** No workaround, no invented result.
5. **Multi-agent workflows run only with the owner's consent.** It is given
   for this project (dl-002, dl-004): work is fully autonomous, except the
   literature search (RAG), which the owner writes. How sessions are run is
   in the binding's `Autonomous operation`.
6. **Parallel work only on separate branches**, each with its own task file.
7. **The universal kit is read-only here.** `.agents/skills/shared` is a
   pinned submodule of `shteynu/agent-skills`; fix its defects upstream.

## Skills

Universal skills (layers U and E) are in `.agents/skills/shared/`; in
Claude Code they are also available as `agent-skills:<name>` through the
project plugin. Project skills are in `.agents/skills/`. Read
`.agents/skills/shared/agent-foundations/SKILL.md` before any role skill,
and `.agents/skills/scale-factory-binding/SKILL.md` whenever a skill says
"the binding names".

Routing by task:

- Shared vocabulary, item statuses, scale cards →
  `.agents/skills/scale-domain-foundations/SKILL.md`.
- Specifying a construct (role 1) →
  `.agents/skills/construct-analysis/SKILL.md`.
- Rules for good items, for writers and reviewers →
  `.agents/skills/item-quality-rules/SKILL.md`.
- Writing items (role 2) → `.agents/skills/item-writing/SKILL.md`.
- Reviewing items (role 3) → `.agents/skills/item-review/SKILL.md`.
- Rights of published scales (role 4) →
  `.agents/skills/scale-ip-guard/SKILL.md`.
- Translating items (role 5) → `.agents/skills/item-translation/SKILL.md`.
- Reconciling translations (role 6) →
  `.agents/skills/translation-reconciliation/SKILL.md`.
- Simulated participants (role 7) →
  `.agents/skills/respondent-personas/SKILL.md`.
- Pilot analysis and acceptance criteria (role 8) →
  `.agents/skills/psychometric-analysis/SKILL.md`.
- Catalog and scale cards (role 9) →
  `.agents/skills/scale-catalog-keeping/SKILL.md`.
- Assembling a questionnaire → `.agents/skills/bundle-assembly/SKILL.md`.
- Panel decisions (role M) →
  `.agents/skills/methodologist-panel/SKILL.md`.
- Who decides what, paths, models, values →
  `.agents/skills/scale-factory-binding/SKILL.md`.
- Starting, resuming, saving progress, handoff →
  `.agents/skills/shared/task-tracker/SKILL.md` (task files under
  `docs/agent-tasks/active/`).
- Running the pipeline for a construct → `node services/pipeline/run.mjs <construct>`
  (ADR-002): it runs code steps, stores agent outputs, and writes an order
  per agent step to `runs/<construct>/orders/`; hand each order to a
  subagent on the order's model and effort, then run it again.
- Organising any substantial task: whether it needs more sessions,
  subagents, parallel lines or new skills, and which development roles
  (product, architect, implementer, reviewer, QA, evals) each line needs →
  `.agents/skills/shared/development-factory/SKILL.md` (kit). Small tasks
  leave its intake at once. The product role's skill is
  `.agents/skills/shared/product-spec/SKILL.md` (kit); the project's role
  assignments are in the binding's `Autonomous operation`.
- Coordinating sessions in an autonomous run →
  `.agents/skills/shared/session-management/SKILL.md` (kit); the project's
  values are in the binding's `Autonomous operation`, `Paths` and `Values`.
- Verifying a change → `.agents/skills/shared/verification/SKILL.md`; the
  project matrix is below.

## Verification matrix (project)

| Changed area | Command |
| --- | --- |
| Any skill, `AGENTS.md`, the binding or the kit pin | `node --test scripts/*.test.mjs && node scripts/check-skills.mjs && node scripts/check-boundaries.mjs` |
| `schemas/`, `services/` or `scripts/` | `node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs && node scripts/check-boundaries.mjs` |

Gates (gate-management, Inventory); each script's top comment states its
rule and blind spots:

| Gate | Refuses | Rule stated in |
| --- | --- | --- |
| `scripts/check-skills.mjs` | Kit-layer skills written here, a kit pin that differs from the binding, a project skill `AGENTS.md` does not route to, a missing path in the binding's `Paths` | the script; the binding's `Kit version` and `Paths` |
| `scripts/check-boundaries.mjs` | An import of `services/retrieval-stub/` from outside `services/retrieval/` and the stub itself | the script; skills plan section 9, phase 4 (search through the E9 interface) |

CI (`.github/workflows/gate.yml`) runs the second row's command on every
push and on pull requests into main; a red run is a failed gate.

The kit's own gate runs from `.agents/skills/shared/` with
`node --test scripts/*.test.mjs && node scripts/check-skill-tree.mjs`.

## Setup

Clone with submodules:

```bash
git clone --recurse-submodules <this repository>
```

The kit repository `shteynu/agent-skills` is public (dl-006), so cloning
it needs no access of its own.
