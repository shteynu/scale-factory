---
name: scale-factory-binding
description: Project binding of the scale factory - who owns each human decision, how the methodologist panel is calibrated, where schemas, corpus, cards and decisions live, which models serve which roles, the threshold values the universal skills leave open, language rules, and the pinned version of the universal kit. Read whenever a universal or domain skill says "the binding names", sets or asks who decides something, or before an autonomous run.
metadata:
  tree-code: P1
  depends-on: scale-domain-foundations, human-gates, orchestration, retrieval-corpus
  kit-commit: db02090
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
deployment.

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
| Coordinator and item pipeline (draft, ADR-001 proposed) | `services/pipeline/` |
| Catalog | `catalog/` (planned) |
| Retrieval stub (lexical only, temporary, against the E9 draft) | `services/retrieval-stub/` |
| Corpus of source texts for the stub (supervisor support; rights provisional, dq-015) | `corpus/` |

## Models

Writer and reviewer run on different models so their errors do not
coincide; the three panelists on different models where available. The
concrete assignment is `open`.

## Values

| Value | Setting |
| --- | --- |
| Minimum group size for any reported aggregate | `open` |
| Minimum quote length for the quote check | 20 characters, proposed; `open` for Hebrew |
| Rights-guard similarity threshold | `open` |
| Item pool size per facet | three to five times the target |
| Pilot sample | hundreds per language; exact size set in the pilot protocol |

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
