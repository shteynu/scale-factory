# Phase 5 (data and catalog): analysis on synthetic data, the catalog, a bundle

## Metadata

- Branch: claude/phase-5-data-aaef82 (worktree `.claude/worktrees/phase-5-data-aaef82`)
- Base branch: phase-4-service at 9785804 (equal to `main` at the start)
- Base commit: 9785804
- Current HEAD: see `git log`; this file is updated with every step
- Status: phase check reached; fixes re-reviewed once (review 2) and its findings fixed or recorded; round-2 fixes not reviewed again; waiting on owner decisions
- Last updated: 2026-11-26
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

## Assumptions

- dq-007, dq-008 provisional as in phases 3 and 4; dq-024 open, no
  provisional choice.
- ADR-001 (dq-013) and ADR-002 (dq-023) proposed.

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

## In progress

- Delegated decisions (coordinating session, 2026-11-26): the owner's
  delegation relayed as dl-009 (renumbered at the merge of main 42b93ca and e0b9f4b, which hold dl-006 to dl-008); dl-010 to dl-033 decided under it
  (fb20785); provisional reconciler versions on dq-029, dq-030, dq-033
  (645b4fd); tags `gate/phase-4-round2-snapshot` (492a402) and
  `gate/phase-4-first-pass-snapshot` (db56b9b) pushed (dq-035).
  This session did not see the owner's delegation itself; every entry says
  so and none is recorded as the owner's own judgment.
- dq-027 build (person decisions in the driver, ADR-004 proposed): an
  implementer subagent (claude-opus-5-5) builds it; a review by
  claude-fable-5-2 follows; then the driver applies the decisions and the
  run goes on (rework, rights rewrites, reviews, translation, personas).

## Remaining

1. Owner decisions: dq-036 (ADR-003), dq-037 to dq-042; dq-013 and dq-023
   (ADR-001, ADR-002) before merging.
2. A third independent review of the round-2 fixes, if the owner wants one
   before merging.
3. Open findings (review response, "Open" rows of both rounds).
4. The role-8 grader's `forbidden` pattern for "pilot data" is
   case-sensitive and reads one word back; fix it, then run the set again
   (not done in the same run, to keep the goal fixed).

## Changed files

- New: `services/analysis/`, `services/catalog/`, `services/bundle/`,
  `catalog/`, `runs/synthetic-supervisor-support/`, schemas
  (synthetic-model, dataset, analysis-criteria, analysis-output,
  analysis-report, catalog-item, catalog-form, catalog-card, catalog-update,
  bundle-spec, bundle), the three eval sets, ADR-003.
- Changed: D10 to D12, the binding, `services/evals/`, `decisions/queue.yaml`.

## Verification evidence

### Passed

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

### Blocked or not run

- No review of the round-2 fixes.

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

- ADR-003 approval (owner); dq-013, dq-023 before merging.

## Questions requiring an owner decision

- dq-036 (approve ADR-003), dq-037 (criteria and estimator), dq-038
  (licence of the project's items), dq-039 (consent and demographics),
  dq-040 (comparability after partial invariance), dq-041 (role and tenure
  before the scale), dq-042 (published entries for pilot and client
  bundles).

## Next concrete step

Wait for the owner on the queue entries above; on request, a review of
the round-2 fix commits (8c27bff, 557e57a, e0afa35 and the one after) by a
model other than claude-opus-5-5; fix the role-8 grader pattern and rerun.
