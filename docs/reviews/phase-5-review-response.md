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

## Not done

- No second review of the fixes.
- `node services/analysis/run-synthetic.mjs` stores through intake and
  cannot store again over the existing v1 files; the v2 output was stored
  with an inline call (same code path, `version: 2`).
