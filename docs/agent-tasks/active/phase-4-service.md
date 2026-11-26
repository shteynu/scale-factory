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
- E9 interface (`services/retrieval/interface.mjs`): `openRetrieval` (stub,
  sync), `connectRetrieval` (stub or the module named by the caller or
  `SCALE_FACTORY_RETRIEVAL`; an unloadable module is an `unavailable`
  error, no fallback), `conform` (every response checked against the
  contract; a breach is `unavailable`), the shared normalizer, minimum quote
  length and error codes, `sourceText` through `get`. Ingestion convention
  for contract tests: a corpus directory in the `corpus/` layout (project
  choice, not in the E9 draft).
- Contract tests (`services/retrieval/contract.mjs`): 13 cases from the
  draft, runnable against any implementation
  (`node services/retrieval/contract.mjs <module>|stub`); cross-language
  search is a known gap of the stub (`todo` in the test, failure for any
  other implementation); `verifyRecordedCitations` for a swap. On the stub:
  12 hold, 1 gap.
- Every caller moved to the interface: pilot-run, build-spec, run-evals,
  rights-guard, spec and rights tests; `quality.mjs`, `quality.test.mjs` and
  `corpus.test.mjs` moved from the stub to `services/retrieval/`.
- Gate (E8) `scripts/check-boundaries.mjs` with its paired test: no import
  of the stub from outside `services/retrieval/` and the stub. Added to the
  verification matrix and to a gate inventory in `AGENTS.md`; binding
  `Paths` names the interface.

## In progress

- ADR-002 and the new schemas.

## Remaining

1. (in progress)
2. Rework step, question pipeline, panel adjudication of translations.
3. Driver (`run.mjs`) with orders and the model assignment (dq-009).
4. Independent code review (E3) and property tests (E4); fix findings.
5. Run the chain on supervisor-support; phase check; hand-over.

## Changed files

- New: this file.

## Verification evidence

### Passed

- `node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs && node scripts/check-boundaries.mjs`
  after the E9 interface and the gate, 2026-11-26: 117 tests, 116 pass, 1
  todo (cross-language search on the stub), 0 fail; skills check passed;
  boundaries check passed (38 modules).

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

Write ADR-002 (proposed) and the schemas for rework, questions and the
panel's translation ratings.
