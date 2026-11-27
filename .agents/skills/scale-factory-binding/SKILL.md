---
name: scale-factory-binding
description: Project binding of the scale factory - who owns each human decision, how the methodologist panel is calibrated, where schemas, corpus, cards and decisions live, which models serve which roles, the threshold values the universal skills leave open, language rules, and the pinned version of the universal kit. Read whenever a universal or domain skill says "the binding names", sets or asks who decides something, or before an autonomous run.
metadata:
  tree-code: P1
  depends-on: scale-domain-foundations, human-gates, orchestration, retrieval-corpus
  kit-commit: 5fcdb5f
---

# Scale Factory Binding

Values marked `open` are waiting in `decisions/queue.yaml`; until decided,
work that depends on them is provisional or waits, as
[human-gates](../shared/human-gates/SKILL.md) says.

## How to read this skill

Always in force: `Decisions and owners` — every role needs it to recognize
a gate; `Kit version` — it fixes which universal rules apply. Conditional:
`Panel calibration` — a panel decision is to be confirmed; `Paths` —
reading or writing project files; `Models` — assigning a model to a role;
`Values` — a skill asks for a threshold; `Languages` — translating or
reviewing translations; `Known constraints` — before a pilot or a client
deployment; `Autonomous operation` — a session runs or coordinates work
without the owner present.

## Decisions and owners

| Decision | Kind | Owner | Provisional allowed |
| --- | --- | --- | --- |
| Approve a construct specification | approve | methodologist panel, then the human methodologist at audit | yes |
| Choose a translation | choose | panel with the cross-cultural panelist; bilingual experts confirm | yes |
| Cognitive interviews | — | live participants; by definition not an agent | no |
| Admit items to the pilot | admit | owner (real people are involved) | no |
| Accept items as verified or rejected | accept | pre-registered criteria + owner's confirmation | no |
| Fix pilot acceptance criteria | approve | owner, on the panel's proposal | no |
| Architecture records, merges to `main` | approve | owner | no |
| Send letters to rights holders | admit | owner sends; agents draft | no |
| Rights questions | approve | owner | no |
| Approve a development spec (product-spec `Approval and versions`) | approve | owner | no |
| Accept a new or changed project skill (development-factory `Skill gaps`) | approve | owner; domain skills are also reviewed by the human methodologist at audit | yes (dl-005) |

"Owner" is the project owner. The human methodologist has two one-time
tasks, both at the end: calibration of the panel and audit of the final
package.

## Kit version

The universal kit (`U` and `E` skills) is the Git submodule
`.agents/skills/shared`, pinned at the commit in this skill's
`metadata.kit-commit`. The project gate refuses a mismatch. Updating the kit
is a deliberate change: move the submodule, update `kit-commit`, run the
gate, note it in the commit. A defect found in a universal skill is fixed
upstream in `shteynu/agent-skills`, never in the submodule.

The same kit is enabled for Claude Code as the `agent-skills@shteynu`
plugin in `.claude/settings.json`; the plugin tracks the kit's latest
commit, so when they differ, the submodule is the version in force.

Two kit skills have other names than in the skills plan, because they
existed before the plan:

| Plan | Kit skill |
| --- | --- |
| E0 `engineering-foundations` | `verification` |
| E7 `task-handoff` | `task-tracker` |

## Panel calibration

The human methodologist rates a code-drawn sample (proposed: 50 items and 2
specifications) blind to the panel. Agreement statistic and threshold:
`open` (proposed: weighted kappa on the 1–4 relevance ratings). Until
calibration, no panel decision leaves provisional status.

## Paths

| What | Path |
| --- | --- |
| Research staging (cards, sources, plan, ADR draft) | `docs/scale-factory-research-2026-11-26/` |
| Scale card schema | `docs/scale-factory-research-2026-11-26/CARD_SCHEMA.md` |
| Scale cards | `docs/scale-factory-research-2026-11-26/cards/` |
| Skills plan | `docs/scale-factory-research-2026-11-26/skills-plan.md` |
| Retrieval contract draft | `docs/scale-factory-research-2026-11-26/adr-e9-retrieval-contract.md` |
| Decision queue | `decisions/queue.yaml` |
| Decision log | `decisions/log.yaml` |
| Task files | `docs/agent-tasks/active/` |
| File schemas, one file per schema version (draft, ADR-001 proposed) | `schemas/` |
| Coordinator, pipelines and the driver, services/pipeline/run.mjs (draft, ADR-001 and ADR-002 proposed) | `services/pipeline/` |
| Brief templates the driver renders into orders | `services/pipeline/briefs/` |
| Catalog store (entries, forms, cards, bundle specifications and bundles; ADR-003 proposed) | `catalog/` |
| Bundle specifications | `catalog/bundle-specs/` |
| Rendered bundles, one file per language | `catalog/bundles/` |
| Analysis code: CFA, invariance, EFA, reliability, suppression, synthetic generator (ADR-003 proposed) | `services/analysis/` |
| Catalog build and lineage | `services/catalog/` |
| Bundle assembler | `services/bundle/` |
| Synthetic analysis run (not pilot data) | `runs/synthetic-supervisor-support/` |
| Retrieval interface (E9): the only way code reaches the corpus; contract tests; quality set runner | `services/retrieval/` |
| Retrieval stub (lexical only, temporary, against the E9 draft) | `services/retrieval-stub/` |
| Corpus of source texts for the stub (supervisor support; kept while the repository is private, dl-020; a rights review before it is made public) | `corpus/` |
| Evaluation sets and baselines (E5 role sets, E9 quality set) | `evals/` |
| Pipeline runs: analyst drafts, agent outputs, coordinator stores | `runs/` |
| Run registers of autonomous runs, one file per run, written by the managing session (session-management `The run register`) | `docs/agent-tasks/runs/` (planned) |
| Skill gap log, kept across runs (development-factory `Skill gaps`) | `docs/agent-tasks/skill-gaps.md` (planned) |
| Development specs, one per line, next to its task file and named after its branch with the ending .spec.md (product-spec) | `docs/agent-tasks/active/` |
| Rights-guard comparison set (published items quoted from the corpus) | `corpus/comparison/` |

## Models

Writer and reviewer run on different models so their errors do not
coincide; the three panelists on different models where available. The
concrete assignment is `open` (dq-009); a run's provisional assignment is
`runs/<construct>/models.json`, whose `distinct` pairs the driver enforces.
Effort for the pipeline roles is set in the same file (`effort`, confirmed by
the owner, dl-008); the driver writes it into each order next to the model and refuses a
level the client does not offer, or an `effort_not_below` pair in which the
first role (one that judges or feeds the second's work) runs at lower effort.
A run whose file sets no effort has its orders say `inherited`: the handing
session's own effort. An order shows the assigned effort only; the session
that hands it records the model and effort the client actually applied in
its run register or task file (session-management `Choosing the worker`).
Persona runs at high, not below the writers its flags feed (dq-045,
confirmed by the owner as dl-044).

Development roles (`Autonomous operation`) take their model and effort from
this table; development-factory `Where each role runs` and
session-management `Choosing the worker` apply them. The owner confirmed
the table on 2026-11-26 (dl-007); it is the field the run plan's
`models.source` names.

| Work | Model | Effort |
| --- | --- | --- |
| product | opus | high |
| architect | opus | xhigh |
| implementer | `inherited`: the coordinating session's model | high |
| reviewer | fable, another model than the implementer's | high |
| QA | sonnet, another model than the implementer's | high |
| evals | the role under test on its own row's model and effort; the rubric grader on sonnet | the role's |
| read-only searches and lookups in subagents | haiku | low |
| mechanical edits (renames, formatting, moving text) | sonnet | medium |

A session cannot start above the coordinating session's model or effort
(client profile `Model and effort`), so a role above that level runs as a
subagent or in a session the owner starts.

## Values

| Value | Setting |
| --- | --- |
| Minimum group size for any reported aggregate | 10 (dq-006; decided under the owner's delegation, dl-014) |
| Minimum quote length for the quote check | 20 characters, proposed; `open` for Hebrew |
| Rights-guard similarity threshold | 0.6 (dq-016; decided under the owner's delegation, dl-021) |
| Item pool size per facet | three to five times the target |
| Pilot sample | hundreds per language; exact size set in the pilot protocol |
| Worker sessions writing at once in an autonomous run | `open`; the kit default of two applies until the owner sets one |
| Automatic turns without an owner message | the client's own limit; none set here |
| Times a skill gap signal is seen before it is acted on | the kit default of two |
| New skills started at once in a run | the kit default of one |
| Provisional use of a new or changed project skill before it is accepted | allowed, marked as a draft, until the owner accepts it (dl-005) |

## Languages

- Source language: English. Targets: Hebrew and Russian.
- Hebrew gender strategy: `open`.
- Russian address: formal `вы` throughout, provisional.

## Known constraints

- Whether an agent panel is accepted where the instrument will be used is
  unresolved: surveys in Israeli schools probably need a responsible human
  researcher and approval from the Chief Scientist of the Ministry of
  Education; clients or publications usually expect a human expert panel.
  Check before the first pilot.
- Several published scales allow only noncommercial or research use (see
  each card's `license`). A paid deployment needs permission or a
  replacement scale.
- The real search over the literature is implemented by the owner against
  the retrieval contract; until then agents use the stub through the same
  interface.

## Autonomous operation

The owner's standing instructions, in their words (2026-11-26): «хочу чтобы
работа была полностью автономной за исключением раг» (I want the work to be
fully autonomous, except RAG); «можешь пушить все сам» (you can push
everything yourself); new sessions open «в зависимости от переполнения
контекста или еще по каким либо параматерам» (depending on context
overflow or other parameters), with no scheduler. Recorded as dl-004.

- One coordinating session manages worker sessions: it opens, briefs,
  checks, continues and replaces them. The mechanism is the kit's
  `session-management` (E10), in force from kit commit 4460584. Its
  register is `docs/agent-tasks/runs/<run-id>.md` (`Paths`); its limits
  are in `Values`.
- Every substantial task first passes the kit's `development-factory`
  (E11), in force from kit commit dc32fd9, with development roles from
  4ade577 and model and effort for each role from 841b5da. It chooses the topology with recorded reasons, gives each line
  its chain of roles, staffs them with skills and keeps the gap log
  (`Paths`). Consent to multi-agent work is given (dl-002, dl-004). Its
  thresholds are in `Values`; accepting a skill is in `Decisions and
  owners`.
- Development roles (development-factory `Roles`) are for work on this
  repository: specs, services, schemas, scripts and skills. They are not
  the pipeline roles 1 to 9 and M (construct analysis to the catalog),
  which the driver orders for a construct. The kit's role skills serve
  them: product `product-spec`, architect `architecture-decisions`,
  implementer `implementation`, reviewer `code-review`, QA `qa-testing`,
  evals `agent-evals`. A change to a pipeline role skill is a role-change
  line, checked against that role's set in `evals/`. Specs and decision
  records are approved by the owner, never provisionally (`Decisions and
  owners`). Their models and efforts are in `Models`, confirmed by the
  owner (dl-007); the reviewer's and QA's fresh context is required
  whatever the model.
- A worker goes step after step without waiting for the owner, and commits
  and pushes its branch after every step. Pushing covers branches only:
  merging to `main` and force-pushing are not covered.
- A new session opens:
  - at the end of a phase, with a new branch and task file;
  - for an independent line, on its own branch and worktree;
  - when a session's context is degraded.
  It never opens on a schedule.
- Human decisions follow `Decisions and owners`: provisional in the queue
  where allowed; otherwise that line waits and independent work goes on.
- Not autonomous:
  - the literature search (RAG), which the owner writes against E9. Agents
    write only the stub, its corpus (dl-003) and the contract tests;
  - everything the owner or live people decide or do.
- A block stops its line, is recorded in the task file and reported. A
  refused command is never retried in another form.
