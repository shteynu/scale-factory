# Phase 5, fixes of four findings: code review (E3)

- **Change:** the uncommitted changes under `services/` on branch
  `claude/phase-5-data-aaef82`, read as `git diff HEAD -- services/` at HEAD
  `49ff996`, with the new file `services/catalog/snapshot.mjs`. The run
  data under `runs/`, `catalog/` and `decisions/` was read only to
  understand the code.
- **Read against:** the task statement (four findings to fix), ADR-004
  (proposed), ADR-002 (accepted), the earlier review
  `docs/reviews/phase-5-dq-027-review.md`, agent-foundations, code-review,
  persona-simulation, respondent-personas, the human-gates decision-record
  format, AGENTS.md.
- **Reviewer:** independent, model `claude-fable-5-2` (the author was
  `claude-opus-5-5`); wrote no product code or tests. Date 2026-11-27.
- **Verdict: return to the implementer.** One blocking finding: the
  project gate fails on the change as it stands (one test of
  `person-decisions.test.mjs` still asserts the behaviour that the minor-7
  fix removes). Five important findings and nine minor ones follow. The four
  fixes do what they claim on the paths I probed; the findings are about
  what they leave open.

Line numbers are those of the working tree at the time of the review
(`services/pipeline/run.mjs` sha1 `38ea7762e207…`). The working tree changed
under me outside `services/` while I read (the catalog changes were taken
back, a redone persona report was stored); `services/` did not change.

## What was run

The driver, the probes and the breaks ran in a scratch clone with the
working tree copied over it, on temporary copies of the run and the
decisions. Three things ran in the worktree itself, all read-only on the
repository (the tests work on their own temporary copies): the bundle and
catalog test files, the two gate scripts, and the one failing test. The
driver was never run against the real `runs/`, `catalog/` or `decisions/`,
and no repository file was changed except this report.

- **The gate.**
  - `node --test services/pipeline/person-decisions.test.mjs`: 22 tests,
    21 pass, **1 fail** (blocking 1). The failing test alone, in the
    worktree itself: fails the same way in 18 seconds.
  - `node --test services/pipeline/service.test.mjs`: 26 pass.
  - `node --test services/pipeline/properties.test.mjs`: 64 pass.
  - Every other test file of the gate (scripts, analysis, bundle, catalog,
    evals, retrieval, the short pipeline files): 274 tests, 273 pass, 1 todo
    (the known stub todo), 0 fail.
  - `node scripts/check-skills.mjs` and `node scripts/check-boundaries.mjs`:
    both pass.
- **Probes** on temporary copies of the real run and decisions:
  - A: the driver twice on the real run as it is. Nothing done, no order,
    the queue unchanged, `held` empty: the change is idempotent on the real
    run, and the old plain `apply-translations` keys still count as done.
  - B: a question cap decided `accept`, then an owner's own log entry that
    reopens the same question (important 1).
  - C: on the real cap entry dq-052 (`owner; human methodologist`): a
    delegated `rework`, a delegated `accept`, a provisional token, a wrong
    delegate, an unknown option.
  - D: the panel path of the minor-7 hold: ss-q-gender rewound to its
    reviewed version of tpacket r5, with an unanswered question-rework
    packet; then the writer's answer.
  - E: a redo of a second persona report, an entry that names no stored
    report, and a redo output that names another decision and probes one
    unit of five (important 3).
- **Breaks:** eleven single-line breaks of `run.mjs`, each in its own copy,
  run against the tests of its area (M1 to M11, table under important 4).
- **YAML:** the real `decisions/queue.yaml` with its `attached_remarks`
  parsed with Ruby's Psych; seven hard texts written through the same line
  template and read back.
- **The pinned tests against the live files:** the three test files as of
  HEAD (reading the live run and catalog) on the working tree: 54 pass. The
  pin hides no failure of the live files as they are now.

## Findings

### Blocking

- Severity: blocking
  Where: `services/pipeline/person-decisions.test.mjs:679-693` (assertion at `:688`), against `services/pipeline/run.mjs:794`
  What: The gate is red: the test "one language chosen by a person and the other provisional" still expects ss-q-role to be `translated` after one driver run, and the minor-7 hold now keeps it in `reviewed`.
  Failure scenario: `node --test services/pipeline/person-decisions.test.mjs` (the verification matrix row for `services/`): `not ok 11`, `expected: 'translated'`, `actual: 'reviewed'` at `:688`. The same run builds `qrework-supervisor-support-r1`, which lists ss-q-role, so the choice no longer moves it. The neighbouring `proposed` test was changed for this (it answers the question writer first); this one was not. The code does what the fix intends; the test is stale. A change whose gate fails is not done (AGENTS.md, Verification matrix), and CI will refuse the push.
  Suggested fix: In this test, assert that ss-q-role is held with its writer, answer the `rework-questions` order as the `proposed` test does at `:603-608`, drive again, then assert the move and its two choice files.
  Status: confirmed (the full file on a copy; the single test in the worktree)

### Important

- Severity: important
  Where: `services/pipeline/run.mjs:861-873` (`questionRework`: the `reopening` remarks, then `if (cap.final) { decide(...); continue; }`), `:876-880`, `:355-361` (`attachRemarks` takes only remarks with a file)
  What: An `accept` on a question's rework cap also swallows every decision that reopens the question, earlier or later, with no hold and no note.
  Failure scenario: Probe B on the real run. dq-052 (ss-q-gender's cap) decided `accept` in dl-960; then the owner's own dl-961, no queue entry, `reopens: [ss-q-gender]`. The driver builds no question-rework packet, holds nothing, notes nothing; its only line is "ss-q-gender: kept as it stands; 2 open remark(s) overridden" under dl-960. The owner's decision is in the list of remarks and is dropped by the `continue`. This is near on the real run: dq-052 waits for `owner; human methodologist`, so a delegated `accept` is in scope (probe C); dl-023 reopens the same question as soon as dq-024 is decided. A delegated answer then cancels the owner's and the experts' decision, silently. Related, not new in this change: while the cap entry waits, a reopening decision is parked under it the same way; it is not attached (`r.file` only) and nothing names it (probe B, second case: the block of dq-052 does not mention dl-961).
  Suggested fix: Let `accept` override only remarks from stored files. Route an accepted reopening decision whatever the cap says (a person's decision is not subject to the run budget), or at the least hold it by name. Attach a reopening decision to the waiting cap entry too, or note it. Add a test: cap `accept`, then a reopening decision.
  Status: confirmed (probe B)

- Severity: important
  Where: `services/pipeline/run.mjs:1049` (`inputs: [decisionRef, pRef, ref(stored)]`, `DECISION_REF`), `:288-293` and `:303-304` (the envelope in the order's footer), `:299` (`INPUT_FILES` is built for every order, so `agentPath` writes the packet's view), `:1046`; `services/pipeline/briefs/persona.md:33`; `services/pipeline/service.test.mjs:543-566`
  What: The persona order no longer gives a path, but it still names the decision, the packet and, on a redo, the report it replaces, as the `inputs` the agent must copy; and it puts the persona's view beside a view of the packet that holds the English source.
  Failure scenario: The real redo order `runs/supervisor-support/orders/personas-he-newcomer-tpacket-supervisor-support-r4-v2.md`: its envelope lists `translation-decision-tpacket-supervisor-support-r4-he@1`, `tpacket-supervisor-support-r4@1` and `personas-he-newcomer-tpacket-supervisor-support-r4@1`, the report that was redone because it was not blind. The first file the order tells the persona to read, agent-foundations, says "Read your input files; do not rely on a summary of them you were given". Every store file is at `runs/<construct>/store/files/<id>@<version>.json`, so an id is a path. The view it must open is in `orders/views/`, where the same order just wrote `tpacket-supervisor-support-r4@1.json` with `text_en` and the notes. The first persona read the decision although its order forbade it; the brief's prohibition is the same kind of instruction. The persona is blinder than before, and the order and view themselves hold no source text or reason (M8, M9 fail the tests). It is not blind by construction: a file-reading agent is one glob away from the reasons, the English and the report it replaces, and nothing detects it. The test checks paths and texts, not ids.
  Suggested fix: Store the view as a file of its own (written by the coordinator) and make it the probe step's only input, so that the envelope names nothing else; let the driver, not the agent, record which decision the view was cut from. Give a redo its own key by a new version of that view, not by handing the agent the replaced report. Keep persona views in a folder with nothing else, and do not build `INPUT_FILES` for a brief that does not use it. Then assert in the test that the order holds none of those ids.
  Status: plausible (the order and the folder were read; no agent was run)

- Severity: important
  Where: `services/pipeline/item-pipeline.mjs:321-327` (the probe steps have no `check`), `services/pipeline/run.mjs:1038-1044`
  What: A persona report, and now a redo that replaces one, is stored with no check that it is about the decision it was ordered for, by the step's persona, or covers the units of its view.
  Failure scenario: Probe E. A redo is ordered for `personas-ru-newcomer-tpacket-supervisor-support-r5@1`; the output names the round 4 decision in `content.decision` and probes one unit of five. It is stored as `…-r5@2`. It is now the latest version: the first report's probes and flags leave the remark index (`rework.mjs`, `remarkIndex` reads latest files), the driver no longer finds a report for round 5 by this persona, falls back to the old order, reuses the old step and reports nothing. `held` is empty in that run and the next. A cheap model that drops units, or copies the decision ref wrongly now that it may not open the decision, replaces a complete report with a partial one. The missing check is older than this change; the redo makes its effect a silent replacement.
  Suggested fix: A `check` on the probe steps: `content.decision` is the decision among the inputs, `persona.id` is the step's persona, `forms_read` is that persona's, one probe per decided unit and none besides, flags only on those units; for a redo, the same decision as the report it replaces.
  Status: confirmed (probe E). The real redo `…-r4@2` is sound: the right decision, seven probes for seven units.

- Severity: important
  Where: `services/pipeline/service.test.mjs`, `services/pipeline/person-decisions.test.mjs`
  What: Several rules of the change have no test that fails when the rule is removed.
  Failure scenario: Breaks in copies, each run against the tests named:

  | Break | What it removes | Result |
  | --- | --- | --- |
  | M1 | the panel path's hold (`run.mjs:1010-1011`): a unit with its writer is moved by `apply-translations` | **passes**: `person-decisions.test.mjs`, `service.test.mjs` and `properties.test.mjs` give the same results as the unbroken copy |
  | M2 | the choice path's hold for questions (`:794`) | fails the `proposed` test |
  | M3 | the key's `held:` part (`:1009`) | **passes**: the same three files, the same results as the unbroken copy |
  | M4 | idempotent attaching (`:360`) | fails ("attached once", 3 !== 2) |
  | M5 | the extra round of a cap `rework` (`:875`) | fails |
  | M6 | the cap `accept` (`:870`) | fails |
  | M7 | the redo (`:1039` set to null) | **passes** (persona tests of `service.test.mjs`) |
  | M8 | `text_en` added to the view | fails both persona tests |
  | M9 | the order names the decision file as its view | fails |
  | M10 | the English instruction as context even when the packet holds it | fails |
  | M11 | the English instruction as context when the packet does not hold it (`:931`) | **passes** |

  M3 is a real deadlock when broken: in probe D on that copy ss-q-gender stays `reviewed` for good after the writer's answer, with no waiting line. No test file mentions the redo at all (`persona-redo.json`, the next version, the third input, the changed `accepts`). `chosenInstruction` never returns a text in any test (the round-2 packet holds the instruction), so a leak of the English instruction through `context` would pass. Also not covered, from reading: a delegated answer, a provisional token and an unknown option on a question cap (they behave correctly, probe C), the second cap entry `|question-rework-cap|2`, and `personaForm` for a persona whose form the unit does not have.
  Suggested fix: One test each: a redo (order, view, version, stored, no second order; an unmatched name); a persona order for a packet without the instruction; an agreed unit with its writer on the panel path, held and then moved after the answer; the question-cap cases of probe C.
  Status: confirmed for the breaks run; plausible for the rest

- Severity: important
  Where: `docs/adr/adr-004-person-decisions.md:197-199` and `:228-229`, `docs/adr/adr-002-service-driver-rework-panel.md:206-207`, against `services/pipeline/run.mjs:467-481`, `:864-890`, `:355-372`, `:189-192`, `:1034-1051`
  What: The code now does what ADR-004 says it does not do, and adds three mechanisms no record describes.
  Failure scenario: ADR-004, "What it does not do": "Decisions on question-rework caps, spec caps and question-round caps are not applied; they wait." The driver now applies `rework` and `accept` on a question cap, also from a delegated answer (probe C: dl-962 and dl-963 are applied, provisional, with the audit mark). ADR-004 defines no `accept` for a question; this change invents its meaning (the remarks are overridden for good). `attached_remarks` is a new field of the decision queue, written into a file people edit; the queue format (human-gates, decision record) and ADR-004 do not have it. ADR-002 (accepted) says "persona orders read the blind view"; they now read a persona view, and a list `briefs/persona-redo.json`, written by a session, makes the driver replace a stored report. A session that resumes from the records reads that a decided question cap changes nothing. Architecture records are the owner's (binding; ADR-004 is still proposed, dq-046), so the record has to move with the code, not after it.
  Suggested fix: Amend ADR-004 in the same change: the question-cap chain and its two options, what `accept` overrides, `attached_remarks`, and the persona view with the redo list (or a short ADR for the persona order); mark the line of ADR-002 as superseded.
  Status: confirmed (read; probe C for the delegated answers)

### Minor

- Severity: minor
  Where: `services/pipeline/run.mjs:1004-1008`
  What: The hold looks at the unit's latest version, not at the version the packet holds, so every older packet that ever held the unit reports it too and runs an empty step.
  Failure scenario: Probe D: one unit, three waiting lines: "ss-q-gender: translated by translation-decision-tpacket-supervisor-support-r2-he@1 …, but not moved on", the same for r4, and the true one for r5. Rounds 2 and 4 decided other English text of the question. Each such packet also gets an `apply-translations` step under a `held:` key that moves nothing. A split unit gets this line as well as the line that a person chooses. No unit is skipped by it (the later loop at `:1019` shows the check that is missing here).
  Suggested fix: Count a unit as held only when the packet's inputs hold its current version and a decision of that packet holds it.
  Status: confirmed (probe D)

- Severity: minor
  Where: `services/pipeline/run.mjs:85` (`question_kind`), asserted as allowed in `services/pipeline/service.test.mjs:563`
  What: The view gives the persona the author's label of each question (`screening`, `referent-role`, `referent-gender`, `referent-tenure`), which the old order did not and the brief does not list.
  Failure scenario: A tenure question whose translation can be read two ways is restated correctly because its label says what it is for. persona-simulation, Running a probe: "the content exactly as the user would see it, without the author's notes".
  Suggested fix: Leave `question_kind` out; `kind` and `of` are what a reader of the form sees.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:59-63` (`personaForm`)
  What: For a persona whose form names the respondent's gender, the fallback takes the first key in sort order.
  Failure scenario: `personaForm({ '*/m': …, '*/f': … }, 'f/m')` returns `*/f`: a persona whose supervisor is a man reads the female-supervisor form, and the view says so only in `form`. The schema allows `(m|f|*)/(m|f|*)`; today's five personas all read `*/m` or `*/f`, so nothing is wrong in the run. The old brief named the fallback `*/<s>`.
  Suggested fix: Try `formsRead`, then `*/<s>`, then `<r>/*`, then `*/*`; refuse (hold the order) when none fits a unit with more than one form.
  Status: confirmed (direct call)

- Severity: minor
  Where: `services/pipeline/run.mjs:919-932` (`chosenInstruction`), `:74`
  What: The context instruction is the latest decided translation by `produced_at`, whatever English text it translates; round 1's `translation-decision@1` is not looked at; the comment promises `{ unit, form, text }` and the code returns `{ form, text }`.
  Failure scenario: The instruction is reworked and its new translation is split or not yet decided: the persona reads the translation of the old instruction as the one "the respondent reads", unmarked. An instruction decided only in round 1 gives no context at all.
  Suggested fix: Take the decision whose packet holds the instruction's current English text (as `decidedIn` checks), say in the view which version it is, and correct the comment.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:870-873`, `:1164`
  What: An `accept` on a question cap overrides every later remark on the question as well, and the report calls them "overridden: dq-N decided accept" although the person never saw them.
  Failure scenario: The owner accepts ss-q-gender with two reconciler remarks attached. A later round's persona flags a new misreading of the same text. It is never sent, never attached, and the report line says the owner overrode it.
  Suggested fix: Override the remarks attached to the entry when it was decided; open the next cap entry for remarks that come after.
  Status: plausible (read; the code path is the one probe B took)

- Severity: minor
  Where: `services/pipeline/run.mjs:355-372`, `:903-905`
  What: Attached remarks are never taken back or marked, and a cap `rework` has a report line only while its packet is unanswered.
  Failure scenario: A remark is attached; its report is then redone, or the question's text changes. The line stays under `attached_remarks`, and the person deciding reads a remark about another text or from a withdrawn report. After the writer answers the extra round, no run shows that dl-N gave it (the item cap shows its rounds on every run, `:626-628`); while it shows, the line says "reopened". The note that remarks were attached is lost when another pass follows (`:1059` resets the notes).
  Suggested fix: Rewrite the entry's list from what is open now (or mark a line that is no longer open); build the question-cap lines from the stored packets on every run.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:189-192`, `:1039`
  What: The redo list is read without a check, and an entry that names no stored report does nothing, silently.
  Failure scenario: Probe E: `personas-ru-nobody-…@1` in the list gives no order, no note and no hold; a typing error in a report's name looks like a redo that is not yet due. A file without the key `redo` throws a TypeError in the middle of the persona loop.
  Suggested fix: Validate the file on load; hold an entry whose report is not in the store and is not the predecessor of a stored version.
  Status: confirmed (probe E) for the unmatched name; plausible for the TypeError

- Severity: minor
  Where: `services/catalog/snapshot.mjs:7-18`, `services/bundle/properties.test.mjs:142-150`, `:189-190`, `:583-584`, `:598-599`, `services/evals/evals.test.mjs:48`
  What: The pin is partial, and nothing in the gate checks the live catalog against the live run any more.
  Failure scenario: A rebuilt bundle still breaks `services/bundle/properties.test.mjs` (D3 compares the live specification, catalog and rendered texts) and the evals test reads the live catalog store, so "a rebuilt bundle cannot break these tests" holds for one of the two bundle test files. In the other direction, a catalog entry that is stale against the run passes every pinned test; the comment names `node services/catalog/build.mjs` as the check, which writes and is not in the gate. Each test file also leaves a copy of the snapshot in the temp folder.
  Suggested fix: Say which tests are checks of the committed files (D3) and keep them live by name; pin the rest. Add a check that a rebuild would write nothing, without writing.
  Status: confirmed (read; the files' lines)

- Severity: minor
  Where: `services/pipeline/run.mjs:364-369`
  What: `attachRemarks` rewrites the whole queue file, and joins its first line to the entry's last line when the file does not end with a line break.
  Failure scenario: A person edits the queue and saves it without a final line break; the cap entry is the last one. The result is `driver_key: "…"  attached_remarks:` on one line: the list is lost to the reader and the key's value is broken. A person's edit made between the read and the write is lost (`ensureQueue` only appends).
  Suggested fix: Add the line break when the body lacks one.
  Status: plausible (read)

## Checked and found sound

- **Blind content.** The order and the view of every persona order in the
  round-2 test and of the real redo hold no English source text, no note,
  no panelist's or reconciler's reason and no path into the store; a split
  unit is left out; the text is the chosen one in the stated form. M8, M9
  and M10 fail the tests.
- **The hold cannot skip or deadlock a unit.** Probe D: held with its
  writer under a `held:` key; after the answer the plain key runs and moves
  it; a third run does nothing. On the choice path the key names the units
  moved, so a held unit gives a new key. A question is released by the next
  version of its set, an item by a stored answer to its packet; a writer
  whose answer is refused leaves the unit waiting with a held order. The
  real run has no unit in this state (probe A).
- **The cap chain and delegation (ADR-004).** Probe C on dq-052
  (`owner; human methodologist`): a delegated `rework` is accepted,
  provisional, with "methodologist's confirmation at audit: not yet" in the
  packet's decision record, the remark text and the report line, and the
  packet carries both attached remarks with the decision; a delegated
  `accept` likewise; a provisional token is held
  (`provisional_not_allowed`) and nothing is applied; a wrong delegate is
  held (`decision_not_accepted`); `drop` is held (`unknown_option`). A
  second run after the `rework` does nothing.
- **`attached_remarks` as YAML.** The real queue parses, and the two lines
  under dq-052 read back as maps with `ref`, `from`, `file`, `text`. Quotes,
  backslashes, colons, `#`, braces, line breaks, tabs, Hebrew and Russian
  round-trip through the line template. Only U+2028 and U+0085 inside a
  text do not (the parser reads them as line breaks); no remark holds them.
  A field appended after the list, as a person's `decided_in` is, leaves it
  valid and the next attach finds its place.
- **Versions and keys.** A redo is `<id>@<n+1>` under the order name
  `<id>-v<n+1>`, its step key differs by the third input, and once stored it
  is not ordered again (probe E, third run; the real `…-r4@2`).
- **The snapshot.** The commit `7de48d5` is an ancestor of `origin/main`,
  the tag `gate/phase-5-catalog-snapshot` points at it, and CI fetches the
  full history. `buildBundle` takes the `root` and `logFile` it is given.

## Not checked

- No persona agent was run: whether a model follows the order's "read
  nothing else" was not tried.
- The run data itself: the redone report's content, the queue's wording, the
  catalog and bundle files of the working tree.
- ADR-004's open questions and the scope ruling: the owner's.
- The item-side hold was read, not probed (it predates this change).
- Two driver runs at once on one queue file.
- CI on the branch: nothing was pushed.
