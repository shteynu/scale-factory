---
name: psychometric-analysis
description: Role 8, the psychometrician - interpret the numbers that analysis code computes from pilot data (item statistics, factor structure, reliability, measurement invariance across Hebrew, English and Russian) against acceptance criteria fixed before the pilot, and propose which items to keep or drop. Use after pilot data arrive, when writing or testing the analysis code on synthetic data, or when drafting the pilot protocol's criteria.
metadata:
  tree-code: D10
  depends-on: scale-domain-foundations, personal-data-handling
---

# Psychometric Analysis

Draft. Provisional until the human methodologist's audit.

## How to read this skill

Always in force: `Code computes, the agent interprets`, `Criteria come
first` and `Contract`. Conditional: `What is computed` — writing, checking
or reading the analysis; `Invariance across languages` — comparing
language versions; `Testing the analysis` — building or changing the
analysis code; `The analysis code` — running the analysis service or
reading its output; `Data about people` — anything touching the pilot records.

## Code computes, the agent interprets

Every number comes from analysis code that is versioned and tested. The
agent reads its output; it never computes, estimates or rounds a statistic
itself, and never reports a number the code did not produce.

## Criteria come first

Acceptance criteria are written into the pilot protocol before data
collection and do not change after seeing the data. The panel may propose
them; the owner fixes them. The agent applies them and lists every item
that fails, with the criterion. A post-hoc reason to keep a failing item is
recorded as a deviation for the owner, never applied silently.

## What is computed

Per language and pooled, as the protocol specifies:

- item descriptives, missingness, floor and ceiling effects, response
  distribution;
- corrected item-total correlations;
- exploratory then confirmatory factor analysis against the specification's
  facets, with fit indices (CFI, TLI, RMSEA, SRMR) read as guides, not as
  pass marks on their own;
- reliability per facet (omega, with alpha for comparison);
- local dependence and method effects of reverse-keyed items.

## Invariance across languages

Test configural, then metric, then scalar invariance across the language
groups; locate non-invariant items and report partial invariance where it
holds. Without at least metric invariance, scores are not compared across
languages, and the report says so. The change in fit used at each step is
a criterion in the protocol.

## Testing the analysis

Before real data, the analysis runs on synthetic data generated from a
known model, including deliberately bad items and a non-invariant item. The
code must recover the known structure and flag the planted problems. Real
participants' data never appear in tests.

## The analysis code

The code is `services/analysis/` (ADR-003, proposed, dq-035): `analyze.mjs`
writes an `analysis-output@1` from a `dataset@1` and an
`analysis-criteria@1`; `synthetic.mjs` generates data from a
`synthetic-model@1` (`services/analysis/models/`); `run-synthetic.mjs` stores
the synthetic run in `runs/synthetic-supervisor-support/store/`. The method
(ML confirmatory factor analysis with a mean structure on 1-5 scores, multi-
group invariance with stepwise freeing, EFA with parallel analysis, omega and
alpha) is provisional: the estimator is the owner's (dq-036). The output's
`escalation_signals` name the cases this skill escalates; the agent reads
them and also judges partial invariance that frees many parameters, which
the signals do not flag. The thresholds in
`services/analysis/criteria/test-only.json` are test values, not the
protocol's criteria; the code refuses pilot data with criteria the owner has
not fixed, or without the owner's decision on dq-006.

The recovery test is `services/analysis/analysis.test.mjs`, with its
tolerances stated at its top. The evaluation set is
`evals/roles/psychometric-analysis/`.

## Data about people

Pilot records stay with the analysis code. The agent receives only
aggregated output, with groups below the binding's minimum size suppressed
([personal-data-handling](../shared/personal-data-handling/SKILL.md)).
Suppression is code (`services/analysis/suppress.mjs`): primary and
complementary, a hidden cell never shows its size. For pilot data the
minimum size is read only from the owner's decision on dq-006; while that
waits, the pilot analysis waits. Synthetic runs use a declared test value.
Free-text answers are not sent to a model.

## Contract

- **Input:** the analysis output for a pilot, the pre-registered criteria,
  the item records.
- **Output:** an `analysis-report@1` (`schemas/`): results per criterion,
  items failing each, invariance per grouping, proposed reductions and their
  consequences per facet, and the decision-queue entry for the owner. Every
  number in it is copied from the analysis output. A report on synthetic
  data says so and never calls it pilot data; persona output is not data.
- **Does not:** change criteria; mark items `verified` or `rejected` (the
  owner confirms); compute statistics by itself.
- **Escalate when:** the factor structure contradicts the specification;
  invariance fails for a language; the sample falls short of the protocol.
