# ADR-004: The driver applies people's decisions

- **Status:** proposed, waiting for the owner (dq-046; binding, Decisions
  and owners: architecture records are the owner's, no provisional). Code built
  on it in branch `claude/phase-5-data-aaef82` is provisional.
- **Date:** 2026-11-26; amended 2026-11-27 (section "Amendment of 2026-11-27",
  after the owner's «Да, исправь» on four findings of the phase-5 run and the
  review `docs/reviews/phase-5-fixes-review.md`), still proposed.
- **Builds on:** ADR-001 (accepted, dq-013): files with an envelope, the
  coordinator as code; ADR-002 (accepted, dq-023): the driver, the queue entries it
  keeps by `driver_key`, rework, the panel's translation decision.
- **Answers:** ADR-002 open questions 3, 4 and 5. Built on the queue entry
  dq-027, option `build`, which is a delegated decision (decided by the
  coordinating session under the owner's delegation), not the owner's own.
- **Skills:** human-gates (U4), orchestration (E6), architecture-decisions
  (E1), implementation (E2), qa-testing (E4); item-writing,
  methodologist-panel, item-translation, scale-ip-guard (domain).

## Context

The driver queued every decision a person must make (ADR-002), but no code
applied an answer: a decided queue entry changed nothing in the store. In
the supervisor-support run, after the owner's delegation, these waited:

- four rework caps decided `rework` (dq-025, dq-028, dq-031, dq-032);
- a rights question decided `paraphrase` for three items (dq-018);
- a decision that reopens the supervisor-gender question (dq-024);
- three panel splits with the provisional choice `proposed` recorded in
  the queue (dq-029, dq-030, dq-033), still waiting for the bilingual
  experts;
- remarks from the translation stage on questions and options, shown in
  every report and routed by no code (ADR-002, open question 5).

Most of these answers are delegated: the owner allowed the coordinating
session to answer some queue questions in the owner's place, recorded in the
log with `delegated_under` and never as the owner's own judgement.

## Options

1. **The driver reads the decision log and queue and applies an accepted
   answer through transitions and files**, the way it applies agents'
   outputs: by content, idempotent, every change naming the decision.
   Cost: the log format becomes an input of code; the coordinator's person
   check must know delegation.
2. **A person (or session) runs a separate command per decision.** Cost:
   which files change is chosen at run time, which orchestration forbids,
   and nothing stops the same decision being applied twice or differently.
3. **Keep the answers in the log only and continue by hand.** Cost: the
   phase-4 check ("no manual steps except people's decisions") is not met;
   the run waits on sessions, not on people.

## Decision

Option 1.

### Accepting a decision (`services/pipeline/decisions.mjs`)

- The log reader also reads `delegated_under`, `delegates_to`, `basis`,
  `decided_at`, `supersedes`, `provisional`, `audit`, `reopens` (a flow
  list) and `unit_choices` (a flow map: split unit's blind id ->
  `proposed`, `alternative`, `a` or `b`). Single-line values, plain or
  quoted; a folded or block value, or a read field left empty with its
  value below, is refused. The driver reads the log leniently: an entry it
  cannot read is held by name (`unreadable`) and the run goes on; other
  readers still refuse the whole file. The queue reader returns each
  entry's top-level fields.
- A queue entry's answer is **accepted** when the entry is `status:
  decided` with `decided_in: dl-N`, dl-N is in the log with `queue_entry`
  that entry, and either:
  - dl-N names no delegation and is decided by a role the entry's `owner`
    names (compared exactly); or
  - dl-N is **delegated** (`delegated_under`, which always makes it
    delegated, whatever `decided_by` says), and: the delegation is a log
    entry decided by the owner with `delegates_to`; dl-N is decided by that
    delegate (`decided_by` starts with `delegates_to` and names the
    delegation); dl-N is not dated before it; and the entry is in the
    delegation's **scope**.
  Anything else is refused and held with its reason
  (`decision_not_accepted`).
- **Scope** (one function, `delegationScope`, after the coordinating
  session's ruling on the review of dq-027): the entry's owner is the
  owner alone, or the owner with the human methodologist as the only
  co-owner (`owner; human methodologist`, `... at audit`: the methodologist
  acts only at calibration and the audit at the end). Any other co-owner
  (the bilingual experts, for example), and any owner field with
  parentheses (which may hide one), leaves the entry waiting: "waiting:
  delegated answer on a co-owned entry; needs the owner's own answer or a
  scope ruling". On an entry the methodologist co-owns, the applied
  decision stays **provisional**, marked "methodologist's confirmation at
  audit: not yet" (`provisional`, `audit`) in every file and report line
  made from it; so does a log entry that says `audit: not yet`.
- A log entry that `supersedes` another stands only when the old entry is
  in the log, answers the same queue entry, and was not decided with more
  authority (a delegated answer does not narrow or cancel a person's own
  decision), and when the new entry is itself accepted (its queue entry is
  decided in it or in a valid successor; with no queue entry, it is the
  owner's own decision). Then it is the same decision for what was already
  carried (`lineage`), and the old entry reopens nothing. A supersede that
  does not stand is held (`supersede_not_accepted`) and changes nothing.
- A delegated answer is accepted as such and marked everywhere it is used:
  files record `{ id, queue_entry, option, decided_by, delegated_under }`
  (plus `provisional`, `audit`); report lines (`report.decisions`) carry
  `delegated_under`; a transition is performed in the delegate's name
  (`by.name` is `decided_by`), cites the log id, and its remarks say
  "Delegated decision ... not the owner's own judgement".
- **Provisional choices** are applied only where the binding allows one:
  a translation choice ("Choose a translation - panel; bilingual experts
  confirm - provisional allowed: yes"; token `proposed` on a
  translation-decision entry, the only token built), on an entry that is
  `waiting`. It rests on that allowance, not on the delegated-answer scope:
  the scope function is not asked, so it stands on the experts' entries.
  Who set it is checked in a fixed form (`provisionalAuthority`): the
  entry's `provisional_by: dl-N`, else the first `dl-N` of its
  `provisional_basis`, must be the owner's delegation (decided by the
  owner, with `delegates_to`); else it is held
  (`provisional_without_authority`). A provisional token on a rights
  or rework-cap entry is refused and held (`provisional_not_allowed`).

### The coordinator

- Two rules may share `from -> to` when their actors are of different
  kinds; the actor's kind selects the rule. A person rule lists who may
  perform it (`names`, default `[name]`).
- A person's transition needs a log entry decided by one of the rule's
  persons, or a delegated one (as above) where the rule's persons include
  `owner` and the rule opts in to delegated answers (`by.delegable:
  true`); when the coordinator is given the queue, the entry must be
  decided in that log entry, and a delegated decision always needs it,
  within the delegation's scope. No rule opts in: the answers a delegate
  may give here (a rework-cap answer, a rights `paraphrase` or `drop`)
  perform no person transition, and a delegated `unit_choices`, the only
  delegated input the choosers' rule could take, is refused. The owner's
  later transitions (`translated -> interviewed`, `-> in_pilot`,
  `-> verified`) and the rights clearance stay the owner's own. A
  transition on a decision that waits for the audit is provisional and its
  remarks say so.

### Person transitions and what each answer does

- **Rework cap** (`<item>|rework-cap`, then `|rework-cap|2`, ...):
  `rework` gives the item one more round; the item goes to its writer
  in a `rework-packet@2` whose item carries `person_decision` (log id,
  delegation, `basis`, which holds the guidance) with its open remarks.
  The round counts as given once a packet carried the decision (or one it
  supersedes), whatever the writer answers (a `keep` on a translated item
  adds no rework note); while that packet is unanswered nothing more goes
  to the writer. Remarks still open after it get the next entry in the
  chain. `drop`: the item stays where it is and is never reworked,
  reviewed, packeted for translation or moved again (not by the panel's
  decision, nor by a choice), and is reported with the decision (like a
  rejected item).
  `accept` on a `reviewed` or `translated` item: it stays, its open remarks
  are not sent; on a `draft` item: **not built** (no person transition
  overrides a content review return), reported as such.
- **Rights** (the entry about rights that names the item, else
  `<item>|rights`, then `|rights|2`): `paraphrase` (or the driver's own
  `rework`) sends the item to its writer as a rewrite (a remark `from:
  rights` with the rights reason and the decision's basis), once per
  decision; a revision drops the old resemblance flag (the writer sets it
  again if the new text still resembles one) and records `rights_history`
  with the mark "rewritten after the rights question ... the new text
  passed only the automated check, not the owner"; the mark is in the
  report and the catalog entry (`rights_marks`), and the catalog keeps the
  rights entry among its open decisions. Then review and the rights check
  run again on the new version. `independent` (or `keep`): the new person
  transition `draft -> reviewed`, by the owner's own decision only
  (`decided_by: owner`); a delegated `independent` is held
  (`delegated_rights_clearance`). A delegated answer may only keep the item
  out (`paraphrase`, `rework`, `drop`). Every applied rights decision has a
  report line on every run, built from the store. `drop`: as for a rework
  cap.
- **Translation choice for split units** (ADR-002 open questions 3 and 4):
  the person's `unit_choices`, else the entry's provisional `proposed` (the
  reconciliation's proposed forms), become a stored `translation-choice@1`
  per language and packet: per unit the token, the forms and `depends_on`
  plus the queue entry, and `panel_otherwise`, the panelists whose own
  choice names other forms (the reconciler's version can stand over the
  cross-cultural panelist; the file and the report line say who chose
  otherwise); the basis (the decision record, or the queue entry with its
  `provisional_basis` and `authority`); `provisional: true` when
  provisional. A delegated answer is never applied here (the entries are
  the bilingual experts'): it is held (`decision_not_accepted`, or
  `delegated_not_allowed` on an entry the owner holds alone). A unit whose
  source an unanswered rework packet holds waits for the answer. The split
  units' items and questions then move
  `reviewed -> translated` as agreed units do, with the same check that the
  packet holds their current English text: by the new person rule
  (`bilingual experts`, or `owner`) citing the decision, or, when any
  choice used is provisional, by a new code rule, provisional. A token that
  names no version is refused and held.
- **Question remarks** (ADR-002 open question 5): remarks from the
  translation stage on a question or an option (reconcilers' source
  feedback, persona flags to the writer), and accepted decisions whose
  `reopens` names a question, go to `writer-q` in a
  `question-rework-packet@1` once the set's review has settled (a
  decision whose queue entry waits, for example with only a provisional
  choice named, reopens nothing and is noted, not routed); step
  `rework-questions` answers with a new version of the set, which is
  reviewed as before. Capped like items (`MAX_REWORK_ROUNDS` packets per
  question, then `<question>|question-rework-cap`, decided as in the
  amendment below). Remarks no packet has carried stay in
  `report.escalations`, and at the cap are also attached to the cap entry.

### Answers to ADR-002's open questions

3. A split unit gets a provisional choice only through the queue entry's
   `provisional_choice` (here `proposed`, set under the owner's delegation),
   never by a panel majority computed in code: whether a majority with the
   cross-cultural panelist may stand provisionally remains the owner's
   question; this record does not answer it.
4. A person's choice is the log entry's `unit_choices`, stored as
   `translation-choice@1` and applied by the person transition above. A
   person's confirmation of agreed units (`confirm`) changes nothing in the
   store yet (see below).
5. Question remarks and reopening decisions are routed to the question
   writer by code, as above. Persona flags that return to the reconciler,
   and agents' `escalations` lists, are still only shown.

## What it does not do

- It does not apply a person's answer that arrives after a provisional
  choice was stored: re-applying over a stored choice (and to units already
  `translated`) is not built; it is held (`not_built`).
- `confirm` on agreed units and `change` of agreed units are not applied;
  the units stay `translated`, provisional.
- `accept` on a draft item at its rework cap is not built.
- A unit's `translations.<lang>.depends_on` keeps the translation schema's
  list (dq-007, dq-008); the queue entry of a choice is in the choice file
  (`depends_on`, `queue_entry`), which the unit names as its `decision`.
- Choices are not probed by the personas (only the panel's decision@2 is).
- Decisions on spec caps and question-round caps are not applied; they
  wait. (Question-rework caps are applied since the amendment below.)
- It never decides whether a delegation covers a question beyond the
  scope rule above (`delegationScope`); a wider or narrower scope is a
  ruling that changes that one function.
- A person's `unit_choices` that covers only some split units leaves the
  rest `left` in the choice file; a later answer for them is held
  (`not_built`), like any later answer over a stored choice.
- One transition cites one decision: when the two languages of a unit are
  chosen in two log entries, the transition cites the first and names the
  other in its remarks; a choice in one language and a provisional one in
  the other move the unit by the provisional code rule.

## Amendment of 2026-11-27

Four findings of the phase-5 run, fixed on the owner's «Да, исправь», and the
review of the fixes (`docs/reviews/phase-5-fixes-review.md`, claude-fable-5-2).
Proposed with the rest of this record (dq-046); the code is provisional.

- **Question-rework caps are decided.** A question's cap is a chain of
  entries, `<question>|question-rework-cap`, then `…|2`, … (owner, with
  the human methodologist; a delegated answer is accepted as for the item
  cap, provisional until the audit; a provisional token is held). `rework`
  gives one more round, carried to `writer-q` with the decision. `accept`
  keeps the question as it stands and overrides the remarks attached to
  its entry when it was decided, and only those: a remark that comes later
  opens the next entry of the chain. Any other option is held
  (`unknown_option`).
- **A person's reopening is outside the run budget.** An accepted decision
  whose `reopens` names a question goes to `writer-q` whatever the cap
  says (also after an `accept`); the cap limits the rounds the pipeline
  asks for, not a person's.
- **`attached_remarks` on a cap entry.** While a question waits at its
  cap, the driver appends each open remark to the entry, once, as
  `    - {ref: "<file@version|unit>", from: <source>, file: <path>, text: "<text>"}`
  under `  attached_remarks:`, so that the person deciding the entry sees
  the remarks that came after it was opened. A new field of the queue
  format (human-gates' decision record has no such field); the driver only
  appends it. Attached lines are not withdrawn when their report is redone
  or the text changes (an open limit, recorded in the review).
- **A unit with its writer is not moved on** (review of dq-027, minor 7):
  an item in a rework packet with no answer, or a question in a
  question-rework packet whose set has no next version, is not moved to
  `translated` by the panel's decisions or by a choice until its writer
  answers. Only a packet that holds the unit's current version holds it
  back. The step is keyed by what it holds (`|held:<ids>`), so the same
  decisions are applied after the answer.
- **Persona orders are blind by construction.** A persona reads a *persona
  view* the driver writes to `runs/<construct>/orders/persona-views/`
  (persona views only): for each decided unit its id, kind, `of`,
  `offers_not_needed`, one form (the persona's own, then `*/<s>`, then
  `<r>/*`, then `*/*`; a unit with none of these holds the order) and its
  chosen text; the chosen instruction as context when the packet does not
  hold it (from a decision on its current English text). Never the English
  source, a note, an author's label, or a panelist's or reconciler's
  reason. The order names neither its inputs nor the decision: the
  envelope it gives leaves out `inputs` and `content.decision`, which the
  driver fills in when it stores the file (`fills` in the order's JSON;
  `--check` fills them in the same way), and it writes no view of the
  packet. This supersedes ADR-002's "persona orders read the blind view".
  The limit: an agent with access to the repository can still find any
  file by its name, and nothing detects that it did; the order and the
  brief name none, and the brief forbids it.
- **A persona report is checked** against its order (`probeCheck`): its
  `content.decision` is the decision among the inputs, its persona is the
  step's, it probes each decided unit once and nothing else, and flags
  only those units; a redo is about the same decision and persona.
- **Redoing a persona probe.** `runs/<construct>/briefs/persona-redo.json`
  lists reports to redo, `{"redo": [{"report": "<id>@<version>", "reason":
  "…"}]}`, written by a session for a probe that is known to be unsound
  (here: `personas-he-newcomer-tpacket-supervisor-support-r4@1` read the
  panel's reasons and the English text). The driver orders the next
  version of each, with the report it replaces among the inputs (so the
  step's key differs); the new version is then the one the remark index
  reads. An entry that is malformed or names no stored report is held by
  name.

## Consequences

- Easier: a decided entry in the log is applied by the next driver run,
  with no session choosing files; a delegated answer is visibly not the
  owner's in every file and report line.
- Harder: the log and queue formats are inputs of code; a change to their
  shape needs this reader to change with it.
- Must be maintained: the option vocabularies per entry kind (rework cap:
  drop, rework, accept; rights: independent/keep, paraphrase/rework, drop).

## Open questions

1. The scope of the delegation over co-owned entries is now a ruling of
   the coordinating session (owner alone, or with the human methodologist,
   provisional until the audit); whether the owner confirms that ruling is
   the owner's.
2. Rights questions take a delegated answer only in the direction that
   keeps an item out (`paraphrase`, `drop`); a rewrite stays marked until
   the owner looks at it. Whether the owner wants to confirm such rewrites
   one by one is the owner's.
3. Should a person's later choice replace a provisional choice on units
   already translated (a `translated -> translated` correction, or a return
   to `reviewed`)?
4. Should `accept` at a rework cap have a person transition
   `draft -> reviewed` that overrides a content review?
5. Should a unit's `depends_on` name the queue entry of its choice (a
   change to the translation, item and question schemas)?
6. Should the provisional `proposed` stand on units where the
   cross-cultural panelist chose otherwise (methodologist-panel: "Split:
   no decision")? It is applied, shown per unit (`panel_otherwise`), and
   waits for the bilingual experts.
7. No path clears a rights mark: nothing records that the owner looked at
   a rewritten text, so the item and its catalog entry keep the mark and
   the rights entry stays among the open decisions. Should the owner's
   confirmation be a decision the driver reads?
