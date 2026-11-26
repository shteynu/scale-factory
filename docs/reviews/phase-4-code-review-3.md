# Phase 4 code review 3 (E3): re-review of the fixes to the second review

- **Change:** `git diff a5dd7b7 HEAD -- services schemas scripts docs/adr`
  (branch `phase-4-service`, HEAD `9785804`): the fixes of `ae3de9f` and the
  test change of `65a7a01`. Files: `services/pipeline/run.mjs`,
  `item-pipeline.mjs`, `coordinator.mjs`, `service.test.mjs`,
  `docs/adr/adr-002-service-driver-rework-panel.md`.
- **Read against:** the second review (`phase-4-code-review-2.md`), the
  implementer's response (`phase-4-review-response.md`, `Second review`),
  ADR-002 with `Changes after the reviews` and open questions 4 and 5,
  code-review, agent-foundations, the queue entries dq-014, dq-018, dq-025
  to dq-034, the task file `docs/agent-tasks/active/phase-4-service.md`.
- **Reviewer:** independent, model claude-fable-5-2; wrote no product code
  or tests. Date 2026-11-26.
- **Verdict: return to the implementer.** The blocking finding of the
  second review is fixed and confirmed by running, for both specification
  orders. No new blocking defect. Five important findings: one fix made the
  driver crash on an empty output file (a regression, confirmed); the new
  report of draft items states that returned items waiting for their writer
  are rejected and wait on a person (confirmed); the lookup of a rights
  entry takes any queue entry that names the item (confirmed on an edited
  temp queue); eleven of twenty-two mutations of the fixed rules pass the
  gate, among them one the response names a test for; and the task file
  states the phase check as met while dq-027, which asks exactly that, has
  no provisional choice.

Line numbers are those of HEAD (`9785804`).

## Findings

### Important

- Severity: important
  Where: `services/pipeline/run.mjs:132-138` (`list`, `first`, `wrong`)
  What: The "exactly one file" fix reads `first.id` whenever the output file parses to something truthy, so an output that is an empty array, or an array whose first element is `null`, throws a `TypeError` out of `drive` instead of being held.
  Failure scenario: An agent (or an interrupted write followed by a repair) leaves `agent-output/<order>.json` containing `[]`. Every run of the driver for that construct ends with `Cannot read properties of undefined (reading 'id')` and exit code 1: no report, no `held` line, no entry in the attempts log, and no other step of the run is performed until a session finds and removes the file. On `a5dd7b7` the same file was held with `invalid_output: the role returned no files`. `[null]` gives `Cannot read properties of null (reading 'id')`; before the fix it was held with the schema error.
  Status: confirmed (temp run with an empty store, output `[]` and `[null]`, on HEAD and on an archive of `a5dd7b7`)

- Severity: important
  Where: `services/pipeline/run.mjs:512-520` (the draft-items report; the `did not accept` branch), `services/pipeline/item-pipeline.mjs:95`
  What: The report of draft items treats every draft item whose review did not accept it, and whose remark is no longer "open", as rejected; a returned item whose remark a rework packet has carried to its writer is in exactly that state, so it is reported as `waiting on person, dq-014: rejected by the content review; it stays in draft, not reworked` while its rework order is pending.
  Failure scenario: The run as of `db56b9b` (rework round 1 ordered, not answered), driven by HEAD's code: the seven draft items of the two unanswered rework packets (`ss-appreciation-a1`, `-a4`, `-b5`, `ss-emotional-b3`, `-b4`, `ss-informational-a5`, `ss-instrumental-a5`), all with verdict `return`, are each listed under dq-014 as rejected and not reworked, next to the two rework orders that hold them. The run as of `0489a25`: the same for the four items of `rework-…-writer-b-r3`. A session or the owner reading the report is told a person must act on items a writer is already reworking, under a queue entry about another matter (dq-014 asks what status a rejected item gets). The same line appears for a returned item whose rework was `stale` or refused. The report at HEAD is right only because no rework is pending there (11 items, all with verdict `reject`, checked against the stored reviews). ADR-002 says "every draft item that is not pending is reported with its queue entry"; the code does not know which items are pending with a writer.
  Status: confirmed (the driver on temp copies of the run at `db56b9b` and `0489a25`; verdicts read from the stored reviews)

- Severity: important
  Where: `services/pipeline/run.mjs:510` (`entryNaming`), `run.mjs:522`
  What: The queue entry for a rights question is "the first entry whose text contains the item id", whatever the entry is about and whatever its status; a rights question on an item that any earlier entry names never gets an entry of its own.
  Failure scenario: `ss-appreciation-a4` is named in dq-031 (rework cap). The owner answers "one more rework round"; the writer's revision carries `close_to_existing`. The item stays in draft and the report says `waiting on person, dq-031: … the writer flagged a resemblance; rights question for the owner`; dq-031 is a cap entry, possibly already decided, and no entry puts the rights question to the owner (binding: rights questions, owner, no provisional). The match is a substring match, so `ss-x-b1` also finds an entry that names `ss-x-b10`.
  Status: confirmed for the mechanism (temp copy of the run at HEAD with the temp queue edited: `ss-emotional-b1` taken out of dq-018's text, added to dq-031's `affects`, and dq-031 set to `decided`; the item, which the rights check flagged, was reported under dq-031 and no entry was added); plausible for the scenario as written

- Severity: important
  Where: `services/pipeline/service.test.mjs:303-399` (the round-2 driver test), `service.test.mjs:416-427`; the `Test` column of `phase-4-review-response.md`, `Second review`
  What: Eleven of the twenty-two rules I broke one at a time leave all 119 pipeline tests passing; one of them is a rule the response names a test for, and three more are rules the response marks "Fixed" (the response's own definition: "the change is in and a test covers it") with no test at all.
  Failure scenario: Each of these edits passes `node --test services/pipeline/*.test.mjs`:
  1. The rework-cap key holds the version again (`${key(u)}|rework-cap`). The response cites "same test (no entry added on reruns)". The snapshot's queue holds `ss-appreciation-b3|rework-cap`; with the old key the first `drive` of the test appends a second entry for b3, before the test first counts entries, and b3 does not change version during the test, so the count stays stable. The duplicate the second review described is not what the test measures.
  2. The rework-cap entry is not written at all.
  3. The review step no longer requires every packet item rated ("review coverage: contract" names no test).
  4. The review step no longer requires the review to name its packet.
  5. The draft-items report is switched off entirely.
  6. The draft-items report writes no rights entry.
  7. The draft-items report writes no line for a rejected item.
  8. `revise-construct` loses `fileId` and `fileVersion` (the blocking finding's second half; the test covers `specify-construct` only).
  9. A specification approval or revision gets no queue entry (the response says "none").
  10. The order binding checks the id but not the version.
  11. Stale and refused reworks are not shown in `held` (survived in the second review too).
  A later change can undo any of these and the gate stays green.
  Status: confirmed (mutation runs listed under `What I ran`)

- Severity: important
  Where: `docs/agent-tasks/active/phase-4-service.md:182` ("Phase check met in the real run, provisionally"), commits `566357b` and `cead672` (same words in the subject); `decisions/queue.yaml` dq-027
  What: The task file records the phase check as met, provisionally, while the question whether it is met is dq-027, the owner's, with `provisional_choice: null` and the worker's own recommendation `build` (that is, not met as it stands).
  Failure scenario: A session that resumes from the task file, or the owner reading it, takes phase 4 as closed on its check and starts phase 5 (a worktree `claude/phase-5-data-aaef82` already exists at the same commit); the queue says no provisional answer exists. Either dq-027 carries a provisional choice (`met`) that the task file may cite, or the task file says "the main path reached `translated` in the real run; whether that meets the phase check is dq-027". The code and ADR-002 themselves do not present dq-026 or dq-027 as done: ADR open questions 4 and 5 and the split entry's wording ("applying a person's choice to the store is not built yet") are accurate, and dq-026 says "Not checked independently".
  Status: confirmed (read)

### Minor

- Severity: minor
  Where: `services/pipeline/run.mjs:563-568` (`checkOrder`)
  What: `--check` does not apply the "exactly one file" rule the driver now applies, so it prints `[]` for an output the driver will hold; the order tells the agent "it must print `[]`".
  Failure scenario: A translator writes an array of two files (the translation, and the same at version 2). `--check` prints `[]`; the driver holds the order with `an order takes exactly one file, the output holds 2`. The agent's own check passed.
  Status: confirmed (temp copy of the run at `492a402`)

- Severity: minor
  Where: `services/pipeline/run.mjs:520`
  What: The queue id `dq-014` is written into the code; the driver takes `queueFile` as a parameter and serves any construct.
  Failure scenario: A second project's queue, or this queue after dq-014 is decided and moved to the log: every rejected item is reported as waiting on an entry that does not exist or is closed.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:238-245`
  What: The confirmation entry for a specification approval or revision is written after the decision file is stored, and is written only inside `if (!decision)`; the decision file's `queue_entry` stays `null`. (The split and translation entries are written before their decision, which is what made them safe against interruption.)
  Failure scenario: The driver is interrupted between `recordPanelDecision` and `ensureQueue`. The next run finds the decision, skips the block, approves the specification and starts writing; no entry is ever written for the human methodologist. Also: a `revise` at the round cap gets two entries (the confirmation and `…|spec-rounds`) for one decision.
  Status: plausible (read); the normal path is confirmed (see below)

- Severity: minor
  Where: `services/pipeline/service.test.mjs:296-301` (`ROUND2_SNAPSHOT`, `snapshot`)
  What: The gate now needs commit `492a402` in the local object store; that commit is on `phase-4-service` only, not on `main`, so the stated blind spot (a shallow clone) is one case of a wider one.
  Failure scenario: The branch is merged by squash or rebase and deleted (the three merges so far are merge commits, which keep it reachable): every fresh clone fails the gate because `git archive` cannot find the commit. A tree without Git (`git archive HEAD`, a source tarball) fails with `fatal: not a git repository` (confirmed). A run with `GIT_DIR` set in the environment (a Git hook) reads another repository. A committed fixture, or a tag on the commit pushed with the branch, removes all four. Otherwise the test is sound: it reads the live tree only for code, schemas, briefs and `corpus/` (the specification's citation check runs against the live corpus on every read), uses a fixed clock, and passed in a clone and in six parallel worktrees.
  Status: confirmed for the non-Git tree; plausible for the rest (read; `git merge-base --is-ancestor 492a402 main` is false)

- Severity: minor
  Where: `services/pipeline/service.test.mjs:250-280` (the older driver test)
  What: The first driver test still copies the live run; at HEAD the run has no orders, so its blinding loop and its order assertions run over nothing and only convergence is asserted.
  Failure scenario: With the blind views switched off, this test passes at HEAD (only the snapshot test fails); its meaning still changes with every commit of the run, as the second review said. The analyst's-order test also copies `models.json` and `personas.json` from the live run.
  Status: confirmed (the driver on a temp copy of HEAD's run: `orders: []`; mutation 18 is caught by the snapshot test only)

- Severity: minor
  Where: `services/pipeline/run.mjs:319-324`
  What: With one entry per item, the entry's question keeps the version and the remarks of the day it was written; a later remark on a later version is not in it.
  Failure scenario: dq-025 quotes `ss-appreciation-b3@5` and one review remark. A persona flag on a later version of b3 is a new open remark; the report line still points at dq-025, whose text does not mention it.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:143` (unchanged; the second review's minor)
  What: A held `not_the_order` file still appends one line to the attempts log on every run.
  Failure scenario: Two runs with the same held file: two lines.
  Status: confirmed (temp run)

## The second review's findings

| Finding | Response | Result |
| --- | --- | --- |
| Specification orders cannot be satisfied (blocking) | Fixed | Fixed, confirmed by running: a run from an empty store took the real `spec-supervisor-support@1`, three panel ratings, the decision (`revise`), and the analyst's revision as `spec-supervisor-support@2`, then ordered the panel on version 2. The test catches a regression of `specify-construct`, not of `revise-construct` |
| Second file of an output array unbound | Fixed | Fixed in the driver, confirmed (held, nothing stored); the test catches it. New: the crash on `[]` (important); `--check` does not apply the rule (minor) |
| Rework-cap queue key includes the version | Fixed | Fixed by reading; the real queue has one entry per capped item (dq-025, dq-028, dq-031, dq-032) and a run on a copy of HEAD adds none. The cited test does not catch the old key |
| Persona orders name the raw packet | Fixed | Fixed, confirmed; the test catches it. The persona brief reads the blind view and the decision file only |
| Items stuck in draft with no trace | Fixed | Review coverage: fixed by reading (`review-items` has a `check`; the coordinator runs it only on an output of the produced schema); no test. Reporting: right at HEAD (11 under dq-014, 3 under dq-018, the capped item under dq-025, confirmed); wrong while a rework is pending (important) and in how it finds a rights entry (important); no test |
| No person's decision can be applied by code | Not built (dq-027) | Not presented as done in code or ADR. The task file's "phase check met" is the important finding above |
| Question and option feedback unrouted | Not built (dq-027) | Not presented as done |
| Tests do not cover the claims | Tests added | The new tests catch eleven of my twenty-two mutations, among them five of the second review's seven survivors (queue idempotency, id and model binding, the unanimous entry, another schema's id, the split waiting line); the rework-cap key and the held reworks still survive. See the important finding for the rest |
| Specification approve/revise get no queue entry | Fixed | Fixed for new decisions, confirmed by running (one `approve`-kind entry, found again on the rerun); no test; ordering (minor) |
| Reviews r2 and r3 non-blind | dq-026 (provisional: stand) | Recorded as provisional with "Not checked independently"; not presented as verified |

## What I checked and found in order

- **The order binding.** A file with another model, another id or another
  version is held and nothing is stored (the first two by the test, the
  third by my run); a two-file output is held whether or not its first
  file is right.
- **Queue entries.** One per translation decision, unanimous or split, and
  none added on a rerun (test, and a run on a copy of HEAD: 34 entries
  before and after, 1 pass, nothing done). One per specification decision
  on a new run. The driver never sets a status.
- **Convergence and idempotency.** Second runs in every scenario: 1 pass,
  no step, same orders, same queue.
- **Blinding.** Orders for translators, reconciler, panelists and personas
  name `orders/views/…` for packets; the view has no `inputs` and no
  `produced_by`.
- **The coordinator change.** A step's `check` runs only on an output of
  the schema the step produces, so a wrong-schema output reports the
  contract's cause instead of throwing in the check; removing the guard is
  caught (P1).
- **Human gates and provisional flags.** No new transition; no path lets
  the driver perform a person's transition; `status.provisional` is true
  in every scenario.

## What I ran

All on copies under the scratch folder
(`…/scratchpad/review-3/`): a clone of the repository at `9785804` (it has
the history, so the snapshot test runs), worktrees of that clone for the
mutations, archives of `HEAD` and `a5dd7b7`, and temp copies of the run
and the queue taken with `git archive <commit> runs/supervisor-support
decisions/queue.yaml`. Nothing under the repository's `runs/` or
`decisions/` was written; no product code or test was edited; `git status`
of the repository was clean afterwards.

- On the repository: `node --test scripts/*.test.mjs services/*/*.test.mjs
  && node scripts/check-skills.mjs && node scripts/check-boundaries.mjs`:
  195 tests, 194 pass, 0 fail, 1 todo; both checks passed. The tests write
  to temp folders only.
- In the clone: `node --test services/pipeline/*.test.mjs`: 119 pass.
- In an archive of HEAD (no Git): the snapshot test alone fails with
  `fatal: not a git repository`, for that reason only.
- `drive('supervisor-support' | 'fresh', { retrieval, runsDir, queueFile,
  clock })` from the clone's code:
  - an empty store with the output `[]`, `[null]`, `null`, `{}`, `"x"`
    (the first two throw; the rest are held), and the first two on the
    archive of `a5dd7b7` (both held);
  - an empty store through specification v1, the panel, the decision and
    the revision to v2, with the real files' content under the orders'
    ids;
  - the run at HEAD, twice (the report quoted in the findings; 34 queue
    entries before and after);
  - the run at each commit from `afc1424` to `84312cf` (no item in an
    unanswered rework packet is in draft there), and at `db56b9b` and
    `0489a25` (seven and four such items, all reported under dq-014);
  - the run at HEAD with the temp queue edited as described in the third
    finding;
  - the run at `492a402` with a two-file output and with the right id at
    version 2, each also through `checkOrder`.
- Mutations, one edit each in a worktree of the clone, then `node --test
  services/pipeline/*.test.mjs` (119 tests):

  | # | Edit | Result |
  | --- | --- | --- |
  | 1 | `specify-construct` without `fileId`/`fileVersion` | caught (the analyst's-order test) |
  | 2 | `revise-construct` without `fileId`/`fileVersion` | **survives** |
  | 3 | no "exactly one file" rule | caught (round-2 test) |
  | 4 | rework-cap key with the version | **survives** |
  | 5 | persona order names the packet's store file | caught (round-2 test) |
  | 6 | review step: no coverage of the packet's items | **survives** |
  | 7 | review step: the review need not name its packet | **survives** |
  | 8 | a step's `check` runs on any schema | caught (P1) |
  | 9 | the draft-items report switched off | **survives** |
  | 10 | no queue entry for a specification approve/revise | **survives** |
  | 11 | an output may take an id of another schema | caught (its test) |
  | 12 | `ensureQueue` always appends | caught (round-2 test) |
  | 13 | no id/version binding | caught (round-2 test) |
  | 14 | no model binding | caught (round-2 test) |
  | 15 | no queue entry for a unanimous translation decision | caught (round-2 test) |
  | 16 | no waiting line for a split unit | caught (round-2 test) |
  | 17 | binding checks the id, not the version | **survives** |
  | 18 | blind views off | caught (round-2 test only) |
  | 19 | stale and refused reworks not shown in `held` | **survives** |
  | 20 | the draft-items report writes no rights entry | **survives** |
  | 21 | the draft-items report writes no line for a rejected item | **survives** |
  | 22 | no queue entry at the rework cap | **survives** |

## Verified by reading only

- The review step's coverage check and its effect on a review that omits
  an item (no run; mutations 6 and 7 show no test exercises it).
- The rework-cap key in a run where a capped item moves on (the real queue
  and the code were read; the duplicate scenario of the second review was
  not re-run).
- The interruption between a specification decision and its queue entry;
  the frozen text of a cap entry; the hard-coded `dq-014` on another
  queue; the squash-merge and `GIT_DIR` cases of the snapshot test.

## Not checked

- Whether the generated queue entries parse with a real YAML parser (none
  is installed here); read by eye.
- The content of the files the real run stored after `ae3de9f`, beyond the
  verdicts of the draft items and the queue's `driver_key` lines.
- `check-skills.mjs` and the kit's own gate in a scratch tree (the
  submodule is absent there; both passed on the repository).
- The second review's remaining minors (the `about` text check without
  `read`, the wording of the translation entry, the literal `driver_key`
  match, a question revised without a text change): not claimed fixed, not
  re-tested, except the attempts-log line above.
