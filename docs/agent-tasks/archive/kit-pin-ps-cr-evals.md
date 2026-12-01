# Kit pin: product-spec and code-review evaluation sets

## Metadata

- Branch: kit-pin-ps-cr-evals
- Base branch: main
- Base commit: d482bf8
- Status: done, merged into main
- Last updated: 2026-11-27

## Objective

Move the kit submodule to shteynu/agent-skills 298b32b (merge of
shteynu/agent-skills#9: `product-spec` (E12) and `code-review` (E3) get
evaluation sets, code graders and baselines; the skills' rules are
unchanged).

## Completed

- Submodule `.agents/skills/shared` moved from 1611c9e to 298b32b; the
  binding's `kit-commit` updated.
- Gate: 391 tests, 390 pass, 1 todo; skills check (14 project skills on 24
  kit skills) and boundaries check pass.

## Open

- Both baselines are at or near the ceiling. code-review on Haiku
  marks a missing-test finding `confirmed` with nothing run (2 of 10 runs);
  this matters if the binding ever puts the reviewer on Haiku.
- Harder cases should come from real review and spec failures in this
  project (each set's `eval-set.md` says to add them to its holdout).

## Decided

- 2026-11-27: the owner told this session to merge shteynu/agent-skills#9
  and the pin («Мердж все»); merged as 298b32b. The pin is merged into
  main directly, as with the earlier pins today.

## Next concrete step

None on this branch.
