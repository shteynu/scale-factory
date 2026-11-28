# Kit pin: qa-testing evaluation set

## Metadata

- Branch: kit-pin-qa-evals
- Base branch: main
- Base commit: 38e4343
- Status: done, merged into main
- Last updated: 2026-11-28

## Objective

Move the kit submodule to shteynu/agent-skills aa26343 (merge of
shteynu/agent-skills#10: `qa-testing` (E4) gets an evaluation set of 17
cases, a code grader, a rubric and a baseline; the skill's rules are
unchanged).

## Completed

- Submodule `.agents/skills/shared` moved from 298b32b to aa26343; the
  binding's `kit-commit` updated.
- Gate: 391 tests, 390 pass, 1 todo; skills check (14 project skills on 24
  kit skills) and boundaries check pass.

## Open

- The baseline is at the ceiling on Opus and Haiku, on the code checks and
  the rubric; harder cases should come from suites in this project that
  passed with a defect in place (the set's `eval-set.md` says to add them
  to its holdout).

## Decided

- 2026-11-28: the owner told this session to merge shteynu/agent-skills#10
  and update the pin («Merge and pin»); merged as aa26343. The pin is
  merged into main directly, as with the earlier pins.

## Next concrete step

None on this branch.
