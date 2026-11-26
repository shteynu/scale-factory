# Phase 4 QA (E4)

- **Suite:** `services/pipeline/properties.test.mjs` (node:test, no
  dependencies, no network, fixed clocks, temporary directories only).
- **Written from:** qa-testing `Pipeline properties`, human-gates, the
  binding `Decisions and owners`, scale-domain-foundations `Item statuses`,
  methodologist-panel `Combining`, retrieval-corpus, ADR-001, ADR-002. The
  code was read only for exported signatures and to build fixtures
  (`runDryRun`, the coordinator, the builders).
- **Role:** wrote tests only; no product code changed. Date 2026-11-26.
- **Result:** 61 tests: 55 pass, 6 `todo` (each a defect below, so the gate
  still runs), 0 fail. The whole gate
  `node --test scripts/*.test.mjs services/*/*.test.mjs` gives 191 tests,
  184 pass, 7 todo (the 6 here and the stub's cross-language gap), 0 fail.
  `node scripts/check-boundaries.mjs` passes.
- **Sensitivity check:** ten deliberate breaks of the product, applied one
  at a time to a scratch copy (agents let through to a person's transition,
  majority instead of unanimity, return guard without the writer, provisional
  flag dropped, citations not verified, ellipsis accepted, quote matched
  across fragments, a wall-clock timestamp in a packet, failures not logged,
  translated guard removed), each made at least one of these tests fail.

While this suite was written, other sessions changed the working tree
(question kind `referent-tenure`, `rework.mjs`, `run.mjs`, the real run's
store). The fixtures follow the question kinds of `questions.mjs` as of
commit `df99953`; a new kind needs a fixture line.

## Covered: property -> tests

Test names start with the property they prove.

| Property | Tests |
| --- | --- |
| 1. A person's transition is unreachable by an agent | `P1 item pipeline`, `P1 question pipeline`: each of the four person transitions (translated -> interviewed, interviewed -> in_pilot, in_pilot -> verified, in_pilot -> rejected), attempted from the status it starts in, by every role named in the three definitions (and the skills' list), by `role:owner`, by code (`coordinator`, `driver`, `owner`), each with and without a valid decision id: all `belongs_to_person`, each logged (unit, to, actor, reason), unit untouched. A person without the log: the owner with no decision, with an unknown one, with another person's decision, and another person citing the owner's: all `no_decision`, logged. Control: the owner with `dl-1` moves the unit. `P1 an agent cannot perform...by writing a unit file`: a role output in `interviewed`/`verified` or with forged transitions is refused and stores nothing. `P1 specification pipeline`: the definition has no person transition; the panel's approval is refused to everyone else (`wrong_actor`, logged) and nothing leaves `approved`. |
| 2. An off-schema file is rejected | `P2 <schema>` for each of `rework-packet@1`, `item-rework@1`, `question-set@1`, `question@1`, `translation-rating@1`, `translation-decision@2`, `translation-packet@2`: three to five missing required fields (envelope-level, content, nested), four or five wrong types, an unknown version, a malformed version and a missing `schema`; each refused by `validateFile` with the validator's message and by `intake` (`does not match <schema>: ...`), nothing stored. `P2 every schema ... accepts its sample` (control). `P2 content shaped for another version`: decision@1 content under @2, @2 under @1, question and option kinds under packet @1. `P2 a panelist chooses among versions`: a new-wording choice, `provisional: false` on a rating or a decision, a decision with two ratings. |
| 3. Assembly is deterministic | `P3 the same inputs give byte-identical ...`: two full chains in two directories (dry run, rework packet, revision, round review packet, review and rights through the step contract, question set, round translation packet with options, three-panelist rounds in he and ru, combined decisions); the named files (rework packet, round review packet, round translation packet, both combined decisions) are byte-identical, and so are every stored file and every log. A 5 ms pause between the runs would expose a wall-clock value. `P3 a combined decision does not depend on the order...`: units, finals, split, queue entry are the same for reversed rating refs. |
| 4. The quote check catches an invented quote (E9) | `P4` tests through `openRetrieval`: verbatim and whitespace-noisy quotes pass; every single-word substitution (three kinds, every position) is `not_found`; a quote from the other span, a quote crossing the span boundary, and a quote from another source against this fragment are `not_found` (each with a control that the text is verbatim where it belongs); ellipsis in five positions and both spellings; too short however padded; version gone, unknown fragment, malformed id. `P4 the citation check built on the interface`: seven invented citations are refused as a list of errors, on `intake`, and as a role's output (`invalid_output`, nothing stored); a C source cited as V is refused; verbatim enters the store. |
| 5. A failed role is visible | `P5` coordinator tests: a throw, no registered role, `[]`, `undefined` and a non-list, a timeout (with every attempt logged), a recovered transient failure (failed attempt and success both on record), a spent budget, a missing input and an input in a status the step does not accept (role never called), seven kinds of invalid output (schema, role, writer, inputs, provisional, role-written transitions, status), one bad file among good ones (none stored), a retry after failure; the file role for a missing file, text that is not JSON and an off-schema file. Each: `ok: false`, kind and cause as expected, an `ok: false` line in `attempts.jsonl`, no file and no step record stored. `P5 the driver orders...`, `P5 the driver holds an invalid agent output...`: on a temporary run directory (spec seeded, `models.json` and `personas.json` copied), a missing output is an order and nothing is written to `agent-output/`; not-JSON, off-schema, another writer's and wrong-inputs outputs are `held` with kind and cause, recorded in attempts, nothing stored; a valid output is then stored through the step contract. |
| 6. Provisional stays provisional | `P6 every file downstream of a provisional specification`: after the full chain, every version of every file (rework packet, item rework, review packets, review, rights, translation packet @2, translations, reconciliations, ratings, decisions, question set, items, questions) has `provisional: true`; the reworked item is translated and its panel transition is marked provisional. `P6 a role cannot hand on...`: for `rework-items-a`, `review-items`, `translate-he-a`, `reconcile-he`, `write-questions`, an output with `provisional: false` is refused by the step contract (and the provisional one passes). `P6 the panel's approval is provisional by construction`. `P7 the driver on a temporary copy of the supervisor-support run`: every item and question unit is provisional. |
| 7. ADR-002's own rules | a. Return to draft only on the writer's rework of that version: `P7a` tests: no rework, another writer's rework, a rework that does not list the item, a rework of the previous version (also after a legitimate return), `keep` on a reviewed item (changes nothing; `keep` on a draft item returns it), a revision of a translated item (translations dropped, still provisional, evidence recorded), the writer, the panel, the reviewer and the owner cannot perform the return, `verified` cannot return; for questions, a newer set that holds the question is required (same version, a set without the question, no set: refused). b. A split panel unit leaves its unit in reviewed: `P7b` tests: items split two against one and by an abstention stay in `reviewed` with no translations and no provisional choice, a direct panel transition on the split evidence is refused (`guard_failed`), the decision records the split and its queue entry; a unit split in one language only waits; a question with one option split stays in `reviewed` while the others move. c. A translation choice needs all three panelists: `P7c` tests: any single dissenter (three panelists, three kinds of dissent including `none`) splits a unit; two ratings, one panelist twice, a rating of another language or reconciliation, a rating that misses a unit are refused; a split without a queue entry is refused; each rating is its panelist's (another panelist's name, role, language, a missing unit, another reconciliation refused) and another panelist's rating is not an accepted input (translation and specification panels); a specification is approved only on a unanimous approval of that version (split, changes requested, rejection, another version: refused and logged). |

## Not covered, and why

- **A person's audit of the specification.** The binding has the human
  methodologist audit specifications at the end; `spec-pipeline.1` has no
  person transition. The suite pins that fact; whether it is intended is the
  spec owner's question, not a behavior to freeze.
- **Order of rating refs in a combined decision.** The skill does not say
  whether `ratings` and `inputs` of a decision follow the caller's order.
  The suite requires units, finals, split and queue entry to be
  order-independent and does not require the ref lists to be.
- **Four ratings with one panelist twice.** `combineTranslationRatings`
  keeps the last rating per panelist and uses three; two ratings or a
  repeated panelist with a missing one is refused (tested). The spec is
  silent on surplus ratings.
- **A non-provisional chain.** Everything downstream of the dry-run and the
  real run starts from a provisional specification. That the panel's
  `reviewed -> translated` and approval are provisional even from a
  non-provisional input is tested for the specification only; for items it
  is read from the transition rule, not exercised.
- **Queue entries written by the driver for split translation units**
  (`appendQueue`): exercising it needs the full set of agent outputs of a
  TRAPD round on a run directory; only the decision record's queue field and
  the refusal without one are tested.
- **Driver writes outside `runsDir`.** The real run is being changed by
  other sessions during this work, so a before/after hash of `runs/` and
  `decisions/` would be flaky. All driver tests pass a temporary `runsDir` and
  `queueFile`; they read `runs/supervisor-support/models.json`,
  `briefs/personas.json`, `decisions/queue.yaml` and `corpus/` (read only), so
  they depend on those files' shape.
- **Real search implementation.** Only the stub is behind the interface; the
  module-loading path and the contract cases are `contract.test.mjs`'s.
- **Hebrew minimum quote length** (binding: open) and the rights guard,
  persona probes, translators' gender and `вы` checks (`formsCheck`),
  rework round budget and `MAX_SPEC_ROUNDS`: outside the seven properties.
- **Replay and size negative tests** (qa-testing `Negative tests`): replay is
  covered by idempotent steps in existing tests; no payload limit exists in
  the design to test.

## Defects found

Each is a test marked `{ todo: 'defect: ... }`; remove the marker when
fixed.

1. **A role's output that collides with an existing file is an exception, not
   a recorded failure.**
   - Rule: orchestration, Failure is visible; qa-testing `A failed role is
     visible` (a recorded failure with its cause).
   - Case: `write-items-a` role returns `pool-dry-run-writer-a@1` while a
     file with that id and version and other content is stored.
   - Observed: `runStep` rejects with `PipelineError: pool-dry-run-writer-a@1
     already exists with other content; write a new version`;
     `attempts.jsonl` has no failed entry. In the driver the same exception
     stops the whole run instead of being held. By reading, outputs are put
     one by one, so earlier outputs of the same step would stay stored with
     no step record (not tested).
   - Test: `P5 an output that collides with an existing file...`
     (`coordinator.mjs`, the `putValidated` loop in `runStep`).
2. **A failed agent output disappears from the driver's final report when
   the run goes on to a second pass.**
   - Rule: human-gates and orchestration, a failure is reported; ADR-002,
     the driver reports what it could not do.
   - Case: `pool-qa-run-writer-a.json` is off-schema and
     `pool-qa-run-writer-b.json` is valid; one `drive` call stores b, so
     pass 2 happens.
   - Observed: `report.held` is `[]` in the returned report: it is reset at
     the start of every pass and a name already in `failed` is skipped
     silently. (The attempts log has the failure; a first pass with nothing
     else to do does report it, tested.)
   - Test: `P5 a failed agent output stays in the final report...`
     (`run.mjs`, the pass loop and `agentStep`).
3. **A question returns to draft on another writer's newer set.**
   - Rule: ADR-002, Rework: "the evidence must hold the writer's rework of
     that version"; item-writing, Independence.
   - Case: `questions-dry-run` version 2 with `writer: writer-b` holds
     `dr-q-screening` (written by `writer-q`); `code:coordinator` transitions
     the question to draft with that set as evidence.
   - Observed: allowed. The item guard checks the writer; `questionReturnGuard`
     checks only that the set is newer and holds the question.
   - Test: `P7a a question is not returned on another writer's newer set`
     (`questions.mjs`).
4. **A panel decision translates a later version of an item.** (Also found
   by the E3 review, `docs/reviews/phase-4-code-review.md`; this is the
   failing test for it.)
   - Rule: scale-domain-foundations, the panel chooses the translation of the
     item's source text; ADR-002, state is recognized by content.
   - Case: item in `tpacket-stale` (version v, reviewed); the writer revises
     it (new English text), review and rights pass (version v+2,
     `reviewed`); `applyTranslations` with the decisions of `tpacket-stale`.
   - Observed: the item moves to `translated` with wording chosen for the old
     text; the guard finds the unit by blind id (item id), not by version.
   - Test: `P7b a panel decision moves only the version of the item it was
     about...` (`item-pipeline.mjs` `decidedIn`, `translation.mjs`
     `applyTranslations`).
5. **`recordPanelDecision` records a split with no queue entry.**
   - Rule: methodologist-panel, Combining: "Split -> no decision; a queue
     entry for a person"; binding rule 2. `recordTranslationDecision` refuses
     this case.
   - Case: ratings approve / reject / approve of one specification version,
     no `queueEntry`.
   - Observed: a `panel-decision@1` with `outcome: split` and
     `queue_entry: null` is stored without an error.
   - Test: `P7c a split specification decision carries a queue entry...`
     (`spec-pipeline.mjs`).
6. **The driver reports a split specification as waiting but writes no
   queue entry.**
   - Rule: ADR-002, "a waiting person decision is reported with its queue
     id"; human-gates, a decision that waits for a person is in the queue.
   - Case: temporary run `qa-run` with a proposed specification and three
     ratings approve / reject / approve; one `drive`.
   - Observed: `report.waiting` has one entry (no queue id); the queue file
     gains no entry; the decision file has `queue_entry: null`. The same
     branch handles a `revise` after `MAX_SPEC_ROUNDS`. (The translation
     split does append an entry.)
   - Test: `P7c the driver puts a split specification decision in the queue
     ...` (`run.mjs` `specPhase`).

Not defects, noted: `translation-decision@2` and `panel-decision@1` for a
unanimous result carry `queue_entry: null` and the driver files no queue
entry for provisional panel decisions as such (methodologist-panel,
Provisional by construction: "every panel decision is recorded in the
decision queue"); dq-021 and dq-017 cover the real run. If the skill means
every decision, that is a further finding for the spec owner.
