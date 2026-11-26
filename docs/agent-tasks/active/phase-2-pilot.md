# Phase 2 (pilot branch): one construct to a reviewed item pool

## Metadata

- Branch: phase-2-pilot (cut from phase-1-core at 921222c)
- Base branch: phase-1-core, then main once dq-013 is decided
- Base commit: 921222c
- Current HEAD: the phase-2 close-out commit
- Status: phase check met, provisionally (section 9: one construct to a reviewed pool; spec approved by the panel, provisional; calibration sample deferred, dq-020). Owner-gated items remain
- Last updated: 2026-11-26
- Last agent/tool: Claude Code (desktop app), phase-2 worker session

## Objective

Skills plan, phase 2: one construct (supervisor support, dq-011
provisional) from specification to an item pool after review. The panel
approves the specification provisionally; the calibration sample for the
human methodologist is deferred to the final queue.

## User-visible outcome

- A retrieval stub behind the E9 interface, and a corpus it can search.
- A construct specification for supervisor support with checked quotes.
- Two independent item pools, a blind review, a rights check, panel
  decisions, all provisional.
- Eval sets (E5) for roles 1–4 and the panel, with a recorded baseline.

## Scope

D1–D6, D13, E5 for roles 1–4 and the panel, P1 draft (skills plan, section
9). The domain skills already exist; this phase runs them and fixes what the
run shows.

## Non-goals

- Translation and personas (phase 3); the real search (the owner's).

## Acceptance criteria

- The specification's every citation passes `verify_quote`.
- Pools, review and rights check pass the coordinator's schema checks.
- Nothing provisional is reported as verified.

## Decisions made

- dl-002 (autonomy). The owner allowed pushing every branch (chat,
  2026-11-26).

## Assumptions

- dq-011 provisional: supervisor support first.
- dq-004 open: the stub follows the E9 draft as written. It deviates in two
  places, both within "the stub": lexical BM25 in plain Node instead of
  SQLite FTS5 (no dependency, same Node as the gate), and a library instead
  of an MCP server (open question 2 of the draft).
- Everything rests on ADR-001, still proposed (dq-013).
- dq-015 provisional: texts that are legal to read but carry no open licence
  stay in `corpus/` while the repository is private.
- Corpus construct tags (`corpus/README.md`) are provisional, with dq-011.

## Completed

- `services/retrieval-stub/`: normalization (section 4 of the draft, with an
  input -> output table the owner's implementation must also pass),
  fragment ids as character spans, `search` (BM25, tie-break by fragment
  id, filters, `corpus_version` check), `get` (any valid span, context),
  `verify_quote` (all five reasons), `list_sources`; 27 tests.
- Binding `Paths`: the stub is no longer planned; `corpus/` is.
- `corpus/`: 10 open-access sources for supervisor support (Kurtessis 2017,
  Kossek 2011, Stinglhamber & Caesens 2020, QIC-WD POS summary, Eisenberger
  2010 slides, Worley 2009, HSE Support and overview pages, COPSOQ III,
  Holsblat dissertation), each with the opened URL, date, licence and
  processing; paid and library sources listed as owner requests in
  `corpus/README.md`; `services/retrieval-stub/corpus.test.mjs` checks the
  stub loads it. Corpus version 2de734544e509aed.
- E9 quality set: `evals/retrieval/supervisor-support.json`, 23 questions
  (definition, distinction, framework, measurement, school, paraphrase,
  cross-language), expected evidence as source + verbatim quote;
  `services/retrieval-stub/quality.mjs` scores any implementation through
  the interface only (a hit finds an entry when its span covers at least half
  of the quote); baseline on the stub in `evals/retrieval/baseline-stub.json`:
  recall@8 0.6957, MRR 0.6014; paraphrase and cross-language 0 (lexical stub).
  Finding: q-ss-001 ("how is perceived supervisor support defined") misses
  the Kurtessis definition in the top 8. Not tuned: the set measures, it is
  not a target. `quality.test.mjs` gates on a drop from the baseline.
- Construct analysis (role 1, this session, claude-opus-5-5):
  `runs/supervisor-support/analysis/spec-draft.json` (claims with query +
  source + quote) -> `services/pipeline/build-spec.mjs` cites only fragments
  the stub returned -> `spec-supervisor-support@1.json`: 30 claims, 39
  citations, all pass `verify_quote`; four facets (emotional, instrumental,
  informational, appreciation), six boundaries, seven neighbors, three open
  questions for the panel (structure, appreciation facet, response format),
  time frame = analyst proposal with not_found queries, three escalations
  (P6 missing, no time-frame source, no he/ru source). Stored through the
  coordinator step `specify-construct` in `runs/supervisor-support/store/`.
- Citation check in the coordinator: `contentChecks` option, run on intake,
  role outputs, transitions and reads; `services/pipeline/citations.mjs`
  fails a citation on any `verify_quote` reason, on a V/C/K code that differs
  from the corpus, on another corpus version; an uncited claim must be an
  analyst proposal or carry not_found queries. Schemas: citation +
  `corpus_version`, `query`; claim + `inference`, `not_found`; spec +
  `open_questions`, `escalations`; new `panel-rating@1`, `panel-decision@1`.
- Spec pipeline (`spec-pipeline.mjs`): specify-construct, three blind panel
  steps, `combineRatings` (unanimous approve / revise / reject / split),
  proposed -> approved only by role methodologist-panel, provisional, guard:
  a unanimous decision on that version. Item pipeline: `write-items-a/-b`
  steps (the output's writer must match). `pilot-run.mjs` drives the run
  from the repository store; `file-roles.mjs` lets subagents act as roles.
- Rights guard as code (`rights-guard.mjs`): comparison set of 22 published
  items quoted verbatim from the corpus (`corpus/comparison/`), referent
  words unified, max of word and trigram Dice, threshold 0.6 provisional
  (dq-016); coverage lists what is not covered.

- Panel (D13), provisional: round 1 on v1 and round 2 on v2, all three
  approve_with_changes (30, then 28 changes), outcome revise; v2 and v3
  written by `revise-construct` (v3 adds `handoff_notes`). Round 3 on v3
  (brief `panel-spec-v3.md`, which adds that non-defect refinements go under
  escalations): unanimous approve, no changes; the coordinator moved the spec
  to `approved` as v4, provisional (`panel-decision-spec-supervisor-support-v3`,
  dq-017 provisional_choice approve). Models (dq-009): psychometrician fable,
  subject expert sonnet, cross-cultural haiku.
- E5 eval sets (`evals/roles/`, graders `services/evals/`): construct
  analysis, item writing, item review, rights guard, panel; dev and holdout,
  injection cases in each agent role. Baselines recorded (runs_per_case 1):
  construct-analysis opus 3/3 (ca-002 escalates: no burnout source),
  item-writing sonnet 3/3, item-review opus 2/2 (item accuracy 1.0),
  methodologist-panel fable 3/3, rights guard (code) 2/2.
- Writers on spec v4 (dq-009): writer-a sonnet, writer-b fable, 20 items
  each (5 per facet), no escalation; writer-b flagged 3 items itself
  (`close_to_existing`). `pilot-run.mjs write`: both pools stored through
  `write-items-a/-b`, 40 item units in `draft`.
- Blind packet defect found and fixed: packet v1 listed items under the
  writers' ids (`ss-emotional-a1`), which name the writer. `blindId` (hash of
  packet id and item id) now names every packet item; review and rights
  files rate aliases and the guards map them back; `packetKey` gives the
  mapping for reports. v1 stays on record (append-only store), superseded by
  v2, never reviewed. A writer's own resemblance flag now holds the item in
  draft as a rights question (scale-ip-guard), whatever the code match says.
- Review (opus, blind, packet v2): 22 accept, 7 return, 11 reject (all
  near-duplicates). Rights check (code, packet v2): one flag, ss-emotional-b1
  at 0.615 to COPSOQ III SSX1. `pilot-run.mjs review` then moved 19 items to
  `reviewed` (provisional): emotional 4, instrumental 4, informational 7,
  appreciation 4. Held in draft: 18 not accepted, ss-emotional-b1 (rights),
  ss-instrumental-b1 and ss-appreciation-b2 (writer flags) -> dq-018.
  Reviewer patterns: inner-state verbs in appreciation, traced to the
  definition ("notices and values") -> dq-019; double "need" after the need
  condition; conditions not everyone meets where there is no not-needed
  option. Gap: only one reviewed emotional item without the need condition
  (ss-emotional-a2); the specification asks for two (format/facet check).
- Calibration sample (`services/pipeline/calibration.mjs`): code-drawn,
  deterministic, blind to the agents; the phase-2 draw is
  `runs/calibration/sample-phase-2.json` (40 of the proposed 50 items, 2 of 3
  decided spec versions); calibration itself is deferred to the end (dq-020).

## In progress

Nothing.

## Remaining

1. Owner requests from `corpus/README.md`: the paid and library sources
   (above all P6, Eisenberger et al. 2002, perceived supervisor support) and
   the Russian Smirnova 2015 article blocked by the network filter.
2. dq-018 (owner): the three held rights questions; on `independent`, run
   advanceReviewed again for those items.
3. Rework of returned items: the item-writing skill sends returns to the
   writer for a new version; the pipeline has no rework step yet (phase 4,
   "no manual steps"). It would also close the unconditioned-emotional gap.
4. dq-019 (appreciation definition wording), dq-017 (spec approval at
   audit), dq-020 (calibration), dq-009 (models), dq-016 (rights threshold).

## Changed files

- New: `services/retrieval-stub/{normalize,retrieval,retrieval.test}.mjs`,
  this file; `corpus/` (README and 10 sources);
  `services/retrieval-stub/corpus.test.mjs`.
- Changed: `.agents/skills/scale-factory-binding/SKILL.md`,
  `decisions/queue.yaml` (dq-015).

## Verification evidence

### Passed

- `node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs`,
  2026-11-26: 53 of 53 tests; "Skills check passed: 14 project skills on
  21 kit skills".

- Same command after the corpus, 2026-11-26: 57 of 57 tests; skills check
  passed.
- Same command after the E9 quality set, 2026-11-26: 63 of 63 tests;
  skills check passed.
- Same command after the spec, citation check and rights guard,
  2026-11-26: 76 of 76 tests; skills check passed.
- Same command after panel round 3 and the E5 baselines, 2026-11-26: 86 of
  86 tests; skills check passed.
- Same command after blind ids and writer flags, 2026-11-26: 88 of 88
  tests; skills check passed.
- Same command at the phase-2 close-out, 2026-11-26: 89 of 89 tests;
  skills check passed.

### Failed

None.

### Blocked or not run

- Push: refused until 2026-11-26, because `"Bash(git push *)"` was in the
  deny list of the owner's global settings (deny beats allow). The owner
  removed it; both branches are on GitHub since then.
- Cross-language search: the stub is lexical and cannot do it; the draft
  requires it of the real implementation.

### Environment

macOS, Node 22.23.3, zsh.

### Residual risk

- Page numbers and section paths are not extracted (null and []).
- The stub holds only the current version of each source.

## Failed approaches

None yet.

## Known risks

- Normalizer gap for dq-004: U+2011 (non-breaking hyphen) is not unified
  with "-", so quotes from the 2010 slides must keep it verbatim.
- Subagent roles are told not to read other roles' outputs; nothing enforces
  it beyond the instruction (independence is by brief, not by sandbox).

- The spec files' `produced_at` (15:00, 17:00, 18:30Z) were written by hand
  in the drafts, not read from the clock, and are later than the real time of
  the run (the psychometrician noticed). Provenance defect; future specs take
  the time from the clock.
- Eval grading keys (`expect`) sit in the same `set.json` the eval agents
  read; they were told not to read it, and the set `description` names what
  the defective and injected fixtures contain (the panel eval agent saw it).
  Split keys from inputs before the next baseline.
- One agent ran all cases of a set in sequence, runs_per_case 1: the
  baselines are single samples.
- Blind ids are a deterministic hash, not a secret: a reviewer who knew the
  id scheme and the packet id could recompute them. Independence remains by
  brief.
- dq-005: whether an agent panel is accepted is unresolved.
- Hebrew minimum quote length is open (draft, open question 4).

## Approval gates

- dq-013 before merging; dq-004 before the stub is final.

## Questions requiring an owner decision

- dq-004, dq-011, dq-013, dq-014; from this phase dq-016 to dq-020 (dq-018 blocks three items).

## Next concrete step

Phase 3 (languages and personas) on a new branch `phase-3-languages` cut
from this one, with its own task file: the 19 reviewed supervisor-support
items into Hebrew and Russian (roles 5 and 6, D7-D9, U7, U8), then the
persona report.
