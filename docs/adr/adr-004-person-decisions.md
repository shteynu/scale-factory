# ADR-004: The driver applies people's decisions

- **Status:** proposed, waiting for the owner (dq-046; binding, Decisions
  and owners: architecture records are the owner's, no provisional). Code built
  on it in branch `claude/phase-5-data-aaef82` is provisional.
- **Date:** 2026-11-26.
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
  `reopens` (a flow list) and `unit_choices` (a flow map: split unit's
  blind id -> `proposed`, `alternative`, `a` or `b`). Single-line values,
  plain or quoted; anything else is refused. The queue reader returns each
  entry's top-level fields.
- A queue entry's answer is **accepted** when the entry is `status:
  decided` with `decided_in: dl-N`, dl-N is in the log with `queue_entry`
  that entry, and either dl-N is decided by a role the entry's `owner`
  names, or dl-N is **delegated**: its `delegated_under` names a log entry
  decided by the owner that has `delegates_to`, and the entry's owner
  includes `owner`. Anything else is refused and held with its reason
  (`decision_not_accepted`).
- A delegated answer is accepted as such and marked everywhere it is used:
  files record `{ id, queue_entry, option, decided_by, delegated_under }`;
  report lines (`report.decisions`) carry `delegated_under`; a transition
  is performed in the delegate's name (`by.name` is `decided_by`), cites the
  log id, and its remarks say "Delegated decision ... not the owner's own
  judgement".
- **Provisional choices** are applied only where the binding allows one:
  a translation choice (token `proposed` on a translation-decision entry,
  the only token built). A provisional token on a rights or rework-cap
  entry is refused and held (`provisional_not_allowed`).

### The coordinator

- Two rules may share `from -> to` when their actors are of different
  kinds; the actor's kind selects the rule. A person rule lists who may
  perform it (`names`, default `[name]`).
- A person's transition needs a log entry decided by one of the rule's
  persons, or a delegated one (as above) where the rule's persons include
  `owner`; when the coordinator is given the queue, the entry must be
  decided in that log entry, and a delegated decision always needs it.

### Person transitions and what each answer does

- **Rework cap** (`<item>|rework-cap`, then `|rework-cap|2`, ...):
  `rework` raises the item's cap by one round; the item goes to its writer
  in a `rework-packet@2` whose item carries `person_decision` (log id,
  delegation, `basis`, which holds the guidance) with its open remarks.
  Remarks still open after the extra round get the next entry in the
  chain. `drop`: the item stays where it is, is not reworked, reviewed or
  translated, and is reported with the decision (like a rejected item).
  `accept` on a `reviewed` or `translated` item: it stays, its open remarks
  are not sent; on a `draft` item: **not built** (no person transition
  overrides a content review return), reported as such.
- **Rights** (the entry about rights that names the item, else
  `<item>|rights`, then `|rights|2`): `paraphrase` (or the driver's own
  `rework`) sends the item to its writer as a rewrite (a remark `from:
  rights` with the rights reason and the decision's basis), once per
  decision; a revision drops the old resemblance flag (the writer sets it
  again if the new text still resembles one); then review and the rights
  check run again on the new version. `independent` (or `keep`): the new
  person transition `draft -> reviewed` by the owner (also by delegation),
  whose guard needs an accepting content review and a rights check in the
  evidence. `drop`: as for a rework cap.
- **Translation choice for split units** (ADR-002 open questions 3 and 4):
  the person's `unit_choices`, else the entry's provisional `proposed` (the
  reconciliation's proposed forms), become a stored `translation-choice@1`
  per language and packet: per unit the token, the forms and `depends_on`
  plus the queue entry; the basis (the decision record, or the queue
  entry with its `provisional_basis`); `provisional: true` when
  provisional. The split units' items and questions then move
  `reviewed -> translated` as agreed units do, with the same check that the
  packet holds their current English text: by the new person rule
  (`bilingual experts`, or `owner`) citing the decision, or, when any
  choice used is provisional, by a new code rule, provisional. A token that
  names no version is refused and held.
- **Question remarks** (ADR-002 open question 5): remarks from the
  translation stage on a question or an option (reconcilers' source
  feedback, persona flags to the writer), and accepted decisions whose
  `reopens` names a question, go to `writer-q` in a
  `question-rework-packet@1` once the set's review has settled; step
  `rework-questions` answers with a new version of the set, which is
  reviewed as before. Capped like items (`MAX_REWORK_ROUNDS` packets per
  question, then `<question>|question-rework-cap`). Remarks no packet has
  carried stay in `report.escalations`.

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
- Decisions on question-rework caps, spec caps and question-round caps are
  not applied; they wait.
- It never decides whether a delegation covers a question: it checks the
  shape (delegated by the owner, entry owned by the owner among others),
  not the delegation's scope text.

## Consequences

- Easier: a decided entry in the log is applied by the next driver run,
  with no session choosing files; a delegated answer is visibly not the
  owner's in every file and report line.
- Harder: the log and queue formats are inputs of code; a change to their
  shape needs this reader to change with it.
- Must be maintained: the option vocabularies per entry kind (rework cap:
  drop, rework, accept; rights: independent/keep, paraphrase/rework, drop).

## Open questions

1. The delegation's text says it covers questions "whose owner is the
   project owner alone", while this code (as the build decision describes)
   accepts a delegated answer on any entry whose owner includes the owner
   (for example `owner; human methodologist`, `owner, with the bilingual
   experts`). Which reading holds is the owner's.
2. Rights questions are the owner's with no provisional choice; a
   delegated answer to one is accepted here as a decided answer. Whether
   rights questions are within the delegation is the owner's.
3. Should a person's later choice replace a provisional choice on units
   already translated (a `translated -> translated` correction, or a return
   to `reviewed`)?
4. Should `accept` at a rework cap have a person transition
   `draft -> reviewed` that overrides a content review?
5. Should a unit's `depends_on` name the queue entry of its choice (a
   change to the translation, item and question schemas)?
