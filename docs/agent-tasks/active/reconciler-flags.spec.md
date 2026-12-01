# Spec: Persona flags addressed to the reconciler reach a step that acts on them

- Version: 4
- Status: draft
- Approved by: — v4 is not yet approved; the owner approves it, never
  provisionally (binding, `Decisions and owners`, "Approve a development
  spec"). v3 was approved by the owner, 2026-11-28, «Approve with answers»
  (v2 together with answers A to D; task file `Decisions made`, commit
  12d6ce7).
- Line: L1, branch `reconciler-flags` (task file
  `docs/agent-tasks/active/reconciler-flags.md`)
- Sources:
  - The request: the owner's choice of this line, 2026-11-28, «Reconciler
    flags (Recommended)» (task file `Objective`; `shteynu/agent-skills`
    `docs/agent-tasks/active/kit-sdd-plan.md`, `Decided`): "the driver routes a persona's flag addressed to the
    reconciler to a step that acts on it, instead of only listing it among
    the escalations" (task file, `intake.goal`).
  - The owner's answers to v1's eight open questions, 2026-11-28 (task
    file `Decisions made`, committed at 5973d29). Cited below as **OA-N**,
    meaning owner, 2026-11-28, task file `Decisions made`, answer N.
  - The owner's answers to v2's open questions A to D, given with the
    approval, 2026-11-28, «Approve with answers» (task file `Decisions
    made`, committed at 12d6ce7). Cited below as **OA-A** to **OA-D**.
  - Recorded decisions and queue entries: dq-024 (its `note`), dq-029,
    dq-030, dq-050, dq-052, dq-053, dq-054 (waiting); dq-045 / dl-044
    (persona effort); dl-002, dl-004 (autonomous work); dl-005 (provisional
    use of changed project skills); dl-007 (development roles' models).
  - Project documents: ADR-002 (accepted, dl-035), sections `Rework`,
    `Panel adjudication`, `Changes after the reviews`, open question 5;
    ADR-004 (**proposed**, dq-046 waiting; its code is merged and is the
    current behaviour), sections `Accepting a decision` (scope),
    `Question remarks`, `What it does not do`, `Amendment of 2026-11-27`,
    open question 3. Skills: `translation-reconciliation`,
    `respondent-personas`, `methodologist-panel`, `scale-domain-foundations`
    (`Item statuses`), kit `persona-simulation` (`Filter, not data`), kit
    `multilingual-equivalence` (`Reconciliation`, `Documentation`), kit
    `session-management` (`Choosing the worker`), kit `human-gates`. Also
    the binding; the phase-5 task file `claude--phase-5-data-aaef82.md`
    (`Remaining` 4, 5 and 6); the phase-4 task file `phase-4-service.md`.
  - The code's current behaviour, at commit e64215e:
    `services/pipeline/run.mjs`, `services/pipeline/rework.mjs`,
    `services/pipeline/item-pipeline.mjs`, `services/pipeline/questions.mjs`,
    `schemas/persona-report@1.json`, `schemas/reconciliation@1.json`,
    `services/pipeline/briefs/persona.md`,
    `services/pipeline/briefs/reconciler.md`.
  - The real run's store, `runs/supervisor-support/store/files/`, and
    `decisions/queue.yaml`, at e64215e (unchanged at 5973d29).

## Problem

A simulated persona (role 7) that misreads a translated unit flags it with
`return_to: writer` (a problem in what is asked) or `return_to: reconciler`
(a problem in the translation) (`schemas/persona-report@1.json`;
`services/pipeline/briefs/persona.md`). respondent-personas says flagged
items are returned "to the writer (source problems) or the reconciler
(translation problems), with the restatements quoted" (`Reading the
results`). Today only writer flags become remarks that reach a step (the
item writer's rework; `rework.mjs` `remarkIndex`, lines 98–107, filters
`return_to === 'writer'`). A reconciler flag is only printed among the
driver report's `escalations` on every run (`run.mjs` lines 1175–1177), and
no step is ordered (ADR-002 open question 5; ADR-004, "Persona flags that
return to the reconciler ... are still only shown").

Who has the problem:

- the owner, whose phase-4 goal is a pipeline that carries a unit to
  `translated` "with no manual steps except people's decisions" (ADR-002,
  `Context`): today a session or person must notice these flags in a list
  and act by hand, as was done for r5 by writing them into dq-024's `note`;
- the bilingual experts, who confirm or change the panel's versions
  (binding, "Choose a translation"; dq-029, dq-030, dq-053, dq-054): the
  versions they are asked to confirm may have been misread by a simulated
  reader, and nothing records an answer to that.

On the real run there are **five** reconciler flags, none acted on
(store files, read at e64215e; blind ids mapped with `blindId`):

| # | Report | Unit (blind id → unit) | Language | Read as | Decision; its waiting entry |
| --- | --- | --- | --- | --- | --- |
| F1 | `personas-he-newcomer-tpacket-supervisor-support-r2@1` | i-8bfe9fabf3c5 → `ss-emotional-a2` | he | רווחה as welfare services | `translation-decision-tpacket-supervisor-support-r2-he@1`; dq-030 |
| F2 | `personas-he-newcomer-tpacket-supervisor-support-r2@1` | i-51d95b8e6459 → `ss-emotional-b4` | he | לחץ as time pressure | the same; dq-030 |
| F3 | `personas-ru-newcomer-tpacket-supervisor-support-r2@1` | i-a60a2e8ddb71 → `ss-appreciation-a1` | ru | «давал мне понять» as hinting only | `translation-decision-tpacket-supervisor-support-r2-ru@1`; dq-029 |
| F4 | `personas-ru-immigrant-tpacket-supervisor-support-r5@1` | i-f9484211cf64 → `ss-q-gender--other` (option «Другой») | ru | "another sex" next to «пол» | `translation-decision-tpacket-supervisor-support-r5-ru@1`; dq-054 |
| F5 | `personas-ru-newcomer-tpacket-supervisor-support-r5@1` | i-f9484211cf64 → `ss-q-gender--other` | ru | the same | the same; dq-054 |

All five units are `translated`, provisional. Their current translation in
the flagged language is still the one the persona read (the decision's
`final` forms), and none is in a writer's unanswered packet. The r2 flags
are recorded in the phase-4 task file (`Persona flags not routed by code`);
the r5 flags in dq-024's `note`.

The r2 to r5 probes (except the r4 Hebrew newcomer, redone as @2) had the
English text and the panel's reasons among their inputs (phase-5 task file,
`Remaining` 5). The owner routes the r2 flags as they stand (OA-5). The r5
option «Другой» is the subject of dq-024, which waits for the owner with the
bilingual experts, so its flags are held (OA-2).

What changes for them: each such flag gets an answer from the reconciler,
recorded with the unit. A changed proposal goes to the panel, which sees
the flag. A changed choice becomes a new version of the still-`translated`
unit, and the earlier confirmation entry says so. A kept version is listed
for the bilingual experts. A flag on a matter a person holds open waits for
that person. Every driver report shows where each flag stands.

## Terms

- **Reconciler flag**: an entry of `flags` with `return_to: reconciler` in
  the latest stored version of a persona report.
- **What "acts on it" means here.** In this pipeline the reconciler (role
  6) compares the two translations of a unit against the English source,
  classifies every difference, proposes one version with its reason and an
  alternative, lists the open points for a native speaker, and reports
  source problems to the writer. It does not choose, and does not edit a
  translation in place (translation-reconciliation, `Comparing`, `Feedback
  to the source`, `Contract`). The panel chooses, provisionally
  (binding, "Choose a translation"; methodologist-panel; ADR-002, `Panel
  adjudication`). So acting on a flag is a **reconsideration**: the
  reconciler of that language reads the flagged unit again with the
  persona's restatement. It answers with one of:
  - a changed proposal;
  - the current version kept, with a reason;
  - an escalation;
  - feedback to the source.

  Only the panel, or a person, changes what the unit's translation is.
- **Relation to the English rework.** A writer flag changes the English
  text: a new version in `draft` without the old translations, reviewed and
  translated again in a later round (ADR-002, `Rework`). A reconciler flag
  concerns one language's translation; the English text and the other
  language do not change. When the reconciler finds the source at fault,
  that goes to the writer by the existing source-feedback path.
- **Confirmation entry**: the queue entry of the panel decision the flagged
  unit's current translation rests on, written for the bilingual experts
  (`run.mjs` lines 1029–1042; ADR-002 `Changes after the reviews`: "Every
  panel decision, split or not, ... has a queue entry"). For the real run:
  dq-029, dq-030, dq-054.
- **Holding entry**: a waiting queue entry that holds open the matter a
  flag is about (OA-2). It is a waiting entry with no `driver_key` whose
  `affects` names the flagged unit or its question (OA-A). For the real run
  this is dq-024 only, for F4 and F5; no entry is edited by hand.

## In scope

- Every reconciler flag in the store, for items, questions and options, is
  carried once to a reconsideration by the reconciler of the report's
  language, unless a failure case or a holding entry stops it.
- The reconciler's answer to each flag, and what follows it:
  - the panel's rating of a changed proposal, seeing the flag;
  - the unit's new version, still `translated`;
  - the persona probe of the panel's new choice;
  - the notes appended to the earlier confirmation entry.
- The hold while a holding entry waits, and the routing after a person
  answers it.
- The failure paths: units not in the decision, stale flags, units with
  their writer or dropped, units under a person's decision, no
  reconciliation, replaced reports, repeated runs, the cap of one.
- Where each flag stands, in every driver report.
- The effort relation between the persona and the reconciler that the new
  route creates.
- The five flags of the real run: F1–F3 routed, F4–F5 held with dq-024.

## Non-goals

- Choosing the Russian wording for «пол», «гендер» or the third option, or
  answering dq-024, dq-050, dq-052, dq-053 or dq-054. These belong to the
  owner and the bilingual experts.
- Applying the bilingual experts' `confirm` or `change` on agreed units,
  and replacing a stored person's choice (ADR-004, `What it does not do`).
- Ordering new independent translations (the T step) because of a flag.
  The reconciler may already propose new wording (`proposed_from: new`,
  `schemas/reconciliation@1.json`). Retranslation would be another line.
- A queue entry of its own for a reconciler's escalation (OA-8). Routing
  agents' `escalations` lists, or the panelists' points left for the
  expert; they stay shown only (ADR-004, `Answers to ADR-002's open
  questions`, 5).
- Redoing the persona probes of rounds 2 to 5 (phase-5 `Remaining` 5).
  The r2 flags are routed as they stand (OA-5).
- Changing the persona set, the probe, persona views or their blindness;
  probing translation choices (ADR-004, `What it does not do`).
- Changing how writer flags, review returns and reconcilers' source
  feedback reach the writers.
- Running the driver on the real run in `runs/supervisor-support/` as part
  of this line. Checks use a snapshot of it. The next real run is a later
  step, after the owner merges.

## Acceptance criteria

The cases of criteria 14–24, 32 and 36 take precedence over criterion 1.
"Reported" means it appears in the driver's printed report on every run
that finds that state, not only on the run that made it. "Appended to an
entry" means lines added under that queue entry in `decisions/queue.yaml`,
leaving every other field of every entry byte-equal, as `attached_remarks`
is appended today (ADR-004 amendment).

### Routing

1. Given a stored persona report whose latest version has a reconciler flag
   on a unit its decision holds, where the unit's English text and its
   translation in that language are the ones the persona read, when the
   driver runs, then it orders one reconsideration by the reconciler of
   that language, on the model and effort that the run's models file
   assigns the reconciler, and the order carries that flag.
   Check: test to write: a store with a `translation-decision@2`, its
   reconciliation and one persona report flagging one unit `reconciler`;
   one run; exactly one new order of the reconciler role for that language
   carries the flag, with the reconciler's model and effort.
   Source: the request; respondent-personas `Reading the results`;
   binding `Models`; `run.mjs` (orders carry model and effort).
2. Given that order, then it gives the reconciler:
   - the flagged unit's English source;
   - both translations of it;
   - the text the persona read (the form it read);
   - for each flag: the persona, its reason and its quoted restatement,
     labeled simulated.

   It does not ask the reconciler to choose.
   Check: test: the rendered order (both `.md` and `.json`) contains each
   flag's quote and reason, the word "simulated", the unit's English text
   and both translations' forms for it; a placeholder left unfilled is an
   error, as for every brief (ADR-002, `Driver`). Manual: read the brief;
   it says the reconciler proposes and the panel chooses.
   Source: respondent-personas ("with the restatements quoted");
   persona-simulation `Filter, not data`; translation-reconciliation
   `Contract` (input) and `Does not`.
3. Given a packet in which one unit is flagged in one language, when the
   reconsideration is answered and acted on, then every other unit of the
   packet keeps its translation, decision, status and version. The flagged
   unit's translation in the other language is unchanged; a new version
   (criterion 11) carries it over as it was.
   Check: test: snapshot the unflagged units' stored files before; compare
   after the panel's new decision; no difference. The flagged unit's new
   version has the other language's translation equal to the old one's.
   Source: the request (a flag names one unit in one language);
   `item-pipeline.mjs` (a reconcile step per language); OA-1.
4. Given two or more reconciler flags on the same unit and language (the
   r5 case: two personas), when the driver runs, then they are answered in
   one reconsideration of that unit, not one per flag, and the answer
   covers each flag.
   Check: test: two reports flag the same unit; one order carries both
   quotes; an answer covering only one is held (criterion 5).
   Source: by analogy with ADR-002 `Rework` (one packet carries all of a
   writer's open remarks); respondent-personas ("when two personas
   understand it differently").

### The reconciler's answer and what follows

5. Given the reconciler's output for the order, when the driver reads it,
   then it is stored only if it answers every flag the order carried, and
   no unit the order did not carry. Each answer must be one of:
   - a changed proposed version, with its reason and the classification of
     the differences;
   - the current version kept, with a reason;
   - an escalation, with the question;
   - feedback to the English source.

   Otherwise it is held with its cause, nothing of it is stored, and the
   run goes on.
   Check: test: an answer missing a flag, one naming an uncarried unit, and
   one with no reason are each held with a cause and not stored; each of
   the four valid kinds is stored. `--check <order>` gives the same
   verdict as the driver.
   Source: translation-reconciliation `Comparing`, `Feedback to the
   source`, `Escalate when`; ADR-002 `Rework` (`revise` / `keep`, by
   analogy); ADR-002 `Changes after the reviews` (held, not thrown;
   `--check` applies the same binding).
6. Given a stored answer with a changed proposal, then:
   - the unit's stored translation does not change on it;
   - the three panelists of that language are each ordered alone, on their
     own models, to rate it;
   - each rating order shows the panelist the flag or flags the
     reconsideration answered (persona, reason, quoted restatement),
     labeled simulated, beside the versions to choose from;
   - the ratings are combined by code as today: agreement is a provisional
     decision; a split goes to a person with a queue entry;
   - the new decision has its own confirmation entry for the bilingual
     experts, as every panel decision does.

   Check: test: after storing the answer, the unit's translation in that
   language is unchanged; three rating orders exist for that language, each
   containing each flag's quote and reason and the word "simulated", and
   none containing another panelist's rating. With three agreeing ratings
   a provisional decision is stored with its own queue entry, distinct from
   the earlier decision's. With a split, a queue entry is written and the
   unit's translation stays.
   Source: binding, "Choose a translation" (panel, provisional);
   translation-reconciliation `Does not` ("choose the final version");
   methodologist-panel `Combining` and `The panel` (each rates alone);
   OA-7; ADR-002 `Panel adjudication` and `Changes after the reviews`
   (every panel decision has a queue entry).
7. Given any answer, then the earlier reconciliation, both translations,
   the earlier panel decision and the persona reports are unchanged in the
   store, and the stored answer names the persona report or reports it
   answers in its provenance.
   Check: test: the bytes of the earlier files are identical before and
   after; the new file's inputs name the reports.
   Source: translation-reconciliation `Does not` ("edit either translation
   in place"); kit pipeline-artifacts `Provenance` (named in human-gates
   `Rejection`); multilingual-equivalence `Documentation`.
8. Given an answer that keeps the current version, then the flag ends.
   - The unit's translation, decision, status and version are unchanged.
   - No panel step is ordered for it.
   - The kept flag is appended once to the confirmation entry, for the
     bilingual experts: the flag's report and unit, the persona's quoted
     restatement labeled simulated, and the reconciler's reason.
   - The report shows it as kept, naming that entry.
   - If a person has decided the confirmation entry, by a decision that
     ADR-004 accepts, since the reconsideration was ordered, then nothing
     is appended to it. The report shows the flag as kept, naming the entry
     and the log id, for that person (as in criteria 19 and 35). An entry
     whose recorded answer is not accepted still counts as undecided here,
     as in criterion 33.

   Check: test: after a keep, no rating order; the confirmation entry has
   exactly one appended line for the flag, holding the report id, the unit,
   "simulated" and the reason; every other line of the queue file is
   byte-equal; a second run appends nothing. Test: order the
   reconsideration, then log an accepted decision of the confirmation
   entry, then store a keep. `decisions/queue.yaml` is byte-equal before
   and after, and the report shows the flag kept with the entry and the
   log id. With a delegated answer on that co-owned entry, the line is
   appended as before.
   Source: OA-6; criteria 19, 31 (a note only while the entry waits), 33
   and 35; ADR-004 amendment (`attached_remarks` is appended only while
   its entry waits); human-gates `Recording a decision` (a decided entry
   is the person's record); ADR-002 `Rework` (`keep` answers a remark, by
   analogy);
   ADR-004 amendment (`attached_remarks`: appended once, the driver only
   appends).
9. Given an answer that escalates, then:
   - nothing changes for the unit, and no further reconsideration is
     ordered for that flag;
   - no queue entry is written for the escalation;
   - every report shows the flag as escalated, with the reconciler's
     question, among the escalations as agents' escalations are shown
     today.

   Check: test: two driver runs after the answer; both reports show it; no
   new reconciler order; `decisions/queue.yaml` is byte-equal before and
   after.
   Source: OA-8; translation-reconciliation `Escalate when`; ADR-004
   (agents' escalations are shown only).
10. Given an answer whose feedback says the English source is at fault,
    then that feedback reaches the unit's writer by the existing path (an
    item's rework packet; a question's or option's question-rework packet,
    with its cap), and the unit's translation does not change on that
    answer.
    Check: test: an item and an option, each with such an answer; the
    item's feedback becomes an open remark from the reconciliation and goes
    into a rework packet; the option's into a question-rework packet, or is
    attached to the question's cap entry while it waits, as today.
    Source: translation-reconciliation `Feedback to the source`;
    `rework.mjs` `remarkIndex` (source feedback); ADR-004 `Question
    remarks` and amendment (`attached_remarks`).
11. Given the panel's new provisional decision that chooses a changed
    version for a flagged `translated` unit, then the unit stays
    `translated`.
    - A new version of the unit carries the new translation in that
      language, provisional, naming the new decision it rests on and the
      flag or flags that led to it.
    - The earlier version, with its translation, stays in the store
      unchanged.
    - The move is the item statuses' `translated -> translated`
      correction, performed provisionally on the panel's decision, as
      `reviewed -> translated` is today.
    - The existing guards apply: the decision's packet holds the unit's
      current English text, and a unit with its writer is not moved
      (criterion 17).

    The same holds for questions and their options. A new version of a
    question carries the changed option's translation.
    Check: test, for an item and for an option: after the agreeing ratings,
    the unit's latest version is `translated`, `provisional: true`, its
    translation in that language is the new choice and names the new
    decision and the persona report(s). The previous version's file is
    byte-equal. A decision whose packet holds other English text moves
    nothing and is reported.
    Source: OA-1; multilingual-equivalence `Documentation` ("Keep with the
    unit ... pretest findings ... the final text"); scale-domain-foundations
    `Item statuses` (`reviewed -> translated` by the panel, provisionally);
    ADR-002 `Changes after the reviews`; ADR-004 amendment ("A unit with
    its writer is not moved on").
12. Given the panel's new decision, then the personas of that language
    probe it as they probe every panel decision today, from a blind persona
    view.
    Check: test: persona orders exist for the new decision, each naming
    only its persona view.
    Source: `run.mjs` lines 1081–1112 (every `translation-decision@2` is
    probed); respondent-personas `The probe`; ADR-004 amendment ("Persona
    orders are blind by construction").
13. Given any file, report line or appended queue line made from a
    reconsideration or the panel decision that follows it, then it is
    marked provisional, and any text it quotes from a persona is labeled
    simulated.
    Check: test: every such stored file has `provisional: true`; every
    quoted restatement in the orders, the answer, the appended lines and
    the report carries "simulated".
    Source: binding `Panel calibration`; human-gates `Provisional is not
    verified`; persona-simulation `Filter, not data`; respondent-personas
    `Not participants`.

### Failure paths

14. Given a reconciler flag on a unit that the report's decision or its
    packet does not hold (a file stored before the check of
    `item-pipeline.mjs` `probeCheck` existed, or a damaged file), when the
    driver runs, then no order is made for it, it is held by name with
    the cause, the driver does not throw, and the other flags are routed.
    Check: test: a stored report (written past the step contract) flags an
    unknown blind id beside a valid flag; the valid one is routed, the
    unknown one held.
    Source: `item-pipeline.mjs` lines 158–159 ("flags on units the
    decision does not hold"); ADR-002 `Changes after the reviews` (held,
    not thrown).
15. Given a reconciler flag on a unit whose English text has changed since
    the packet the persona's decision is about (its writer revised it),
    then no order is made for it, and it is reported as about earlier
    English text; the new text is translated and probed in a later round.
    Check: test: revise the item after the probe; the flag is reported as
    not current; no reconciler order.
    Source: ADR-002 `Changes after the reviews` ("a translation decision
    moves a unit only if its packet holds the unit's current English
    text"); `rework.mjs` `openRemarks` (a remark is about the text it was
    made on).
16. Given a reconciler flag on a unit whose translation in that language
    has changed since the persona read it, then no order is made for it,
    and it is reported as about a translation that is no longer current.
    The change may come from a later decision, a choice, or a
    reconsideration of another flag (criterion 11).
    Check: test: after criterion 11 makes a new version, an older report's
    flag on the old translation is reported as not current and not routed.
    Source: inference from the persona brief and ADR-004 amendment (the
    persona reads the panel's chosen text): a flag is about the text that
    was read.
17. Given a reconciler flag on a unit whose current version is in a
    writer's rework packet or question-rework packet that has no answer
    yet, then no order is made while that packet waits, and the flag is
    reported as waiting on the writer; after the answer, criterion 15
    applies if the text changed, else criterion 1.
    Check: test: both branches.
    Source: ADR-004 amendment ("A unit with its writer is not moved on"),
    by analogy.
18. Given a reconciler flag on a unit a person's decision dropped, then no
    order is made, and the flag is reported with that decision.
    Check: test with an accepted `drop` on the unit.
    Source: ADR-004 (`drop`: never reworked, packeted for translation or
    moved again).
19. Given a reconciler flag on a unit whose translation in that language a
    person has decided, then no reconsideration is ordered, and the flag is
    reported for that person with the log id. "Decided" means the
    confirmation entry is decided in the log (for example `confirm` or
    `change`), or the unit uses a person's choice. No agent step changes a
    person's decision.
    Check: test: a log entry decides the confirmation entry `confirm`; the
    flag is reported with the log id; no reconciler order.
    Source: human-gates `The rule`; binding, "Choose a translation"
    (bilingual experts confirm); ADR-004 (a delegated answer does not
    cancel a person's own decision).
20. Given a reconciler flag whose unit has no reconciliation in that
    language in the store (the decision's reconciliation is missing, or the
    language is not one the pipeline reconciles), then no order is made,
    and it is held with the cause.
    Check: test: remove the reconciliation from a fixture store; the flag
    is held, the rest of the run goes on.
    Source: `item-pipeline.mjs` (reconcile steps exist for `he` and `ru`
    only); ADR-002 `Changes after the reviews`.
21. Given a persona report replaced by a redo (a later version of the same
    report), then the flags of the replaced version that no
    reconsideration has carried are not carried; only the latest version's
    flags count. For a flag already carried before its report was replaced:
    - the reconsideration and everything that followed it stay as they
      are; nothing is undone;
    - the redone report's flags are judged like any flag. A flag on a
      translation that is no longer current falls under criterion 16;
      otherwise criteria 1, 24 and the rest apply as usual.

    Check: test with `briefs/persona-redo.json` naming a report whose flag
    is not yet carried. Test: a report whose flag was carried and answered,
    then redone. The answer, any new decision and unit version, and any
    appended lines are byte-equal before and after the redo. A flag of the
    redone report on the changed unit is reported as not current; one on a
    kept unit reaches the cap entry of criterion 24.
    Source: ADR-004 amendment (`Redoing a persona probe`: the new version
    is the one read); `rework.mjs` (only the latest version of each file is
    read); OA-B.
22. Given a run after which no new agent output and no new decision has
    arrived, when the driver runs again, then it writes no new order,
    stored file, queue entry or appended queue line for any reconciler
    flag, and its report lines for them are the same. A flag carried once
    is never carried again.
    Check: test: run, run again; compare orders, store and
    `decisions/queue.yaml`; byte-equal flag lines.
    Source: ADR-002 `Changes after the reviews` ("the driver converges in
    one pass when nothing is new"); ADR-002 `Rework` ("open until a rework
    packet has carried it").
23. Given a reconsideration that carries a flag and has no answer yet, then
    no other step carries that flag or another flag on the same unit and
    language; a new flag on that unit and language waits for the answer.
    Check: test: add a second report flagging the same unit while the
    first order is unanswered; no second order.
    Source: ADR-004 (`Rework cap`: "while that packet is unanswered nothing
    more goes to the writer"), by analogy.
24. The cap is one reconsideration per unit and language, whatever its
    answer (changed, kept, escalated or source feedback). Given a unit and
    language that has had one reconsideration, and a new reconciler flag
    on it (for example from the probe of criterion 12), then:
    - no further reconsideration is ordered;
    - one queue entry is written per unit and language, owner "bilingual
      experts; owner", found again by its key on later runs, quoting the
      open flags labeled simulated;
    - a later flag on the same unit and language is appended to that
      entry, not given a second one;
    - the flag is reported with that entry.

    A delegated answer to the entry is not accepted, per ADR-004's scope
    for entries the bilingual experts co-own. The entry offers two options,
    and the driver applies an accepted answer as it applies rework-cap
    answers under ADR-004:
    - `accept`: the current translation is kept; the flags on the entry
      are not carried and the unit does not change;
    - `rework`: one more reconsideration carries the entry's open flags,
      with the person's decision (log id, basis) in the order. The round
      counts as given once it is ordered, whatever its answer. While it is
      unanswered nothing more is carried.

    A flag still open after either answer opens the next entry of the
    chain, not a second reconsideration. Any other option is held as an
    unknown option.
    Check: test: one reconsideration answered, then a new flag: no order,
    one entry with the owner field `bilingual experts; owner` and the
    options `accept` and `rework`; a second run adds no entry; a third flag
    adds one appended line to the same entry. Test: an accepted `accept`;
    no order, the unit unchanged, and the flags reported as answered by
    that log id. Test: an accepted `rework`: one reconsideration ordered,
    whose order contains the log id and basis; a later flag opens the
    next entry of the chain. Test: an unknown option is held; a delegated
    answer leaves the entry waiting.
    Source: OA-4; OA-C; ADR-002 and ADR-004 (caps: `MAX_REWORK_ROUNDS`,
    `run.mjs` line 47; cap entries found by `driver_key` and chained
    `|2`, ...; `Rework cap`: `rework` and `accept`; amendment: any other
    option held `unknown_option`; `attached_remarks`; `delegationScope`: a
    co-owner other than the human methodologist leaves a delegated answer
    waiting); AGENTS.md rule 2.
25. Given the reconciler's output with another id, version or model than
    its order names, or more than one file, then it is held as any agent
    output is today.
    Check: test, as the existing order-binding tests, for the new step.
    Source: `run.mjs` `orderBinding`; ADR-002 `Changes after the reviews`.
36. Given a reconciler flag on a unit the owner has moved past `translated`
    (`interviewed`, `in_pilot`, `verified` or `rejected`; for an option,
    its question), then:
    - no reconsideration is ordered, now or later;
    - the flag is reported for the owner, naming the unit's status;
    - nothing is appended to any entry.

    Flags on a unit that is not yet `translated` are open question P1.
    Check: test: move a flagged item and a flagged option's question to
    `interviewed` with an owner's log entry; no reconciler order, the
    report names the status and the owner, and `decisions/queue.yaml` is
    byte-equal; a second run is the same.
    Source: scale-domain-foundations `Item statuses` ("Transitions after
    `translated` belong to people; the coordinator refuses them from any
    agent"; the correction of OA-1 is `translated -> translated` only);
    human-gates `The rule`.

### Notes to people's entries

31. Given the panel's new decision on a flagged unit (criterion 11), then
    the driver appends once, to the earlier decision's confirmation entry
    while it waits, a note that names the new decision and the units whose
    translation it changed in that language. The entry's question,
    options, status and other fields are unchanged.
    Check: test: after criterion 11, the earlier entry has exactly one
    appended note naming the new decision's id and version and each changed
    unit. Every other line of `decisions/queue.yaml` is byte-equal. A
    second run appends nothing. A second changed unit from another
    decision adds a second note.
    Source: OA-3; ADR-004 amendment (appending under a queue entry is the
    driver's only edit of the queue).
35. Given a reconsideration ordered while the confirmation entry was
    waiting, when a person decides that entry before the panel's new
    decision has moved the unit, then nothing from the reconsideration
    moves the unit, and the flag is reported for that person with the log
    id, as in criterion 19.
    Check: test: order the reconsideration, then add a log entry deciding
    the confirmation entry, then store the answer and agreeing ratings; the
    unit's version is unchanged; the report names the log id.
    Source: human-gates `The rule`; criterion 19.

### Held while a person holds the matter open

32. Given a reconciler flag on a unit for which a holding entry waits, then:
    - no reconsideration is ordered;
    - the flag is reported as held, naming that entry;
    - the hold does not count toward the cap of criterion 24.

    A holding entry is a waiting entry with no `driver_key` whose `affects`
    names the flagged unit or, for an option, its question (OA-A). A panel
    decision's confirmation entry is never one, since the driver writes it
    with a `driver_key`; otherwise every translated unit would be held
    (criterion 6). The held flag is shown in the driver report only,
    naming its holding entry; nothing is appended to that entry (OA-D).
    Check: test, each case with `decisions/queue.yaml` byte-equal after
    the run:
    - a waiting entry with no `driver_key` whose `affects` names the
      flagged item: no reconciler order; the report names the entry;
    - one whose `affects` names the question of a flagged option: held the
      same way;
    - a waiting entry with a `driver_key` whose `affects` names the unit
      (a cap entry, as dq-052): the flag is routed (criterion 1);
    - a store whose only waiting entry for the unit is its confirmation
      entry: the flag is routed;
    - an entry with no `driver_key` that is not waiting, or whose
      `affects` names neither the unit nor its question: the flag is
      routed.

    Source: OA-2; OA-A; OA-D; ADR-002 `Changes after the reviews`
    (confirmation entries for every panel decision, found by
    `driver_key`).
33. Given a flag held under criterion 32, when its holding entry is
    decided by an accepted decision (ADR-004 `Accepting a decision`: for an
    entry the bilingual experts co-own, a delegated answer does not count),
    then on the next run:
    - criteria 15, 16, 18 or 19 apply if they hold;
    - otherwise the flag is routed as in criterion 1.

    The order gives the reconciler the holding entry and the person's
    decision (log id, option, basis) as a decision it does not reopen. An
    entry whose recorded answer is not accepted still counts as waiting
    under OA-A's rule, even if its `status` reads `decided`.
    Check: test: decide the holding entry in the log with an accepted
    decision; the next run orders the reconsideration, and the order
    contains the log id, option and basis. With a delegated answer on a
    co-owned entry, the flag stays held, also when the entry's `status`
    reads `decided`.
    Source: OA-2 ("routed after the person answers if still current");
    OA-A; human-gates `The rule`; ADR-004 `Accepting a decision` (scope).

### Reporting, effort, the gate

26. Given any store, then every driver report shows each reconciler flag in
    the store once, in exactly one state:
    - carried (with its order);
    - answered: changed, kept (with its entry), escalated, or source
      feedback;
    - waiting on the panel;
    - waiting on a person (with its queue id or log id);
    - held with a holding entry (with its id);
    - waiting on the writer;
    - held (with its cause);
    - at the cap (with its entry);
    - not current (criteria 15, 16, 21).

    None is listed any longer as an unrouted escalation. An escalated
    answer is also shown among the escalations (criterion 9).
    Check: test: one store with a flag in each state; each appears once,
    with its state.
    Source: the request; ADR-004 (remarks "shown, never dropped"); ADR-002
    (`Driver`: a waiting person decision is reported with its queue id);
    OA-2, OA-6, OA-8.
27. Given a models file in which the persona runs at lower effort than the
    reconciler, then the driver refuses it, as it refuses the other
    `effort_not_below` pairs; the run's current models file passes.
    Check: test with `checkModels` on a file setting persona below the
    reconciler: refused; `runs/supervisor-support/models.json`: no problem.
    Source: kit session-management `Choosing the worker` (work that feeds
    other work never runs at lower effort); dq-045 / dl-044 (the same
    rule applied to the persona and the writers); binding `Models`.
28. Given the change, then writer flags, review returns and reconcilers'
    source feedback route as before, agents' `escalations` lists are shown
    as before, and the gate passes.
    Check: `node --test scripts/*.test.mjs services/*/*.test.mjs && node
    scripts/check-skills.mjs && node scripts/check-boundaries.mjs`, all
    pass, with the existing tests unchanged except where this spec changes
    the behaviour they assert (each such change named in the review).
    Source: AGENTS.md `Verification matrix`; task file `done_when`.
34. Given the changed project skills (`Expected areas`), then each states
    the new behaviour it covers, and the changes to pipeline role skills
    are checked as role changes:
    - `scale-domain-foundations` `Item statuses` has the `translated ->
      translated` correction and who performs it (criterion 11);
    - `methodologist-panel` names the persona's flag, labeled simulated,
      among the panelists' inputs for a changed proposal (criterion 6);
    - `translation-reconciliation` names persona flags, and for a released
      flag the person's decision, among the reconciler's inputs, and lists
      the four kinds of answer (criteria 2, 5, 33).

    Each change is marked as a draft until the owner accepts it.
    Check: manual: read each skill's changed section against the
    criterion it names. The gate's `check-skills.mjs` passes. Run the
    methodologist-panel role set under `evals/roles/methodologist-panel`
    against its baseline. For translation-reconciliation there is no set
    under `evals/roles/`: see `Expected areas`.
    Source: OA-1, OA-7; binding `Decisions and owners` ("Accept a new or
    changed project skill", provisional allowed, dl-005) and `Autonomous
    operation` ("A change to a pipeline role skill is a role-change line,
    checked against that role's set in `evals/`").

### The real run

29. Given a snapshot of `runs/supervisor-support` and `decisions/` at
    5973d29 in a temporary directory, as the existing snapshot tests do
    (`services/pipeline/service.test.mjs`), when the driver runs, then:
    - F1 and F2 are carried by a reconsideration of the Hebrew reconciler,
      and F3 by one of the Russian reconciler, each order carrying its
      flag's quote labeled simulated (criteria 1, 2; OA-5);
    - F4 and F5 are held, each reported with dq-024 and no other entry;
      no reconsideration is ordered for `ss-q-gender--other`. dq-052 and
      dq-054 name the same question but have a `driver_key`, so they do
      not hold it (criterion 32; OA-2; OA-A);
    - no rating order, new decision or new unit version is made for any of
      the five; no line is appended to any entry; none of the five is
      listed as an unrouted escalation;
    - nothing under the real `runs/` or `decisions/` is written.

    Check: snapshot test asserting each of these states.
    Source: the request; OA-2; OA-5; OA-A; OA-D; dq-024 `note`; phase-4
    task file; the store files.
30. Given the snapshot run of criterion 29, then nothing this line produces
    chooses between «пол» and «гендер» or a third option. dq-024, dq-050,
    dq-052, dq-053 and dq-054 are byte-equal before and after; nothing is
    appended to dq-024 (OA-D).
    Check: snapshot test comparing those entries' blocks before and after;
    manual review of the diff of the snapshot's `decisions/queue.yaml`.
    Source: human-gates `The rule`; binding, "Choose a translation"; dq-024
    (owner, with the bilingual experts); OA-2; OA-D.

## Expected areas

A hint for splitting the work, not design:

- `services/pipeline/` (the driver, the remark and routing code, the item
  and question pipelines, panel combination) and its tests;
- `services/pipeline/briefs/` (the reconciler's order for a
  reconsideration; the panelists' rating order with the flag);
- `schemas/` (see the notes below);
- `runs/supervisor-support/models.json` (the effort relation of criterion
  27);
- `docs/adr/` (a decision record or an amendment, for the owner; never
  provisional);
- project skills (criterion 34). All are accepted by the owner, and may be
  used provisionally, marked as a draft, until then (binding, `Decisions
  and owners`; dl-005). Domain skills are also reviewed by the human
  methodologist at audit.
  - `scale-domain-foundations`, `Item statuses`: the `translated ->
    translated` correction (OA-1).
  - `methodologist-panel`: the panelists' inputs for a changed proposal
    (OA-7). It is a pipeline role skill, so the binding makes this a
    role-change line, checked against `evals/roles/methodologist-panel`.
  - `translation-reconciliation`: its inputs and answers. It is also a
    role skill, but `evals/roles/` has no set for it. Whether the
    role-change line needs one first is the coordinator's to raise
    (development-factory `Skill gaps`, the gap log).
- `decisions/queue.yaml` only through the driver at run time (new entries
  and appended lines), never by hand.

### Notes for the architect (not requirements)

- The behaviour needs a place for the reconciler's answer to flags.
  `reconciliation@1` has none, and its `additionalProperties: false`
  refuses one, so a new or changed schema is needed. The unit's
  translation must also name the flags that led to it (criterion 11).
  This may touch the translation, item and question schemas; compare
  ADR-004 open question 5.
- Today these are recognised by fixed keys, and a second reconsideration
  of the same packet and language collides with all three:
  - a reconciliation, by its pair of translations (`run.mjs` line 1014);
  - a panel decision, by a fixed id at version 1 per packet and language
    (lines 1023–1024);
  - its queue entry, by a `driver_key` per packet and language.

  Criterion 6 needs the new decision to have its own entry.
- `rework.mjs` reads only the latest version of each file. A new version of
  a reconciliation would hide the earlier one's source feedback that no
  packet has carried yet.
- A new agent step needs a brief and a models entry (ADR-002,
  `Consequences`).
- No transition today changes a `translated` unit's translation
  (`item-pipeline.mjs` lines 263–273; `questions.mjs` lines 53–57).
- Criteria 8, 24, 31 append under people's entries. The existing append
  (`attached_remarks`) has open minors (phase-5 `Remaining` 6): it
  rewrites the queue file, so a person's edit made during a run could be
  lost, and appended lines are never withdrawn when their source goes
  stale.

## Open questions

v1's eight questions are answered (OA-1 to OA-8), and v2's questions A to
D are answered (OA-A to OA-D) and written into criteria 21, 24, 29, 30, 32
and 33. The architect's findings on v3 (ADR-005, `Findings for the product
role`, 19a4074) leave two questions for the owner. Finding P3 is answered
from the records in criterion 8. Finding P1, for units past `translated`,
is answered in criterion 36.

| # | Question | Options and what each changes | Blocks criteria | Waiting for |
| --- | --- | --- | --- | --- |
| P1 | A reconciler flag on a unit that is not yet `translated`: an agreed unit whose item or question is still `reviewed`, for example because the other language or a sibling option was split and waits for a person. Criteria 1, 11 and 16 assume a stored translation. | (a) Hold the flag, reported with its cause, until the unit is `translated`; then judge it as any flag (criteria 15–19, 32, 1). This is the architect's interim. The flag waits as long as the person's choice it depends on, and the misread version is the one that first moves the unit to `translated`. (b) Route it now. A changed panel choice becomes the translation the unit takes when it moves to `translated`, so no correction is needed later. The move to `translated` and the confirmation note (criterion 31) must then take the newer decision, which is more design. (c) Route it now, but apply a changed choice only once the unit is `translated`, by criterion 11's correction. | 1 and 16 for such units; In scope, first bullet | Owner. |
| P2 | What does a person's answer to the split entry of a reconsideration decision (criterion 6) do? ADR-004 applies `unit_choices` only through `reviewed -> translated`, and no person rule changes a `translated` unit (ADR-004 open question 3). OA-1 covers the panel's choice only. | (a) Apply it: a person's choice on the split unit, or a provisional `proposed` set under the owner's delegation, makes a new version by criterion 11's correction. It is performed in the chooser's name, citing the log id, never on a delegated answer, and is provisional when the token is. This answers ADR-004 open question 3 for this case. (b) Report it, not applied. This is the architect's interim: the unit keeps its earlier translation, the flag stays waiting on a person with the entry, and a later line builds applying it. (c) Apply only a person's own choice, never a provisional token. | 6 (after a person's answer), 26 | Owner. The entries themselves are the bilingual experts' with the owner. |

**What can go ahead** once the owner approves v4: the design and the building of every criterion, 1 to
36. A decision record, if the architect writes one, is the owner's to
approve, never provisionally. The skill changes of criterion 34 are
provisional until the owner accepts them.

While P1 and P2 are open, the architect's interim behaviour may be built.
For P1 that is option (a): hold, then judge once `translated`. For P2 that
is option (b): report, not applied. Under either other option of P1, the
held flags are routed on the next run, since the driver works by content.
Under P2 (a) or (c), a recorded answer is applied on the next run once the
rule is built. In that case the consequence text of split entries written
under the interim ("recorded but not yet applied") is out of date, and
must be said so in the report, because the driver only appends to entries.
No flag on the real run is affected: all five are on `translated` units
(`Problem`), and no reconsideration decision exists yet.

**What waits:** routing a flag on a `reviewed` unit other than by the
interim (P1); applying a person's answer to a reconsideration's split entry
(P2). A driver run of this line on the real run waits for the owner's merge
(`Non-goals`).

## Versions

- 1 (2026-11-28): first version, draft, by the product role.
- 2 (2026-11-28): the owner's answers to v1's eight open questions (task
  file `Decisions made`, 5973d29) are written in as requirements, and the
  answered questions are removed. Still draft, by the product role.
  - Changed:
    - 3: the other language is carried over into the new version;
    - 6: the panelists see the flag, labeled simulated (OA-7), and the new
      decision has its own entry;
    - 8: a keep ends the flag and is appended to the confirmation entry
      (OA-6);
    - 9: an escalation is shown only, with no entry (OA-8);
    - 11: the unit stays `translated`, with a new version (OA-1);
    - 13: covers appended lines;
    - 16: refers to criterion 11;
    - 21: its open case is now question B;
    - 22: covers appended lines;
    - 24: the cap is one, the entry owner "bilingual experts; owner"
      (OA-4);
    - 26: new states;
    - 29: expected states, F1–F3 routed and F4–F5 held with dq-024 (OA-2,
      OA-5);
    - 30: names what may be appended.
  - Added:
    - 31: a note on the earlier confirmation entry (OA-3);
    - 32: the hold while a holding entry waits (OA-2);
    - 33: routing after it is answered (OA-2);
    - 34: the project-skill changes;
    - 35: a person deciding while a reconsideration is under way.
  - Removed: none.
  - New open questions A–D: what OA-2 and OA-4 leave underdetermined, and
    the carried case left from v1's question 5. The snapshot base moves to
    5973d29.
- 3 (2026-11-28): approved by the owner, «Approve with answers» (v2
  together with answers A to D; task file `Decisions made`, 12d6ce7), not
  provisional. The answers are written in, cited as OA-A to OA-D.
  - Changed:
    - Terms, `Holding entry`: the rule of OA-A;
    - 21: a carried flag whose report is redone stays as it is, and the
      redone flags are judged like any flag (OA-B);
    - 24: the cap entry's options, `accept` and `rework`, applied as
      rework-cap answers (OA-C);
    - 29: F4–F5 held by dq-024 only (OA-A, OA-D);
    - 30: nothing appended to dq-024 (OA-D);
    - 32: the holding-entry rule (OA-A) and report-only display (OA-D);
    - 33: an entry whose recorded answer is not accepted still counts as
      waiting (OA-A read with ADR-004).
  - `Open questions`: A–D removed, and none remain; "what can go ahead /
    what waits" is updated.
  - Added or removed criteria: none.
- 4 (2026-11-28): answers the architect's findings P1 to P3 on v3
  (ADR-005, `Findings for the product role`, 19a4074). Draft again,
  because it changes an approved spec; by the product role.
  - Changed:
    - 8: no line is appended to a confirmation entry that a person decided
      after the reconsideration was ordered; the kept flag is reported with
      the entry and the log id (P3, from criteria 19, 31, 33 and 35 and
      ADR-004);
    - the sentence before criterion 1: criterion 36 also takes
      precedence.
  - Added:
    - 36: a flag on a unit past `translated` is not routed and is reported
      for the owner (P1, from `Item statuses`).
  - Open questions P1 (a flag on a unit not yet `translated`) and P2 (a
    person's answer to a reconsideration's split entry), each with the
    architect's interim allowed meanwhile.
  - Work built against v3 is unaffected except criterion 8's append, which
    now skips a decided entry, and the new criterion 36.
