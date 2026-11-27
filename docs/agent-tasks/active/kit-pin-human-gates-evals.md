# Kit pin: human-gates evaluation set

## Metadata

- Branch: kit-pin-human-gates-evals
- Base branch: main
- Base commit: 54d69fa
- Status: done, merged into main
- Last updated: 2026-11-27

## Objective

Move the kit submodule to shteynu/agent-skills 1611c9e (merge of
shteynu/agent-skills#8: `human-gates` gets an evaluation set of 20 cases,
a code grader and a baseline; the skill's rules are unchanged).

## Completed

- Submodule `.agents/skills/shared` moved from 5fcdb5f to 1611c9e; the
  binding's `kit-commit` updated.
- Gate: 391 tests, 390 pass, 1 todo; skills check (14 project skills on 24
  kit skills) and boundaries check pass.

## Open

- The baseline is at the ceiling on Opus and Haiku; harder cases should
  come from real gate failures in this project (the set's `eval-set.md`
  says to add them to its holdout).

## Decided

- 2026-11-27: the owner told this session to merge shteynu/agent-skills#8
  and update the pin («Мерджи и пин»); merged as 1611c9e. The pin is merged into main
  directly, as with the earlier pins today.

## Next concrete step

None on this branch.
