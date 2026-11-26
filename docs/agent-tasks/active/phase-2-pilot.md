# Phase 2 (pilot branch): one construct to a reviewed item pool

## Metadata

- Branch: phase-2-pilot (cut from phase-1-core at 921222c)
- Base branch: phase-1-core, then main once dq-013 is decided
- Base commit: 921222c
- Current HEAD: the commit that adds this file
- Status: in progress; retrieval stub and supervisor-support corpus done (both branches local only: push refused)
- Last updated: 2026-11-26
- Last agent/tool: Claude Code (desktop app), corpus session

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

## In progress

Nothing.

## Remaining

1. Owner requests from `corpus/README.md`: the paid and library sources
   (above all P6, Eisenberger et al. 2002, perceived supervisor support) and
   the Russian Smirnova 2015 article blocked by the network filter.
2. E9 question set (section 5 of the draft) for the corpus, with a baseline.
3. Construct analysis (role 1) -> `construct-spec@1`, with a citation check
   wired into the coordinator.
4. Panel (D13) on the specification, provisional.
5. Two writers, blind review, rights check through the coordinator.
6. Eval sets for roles 1–4 and the panel.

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

### Failed

None.

### Blocked or not run

- `git push` is refused by the permission check (phase-1-core, three times
  in the previous session). In a new session on 2026-11-26, with the allow
  rules in `.claude/settings.json`, `git push origin phase-1-core` was
  refused again ("Permission to use Bash ... has been denied"). Per the
  owner's instruction no other form was tried; `phase-2-pilot` was not
  pushed. Both branches are local only: phase-1-core 921222c, phase-2-pilot
  at the corpus commit.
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

- dq-005: whether an agent panel is accepted is unresolved.
- Hebrew minimum quote length is open (draft, open question 4).

## Approval gates

- dq-013 before merging; dq-004 before the stub is final.

## Questions requiring an owner decision

- dq-004, dq-011, dq-013, dq-014.

## Next concrete step

Write the E9 question set (section 5 of the ADR-E9 draft) for the
supervisor-support corpus: questions with expected evidence as a source and
a quote, never a fragment id; measure recall@k and MRR on the stub and
record the baseline. The owner pushes both branches (or fixes the push
permission) before or alongside.
