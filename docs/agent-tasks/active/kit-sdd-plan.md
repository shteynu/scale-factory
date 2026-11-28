# Kit as the product: plan of work on the skills

## Metadata

- Branch: kit-sdd-plan
- Base branch: main
- Base commit: fc7be90
- Status: step 1 in progress: the proving run is the line `reconciler-flags` (its own task file)
- Last updated: 2026-11-28
- Last agent/tool: Claude Code (desktop app), claude-opus-5-5

## Objective

The product is the kit `shteynu/agent-skills`: `development-factory` (E11)
and the E-layer role skills, a set of skills for spec-driven development
(spec, architecture, implementation, review, QA, with human gates).
scale-factory is where the owner breaks these skills in on real work
(owner, 2026-11-28). This file keeps the plan of work on the skills and
where it stands, so that a new session can continue from it.

## Completed

Evaluation sets with a run baseline, each merged into the kit and pinned
into main here:

| Skill | Kit PR, merge | Pin in main | Baseline (code checks; rubric) |
| --- | --- | --- | --- |
| `development-factory` (E11) | earlier | earlier | at the ceiling (its `eval-set.md`) |
| `human-gates` (U3) | shteynu/agent-skills#8, 1611c9e | d482bf8 | Opus and Haiku 1.00 |
| `product-spec` (E12) | shteynu/agent-skills#9, 298b32b | 38e4343 | Opus and Haiku 1.00; rubric Opus 3×5, Haiku 2,3,3,3,3 |
| `code-review` (E3) | shteynu/agent-skills#9, 298b32b | 38e4343 | Opus 1.00; Haiku dev 0.96, holdout 1.00 |
| `qa-testing` (E4) | shteynu/agent-skills#10, aa26343 | fc7be90 | Opus and Haiku 1.00; rubric 3 on all ten |

Each set's rounds, fixes and limits are in the kit, in
`<skill>/references/eval-set.md`. No skill rule was changed in this work.

What the sets showed:
- `code-review` on Haiku marks a missing-test finding `confirmed` with
  nothing run (2 of 10 runs); the skill allows `confirmed` only for what
  was run.
- All baselines are at or near the ceiling. They guard against a change
  that makes a role worse; they do not show where a role could be better.
  The cases are synthetic and written by the skills' author.

What the project shows about the kit (read 2026-11-28):
- The SDD chain has not been run end to end on real work here. The binding
  names the path for development specs
  (`docs/agent-tasks/active/<branch>.spec.md`) and the owner as their
  approver, but no `.spec.md` exists; phases 1 to 5 ran from the skills
  plan and task files, without `product-spec`.
- The gap log path `docs/agent-tasks/skill-gaps.md` is marked planned; the
  file does not exist, so no real failure of a skill is recorded.
- Phases 4 and 5 wait on owner decisions in `decisions/queue.yaml`; for
  phase 4 above all dq-027 (whether to build the code that applies a
  person's choice).

## Plan

In order; each step is its own line of work.

1. **Proving run** (first). Take one real line in this project through
   `development-factory` end to end: intake, a spec in `.spec.md` approved
   by the owner, an architecture record if the line needs one,
   implementation, review and QA against the spec's criterion numbers.
   Candidate: the code dq-027 asks about, if the owner decides to build
   it; it is a feature with no spec, the case `product-spec` is for. A bug
   fix with a known cause (such as phase 5's role-8 grader pattern) needs
   no spec and does not test the chain.
2. **Gap log.** Create `docs/agent-tasks/skill-gaps.md` in the kit's
   format (development-factory `references/skill-gaps.md`) with the
   proving run, and record every place a skill failed, was missing or was
   worked around. A real failure becomes a holdout case in that skill's
   evaluation set; a gap seen twice gets a proposal.
3. **Evaluation sets** for the role skills still without one:
   `architecture-decisions` (E1) first, then `implementation` (E2) and
   `agent-evals` (E5). Lower value than real use while the existing sets
   sit at the ceiling.
4. **`code-review` wording.** Make `Verifying claims` plainer about
   `confirmed` versus `plausible`, and rerun its set against the recorded
   baseline.
5. **Draft lines.** Only `development-factory`, `product-spec` and
   `session-management` say they are drafts; the others are drafts by the
   same rule (`skill-authoring` `Done`) and should say so.
6. **Second consumer** (skills plan section 9, phase 7): an independent
   project uses the kit; what had to change in it is the list of
   universality defects.
7. **Owner approval** of the U and E layers (`skill-authoring` `Done`):
   the owner's decision only.

## Open

- None for the owner at this level; the proving run's questions are in
  `active/reconciler-flags.md`.

## Decided

- 2026-11-28: the line for the proving run is `reconciler-flags` (phase 5
  `Remaining` 4: the driver routes persona flags addressed to the
  reconciler), the owner's choice («Reconciler flags (Recommended)»). The
  plan's candidate dq-027 was out of date when this file was written: it
  was decided as dl-026 and built, reviewed and merged in phase 5
  (ADR-004, merge 2b8fd37). Progress is in
  `active/reconciler-flags.md`; the gap log `skill-gaps.md` is started
  with it (step 2). The cleanup that `Open` asked for (branches
  `kit-pin-ps-cr-evals`, `kit-pin-qa-evals`, `kit-sdd-plan`, local and on
  GitHub) is done; none of them exists.

- 2026-11-28: the owner states that the kit is the product and
  scale-factory its proving ground («Кит как продукт, development-factory,
  набор скиллов для разработки по методу spec driven development. и да
  scale factory хочу обкотать на нем эти скиллы»); the owner asked to
  record this plan, save progress and continue in a new session.

## Next concrete step

Follow `active/reconciler-flags.md`; after its retrospective, step 2's gap
entries and then step 3.
