# ADR-003: Pilot analysis as code, the catalog as a store, a deterministic assembler

- **Status:** proposed, waiting for the owner (dq-036). Code built on it in
  branch `claude/phase-5-data-aaef82` is provisional.
- **Date:** 2026-11-26.
- **Builds on:** ADR-001 (proposed, dq-013): files with an envelope, schemas
  in `schemas/`, the coordinator as code; ADR-002 (proposed, dq-023): the
  run store and the driver.
- **Skills:** personal-data-handling (U9), provenance-versioning (U10),
  architecture-decisions (E1), implementation (E2), qa-testing (E4);
  psychometric-analysis (D10), scale-catalog-keeping (D11),
  bundle-assembly (D12).

## Context

Skills plan, section 9, phase 5 ends with two checks: the pilot analysis,
run on synthetic data with a known answer, recovers that answer; and a
catalog of items and scale cards from which a questionnaire bundle is
assembled. The repository had no analysis code, no catalog (the binding's
`catalog/` was planned) and no assembler. Constraints:

- psychometric-analysis: every number comes from versioned, tested code;
  the agent interprets and never computes. Criteria are fixed by the owner
  before the pilot (binding: no provisional); none are fixed.
- personal-data-handling: aggregates only to a model; suppression is code;
  the minimum group size `k` is open (dq-006, no provisional choice).
- No real respondent data exists. Persona output (role 7) is not data.
- The project has no npm dependencies (ADR-001); the gate runs on Node 22.
- Item statuses after `translated` belong to people. No item is
  `interviewed` or `in_pilot`, so bundle-assembly's pilot and client
  purposes cannot be served by any item today.

## Options

1. **Analysis in dependency-free JavaScript; catalog as a coordinator
   store; assembler as code over the catalog.** Everything runs in the
   existing gate and is tested on synthetic data. Cost: maximum-likelihood
   CFA, multi-group invariance, factor extraction and rotation written and
   maintained here; ML on 1 to 5 scores treats ordinal answers as
   continuous.
2. **Analysis in R (lavaan, psych) called from Node.** Standard, mature
   estimators (WLSMV for ordinal data, FIML for missing data). Cost: an R
   installation and packages outside the repository, not available to the
   gate today; a second language in the project.
3. **Catalog as a database or a single JSON file.** Easier queries. Cost:
   state leaves Git (database) or loses per-version immutability and
   envelopes (single file).

## Decision

Option 1, with the limits of the estimator recorded in every output.

### Analysis (`services/analysis/`)

- A dataset file is `dataset@1`. Its `kind` is `synthetic` (generated from
  a stated model and seed) or `pilot`; code refuses any other kind, and a
  persona report is never accepted as data. Synthetic datasets are never
  called pilot data, in files or reports.
- The synthetic generator reads a true model (`synthetic-model@1`): facets
  from the specification, items with loadings, intercepts and residual
  variances on a latent response scale, factor correlations, thresholds
  that cut the latent response into the 1 to 5 frequency points, a
  not-needed rate, groups (language, and the supervisor-gender version
  under dq-007) and planted defects. A seeded generator makes the same data
  for the same model and seed.
- The analysis computes, per language and pooled: descriptives,
  missingness (not-needed answers counted apart), floor and ceiling shares,
  corrected item-total correlations, eigenvalues and parallel analysis,
  principal-axis factoring with promax rotation, a maximum-likelihood
  correlated-facets CFA (CFI, TLI, RMSEA, SRMR), omega and alpha per facet,
  residual correlations (local dependence) and the reverse-keyed method
  check; and multi-group CFA for configural, metric and scalar invariance
  across languages and across the gender versions, with item-level
  location of non-invariant loadings and intercepts and the partial model.
- Missing answers (not needed) are handled by listwise deletion in the
  models; the count is reported. FIML and an ordinal estimator are left to
  the protocol (open question 1).
- Acceptance criteria are a file (`analysis-criteria@1`) with a status.
  Code applies them and lists every failing item with the criterion; it
  never chooses or changes them. The criteria used by the tests are
  `test-only` thresholds, not the protocol's.
- Group aggregates pass through a suppression function with `k` and
  complementary suppression (with an exact linear-recovery audit across
  sums) before any output is written; a suppressed cell shows
  `suppressed`, never a size or a bound. Group sizes appear only in the
  suppressed count tables; an answer share whose numerator is below `k`
  is suppressed too. `k` is a required argument; for synthetic data it is
  a declared test value; for pilot data the code reads it from the
  decision log and refuses while dq-006 is undecided (amended after the
  phase-5 code review).
- Output is `analysis-output@1` (code). The psychometrician agent (role 8)
  reads it and writes `analysis-report@1`; it changes no status.

### Catalog (`services/catalog/`, `catalog/`)

- The catalog is a coordinator store at `catalog/store/` with its own
  definition (`catalog.1`): one unit per catalog entry, `catalog-item@1`
  (an item or a question), `catalog-form@1` (a scale form: item versions in
  order with the scoring rule) and `catalog-card@1` (an index entry of a
  published scale's card: path, content hash, licence block as written,
  language statuses; never item texts).
- Entries are built by code from the run stores and the cards. An entry
  names its source by `<id>@<version>` and records the source's status,
  `provisional` flag, texts in every language with their forms, the TRAPD
  trail with missing pieces listed, and the open queue entries that name it.
  A change in the source makes a new entry version with a change log
  record (what changed, why, whether earlier results need revisiting).
- Statuses: `draft` (code) and `published` and `deprecated` (the owner).
  A published entry is never rewritten; a changed source makes the build
  stop for that entry and report it (provenance-versioning, `Published is
  immutable`). The catalog never changes an item's status.
- Lineage is queryable both ways by code (`madeFrom`, `usedBy`).

### Bundle (`services/bundle/`)

- A bundle specification (`bundle-spec@1`) names the purpose, languages,
  catalog form versions, modules, an optional client block, a seed and the
  target completion time with its per-unit time estimates.
- Purposes: `pilot` (items `in_pilot`), `client` (`verified`), and
  `interview`, added here: cognitive interviews take `translated` items
  (item statuses: `translated -> interviewed`). Every other status is
  refused by the assembler.
- The assembler is deterministic: the same specification and catalog
  versions give byte-identical `bundle@1` files and rendered texts in
  every language; any shuffle is seeded from the specification.
- Under dq-007 (provisional) a unit with supervisor-gender forms is
  placed with one branch per answer of the supervisor-gender question;
  the answers dq-024 leaves open, and any unit or language whose
  translation waits on a person, are placed as `waiting` with the queue
  entry, never as invented text. A bundle with a waiting piece is not
  fieldable and says so.

## Consequences

- Easier: the analysis is tested end to end in the gate before any real
  data exist; the catalog is auditable file by file; a bundle can be
  rebuilt exactly.
- Harder: the estimators are this project's code. ML on ordinal 5-point
  scores underestimates loadings compared with polychoric estimators, so
  recovery tolerances are wider than with an ordinal estimator; with
  listwise deletion, not-needed answers shrink the model sample.
- Must be maintained: the analysis must be rerun on synthetic data
  whenever it changes (the recovery test); the catalog definition and the
  assembler follow every new item or question schema version.
- Would make this wrong: the protocol requiring an ordinal estimator or
  FIML (then option 2 or a port); a catalog too large to keep as files.

## Open questions

1. Estimator and missing-data method for the real pilot (ML on scores and
   listwise deletion here; WLSMV and FIML are the usual alternatives):
   the pilot protocol's choice, the owner's (dq-037).
2. Licence of the project's own items: the catalog writes "project's own,
   terms not set" until the owner sets them (dq-038).
3. Consent text and the demographic questions a bundle may carry (D12
   `Order`): none exist and the binding allows none, so a bundle carries
   a waiting consent block (dq-039).
4. The `interview` purpose is an addition to bundle-assembly; it is a
   change to a project skill (provisional, dl-005).
