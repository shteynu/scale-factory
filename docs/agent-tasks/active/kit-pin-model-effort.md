# Kit pin: model and effort for each role

## Metadata

- Branch: kit-pin-model-effort
- Base branch: phase-4-service (phases are not yet merged to main)
- Base commit: 8f500a2
- Status: done, merged into phase-4-service (a285961)
- Last updated: 2026-11-26

## Objective

Move the kit submodule to shteynu/agent-skills 841b5da (merge of
shteynu/agent-skills#5: `development-factory` and `session-management`
take model and effort for each role and worker from the binding) and give
the binding its table of models and efforts.

## Completed

- Submodule `.agents/skills/shared` moved from 4ade577 to 841b5da; the
  binding's `kit-commit` updated.
- Binding `Models`: a table of model and effort for each development role,
  for evals, for read-only work and for mechanical edits, all provisional
  (dq-043); the pipeline roles keep `runs/<construct>/models.json` and the
  session's own effort.
- Binding `Autonomous operation`: the factory line names 841b5da; the line
  "No other model is named for the reviewer and QA" now points to `Models`.
- `decisions/queue.yaml`: dq-043 (approve the table), waiting for the
  owner. dq-036 to dq-042 are taken on claude/phase-5-data-aaef82, so this
  branch skips them.

## Open

- dq-043: the owner confirms or changes the table.
- Effort for the pipeline roles (an `effort` field in `models.json` and in
  the orders) is not added; a later step if the owner wants it.

## Decided

- 2026-11-26: the owner told this session to merge shteynu/agent-skills#5
  («мерджи»); merged as 841b5da.
- 2026-11-26: the owner told this session to merge shteynu/scale-factory#5
  («Восстанови и мерджи»); merged as a285961. The PR had closed twice when
  its branch was deleted before the merge; the branch was pushed again
  from the local commit 4883373 each time. The pin worktree is removed.

## Next concrete step

None on this branch. The owner deletes the remote branches
kit-pin-model-effort (scale-factory) and factory-model-effort
(agent-skills); dq-043 stays open for the owner.
