# Phase 5 code review (E3)

- **Change:** `git diff 9785804..HEAD -- services schemas catalog
  evals/roles/psychometric-analysis evals/roles/scale-catalog-keeping
  evals/roles/bundle-assembly` (branch `claude/phase-5-data-aaef82`).
- **Commit reviewed:** `81c60d7432a3910b9244f2752c485cf74ccc0d74`.
- **Read against:** ADR-003 (proposed, dq-035), agent-foundations,
  code-review, personal-data-handling, provenance-versioning,
  psychometric-analysis, scale-catalog-keeping, bundle-assembly, the binding
  (`Decisions and owners`, `Values`), `decisions/queue.yaml` (dq-006).
- **Reviewer:** independent, model `claude-fable-5-2` (the author was
  `claude-opus-5-5`); wrote no product code or tests. Date 2026-11-26.
- **Verdict: return to the implementer.** Three blocking findings: a bundle
  with units that wait on a person can come out `fieldable: true`, and a
  group size that suppression hides can be read from the same analysis
  output in two different ways.

Line numbers are those of commit `81c60d7`. Severity uses the code-review
skill's words: blocking, important (should fix), minor (nit).

While this review ran, another session added an untracked file,
`services/analysis/properties.test.mjs` (QA defect tests D1 to D7). It is not
part of the reviewed commit. I saw its test names only when I ran the full
suite, after my own probes. Findings 2, 3, 4 and 5 below overlap with it;
each was reproduced here with my own inputs, except the second table of
finding 3, which is that file's example, checked by hand.

## Findings

### Blocking

- Severity: blocking
  Where: `services/bundle/assemble.mjs:76-83` (`placeAdmitted`), `:85-92` (`waitingIn`), `:111-119` (`admit`), `:182` (`fieldable`)
  What: A unit admitted as `waiting` (one status below what the purpose allows, with a person's decision pending) is placed in English with its full text and only a `waiting_in_other_languages` field, which `waitingIn` does not count; so the bundle's `waiting_on` and `fieldable` ignore it.
  Failure scenario: The shipped specification with `languages: ["en"]` and a consent text gives `fieldable: true`, `waiting_on: []`, with three `reviewed` items and the `reviewed` role question placed as text. The same route for the other purposes: `purpose: "pilot"`, English only, every item `interviewed` (the owner has not admitted any to the pilot) gives `fieldable: true`; `purpose: "client"` with `in_pilot` items (none verified) gives `fieldable: true`. bundle-assembly says a bundle with a waiting unit is not fieldable and every output says so; admission to the pilot and `verified` are the owner's. In Hebrew and Russian the same units are withheld, but with the reason "its translation waits on people", which is wrong for an `in_pilot` unit that is translated and waits on verification.
  Suggested fix: Treat a `waiting` admission as waiting in every language (a `waiting` array on the unit, English included), and derive the reason from the status step that is pending, not from translation.
  Status: confirmed (scratch run over `catalog/store`; for pilot and client a catalog wrapper that reports `interviewed` / `in_pilot` as `source_status`)

- Severity: blocking
  Where: `services/analysis/analyze.mjs:203-212` (only `group_counts` is suppressed), `:214`, `:227`, `:228-236`, `:55-71` (`itemStats`), `:74-90` (`facetStats`), `:147`
  What: Suppression covers the two count tables only; the rest of the same output states the sizes those tables hide, and shows numbers computed from fewer than `k` people.
  Failure scenario: (a) Languages en 500, he 500, ru 7 at k = 10: `group_counts` hides `ru|*` and, as its complement, `en|*`; but `model_sample.respondents` is 1007, `descriptives.en[0].n_answered` is 500 and `descriptives.he[0].n_answered` is 500, so the hidden Russian group is 1007 - 1000 = 7, and the complementary cell `en|*` is printed elsewhere. (b) The per-language gate is on rows (`eligible(rows)`) but `facetStats` reports complete cases: he 60 rows at k = 50 gives `reliability.he.emotional.n = 36`. (c) Shares are stored to four decimals next to `n_answered`, so every answer-category count is exact: in the stored synthetic run `descriptives.he[0].not_needed_share = 0.012` of 500 is 6 people at k = 10, and `skipped_share` 0.002 is one person. (d) `descriptives.pooled` and `reliability.pooled` are written even when the whole sample is below `k` (`model_sample` then says `suppressed` next to the `n_answered` that states it); read only.
  Suggested fix: Decide once which numbers are "cells" (binding: "minimum group size for any reported aggregate") and pass every count and every share's numerator through one suppression step with the tables; do not print a group's size in one section when another hides it; gate per-language blocks on the count they report.
  Status: confirmed for (a), (b), (c) (scratch runs on synthetic data); plausible for (d)

- Severity: blocking
  Where: `services/analysis/suppress.mjs:29-46`
  What: Complementary suppression looks at one sum at a time and treats a line as safe once two of its parts are hidden; it never checks what the hidden parts add up to, nor what several sums give together.
  Failure scenario: `{a:{x:3,y:0,z:200}, b:{x:100,y:0,z:200}, c:{x:100,y:0,z:200}}` at k = 5: row `a` shows `z = 200` and the total 203 with `x` and `y` hidden, so `a|x + a|y = 3` is stated; where the empty column is a structural zero (as `not asked` is for a language that asks the question, or a role nobody has) the hidden cell is exactly 3. A zero is also revealed outright: `{r0:{c0:0,c1:10,c2:0}}` at k = 10 shows 10 and the total 10. Across sums (table from the QA session's test, checked by hand): `{r0:{c0:5,c1:19,c2:5,c3:20}, r1:{c0:6,c2:3}, r2:{c0:21,c2:17,c3:6}, r3:{c0:2,c1:5,c3:3}, r4:{c0:30,c1:0,c2:24,c3:6}}` at k = 3: column c1 gives its three hidden cells as 0, rows r2 and r4 then give their c3 cells, column c3 gives `r1|c3 = 0`, and row r1 gives the hidden `r1|c2 = 3`.
  Suggested fix: Require the hidden parts of every sum to total at least `k` (and more than any one of them), or verify the result by solving for the range of each hidden cell given all visible cells and sums and hide more until no range is narrower than the rule allows. The test's rule (`hidden !== 1` per line) is the implementation's rule and cannot find this.
  Status: confirmed (scratch runs of `suppressCrossTab`)

### Important (should fix)

- Severity: important
  Where: `services/analysis/analyze.mjs:44-53` (`checkInputs`), `services/analysis/suppress.mjs:77-86`, `schemas/analysis-criteria@1.json`, `schemas/dataset@1.json`
  What: Every refusal for pilot data rests on a label the caller writes: `k.basis: "decision"` is believed without a decision id and without reading the log (`decidedMinimumGroupSize` is called by no code outside the tests); `criteria.status: "fixed"` is the file's own claim (the schema does not require `decision`); `content.kind: "synthetic"` is believed without a model or a seed.
  Failure scenario: `analyze(pilotDataset, {...testCriteria, status: "fixed"}, {k: {value: 2, basis: "decision", decision: "dl-999"}})` runs and writes `minimum_group_size: {value: 2, basis: "decision", decision: "dl-999"}` while dq-006 is waiting. A dataset of real answers labelled `synthetic` with no `model` runs with a test value of `k` and test-only criteria, and the output says "Synthetic data from a stated model and seed".
  Suggested fix: For pilot data let `analyze` take the decision log and resolve `k` itself (the caller passes no value); check a `fixed` criteria file's `decision` against the log; require `model` and `seed` for `synthetic` in the schema and in `checkInputs`. `analysis.test.mjs:134` currently passes `basis: "decision", decision: "dl-999"` and expects only the criteria refusal, so it documents the bypass.
  Status: confirmed (scratch run)

- Severity: important
  Where: `services/analysis/synthetic.mjs:94`, `services/analysis/analyze.mjs:319`
  What: The provisional flag is dropped on the way down: a dataset generated from a provisional model is written `provisional: false`, and an output's flag looks only at the dataset, the criteria and `k`, not at the method.
  Failure scenario: `generate(defaultModel())` returns `provisional: false` although the model file has `provisional: true`. Pilot data with fixed, non-provisional criteria and a decided `k` give `status: "done", provisional: false`, while ADR-003 is proposed (dq-035) and the estimator is an open decision (dq-036): a provisional method's numbers presented as settled.
  Suggested fix: Carry the model's flag into the dataset; keep every analysis output provisional while dq-035 or dq-036 is open (read from the queue, as the catalog does).
  Status: confirmed (scratch run)

- Severity: important
  Where: `services/analysis/analyze.mjs:74-90` (`facetStats`), `:92-100` (omega), `:167-170` (`applyCriteria`)
  What: `keying: "reverse"` is accepted by `dataset@1` but answers are never recoded; totals, alpha, item-total correlations, omega and the loading criterion treat a reverse-keyed item as positive.
  Failure scenario: The default synthetic data with two emotional items marked `reverse` and their answers stored as `6 - x`: alpha goes from 0.81 to -0.91, omega from 0.81 to 0.08, the two items fail `min_std_loading` with -0.74 and -0.72, all five emotional items land in `failing_items`, and the facet fails `min_omega`. Nothing warns.
  Suggested fix: Recode reverse-keyed answers before scale statistics (and use absolute or sign-aligned loadings), or refuse a dataset with reverse-keyed items until that exists. No test has a reverse-keyed item, so the method-effects branch (`analyze.mjs:274-278`) is also untested.
  Status: confirmed (scratch run)

- Severity: important
  Where: `services/catalog/catalog.mjs:296-304`, `:319-322`, `:175-186` (`upsert`)
  What: When a published entry is held, the build goes on and writes a new form version that pairs the held (old) entry with the new source version and status; and an entry is "held" for any change of its content, not only of its source.
  Failure scenario: `cat-ss-appreciation-a4` published by the owner (dl-900); the source moves from `@6` to `@7` with a new English text. The build reports the entry held and also writes `cat-form-…-interview-candidate@2` with `{entry: cat-ss-appreciation-a4@2, source: ss-appreciation-a4@7}` while that entry's source is `@6` with the old text; the form's change log says "items changed" and "no: this entry was never published". A bundle from form `@2` places the old text under lineage that names the new source. Second route (read only): the entry's content includes `open_decisions` and `trail`, so a queue entry being decided or a new persona report makes a published entry "held" forever with the message "its source changed".
  Suggested fix: Take the form's `source` and `source_status` from the entry it names, and stop (or mark) the form when a member is held; keep the published part of an entry (source, texts) apart from the live part (open decisions, trail).
  Status: confirmed for the form (scratch run on temp copies of the run and catalog); plausible for the second route

- Severity: important
  Where: `services/bundle/assemble.mjs:125-129`
  What: A published scale passes on any non-empty `rights_decision` string; the decision log is not read. The scale then appears nowhere in the bundle: no block, no entry in `inputs`.
  Failure scenario: `published_scales: [{card: cat-card-spos@1, rights_decision: "dl-999"}]` is accepted (the card reads `free` / `false`); no decision dl-999 exists. The bundle's lineage does not show that a published scale was cleared for it.
  Suggested fix: Resolve the decision in the log (owner's, about this card and this use) as the coordinator does for person transitions; add the card to `inputs`.
  Status: confirmed (scratch run)

- Severity: important
  Where: `services/bundle/assemble.mjs:160`
  What: An untranslated client question is placed in Hebrew and Russian as `waiting: []`, which adds nothing to `waiting_on`.
  Failure scenario: With a client block, `waiting_on` is identical to the bundle without it; once nothing else waits, a bundle whose Hebrew and Russian client questions read "WAITING (see reason)" is `fieldable: true`.
  Suggested fix: Count an untranslated client question as not fieldable in that language (a named reason in `waiting_on`, or a separate `not_fieldable_because` list).
  Status: confirmed that it adds nothing to `waiting_on`; the `fieldable: true` end state is plausible (no catalog state today has nothing else waiting)

- Severity: important
  Where: `services/bundle/assemble.mjs:105-119`
  What: Admission reads the `source_status` stored in the pinned catalog entry version and nothing later; the entry's own status matters only if it is `deprecated`.
  Failure scenario: A specification pins form `@1`. An item is later rejected in the run; the catalog writes entry `@2` (`rejected`) and form `@2` without it. Assembling the old specification still places the item from entry `@1` as `translated`. A client bundle is also assembled from `draft` catalog entries that no one published.
  Suggested fix: Refuse (or mark waiting) when a later version of a pinned entry is `rejected` or the entry is superseded, and decide whether pilot and client purposes need `published` entries.
  Status: plausible (read; `get` reads the exact version only)

- Severity: important
  Where: `services/analysis/analyze.mjs:294-296`
  What: The sample minimum for the supervisor-gender version groups is "half the criteria's `min_group_n`", a threshold chosen in code; acceptance criteria are the owner's and the criteria file has no such value.
  Failure scenario: With fixed criteria of `min_group_n: 200`, two Hebrew version groups of 100 complete cases each are tested for invariance and can be reported `scores_comparable: true`, on a sample rule nobody fixed.
  Suggested fix: A separate threshold in `analysis-criteria@1`, or the same `min_group_n`.
  Status: confirmed by reading (the stored run passes it with 204 and 210)

- Severity: important
  Where: `services/analysis/analysis.test.mjs:36-61`, `:114-127`, `:129-137`
  What: The committed tests leave the main risk paths without a failing case: no model plants a loading shift (the test asserts "no loading was planted"), no reverse-keyed item, no language below `k`, no check that a hidden size is absent from the rest of the output; the suppression test applies the same one-hidden-per-line rule as the code.
  Failure scenario: Breaking `locateNonInvariant` for `kind: 'loadings'` (for example never freeing anything) leaves all 51 phase-5 tests green; so do findings 2 to 4.
  Suggested fix: Add the planted loading shift (it works: a -0.35 shift on `syn-emotional-2` in Russian is located, standardized loading 0.39 against 0.72), a reverse-keyed item, a small language, and an independent leak check (range of each hidden cell from all visible numbers of the whole output).
  Status: confirmed by reading the tests and by the runs above

### Minor (nit)

- Severity: minor
  Where: `services/catalog/catalog.mjs:262-266` (`responseFormat`)
  What: The response scale is taken from the first `translation-packet@1` with anchors and the first `translation-decision@1` per language in file-name order; later versions and `translation-decision@2` files (the run has both schemas) are not considered.
  Failure scenario: An anchor is re-decided in a later round or version; the form keeps the first wording.
  Status: plausible

- Severity: minor
  Where: `services/catalog/catalog.mjs:182`
  What: Every change log record states "no: this entry was never published, so no result was produced from it" without checking whether a bundle used the earlier version (`lineage().usedBy`).
  Failure scenario: An interview bundle was built from entry `@1` and used; entry `@2` says no earlier result needs revisiting.
  Status: plausible

- Severity: minor
  Where: `services/catalog/catalog.mjs:134-135`, `:183`
  What: `open_decisions` adds each translation's `depends_on` and dq-037 whether or not they are still waiting in the queue; the entry's `provisional` flag copies the source's alone.
  Failure scenario: After dq-007 is decided, entries still list it, and the assembler still counts it as "a person's decision pending" when choosing `waiting` over a refusal; an entry of a non-provisional source would be `provisional: false` while its licence is unset.
  Status: plausible

- Severity: minor
  Where: `services/evals/graders.mjs` (`numbers_from`, `assembler`, `evidence_in`)
  What: `numbers_from` accepts any number that occurs anywhere in the fixture: `pa-planted.json` holds 1012 distinct numbers, so 22% of all two-decimal values in [0, 1) and 11% of three-decimal ones pass by coincidence, and every integer up to 20 passes. `assembler: "refuses"` passes when there is no output at all; `evidence_in` passes a card change that has no evidence.
  Failure scenario: A report that states an invented omega of 0.95 or 0.6 for a facet passes the grader.
  Status: confirmed for the counts (scratch run); the other two by reading

- Severity: minor
  Where: `services/analysis/analyze.mjs:141-145`
  What: Only the configural model's convergence is checked; the fit of a non-converged metric, scalar or partial model still decides the level.
  Failure scenario: A scalar model that stops in the line search with a gradient above 1e-4 reports a too-high chi-square and the level drops, or the reverse for a partial model.
  Status: plausible

- Severity: minor
  Where: `services/analysis/analyze.mjs:239-241`, `:256`
  What: With few complete cases the analysis throws `singular matrix` or "not positive definite" from the numeric core instead of reporting a short sample.
  Failure scenario: `skip_rate: 0.15` on 20 items leaves about 4% complete cases; `analyze` dies in `principalAxis`. Real "not needed" rates on 15 of 20 items can do the same under listwise deletion (ADR-003, open question 1).
  Status: confirmed (scratch run)

- Severity: minor
  Where: `services/analysis/cfa.mjs:297`, `:301-311`; `services/analysis/efa.mjs:26-38`
  What: Naming and scale of three statistics. SRMR is computed from correlation residuals with the zero diagonal counted in the divisor and no mean part; it equals the usual SRMR for a single group at the optimum (the only place a guide is applied) but is lower for constrained multi-group models. RMSEA divides by `N - G` while chi-square is `N * F`. Parallel analysis uses 30 replicates and takes the 29th of 30 as the "95th percentile".
  Failure scenario: A reader compares the multi-group SRMR with a reference program's and finds it smaller; no decision depends on it today.
  Status: plausible (read; not compared with a reference program)

- Severity: minor
  Where: `docs/adr/adr-003-analysis-catalog-bundle.md` (Analysis, suppression bullet)
  What: The ADR says the size of a suppressed group "is shown as `< k`"; the code and psychometric-analysis show `suppressed` and never a size. The code is the safer of the two; the record should match it.
  Status: confirmed by reading

## Checked and found sound

- **CFA likelihood and gradient.** The discrepancy is the usual ML form with
  means; the analytic gradient matches central finite differences to 1e-9 at
  random points for configural, metric and scalar layouts with one free
  loading and one free intercept (3 groups, 9 items, 3 factors). The
  configural chi-square equals the sum of the single-group chi-squares
  (66.17, df 3 x 24). Degrees of freedom, the independence baseline, CFI and
  TLI are the standard formulas. `chiSquareSurvival` gives 0.05 at 3.841459
  (df 1) and 18.307038 (df 10), 1 at 0 and 0 in the far tail.
- **Invariance steps.** Metric frees factor variances, scalar frees factor
  means, in the groups after the first; an item with a free loading also has
  a free intercept; the loading search keeps one anchor per factor. A planted
  intercept shift (delta chi-square 56.6, df 2) and a planted loading shift
  are located on the right item.
- **Omega** uses unstandardized loadings times the factor standard deviation
  and the residual variances, which is the composite-reliability formula;
  the recovery test's truth (`trueOmega`) is computed from the model alone.
- **Determinism.** The stored `analysis-output` equals a fresh run byte for
  byte; a catalog rebuild on a copy reports 62 unchanged; the bundle test
  compares rendered files; all randomness is seeded from the model or the
  specification; `produced_at` comes from the inputs.
- **Publishing is the owner's.** `draft -> published` by code or by a role is
  refused, by the owner without a decision is refused, and the store refuses
  to overwrite an existing version (`catalog.test.mjs:112-136`, rerun).
- **Synthetic is never called pilot data** in the generator, the output
  statement or the stored run; no respondent id reaches the output.
- **`decidedMinimumGroupSize`** returns waiting for this repository, reads
  only an owner's entry, and refuses an option with two numbers; it works
  with the queue's option ids (`k5`, `k10`).
- **Cards.** A card that quotes a comparison-set item is refused; licence
  values are copied as written, and any unexpected form of a value fails the
  assembler's `free` / `false` test in the safe direction.
- **Tests and gates run.** `node --test services/analysis/analysis.test.mjs
  services/catalog/catalog.test.mjs services/bundle/bundle.test.mjs
  services/evals/evals.test.mjs`: 51 pass, 0 fail. The full matrix command:
  275 tests, 266 pass, 8 todo, 1 fail; the failure (A12) and seven of the
  todo tests are in the untracked `services/analysis/properties.test.mjs`,
  which is not in the reviewed commit. `check-skills` and `check-boundaries`
  pass.
- **Recovery tolerances** (0.10 on loadings and factor correlations, 0.07 on
  omega, exact sets of flagged items) are tight enough to fail on a wrong
  estimator; the weak item (0.25) and the others (0.6 and above) are far
  apart, and the exact-set assertions carry most of the weight.

## Not checked

- No reference program (lavaan, psych) is available here: estimates, fit
  indices and the promax solution were checked for internal consistency and
  recovery of a known model, not against another implementation.
- The eleven new schemas were read only where a finding touched them
  (`dataset@1`, `analysis-criteria@1`); the others are covered only by the
  tests' `validateFile` calls.
- The three evaluation sets (`set.json`, fixtures) were not reviewed case by
  case; only the graders' code and the fixture generator were read.
- `readCard` was not tested against every card's YAML shape; the generated
  JSON under `catalog/store` and `runs/` was checked only by rebuilding.
- The pilot path has no runner yet, so everything about pilot data was
  exercised by relabelling synthetic data.
- Whether mean comparison should need scalar rather than metric invariance
  (`scores_comparable` is true from metric up, as psychometric-analysis
  words it) is a methods question for the human methodologist, not a code
  finding.
