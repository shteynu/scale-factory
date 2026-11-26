# Phase 1 (core): schemas, coordinator, dry run

## Metadata

- Branch: phase-1-core
- Base branch: main
- Base commit: d7f22cf
- Current HEAD: the commit that adds this file
- Status: phase 1 check passed; waiting for the owner on ADR-001 (dq-013)
  before merging; phase 2 can start on its own branch from this one
- Last updated: 2026-11-26
- Last agent/tool: Claude Code (desktop app)

## Objective

Finish phase 1 of the skills plan (section 9): "a dry run: two stub roles
pass a file by schema, a person's transition is blocked". The owner started
the autonomous pipeline on 2026-11-26 ("Начнем автономный агентский
конвеер").

## User-visible outcome

- `schemas/`: `envelope@1` and six file schemas for roles 1–4.
- `services/pipeline/`: validator, file store, coordinator, item pipeline
  (D1 statuses), stub roles, dry run, tests.
- `docs/adr/adr-001-pipeline-files-and-coordinator.md` (proposed).
- `decisions/queue.yaml`: dq-013 (approve ADR-001), dq-014 (status for a
  rejected item).

## Scope

The phase 1 check. The kit skills of phase 1 (U1–U6, E0, E7) already exist
in the pinned kit and are not changed here.

## Non-goals

- Real agent roles, the retrieval stub, items of a real construct (phase 2).
- Translation, panel and data steps (phases 3–5).

## Acceptance criteria

- The dry run passes files between stub roles, each validated by schema.
- Every role and the coordinator code are refused a person's transition;
  the owner is refused without a decision-log entry.
- The QA properties of qa-testing hold in tests: off-schema file rejected,
  person transition unreachable, deterministic run.
- The project gate passes.

## Decisions made

- dl-002: autonomous work is allowed.
- The owner's message of 2026-11-26 starts development.

## Assumptions

- ADR-001 is proposed, not approved; everything here is provisional until
  dq-013 is decided. Merging to `main` is the owner's.
- dq-014 provisional: a rejected item stays `draft` with the verdict.

## Completed

- Schemas, validator, store, coordinator, item pipeline, stub roles, dry
  run, 21 tests (this commit).
- Binding `Paths`: `schemas/` and `services/pipeline/` are no longer
  planned. `AGENTS.md` matrix: a row for `schemas/` and `services/`.

## In progress

Nothing.

## Remaining

- Owner: dq-013, dq-014.
- `reviewed -> translated` has no guard yet; phase 3 adds one requiring a
  reconciled translation. Only the dry-run stub uses it now.
- Phase 0 gaps, upstream in `shteynu/agent-skills`: the tree gate does not
  yet check that every mentioned schema exists, or that every role skill
  has an eval set.
- Cloud sessions' access to the private submodule is unchecked.

## Changed files

- New: `schemas/*.json` (7), `services/pipeline/*.mjs` (8),
  `docs/adr/adr-001-pipeline-files-and-coordinator.md`, this file.
- Changed: `AGENTS.md`, `.agents/skills/scale-factory-binding/SKILL.md`,
  `decisions/queue.yaml`.

## Verification evidence

### Passed

- `node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs`,
  2026-11-26: 26 of 26 tests passed; "Skills check passed: 14 project
  skills on 21 kit skills".
- `node services/pipeline/dry-run.mjs <dir>`: three steps ok; 4 of 6 items
  reached `reviewed` (one then `translated` by the stub panel), one held by
  the review, one by the rights check; four person-gate attempts refused
  (`belongs_to_person` ×3, `no_decision` ×1); 3 role calls.

### Failed

None.

### Blocked or not run

- No CI (dq-012).
- Push of `phase-1-core`: `git push origin phase-1-core` and
  `git push -u origin phase-1-core` were refused by the session's
  permission check on 2026-11-26; the owner then pushed the branch by hand
  and allowed the agent to push every branch itself. The allow rule
  probably takes effect only in a new session.

### Environment

macOS, Node 22.23.3, zsh.

### Residual risk

- The validator covers only the keywords the schemas use; a new keyword
  throws until it is implemented.
- The decision-log reader handles only the fixed record layout.

## Failed approaches

- `structuredClone` of the pipeline definition fails: transitions carry
  guard functions. Copy with spreads.

## Known risks

- dq-005: whether an agent methodologist panel is accepted is unresolved.

## Approval gates

- dq-013 (ADR-001) before merging to `main`.
- dq-004 (E9 retrieval contract) before the retrieval stub is final.

## Questions requiring an owner decision

- dq-013, dq-014; still open from setup: dq-004, dq-011, dq-012.

## Next concrete step

Start phase 2 on branch `phase-2-pilot` cut from `phase-1-core`: the
retrieval stub (reading pack for supervisor support plus full-text search,
against the E9 draft), then construct analysis for supervisor support
(dq-011, provisional).
