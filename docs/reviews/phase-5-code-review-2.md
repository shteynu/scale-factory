# Phase 5 code review 2 (E3): re-review of the fixes

- **Change:** the fix commits 879f631 (bundle), 50c332c (analysis), 40217a6
  (catalog and minor), 18f9bb4 (response, dq-040 to dq-042); read as
  `git diff 52580cf..18f9bb4 -- services schemas docs/adr decisions`. The
  merge c35739d and the renumbering c7f123e were read only for the
  consistency of the renumbering.
- **Commit reviewed:** `18f9bb4bd78f3491748d9bd9719bb9c03af3cb05`.
- **Read against:** the first review (`phase-5-code-review.md`), the QA report
  (`phase-5-qa.md`), the implementer's response
  (`phase-5-review-response.md`), ADR-003, agent-foundations, code-review,
  personal-data-handling, psychometric-analysis, scale-catalog-keeping,
  bundle-assembly, the binding.
- **Reviewer:** independent, model `claude-fable-5-2` (the author of the code
  and the fixes was `claude-opus-5-5`); fresh context; wrote no product code
  or tests. Date 2026-11-26.
- **Verdict: return to the implementer.** One blocking finding: answer counts
  below `k` that the output marks `suppressed` can be read back from the same
  output, on the stored synthetic run as it is. Five important findings and
  seven minor ones follow. Most of the first round is fixed and holds under
  the probes below.

Line numbers are those of commit `18f9bb4`. Queue entries use the new
numbers (dq-036 to dq-039 were dq-035 to dq-038 in the first two reports).

## What was run

- The gate: `node --test scripts/*.test.mjs services/*/*.test.mjs` gives 348
  tests, 347 pass, 1 todo, 0 fail; `check-skills` and `check-boundaries`
  pass.
- Scratch probes under `/private/tmp/p5r2` that import the worktree's
  modules and write only to temporary copies.
- A linear-programming audit of `suppressCrossTab` (lower and upper bound of
  every hidden cell from all visible numbers and sums, counts not negative)
  on 3000 random tables; 20 000 random pairs of the two count tables of the
  analysis.
- Twenty-three single-line breaks of the product code in a scratch copy, each
  run against the tests of its area (called M1 to M23 below).
- Stored artifacts: `analysis-output-…@2` equals a fresh run byte for byte
  apart from the version number; a rebuild of the committed catalog reports
  62 unchanged; the committed bundle and its three rendered files equal a
  fresh `assemble`.

## Verification of the first review's findings

| Finding (first review) | Response | Verified | Evidence |
| --- | --- | --- | --- |
| A bundle with waiting units can be fieldable (blocking) | Fixed | Fixed | The first review's input (shipped specification, `languages: ["en"]`, a consent text) now gives `fieldable: false`, `waiting_on` of six entries, no text in the waiting units. Break M11 (English text shown for a waiting unit) fails five tests. One route of the same kind remains: important 4. |
| Sizes that suppression hides appear elsewhere (blocking) | Fixed | Partly | `n_answered` is gone; a language block is written only where the row total is visible (break M3 fails two tests); a sample below `k` is refused (break M22 fails A16). The suppressed answer shares can still be read back, and complete-case counts are stated with no check: blocking 1. |
| Complementary suppression leaks by subtraction (blocking) | Fixed; bounds not searched (stated) | Partly | Both tables of the first review are now safe; breaks M5 (no sum rule) and M6 (no audit) fail S10 and S9. In 3000 random tables no positive cell below `k` was determined exactly. Empty cells are still determined as zero across sums, and small cells are bounded tightly: important 1. The response states the limit on bounds honestly; "D2 fixed" is too strong. |
| Pilot refusals rest on caller labels | Fixed | Partly | A passed `k` is refused, `k` comes from the owner's entry on dq-006, the criteria need a decision id that an owner decided. The decision's subject is not checked, and the `synthetic` label is still believed: important 2. |
| Provisional flags dropped | Fixed | Fixed | The dataset copies the model's flag (`synthetic.mjs:94`); the output's flag is the constant `true` (`analyze.mjs:369`); break M7 fails four tests. |
| Reverse-keyed items never recoded | Fixed | Fixed | Recoding uses `response_points + 1 - answer` (`analyze.mjs:236`); a 7-point dataset with one reverse item gives the mean `8 - m` to four decimals. The test uses 5 points only, and the method-effects branch has no assertion: important 5. |
| A held entry still gets a new form version | Fixed | Fixed | The form is held with its member and takes source and status from the entry; break M14 fails two tests; break M15 (live fields treated as content) fails one. A consequence of holding is important 3. |
| `rights_decision` is any string | Fixed | Partly | A missing decision and a non-owner's decision are refused, the card is in `inputs`, the block marks the items not placed. Any owner's decision passes: important 2. |
| Untranslated client questions do not affect `fieldable` | Fixed | Fixed | Break M13 fails W6. |
| Admission reads the pinned entry version only | Fixed; published entries put to the owner (dq-042) | Partly | A later `rejected` or `deprecated` version is refused (break M10 fails the test). It cannot work for a published entry, which never gets a later version: important 3. dq-042 is in the queue and states the question fairly. |
| Half of `min_group_n` for the version groups | Fixed | Fixed in code, not tested | `analyze.mjs:343` uses `min_group_n`. Break M18 (back to half) passes every test, so the test the response names does not cover it. |
| Test gaps (loading shift, reverse keying, language below k) | Fixed | Partly | The three tests exist and fail on the right breaks. The new rules of this round have gaps of their own: important 5. |
| `responseFormat` reads the first packet (minor) | Open | Open, stated honestly | Unchanged code. |
| Change log says "never published" without checking (minor) | Fixed; no test | Partly | `revisit_earlier_results` now reads the catalog's bundles, but only the newest version of each: minor 1. Break M17 passes every test, as the response says. |
| `open_decisions` keeps decided entries (minor) | Open | Open, stated honestly | Unchanged. |
| Grader weaknesses (minor) | Partly | As stated | `assembler` fails on no output; `evidence_in` fails a change without evidence; `numbers_from` unchanged and said so. |
| Only the configural model's convergence is checked (minor) | Open | Open, stated honestly | Unchanged. |
| Numeric errors on tiny samples (minor) | Fixed (message only) | Fixed, not exercised | The wrapper is at `analyze.mjs:237-242`. The first review's input (`skip_rate: 0.15`) no longer throws at all here (54 complete cases, the run completes), so the wrapper was not reached by my probe. |
| SRMR, RMSEA, parallel-analysis conventions (minor) | Open | Open, stated honestly | Unchanged. |
| ADR says `< k` (minor) | Fixed | Fixed, with a new inexact sentence | The ADR now says "Group sizes appear only in the suppressed count tables", which the output does not keep (`model_sample`, `reliability.pooled.*.n`, `invariance.*.groups[].n_model`): see blocking 1 (d) and important 1. |

## Verification of the QA defects

| Defect | Response | Verified | Evidence |
| --- | --- | --- | --- |
| D1 recovery across sums | Fixed | Fixed | S9 is live over 2000 tables; break M6 fails it. |
| D2 a hidden cell revealed as zero | Fixed | Partly | The single-sum case is fixed (S10 live; break M5 fails it). Across sums, zeros are still determined: important 1. |
| D3 pilot `k` from the caller | Fixed | Fixed | A6 live; the caller's `k` is refused for pilot data. |
| D4 dataset not provisional | Fixed | Fixed | A10 live. |
| D5 a count below `k` for a language group | Fixed | Fixed in code; the test no longer proves it | The block is gated on complete cases (`analyze.mjs:284`) and states no count. A15 now accepts `n === undefined`, so break M1 (gate removed, an alpha from fewer than `k` complete cases) passes every test. |
| D6 a sample below `k` shown elsewhere | Fixed | Fixed | Refused; A16 asserts the refusal; break M22 fails it. |
| D7 pilot output non-provisional | Fixed | Fixed | A18 live; break M7 fails it. |
| D8 a rejected item's reason | Fixed | Fixed | `status_history[].reason`; C7 live; break M16 fails it. |
| D9 fieldable without consent or with untranslated client questions | Fixed | Fixed | W5 and W6 live; breaks M23 and M13 fail them. |
| D10 rights decision is a string | Fixed | Partly | S7 live for a missing decision; any owner's decision passes: important 2. |
| D11 a second bundle version | Fixed | Fixed | F2 live; in a scratch catalog a specification at version 2 was stored as `bundle-…@2` next to `@1`. |
| `analyze(null)` TypeError | Fixed | Fixed | Both `null` and `undefined` give "not a dataset". |
| Demographics before the scale | dq-041 | Honest | The entry is in the queue with both options and no recommendation. |
| Statuses above the purpose's | dq-042 | Honest | In the queue with the published-entry question. |

Tests the implementer changed: the moves of S1, W3, S6, A2 to A4, A11, A17,
A18, A14, I1 and the publish test follow the new rules and do not weaken
what they prove. Two exceptions: A15 (above), and A14, which now derives the
expected language blocks from the output's own table; break M3 still fails
it because Hebrew is asserted hidden.

The renumbering (c7f123e) is consistent: the code, the skills, ADR-003, the
catalog, the evaluation set and the task file use dq-036 to dq-039 for the
phase-5 entries, and dq-035 appears only for the phase-4 entry.

## New findings

### Blocking

- Severity: blocking
  Where: `services/analysis/analyze.mjs:86-106` (`itemStats`, `share`), `:276-285` (pooled and per-language blocks), `:181` (`n_model`), `:118` (`reliability.pooled.*.n`)
  What: A share is suppressed on its own, with no complementary step, so the counts it hides follow from the other numbers of the same output.
  Failure scenario, on the stored run `analysis-output-…@2` (k = 10) unless said otherwise:
  (a) One hidden category of a distribution is one minus the others: `descriptives.ru`, `syn-instrumental-2` has `distribution[0]` and `floor_share` `suppressed`; the four visible shares sum to 0.988, so the floor share is 0.012, which is 6 of 495 respondents. With two or three hidden categories the visible `mean` and `sd` give the missing equations.
  (b) The denominator of the distribution is not stated, but shares at four decimals fix it: for each of the 80 item rows exactly one denominator up to the group size fits all visible shares, and it is the true number of answers. Group size minus that number is the count of skipped plus not-needed answers. Where `not_needed_share` is visible and `skipped_share` is `suppressed`, the skipped count is exact: 14 rows, for example pooled `syn-emotional-1`: 1500 - 1482 - 14 = 4 people (truth 4), `syn-emotional-4`: 7 (truth 7). Where both are hidden their sum is exact (64 rows; pooled `syn-appreciation-1`: 3).
  (c) Pooled minus the visible languages: the same data with `not_needed_rate: 0.018` gives 7 hidden counts, for example `syn-emotional-4` in Hebrew: pooled 24, English and Russian 20, so 4 (truth 4).
  (d) Complete-case counts are printed with no `k` check: `model_sample.respondents - complete_cases` and a language's visible row total minus `invariance.languages.groups[].n_model` are the numbers of respondents with an incomplete answer sheet, overall and per language; with a low skip rate they are below `k`.
  The fix described in the response ("an answer share with a numerator below k (zero included) is `suppressed`") has no test: breaks M21 (never suppress a share), M2 (show a zero share) and M9 (threshold `k - 1`) pass all 57 analysis tests.
  Suggested fix: Treat each item's answer categories (five points, skipped, not needed) per group as one table with the group size as its total, and the groups as rows under the pooled row, and pass them through `suppressTable` so hiding one count hides a second and the pooled line is protected; report shares at a precision that does not fix the denominator, or state the denominator and suppress on it; derive `mean` and `sd` only where the distribution is fully visible, or accept and record that they are shown; put the complete-case counts through the same step as the group counts. Add a test that reconstructs counts from the whole output.
  Status: confirmed for (a), (b), (c) (scratch runs against the stored output and the regenerated dataset); (d) confirmed by reading and by the numbers of the stored run (differences there are above `k`)

### Important

- Severity: important
  Where: `services/analysis/suppress.mjs:55-93` (rule 3), `:13-17` (rule 2)
  What: The audit finds linear recovery only; with counts not negative, empty cells are still determined exactly across sums, and small cells are bounded far below `k`. On the real run the result is also wider than needed and disagrees with another section.
  Failure scenario: `suppressCrossTab({r0:{c0:4,c1:157,c2:4}, r1:{c0:66,c2:0}, r2:{c0:65,c2:148}}, 4)` shows `r0|c0 = 4`, `r2|c2 = 148`, every total, and hides the rest. Column c2 gives `r0|c2 + r1|c2 = 4`; row r0 gives `r0|c1 = 161 - r0|c2`, at least 157; column c1 is 157; so `r0|c1 = 157`, and every hidden cell follows, three of them as zero (`r1|c1`, `r1|c2`, `r2|c1`). Rule 1 says empty cells are never shown as zero. Over 3000 random tables (1 to 4 rows, 2 to 4 columns, k 2 to 10): 120 empty cells in 42 tables are determined as zero; 173 cells below `k` have a range narrower than 3, for example a cell of 2 people at k = 10 bounded to 0..2 in `{r0:{c0:8,c1:22,c2:6,c3:90}, r1:{c1:93,c2:2,c3:186}, r2:{c1:172,c3:188}}`. No positive cell below `k` was determined exactly. On the stored run, `language_by_supervisor_form` hides all nine inner cells, the two Hebrew version groups of 250 included, because the "not asked" and empty cells of the other languages count as people; the same output prints 204 and 210 complete cases for those two groups under `invariance.supervisor_form_he.groups`. The role table is usable (20 of 28 cells shown).
  Suggested fix: Audit with bounds (the interval of each hidden cell under non-negativity, widened until no interval is narrower than the rule allows); mark structural zeros (a question not asked in a language) apart from sampled zeros so they are neither hidden nor a reason to hide others; decide whether `n_model` is a group size and show it or hide it with the table.
  Status: confirmed (LP audit in scratch; the first example checked by hand). The response and the code comment state the bounds limit; QA defect D2 is not closed by it.

- Severity: important
  Where: `services/analysis/analyze.mjs:81`, `services/bundle/assemble.mjs:142`, `services/analysis/analyze.mjs:69-74`
  What: A cited decision is checked for who decided it, not for what it decides; and the `synthetic` label is believed once any model reference and seed are present.
  Failure scenario: Pilot data with criteria `status: "fixed", decision: "dl-002"` (the owner's decision that autonomous work is allowed) run against a log that holds dl-002 and a dq-006 decision; the same with `decision: "dl-100"`, the dq-006 decision itself. A bundle specification with `published_scales: [{card: cat-card-copsoq-iii@1, rights_decision: "dl-001"}]` (the owner's decision that the kit is its own repository) is assembled against the real `decisions/log.yaml`, and the bundle records dl-001 as the rights decision. Real answers labelled `kind: "synthetic"` with `model: {id: "anything", version: 1}, seed: "x"` run with `k = 2` as a test value and the statement "Synthetic data from a stated model and seed".
  Suggested fix: Match the decision's `queue_entry` (dq-037 for the criteria; a rights entry naming the card and the use) or require the decision to name the file id and version it fixes; for synthetic data, resolve the model in the store and regenerate or hash the dataset.
  Status: confirmed (scratch runs)

- Severity: important
  Where: `services/catalog/catalog.mjs:183-186`, `services/bundle/assemble.mjs:118-119`
  What: A published entry never receives a later version, so the later-version refusal cannot see that its source item was rejected; the assembler still places it.
  Failure scenario: In a scratch catalog the owner publishes `cat-ss-emotional-a2` (version 2, `published`). The owner then rejects `ss-emotional-a2` in the run. The build reports the entry and the form held and writes nothing; the catalog's newest entry is still `published` with `source_status: translated`. A specification that pins the form assembles, and the English scale block places "My supervisor showed concern for my well-being at …" from the rejected item. The same holds for any source change behind a published entry: the bundle is built from the old text with no mark. There is also no route by which the owner releases a held entry, so the construct's form stays frozen once one member is held.
  Suggested fix: Let the assembler ask the catalog whether a pinned entry is held (compare the entry's `source` with the run's newest version, or have the build write a hold record the assembler reads) and refuse or mark the unit; add the owner's transition that makes a new version of a published entry.
  Status: confirmed (scratch run on copies of the run and the catalog)

- Severity: important
  Where: `services/bundle/assemble.mjs:69`
  What: A unit with no text in a language and no personal queue entry is placed `waiting: []`, which neither `waiting_on` nor `not_fieldable_because` counts; the same pattern was fixed for client questions only.
  Failure scenario: A catalog in which every entry reports `source_status: translated`, five entries have no Hebrew or Russian text and `open_decisions` is `["dq-038"]`; consent text given. Result: `fieldable: true`, `waiting_on: []`, `not_fieldable_because: []`, while the Hebrew rendering has five lines "WAITING (see reason): not translated …". The state needs a unit that is `translated` without one language's text, which the pipeline should not produce; the catalog's own `missing` list provides for it (`catalog.mjs:105`).
  Suggested fix: Add a `not_fieldable_because` reason whenever a placed unit, option, anchor or selection has `waiting` with no entries, in one place (`waitingIn`), not per block kind.
  Status: confirmed with a constructed catalog (a wrapper over the committed one); plausible for a real state

- Severity: important
  Where: `services/analysis/analysis.test.mjs:197-208`, `:210-231`; `services/analysis/properties.test.mjs` (A14 to A16); `services/catalog/catalog.test.mjs`
  What: Several rules introduced by the fixes have no test that fails when the rule is removed, and the response names tests for some of them.
  Failure scenario: Each of these single breaks leaves every test of its area green: share suppression removed (M21), a zero share shown (M2), share threshold `k - 1` (M9); the complete-case gate on a language's reliability block removed (M1); version groups tested at half of `min_group_n` (M18); `method_effects.flagged` always true (M19; the reverse-keying test asserts only the item list); recoding with the constant 6 (M4, no dataset with another number of points); `revisit_earlier_results` always "no" (M17, acknowledged in the response).
  Suggested fix: A test that rebuilds counts from the whole output (blocking 1), a dataset where a language has at least `k` rows and fewer than `k` complete cases, version groups between half and all of `min_group_n`, a planted pair of correlated reverse items, a 7-point reverse item, and a build after a bundle used an entry.
  Status: confirmed (scratch copies, one break each)

### Minor

- Severity: minor
  Where: `services/catalog/catalog.mjs:307-308`, `:361`
  What: `revisit_earlier_results` looks at the newest version of each bundle only, and cards are built without the lookup.
  Failure scenario: `bundle-…@1` used `cat-ss-q-tenure@1`; a specification at version 2 drops the question (`bundle-…@2`); the question is reworded. The new entry's record says "no: no bundle in the catalog used cat-ss-q-tenure@1", although `bundle-…@1` lists it in `inputs`. A card's record always says no bundle used it, though bundles now list cards.
  Status: confirmed for the bundle versions (scratch run); the card case by reading

- Severity: minor
  Where: `catalog/store/files/bundle-bundle-spec-supervisor-support-interview-1@1.json`, `catalog/store/log/attempts.jsonl`, `services/analysis/run-synthetic.mjs:52-60`
  What: The stored bundle version 1 was replaced in place by commit 879f631 (the attempts log has two intakes of the same version), while the analysis output got a version 2; and the documented command for the synthetic run can no longer store.
  Failure scenario: A reader of lineage finds one `bundle-…@1` whose content is not what the first build wrote; the store's rule is that a version is never overwritten. `node services/analysis/run-synthetic.mjs` fails at intake because version 1 exists with other content (the response says so under "Not done").
  Status: confirmed by reading the commits and the log; the command was not run against the worktree

- Severity: minor
  Where: `services/catalog/catalog.mjs:172-173`, `:184`, `services/catalog/build.mjs` (summary), `services/bundle/assemble.mjs:127`
  What: `live_fields_stale` entries are not in the build's printed summary, and a published entry keeps the open decisions it had on the day it was published, which the assembler then reads; a form's `response_format.open_decisions` is nested, so a queue change alone makes a published form held with "its published content changed".
  Failure scenario: After a queue entry naming a published item is decided, the bundle still lists it as pending on the unit; a new entry naming the item never appears.
  Status: plausible (read)

- Severity: minor
  Where: `services/analysis/analyze.mjs:236`, `:277`
  What: Descriptives of a reverse-keyed item are reported after recoding with no mark on the item: its `floor_share` is the ceiling of the answers as given.
  Failure scenario: A reader compares `distribution` with the questionnaire's raw answers and reads agreement as disagreement. `estimator.keying` states the rule for the whole output only.
  Status: plausible

- Severity: minor
  Where: `services/analysis/analyze.mjs:284`, `:310`, `:198`
  What: The presence of a block states a bound: no `reliability.<lang>` beside a `descriptives.<lang>` means fewer than `k` complete cases in that language; a `max_missing_share` failure with the value `suppressed` puts the skipped count between the threshold share and `k`.
  Failure scenario: 180 respondents, k = 30, threshold 0.1: the failure line says between 19 and 29 people skipped the item.
  Status: plausible

- Severity: minor
  Where: `services/analysis/analyze.mjs:70`
  What: `!dataset.content.seed` refuses a synthetic dataset whose seed is `0` or an empty string with "must name the model and seed".
  Status: plausible

- Severity: minor
  Where: `services/analysis/analyze.mjs:229`, `services/bundle/build.mjs:19`
  What: The decision log is a path the caller passes; nothing binds the pilot analysis to `decisions/log.yaml`.
  Failure scenario: A caller passes a file it wrote with an owner's entry for dq-006. No pilot runner exists yet, so no caller does this today; the runner should fix the path.
  Status: plausible

## Checked and found sound

- **Termination and determinism of the widening.** Every loop step hides at
  least one more cell or ends; ties break by size, then by id. 20 000 random
  pairs of tables ran in at most 7 ms each; a 30 by 30 table took about one
  second. In those pairs a language's row total was never hidden in one table
  and shown in the other, and the grand total was never hidden while the
  sample was at least `k`, so `model_sample.respondents` does not contradict
  the tables.
- **Pilot refusals.** A passed `k`, a missing log, an undecided dq-006, a
  non-owner's entry, criteria not `fixed`, criteria without a decision and a
  non-owner's criteria decision are each refused; `k = 1` from the log is
  refused by the suppression step.
- **Every output is provisional**, and the estimator's status names dq-036
  and dq-037.
- **Bundle.** A waiting unit shows no text in any language and names the
  pending step; consent without text is not fieldable with or without a
  named decision; the published-scale block is never fieldable; the bundle's
  version is the specification's.
- **Catalog.** A change of open decisions or trail alone is reported as
  stale, not held; a held member holds the form; a rejection keeps its
  reason.

## Not checked

- The LP audit is a relaxation over real numbers; integer bounds can only be
  tighter. It was run on tables of up to 4 by 4.
- No reference program: estimates and fit indices were not compared with
  another implementation in this round either.
- The pilot path has no runner; it was exercised with relabelled synthetic
  data and temporary decision logs.
- The merge of phase-4-service (c35739d) and its code (`run.mjs`,
  `service.test.mjs`) were not reviewed here.
- The evaluation runs under `evals/roles/` were not re-run; dq-040 and the
  sc-001 note in the response were read, not verified.
- The schemas were read only where a finding touched them; the
  `analysis-output@1` schema leaves descriptives and failures untyped, which
  is why `suppressed` strings validate.
