# Phase 4 code review (E3)

- **Change:** `git diff 612e851 db56b9b -- services scripts schemas` (branch
  `phase-4-service`).
- **Read against:** ADR-001, ADR-002 (both proposed), orchestration,
  human-gates, agent-foundations, the binding's `Decisions and owners`,
  scale-domain-foundations `Item statuses`, methodologist-panel `Combining`,
  item-writing `Rework`, item-review `Blind review`.
- **Reviewer:** independent; wrote no product code or tests. Date 2026-11-26.
- **Verdict: return to the implementer.** Two blocking findings: both leave
  wrong state in the store with every step recorded as done.

Line numbers are those of commit `db56b9b`. While this review ran, another
session changed files in the working tree (`questions.mjs`, `rework.mjs`,
three schemas, `service.test.mjs`, a new `properties.test.mjs`); those
changes are not reviewed here.

## Findings

### Blocking

- Severity: blocking
  Where: `services/pipeline/run.mjs:368-375` (apply-translations), `services/pipeline/item-pipeline.mjs:108-122` (`decidedIn`, `translatedGuard`), `services/pipeline/translation.mjs:162-165` (`finalFor`)
  What: A panel decision is applied to whatever version of the item is currently `reviewed`; the driver filters the packet's units by id and status only, and the guard finds the decision's unit by a blind id that depends on the item id, not on its version or text.
  Failure scenario: Item X@5 is in `tpacket-…-r2`. The Hebrew reconciliation carries `source_feedback` on X; the writer revises it (X@6, draft, new English text); the round-3 review accepts it (X@7, reviewed); the Russian panel ratings of round 2 arrive after that. `apply-translations` for round 2 then moves X to `translated` (X@8) with the round-2 Hebrew and Russian wording of the old English text, citing the round-2 decisions. X is also already in `tpacket-…-r3`, whose own apply step later reports `moved: []`. Result: an item in `translated` whose translations no panelist chose for its text.
  Status: confirmed (driver run on a temp copy of the run with fabricated agent outputs: `ss-instrumental-a4@8`, `translated`, English "… (revised …)", Hebrew from `translation-decision-tpacket-supervisor-support-r2-he@1` for the unrevised text)

- Severity: blocking
  Where: `services/pipeline/rework.mjs:182-185` (`applyRework`), `services/pipeline/run.mjs:260`, `services/pipeline/rework.mjs:101-116` (`carried`, `openRemarks`)
  What: A writer's rework entry is skipped without any record when the item's version moved after the rework packet was built; the code step is still logged as done and the remark stays closed because the packet "carried" it.
  Failure scenario: Reconciliation of round 2 has `source_feedback` on X@5 (reviewed). The same driver run orders the writer's rework and the six panel ratings. The ratings come back first; the next run applies the translations (X@6, translated). The writer's `revise` arrives one run later: `applyRework` returns `{ returned: [], kept: [], refused: [] }`, `code:apply-rework` is recorded ok, the revision is nowhere in the item, `openRemarks` is empty, and X stays `translated` with the text the reconciler objected to. Nothing in the report says a rework was dropped.
  Status: confirmed (same harness; report line `{"code":"apply-rework",…,"result":{"returned":[],"kept":[],"refused":[]}}`, item unchanged at `@6 translated`, open remarks `[]`)

### Important

- Severity: important
  Where: `services/pipeline/rework.mjs:237-255` (`buildRoundReviewPacket`, `inputs: units.map(ref)`), `services/pipeline/briefs/reviewer.md`
  What: A later-round review packet lists the item ids and versions it was built from in its envelope `inputs`, in the file the reviewer is told to read; the ids carry the writer letter and the facet, so the blind review of round 2 onward is not blind.
  Failure scenario: `runs/supervisor-support/store/files/packet-supervisor-support-r2@1.json` has `inputs` `ss-informational-a2@4, ss-informational-a5@2, …` next to two `informational` aliases: both are visibly writer a's. With one item per facet and writer the alias maps directly; in every case the alias is `sha256("<packet id>|<item id>")` with both parts in the file. The version also shows which items were translated before (4) and which were returned in draft (2). Round 1 did not leak: its inputs are the two pools.
  Status: confirmed (read from the stored round-2 packet)

- Severity: important
  Where: `services/pipeline/run.mjs:284-287`, `services/pipeline/questions.mjs:129-131`
  What: After a question set is revised, every question that was already reviewed and did not change keeps `content.set` at the old version, so the driver's "needs create-questions" test stays true forever and pushes a `create-questions` entry to `done` in every pass.
  Failure scenario: The reviewer returns one of four questions; `questions-…@2` is stored. Every later driver run takes all 20 passes and reports 19-20 `create-questions` steps with `changed: []`; a run with nothing to do never reports `done: []`, so "a second run finds nothing new" is false from then on, and each pass rewrites the orders.
  Status: confirmed (harness: `passes=20` on every run after the revision, including runs that only stored translations)

- Severity: important
  Where: `services/pipeline/coordinator.mjs:95-122` (`checkOutputs`), `services/pipeline/run.mjs:104-122` (`agentStep`; `fileId` is used only in the order's skeleton)
  What: The id and version of an agent's output are not checked against the order, so an agent's file is stored under any id, including the id of an existing unit at a higher version.
  Failure scenario: The reviewer's output for `review-packet-…-r2-v1` has `id: "ss-emotional-a2", version: 99`. It passes the step contract and is stored; `store.latest('ss-emotional-a2')` is now a `review@1`, so the item drops out of every phase (status counts go from 40 items to 39) with nothing in `held`, `notes` or `waiting`. The same route makes the driver throw on every run if the question writer names its set after the order instead of `questions-<construct>` (`run.mjs:282-284` reads `set.content` of `null`); the step is recorded, so the run cannot recover without editing the store.
  Status: confirmed for the hidden item (harness); plausible for the question-set crash (read only)

- Severity: important
  Where: `services/pipeline/run.mjs:114-116`, `run.mjs:397`
  What: The note that a stored file was written by another model than `models.json` assigns is produced only in the pass that stores the file, and `notes` is cleared at the start of every pass; storing always causes another pass, so the note never reaches the report.
  Failure scenario: The reviewer's file says `model: claude-sonnet-5-5` (writer-a's model; `distinct` requires them to differ). It is stored, the items advance to `reviewed`, and the final report has `notes: []`. The driver refuses a bad assignment but not, and not visibly, a file that breaks it.
  Status: confirmed (harness: same run as above, `notes []`)

- Severity: important
  Where: `services/pipeline/run.mjs:345-364` (queue entry only when `probe.split.length`), `run.mjs:183-196`, `run.mjs:247-249`, `run.mjs:294-296`
  What: Provisional panel decisions made by the driver are not recorded in the decision queue unless a unit is split, and the driver's other hand-overs to a person exist only in the printed report.
  Failure scenario: Round 2 is decided unanimously for 13 items and 4 questions: they become `translated`, provisionally, and `decisions/queue.yaml` gets no entry (dq-021 names round 1's files and 19 items only). methodologist-panel, `Provisional by construction`: "Every panel decision is recorded in the decision queue"; human-gates, `Deferred decisions`. Likewise an item capped after two rework rounds, a question set still returned after three versions, and a specification the panel rejects are reported as `waiting on person` on stdout and nowhere in Git, so the next session or the owner has no record that a decision is waiting.
  Status: confirmed for the translation decisions (harness: the queue gained one entry, for the split run only); plausible for the three caps (read only)

- Severity: important
  Where: `services/pipeline/run.mjs:306, 376-379`
  What: The "translation split in the panel" report is computed against the inputs of all packets, so a round-1 item that was reworked and sits in a later packet is reported as a panel split of round 1.
  Failure scenario: As soon as `tpacket-…-r2` exists, every run until round 2 is applied reports six entries like `ss-appreciation-a5: translation split in the panel; see the queue entry of translation-decision-supervisor-support-he, translation-decision-supervisor-support-ru`. There was no split, those decisions are the phase-3 `@1` files, and they have no queue entry. A real split is then reported twice, once against the wrong decisions.
  Status: confirmed (harness: `waiting=6` with that text while the round-2 translators were still ordered)

- Severity: important
  Where: `services/pipeline/rework.mjs:37-53` (`packetUnits`), `rework.mjs:76-95`; no reader of `escalations` or of `return_to: "reconciler"` in `services/pipeline/`
  What: Feedback that is not about an item's English text is dropped without a trace: reconciler `source_feedback` and persona flags on questions and options of a round-2 packet (their aliases resolve to no item and the `source:` rule matches only the literal id `instruction` of round 1), persona flags with `return_to: "reconciler"`, and the `escalations` list of every translation, reconciliation and persona report.
  Failure scenario: The Hebrew reconciler writes `source_feedback` on the screening question, or a persona flags the gender question's wording; `remarkIndex` finds no hit, no rework or revise order is written, the question goes to `translated`, and the report shows nothing. An agent that escalates in its output file as agent-foundations tells it to is not heard.
  Status: plausible (read; no code path consumes these fields)

- Severity: important
  Where: `services/pipeline/run.mjs:354-358`, `services/pipeline/item-pipeline.mjs:150`, `services/pipeline/questions.mjs:50`
  What: The queue entry for a split tells the person that "A person decision file moves the waiting units to translated", but no schema, step or transition for a person's choice exists; `reviewed -> translated` is only the panel role's, provisional, and `apply-translations` runs once per packet.
  Failure scenario: The bilingual expert picks a version for the split unit. Nothing in the code can apply it: the only way forward is for a session to hand-write a `translation-decision` file and call the transition as `methodologist-panel`, which records a person's choice as a provisional panel decision made by an agent. The consequence shown to the person is not something the system does.
  Status: plausible (read; searched `services/pipeline` for a person-side translation decision, none)

- Severity: important
  Where: `services/pipeline/service.test.mjs:222-243`
  What: The only test of the driver asserts its expected orders and waiting list only when the copied real run holds no `rework-` file; the run committed in `db56b9b` already holds two, so those assertions never execute, and what is left (orders carry a model; a second run does nothing) is true of almost any driver. No test runs the driver through a stored agent output, an invalid output, a split with its queue entry, `apply-translations`, or a rework round trip.
  Failure scenario: Both blocking findings and the non-converging `create-questions` loop pass the suite (128 pass). Deleting `run.mjs:235-240` or `run.mjs:369-375` would also pass. The test also changes meaning with every commit under `runs/`.
  Status: confirmed (`git show db56b9b:runs/supervisor-support/store/files/` lists 2 `rework-` files; the suite passes with the defects above present)

### Minor

- Severity: minor
  Where: `services/retrieval/interface.mjs:102-104`, `services/evals/run-evals.mjs:24`, `services/pipeline/rights-guard.mjs` (`loadComparisonSet`), `scripts/check-boundaries.mjs`
  What: `openRetrieval` always opens the stub and is used by non-test code, and the gate checks imports of the stub only, so the interface is the only import route but not the only route to the implementation choice or to corpus files.
  Failure scenario: With `SCALE_FACTORY_RETRIEVAL` set to the owner's module, `services/evals/run-evals.mjs` still grades the rights guard on the stub and the gate passes. The comparison set under `corpus/comparison/` is read with `fs` (its quotes are verified through the interface).
  Status: confirmed (read; the gate passes on this tree)

- Severity: minor
  Where: `services/retrieval/interface.mjs:56-98` (`conform`)
  What: The wrapper is synchronous, so an implementation whose operations return promises is rejected as `unavailable` ("response without corpus_version") even though `connectRetrieval` awaits `createRetrieval`.
  Failure scenario: The owner's search calls an index over the network and returns promises; every call fails as a contract breach. Visible, but the contract tests' message does not say why.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:228-231`, `services/pipeline/coordinator.mjs:200` (`putValidated` inside `runStep`)
  What: A failed rights check, and an agent output whose id and version already exist with other content, throw out of `drive` instead of being recorded as a held step.
  Failure scenario: The comparison set fails to load for one review packet: the driver exits before the questions and the translation rounds are looked at; orchestration says the failing unit stops and other units continue.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:350-362`
  What: The queue entry is appended before the decision file is stored, with no check that an entry for this decision already exists.
  Failure scenario: The driver is interrupted, or `recordTranslationDecision` throws, between the two calls: the next run appends a second entry with the next number for the same split.
  Status: plausible (read)

- Severity: minor
  Where: `services/pipeline/run.mjs:419-433` (`checkOrder`)
  What: The output path is joined to the repository root, not to `runsDir`, so `--check` in a run kept elsewhere reads the wrong file.
  Failure scenario: `checkOrder(construct, name, { runsDir: tmp })` answers "no such file" for an output that exists under `tmp`. Not reachable from the command line today.
  Status: plausible (read)

## What I checked and found in order

- **Person transitions.** `translated -> interviewed`, `interviewed -> in_pilot`, `in_pilot -> verified|rejected` are refused to code and to a role (`belongs_to_person`) and to a person without a decision-log entry (`no_decision`), for items and questions; the driver never passes `decisions` and performs no such transition. Confirmed on a temp store.
- **Return guard.** `-> draft` is refused without the writer's rework of that version, and refused for another writer's rework; `keep` returns only a draft item. Confirmed on a temp store and by the tests at `service.test.mjs:48-88`.
- **Panel combination.** `combineTranslationRatings`: decided only when all three choices resolve to the same forms; a disagreement, a `none`, or an alternative the reconciliation lacks is a split; a missing panelist or a rating of another reconciliation throws. A split unit keeps its item or question in `reviewed` and one queue entry is written, once. Matches methodologist-panel `Combining`. Confirmed with a forced split.
- **Provisional.** Decision@2 and rating files are `provisional: const true`; rework packets, round packets and new unit versions inherit it; all 40 items and 4 questions of the run are provisional after every scenario.
- **Rework remarks.** `reject` verdicts and rights flags make no remark; a remark is tied to the English text it was about and is not sent twice; each writer's packet holds only that writer's items.
- **Substitution.** A missing or invalid agent output is never filled in: the step is held with its cause and re-checked on the next run. `connectRetrieval` does not fall back to the stub.
- **Idempotency.** Apart from the `create-questions` loop, a second run on unchanged state does nothing; code steps are keyed in the attempts log.

## What I ran

- `node --test scripts/*.test.mjs services/*/*.test.mjs` on the tree at `db56b9b` (services, scripts, schemas identical to it at the time): 128 pass, 0 fail, 1 todo.
- `node scripts/check-skills.mjs`: passed. `node scripts/check-boundaries.mjs`: passed, 42 modules.
- `drive('supervisor-support', { retrieval, runsDir, queueFile, clock })` from a pristine `git archive db56b9b` of the code, on temp copies of `runs/supervisor-support` and `decisions/queue.yaml` taken from commit `7a27efe`, with fabricated agent outputs (accepting reviews, placeholder translations, reconciliations, ratings, persona reports) to walk rounds 2 and 3. Scenarios: the plain path; a reconciler's source feedback with the writer answering late; the same with the Russian panel answering late; one question returned by the reviewer; one panelist choosing differently on one unit; a review file named after an existing item and carrying another model. Nothing under `runs/` or `decisions/` was written by this review.

## Not checked

- The contract tests' coverage of the E9 draft clause by clause, and the quality-set runner.
- The brief templates' wording beyond what the findings cite.
- The content of the files the first driver pass stored in the real run.
