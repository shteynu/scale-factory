# Phase 5 (data and catalog): analysis on synthetic data, the catalog, a bundle

## Metadata

- Branch: claude/phase-5-data-aaef82 (worktree `.claude/worktrees/phase-5-data-aaef82`)
- Base branch: phase-4-service at 9785804 (equal to `main` at the start)
- Base commit: 9785804
- Current HEAD: see `git log`; this file is updated with every step
- Status: in progress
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
- ADR-003 proposed, dq-035 to dq-038 queued (b8df634).
- Analysis service code, not yet under test or schema (this commit):
  `services/analysis/numeric.mjs` (matrices, seeded RNG, chi-square),
  `cfa.mjs` (ML CFA with means, multi-group configural/metric/scalar,
  stepwise location of non-invariant loadings/intercepts),
  `efa.mjs` (parallel analysis, PAF, varimax/promax),
  `suppress.mjs` (primary + complementary suppression; dq-006 read from
  the log, no default), `synthetic.mjs`, `analyze.mjs`; true model
  `models/supervisor-support-1.json`; thresholds
  `criteria/test-only.json` (status test_only; not the protocol's).
- Scratch run (not a gate test yet), seed phase-5-recovery-1, k = 10 as a
  test value: failing items exactly the three planted ones
  (syn-informational-4 weak: loading .26, item-total .22;
  syn-instrumental-2 intercept across languages; syn-emotional-3
  intercept across the Hebrew supervisor-gender versions, and across
  languages because Hebrew mixes both versions); pooled CFA CFI .9997,
  RMSEA .003; omega .72 to .81; factor correlations within .05 of the
  truth; he|other (6) suppressed with complements. Runtime about 3.3 s.
  Note: parallel analysis suggests 3 factors, not 4 (so
  `structure_differs_from_specification` is true); the four extracted
  factors match the four facets. Decide in the test whether the
  parallel-analysis count is part of the known answer.

## In progress

- Nothing running. Stopped at the usage limit after the analysis code.

## Remaining

1. ADR-003, queue entries, schemas.
2. Analysis service and recovery test.
3. Catalog service and the built catalog.
4. Bundle assembler and the built bundle.
5. D10 to D12 readiness; E5 sets and baselines.
6. E3 review, E4 QA, fixes.
7. Phase check; final task file; push; report.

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

macOS, Node 22, zsh.

## Failed approaches

None.

## Known risks

- Inherited: one panel instance adjudicated the 19 phase-3 items (dq-021);
  translation panelists share models with translators (dq-009).

## Approval gates

- ADR-003 approval (owner); dq-013, dq-023 before merging.

## Questions requiring an owner decision

- None new yet.

## Next concrete step

Write schemas `synthetic-model@1`, `dataset@1`, `analysis-criteria@1`,
`analysis-output@1` (model_sample values may be the string `suppressed`),
then `services/analysis/analysis.test.mjs`: recovery within stated
tolerances (loadings from the partial-scalar model within .10, omega
within .07 of `trueOmega`, factor correlations within .10, exact sets of
flagged items computed from the model), suppression cases at k = 5 and
10, refusals (persona report, pilot without dq-006 decision, pilot with
test_only criteria), determinism. Store the phase-check output through a
coordinator intake in `runs/synthetic-supervisor-support/store/`. Then
catalog, bundle, skills/E5, E3/E4 (Remaining 3 to 7).
