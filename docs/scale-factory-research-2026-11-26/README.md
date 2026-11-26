# Scale factory — staging research, 2026-11-26

**The first research for this project.** This folder holds the founding
materials of the scale factory: a catalog of workplace-wellbeing scales and an
agent pipeline that writes and validates questionnaire items in Hebrew, English
and Russian, for schools and businesses. It was staged in the Shalomut
repository (`shalomut-map-demo`, branch `claude/brave-lamport-j5pflg`) and
moved here unchanged on 2026-11-26; this README is the only file edited since.
The files keep their original wording, so "here" in older text may mean
Shalomut.

Written in Russian and English as produced; the scale cards are YAML.

## Contents

| File | What it is |
| --- | --- |
| [`CARD_SCHEMA.md`](CARD_SCHEMA.md) | Schema of one scale card: construct, items, response format, per-language validation status, licence, sources |
| [`cards/`](cards/) | 16 scale cards: SMBM, WHO-5, UWES, COPSOQ III, HSE Indicator Tool, QWI, OCS, ICAWS, Rizzo RC/RA, BITS, Edmondson psychological safety, SPOS, TIS-6, Global Job Embeddedness, NSQ, newcomer-adjustment indicators |
| [`sources-methodology.md`](sources-methodology.md) | 75 sources on scale development, item writing, translation and adaptation, and validation |
| [`sources-theory.md`](sources-theory.md) | 82 sources on the theory of nine constructs and on psychosocial-risk frameworks |
| [`free-alternatives-theory.md`](free-alternatives-theory.md) | Legal free alternatives for the 49 paid or library-only rows of the theory list: 14 same text free (6 partial), 33 substitutes, 2 none; ISO 45003 stays paid |
| [`free-alternatives-methodology.md`](free-alternatives-methodology.md) | Legal free alternatives for the 41 paid or library-only rows of the methodology list: 4 same text free, 10 publisher sample chapters, 17 substitutes, 10 none; none of the five essentials is paid |
| [`skills-plan.md`](skills-plan.md) | Plan of 35 agent skills in three layers (universal, domain, project binding), with phases and the working mode: state lives in Git, the session is replaceable, human decisions are deferred to a queue |
| [`adr-e9-retrieval-contract.md`](adr-e9-retrieval-contract.md) | Draft ADR: the contract for searching the literature (fragment ids as text spans, `search` / `get` / `verify_quote` / `list_sources`, normalization, evaluation set). The owner implements the search |
| [`agent-pipeline.html`](agent-pipeline.html) | The same plan drawn: roles, human decisions, item statuses, engineering team, skill layers, working mode |

## How far to trust it

- Every card field cites a URL that an agent opened; what could not be verified
  is listed in each card's `open_questions`. Four cards (TIS-6, Global Job
  Embeddedness, NSQ, newcomer-adjustment) were first filled from search
  snippets and then re-verified against primary pages.
- Several originals were paywalled; their figures come from secondary sources
  and are marked so.
- No card contains item texts of any scale, by design: most are copyrighted.
- Nothing here has been reviewed by a methodologist.

## The one finding that concerns Shalomut now

The Shirom–Melamed Burnout Measure is part of the research instrument
(`src/lib/research-instrument.ts`). The authors' published terms allow it only
for noncommercial educational or research use, "no one is charging anyone a
fee" — see [`cards/smbm.yaml`](cards/smbm.yaml), `license`. A free pilot fits
those terms; charging a school does not, without the authors' written
permission or a replacement scale. Recorded as item 27 of
`docs/open-decisions.md` in the Shalomut repository (`shalomut-map-demo`),
which did not move with this folder.
