# ADR-002: The service - one driver, rework, questions, panel adjudication, the E9 interface

- **Status:** accepted by the owner, 2026-11-26 (dl-035, dq-023), as the
  record stood; ADR-004 (proposed, dq-046) is new and not covered.
- **Date:** 2026-11-26.
- **Builds on:** ADR-001 (proposed, dq-013): files with an envelope,
  schemas in `schemas/`, the coordinator as code.
- **Skills:** orchestration (E6), architecture-decisions (E1),
  implementation (E2), qa-testing (E4), gate-management (E8),
  retrieval-corpus (E9); item-writing, item-review, methodologist-panel,
  item-translation, translation-reconciliation (domain).

## Context

The skills plan, section 9, phase 4, ends when the coordinator carries an
item from specification to `translated` with no manual steps except
people's decisions, and search goes through the E9 interface. Phases 2 and
3 needed four things done by hand (phase-3 task file, Remaining 2 and 3;
phase-3 hand-over):

1. Items returned by the reviewer (7), by a persona probe (1) and by the
   reconcilers' source feedback (5) had no way back to their writer;
   item-writing, `Rework`, and the item statuses (`any before verified ->
   draft`) say they go back for a new version.
2. The screening question (has an immediate supervisor), the supervisor's
   role and the supervisor's gender (dq-007) had no English source text,
   and the instruction was drafted by the coordinator; none had a writer or
   a review, and none was translated.
3. Every step was a separate `pilot-run.mjs` command chosen by a session.
4. One panel instance chose each language's translation (dq-021); the
   binding gives the choice to the panel with the cross-cultural panelist,
   and methodologist-panel has every panelist rate alone, combined by the
   coordinator, a split going to a person.

Also, code reached the corpus by importing the stub directly; the owner's
search could not be swapped in without editing callers.

## Options

1. **A driver that derives the next steps from the store; agents stay
   outside it.** Each run of the driver performs every code step whose
   inputs are stored, stores every agent output that exists for a ready
   agent step, and writes an order (brief, model, inputs, output path) for
   each agent step still missing. A session dispatches the orders to
   subagents and runs the driver again. Cost: the session still starts the
   agents; the driver must recognize phase-2/3 state that was produced
   before it existed.
2. **A driver that calls a model API itself.** Fully unattended. Cost: API
   keys and spending in code, a dependency, and no subagent sandbox; the
   owner has not granted either.
3. **Keep per-step commands and document the order.** No new code. Cost:
   the order of steps is decided by a session at run time, which is what
   orchestration forbids.

## Decision

Option 1.

### Driver (`services/pipeline/run.mjs`)

- `node services/pipeline/run.mjs <construct>` reads the store
  (`runs/<construct>/store/`) and loops until nothing more can be done
  without an agent or a person. It never chooses an option a person owns:
  a waiting person decision is reported with its queue id.
- Agent outputs are read from `runs/<construct>/agent-output/<order>.json`
  and pass through the coordinator's step contract as before. Orders are
  written to `runs/<construct>/orders/<order>.md`, rendered from the
  templates in `services/pipeline/briefs/`; a placeholder left unfilled is
  an error.
- The model for each role comes from `runs/<construct>/models.json` (dq-009,
  provisional) and is written into the order; the driver refuses an
  assignment that gives two independent roles of one comparison the same
  model where the file says they must differ. The same file gives each role
  an effort level (dq-044, dl-008), written into the order next to the
  model; the driver refuses a level the client does not offer, or an
  `effort_not_below` pair whose first role runs at lower effort.
- State is recognized by content, not by command history: a translation of
  packet P by translator a in Hebrew is done when the store holds one.

### Rework

- Remarks for an item are collected by code from the files that rated its
  current English text: a review rating with verdict `return`, a persona
  flag with `return_to: writer`, a reconciliation's `source_feedback`. A
  remark is open until a rework packet has carried it to the writer.
  `reject` is not a remark (dq-014); rights questions are the owner's
  (dq-018), not a writer's.
- The coordinator writes `rework-packet@1` per writer, with that writer's
  items only (item-writing, Independence); step `rework-items-<w>` (the
  writer of the items) returns `item-rework@1`: per item `revise` (new
  text) or `keep` (with a note why the remark is wrong).
- `revise` makes a new version in `draft` (from any status before
  `verified`: the existing return transitions, plus `draft -> draft`),
  without the old translations; `keep` on a `draft` item makes a new
  version with the same text so it is reviewed again; `keep` on a
  `reviewed` or `translated` item changes nothing but answers the remark.
  A return is guarded: the evidence must hold the writer's rework of that
  version.
- Reworked items go into a review packet of their own round
  (`packet-<construct>-r<n>`, inputs = item versions), then review, rights
  check and `draft -> reviewed` as before.

### Questions besides the items

- A new unit `question@1` (statuses as items) for the instruction, the
  screening question, the supervisor-role question, the
  supervisor-gender question and the time with the supervisor
  (`referent-tenure`, added when the question review found that the
  specification's under-four-weeks flag had no question), with answer
  options and routing. Pipeline
  `question-pipeline.1`: `write-questions` (a writer, from the approved
  specification, `question-set@1`), `review-questions` (the reviewer,
  `review@1` with the set as its packet), `revise-questions` after a
  return, `draft -> reviewed` by code when every question is accepted,
  `reviewed -> translated` by the panel, provisionally.
- Questions and their options are translated in a TRAPD round of their
  own: `translation-packet@2` adds unit kinds `question` and `option` (an
  option names its question in `of`). Translation steps accept packet @1
  and @2 (consumer first).

### Panel adjudication

- Steps `rate-translation-<lang>-<panelist>` for the three panelists of the
  spec pipeline, each alone, each on its own model, each choosing per unit
  one of the reconciliation's `proposed` or `alternative` or translator
  `a` or `b`, or `none` (`translation-rating@1`). Panelists choose among
  versions; they do not write new wording.
- The coordinator combines them (`translation-decision@2`): a unit whose
  three choices resolve to the same forms is decided, provisionally; any
  other unit is split and its items or questions wait in `reviewed`, with a
  queue entry for a person. `reviewed -> translated` accepts decision @1
  (phase-3 files stay valid) and @2.
- The single-instance `adjudicate-<lang>` steps leave the definition; the
  files they produced stay on record (dq-021).

### E9 interface

- `services/retrieval/interface.mjs` is the only way code reaches the
  corpus; it chooses the implementation (`stub` or a module exporting
  `createRetrieval({ dir })`), checks every response against the contract,
  and exports the shared normalizer. Contract tests in
  `services/retrieval/contract.mjs` run against any implementation. The
  gate `scripts/check-boundaries.mjs` refuses imports of the stub from
  anywhere else.

## Consequences

- Easier: a new session continues a run with one command; a returned item
  comes back without a person or session choosing which files to read; the
  owner's search is swapped in by one environment variable and checked by
  the contract tests.
- Harder: the driver must stay in step with every pipeline definition; a
  new step needs a template and a model entry.
- Must be maintained: the brief templates as part of the code; the
  recognition of earlier rounds' files.
- Would make this wrong: the owner granting API access for unattended
  model calls (option 2 becomes cheaper than dispatching subagents); a
  panel split rate so high that translation waits on people for most
  units (then the combination rule needs another round, which is a panel
  question, not a code one).

## Open questions

1. `keep` on a translated item answers the remark without a new version;
   the item statuses table says a return goes to `draft`. Here the return
   happens only when the writer changes the text.
2. Ingestion of the contract-test fixture assumes the `corpus/` layout;
   the owner's implementation may need its own loader (E9 open question 3).
3. A split unit has no provisional choice: methodologist-panel says a
   split goes to a person. The binding allows a provisional choice of a
   translation; whether a majority that includes the cross-cultural
   panelist may stand provisionally is the owner's question.
4. (dq-027) A person's choice on a split or a confirmation is recorded in
   the decision log, but no step applies it to the store yet: there is no
   schema or transition for a person's translation choice. The units wait
   in `reviewed` (split) or stay `translated`, provisional (confirmed).
5. (dq-027) Remarks from the translation stage on a question or an option, persona
   flags that return to the reconciler, and agents' `escalations` lists are
   shown in every driver report (`escalations`) but routed by no code; a
   session or a person acts on them.
6. The interface wrapper (`conform`) is synchronous: an implementation
   whose operations return promises fails the contract. The evaluations
   run on the stub, where their baselines were recorded; a swap records
   them again.

## Changes after the reviews (E3, E4)

- A translation decision moves a unit only if its packet holds the unit's
  current English text (and its options'); a unit revised after its packet
  is translated in a later round.
- A writer's rework applies to a later version of the item while its text
  is the one the packet listed; otherwise it is reported (`held`) as not
  applied, in every run.
- Agents read blind views of review and translation packets (no
  provenance).
- An agent's file must have the id, version and model its order names, and
  may not reuse a stored id or id@version; otherwise it is held and logged.
- Every panel decision, split or not, every specification outcome that
  goes to a person, and every run-budget cap has a queue entry, found
  again by its `driver_key`.
- A failed rights check is held, not thrown; failures stay in the report
  for the whole run; the driver converges in one pass when nothing is new.
- A question returns to draft only on a newer set by its own writer; a
  split or rejected specification needs a queue entry.
- After the second review: the analyst's orders name `spec-<construct>`;
  an order takes exactly one file; one rework-cap entry per item; persona
  orders read the blind view; the review step requires every packet item
  rated; every draft item that is not pending is reported with its queue
  entry; every specification decision is queued.
- After the third review: an output that is no file (an empty array,
  `null`) is held or left to the step contract, never thrown; `--check`
  applies the same order binding as the driver; a held file is logged once
  per cause; a draft item that a rework packet carries to its writer is not
  reported while the rework is pending, and a returned item that no rework
  moved is held, not reported as rejected; a rejected item is reported
  under the queue entry keyed `rejected-items` (dq-014 here), a rights doubt
  under an entry about rights that names the item as a whole id, else an
  entry of its own; a specification decision's confirmation entry is
  written before the decision is stored, and a revise at the round cap gets
  only the run-budget entry.
