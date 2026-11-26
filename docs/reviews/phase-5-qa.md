# Phase 5 QA (E4)

- **Suites:** `services/analysis/properties.test.mjs`,
  `services/catalog/properties.test.mjs`,
  `services/bundle/properties.test.mjs` (node:test, no dependencies, no
  network, fixed clocks, temporary directories only; nothing written to
  `catalog/`, `runs/` or `decisions/`).
- **Written from:** qa-testing, personal-data-handling (Aggregates and
  thresholds, What never goes to a model, Testing), provenance-versioning
  (Published is immutable, Lineage), psychometric-analysis, scale-catalog-keeping,
  bundle-assembly, human-gates (a person's transition), the binding
  (`Values`, who decides), ADR-003, and the schemas of the phase-5 files. The
  code was read only for exported signatures and to build fixtures; each rule
  was written down before the code was looked at for the case.
- **Role:** wrote tests only; no product code changed. Date 2026-11-26.
- **Result:** 101 tests: 89 pass, 12 `todo` (each a defect below, so the gate
  stays green), 0 fail. By file: analysis 40 (33 pass, 7 todo), catalog 29
  (28, 1), bundle 32 (28, 4). `node --test services/*/properties.test.mjs`
  (with the phase-4 suite): 162 tests, 150 pass, 12 todo, about 11 s. The
  full gate `node --test scripts/*.test.mjs services/*/*.test.mjs`: 336
  tests, 323 pass, 13 todo (the 12 here and the stub's cross-language gap),
  0 fail, about 66 s. `check-skills` and `check-boundaries` pass.
- **Size of runs:** the analysis suite uses a small synthetic model (6
  items, 180 respondents, four groups) built in the test; a full run takes
  about 0.25 s, and the file runs in about 2.5 s. The shipped model (1500
  respondents) is not run by this suite.

## Sensitivity check

Thirty-eight deliberate breaks, each applied alone to a scratch copy of
`services/` (with the files the tests read) outside the repository, then the
suite of that area run. Each was caught by at least one non-`todo` test
(the first try of one break was a no-op in my patch; the corrected break was
caught by W3 and D3):

- suppression: no complementary suppression; threshold `k - 1`; a hidden
  cell carrying its size; `k = 1` accepted;
- minimum group size: any decider accepted; a default of 10 when undecided;
  queue entry matched by prefix;
- analysis: pilot criteria not checked; kind not checked (persona report
  accepted); pilot with a test value accepted; synthetic output not
  provisional; the statement calling synthetic data pilot data; respondent
  ids in the output; group counts suppressed at 2 instead of `k`; criteria
  mutated; seed ignored by the generator; a wall-clock timestamp;
- catalog: a published entry rewritten; code allowed to publish; source
  status not mirrored; provisional flag not mirrored; card quote check off;
  rebuild not idempotent; a Hebrew text invented for an untranslated unit;
  a held entry reported as unchanged; `usedBy` direct only;
- bundle: `Math.random` in the shuffle; seed ignored; lower status admitted;
  "waiting" without a pending decision; client block placed first; the
  client block changing the project's order; consent not first;
  `fieldable` always true; male and female forms swapped; a wall-clock
  `produced_at`; an English text shown in a waiting Hebrew unit; deprecated
  entries accepted.

## Covered: property -> tests

Test names begin with the id below.

| Property | Tests |
| --- | --- |
| No hidden cell is recoverable by subtraction along a line | `S1` (600 random cross tabs, k from 2 to 12, absent cells, zeros: no row, column or grand total has exactly one hidden value among itself and its parts); `S5` (400 random hierarchical sums, not only cross tabs); `A13` (the same on the real output of `analyze`, three values of k) |
| Every cell below k is hidden, zeros included; shown values are true and at least k | `S2` (600 random tables, truth computed in the test), `S3` (explicit and absent zero), `S8` (all cells below k), `A13` |
| A hidden cell never carries its size (nor a value); primary and complementary look alike | `S4` (random tables and cells that carry a `value`), `A13` |
| k missing, below 2, or not an integer is refused | `S6` (fifteen bad values, both functions, unknown cell in a sum), `A4` (every kind of dataset), `K7` |
| Suppression is stable | `S7` (insertion order of rows and columns, repeat) |
| Only the owner's decision on dq-006 gives k; no default | `K1` (no file, empty, other entries), `K2` (eleven non-owner deciders), `K3` (nine near-miss queue ids), `K4` (a later non-owner entry cannot replace; the owner's latest wins), `K5` (an option without exactly one number is refused), `K6` (100 random logs with no owner decision on dq-006: never a number) |
| Analysis refusals | `A1` (persona report, item, wrong version, no schema, null; eight kinds that are not analysed; wrong criteria file), `A2` (pilot with criteria not `fixed`, five statuses), `A3` (pilot with a test value, an unknown basis or none), `A4` (k not an integer or below 2, for synthetic and pilot), `A5` (a refused run stores nothing), `A22` (unknown basis) |
| Determinism | `A7` (same seed: byte-identical; different seed: different data and output), `A8` (respondent order), `A0` (schemas) |
| Synthetic output never says pilot data, and is provisional | `A9` (output, dataset, other seed), `A12` (stored files) |
| No respondent id leaves the output | `A11` (ids of the generator and name-like ids on a pilot dataset; no `answers`), `A12` (stored run: model, criteria, output only) |
| Code computes; criteria are fixed outside | `A19` (deep-frozen inputs, criteria and data unchanged, failures cite the file's thresholds), `A20` (a stricter and a laxer threshold change what fails), `A21` (estimator limits stated) |
| Language groups below k get no language-level statistics | `A14` |
| Pilot path works with the owner's decision | `A17` |
| Entries mirror the source | `C1` (valid, all drafts, all transitions by code), `C2` (eight statuses from draft to rejected, provisional on and off), `C3` (the run store is not touched), `C4` (no text invented for draft/reviewed units; English is the source's), `C5` (missing TRAPD pieces listed), `C6` (licence reads "terms not set (dq-037)") |
| Rebuild is idempotent; changes make versions | `C8` (three later builds, byte-identical store), `C9` (two fresh builds identical), `C10` (two changes: versions 1-3, change log 1-3, why from the transition's remark, `approved_by` null, earlier version untouched), `C11` (status change alone), `C12` (the form follows its members' statuses) |
| Only the owner with a logged decision publishes | `P1` (code, coordinator, driver, seven roles, three other persons x publish and deprecate x four decision variants x item, form and card: 312 refusals, each logged, store unchanged), `P2` (no, unknown and non-owner decision refused; owner's decision publishes and deprecates), `P3` (no way back to draft, no second publication) |
| A published entry is never rewritten | `I1` (held on a changed source, on two later builds, store byte-identical), `I2` (unchanged source is not held), `I3` (deprecated: items, forms, cards), `I4` (published form and card held while draft entries beside them update), `I5` (no overwrite of a stored version) |
| No card holds item texts of the comparison set | `K1` cards (every real quote of 20 or more characters x five disguises: capitals, re-punctuation, re-wrapping, another field), `K2` (a build stops; the card never reaches the store), `K3` (no entry of a fresh catalog holds a quote), `K4` (hash, new version on change), `K5` (unknown stays "not stated on the card", written values kept), `K6` (every real card, hash and language statuses) |
| Lineage both ways | `L1` (40 random graphs over two stores: `madeFrom` and `usedBy` equal a brute-force closure and are inverse of each other, unknown keys), `L2` (every entry: source, and the source's ancestors, both ways, up to the specification), `L3` (a new entry version from the old one and the new source) |
| Bundle is deterministic | `D1` (five repeats with pauses; stamped with the specification's time), `D2` (key order of the specification), `D3` (the committed specification and catalog give the committed files), `D7` (schemas, sorted inputs) |
| A different seed changes only the order | `D4` (seven seeds: permutation only, same order in he, ru, en, everything else equal, estimate and fieldable equal, at least four distinct orders), `D5` (catalog order ignores the seed), `D6` (the committed catalog) |
| Purpose and status rules | `S1` (three purposes x seven statuses incl. `rejected` x pending decision or not: placed, waiting with its entry, or refused naming the unit), `S2` (dq-037 alone is not a pending person's decision), `S3` (unknown purpose), `S4` (questions and the instruction follow the same rule), `S5` (missing and deprecated entries, all problems listed), `S6` (published scales: licence, rights decision, deprecated card) |
| Waiting and fieldable | `W1` (a ready bundle is fieldable), `W2` (`fieldable` is false exactly when something waits; `waiting_on` equals the queue entries found by walking the bundle; four causes), `W3` (no text in a waiting unit's language, no English fallback, rendering says WAITING), `W4` (consent text only as given), `G1`-`G3` (dq-007 branches, dq-024 waiting, language lists) |
| Client block | `B1` (last, labelled, marked unvalidated, own order and wording, no invented translation), `B2` (project blocks identical with and without it, three seeds, rendering identical up to the client heading), `B3` (counted in the estimate, not as items), `B4` |
| Consent first, instruction before items | `O1` (five configurations, rendering order), `O2` |
| Estimate | `E1` (60 random specifications; the boundary minutes = target is within) |
| Never overwritten on disk | `F1` |

## Defects found

Each is a `todo` test that fails now; the failing input is given.

- **D1 Complementary suppression can be defeated by combining sums.**
  `suppressCrossTab({r0:{c0:5,c1:19,c2:5,c3:20}, r1:{c0:6,c2:3},
  r2:{c0:21,c2:17,c3:6}, r3:{c0:2,c1:5,c3:3}, r4:{c0:30,c1:0,c2:24,c3:6}}, 3)`
  hides `r1|c2` but its value follows from the visible cells and all the
  sums together (rank test over the table's equations; 2 of 2000 random
  tables). `suppress.mjs` looks at one sum at a time. Test `S9`.
- **D2 A hidden cell is revealed as zero.** `suppressCrossTab({r0:{c0:0,
  c1:10, c2:0}}, 10)`: `c0` and `c2` hidden, `c1 = 10` and the row total 10
  shown, so both hidden cells are 0 (counts are not negative). The rule
  "empty cells are never shown as zero" fails by subtraction; 136 of 2000
  random tables show it. Test `S10`.
- **D3 Pilot analysis trusts the caller's claim of a decision.**
  `analyze(pilotDataset, fixedCriteria, {k:{value:10, basis:'decision'}})`
  (no decision id, no log read) runs; the output has `provisional: false`
  and a note saying "dq-006 is waiting; this value is declared for the
  synthetic test only". Nothing in `analyze` or elsewhere calls
  `decidedMinimumGroupSize`, so "the code reads the decision log and
  refuses while dq-006 is undecided" (ADR-003) is not enforced in code.
  Test `A6`.
- **D4 A dataset made from a provisional model is not provisional.**
  `generate(model)` with `model.provisional: true` writes
  `provisional: false` (the shipped model and any model). Test `A10`.
- **D5 A count below k is shown for a language group.** Model with
  `skip_rate: 0.15`, groups en 60, he 30+30, ru 60, k = 30:
  `reliability.he.<facet>.n = 21` and `reliability.en.<facet>.n = 24`, with
  alphas computed from them. The group is let through on its row count,
  and the statistics use complete cases. Test `A15`.
- **D6 A sample below k is shown by another field.** 180 respondents, k =
  200: `model_sample` says `suppressed`, but
  `descriptives.pooled[i].n_answered` is 180. Test `A16`.
- **D7 (spec owner to confirm) A pilot output can be non-provisional.**
  Pilot data, owner-fixed non-provisional criteria and a decided k give
  `output.provisional === false`, while ADR-003 is proposed (dq-035) and the
  estimator is open (dq-036). Test `A18`.
- **D8 A rejected item's reason is not kept.** A unit moved to `rejected`
  by the owner with remarks "dropped: double-barrelled in Russian" is
  catalogued with its status but not the remark (`status_history` holds
  from, to, by, at; the first entry's "why" is "catalogued from ..."). If the
  item was catalogued before, the remark reaches the change log; first
  catalogued as rejected, it does not. Test `C7`.
- **D9 A bundle can be fieldable with a block no one wrote.** (a) consent
  `{text: null, waiting: []}`: accepted, `fieldable: true`, no consent text.
  (b) a client block: its Hebrew and Russian units are placed
  `{waiting: [], reason: 'not translated by the pipeline'}`, `waiting_on`
  stays `[]` and `fieldable` is true although two of three languages lack the
  client's questions. The rule "a bundle with a waiting unit or a waiting
  consent block is not fieldable" reads waiting only through queue ids.
  Tests `W5`, `W6`.
- **D10 A rights decision is a string.** `published_scales: [{card: free,
  rights_decision: "dl-does-not-exist"}]` is accepted; `assemble` has no
  decision log. Test `S7` (design gap: the interface needs the log).
- **D11 A second version of a specification cannot be built.** `buildBundle`
  stores `bundle-<spec id>@1` whatever the specification's version; a
  specification at version 2 (new seed, new catalog versions) fails with
  "already exists with other content". Test `F2`.

Minor, not a test: `analyze(null, ...)` and `analyze(undefined, ...)` are
refused with a TypeError from a default parameter, not the refusal message
(`A1` only requires a throw there).

## Findings for the spec owner (no test freezes them)

- bundle-assembly `Order` says demographic questions the binding allows go
  at the end; the shipped interview bundle puts the role and tenure
  questions before the scale. The binding allows none today (ADR-003 open
  question 3), so this may be intended; the skill and the specification
  should say which.
- Statuses above the one a purpose names (an `interviewed` item in an
  interview bundle, a `verified` item in a pilot bundle) are accepted by the
  assembler. The skill says "a client bundle uses verified items only" but is
  silent on the others. Not tested either way.
- `decidedMinimumGroupSize` returns `{k: 1}` for an owner's option "1";
  downstream suppression refuses it (`K7`), so the reader does not need to.
  Whether the reader should refuse is the owner's call.

## Not covered, and why

- **Statistical correctness of the estimators.** The recovery test
  (`services/analysis/analysis.test.mjs`, the shipped 1500-respondent
  model) owns it; this suite runs a small model and checks rules, not
  estimates. Numeric routines are not re-tested.
- **Non-negativity attacks beyond D2**, and differencing across reports over
  time (suppress.mjs says the caller keeps groupings fixed). `S9` tests
  linear recovery only; a linear-programming bound on hidden cells is not
  built.
- **Differencing between `respondents` and `complete_cases`**, and between
  `skipped_share` and group counts: not tested; the spec does not say these
  are cells.
- **Real pilot data.** None exist; the pilot path is exercised with a
  relabelled synthetic dataset (`A11`, `A17`), which is a path test only.
- **The decision-log reader's YAML.** `K1`-`K7` use the fixed log shape the
  reader accepts (two-space keys); a folded `option: >` value, quoted
  `decided_by`, or CRLF files are not covered.
- **Catalog queue matching** (`open_decisions` from `decisions/queue.yaml`):
  checked only through the committed queue by the E2 tests; this suite does
  not vary the queue.
- **Rendering.** Only the properties that follow from the bundle's JSON
  (order, WAITING marks, client heading) are checked, not prose.
- **Hebrew and Russian text quality, consent text, the demographic
  questions:** people's work (dq-038, dq-024).
- **`catalog-update@1` and `analysis-report@1`** (agent outputs, role 8 and
  9): the evaluation sets in `evals/roles/` own them.
- **Concurrent builds** writing the same catalog.
