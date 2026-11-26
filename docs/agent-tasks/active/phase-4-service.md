# Phase 4 (the service): the coordinator carries an item from specification to `translated`

## Metadata

- Branch: phase-4-service (cut from phase-3-languages at 612e851)
- Base branch: phase-3-languages, then main once dq-013 is decided
- Base commit: 612e851
- Current HEAD: see `git log`; this file is updated with every step
- Status: in progress
- Last updated: 2026-11-26
- Last agent/tool: Claude Code (desktop app), phase-4 worker session

## Objective

Skills plan, section 9, phase 4: skills E1, E2, E3, E4, E6, E8 and the E9
contract. Phase check: the coordinator (`services/pipeline/`) carries an
item from specification to `translated` with no manual steps except
people's decisions, and search goes through the E9 interface.

## User-visible outcome

- One driver that reads the store and runs every ready step: code steps
  directly, agent steps by storing the agent's output or writing an order
  (brief, model, output path) for the agent, person steps by naming the
  queue entry.
- A rework step: items returned by the reviewer, a persona probe or a
  reconciler go back to their writer for a new version, then through review
  and the rights check again.
- The screening, supervisor-role and supervisor-gender questions (and the
  instruction, which had no writer) written by a writer, reviewed, and
  translated in their own TRAPD step.
- Translation adjudication by the three-member panel with the
  cross-cultural panelist, blind and independent, combined by code
  (binding, Decisions and owners).
- One E9 interface module every caller uses, contract tests any
  implementation can run, and a gate that refuses imports of the stub from
  outside the interface.

## Scope

E1 (ADR-002, proposed), E2 (code), E3 (independent code review), E4
(property tests from the specification), E6 (driver, rework, panel
adjudication), E8 (boundary gate), E9 (interface and contract tests).

## Non-goals

- The real search (the owner's, dl-003, dl-004).
- Decisions that belong to people (dq-007, dq-008, dq-018, dq-021 and
  others).
- Re-adjudicating the 13 phase-3 items that are not reworked: the item
  statuses have no transition from `translated` back to `reviewed`; dq-021
  covers their single-instance adjudication.

## Acceptance criteria

- `node services/pipeline/run.mjs supervisor-support` runs the chain from
  the store; between its runs only agents (subagents following the orders)
  and people act.
- At least one reworked item and the screening questions reach
  `translated`, provisional, through the driver.
- No module outside `services/retrieval/` and `services/retrieval-stub/`
  imports the stub (gate).
- Nothing provisional is presented as verified.

## Decisions made

- dl-002, dl-004 (autonomy; push every branch).

## Assumptions

- dq-007 and dq-008 provisional, as in phase 3.
- ADR-001 proposed (dq-013); ADR-002 proposed (this phase).

## Completed

- Task file.

## In progress

- E9 interface module, contract tests, boundary gate.

## Remaining

1. ADR-002 and the new schemas.
2. Rework step, question pipeline, panel adjudication of translations.
3. Driver (`run.mjs`) with orders and the model assignment (dq-009).
4. Independent code review (E3) and property tests (E4); fix findings.
5. Run the chain on supervisor-support; phase check; hand-over.

## Changed files

- New: this file.

## Verification evidence

### Passed

None yet in this phase.

### Failed

None.

### Blocked or not run

None.

### Environment

macOS, Node 22, zsh.

## Failed approaches

None yet.

## Known risks

- Inherited from phase 3: one panel instance adjudicated the 19 phase-3
  items (dq-021).

## Approval gates

- dq-013 before merging; ADR-002 approval (owner).

## Questions requiring an owner decision

- dq-007, dq-008, dq-013, dq-016 to dq-022.

## Next concrete step

Build `services/retrieval/` (interface, contract tests) and the boundary
gate, and move every caller of the stub to the interface.
