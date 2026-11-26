# Kit pin: factory roles and product-spec (E12)

## Metadata

- Branch: kit-pin-factory-roles
- Base branch: phase-4-service (phases are not yet merged to main)
- Base commit: cead672
- Status: done, merged into phase-4-service (241cc4b)
- Last updated: 2026-11-26

## Objective

Move the kit submodule to shteynu/agent-skills 4ade577 (merge of
shteynu/agent-skills#4: development roles in `development-factory`, the
new product role `product-spec`, E12) and bind the roles for this project.

## Completed

- Submodule `.agents/skills/shared` moved from dc32fd9 to 4ade577; the
  binding's `kit-commit` updated.
- Binding:
  - `Decisions and owners`: approving a development spec is the owner's,
    not provisional (the binding allowed none before; this states it);
  - `Paths`: development specs next to their task files in
    `docs/agent-tasks/active/`;
  - `Autonomous operation`: development roles and their kit skills, kept
    apart from the pipeline roles 1 to 9 and M; no other model is named for
    the reviewer and QA.
- `AGENTS.md`: the factory route names the roles and product-spec.

## Open

- Whether specs may be approved provisionally, and which model the
  reviewer and QA use, are the owner's to set; until then the binding's
  conservative reading holds. Not added to `decisions/queue.yaml`, which
  the phase-4 worker is editing.

## Decided

- 2026-11-26: the owner merged shteynu/agent-skills#4 (4ade577) and
  shteynu/scale-factory#4 (241cc4b); the branches and the pin worktree
  are removed.

## Next concrete step

None on this branch. The two owner decisions under `Open` stay open; the
first real feature or bug line run through the factory is the roles'
second consumer.
