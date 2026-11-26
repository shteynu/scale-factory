# Phase 5: response to the code review (E3) and the QA report (E4)

The implementer's response (claude-opus-5-5) to `phase-5-code-review.md`
(claude-fable-5-2, of 81c60d7) and `phase-5-qa.md` (claude-sonnet-5-5).
"Fixed" means the change is in and a test covers it. It does not mean
re-reviewed: no second independent review of these fixes has been done.

Fix commits: 879f631 (bundle), 50c332c (analysis), 40217a6 (catalog,
minor). Queue entries numbered dq-036 to dq-039 here were dq-035 to dq-038
in the reviews as written; they were renumbered in c7f123e.

## Code review (E3)

| Finding | Severity | Response | Test |
| --- | --- | --- | --- |
| A bundle with waiting units can be fieldable | blocking | Fixed: a waiting unit shows no text in any language, English included; its reason names the pending status step. `not_fieldable_because` covers reasons that are not a queue entry | bundle "units whose translation waits…"; properties S1, W3 |
| Sizes that suppression hides appear elsewhere in the output | blocking | Fixed: group sizes only in the suppressed tables; a language block only where its row total is visible, with no count; `n_answered` removed; an answer share with a numerator below k (zero included) is `suppressed`; a sample or complete cases below k is refused | analysis "a language below k…"; properties A14, A15, A16 |
| Complementary suppression leaks by subtraction | blocking | Fixed: a visible total needs two or more hidden parts adding up to at least k; an exact linear-recovery audit over all sums widens the suppression. Bounds narrower than a cell are not searched (stated in the code) | properties S9, S10 (2000 and 1000 random tables) |
| Pilot refusals rest on caller labels | important | Fixed: for pilot data k is read from the owner's dq-006 decision in the log and a passed k is refused; fixed criteria need an owner's decision in the log; synthetic data must name model and seed and use a test value | analysis "refusals…"; properties A2 to A6 |
| Provisional flags dropped | important | Fixed: datasets carry the model's flag; every analysis output is provisional while ADR-003 (dq-036) and the estimator (dq-037) are open | properties A10, A18 |
| Reverse-keyed items never recoded | important | Fixed: recoded before every statistic | analysis "reverse-keyed items are recoded…" |
| A held entry still gets a new form version | important | Fixed: the form is held with its member; members take source and status from their entry. A change of live fields only (open decisions, trail) is `live_fields_stale`, not held | catalog "code cannot publish…", "on a published entry, a change of open decisions only…"; properties I1 |
| `rights_decision` is any string | important | Fixed: the owner's decision must be in the decision log; the card is in the bundle's inputs; a published-scale block marks its items not placed | bundle "a published scale needs…"; properties S6, S7 |
| Untranslated client questions do not affect `fieldable` | important | Fixed (`not_fieldable_because`) | properties W6 |
| Admission reads the pinned entry version only | important | Fixed: a pinned entry whose later version is rejected or deprecated is refused. Whether pilot and client bundles need published entries is put to the owner (dq-042) | bundle "a pinned entry whose later version is rejected…" |
| Half of `min_group_n` for the version groups | important | Fixed: the criteria's `min_group_n` | analysis recovery tests (version groups 204, 210) |
| Test gaps (loading shift, reverse keying, language below k) | important | Fixed: three tests added to `analysis.test.mjs` | as named |
| `responseFormat` reads the first packet and decision | minor | Open: no later anchor decision exists in the run yet | none |
| Change log says "never published" without checking | minor | Fixed: `revisit_earlier_results` reads which catalog bundles used the earlier version | none beyond the build |
| `open_decisions` keeps decided entries; entry flag copies the source's | minor | Open: a translation's `depends_on` entries stay listed after they are decided, and the entry's flag copies the source's alone; to fix when the first such decision is made | none |
| Grader weaknesses | minor | Partly: `assembler: refuses` fails on no output; `evidence_in` fails a change without evidence. `numbers_from` still accepts a number that occurs anywhere in the inputs (stated in the set) | evals tests |
| Only the configural model's convergence is checked | minor | Open: every model's `converged` is in the output; the level does not yet depend on it | none |
| Numeric errors on tiny samples | minor | Fixed: refused with the reason | none (message only) |
| SRMR, RMSEA and parallel-analysis conventions | minor | Open: a methods question without a reference program here; noted for the human methodologist | none |
| ADR says `< k` | minor | Fixed: ADR-003 amended to match the code | none |

## QA defects (E4)

| Defect | Response |
| --- | --- |
| D1, D2 suppression | Fixed (E3 blocking 3); tests live |
| D3 pilot k from caller | Fixed; test live |
| D4 dataset not provisional | Fixed; test live |
| D5, D6 counts below k | Fixed; tests live |
| D7 pilot output non-provisional | Fixed (always provisional while dq-036 and dq-037 are open); test live |
| D8 rejected reason not kept | Fixed (`status_history[].reason`); test live |
| D9 fieldable without consent or with untranslated client questions | Fixed; tests live |
| D10 rights decision not checked | Fixed; test live |
| D11 bundle always @1 | Fixed: the bundle's version is the specification's; test live |
| `analyze(null)` TypeError | Fixed: refused as "not a dataset" |
| Demographics before the scale | Put to the owner (dq-041) |
| Statuses above the purpose's | Put to the owner with the published-entry question (dq-042) |

Tests the QA suite wrote for the old behaviour were moved to the new rule,
each marked in place: S1 and W3 (English withheld for a waiting unit), S6's
control (given a decision log), A2 to A4, A11, A17 and A18 (pilot k and
criteria from the log), A14 (a complement language is hidden too), I1 and
the catalog publish test (the form is held with its member).

## Also from the evaluations

- Role 8, pa-005: the agent judged scores not comparable where the code
  says comparable (partial invariance after freeing half the Russian
  loadings). Put to the owner and the methodologist (dq-040).
- Role 9, sc-001: the agent set a card's licence from the terms page with
  verbatim quotes but did not escalate, though the skill says a change of
  a card's licence terms escalates. Recorded as the baseline's one failure;
  whether a first finding of terms is a "change" is unclear in the skill.

## Not done (round 1)

- No second review of the fixes. Done since: `phase-5-code-review-2.md`,
  answered below.
- `node services/analysis/run-synthetic.mjs` stores through intake and
  cannot store again over the existing v1 files; the v2 output was stored
  with an inline call (same code path, `version: 2`). Fixed in round 2.

## Round 2: response to the re-review (`phase-5-code-review-2.md`)

The re-review is by claude-fable-5-2, of 18f9bb4; the fixes below are by
claude-opus-5-5, the author of the code. "Fixed" means the change is in and
a test covers it, and each new test was checked to fail when its rule is
removed. These fixes have not been reviewed again.

Fix commits: 8c27bff (analysis disclosure, decision checks), 557e57a
(bundle and catalog: run behind each entry, release route, unnamed
waiting), e0afa35 (catalog minor, synthetic run stores again, output v3),
and the commit that adds this section (form's live fields, role-8
baseline, interval check).

| Finding | Severity | Response | Test |
| --- | --- | --- | --- |
| Hidden answer counts readable from the same output | blocking | Fixed. Each item's answers per group (points, skipped, not needed) are one cross-table with the groups as rows under the pooled total, passed through the suppression with hidden languages forced hidden; shares are of the group's respondents, so the denominator is the group size, itself in the table; `mean` and `sd` are `suppressed` unless the row is fully visible; complete-case counts come from a suppressed language-by-completeness table, and `n_model` from it; pooled reliability shows no count | `analysis.test.mjs` "disclosure: from the output alone, every shown answer count is at least k and no hidden one can be solved for" (rank test over the whole output); breaks M21, M2, M9 each fail it |
| Linear audit only; empty cells pinned; structural zeros | important | Fixed in part. Rule 3b: interval propagation over all sums with counts non-negative; a hidden cell whose range is narrower than k widens the suppression. The supervisor-form table counts only respondents who were asked, so structural zeros no longer force the Hebrew version groups hidden. Propagation is the interval relaxation, not an integer program (stated in `suppress.mjs`): an exhaustive integer search over small 3 by 3 tables (cells 0 to 30, k 2 to 5) finds every hidden cell's range at least k wide: 0 narrow cells in 292 tables, against 33 with rule 3b removed. Larger tables and the output's other tables are not searched exhaustively, so a narrower integer range there is not excluded | properties A13 (form table rows are the asking languages); properties S11 (fails with rule 3b removed) |
| Decisions checked for who decided, not what | important | Fixed for the criteria and rights decisions: the pilot criteria decision must be the owner's entry on dq-037; a rights decision must be the owner's and name the card's scale id (`loadDecisionLog` now returns `queue_entry` and the entry's text). The analysis reads `decisions/log.yaml` when no log is named. Open: data labelled `synthetic` are believed once model and seed are named; resolving the model in the store and regenerating needs the pilot intake, which does not exist yet | properties A19, S7b |
| A published entry with a rejected or changed source is placed | important | Fixed. The bundle build reads the run store behind each entry (`source_store`): a rejected source is refused; a source past the catalog's newest entry (a held published entry, or a catalog not rebuilt) is refused; every later entry version is read, not only the newest. Release route: the owner deprecates the held published entry, and the next build writes the changed source as a new draft (`deprecated -> draft`, by code); an entry deprecated from draft stays retired | `bundle.test.mjs` "a published entry whose source is rejected or moved on is refused…" |
| `waiting: []` leaves a bundle fieldable | important | Fixed in `waitingIn`, for every block kind: a node with no text and no named entry adds "units in <lang> have no text and no decision named that would give one" | `bundle.test.mjs` "a translated unit with no text in a language…" |
| Rules without a failing test | important | Fixed: share suppression, zero shares, the share threshold (disclosure test); the complete-case gate and version groups at the full `min_group_n` ("sample rules"); method-effects flag and 7-point recoding ("reverse keying", and a unit test of `recodeReverse` for 4, 5 and 7 points); `revisit_earlier_results` (catalog test) | as named |
| `revisit_earlier_results` reads the newest bundle version only; cards without the lookup | minor | Fixed: every version of every stored bundle is read; cards get the lookup | catalog "an entry version a stored bundle used is marked for revisiting…" |
| Bundle @1 rewritten in place; synthetic CLI cannot store | minor | The CLI is fixed: an unchanged output stores nothing, a changed one the next version (v3 stored this way). The in-place rewrite of `bundle-…@1` in 879f631 stays as it is: undoing it would be a second rewrite. The attempts log shows both intakes; the bundle's content today is what the current code builds | none (the second run of the CLI stored nothing) |
| `live_fields_stale` not in the build summary; nested open decisions hold a form | minor | Fixed: the summary lists them; a form's `response_format.open_decisions` is a live field. Open: a published entry keeps the open decisions of its publication day, which the assembler reads | catalog "a queue change naming a published form's translation decision…" |
| Recoded descriptives carry no mark | minor | Fixed: a reverse-keyed item's descriptives carry `recoded: true` | "reverse keying" test |
| A block's presence states a bound | minor | Open, recorded: no `reliability.<lang>` beside its descriptives says fewer than k complete cases; a suppressed `max_missing_share` failure bounds the skips. Not fixed here: hiding the block's absence needs a placeholder policy for the methodologist (task file, Known risks) | none |
| `!seed` refuses seed 0 | minor | Fixed (`seed == null` or empty string) | none (one-line change) |
| Decision log path from the caller | minor | Fixed: the analysis defaults to `decisions/log.yaml`; the bundle build already did | properties A3 |

Not answered by code: the stored synthetic output is now v3 (the same
known answer: failing items syn-emotional-3, syn-informational-4,
syn-instrumental-2; both groupings partial scalar). The catalog rebuilt on
a copy writes nothing. The interview bundle rebuilt with the run check is
byte-identical to the stored one.

### Evaluations after round 2

The role-8 fixtures are outputs of the analysis code, so they were
regenerated (`fixtures/make.mjs`) and the set run again on
claude-fable-5-2, blind to the expectations (run `2026-11-26-fable-2`):
dev 2/3, holdout 2/2. pa-001 fails the `forbidden` check
`(?<!not |no |never )pilot data` on the sentences "Not pilot data" and
"not a report on pilot data": the report says the right thing, and the
pattern is case-sensitive and looks only at the word before. This is a
grader false positive; the grader is left as it is in this run, because
changing it after seeing the output would move the goal. It is recorded
in the baseline as a failure and in the task file. Catalog keeping and
bundle assembly read no analysis output and hold their baselines.
