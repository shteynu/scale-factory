# Phase 5, dq-027 build: code review (E3)

- **Change:** commit 770ea98 ("dq-027 build: the driver applies people's
  decided answers from the decision log"), read as
  `git diff 645b4fd 770ea98 -- services schemas docs/adr/adr-004-person-decisions.md`.
- **Commit reviewed:** `770ea98`. The working tree was in the middle of a
  merge, so the code was read with `git show 770ea98:<path>` and run from a
  scratch clone checked out at that commit.
- **Read against:** the task statement of dq-027 (option `build`), ADR-004
  (proposed), agent-foundations, code-review, the binding (`Decisions and
  owners`), methodologist-panel (`Combining`), AGENTS.md rules 2 to 4,
  `decisions/log.yaml` (dl-006 and dl-007 to dl-030) and
  `decisions/queue.yaml` as of 770ea98.
- **Reviewer:** independent, model `claude-fable-5-2` (the author was
  `claude-opus-5-5`); fresh context; wrote no product code or tests. Date
  2026-11-26.
- **Verdict: return to the implementer.** Two blocking findings, both on the
  human gate: a delegated answer is accepted on entries the delegation's own
  text excludes (and a delegated translation choice is then stored as a
  person's choice, not provisional), and a delegated answer can clear a
  rights question. Seven important findings and nine minor ones follow.

Line numbers are those of commit `770ea98`. Severity uses the code-review
skill's words: blocking, important, minor. ADR-004 states several of the
limits below as open questions for the owner; where a finding overlaps one,
it says so. The finding stands because the code already acts on the wider
reading while the question is open.

## What was run

- `node --test services/pipeline/person-decisions.test.mjs` in a scratch
  clone at 770ea98: 15 tests, 15 pass, 0 fail. The same file on the working
  tree (mid-merge): 15 pass.
- Scratch probes (under the session's scratchpad, `probes/`) that import the
  clone's modules and drive a temporary copy of `runs/supervisor-support/`
  and `decisions/` as of 770ea98. Nothing was run against the real `runs/` or
  `decisions/`.
  - P1: the driver on the real queue and log, twice.
  - P2: a delegated log entry with `unit_choices` on dq-033.
  - P3: a log entry decided by `writer-b` with `delegated_under: dl-006` on
    dq-018, option `independent`.
  - P4: dq-032 decided `drop` while dq-033 names `proposed`.
  - P5: a log entry with `decided_by: owner` and `delegated_under: dl-006`.
  - P6: the writer answers the extra round with `keep` for two items that
    are not in draft.
  - A log file with a folded `basis`, a quoted `option` and a block-style
    `reopens`.
- Three single-line breaks of the product code in copies of the clone, each
  run against the test file (M1 to M3 in important 7).

P1 result, for orientation: the first run makes 2 rework packets, 1
question-rework packet, 3 translation choices and 2 choice applications; all
eleven report lines under `decisions` carry `delegated_under: dl-006` (eight)
or `provisional: true` (three); `held` is empty; the second run does nothing and leaves
the queue unchanged.

## Findings

### Blocking

- Severity: blocking
  Where: `services/pipeline/decisions.mjs:163-169` (`acceptDecision`), `services/pipeline/coordinator.mjs:281-289` (`personProblem`), `services/pipeline/item-pipeline.mjs:17` (`TRANSLATION_CHOOSERS`), `services/pipeline/panel-translation.mjs:143`, `services/pipeline/run.mjs:553-556`, `:581`, `:600-602`
  What: A delegated answer is accepted on any entry whose `owner` field includes `owner`, although the delegation dl-006 covers only questions "whose owner is the project owner alone" and names as not covered "questions owned by the bilingual experts, the human methodologist"; and a delegated translation choice is stored and applied as a person's choice, not provisional.
  Failure scenario: (a) P2: a log entry by the coordinating session, `delegated_under: dl-006`, `unit_choices: {i-aaabf87cd08c: a}`, with dq-033 (`owner: bilingual experts; owner`) set to decided in it. The driver stores `translation-choice-tpacket-supervisor-support-r3-he@1` with `provisional: false` and `basis.kind: decision`, reports it as "the person's choice for 1 split unit(s)", and moves ss-appreciation-a5 to `translated` by `{ kind: person, name: coordinating agent session ... }` on the person rule, with no `provisional` on the event. The expert's question is answered by an agent and the answer no longer waits for the experts (the entry is `decided`). The delegation is named in the remarks, but the choice is not provisional anywhere. (b) P1, the real run: dl-021, dl-024, dl-025 and dl-026 are applied on entries owned by `owner; human methodologist`, and dl-020 on dq-024 (`owner, with the bilingual experts`). ADR-004 open question 1 states this, but the code takes the wider reading before the owner has answered.
  Suggested fix: Until the owner answers open question 1, accept a delegated answer only where `ownerRoles(entry.owner)` is exactly `['owner']`, in both `acceptDecision` and `personProblem`, and hold the rest with `decision_not_accepted` (the five entries above then wait, which is the rule for a decision that is not the agent's). Separately, never let a delegated answer use the person rule for a translation choice: either refuse it, or store it with `provisional: true` and move the units by the provisional code rule, with the entry left waiting for the experts. Add tests for both.
  Status: confirmed (P2, P1)

- Severity: blocking
  Where: `services/pipeline/run.mjs:273-289` (`rightsState`), `:423-430`; `services/pipeline/item-pipeline.mjs:228` (`draft -> reviewed` by `OWNER`), `services/pipeline/coordinator.mjs:281-289`; asserted as wanted behavior in `services/pipeline/person-decisions.test.mjs:361-374`
  What: A rights question takes a delegated answer like any other, including `independent`, which performs the owner's transition `draft -> reviewed` in an agent session's name; the binding gives rights questions to the owner with no provisional choice, and dl-006 covers "process, technical or reversible matters" and says the binding's owners are unchanged.
  Failure scenario: The commit's own test: a delegated dl-901 decides dq-018 `independent`; ss-emotional-b1 (code match 0.615 to COPSOQ III SSX1, and flagged by its writer), ss-instrumental-b1 and ss-appreciation-b2 move to `reviewed` by `{ kind: person, name: coordinating agent session under dl-900 ... }` and go on to translation. No person looked at the resemblance. The rule that refuses a provisional token on a rights entry (`provisional_not_allowed`) is then worth little: the same session writes a delegated log entry instead of a token. In the real run the delegated answer is `paraphrase` (dl-019), the cautious one, so nothing has been cleared yet; the path is open. ADR-004 open question 2 states it.
  Suggested fix: On a rights entry accept only an answer whose `decided_by` is the owner; hold a delegated one. If the owner later allows delegation here, allow only the direction that keeps the item out (`paraphrase`, `rework`, `drop`) and keep refusing a delegated `independent`/`keep`. Change the test at `:361` to an owner's decision and add one that a delegated `independent` is held.
  Status: confirmed (the commit's test; P3 shows the same transition)

### Important

- Severity: important
  Where: `services/pipeline/decisions.mjs:128-135` (`delegationProblem`), `services/pipeline/coordinator.mjs:272`, `:283-289`
  What: A delegated decision is checked for the delegation it names, never for who decided it: `delegates_to` only has to exist, and `decided_by` is not compared with it.
  Failure scenario: P3: a log entry `decided_by: writer-b`, `delegated_under: dl-006`, option `independent`, on dq-018. The driver moves ss-emotional-b1 to `reviewed` with the event `by: { kind: person, name: writer-b }` and the remark "Delegated decision dl-901 under dl-006 (the owner's delegation), performed by writer-b". The writer of an item clears its own rights flag as the owner's delegate. A worker session that is not the coordinating session passes the same way (dl-006's basis says the delegation was relayed to a worker session).
  Suggested fix: Require that `decided_by` names the delegate (for example, starts with the delegation's `delegates_to`), in `delegationProblem`, and test a wrong delegate. Also refuse a delegated entry dated before its delegation if dates are to mean anything.
  Status: confirmed (P3)

- Severity: important
  Where: `services/pipeline/run.mjs:557-560` (provisional branch of `applyChoices`), `services/pipeline/panel-translation.mjs:126-131`
  What: The provisional choice for split units is whatever token the queue entry's `provisional_choice` field holds; nothing checks who set it or on what authority, the entries belong to the bilingual experts (outside dl-006), and `proposed` is applied even where the cross-cultural panelist chose another version, while the binding's provisional chooser is "the panel with the cross-cultural panelist" and methodologist-panel says "Split: no decision".
  Failure scenario: The real run (P1). Of the ten split units, the cross-cultural panelist chose `alternative` in six (he r2 `i-d162915d56d5`, `i-e55f03db9688`; ru r2 `i-021e7817d52a`, `i-51d95b8e6459`, `i-d162915d56d5`; he r3 `i-aaabf87cd08c`); in two of them (he r2 `i-d162915d56d5`, he r3 `i-aaabf87cd08c`) two of three panelists chose `alternative`. All ten are stored with the reconciler's `proposed` forms and their items and questions move to `translated`. The files and events are marked provisional and the entries stay waiting, so nothing is shown as verified; but the version that stands provisionally is one the panel's cross-cultural member did not choose, set by a queue field any session can write. The queue entries' own `rationale` still reads "No provisional choice on a split".
  Suggested fix: Put this to the owner with ADR-004 open question 3 before applying it. In code, either require a log entry behind a provisional choice (so that it has an author and a basis the reader can check), or apply `proposed` only to units where the cross-cultural panelist's choice resolves to the same forms and leave the others waiting.
  Status: confirmed (P1 and the stored `translation-decision-*@1` files)

- Severity: important
  Where: `services/pipeline/run.mjs:453-459` (`settled`), `:542-606` (`applyChoices`), `:750-756` (`apply-translations`); only `:688` reads `settled`
  What: A rework cap decided `drop` (or a rights `drop`) keeps the item out of new translation packets only; an item already in a packet is still moved to `translated`, by the panel's decision or by a choice.
  Failure scenario: P4: dq-032 decided `drop` for ss-appreciation-a5 (`reviewed`, a split unit of tpacket r3, dq-033 naming `proposed`). In the same run the item moves `reviewed -> translated`, and the report line reads "ss-appreciation-a5: dropped; it stays translated and is not reworked, reviewed again or translated". ADR-004 says a dropped item "is not reworked, reviewed or translated". A dropped item then reaches the catalog as `translated`.
  Suggested fix: Filter `settled` ids out of `unitIds` before `apply-translations` and `applyChoices` (for `drop`; decide separately whether `accept` should still translate), and test a dropped `reviewed` item that sits in a packet.
  Status: confirmed (P4)

- Severity: important
  Where: `services/pipeline/run.mjs:419-430`, `:785` (the report's `decisions` are reset on every pass); `services/pipeline/person-decisions.test.mjs:372`
  What: A rights question decided `independent` leaves no line in `report.decisions`: the line is written in the pass that moves the item, the next pass resets the list, and the item is no longer in draft, so the line is never written again. The test that should catch it asserts `every` over an empty list.
  Failure scenario: P3 and P5: three items moved to `reviewed` on a decision, and the report shows `decisions: []` for dq-018, in the same run and in every later one. ADR-004 promises that report lines carry `delegated_under`; a session reading the report does not learn that a rights question was applied, or that it was a delegated one. `report.decisions.filter(...).every(...)` at `:372` is true for no lines at all.
  Suggested fix: Build the rights lines from the store (the `apply-rights-decision` attempts, as the refused choices are at `:799-801`) so that every run shows them, and assert `length === 3` in the test.
  Status: confirmed (P3, P5)

- Severity: important
  Where: `services/pipeline/run.mjs:452`, `:461-465`; `services/pipeline/rework.mjs:238-241`
  What: The extra round a `rework` decision gives is counted by the item's `rework_notes`, and a `keep` on an item that is not in draft adds none, so the round is never used up: the cap stays raised, and the report says on every run that the round is being given.
  Failure scenario: P6, on the real run's entries: the writer answers the extra round for ss-appreciation-a4 and ss-appreciation-a5 (both `translated`) with `keep`. `rework_notes` stays at 2, the limit is 3, and every later run reports "one more rework round (3 of 3); the packet quotes the decision's basis" for both, although that packet was answered. Any remark that arrives later on the same text (a persona flag, the other language's reconciler) goes to the writer again with no cap entry, as often as remarks arrive; the person allowed one round. Three of the four items decided `rework` in the real run are not in draft.
  Suggested fix: Count an extra round as used when the packet that carried the decision (`carriedDecisions`) has a stored answer, whatever the action; report the decision as applied only while that packet is unanswered.
  Status: confirmed (P6) for the count and the report; the further packets are plausible (read from `:461-466`, not run)

- Severity: important
  Where: `docs/adr/adr-004-person-decisions.md` ("Rights": "then review and the rights check run again"), `services/pipeline/rework.mjs:243-251`, `services/pipeline/run.mjs:284-286`
  What: After a rights rewrite the question counts as answered once the automated checks pass, and nothing on the new version says that it came from a rights question no person has looked at.
  Failure scenario: ss-instrumental-b1 and ss-appreciation-b2 were flagged by their writer from memory; the code match was below the threshold. After `paraphrase`, the writer's old flag is dropped (`rework.mjs:249`) and the new text goes through the same code check that did not flag the old one. If the writer does not set `close_to_existing` again, the item moves to `reviewed` by code and on to translation; `rightsState` finds the decision carried for an earlier version and nothing more to ask. The only check that ever saw the resemblance was the writer's own recollection, and the same writer is the one who clears it. The option's stated consequence in dq-018 is this flow, so it is not a departure from the decision; it is a rights question closed without the owner on a delegated answer.
  Suggested fix: Keep a mark on the item (for example `rights_history: [{ queue_entry, decision, previous_text_en }]`) and show such items in the report and the catalog entry as "rewritten after a rights question; not confirmed by the owner" until the owner confirms.
  Status: plausible (read; the rewrite itself is covered by the commit's test)

- Severity: important
  Where: `services/pipeline/person-decisions.test.mjs`
  What: Several rules of this change have no test that fails when the rule is removed.
  Failure scenario: Three breaks, each run against the test file in a copy of the clone, and each left 15 of 15 tests passing: M1, `choiceGuard` no longer passes the unit's current English texts to `decidedIn` (`item-pipeline.mjs:190`), so a choice moves a unit whose text changed after its packet; M2, the provisional branch no longer needs `entry.status === 'waiting'` (`run.mjs:557`), so a provisional token is applied on an entry that is decided but whose decision was not accepted; M3, the check that a stored choice rests on the same basis is switched off (`run.mjs:567`), so a later answer is no longer held as `not_built`. Not covered by any test, from reading: a delegated `unit_choices` (blocking 1), a wrong delegate (important 1), a choice applied to a unit whose English text changed after its packet, a later answer over a stored provisional choice (`not_built`), the rights chain `<item>|rights|2`, a rights `drop`, one language by a person and the other provisional, a `unit_choices` key that is not a split unit, and the vacuous assertion at `:372` (important 4).
  Suggested fix: One test per rule above, each built so that it fails with the rule's line removed.
  Status: confirmed for the breaks run; plausible for the rest

### Minor

- Severity: minor
  Where: `services/pipeline/decisions.mjs:25-35`, `:50-58`, `:79`
  What: The log reader says it "refuses an entry it cannot read rather than guessing", but a folded or block value is read as its first token and a block-style list as empty.
  Failure scenario: `basis: >-` on one line and the text on the next gives the basis `>-`, which the rework packet would quote as the person's guidance; `reopens:` followed by `- ss-q-gender` lines gives `[]`, so a reopening decision is silently not applied; `option: "rework"` keeps its quotes and is held as an unknown option (safe, but for the wrong reason: `option` is the one field not passed through `scalar`).
  Suggested fix: Refuse a value that starts with `>` or `|`, and a known key with an empty value followed by indented lines; unquote `option`.
  Status: confirmed (scratch log file)

- Severity: minor
  Where: `services/pipeline/decisions.mjs:163-169`, `services/pipeline/coordinator.mjs:279-282`
  What: A log entry that says both `decided_by: owner` and `delegated_under: dl-N` is taken as the owner's own and loses the delegated mark.
  Failure scenario: P5: the transition's remarks hold no "Delegated decision" sentence. An entry written carelessly by a delegate is shown as the owner's judgement.
  Suggested fix: Treat any entry with `delegated_under` as delegated, or refuse the combination.
  Status: confirmed (P5)

- Severity: minor
  Where: `schemas/translation-choice@1.json` (`basis`), `schemas/rework-packet@2.json` (`remarks`, `person_decision`), `schemas/question-rework-packet@1.json` (`remarks`)
  What: The new schemas do not tie their parts together.
  Failure scenario: A choice with `basis.kind: decision` and no `decision` object validates (and `run.mjs:602` then reads `personal.decided_by` of undefined); a provisional basis with the envelope's `provisional: false` validates; `basis.queue_entry` need not equal `content.queue_entry`. In rework-packet@2 no remark needs a `file` any more, including `review` remarks (required in @1), a `decision` remark needs no `decision`, and a packet with no `person_decision` at all is a valid @2. In the question packet a `reconciliation` remark without `file` and `unit` validates and is then never counted as carried (`questions.mjs`, `carriedQuestionRemarks`). Only coordinator code writes these files today, so nothing wrong is stored; the schema would not stop it.
  Suggested fix: `if/then` per `basis.kind` and per remark `from`; require the envelope's `provisional` to follow the basis in the content check.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/item-pipeline.mjs:182-191` (`choiceGuard`), `services/pipeline/coordinator.mjs:268-290`, `services/pipeline/run.mjs:591`, `:602`
  What: The person rule for a translation choice checks that some choice with a decision basis is in the evidence and that the cited log entry is a valid decision, but not that they are the same decision; and one transition cites one decision only.
  Failure scenario: A direct coordinator call with any valid decision by `owner` (on another queue entry) and a choice file resting on someone else's decision passes the guard. In the driver, when the Hebrew and the Russian expert decide in two log entries, the item's transition cites only the first one's id and name; the other is in the remarks.
  Suggested fix: In the guard, require the cited `decision` to be the `basis.decision.id` of every decided choice used, or one transition per decision.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:426-430`, `:593-606`
  What: `apply-rights-decision` and `apply-translation-choices` are recorded as done even when every unit was refused, so they are not tried again.
  Failure scenario: The owner decides `independent` for an item whose evidence the guard refuses; the step is stored with `held`, the report line says "not moved: see held (advance-reviewed)", but no `held` entry is written for it, and from the next pass on nothing is reported (see important 4).
  Suggested fix: Hold the refusal by name in the report from the stored attempt, as `:799-801` does for refused choices.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:435-438`, `:462-463`
  What: `person.set` for a rework-cap decision replaces the entry a rights rewrite set for the same item.
  Failure scenario: An item with a rights rewrite pending and a cap decided `rework` with a round left: the rights remark and decision are not in the packet; the rights rewrite goes out only after the cap round is used.
  Suggested fix: Merge the two (both decisions' remarks), or apply the rights rewrite first.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:462-465`, `:593-606`
  What: An item is moved to `translated` on a provisional choice in the same run that sends its English text back to its writer on a person's decision.
  Failure scenario: P1: ss-appreciation-a5@7 (`reviewed`) is listed in `rework-supervisor-support-writer-a-r3` under dl-026 and moves to `translated` as @8 on the provisional choice of dq-033. The status count shows it translated while its source is under rework; a revision returns it to draft and the translation is thrown away. The existing rule already does this for translated items; here the driver adds a translation to a text it has just sent back.
  Suggested fix: Skip units that an unanswered rework packet lists when applying a choice.
  Status: confirmed (P1)

- Severity: minor
  Where: `services/pipeline/run.mjs:565-571`, `services/pipeline/panel-translation.mjs:133`
  What: A person's `unit_choices` that covers only some split units leaves the rest with no way forward, and a change to the entry's `provisional_basis` text makes a stored provisional choice "rest on another basis".
  Failure scenario: An expert chooses for three of seven units; the choice is stored with `left` of four; a second log entry for the four has another basis, so it is held as `not_built`. Editing the wording of `provisional_basis` in the queue gives the same hold on every run.
  Suggested fix: Compare the basis by its kind and decision id, not its whole text; state the `left` case in ADR-004's "What it does not do".
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:37-39` (header comment), `:252-253` (`rightsEntryNaming`), `services/pipeline/decisions.mjs:161` against `coordinator.mjs:279`
  What: Small inconsistencies.
  Failure scenario: The header still says "The driver never performs a person's transition", which is no longer how the code reads. `rightsEntryNaming` takes the first entry whose one-line `question` contains "rights" and that names the item anywhere in its block, so a rework-cap entry whose quoted remark holds the word would be read as the item's rights entry, and a folded `question:` is not found at all. `acceptDecision` compares `decided_by` in lower case, the coordinator exactly, so `decided_by: Owner` is accepted by the first and refused by the second, leaving a stored step with a refusal.
  Suggested fix: Reword the header; find the rights entry by `driver_key` or `kind` plus `affects`; compare the same way in both places.
  Status: plausible (read)

## Checked and found sound

- **Idempotence:** P1's second run does nothing and leaves the queue as it
  was; a decision is carried to a writer once (`carriedDecisions`), a
  question remark and a reopening decision once (`carriedQuestionRemarks`).
- **Provisional tokens where none is allowed:** a `provisional_choice` on a
  rights or rework-cap entry is held (`provisional_not_allowed`) and
  nothing moves; tested.
- **English text changed since the packet:** a choice goes through
  `decidedIn` with the unit's current texts (`item-pipeline.mjs:182-191`,
  `:149-166`), so a unit revised after its packet is held, and
  `applyRework` refuses a stale packet. Sound by reading; not covered by a
  test (important 7).
- **Language and packet of a choice:** the choice is found through the
  decision file's own `queue_entry`, and its id carries the packet and the
  language; unit ids are checked against that decision's `split`. A unit
  split in one language and undecided in the other stays in `reviewed`.
- **The question loop:** a remark is sent once per file and unit, a
  reopening decision once per question; a question is listed in at most
  `MAX_REWORK_ROUNDS` packets and then gets its own entry; each rework
  raises the set's version, so a review return afterwards meets the
  set-rounds cap and goes to a person. No route sends the same remark twice.
- **Marks:** every `report.decisions` line of P1, every packet's
  `person_decision`, every remark text and every person transition of a
  delegated decision carries the delegation. The exception is important 4.
- **Unit flags:** a unit's `provisional` flag is sticky in the coordinator
  (`coordinator.mjs:352`), so no unit became non-provisional in any probe;
  blocking 1 is about the choice file, the event and the closed entry.

## Not checked

- Whether dl-006 covers any particular question; that is the owner's
  (ADR-004 open questions 1 and 2). The findings only compare the code with
  the delegation's own words.
- The quality of the texts: the briefs' wording as an agent reads it, the
  reconcilers' `proposed` forms, the guidance in the decisions' `basis`.
- A full round with real agents after the decisions (the writers' answers,
  the next review, a new translation round, the question set's version 4);
  P6 used one hand-written `keep` answer only.
- The catalog and bundle downstream of the new files, beyond reading that
  the catalog's trail lists a choice file and finds the entry by the split
  units' blind ids.
- `services/pipeline/pipeline.test.mjs`, `properties.test.mjs` and
  `service.test.mjs` were not run; the rest of the gate (`check-skills`,
  `check-boundaries`) was not run either.
- The working tree's merged state: only commit 770ea98 was reviewed.
- Outside this change and seen in passing: P1 reports eleven rejected items
  as waiting on dq-014, which the queue marks decided (dl-016).
- Concurrency: two driver runs at once on one store or queue.

## Re-review (2026-11-27)

- **Change:** the fix commit d719fb7, read as
  `git diff c0fa9d0 d719fb7 -- services schemas docs/adr/adr-004-person-decisions.md`,
  with the log and queue of commit 9955081 (dl-038 to dl-043).
- **Commit reviewed:** `d719fb7` (the working tree, clean).
- **Reviewer:** the same, model `claude-fable-5-2`; wrote no product code or
  tests.
- **Read against:** the first review above, and the coordinating session's
  scope ruling as given to me: a delegated answer stands where the entry's
  owner is the owner alone, or the owner with the human methodologist as the
  only co-owner (then provisional, "methodologist's confirmation at audit:
  not yet"); any other co-owner waits; a delegated `independent` on a rights
  entry stays refused.
- **Verdict: pass to the next gate, with three important points to settle
  first or to carry as known.** No blocking finding is left. Of the 18
  findings: 15 fixed, 3 partly fixed, 0 not fixed. New: 3 important, 4
  minor. The dry check below shows what the real driver run would do.

The ruling itself is the delegate's reading of its own delegation: dl-009
says "whose owner is the project owner alone". The code now follows the
ruling exactly, marks every such decision provisional, and ADR-004 open
question 1 puts the ruling to the owner. I did not judge the ruling; it
stays the owner's to confirm.

### What was run

- `node --test services/pipeline/person-decisions.test.mjs` on d719fb7:
  20 tests, 20 pass, 0 fail.
- `node scripts/check-skills.mjs` and `node scripts/check-boundaries.mjs`:
  both pass.
- Every stored file under `runs/supervisor-support/store/files` and
  `catalog/store/files` (303 files) against the changed schemas: all valid.
- The dry check (below) and the first review's probes again, on temporary
  copies; new probes for the scope function, `supersedes`, the rounds
  counter and the owner's own `independent`.
- The first review's three breaks again, in copies of a scratch clone at
  d719fb7: each now fails exactly one test (M1 the changed-English-text
  case, M2 the provisional choice on a decided entry, M3 the later answer
  over a stored choice).

### The 18 findings

| Finding | Now | Evidence |
| --- | --- | --- |
| Blocking 1: delegation scope; a delegated translation choice as a person's | Fixed, per the ruling | One function, `delegationScope` (`decisions.mjs:174-180`), used by `acceptDecision` and the coordinator. Probe: a delegated `unit_choices` on dq-033 is held (`decision_not_accepted`, "waiting: delegated answer on a co-owned entry"), no choice file, the item stays `reviewed`. `TRANSLATION_CHOOSERS` takes no delegated answer (`delegable: false`), and `applyChoices` holds one even on an owner-alone entry. The five decisions on methodologist-co-owned entries carry `provisional: true` and the audit mark in the report lines, the packets' `person_decision` and the packets' envelope. dq-024 is not routed (a note says why). |
| Blocking 2: a delegated answer clears a rights question | Fixed | Held as `delegated_rights_clearance`; the three items stay in draft and are reported waiting on dq-018 (probe). The rule `draft -> reviewed` is `OWNER_OWN` (`delegable: false`). An owner's own `independent` still works. |
| Important 1: delegate identity | Fixed | `decided_by: writer-b` under dl-009 is held: "decided by writer-b, not by the delegate dl-009 names" (probe). A delegated entry dated before its delegation is refused. |
| Important 2: authority and content of the provisional `proposed` | Partly | The choice file and the report line now name an authority and, per unit, the panelists who chose otherwise. The authority check and the substance are new important 3 below. |
| Important 3: `drop` not honoured downstream | Fixed | dq-032 `drop` with dq-033 `proposed`: ss-appreciation-a5 stays `reviewed`; dropped ids are filtered before `apply-translations`, `applyChoices` and new packets (probe). |
| Important 4: no report line for a rights `independent`; vacuous test | Fixed | The second run still shows three lines for dq-018, built from the stored step (probe); the test asserts `length === 3` on two runs. |
| Important 5: the extra round is never used up | Fixed | After `keep` on two non-draft items the lines read "1 of 1 given by decision ... answered by its writer"; a superseding entry (my dl-950 over dl-043) gives no second round (probe). |
| Important 6: rights rewrite closed with no mark | Fixed | `rights_history` on the item, `rights_marks` and the entry in `open_decisions` in the catalog, a report line on every run (read; the commit's test covers it). No path clears the mark yet (new minor 3). |
| Important 7: tests that pass with the rule removed | Fixed | The three breaks each fail a test now; new tests cover a delegated `unit_choices`, a wrong delegate, the text change, `not_built`, a rights `drop`, one language by a person and the other provisional, a unit that is not split, and the report lines. The rights chain `<item>|rights|2` still has no test. |
| Minor 1: log reader guesses at block values | Fixed | A folded value and an empty field with lines below are refused; `option` is unquoted. |
| Minor 2: `decided_by: owner` with `delegated_under` | Fixed | Any entry with `delegated_under` is delegated; this one is refused as not by the delegate (probe). |
| Minor 3: schema holes | Fixed | As content checks (`choiceCheck`, `packetChecks`) rather than in the schemas; every file the dry check wrote passes them. |
| Minor 4: the guard does not tie the cited decision to the choice | Fixed | `choiceGuard` needs a used choice resting on the cited decision; one transition citing one decision is now stated in ADR-004. |
| Minor 5: steps recorded as done when refused | Partly | Refusals are now held on every run from the stored steps; the step is still not tried again. |
| Minor 6: a cap decision replaced a rights rewrite | Fixed | The cap round waits until the rights rewrite is carried (read). |
| Minor 7: translated while its text is with its writer | Partly | Fixed for items (ss-appreciation-a5 waits, and moves after the writer's `keep`). Not for questions: see new minor 2. |
| Minor 8: partial `unit_choices`; basis compared by wording | Fixed | Compared by kind and id; the `left` case is stated in ADR-004. |
| Minor 9: header, `rightsEntryNaming`, case | Fixed | The header is reworded; the rights entry is found by its question and `affects`; both places compare exactly. |

### New findings

- Severity: important
  Where: `services/pipeline/run.mjs` (`reopening`, the `superseded` set), `services/pipeline/decisions.mjs:183-187` (`lineage`)
  What: `supersedes` is taken from any log entry, with no check that the entry is itself accepted, by whom it is decided, or that it answers the same queue entry.
  Failure scenario: Probe: the owner's own dl-901 (no queue entry) reopens ss-q-gender; a second entry dl-902, `decided_by: writer-b`, `supersedes: dl-901`. The owner's reopening is not routed, with no decision remark in the question-rework packet, nothing in `held` and no note. Any session that appends a log entry cancels a person's decision silently. In `lineage`, an entry that names a decision on another queue entry as superseded inherits its "already carried", so its own round is never given.
  Suggested fix: Honour `supersedes` only from an entry that is accepted for the same queue entry (or, with no queue entry, decided by the owner), and only over an entry with the same `queue_entry`; hold anything else by name.
  Status: confirmed (probe) for the reopening; plausible for `lineage`

- Severity: important
  Where: `services/pipeline/coordinator.mjs` (`personProblem`: `rule.by.delegable === false`), `services/pipeline/item-pipeline.mjs` and `services/pipeline/questions.mjs` (`translated -> interviewed`, `interviewed -> in_pilot`, `in_pilot -> verified` by `OWNER`); asserted in `services/pipeline/person-decisions.test.mjs:262-275`
  What: A person rule takes a delegated answer unless it says otherwise, and the scope function looks only at the entry's owner, not at the kind of decision. The owner's later transitions (binding: admit items to the pilot, accept as verified: owner, no provisional; cognitive interviews: live participants) therefore pass on a delegated decision.
  Failure scenario: The commit's own test moves a translated item to `interviewed` in the delegate's name on an owner-alone entry (`done.ok === true`), and again on a methodologist-co-owned one. The driver performs none of these transitions today, so nothing in the run is affected; the coordinator is the gate and it is open. This was already so in 770ea98 and I did not report it then.
  Suggested fix: Make delegation opt-in per rule (`delegable: true`), and give it to no rule until one needs it: no person rule the driver uses takes a delegated answer now. Change the test to a refusal.
  Status: confirmed (the commit's test)

- Severity: important
  Where: `services/pipeline/decisions.mjs:262-272` (`provisionalAuthority`), `services/pipeline/run.mjs` (provisional branch of `applyChoices`)
  What: The authority of a provisional choice is any `dl-N` mentioned in the free text of `provisional_basis` that is the owner's delegation; the scope function is not asked. The provisional `proposed` therefore stands on the bilingual experts' entries under dl-009, where a delegated answer would wait.
  Failure scenario: The dry check: dq-029, dq-030 and dq-033 (`bilingual experts; owner`) each get a choice with `authority: dl-009`. In six of the ten units the cross-cultural panelist chose `alternative`, in two of them with the subject expert; this is now shown (`panel_otherwise`) and provisional, and the entries stay waiting. Whether a delegated provisional choice on an experts' entry is inside the ruling ("any other co-owner sends the entry to waiting") is not stated in what I was given, and ADR-004 open question 6 leaves the substance to the owner. Typing "dl-009" into the field is the whole check.
  Suggested fix: Say in the ruling whether provisional choices on experts' entries are covered. If yes, record that as a log entry and have `provisionalAuthority` require a log entry that names the queue entry, not a mention in free text. If no, leave the three entries waiting.
  Status: confirmed (dry check)

- Severity: minor
  Where: `services/pipeline/decisions.mjs:127-131` (`ownerRoles`), `:174-180`
  What: The scope function reads the owner field after parentheses are removed, so a co-owner written in parentheses disappears.
  Failure scenario: `owner (with the bilingual experts)` gives `{ ok: true, audit: false }`: in scope as the owner alone. No entry in the queue is written that way today. `owner and human methodologist` and `owner / bilingual experts` fail closed.
  Suggested fix: In `delegationScope`, refuse an owner field that holds parentheses beside `owner`, or parse the parenthesised text as roles too.
  Status: confirmed (probe)

- Severity: minor
  Where: `services/pipeline/run.mjs` (`applyChoices`, `questionIds`; the waiting lines after it)
  What: A question is moved to `translated` on a provisional choice in the same run that sends it to the question writer, and an item held back for its writer is reported with the wrong reason.
  Failure scenario: The dry check: ss-q-gender and ss-q-role are listed in `qrework-supervisor-support-r1` and move to `translated`. ss-appreciation-a5 is reported as "the he panel split on it; a person chooses" on dq-033, while it waits for its writer's answer and a provisional choice is stored.
  Suggested fix: Hold questions that an unanswered question-rework packet lists, as items are held; word the waiting line by the real cause.
  Status: confirmed (dry check)

- Severity: minor
  Where: `services/pipeline/rework.mjs` (`rights_history`), `services/catalog/catalog.mjs` (`openDecisions`)
  What: Nothing clears a rights mark: no decision or transition records that the owner looked at the new text, so the catalog lists a decided entry (dq-018) among the open decisions for good.
  Failure scenario: After the owner confirms a rewrite, the item and its catalog entry still say "passed only the automated check, not the owner".
  Suggested fix: State it in ADR-004's "What it does not do", or add the owner's confirmation as a decision the driver reads.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/decisions.mjs:36-39`
  What: One unreadable field in any log entry now stops the whole driver with an error, for every construct.
  Failure scenario: A person writes `basis:` on one line and the text below; `drive` throws before any step. This is the refusal the first review asked for; the cost is that it is not limited to that entry.
  Suggested fix: Keep it, and say so in the binding's or the queue's notes for people who write log entries; or hold the one entry and go on.
  Status: plausible (read)

### Dry check before the real run

A copy of `runs/supervisor-support` and `decisions/` at d719fb7, the driver
run twice.

First run, what it would do:

- Two rework packets (`rework-packet@2`):
  `rework-supervisor-support-writer-a-r3` with ss-appreciation-a4 (dl-042)
  and ss-appreciation-a5 (dl-043);
  `rework-supervisor-support-writer-b-r4` with ss-appreciation-b3 (dl-039),
  ss-appreciation-b5 (dl-041) and the three rights rewrites
  ss-appreciation-b2, ss-emotional-b1, ss-instrumental-b1 (dl-022). The four
  cap decisions carry `provisional: true` and the audit mark; dl-022 does not
  (owner-alone entry).
- One question-rework packet, `qrework-supervisor-support-r1`, for ss-q-role
  and ss-q-gender, with remarks from the translation stage only. dl-023 is
  not routed; a note says dq-024 is waiting.
- Three provisional choices, `translation-choice-tpacket-supervisor-support-r2-he`
  (2 units), `-r2-ru` (7 units), `-r3-he` (1 unit), each `provisional: true`,
  `authority: dl-009`, with `panel_otherwise` per unit.
- Four units move `reviewed -> translated` by code, provisionally:
  ss-emotional-b3, ss-emotional-b4, ss-q-gender, ss-q-role.
  ss-appreciation-a5 stays `reviewed` until its writer answers.
- Three orders: `rework-supervisor-support-writer-a-r3-answer`,
  `rework-supervisor-support-writer-b-r4-answer`,
  `questions-supervisor-support-v4`.
- `held` is empty. Waiting: ss-appreciation-a5 on dq-033, and eleven rejected
  items on dq-014 (as before this change). No queue entry is added; the
  queue file is unchanged.
- Status after it: items 24 translated, 15 draft, 1 reviewed; questions 5
  translated; everything provisional.
- All ten new files are valid against the schemas.

Second run: nothing done, the same decisions, orders and held, the queue
unchanged.

Before the real run, the three provisional choices are the part to be sure
of (new important 3): they are what moves units on the experts' entries.

### Not checked

- The ruling itself, and whether the owner confirms it.
- `pipeline.test.mjs`, `properties.test.mjs`, `service.test.mjs` and the
  catalog, bundle and analysis tests were not run in this round; the catalog
  and bundle were not rebuilt with a `rights_history` item.
- Delegated decisions on owner-alone entries outside the driver's four kinds
  (the analysis and the bundle read the log themselves): dl-009 excludes
  some of them by name (dq-038, dq-039, dq-012), and the scope function
  does not know that.
- A full round with real agents after these packets.
