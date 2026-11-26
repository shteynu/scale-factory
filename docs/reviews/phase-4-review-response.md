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

## Second review (`phase-4-code-review-2.md`)

| Finding | Severity | Response | Test |
| --- | --- | --- | --- |
| Specification orders cannot be satisfied (order binding) | blocking | Fixed: the analyst's orders ask for `spec-<construct>` at the next version | service "the analyst's order asks for the specification …" |
| Second file of an output array unbound | important | Fixed: an order takes exactly one file | service "the driver takes round 2 to translated …" (two files held) |
| Rework-cap queue key includes the version | important | Fixed: one entry per item (`<id>\|rework-cap`); dq-025's key updated to match | same test (no entry added on reruns) |
| Persona orders name the raw packet | important | Fixed: blind view | same test (persona orders) |
| Items stuck in draft with no trace | important | Fixed: the review step requires every packet item rated once; every draft item that is not pending is reported each run with its reason: a reject under dq-014, a rights question under its entry (an existing one naming the item, else a new one), anything else held | review coverage: contract; reporting: checked on a copy of the run (11 under dq-014, 3 under dq-018, 1 under dq-025, no new entry) |
| No person's decision can be applied by code | important | Not built: owner question dq-027 (design needs approval) | none |
| Question and option feedback unrouted | important | Not built: part of dq-027 | none |
| Tests do not cover the claims | important | Added a driver test through round 2 with fabricated agent files on a temp copy: order binding (model, id, two files), one queue entry per decision including the unanimous one, a split waiting under its entry, the rest translated and provisional, persona blinding, rerun idempotency and convergence; and a coordinator test for an id held by another schema | those tests |
| Specification approve/revise get no queue entry | important | Fixed: every specification decision the driver records gets an entry | none (no new specification decision in the run) |
| Reviews r2 and r3 made non-blind stand as evidence | important | Owner question dq-026 (provisional: stand) | none |

Not re-reviewed after these fixes.

## Third review (`phase-4-code-review-3.md`)

The reviewer (claude-fable-5-2) wrote none of the fixes; the fixes below
are by the implementer (claude-opus-5-5). Every mutation listed in the
review, and seven of these fixes, were run again on a scratch clone: all
eighteen fail the gate now (`node --test services/pipeline/`). Not
re-reviewed.

| Finding | Severity | Response | Test |
| --- | --- | --- | --- |
| Driver crashes on an empty output | important | Fixed: `orderBinding` reads id, version and model only from an object; `[]` is held (`exactly one file, the output holds 0`), `[null]` is left to the step contract and held with its cause | service "the driver takes round 2 …" (`no file`, `[null]`); "an order binds its output …" |
| Returned items waiting for their writer reported as rejected | important | Fixed: an item a rework packet carries, with no answer stored, is skipped; a returned item that no rework moved is held (`stays_in_draft`); only an item whose non-accepting verdicts are all `reject` is reported as rejected | service "an item a rework packet carries …" (the run at db56b9b) |
| Rights entry lookup takes any entry naming the item | important | Fixed: an entry whose question is about rights and that names the item as a whole id, else the item's own `<id>\|rights` entry | service "a rights doubt gets an entry of its own …" |
| Tests do not cover several fixes (11 mutations) | important | Fixed: tests added for each; all eleven fail the gate now | the new service tests; "a review rates every item …"; "a specification decision is queued …" |
| Task file states the phase check as met | important | Fixed in the task file: the main path reached `translated` in the real run with no manual step; whether that meets the phase check is dq-027 (the commit subjects of 566357b and cead672 stay; history is not rewritten) | none |
| `--check` passes a two-file output | minor | Fixed: `--check` uses `orderBinding` | service "the driver takes round 2 …" (`--check` on every held case) |
| `dq-014` hard-coded | minor | Fixed: found by `driver_key: "rejected-items"`, added to dq-014; another queue gets an entry of its own | service "items that stay in draft …" (the snapshot queue has no key: a new entry) |
| Specification confirmation written after the decision; two entries at the cap | minor | Fixed: written before the decision; a revise at the cap gets only the run-budget entry | the normal path by "a specification decision is queued …"; the interruption by reading |
| Snapshot test needs commits on the branch | minor | Owner question dq-035 (merge method, tag or fixture) | none |
| Older driver test copies the live run | minor | Fixed: it and the new tests read the snapshot (store, models, personas, queue); the analyst's-order test still copies `models.json` and `personas.json` from the live run (they are fixed per run) | service "the driver resumes the run …" |
| Rework-cap entry text frozen | minor | Partly: the entry stays one per item; the report line names the version and the remarks open now | service "items that stay in draft …" |
| Held file logged on every run | minor | Fixed: once per cause | service "the driver takes round 2 …" |
