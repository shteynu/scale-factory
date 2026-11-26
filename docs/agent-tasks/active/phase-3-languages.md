# Phase 3 (languages and personas): the reviewed items in Hebrew and Russian

## Metadata

- Branch: phase-3-languages (cut from phase-2-pilot at 55c3f79)
- Base branch: phase-2-pilot, then main once dq-013 is decided
- Base commit: 55c3f79
- Current HEAD: the phase-3 close-out commit
- Status: phase check met, provisionally (section 9: the same 19 items in Hebrew and Russian, translated and provisional; persona report, simulated; bilingual experts' assessment queued, dq-021). Owner- and person-gated items remain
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

- dq-007 provisional choice: versions on two axes (respondent where a form
  agrees with the reader, avoided where possible; supervisor gender asked
  once). Every gendered unit names dq-007 (code check).
- Schemas `translation-packet@1`, `translation@1`, `reconciliation@1`,
  `translation-decision@1` (provisional const), `persona-report@1`
  (simulated const); item@1 gains optional `translations`.
- `services/pipeline/translation.mjs`: forms sets, depends_on checks
  (gendered -> dq-007; Russian вы -> dq-008), exact unit coverage against
  the packet, the translation packet (blind ids, plus instruction, five
  anchors and not-needed option), `applyTranslations`. Guard on
  `reviewed -> translated`: a panel decision holding the item in he and ru.
  Steps translate-<lang>-<a|b>, reconcile-<lang>, adjudicate-<lang>,
  probe-<lang>-<persona>; steps may require content values (`content`).
  `check-file.mjs` lets an agent run the coordinator's checks.
- `pilot-run.mjs`: translationPacket, translate, reconcile, adjudicate,
  probe, translationKey. Packet `tpacket-supervisor-support@1`: 26 units
  (19 items, instruction, 5 anchors, not-needed).
- The dry run's stub move to `translated` now goes through stub decisions.
- Translations (T): he-a fable, he-b sonnet, ru-a fable, ru-b sonnet; 26
  units each, all pass the coordinator's checks; stored through
  translate-<lang>-<t>. All four give the instruction and the 19 items
  `*/m` + `*/f` (supervisor gender, dq-007) and no respondent-gendered form.
  Points for the reconcilers: Russian feminine referent («моя
  руководительница» in b, «мой руководитель» + feminine verb in a); Hebrew
  referent «הממונה»; «מפקח» may read as the Ministry inspector; source
  ambiguities in "how I was doing at work" and "more work than I could
  manage"; terms for well-being, leader consideration and LMX are the
  translators' own, unchecked.
- Reconciliation (R, opus): he - 5 meaning and 1 format differences;
  proposals 21 a, 2 b, 2 combined, 1 new (i-d6821d8cf612, needs a native
  speaker); b's instruction */f mixed genders (caught). ru - 7 meaning, 0
  format; proposals 5 a (anchors), 7 b, 14 combined; feminine referent «моя
  руководительница» proposed throughout (open point). Source feedback: he 4,
  ru 2 (i-4b6352f13a65 "blocked" weakened in both languages; "how I was
  doing" and "manage" ambiguous; i-80298ecd0c83 offers not-needed without a
  need condition). The reconcilers wrote no queue entries (brief: one file);
  the bilingual-expert entry collects their open points.
- Adjudication (A, panel, provisional; opus, separate instances): he and
  ru each take the reconciler's proposal on all 26 units; open points for
  the bilingual expert: he 13, ru 12. `pilot-run.mjs adjudicate` moved all
  19 items to `translated` (provisional), each with he and ru forms and
  depends_on (dq-007 on every item; dq-008 on the Russian instruction).
- Persona probe (P, simulated, haiku; set in `briefs/personas.json`): he
  teacher (*/f) 23 understood, 3 uncertain, flag: instruction (referent
  does not fit teachers -> dq-022); he sales-manager (*/m) 24/2, no flag; he
  newcomer (*/m) 24/2, flag: ss-appreciation-b3 ("mentioned my contribution
  to others": not observable, no not-needed option -> writer); ru immigrant
  (*/f) 24/2, no flag; ru newcomer (*/m) 20/6 (anchors Редко/Иногда, vague
  "это" after the need condition, «по силам»), no flag. No misunderstood
  unit. Simulated: a filter before cognitive interviews, not data.
- Queue: dq-021 (bilingual experts confirm the translations; records that
  one panel instance adjudicated, not the panel with the cross-cultural
  panelist), dq-022 (referent definition for teachers, provisional keep).
- Phase check (section 9, phase 3): 19 items `translated` in he and ru, all
  provisional, every Hebrew item names dq-007; five persona reports; the
  bilingual experts' assessment is the queued person's task (dq-021).

## In progress

Nothing.

## Remaining

1. Person-gated: dq-021 (bilingual experts), dq-022, dq-007, dq-008; then
   cognitive interviews with people (handoff notes in the specification).
2. Back to the writers, through the rework step that does not exist yet
   (phase 4): ss-appreciation-b3 (persona flag); ss-instrumental-a4
   ("blocked" weakened in both languages); ss-instrumental-b2 ("manage"
   ambiguous); ss-emotional-a2 ("how I was doing" ambiguous; it is the only
   reviewed unconditioned emotional item); ss-informational-a2 (no need
   condition but offers the not-needed option, which then reads "there
   were no changes"); ss-appreciation-a5 ("something I did" forces
   restructuring to avoid respondent-gendered verbs).
3. Gap found by the Hebrew adjudicator: the screening question (has an
   immediate supervisor), the supervisor-role question and the
   supervisor-gender question (dq-007) are not in the translation packet.
   They need English source text (a writer and the reviewer, not the
   coordinator) and their own T-R-A step; the translators' role examples
   differ and some use slash forms dq-007 rejected for items.

## Changed files

- New: this file.

## Verification evidence

### Passed

- `node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs`
  after the translation schemas and steps, 2026-11-26: 94 of 94 tests;
  skills check passed.
- Same command at the phase-3 close-out, 2026-11-26: 94 of 94 tests;
  skills check passed.

### Failed

None.

### Blocked or not run

None.

### Environment

macOS, Node 22.23.3, zsh.

## Failed approaches

None yet.

## Known risks

- One opus instance adjudicated each language (dq-009), not the panel with
  the cross-cultural panelist (binding); recorded in dq-021.
- Hebrew respondent-neutral readings rely on unpointed spelling (he-a); if
  the text is ever pointed or read aloud, those units need respondent
  versions.
- The persona model (haiku) read Hebrew and Russian; a weaker reader may
  miss nuances a stronger one would catch, and the reverse.

- Agents translate and adjudicate; no native speaker has read anything until
  the bilingual experts' assessment.

## Approval gates

- dq-013 before merging.

## Questions requiring an owner decision

- dq-007 (provisional here), dq-008, dq-021, dq-022; dq-018 to dq-020 from phase 2.

## Next concrete step

Phase 4 (the service) in a fresh session on a new branch `phase-4-service`
cut from this one, with its own task file: E1-E4, E6, E8 and the E9
contract, so the coordinator carries an item from specification to
`translated` with no manual steps except people's decisions. Natural first
pieces: the rework step for returned items (Remaining 2) and the screening
questions' translation (Remaining 3), both of which the run needed by hand.
