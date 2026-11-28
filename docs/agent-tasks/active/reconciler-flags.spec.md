# Spec: Persona flags addressed to the reconciler reach a step that acts on them

- Version: 1
- Status: draft
- Approved by: — (the owner approves; never provisionally: binding,
  `Decisions and owners`, "Approve a development spec")
- Line: L1, branch `reconciler-flags` (task file
  `docs/agent-tasks/active/reconciler-flags.md`)
- Sources:
  - The request: the owner's choice of this line, 2026-11-28, «Reconciler
    flags (Recommended)» (task file `Objective`; `kit-sdd-plan.md`,
    `Decided`): "the driver routes a persona's flag addressed to the
    reconciler to a step that acts on it, instead of only listing it among
    the escalations" (task file, `intake.goal`).
  - Recorded decisions and queue entries: dq-024 (its `note`), dq-029,
    dq-030, dq-050, dq-052, dq-053, dq-054 (waiting); dq-045 / dl-044
    (persona effort); dl-002, dl-004 (autonomous work); dl-005 (provisional
    use of changed project skills); dl-007 (development roles' models).
  - Project documents: ADR-002 (accepted, dl-035), sections `Rework`,
    `Panel adjudication`, `Changes after the reviews`, open question 5;
    ADR-004 (**proposed**, dq-046 waiting; its code is merged and is the
    current behaviour), sections `Question remarks`, `What it does not do`,
    `Amendment of 2026-11-27`, open question 3; skills
    `translation-reconciliation`, `respondent-personas`,
    `methodologist-panel`, `scale-domain-foundations` (`Item statuses`),
    kit `persona-simulation` (`Filter, not data`), kit
    `multilingual-equivalence` (`Reconciliation`, `Documentation`), kit
    `session-management` (`Choosing the worker`), kit `human-gates`; the
    binding; phase-5 task file `claude--phase-5-data-aaef82.md`
    (`Remaining` 4 and 5); phase-4 task file `phase-4-service.md`.
  - The code's current behaviour, at commit e64215e:
    `services/pipeline/run.mjs`, `services/pipeline/rework.mjs`,
    `services/pipeline/item-pipeline.mjs`, `schemas/persona-report@1.json`,
    `schemas/reconciliation@1.json`, `services/pipeline/briefs/persona.md`,
    `services/pipeline/briefs/reconciler.md`.
  - The real run's store, `runs/supervisor-support/store/files/`, at
    e64215e.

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

| Report | Unit (blind id → unit) | Language | Read as |
| --- | --- | --- | --- |
| `personas-he-newcomer-tpacket-supervisor-support-r2@1` | i-8bfe9fabf3c5 → `ss-emotional-a2` | he | רווחה as welfare services |
| `personas-he-newcomer-tpacket-supervisor-support-r2@1` | i-51d95b8e6459 → `ss-emotional-b4` | he | לחץ as time pressure |
| `personas-ru-newcomer-tpacket-supervisor-support-r2@1` | i-a60a2e8ddb71 → `ss-appreciation-a1` | ru | «давал мне понять» as hinting only |
| `personas-ru-immigrant-tpacket-supervisor-support-r5@1` | i-f9484211cf64 → `ss-q-gender--other` (option «Другой») | ru | "another sex" next to «пол» |
| `personas-ru-newcomer-tpacket-supervisor-support-r5@1` | i-f9484211cf64 → `ss-q-gender--other` | ru | the same |

All five units are `translated`, provisional, and their current translation
in the flagged language is still the one the persona read (the decision's
`final` forms). The r2 flags are recorded in the phase-4 task file
(`Persona flags not routed by code`); the r5 flags in dq-024's `note`. Two
facts bear on them: the r2 to r5 probes (except the r4 Hebrew newcomer, redone
as @2) had the English text and the panel's reasons among their inputs, so
they are not known to be blind (phase-5 task file, `Remaining` 5); and the
r5 option «Другой» is the subject of dq-024, which waits for the owner with
the bilingual experts.

What changes for them: each such flag gets an answer from the reconciler,
recorded with the unit; a changed proposal goes to the panel as any
reconciliation does; whatever needs a person is shown with its queue entry;
and every driver report shows where each flag stands.

## Terms

- **Reconciler flag**: an entry of `flags` with `return_to: reconciler` in
  the latest stored version of a persona report.
- **What "acts on it" means here.** In this pipeline the reconciler (role
  6) compares the two translations of a unit against the English source,
  classifies every difference, proposes one version with its reason and an
  alternative, lists the open points for a native speaker, and reports
  source problems to the writer; it does not choose, and does not edit a
  translation in place (translation-reconciliation, `Comparing`, `Feedback
  to the source`, `Contract`). The panel chooses, provisionally
  (binding, "Choose a translation"; methodologist-panel; ADR-002, `Panel
  adjudication`). So acting on a flag is a **reconsideration**: the
  reconciler of that language reads the flagged unit again with the
  persona's restatement, and answers with a changed proposal, the current
  version kept with a reason, an escalation for a person, or feedback to
  the source. Only the panel (or a person) changes what the unit's
  translation is.
- **Relation to the English rework.** A writer flag changes the English
  text: a new version in `draft` without the old translations, reviewed and
  translated again in a later round (ADR-002, `Rework`). A reconciler flag
  concerns one language's translation; the English text and the other
  language do not change. When the reconciler finds the source at fault,
  that goes to the writer by the existing source-feedback path.

## In scope

- Every reconciler flag in the store, for items, questions and options, is
  carried once to a reconsideration by the reconciler of the report's
  language, unless one of the failure cases below holds it.
- The reconciler's answer to each flag, the panel's rating of a changed
  proposal, the persona probe of the panel's new choice, and how the
  answer is recorded with the unit.
- The failure paths: units not in the decision, stale flags, units with
  their writer or dropped, units under a person's decision, no
  reconciliation, replaced reports, repeated runs, the cap.
- Where each flag stands, in every driver report.
- The effort relation between the persona and the reconciler that the new
  route creates.
- The five flags of the real run (subject to open questions 2 and 5).

## Non-goals

- Choosing the Russian wording for «пол», «гендер» or the third option, or
  answering dq-024, dq-050, dq-052, dq-053 or dq-054. These belong to the
  owner and the bilingual experts.
- Applying the bilingual experts' `confirm` or `change` on agreed units,
  and replacing a stored person's choice (ADR-004, `What it does not do`).
- Ordering new independent translations (the T step) because of a flag.
  The reconciler may already propose new wording (`proposed_from: new`,
  `schemas/reconciliation@1.json`). Retranslation would be another line.
- Routing agents' `escalations` lists, or the panelists' points left for
  the expert; they stay shown only (ADR-004, `Answers to ADR-002's open
  questions`, 5).
- Redoing the persona probes of rounds 2 to 5 (phase-5 `Remaining` 5); only
  the interaction is asked here (open question 5).
- Changing the persona set, the probe, persona views or their blindness;
  probing translation choices (ADR-004, `What it does not do`).
- Changing how writer flags, review returns and reconcilers' source
  feedback reach the writers.
- Running the driver on the real run in `runs/supervisor-support/` as part
  of this line. Checks use a snapshot of it. The next real run is a later
  step, after the owner merges.

## Acceptance criteria

The cases of criteria 14–24 take precedence over criterion 1. "Reported"
means it appears in the driver's printed report on every run that finds
that state, not only on the run that made it.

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
2. Given that order, then it gives the reconciler the flagged unit's
   English source, both translations of it, the text the persona read (the
   form it read), and for each flag the persona, its reason and its quoted
   restatement, labeled simulated. It does not ask the reconciler to
   choose.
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
   packet, and the flagged unit in the other language, keep their
   translation, decision and status.
   Check: test: snapshot the unflagged units' stored files and the other
   language's files before; compare after the panel's new decision; no
   difference.
   Source: the request (a flag names one unit in one language);
   `item-pipeline.mjs` (a reconcile step per language).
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
   no unit the order did not carry, each answer being one of: a changed
   proposed version, with its reason and the classification of the
   differences; the current version kept, with a reason; an escalation for
   a person, with the question; feedback to the English source. Otherwise
   it is held with its cause, nothing of it is stored, and the run goes on.
   Check: test: an answer missing a flag, one naming an uncarried unit, and
   one with no reason are each held with a cause and not stored; each of
   the four valid kinds is stored. `--check <order>` gives the same
   verdict as the driver.
   Source: translation-reconciliation `Comparing`, `Feedback to the
   source`, `Escalate when`; ADR-002 `Rework` (`revise` / `keep`, by
   analogy); ADR-002 `Changes after the reviews` (held, not thrown;
   `--check` applies the same binding).
6. Given a stored answer with a changed proposal, then the unit's stored
   translation does not change on it; the three panelists of that language
   are each ordered alone, on their own models, to rate it, and their
   ratings are combined by code as today: agreement is a provisional
   decision, a split goes to a person with a queue entry.
   Check: test: after storing the answer, the unit's translation in that
   language is unchanged; three rating orders exist for that language; with
   three agreeing ratings a provisional decision is stored; with a split, a
   queue entry is written and the unit's translation stays.
   Source: binding, "Choose a translation" (panel, provisional);
   translation-reconciliation `Does not` ("choose the final version");
   methodologist-panel `Combining`; ADR-002 `Panel adjudication`.
7. Given any answer, then the earlier reconciliation, both translations,
   the earlier panel decision and the persona reports are unchanged in the
   store, and the stored answer names the persona report or reports it
   answers in its provenance.
   Check: test: the bytes of the earlier files are identical before and
   after; the new file's inputs name the reports.
   Source: translation-reconciliation `Does not` ("edit either translation
   in place"); kit pipeline-artifacts `Provenance` (named in human-gates
   `Rejection`); multilingual-equivalence `Documentation`.
8. Given an answer that keeps the current version, then (subject to open
   question 6) the flag is answered: the unit's translation, decision and
   status are unchanged, no panel step is ordered for it, and the report
   shows it as kept, with the reconciler's reason.
   Check: test.
   Source: ADR-002 `Rework` (`keep` answers a remark, by analogy).
9. Given an answer that escalates, then nothing changes for the unit, no
   further reconsideration is ordered for that flag, and every report
   shows the flag as waiting on a person, with the reconciler's question
   (and, subject to open question 8, its queue entry).
   Check: test: two driver runs after the answer; both reports show the
   flag waiting; no new reconciler order.
   Source: translation-reconciliation `Escalate when`; AGENTS.md rules 2
   and 4; ADR-004 (escalations are shown).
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
    version for the flagged unit, then the unit's translation in that
    language becomes that version, provisional, naming the decision it
    rests on and the flag or flags that led to it; the earlier translation
    stays readable in the store. **How the unit's status and version move
    waits for open question 1; what becomes of the earlier decision's
    waiting confirmation entry waits for open question 3.**
    Check: test, written once open questions 1 and 3 are answered.
    Source: multilingual-equivalence `Documentation` ("Keep with the unit
    ... pretest findings ... the final text"); binding `Panel calibration`
    (provisional); ADR-004 open question 3 (no correction of a translated
    unit is built).
12. Given the panel's new decision, then the personas of that language
    probe it as they probe every panel decision today, from a blind persona
    view.
    Check: test: persona orders exist for the new decision, each naming
    only its persona view.
    Source: `run.mjs` lines 1081–1112 (every `translation-decision@2` is
    probed); respondent-personas `The probe`; ADR-004 amendment ("Persona
    orders are blind by construction").
13. Given any file or report line made from a reconsideration or the panel
    decision that follows it, then it is marked provisional, and any text
    it quotes from a persona is labeled simulated.
    Check: test: every such stored file has `provisional: true`; every
    quoted restatement in the order, the answer and the report carries
    "simulated".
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
    has changed since the persona read it (a later decision or choice, or
    an earlier reconsideration on another flag), then no order is made for
    it, and it is reported as about a translation that is no longer
    current.
    Check: test: after a new panel decision changes the unit's version, an
    older report's flag on it is reported as not current and not routed.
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
    person has decided (the panel decision's queue entry is decided in the
    log, for example `confirm` or `change`, or the unit uses a person's
    choice), then no reconsideration is ordered, and the flag is reported
    for that person with the log id. No agent step changes a person's
    decision.
    Check: test: a log entry decides the decision's entry `confirm`; the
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
    flags count. (A flag already carried before its report was replaced:
    open question 5.)
    Check: test with `briefs/persona-redo.json` naming a report whose flag
    is not yet carried.
    Source: ADR-004 amendment (`Redoing a persona probe`: the new version
    is the one read); `rework.mjs` (only the latest version of each file is
    read).
22. Given a run after which no new agent output has arrived, when the
    driver runs again, then it writes no new order, stored file or queue
    entry for any reconciler flag, and its report lines for them are the
    same. A flag carried once is never carried again.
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
24. Given a unit and language that has had the maximum number of
    reconsiderations (the number is open question 4) and a new reconciler
    flag on it, then no further reconsideration is ordered; one queue entry
    for a person is written per unit and language, found again by its key
    on later runs, quoting the open flags; and the flag is reported with
    that entry.
    Check: test: reach the cap; one entry; a second run adds none.
    Source: ADR-002 and ADR-004 (rework caps: `MAX_REWORK_ROUNDS`,
    `run.mjs` line 47; cap entries found by `driver_key`); AGENTS.md rule 2.
25. Given the reconciler's output with another id, version or model than
    its order names, or more than one file, then it is held as any agent
    output is today.
    Check: test, as the existing order-binding tests, for the new step.
    Source: `run.mjs` `orderBinding`; ADR-002 `Changes after the reviews`.

### Reporting, effort, the gate

26. Given any store, then every driver report shows each reconciler flag in
    the store once, in exactly one state: carried (with its order),
    answered (changed, kept, escalated or source feedback), waiting on the
    panel, waiting on a person (with its queue id or log id), waiting on
    the writer, held (with its cause), at the cap (with its entry), or not
    current (criteria 15, 16, 21). None is listed any longer as an
    unrouted escalation.
    Check: test: one store with a flag in each state; each appears once,
    with its state.
    Source: the request; ADR-004 (remarks "shown, never dropped"); ADR-002
    (`Driver`: a waiting person decision is reported with its queue id).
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

### The real run

29. Given a snapshot of `runs/supervisor-support` and `decisions/` at
    e64215e in a temporary directory, as the existing snapshot tests do
    (`services/pipeline/service.test.mjs`), when the driver runs, then
    each of the five flags in the table under `Problem` appears in exactly
    one state of criterion 26, none is an unrouted escalation, and nothing
    under the real `runs/` or `decisions/` is written. **Which state each
    takes waits for open questions 2 and 5 (and 1 and 3 for what follows a
    changed proposal).**
    Check: snapshot test, its expected states filled in once those
    questions are answered.
    Source: the request; dq-024 `note`; phase-4 task file; the store files.
30. Given the snapshot of criterion 29, then whatever open question 2
    decides, nothing this line produces chooses between «пол» and
    «гендер» or a third option, and dq-024, dq-050, dq-052, dq-053 and
    dq-054 keep their status and answers; the only change the driver may
    make to them is one open question 2 or 8 allows.
    Check: snapshot test: those entries' fields other than any allowed
    append are byte-equal before and after; manual review of the diff of
    the snapshot's `decisions/queue.yaml`.
    Source: human-gates `The rule`; binding, "Choose a translation"; dq-024
    (owner, with the bilingual experts).

## Expected areas

A hint for splitting the work, not design:

- `services/pipeline/` (the driver, the remark and routing code, the item
  and question pipelines, panel combination) and its tests;
- `services/pipeline/briefs/` (the reconciler's order for a
  reconsideration);
- `schemas/` (see the notes below);
- `runs/supervisor-support/models.json` (the effort relation of criterion
  27);
- `docs/adr/` (a decision record or an amendment, for the owner);
- project skills `translation-reconciliation` (its input now includes
  persona flags) and, depending on open questions 1 and 7,
  `scale-domain-foundations` (`Item statuses`) and `methodologist-panel`.
  Changes to them are accepted by the owner, provisional use allowed
  (binding; dl-005); domain skills are also reviewed by the human
  methodologist at audit.
- `decisions/queue.yaml` only through the driver at run time, never by
  hand.

### Notes for the architect (not requirements)

- The behaviour needs a place for the reconciler's answer to flags.
  `reconciliation@1` has none, and its `additionalProperties: false`
  refuses one, so a new or changed schema is needed.
- Today a reconciliation is recognised by its pair of translations
  (`run.mjs` line 1014), a panel decision has a fixed id at version 1 per
  packet and language (lines 1023–1024), and its queue entry is found by a
  `driver_key` per packet and language. A second reconsideration of the
  same packet and language collides with all three.
- `rework.mjs` reads only the latest version of each file. A new version of
  a reconciliation would hide the earlier one's source feedback that no
  packet has carried yet.
- A new agent step needs a brief and a models entry (ADR-002,
  `Consequences`).
- No transition today changes a `translated` unit's translation
  (`item-pipeline.mjs` lines 263–273; the question pipeline likewise).

## Open questions

None of these is answered here. The kind of each is per human-gates; who
decides is per the binding, `Decisions and owners`.

| # | Question | Options and what each changes | Blocks criteria | Waiting for |
| --- | --- | --- | --- | --- |
| 1 | When the panel chooses a changed version for a `translated` unit after a reconsideration, what happens to the unit's status and current translation? (Same question as ADR-004 open question 3, for persons' choices.) | (a) It stays `translated`; a new version carries the new translation (a `translated -> translated` correction is added to the item statuses). Bundles and the catalog see a new version. (b) It returns to `reviewed` while that language is reconsidered and is translated again by the panel (`translated -> reviewed` is added). Both languages leave `translated` for that time. (c) It stays `translated` with the old translation; the new choice is stored and waits for the bilingual experts to apply it. Agents change nothing in the unit. | 11, 29 (and 12 under c) | Owner: the decision record, and the change to `scale-domain-foundations` `Item statuses` (a project skill; the owner accepts it, the human methodologist reviews it at audit). |
| 2 | A flag on a unit whose matter a person's queue entry holds open: the r5 «Другой» flags, while dq-024 waits for the owner with the bilingual experts on that option. | (a) Route as any flag: the reconciler may propose, for example «гендер», and the panel chooses provisionally. This may pre-empt or contradict dq-024. (b) Hold: not routed; shown with the entry (attached to it, or in the report only) until the persons answer; then routed if still current. (c) Route, but the answer only goes to the persons, as material for the entry; nothing in the store changes. Any rule also needs a test of which entries count. A panel decision's confirmation entry cannot count, since every translated unit has one (dq-053, dq-054). | 29 (r5), 30 | Owner, for the routing rule. The translation itself (the word and the third option) stays with the owner and the bilingual experts in dq-024. This line does not answer it. |
| 3 | When the panel decides again on a flagged unit, what becomes of the earlier decision's waiting confirmation entry (for the real run: dq-029, dq-030, dq-054)? | (a) A new entry for the new decision; the old entry is left as it is, and persons may confirm a version that is no longer current (the report says so). (b) The driver appends a note to the old entry naming the new decision and the units it changed (an appended field, like `attached_remarks`). (c) The old entry is marked superseded for those units. This is a format change, and code would change the meaning of a person's entry. | 11, 29 | Owner: the queue format and process. The entries themselves are owned by the bilingual experts with the owner. |
| 4 | The cap: how many reconsiderations per unit and language, and who owns the cap entry? | Number: 1, 2 (as `MAX_REWORK_ROUNDS`), or another. More rounds cost more orders and give more chances to settle without a person. Owner of the entry: "bilingual experts; owner" (a translation choice), or "owner; human methodologist" (as the rework caps). Under ADR-004's delegation scope, the first leaves a delegated answer waiting; the second lets one stand, provisional until the audit. | 24 | Owner. |
| 5 | The five existing flags come from probes not known to be blind (phase-5 `Remaining` 5). Route them, or redo the probes first? | (a) Route them as they stand. (b) Redo the probes first (`persona-redo.json`); only the redone reports' flags are routed, and the five may disappear or change. (c) Route now and redo later. Then it must also be settled what happens to a reconsideration already made on a flag whose report is replaced. | 21 (carried case), 29 | Owner ("if the owner wants it", phase-5 task file). |
| 6 | Does the reconciler's "keep" end a flag, or must the panel see it? | (a) It ends; the panel's decision stands. Cheapest, but one agent alone dismisses a simulated reader's misreading. (b) The panel rates the kept version, as it rates a proposal: three more orders per flag. (c) It ends, and is listed for the bilingual experts with the confirmation entry. | 8 | Owner. |
| 7 | Do the panelists who rate a changed proposal see the persona's flag? | (a) Yes, labeled simulated. They are better informed, and the panel's input list (methodologist-panel `Contract`) changes. (b) No: they rate the versions as today, and only the reconciler's reason may mention the flag. | 6 (content of the rating orders) | Owner (methodologist-panel is a project skill; the owner accepts it, the human methodologist reviews it at audit). |
| 8 | Does a reconciler's escalation on a flag open a queue entry? | (a) Yes, one per unit and language, for the bilingual experts with the owner. (b) No: it is shown, as agents' escalations are today (ADR-004). (c) It is appended to an existing entry that names the unit (the dq-024 case). | 9, 30 | Owner. |

**What can go ahead while the questions are open** (after the owner
approves this spec; the decision record, if the architect writes one, is
also the owner's): the architect's design and the building of criteria
1–7, 10, 12–28 except their dependent parts named below. These are routing,
the order, the answer's check, keep and escalation as far as they are
settled, source feedback, probes, labels, all failure paths except the
cap's number and owner, idempotence, reporting, effort and the gate. The
cap is built with its number and owner left to question 4.

**What waits:** criterion 11 and anything that moves a `translated` unit
(questions 1 and 3); criterion 8's final form (question 6); the content of
the panel's rating orders (question 7); whether an escalation opens an
entry (question 8); criterion 24's number and entry owner (question 4); the
expected states of criteria 29 and 30, that is, what the real run's five
flags do (questions 2 and 5). Nothing in this line may run on the real run
before questions 2 and 5 are answered.

## Versions

- 1 (2026-11-28): first version, draft, by the product role.
