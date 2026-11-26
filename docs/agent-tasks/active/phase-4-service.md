# Phase 4 (the service): the coordinator carries an item from specification to `translated`

## Metadata

- Branch: phase-4-service (cut from phase-3-languages at 612e851)
- Base branch: phase-3-languages, then main once dq-013 is decided
- Base commit: 612e851
- Current HEAD: see `git log`; this file is updated with every step
- Status: in progress (the owner answered the round-2 permission block: re-run)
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

- ADR-002 (`docs/adr/adr-002-service-driver-rework-panel.md`, proposed,
  dq-023): driver, rework, questions, panel adjudication, E9 interface; three
  open questions in the record.
- Schemas: `rework-packet@1`, `item-rework@1`, `question-set@1`,
  `question@1`, `translation-rating@1`, `translation-decision@2`,
  `translation-packet@2` (kinds question and option, `of`); `item@1` gains
  optional `rework_notes`. Steps accept packet @1 and @2 and decision @1
  and @2 (consumer first).
- Coordinator: `step.check(output, inputs)` (contract checks relative to the
  inputs, e.g. packet coverage, now refused before storing instead of after);
  `checkStep` (the same checks without storing, for `--check`).
- Rework (`rework.mjs`): remarks from review returns, persona flags
  (`return_to: writer`) and reconcilers' `source_feedback`, on the current
  text, open until carried; one `rework-packet@1` per writer; steps
  `rework-items-a/-b`; `applyRework` (revise -> new draft version without
  old translations; keep -> new draft version only if in draft); every
  return to draft guarded by the writer's rework of that version; review
  rounds `packet-<c>-r<n>` from item versions. Cap: 2 rework rounds per item.
- Questions (`questions.mjs`): `question-pipeline.1`, `write-questions`
  (writer-q), `review-questions`, `revise-questions`, guards, options
  translated as units of their own; `buildRoundTranslationPacket`.
- Panel adjudication (`panel-translation.mjs`): steps
  `rate-translation-<lang>-<panelist>`; combination by forms (unanimous ->
  decided, provisional; else split -> person, queue entry written by the
  driver); single-instance `adjudicate-<lang>` steps retired (files kept).
- Driver (`run.mjs`): passes until no progress; code steps recorded in the
  attempts log; orders rendered from `services/pipeline/briefs/` (11
  templates) with the model from `runs/supervisor-support/models.json`
  (distinct pairs enforced); `--check <order>`; status report.
  `pilot-run.mjs` removed (replaced). On a copy of the phase-3 store it
  orders exactly: rework by writer-a (8 items: 4 review returns, 4
  translation-stage points), by writer-b (5: 3 and 2), and the question set.
- Tests: `services/pipeline/service.test.mjs` (12).
- Queue: dq-009 updated (phase-4 models), dq-023 (ADR-002) added.
- Run, rework round 1 (add410f): writer-a (sonnet) and writer-b (fable)
  revised all 13 items; driver made new draft versions, review packet r2 and
  rights check r2 (code). Writer-q (sonnet) wrote the question set; four
  `question@1` units in draft. dq-024 added: routing of `other`/`nosay` on
  the supervisor-gender question (writer-q escalated; no provisional
  choice; bundle assembly waits on it, translation does not).
- Run, review r2 (0489a25): 9 of 13 reworked items accepted (reviewed), 4
  returned (all writer-b). Question review v1: screening accepted;
  instruction, role, gender returned. Defect fixed: the rework round number
  counted the writer's `-answer` ids, so writer-b's round-2 packet is named
  `-r3` (store is append-only; the name stays); test added.
- Question kind `referent-tenure` (a31143e): the question review found no
  question for the specification's under-four-weeks flag; writer-q's
  escalation answered by the coordinator (the flag is in the approved
  specification, not a person's choice). Schemas, check, brief, tests,
  ADR-002.
- Run, round 3 (b5f849c): writer-b revised its 4 items (packet r3, rights
  r3); question set v2 with five questions. Rebased onto the owner's merge
  of PR #1 (kit pin 4460584, session-management) before pushing; no
  conflict.
- Blinding fix (2530bf4): agents read blind views of review and translation
  packets (`runs/<c>/orders/views/`); the r2 and r3 reviews were made with
  item ids visible in the packet's provenance (both reviewers report not
  using them).
- E3 code review (fable, `docs/reviews/phase-4-code-review.md`): returned,
  2 blocking, 9 important, 5 minor. E4 property tests (sonnet,
  `services/pipeline/properties.test.mjs`, `docs/reviews/phase-4-qa.md`):
  61 tests, 6 defects. All fixed or recorded (eb6a430,
  `docs/reviews/phase-4-review-response.md`; ADR-002 open questions 4 to
  6); the six QA defect tests are gated.
- Run (a5dd7b7): question set v3 stored; dq-025 written by the driver
  (ss-appreciation-b3 still returned after two rework rounds).
- Run: question set v3 accepted (all five questions reviewed); translation
  round 2 packet `tpacket-supervisor-support-r2` (12 items, 5 questions,
  32 units); Hebrew b and Russian b stored (840b416). Hebrew a and Russian
  a blocked (see Blocked).
- Second E3 review (fable, `docs/reviews/phase-4-code-review-2.md`):
  returned, 1 new blocking (from the order binding), 9 important. Fixed or
  put to the owner (ae3de9f; `docs/reviews/phase-4-review-response.md`);
  dq-026 (non-blind reviews r2/r3, provisional: stand), dq-027 (whether
  applying a person's answer by code belongs to phase 4). Driver test
  through round 2 on a temp copy with fabricated agent files: the reworked
  items and the questions reach `translated`, provisional, with a split
  waiting under its entry. That is a test, not the real run.
- Third E3 review (fable, `docs/reviews/phase-4-code-review-3.md`,
  04c0d20) of the second round of fixes (a5dd7b7..9785804): returned, no
  blocking, 5 important, 7 minor; 11 of 22 mutations survived. Fixed or put
  to the owner (db215f1; `phase-4-review-response.md`, `Third review`):
  the empty-output crash, returned items reported as rejected, the rights
  entry lookup, the task file's phase-check wording, tests for all eleven
  survivors (18 of 18 mutations now fail the gate), and the minors except
  the snapshot commits' reachability (dq-035). Not re-reviewed.

## In progress

- Nothing running. The run has converged (84312cf): no order, nothing
  held, a rerun does nothing. Everything left waits on people.
- The main path reached `translated` in the real run with no manual step
  except people's decisions (701776c, 5899d8f); whether that meets the
  phase check, with no code yet that applies a person's answer, is dq-027
  (no provisional choice). The reworked items whose units both panels
  agreed on are `translated`
  (ss-appreciation-a1@4, a4@6, b5@5, ss-emotional-a2@6,
  ss-informational-a2@6, a5@4, ss-instrumental-a4@6, a5@4, b2@7), and so
  are the instruction, screening and tenure questions. The only people's
  decisions were the owner's two re-run answers.
- Waiting (driver report): dq-029 ×4 (Russian splits: the gender and role
  questions, ss-emotional-b3, b4), dq-030 (Hebrew split on the role
  options), dq-033 (Hebrew split on a5's tense), dq-025, dq-028, dq-031,
  dq-032 (rework cap: b3, b5, a4, a5), dq-014 ×11, dq-018 ×3. dq-034
  confirms the Russian round 3.
- Persona flags not routed by code (dq-027): to the reconciler, Hebrew
  רווחה (read as welfare services), לחץ (read as time pressure), Russian
  «давал мне понять» (read as hinting only); to the writer, the
  school-only role option for a hospital reader. Escalations: whether
  workplaces outside schools and businesses are covered (owner); who the
  immediate supervisor is for a newcomer (methodologist).
- The driver tests run on the run as of 492a402 and db56b9b (65a7a01,
  db215f1); dq-035 asks how the gate keeps those commits reachable.
  Gate: 202 tests, 201 pass, 1 todo.

## Remaining

1. dq-027: if `build`, a person-side decision format the driver reads,
   person transitions for the expert choice and the caps, routing of
   question remarks.
2. The third round of fixes (db215f1) is not re-reviewed.

## Changed files

- New: this file.

## Verification evidence

### Passed

- `node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs && node scripts/check-boundaries.mjs`
  after the E9 interface and the gate, 2026-11-26: 117 tests, 116 pass, 1
  todo (cross-language search on the stub), 0 fail; skills check passed;
  boundaries check passed (38 modules).
- Same command after rework, questions, panel adjudication and the driver,
  2026-11-26: 129 tests, 128 pass, 1 todo, 0 fail; skills check passed;
  boundaries check passed (42 modules).
- Same command after the second review's fixes (ae3de9f), 2026-11-26:
  195 tests, 194 pass, 1 todo, 0 fail; skills and boundaries checks
  passed. The driver on the real run: nothing to do, nothing held, every
  waiting item under a queue entry (dq-014 x11, dq-018 x3, dq-025).
- Same command after the review fixes (eb6a430), 2026-11-26: 192 tests,
  191 pass, 1 todo (the stub's cross-language gap), 0 fail; skills check
  passed (22 kit skills after the owner's pin 4460584); boundaries check
  passed.

### Failed

None.

### Blocked or not run

- 2026-11-26, translation round 2, Hebrew translator a (fable), order
  `translation-he-a-tpacket-supervisor-support-r2`: its read of the round-1
  Hebrew decision (`translation-decision-supervisor-support-he@1`, order
  step 8) was refused by the Claude Code auto-mode classifier ("Unauthorized
  Access"). No output; not retried in any form (task rule). Likely cause:
  the coordinator's dispatch brief said not to read "any ... decision of
  this packet", which conflicts with step 8. The Russian translator b read
  the same kind of file without a refusal. The Hebrew line of round 2
  waits; the reworked items and the questions cannot reach `translated`
  (both languages are needed) until it is unblocked by the owner or the
  managing session. The managing session put the question to the user and
  told this session not to retry the read in any form.
  The owner answered: re-run (relayed by the managing session). Both a
  orders re-dispatched with a corrected brief (Failed approaches).
- 2026-11-26, same round, Russian translator a (fable): its first read of
  the round-1 Russian decision was refused by the classifier; the agent
  then read it with grep (a retry in another form). Its file passes the
  step contract but is held, not stored:
  `runs/supervisor-support/agent-output-held/` (README there). The Russian
  line waits too. Hebrew b and Russian b are stored. The held file was
  discarded on the owner's answer.
- Both lines unblocked by the re-run.
- 2026-11-26, translation round 2, step A, Hebrew subject expert (sonnet),
  order `rating-he-subject-expert-tpacket-supervisor-support-r2`: the
  classifier refused its command
  `date -u +%FT%TZ; ls .../runs/supervisor-support/agent-output/ | head -3`
  ("Permission for this action was denied by the Claude Code auto mode
  classifier. Reason: [Unauthorized Access]."). Every read the order lists
  had succeeded; no file was written; not retried in any form (task rule).
  Likely cause: listing `agent-output/` could show the other panelists'
  ratings, which the brief forbids. Without this rating the Hebrew
  decision of round 2 cannot be combined, so no reworked item or question
  reaches `translated` (both languages are needed). Waits for the owner
  or the managing session: whether the order may be dispatched again with
  a brief that forbids listing `agent-output/` and names the timestamp
  command alone.

### Environment

macOS, Node 22, zsh.

## Failed approaches

- Round-2 dispatch brief for the translators (2026-11-26): it told each
  translator not to read "any other translation, reconciliation, rating or
  decision of this packet", while order step 8 requires the round-1
  decision of its language. The classifier refused the Hebrew a read; the
  Russian a agent was refused, then read the file with grep. Its output was
  held, then discarded on the owner's answer (a refused read retried in
  another form is not stored). Fix: the brief names exactly the files to
  read (the order's list, including `translation-decision-supervisor-support-<lang>@1`)
  and exactly the files not to read (the other translator's round-2 file,
  any round-2 reconciliation, rating or decision).

## Known risks

- Inherited from phase 3: one panel instance adjudicated the 19 phase-3
  items (dq-021).
- Two translation panelists share a model with a translator (dq-009).
- The driver's recognition of earlier rounds relies on file content and id
  prefixes (`packet-<c>`, `tpacket-<c>`, `rework-<c>-`).

## Approval gates

- dq-013 before merging; ADR-002 approval (owner).

## Questions requiring an owner decision

- dq-007, dq-008, dq-013, dq-016 to dq-035. The permission question on the
  round-2 a translators is answered (re-run).
- From the Russian reconciler, for dq-024: the Russian items carry male and
  female supervisor forms, but the routing note asks the gender question
  only in Hebrew; either Russian asks it too, or the forms go.

## Next concrete step

Nothing an agent can do moves the run. Next: the owner's answers in the
queue, above all dq-027 (whether to build the code that applies a
person's choice, and whether the phase check is met without it).
