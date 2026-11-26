# Kit pin: session-management (E10)

## Metadata

- Branch: kit-pin-session-management
- Base branch: phase-4-service (phases are not yet merged to main)
- Base commit: 7a27efe
- Status: done, waiting for the owner's merge into phase-4-service
- Last updated: 2026-11-26

## Objective

Move the kit submodule to shteynu/agent-skills 4460584 (merge of
shteynu/agent-skills#2, which adds `session-management`, E10) and bind its
values for this project.

## Completed

- Submodule `.agents/skills/shared` moved from db02090 to 4460584; the
  binding's `kit-commit` updated.
- Binding: `Paths` row for run registers, `docs/agent-tasks/runs/`
  (planned); `Values` rows for writers at once (`open`, kit default two)
  and automatic turns (client limit); `Autonomous operation` points to E10
  instead of the open PR.
- `AGENTS.md`: the session-management route no longer says "from the next
  pin".

## Verification

- See the commit message for the commands and results.

## Next concrete step

The owner merges this branch into phase-4-service (or the phase line's
worker rebases onto it). The next managing session creates the first run
register under `docs/agent-tasks/runs/`.
