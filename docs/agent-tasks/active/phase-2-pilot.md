# Phase 2 (pilot branch): one construct to a reviewed item pool

## Metadata

- Branch: phase-2-pilot (cut from phase-1-core at 921222c)
- Base branch: phase-1-core, then main once dq-013 is decided
- Base commit: 921222c
- Current HEAD: the commit that adds this file
- Status: in progress; retrieval stub done; corpus not started
- Last updated: 2026-11-26
- Last agent/tool: Claude Code (desktop app)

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

## Completed

- `services/retrieval-stub/`: normalization (section 4 of the draft, with an
  input -> output table the owner's implementation must also pass),
  fragment ids as character spans, `search` (BM25, tie-break by fragment
  id, filters, `corpus_version` check), `get` (any valid span, context),
  `verify_quote` (all five reasons), `list_sources`; 27 tests.
- Binding `Paths`: the stub is no longer planned; `corpus/` is.

## In progress

Nothing.

## Remaining

1. Corpus: open-access texts for supervisor support, found and fetched by
   source-research rules (publisher, author or repository; every URL
   recorded; no shadow libraries), with source metadata. Paid sources stay
   out of the repository.
2. E9 question set (section 5 of the draft) for the corpus, with a baseline.
3. Construct analysis (role 1) -> `construct-spec@1`, with a citation check
   wired into the coordinator.
4. Panel (D13) on the specification, provisional.
5. Two writers, blind review, rights check through the coordinator.
6. Eval sets for roles 1–4 and the panel.

## Changed files

- New: `services/retrieval-stub/{normalize,retrieval,retrieval.test}.mjs`,
  this file.
- Changed: `.agents/skills/scale-factory-binding/SKILL.md`.

## Verification evidence

### Passed

- `node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs`,
  2026-11-26: 53 of 53 tests; "Skills check passed: 14 project skills on
  21 kit skills".

### Failed

None.

### Blocked or not run

- `git push` is refused by this session's permission check (tried on
  phase-1-core three times); commits here are local until pushed.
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

Build the supervisor-support corpus: list the open-access sources for the
construct in `docs/scale-factory-research-2026-11-26/sources-theory.md` and
the cards (`spos.yaml` and others), fetch each from its publisher or a
legal repository, record the URL and access, and write
`corpus/<source_id>.json` and `.txt`.
