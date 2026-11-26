# Kit pin: development-factory (E11)

## Metadata

- Branch: kit-pin-development-factory
- Base branch: phase-4-service (phases are not yet merged to main)
- Base commit: 2fa47d9
- Status: done
- Last updated: 2026-11-26

## Objective

Move the kit submodule to shteynu/agent-skills dc32fd9 (merge of
shteynu/agent-skills#3, which adds `development-factory`, E11) and bind
its values for this project.

## Completed

- Submodule `.agents/skills/shared` moved from 4460584 to dc32fd9; the
  binding's `kit-commit` updated.
- Binding:
  - `Decisions and owners`: accepting a new or changed project skill is
    the owner's decision; provisional use is `open`;
  - `Paths`: gap log `docs/agent-tasks/skill-gaps.md` (planned);
  - `Values`: gap count two and one new skill at a time (kit defaults);
    provisional project skills `open`, not allowed until the owner answers;
  - `Autonomous operation`: every substantial task passes the factory.
- `AGENTS.md`: route to development-factory.

## Open

- The owner was asked in chat on 2026-11-26 whether new project skills may
  be used provisionally before acceptance. Not put in
  `decisions/queue.yaml` on this branch, because the phase-4 worker appends
  to that file at the same place; the next session that holds
  phase-4-service records it there.

## Next concrete step

Record the owner's answer on provisional project skills in the decision
log, and the question in the queue if still open.
