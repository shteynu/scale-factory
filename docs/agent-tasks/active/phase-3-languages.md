# Phase 3 (languages and personas): the reviewed items in Hebrew and Russian

## Metadata

- Branch: phase-3-languages (cut from phase-2-pilot at 55c3f79)
- Base branch: phase-2-pilot, then main once dq-013 is decided
- Base commit: 55c3f79
- Current HEAD: the commit that adds this file
- Status: in progress
- Last updated: 2026-11-26
- Last agent/tool: Claude Code (desktop app), phase-2/3 worker session

## Objective

Skills plan, section 9, phase 3: the same items in Hebrew and Russian, a
persona report, and the bilingual experts' assessment (a person's task,
queued). Skills U7 (multilingual-equivalence), U8 (persona-simulation), D7
(item-translation), D8 (translation-reconciliation), D9
(respondent-personas).

## User-visible outcome

- The 19 reviewed supervisor-support items, their instruction, the five
  anchors and the not-needed option in Hebrew and Russian: two independent
  translations per language, a reconciliation per language, the panel's
  provisional choice, items moved to `translated` (provisional).
- A persona report per language, labeled simulated.
- A queue entry for the bilingual experts' assessment.

## Scope

TRAPD steps T, R, A (provisional) and P as a persona filter; the
coordinator's guard on `reviewed -> translated`; schemas for the new files.

## Non-goals

- Cognitive interviews with people (a person's task); the 21 items held in
  draft (dq-018, rework); the real search.

## Acceptance criteria

- Every translation, reconciliation, decision and persona file passes the
  coordinator's schema and content checks.
- `reviewed -> translated` refuses an item without a panel decision on both
  languages in the evidence.
- Every Hebrew unit that depends on the gender strategy names dq-007; the
  Russian address names dq-008; nothing is presented as verified.

## Decisions made

- dl-002, dl-004 (autonomy; push every branch).

## Assumptions

- dq-007 provisional (this phase): see the queue entry.
- dq-008 provisional: Russian `вы`.
- dq-009: models for this phase recorded in the queue entry.
- The English instruction text is drafted by the coordinator from the
  specification (time_frame, population, response_type); no writer or
  reviewer has seen it. It is translated with the items and tested by the
  personas, and is provisional.

## Completed

Nothing yet.

## In progress

- Task file, dq-007 provisional choice.

## Remaining

1. Schemas and coordinator steps: translation packet, translation,
   reconciliation, translation decision, persona report; guard on
   `reviewed -> translated`.
2. Two translators per language (different models), blind to each other.
3. Reconciliation per language; panel choice (provisional); transition.
4. Persona report per language.
5. Queue entry for the bilingual experts; phase check; close-out.

## Changed files

- New: this file.

## Verification evidence

### Passed

None yet.

### Failed

None.

### Blocked or not run

None.

### Environment

macOS, Node 22.23.3, zsh.

## Failed approaches

None yet.

## Known risks

- Agents translate and adjudicate; no native speaker has read anything until
  the bilingual experts' assessment.

## Approval gates

- dq-013 before merging.

## Questions requiring an owner decision

- dq-007 (provisional here), dq-008, dq-018 to dq-020 from phase 2.

## Next concrete step

Schemas and coordinator steps for translation (Remaining 1).
