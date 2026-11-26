# Phase 4: response to the code review (E3) and the QA report (E4)

The implementer's response to `phase-4-code-review.md` and
`phase-4-qa.md`. "Fixed" means the change is in and a test covers it; it
does not mean re-reviewed. A second independent review of these fixes has
not been done.

## Code review (E3)

| Finding | Severity | Response | Test |
| --- | --- | --- | --- |
| Stale translation applied to a revised item | blocking | Fixed: `decidedIn` counts a decision only if its packet holds the unit's current English text (and its options') | properties P7b "a panel decision moves only the version …" |
| A writer's rework dropped without a record | blocking | Fixed: the rework applies to a later version while the text is the one listed; otherwise `stale`, kept in the attempts log and shown as `held` in every run | service "a rework that arrives after its item moved on …" |
| Round-2+ review not blind | important | Fixed: orders point at blind views (`runs/<c>/orders/views/`) of review and translation packets. Reviews r2 and r3 were made with the leak; both reviewers report not using it | service "a blind view …"; driver test (no order names a packet store file) |
| Driver never converges after a question-set revision | important | Fixed: `create-questions` is a code step once per set version | driver test (`second.passes === 1`) |
| Agent output id not bound to the order | important | Fixed: the driver holds a file whose id, version or model differs from the order (`not_the_order`, logged); the coordinator refuses an output that reuses a stored id@version or an id of another schema; `--check` reports the same | properties P5 (invalid outputs; collision) |
| Model-mismatch note never reaches the report | important | Fixed: a file with another model than the order's is held, not stored | properties P5 fixture (pool with its model) |
| Unanimous decisions and caps have no queue entry | important | Fixed: one queue entry per translation decision (confirm, or choose for split units), per specification outcome that goes to a person, per run-budget cap; idempotent by `driver_key` | properties P7c (driver appends one entry) |
| False "translation split" waiting entries | important | Fixed: only units whose current version is in the packet and that a decision splits | none beyond the driver test (no split in the run yet) |
| Feedback on questions and options dropped | important | Partly: remarks on questions and options of later rounds are mapped to their question; they, persona flags to the reconciler and all `escalations` are shown in every report (`escalations`); no code routes them yet (ADR-002, open question 5) | none |
| Split queue entry promises a mechanism that does not exist | important | Wording fixed; the mechanism is ADR-002 open question 4 | none |
| The driver test asserts almost nothing | important | Partly: convergence and blinding asserted on every state; QA's property tests drive the driver through stored, invalid and split outputs on a scenario run | properties P5, P7c |
| `openRetrieval` hardwires the stub in run-evals | minor | Documented: the baselines were recorded on the stub; a swap records them again (ADR-002, open question 6) | none |
| `conform` rejects async implementations | minor | Open (ADR-002, open question 6) | none |
| A failed rights check throws out of the driver | minor | Fixed: held | none |
| Queue append not atomic with the decision | minor | Fixed by `driver_key`: an interrupted run finds its entry again | none |
| `checkOrder` ignores `runsDir` | minor | No change: the output path is stored relative to the repository and resolves to the same file | none |

## QA defects (E4)

All six fixed; their `todo` markers were removed, so the gate now runs
them:

1. A colliding output escaping as an exception: refused by the step
   contract and recorded.
2. A failed output missing from the final report: `held` persists across
   passes.
3. A question returned on another writer's set: the guard checks the
   writer.
4. A decision translating a revised version: as the first blocking
   finding.
5. A split specification decision without a queue entry: refused.
6. The driver not queueing a split specification: one entry, by
   `driver_key`.

Two QA fixtures changed with the rules: the specification fixture passes a
queue entry (a split or a rejection needs one), and the pool fixture
carries the writer's model from `models.json`.
