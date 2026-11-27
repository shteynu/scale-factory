# Kit pin: decision ids across branches, kit README

## Metadata

- Branch: kit-pin-decision-ids
- Base branch: main
- Base commit: aa6ddf5
- Status: done, merged into main
- Last updated: 2026-11-27

## Objective

Move the kit submodule to shteynu/agent-skills 5fcdb5f (merge of
shteynu/agent-skills#7: `human-gates` gets an `Identifiers` section on
queue and log ids across parallel branches; the README says the kit is
public). The move also takes in shteynu/agent-skills#6 (the MIT licence,
e9d6338), which was merged after the last pin.

## Completed

- Submodule `.agents/skills/shared` moved from 841b5da to 5fcdb5f; the
  binding's `kit-commit` updated.
- Gate: 383 tests, 382 pass, 1 todo; skills check (14 project skills on 24
  kit skills) and boundaries check pass.

## Open

- The binding gives parallel lines no id ranges or prefixes, so the kit's
  default holds: before taking an id, fetch and take the next above the
  highest on every branch that adds entries. This is what the dl-044 choice
  did by hand.

## Decided

- 2026-11-27: the owner told this session to merge shteynu/agent-skills#7
  («Смерджи сам»); merged as 5fcdb5f.
- 2026-11-27: the owner told this session to merge the pin into main
  («Мерджи»).

## Next concrete step

None on this branch.
