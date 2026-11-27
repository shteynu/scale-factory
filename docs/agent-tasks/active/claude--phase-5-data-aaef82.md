# Phase 5 (data and catalog): analysis on synthetic data, the catalog, a bundle

## Metadata

- Branch: claude/phase-5-data-aaef82 (worktree `.claude/worktrees/phase-5-data-aaef82`)
- Base branch: phase-4-service at 9785804 (equal to `main` at the start)
- Base commit: 9785804
- Current HEAD: see `git log`; this file is updated with every step
- Status: the four findings the owner asked to fix («Да, исправь», 2026-11-27) are fixed, reviewed once (claude-fable-5-2) and the review's findings fixed or recorded; not reviewed again; waiting on owner decisions
- Last updated: 2026-11-27
- Last agent/tool: Claude Code (desktop app), phase-5 worker session (claude-opus-5-5)

## Objective

Skills plan, section 9, phase 5 ("Данные и каталог"): skills U9
`personal-data-handling` and U10 `provenance-versioning` (kit, read-only
here), D10 `psychometric-analysis`, D11 `scale-catalog-keeping`, D12
`bundle-assembly`. The phase ends with a check:

- (a) the pilot analysis, run on synthetic data with a known answer,
  recovers that answer;
- (b) a catalog of items and scale cards, and a questionnaire bundle
  assembled from it.

## Spec (the request's own acceptance criteria; product role skipped)

Development-factory `Roles`: the request states checkable criteria, so
they are recorded here as the spec (skills plan section 9 and 10, and the
managing session's brief):

1. A synthetic-data generator with a stated, seeded true model: the four
   facets of `spec-supervisor-support@4`, known loadings and reliabilities,
   at least one planted weak item, one item non-invariant across en/he/ru
   and one across the supervisor-gender versions. Check: a test.
2. The analysis of psychometric-analysis `What is computed` and
   `Invariance across languages`, and the acceptance criteria applied by
   code. Check: a test that the analysis recovers the planted answer
   within stated tolerances and flags the planted items.
3. Synthetic data is never called pilot data; persona output is not data;
   U9 suppression is code and tested; the minimum group size is dq-006
   (waiting) and no decided value is invented. Check: tests and a grep of
   outputs.
4. Catalog schemas in `schemas/`, catalog files with envelopes through the
   store and coordinator; every supervisor-support item and question with
   its real current status, provisional where it is; published versions
   immutable (U10); lineage queryable in both directions; scale cards
   indexed without item texts. Check: tests and the built catalog.
5. A deterministic assembler that builds a bundle in en/he/ru from the
   catalog, honoring the dq-007 provisional version scheme and the open
   dq-024; whatever waits on a person is marked waiting with its entry.
   Check: tests (byte-identical rebuild, refusals) and the built bundle.
6. D10 to D12 at the readiness bar (skills plan section 10); E5 sets and
   baselines for role 8, role 9 and bundle assembly.
7. E3 code review and E4 QA by a model other than the one that wrote the
   code; findings fixed or put to the owner.
8. The project gate is green; everything pushed.

## Plan (development-factory)

- Lines: one (this phase, this branch). The pieces share schemas and the
  store, so they are not separate lines.
- Topology: **this session with subagents**. Parallel sessions would need
  independent lines (there is one); a chain of phases is not needed if the
  context holds (if it degrades, save and report).
- Chain (schemas and a new service): product skipped (criteria above) →
  architect (ADR-003, proposed, this session) → implementer (this
  session, claude-opus-5-5) → reviewer (subagent, fresh context,
  claude-fable-5-2) → QA (subagent, fresh context, from the spec,
  claude-sonnet-5-5). Evals: one subagent per role set, never this
  session. Code built on a proposed record is provisional
  (architecture-decisions, `Writing the record`), as in phases 1 to 4.
- Order: ADR-003 and schemas → analysis service and its recovery test →
  catalog → bundle → skills to readiness and E5 sets → E3 and E4 → phase
  check.

## Scope

New: `services/analysis/`, `services/catalog/`, `services/bundle/`,
`catalog/`, schemas for analysis output, catalog entries and bundles,
`evals/roles/{psychometric-analysis,scale-catalog-keeping,bundle-assembly}/`,
ADR-003. Changed: D10 to D12, the binding (`Paths`), `AGENTS.md` (matrix,
if a new folder pattern), `decisions/queue.yaml`.

## Non-goals

- Real data (none exists) and the real search (the owner's).
- Fixing the pilot acceptance criteria (the owner's, no provisional): the
  synthetic test uses its own stated thresholds, which are not the
  protocol's.
- Admitting items to the pilot, publishing a catalog version, handing a
  bundle to anyone: people's decisions.

## Decisions made

- dl-002, dl-004 (autonomy; multi-agent consent; push every branch).
- dl-009: the owner's delegation to the coordinating session, relayed (this
  session did not see the owner's message). Decided under it, each marked
  `delegated_under: dl-009` and never as the owner's own judgment: dl-010
  to dl-033 (dq-001, 002, 003, 005, 006, 008, 009, 010 in part, 011, 014,
  015, 016, 018, 027, 035, 037, 041, 042). dl-023 (dq-024) withdrawn by
  dl-038 (co-owned by the bilingual experts); dl-039 to dl-043 supersede
  the five methodologist-co-owned decisions (dq-025, 026, 028, 031, 032) as
  provisional, "methodologist's confirmation at audit: not yet".
- The owner's own: dl-034 to dl-036 (ADR-001, ADR-002, ADR-003 accepted;
  dq-013, dq-023, dq-036); dl-037 (merge main into this branch: 0b2cba4,
  42b93ca, e0b9f4b). main's dl-006 (kit public, dq-012), dl-007, dl-008 kept.

## Assumptions

- dq-007, dq-008 provisional as in phases 3 and 4.
- dq-024 waiting with the coordinating session's provisional choice
  respondent-picks (not applied by the driver while waiting).
- dq-029, dq-030, dq-033: the reconciler's version as a provisional choice
  (`provisional_by: dl-009`); the entries wait for the bilingual experts.
- ADR-004 (person decisions in the driver) proposed, dq-046.

## Completed

- Task file (5e3fb81).
- ADR-003 proposed, dq-036 to dq-039 queued (b8df634).
- Analysis service code (bef7c0e): `services/analysis/` numeric, cfa
  (ML CFA with means; configural/metric/scalar; stepwise freeing at
  alpha .001), efa (parallel analysis, PAF, varimax/promax), suppress
  (primary + complementary; dq-006 read from the log, no default),
  synthetic, analyze; model `models/supervisor-support-1.json`; thresholds
  `criteria/test-only.json` (status test_only, not the protocol's).
- Check (a) under a gate test (fe6e9fc): `services/analysis/analysis.test.mjs`
  (14 tests) with tolerances stated at its top: partial-scalar loadings
  within .10, factor correlations within .10, omega within .07; flagged
  items exactly the planted ones per criterion and per grouping. Parallel
  analysis is reported separately (`parallel_analysis_differs`); the
  structure signal uses the EFA mapping and the fit guides. Synthetic output
  stored in `runs/synthetic-supervisor-support/store/` (k = 10 as a declared
  test value).
- Check (b), catalog (fd72c85): schemas catalog-item@1, catalog-form@1,
  catalog-card@1; `services/catalog/` (build, lineage, 8 tests); `catalog/store`
  with 45 units (22 translated, 3 reviewed, the rest draft; all provisional),
  one draft form of the 25 reviewed or translated items, 16 cards.
- Check (b), bundle (00c33b2): schemas bundle-spec@1, bundle@1;
  `services/bundle/` (deterministic assembler, 11 tests);
  `catalog/bundle-specs/bundle-spec-supervisor-support-interview-1.json`;
  bundle in en/he/ru under `catalog/bundles/`. Not fieldable: waits on
  dq-021, 024, 029, 030, 032, 033, 034, 038; estimate 4.2 min.
- E5 sets (66ce42d): `evals/roles/{psychometric-analysis,scale-catalog-keeping,bundle-assembly}/`
  with dev and holdout cases; schemas analysis-report@1, catalog-update@1;
  graders failing_for, numbers_from, forbidden, mentions_anywhere,
  card_field_equals, evidence_in, no_text_from, assembler,
  client_block_count, consent_waits_on.
- D10 to D12 name their code, outputs and sets; D12 adds the interview
  purpose and the waiting rule (provisional, dl-005); binding Paths (81c60d7).

- E5 baselines (90fb4f0, 26109a6): psychometric analysis 5/5
  (claude-fable-5-2); bundle assembly 4/4 and catalog keeping 4/5
  (claude-sonnet-5-5; sc-001 set the licence with quotes but did not
  escalate the licence change).
- E3 code review (claude-fable-5-2, 0ee00d3): 3 blocking, 9 important, 8
  minor. E4 QA (claude-sonnet-5-5, 52580cf): 101 property tests, defects
  D1 to D11.
- Queue entries renumbered after phase 4 took dq-035 (c7f123e): dq-035 ->
  dq-036 (approve ADR-003), dq-036 -> dq-037 (criteria and estimator),
  dq-037 -> dq-038 (licence of the project's items), dq-038 -> dq-039
  (consent and demographics). Merged origin/phase-4-service (c35739d).
- Fixes (879f631 bundle, 50c332c analysis, 40217a6 catalog and minor), all
  blocking and important findings and D1 to D11; response in
  `docs/reviews/phase-5-review-response.md`; new owner questions dq-040
  (comparability after partial invariance), dq-041 (role and tenure before
  the scale), dq-042 (published entries for pilot and client bundles).
- Phase check: (a) the stored synthetic output v2 (fixed code) recovers the
  planted answer: failing items exactly syn-emotional-3,
  syn-informational-4, syn-instrumental-2; both groupings partial_scalar;
  the recovery tests pass with their stated tolerances. (b) The catalog
  rebuilds with 62 entries unchanged; the interview bundle in en/he/ru is
  assembled from it, not fieldable (waits on dq-021, 024, 029, 030, 032,
  033, 034, 039; no consent text).

- Re-review (E3, round 2): `docs/reviews/phase-5-code-review-2.md` by
  claude-fable-5-2 of 18f9bb4: 1 blocking, 5 important, 7 minor. Fixed in
  8c27bff, 557e57a, e0afa35 and the commit after them; response in
  `phase-5-review-response.md`, section "Round 2". Open from it: the
  `synthetic` label is believed (needs the pilot intake); a block's
  presence states a bound; a published entry keeps its publication-day open
  decisions; the interval audit is a relaxation, not an integer program.
- Phase check after round 2: (a) synthetic output v3 recovers the known
  answer (failing items syn-emotional-3, syn-informational-4,
  syn-instrumental-2; both groupings partial scalar); (b) the catalog
  rebuild writes nothing; the interview bundle rebuilt with the run check is
  identical to the stored one (not fieldable: waits on people; no consent
  text).
- Role-8 baseline re-recorded on regenerated fixtures (run
  `2026-11-26-fable-2`, claude-fable-5-2, blind): dev 2/3, holdout 2/2; the
  pa-001 failure is a grader false positive (see Known risks).

- Delegated decisions recorded (fb20785, 645b4fd); dq-035 tags
  `gate/phase-4-round2-snapshot` (492a402) and
  `gate/phase-4-first-pass-snapshot` (db56b9b) pushed. Merge of main
  (18df31b), renumbering to dl-009 and later; the owner's ADR approvals.
- Scope ruling (9955081): dq-024 back to waiting; dl-039 to dl-043.
- dq-027 build (770ea98, implementer claude-opus-5-5): the driver applies
  decisions from `decisions/log.yaml` (ADR-004, proposed, dq-046):
  delegation scope (owner alone or with the methodologist at audit; any
  other co-owner holds; a delegated `independent` on rights refused);
  translation choices (`translation-choice@1`, `panel_otherwise`);
  rework caps (`rework-packet@2`, one extra round, then `|rework-cap|2`);
  rights rewrites with `rights_history` and catalog `rights_marks`;
  question rework (`question-rework-packet@1`, capped). Review by
  claude-fable-5-2 (c0fa9d0: 2 blocking, 7 important, 9 minor), fixes
  (d719fb7), re-review (375d8ab: no blocking, 3 new important), fixes
  (d310e2d). `docs/reviews/phase-5-dq-027-review.md`.
- The run (6add2d9 to 414984c), all provisional, on the binding's models:
  rework of a4, a5, b2, b3, b5, emotional-b1, instrumental-b1; reviews r5
  and r6 (opus): b2, b3, emotional-b1, instrumental-b1 accepted; a4 and b5
  returned again (dq-047, dq-048, rework cap); a5 rejected as a duplicate;
  emotional-b1 held for rights (dq-051). Questions v4 and v5 accepted.
  Translation packet r4 (he 7 agreed, 2 split, dq-049; ru 8 agreed, 1
  split, dq-050) and r5 (ss-q-gender v5; he and ru 5 of 5 agreed, dq-053,
  dq-054). ss-q-gender reached its question-rework cap (dq-052). Personas
  r4 and r5 (haiku).
- Escalation recorded: the Russian «пол» / «Другой» concept question, as a
  note on dq-024 with a pointer from dq-050.
- 2026-11-27, by the owner's coordinating session: main (d79f298) merged
  into this branch. It brings persona effort at high (dq-045, confirmed by
  the owner as dl-044, numbered after this branch's dl-043) and CI
  (`.github/workflows/gate.yml`). Conflicts resolved: dq-045 takes main's
  decided entry; dl-044 follows dl-043. Gate on the merge: 383 tests, 382
  pass, 1 todo, 0 fail; both checks pass.

- 2026-11-27, the four findings (owner «Да, исправь», relayed by the
  coordinating session), all provisional (ADR-004 amended, still proposed):
  1. Blind personas by construction: persona orders read a persona view
     (`orders/persona-views/`: the chosen forms, one per unit, the reader's
     needs, the chosen instruction as context) and name no input: the
     driver fills in `inputs` and `content.decision` (`fills`), and writes
     no view of the packet for them. `probeCheck` checks every persona
     report against its order. The r4 Hebrew newcomer report read the
     panel's reasons and the English text; it is redone
     (`briefs/persona-redo.json`) as `personas-he-newcomer-tpacket-supervisor-support-r4@2`
     on haiku at effort high (7 units, four uncertain on the referent, no
     flags). Its order was built before the review's fixes (the view in
     `orders/views/`, the decision named in the envelope); it is kept as
     the record of what was handed.
  2. Minor 7: an item or a question whose text is with its writer is not
     moved to translated by the panel's decisions or a choice until the
     writer answers (`|held:` key).
  3. The two Hebrew reconciler remarks on ss-q-gender are attached to
     dq-052 (`attached_remarks`); a cap `rework` carries them to writer-q
     with the decision, an `accept` overrides only what is attached.
  4. The catalog rebuilt (6 entries updated: the redone report in their
     trails) and the interview bundle rebuilt as spec and bundle version 2
     from it (`bundle-bundle-spec-supervisor-support-interview-1@2`):
     every waiting unit and form stays marked WAITING; translated units
     are provisional with their open decisions listed.
  Also: the catalog and bundle tests read the run as of the pinned commit
  7de48d5 (`services/catalog/snapshot.mjs`, tag
  `gate/phase-5-catalog-snapshot`, dq-035). Review
  `docs/reviews/phase-5-fixes-review.md` (1 blocking, 5 important, 9
  minor); fixed: the blocking stale test, the five important ones (a
  person's reopening is routed whatever the cap says; blind orders by
  fills; the probe check; tests for the redo, the panel-path hold, the
  instruction context and the question-cap cases; ADR-004 amended, dq-046
  noted), and six minors (hold only by the packet that holds the current
  version; no `question_kind` in the view; `personaForm` fallback;
  `chosenInstruction` on the current text; the redo list validated and
  unknown entries held; a final line break before `attached_remarks`).

## In progress

None; the run waits on people (see Questions requiring an owner decision).

## Remaining

1. People's decisions (Questions requiring an owner decision).
2. Open findings of the earlier rounds' "Open" rows.
3. The role-8 grader's `forbidden` pattern for "pilot data" is
   case-sensitive and reads one word back; fix it, then run the set again.
4. Persona flags with `return_to: reconciler` are not routed by the
   driver (the r5 Russian «Другой», recorded on dq-024).
5. Every persona probe of rounds 2 to 5 had the packet's view (English
   text) and the decision (the panel's reasons) among its inputs; only the
   r4 Hebrew newcomer reported using them, and only it is redone. Redoing
   the other 19 on the blind orders is a list in `briefs/persona-redo.json`
   and one driver run, if the owner wants it.
6. Open minors of `docs/reviews/phase-5-fixes-review.md`: an `accept` on a
   question cap overrides only attached remarks, but attached lines are
   never withdrawn or marked stale when their report is redone or the text
   changes; a cap `rework` has a report line only while its packet is
   pending; `attachRemarks` rewrites the queue file (a person's edit made
   during a run would be lost); `services/bundle/properties.test.mjs` D3
   and `services/evals/evals.test.mjs` read the live catalog by design,
   and nothing in the gate checks that a catalog rebuild would write
   nothing.

## Changed files

- New: `services/analysis/`, `services/catalog/`, `services/bundle/`,
  `catalog/`, `runs/synthetic-supervisor-support/`, schemas
  (synthetic-model, dataset, analysis-criteria, analysis-output,
  analysis-report, catalog-item, catalog-form, catalog-card, catalog-update,
  bundle-spec, bundle), the three eval sets, ADR-003.
- Changed: D10 to D12, the binding, `services/evals/`, `decisions/queue.yaml`.

## Verification evidence

### Passed

- After the four fixes and the review's fixes (2026-11-27): `node --test scripts/*.test.mjs services/*/*.test.mjs`: 391 tests, 390 pass, 1 todo (the stub's cross-language gap), 0 fail; `check-skills` and `check-boundaries` pass.
- The driver twice on the real run after the code changes: nothing done,
  no order, nothing held, the queue unchanged (idempotent). The new tests
  were checked to fail before the code they cover existed (the blindness
  block on the old run.mjs and brief; the stale test on the hold).

- After the run and the catalog rebuild (2026-11-27): `node --test
  scripts/*.test.mjs services/*/*.test.mjs`: 383 tests, 382 pass, 1 todo
  (the stub's cross-language gap), 0 fail; `check-skills` and
  `check-boundaries` pass. Before the test fix, four catalog tests failed
  on the moved run data (a4 back in draft, b3 a form member, ss-q-gender
  translated, catalog entries newer than the stored bundle); the code was
  right (a1@2's change log names the bundle that used a1@1). The tests now
  pick their units from the run's current state.

- After round 2 (the commit adding the review-2 response): `node --test
  scripts/*.test.mjs services/*/*.test.mjs`: 359 tests, 358 pass, 1 todo
  (the stub's cross-language gap), 0 fail; `check-skills` and
  `check-boundaries` pass. Eval gate ok for all roles (role 8 against the
  re-recorded baseline).
- Each round-2 test was checked to fail with its rule removed (scratch
  edits, restored): unnamed waiting, rejected source, the form's nested
  live field, rule 3b (S11).

- After 40217a6 and the queue entries: `node --test scripts/*.test.mjs
  services/*/*.test.mjs`: 348 tests, 347 pass, 1 todo (the stub's
  cross-language gap), 0 fail; `check-skills` and `check-boundaries` pass.
- Eval baselines hold after the fixes: psychometric analysis 1/1, catalog
  keeping 0.67/1, bundle assembly 1/1 (dev/holdout), gate ok.

### Failed

None.

### Deviations

- Persona r4, Hebrew newcomer: read the decision file's reasons and the
  English text, which its order forbade; its probe is not blind. Later
  persona orders were dispatched with an explicit list of what not to open.
  Redone as r4@2 (2026-11-27); the r2 to r5 probes all had those files
  among their inputs (Remaining 5).

### Blocked or not run

- No review of the round-2 fixes.
- No second review of the fixes to the phase-5 fixes review; no persona
  agent was run on a blind order of the new form (the r4 redo predates it).

### Environment

macOS, Node 22, zsh.

## Failed approaches

- A uniform loading shift on all Russian items is absorbed by the Russian
  factor variance (no non-invariance found); the role-8 fixture uses shifts
  in both directions instead (fixtures/make.mjs).
- Parallel analysis as the structure signal: with facets correlated about
  .6 it suggests 3 factors for a true 4-factor model; kept as a separate
  signal.

## Known risks

- The driver, catalog and bundle tests read pinned commits; D3 of the
  bundle properties and the evals test read the live catalog, so a catalog
  or bundle rebuild must be followed by the gate.
- A persona agent with repository access can still open any file by its
  name; the order names none and nothing detects such a read (ADR-004,
  amendment).
- Inherited: one panel instance adjudicated the 19 phase-3 items (dq-021);
  translation panelists share models with translators (dq-009).
- The estimator treats 1-5 answers as continuous (ADR-003; dq-037 is the
  owner's).
- Disclosure: the absence of a per-language reliability block says that
  language has fewer than k complete cases; a suppressed missing-share
  failure bounds the skips. A placeholder policy is for the methodologist.
- Role-8 grader false positive on negated "pilot data" (pa-001, run
  `2026-11-26-fable-2`).

## Approval gates

- ADR-004 approval (owner, dq-046). Merging into main: the owner's.

## Questions requiring an owner decision

Waiting: dq-004, dq-007, dq-010 (rest), dq-017, dq-019, dq-020, dq-021,
dq-022, dq-024, dq-029, dq-030, dq-033, dq-034, dq-038, dq-039, dq-040,
dq-045, dq-046 (ADR-004), dq-047, dq-048 (rework caps), dq-049, dq-050
(splits), dq-051 (rights, ss-emotional-b1), dq-052 (ss-q-gender cap),
dq-053, dq-054 (confirm r5 translations); the dq-014 rejected-item lines.

## Next concrete step

Wait for the owner on the queue entries above (dq-052 now carries the two
Hebrew remarks); on request, redo the other persona probes on blind orders
(Remaining 5), route reconciler flags (Remaining 4), and fix the role-8
grader pattern and rerun.
