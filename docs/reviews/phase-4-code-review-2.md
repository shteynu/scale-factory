# Phase 4 code review 2 (E3): re-review of the fixes

- **Change:** `git diff db56b9b eb6a430 -- services schemas` (branch
  `phase-4-service`; `services/`, `schemas/` and `scripts/` are unchanged
  between `eb6a430` and `a5dd7b7`, the tree this review ran on).
- **Read against:** the first review (`phase-4-code-review.md`), the
  implementer's response (`phase-4-review-response.md`), ADR-002 with
  `Changes after the reviews` and open questions 4 to 6, code-review,
  orchestration, human-gates, methodologist-panel (`Combining`,
  `Provisional by construction`), item-writing (`Rework`), item-review
  (`Blind review`).
- **Reviewer:** independent; wrote no product code or tests. Date 2026-11-26.
- **Verdict: return to the implementer.** Both blocking findings of the
  first review are fixed and confirmed by running. One fix (binding an
  agent's file to its order) added a blocking defect: the driver can no
  longer take a specification from an agent, so a new construct cannot
  start. Nine important findings follow; three of them are responses marked
  "partly" or "open" that the phase check does not allow to stay open.

Line numbers are those of `eb6a430`.

## Findings

### Blocking

- Severity: blocking
  Where: `services/pipeline/run.mjs:215` and `run.mjs:247` (orders `specify-construct`, `revise-construct`), `run.mjs:123` (`fileId = name, fileVersion = 1`), `run.mjs:133-136` (the binding), `run.mjs:212-213` (`spec.unit('spec-<construct>')`)
  What: The two specification orders do not pass `fileId`, so the order fixes the file's id to the order name (`spec-<construct>-v<n>`, version 1), while the pipeline reads the specification as `spec-<construct>`; since the binding fix, the id the pipeline needs is refused and the id the order asks for is stored where nothing reads it.
  Failure scenario: A run with an empty store. The driver orders `spec-supervisor-support-v1`. (a) The analyst writes id `spec-supervisor-support`: held, `not_the_order: the order asks for spec-supervisor-support-v1@1`. (b) The analyst writes the id the order names: stored as `spec-supervisor-support-v1@1`; every later run reports `orders: []`, `waiting: []`, `held: []`, `done: []` and never orders the panel. The file cannot be corrected without editing the store (the step is recorded). `revise-construct` has the same default, so a specification the panel sends back cannot be revised either (the question-set orders pass `fileId` and `fileVersion`; these two do not). The phase check starts "from specification".
  Status: confirmed for `specify-construct` (driver on a temp run with an empty store and the real `spec-supervisor-support@1` content: both outcomes above); plausible for `revise-construct` (read)

### Important

- Severity: important
  Where: `services/pipeline/run.mjs:132-136` (only `given[0]` is compared with the order), `services/pipeline/coordinator.mjs:121-124`
  What: The order binding checks the first file of an agent's output only; a second file in an output array is stored under any id and version of the same schema, including a new version of a stored file.
  Failure scenario: The reviewer's output for `review-packet-…-r4-v1` is an array: the review, and a copy of it with `id: "review-packet-supervisor-support-r3-v1", version: 2`. Both are stored. The round-3 review is now shadowed by a file about packet r4, its `return` remark on `ss-appreciation-b3` is no longer found, and the line `waiting on person, dq-025` disappears from every later report while dq-025 stays `waiting` in the queue. The order says "exactly one file"; nothing enforces it.
  Status: confirmed (temp run: `review-packet-supervisor-support-r3-v1@2.json` in the store; the dq-025 waiting line gone from the report)

- Severity: important
  Where: `services/pipeline/run.mjs:310` (`ensureQueue(\`${key(u)}|rework-cap\`)`), `run.mjs:308`
  What: The key of a rework-cap queue entry holds the item's version, and a capped item still moves; each move writes another queue entry for the same item and the same remark, and the earlier one stays `waiting` with nothing pointing at it.
  Failure scenario: `ss-emotional-b3@4` (two rework rounds, `reviewed`, in `tpacket-…-r2`) gets a Hebrew reconciler's `source_feedback`: entry dq-026, key `ss-emotional-b3@4|rework-cap`. The panel's ratings arrive, the item moves to `translated` (`@5`, same text, remark still open): entry dq-029, key `ss-emotional-b3@5|rework-cap`. The report names dq-029; dq-026 is an orphan the owner will also answer. The same happens on any later version (a persona flag after translation, a return).
  Status: confirmed (temp run: both keys in the queue after one round)

- Severity: important
  Where: `services/pipeline/run.mjs:467` (`PACKET_FILE: storePath(pRef)`), `services/pipeline/briefs/persona.md` step 3, `services/pipeline/service.test.mjs:272-279`
  What: Persona orders name the translation packet's store file, not its blind view, so "agents read blind views of review and translation packets" (ADR-002) is not true for the persona, and the suite's own blinding assertion fails as soon as the real run holds a round-2 decision.
  Failure scenario: The six round-2 ratings per language are stored in `runs/supervisor-support`; the next driver run writes `personas-he-newcomer-tpacket-supervisor-support-r2.md` with `store/files/tpacket-supervisor-support-r2@1.json`, whose `inputs` list the item ids with the writer letter. From that commit on `node --test … services/*/*.test.mjs` fails (`personas-he-newcomer-… names tpacket-supervisor-support-r2@1.json`), so the verification matrix blocks every later step of the autonomous run.
  Status: confirmed (the suite run in a scratch copy of the tree with the run advanced to that state: 1 fail, that message)

- Severity: important
  Where: `services/pipeline/run.mjs:296-301` (`advance-reviewed`, once per packet, result only in that pass's `done`), `services/pipeline/item-pipeline.mjs:198-203` (`review-items` has no `check`), `item-pipeline.mjs:87-98` (`reviewedGuard`)
  What: An item the review step leaves in `draft` for a reason that is not a `return` remark has no line in `orders`, `waiting` or `held` and no queue entry, and the code step is recorded as done: a review that does not rate it (the step contract does not require a rating per packet item or the packet ref), a writer's `close_to_existing` on a revision, a rights flag, or a `reject` in a later round.
  Failure scenario: Round-4 review of two revised items. The reviewer's file omits one alias; the other item's revision carries `close_to_existing`. Both stay `draft` (`no content review in the evidence`; `rights question for the owner`); the final report shows `orders: []` and neither item anywhere. The second is a person's decision (binding: rights questions, owner) with no queue entry: dq-018 names three round-1 items only. A revision the writer made is thereby lost to the run as silently as the rework of the first review's second blocking finding, one step later.
  Status: confirmed (temp run; `refusals.jsonl` holds both causes, the report holds neither)

- Severity: important
  Where: `services/pipeline/run.mjs:191-209` (`ensureQueue` never reads `status`), `run.mjs:255`, `316`, `369`, `456`; ADR-002 open question 4
  What: No decision a person makes on a queue entry the driver wrote can be applied by code: a split, a confirmation, a rework cap, a question-round cap, a specification split, rejection or round cap. The driver reports the entry as waiting whatever its status.
  Failure scenario: The owner answers dq-025 (already in the real queue) with "one more rework round" or "accept it as it stands". No step raises the cap for that item and no person transition `draft -> reviewed` exists; the next run prints the same waiting line. The only way on is a session editing the store by hand, which is a manual step that is not the person's decision, and for "accept" or a split it means an agent writing a person's choice into a provisional panel file. The same holds for every split unit: it can never reach `translated` through the pipeline.
  Status: confirmed for the absence (read: no reader of `status: decided`, no person-side transition before `translated` in `item-pipeline.mjs:159-171` or `questions.mjs:47-59`); the dq-025 case is plausible

- Severity: important
  Where: `services/pipeline/run.mjs:493-504` (shown only), `services/pipeline/rework.mjs:51-62`; ADR-002 open question 5
  What: A reconciler's `source_feedback` on a question or an option, and a persona flag that returns to the reconciler, neither hold the unit nor reach anyone: the question moves to `translated`, and the remark is one more line in an `escalations` list that already prints eleven phase-2 entries on every run and has no way to mark one as handled.
  Failure scenario: The Russian reconciler writes `source_feedback` on the screening question. `ss-q-screening` moves to `translated` in the same run with the wording of the text the reconciler called ambiguous; no order to `writer-q`, no queue entry, no `waiting` line. For an item the same remark goes back to its writer.
  Status: confirmed (temp run: `ss-q-screening@5 translated`; the remark only under `escalations`)

- Severity: important
  Where: `services/pipeline/properties.test.mjs` (P5, P7c), `services/pipeline/service.test.mjs:249-279`; the `Test` column of `phase-4-review-response.md`
  What: Five rules the response calls fixed and covered have no test that fails when the rule is removed, and the only driver test of blinding and convergence still takes its meaning from whatever `runs/` holds at the commit.
  Failure scenario: In a scratch copy of the tree, each of these edits leaves all 116 pipeline tests passing: `ensureQueue` appends every time instead of finding its `driver_key`; the id, version and model check of an agent's file is switched off; a unanimous translation decision gets no queue entry; the rework-cap key is random; the coordinator accepts an output under an id held by another schema; split units are not reported as waiting; stale and refused reworks are not shown in `held`. The tests named for them check other things: P5 "collision" is the id@version collision in the coordinator, the "pool with its model" is a fixture that carries the right model, P7c drives the driver through a specification split only. No test drives the driver through a translation round, a split with its waiting line, a rework round trip, or a second run that must leave the queue unchanged.
  Status: confirmed (mutation runs listed under `What I ran`; three other edits - the text check in `decidedIn`, the stale check in `applyRework`, the text check in `returnGuard` - are each caught by one test)

- Severity: important
  Where: `services/pipeline/run.mjs:230` (a queue entry only for `split` and `reject`), `run.mjs:240-244`
  What: A specification the panel approves unanimously, or sends back for revision, is decided provisionally by the driver with no queue entry; methodologist-panel, `Provisional by construction`: "Every panel decision is recorded in the decision queue". The fix covers translation decisions only.
  Failure scenario: A new construct: three approvals, `approve-spec` runs, writing starts from a provisionally approved specification, and `decisions/queue.yaml` has nothing for the human methodologist to confirm.
  Status: plausible (read; `queueEntry` is `null` for `approve` and `revise`)

- Severity: important
  Where: `runs/supervisor-support/store/files/review-packet-supervisor-support-r2-v1@1.json`, `…-r3-v1@1.json` (run state, not code); `docs/agent-tasks/active/phase-4-service.md:153-156`
  What: The two reviews made before the blinding fix stand as the evidence that moved items to `reviewed`, and the only record that they were not blind is a line in the task file with the reviewers' own statement that they did not use the ids.
  Failure scenario: The twelve items of `tpacket-…-r2` go to translation on reviews item-review `Blind review` does not describe; a reviewer's self-report is not a control, and nothing in the store or the queue lets the owner or the human methodologist decide whether to accept or repeat them.
  Status: confirmed (the response and the task file say so; no queue entry mentions it)

### Minor

- Severity: minor
  Where: `services/pipeline/item-pipeline.mjs:112-117` (`about`)
  What: The text check passes when it cannot be made: no `read`, no text for the key, or a decision that holds a unit its packet does not.
  Failure scenario: A caller of `decidedIn` without `texts` (any future guard, or a test double) gets the pre-fix behavior with no error. Not reachable through the two guards today.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:426-435`
  What: The queue entry for a translation decision does not put the decision in front of the person: it counts as "agreed" a unit whose text was revised after the packet (and so is not applied), names split units by blind id only, lists the ratings but not the decision file, and has `provisional_choice: null` although the agreed versions are a provisional choice already applied.
  Failure scenario: After a late Russian panel, dq-026 asks the experts to confirm "32 unit(s)" of round 2, one of which the driver refused to apply and translated again in round 3; on a split it names `i-00debaa9690e` and the expert must open the store to learn which item that is (human-gates, `Preparing a decision`).
  Status: confirmed (temp runs; entry text read)

- Severity: minor
  Where: `services/pipeline/run.mjs:194`
  What: An entry is found again only by the literal line `  driver_key: "<key>"`; the hand-written entries of the same file use single quotes and other spacing.
  Failure scenario: A session or a tool rewrites `decisions/queue.yaml` (re-serialized YAML, a decided entry with its key re-quoted): the next run appends a duplicate for every decision whose file is not yet stored, and for every cap.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:141`, `run.mjs:490-492`
  What: A `not_the_order` failure is appended to the attempts log on every run while the file is there, and a stale or refused rework is shown in `held` for the rest of the run's life with no way to answer it.
  Failure scenario: After one stale rework, every report of the construct carries the same `held` line; a new hold is one line among old ones.
  Status: confirmed for the log (four runs, four entries); plausible for the stale line (read)

- Severity: minor
  Where: `services/pipeline/questions.mjs:35-37`, `questions.mjs:133`
  What: A question revised without changing the texts that remain (an option removed, the routing changed) is a new version that an earlier packet's decision still moves, while the translators of that packet saw the old option list and routing note.
  Failure scenario: `ss-q-role` loses one option in set v4 while round 2 is with the panel; the round-2 decision moves `ss-q-role@5` to `translated`, and round 3 translates it again to no effect.
  Status: plausible (read)

## The first review's findings

| Finding | Response | Result |
| --- | --- | --- |
| Stale translation applied to a revised item | fixed | Fixed, confirmed: the revised item is held with "about other English text", translated in the next round from that round's decisions |
| A rework dropped without a record | fixed | Fixed, confirmed: a late `revise` returns the item from `translated` to `draft`; a rework of other text is `stale` and shown. See the important finding on items stuck after the review step |
| Round-2+ review not blind | fixed | Fixed for reviewer, translators, reconciler and panelists (orders and views read); not for personas; r2 and r3 stand as made |
| Driver never converges | fixed | Fixed, confirmed: every scenario ended with a rerun of 1 pass and no step |
| Output id not bound to the order | fixed | Fixed for a single file (wrong id, version, model, no model: held, confirmed); not for a second file in an array; breaks the specification orders (blocking) |
| Model note never reaches the report | fixed | Fixed, confirmed (held as `not_the_order`) |
| Unanimous decisions and caps have no queue entry | fixed | Translation decisions: fixed, one entry per language and packet, stable across reruns (confirmed). Caps: the item cap duplicates. Specification approvals and revisions: none |
| False "translation split" entries | fixed | Fixed, confirmed (none in a round with a revised item; a real split gives one line per unit and one entry per decision) |
| Feedback on questions and options dropped | partly | Not acceptable as it stands (important, above) |
| Split entry promises a missing mechanism | wording | Wording is now true; the mechanism is the important finding on persons' decisions |
| The driver test asserts almost nothing | partly | Not acceptable as it stands (important, above) |
| `openRetrieval` in run-evals; `conform` and async | documented / open | Acceptable for this phase if the owner, who writes the search, is told before starting: open question 6 says so |
| Rights check throws | fixed | Fixed (read; `hold` and `continue`) |
| Queue append not atomic | fixed | Fixed for translation and specification decisions (read) |
| `checkOrder` ignores `runsDir` | no change | Acceptable |

## "Partly" and "open" responses that cannot stay open for this phase

The phase check is "the coordinator carries an item from specification to
`translated` with no manual steps except people's decisions".

1. **Open question 4, and the caps.** After a person decides, a session
   must still edit the store by hand, for every kind of entry the driver
   writes; one such entry (dq-025) is already waiting. Either a person-side
   step applies a logged decision, or the owner narrows the phase check in
   writing.
2. **Open question 5.** A question reaches `translated` over an open source
   remark. At least the unit must wait or the remark must have a queue
   entry; the `revise-questions` step already exists for the route.
3. **The driver's tests.** "Fixed means a test covers it" is not true for
   the order binding, the queue keys, the unanimous-decision entry, the
   split waiting line and the `held` reworks.

## What I checked and found in order

- **Stale or foreign translation.** `decidedIn` compares the packet's unit
  text with the unit's current text for the item and for a question and
  each option; `applyTranslations` takes forms only from decisions of the
  packet being applied. No scenario put a translation on text it was not
  made for.
- **Rework.** A rework applies to a later version with the listed text
  (reviewed, translated) and the return guard accepts exactly that; another
  writer's rework and a rework of other text are refused.
- **Blind views.** A view holds the packet's ref, schema, status,
  provisional flag and content; no `inputs`, no `produced_by`. Orders for
  the reviewer, translators, reconciler and panelists name views only.
- **Queue keys.** Translation decisions (`<decision id>`), specification
  split or reject (`<decision id>`), specification rounds and question
  rounds: one entry each, found again on reruns and after the decision file
  exists. The driver never sets a status in the queue.
- **Person transitions and provisional flags.** Unchanged from the first
  review; every unit provisional in every scenario.
- **Convergence.** Second runs: 1 pass, no step, same orders, queue
  unchanged.

## What I ran

- `node --test scripts/*.test.mjs services/*/*.test.mjs`: 191 pass, 0 fail,
  1 todo. `node scripts/check-skills.mjs`, `node scripts/check-boundaries.mjs`:
  passed.
- `drive('supervisor-support', { retrieval, runsDir, queueFile, clock })`
  from the repository's code on temp copies of `runs/` and
  `decisions/queue.yaml` taken with `git archive HEAD` (`a5dd7b7`), with
  fabricated agent outputs written from the orders. Scenarios: a Hebrew
  reconciler's source feedback with the writer answering before a late
  Russian panel; the same with the writer answering after the item was
  translated; feedback on an item already at the rework cap; a panelist
  abstaining on one item and one option; Russian source feedback on a
  question; a revision with `close_to_existing`; a review that omits an
  item; an output array with a second file under a stored review's id; an
  output with another model, no model, another id, another version; an
  empty store with the specification written under each of the two ids.
- The test suite in a scratch copy of the tree with the run advanced to the
  point where persona orders exist: 1 fail (the blinding assertion).
- Mutation runs in a scratch copy (one edit each, `node --test
  services/pipeline/*.test.mjs`): twelve edits. Seven survive and three
  are caught, as listed in the finding on tests. Removing the blind views
  is caught on the run state of `a5dd7b7` (translator orders exist) and
  survives on the run state of `eb6a430` (no order named a packet then).
  One edit (the `codeDone` test before `create-questions`) changes nothing,
  because `codeStep` makes the same test.
- Nothing under `runs/` or `decisions/` of the repository was written; no
  product code or test was edited.

## Not checked

- The E9 interface, the contract tests and the quality-set runner (no
  change in this diff beyond a comment).
- The schema changes for `referent-tenure` beyond their use in
  `setProblems`.
- The brief templates' wording beyond the reviewer's and the persona's.
- Whether the generated queue entries parse as YAML with a real parser
  (none is installed here); they were read by eye.
- The content of the files the real run stored after `eb6a430`.
