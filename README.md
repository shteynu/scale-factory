# scale-factory

An agent pipeline that writes, reviews, translates and validates
questionnaire items for workplace scales in English, Hebrew and Russian, for
schools and businesses, and a catalog of items and published scales.

Status: skills and design only. No service, schemas or catalog yet; every
domain rule is provisional until a human methodologist's audit.

## Layout

| Path | What it is |
| --- | --- |
| `AGENTS.md` | Rules and skill routing for every agent; `CLAUDE.md` imports it |
| `.agents/skills/shared/` | Universal skill kit (layers U and E), pinned submodule of `shteynu/agent-skills` |
| `.agents/skills/` | Project skills: domain pack D1–D13 and the binding P1 |
| `decisions/queue.yaml` | Decisions waiting for a person, with provisional choices |
| `decisions/log.yaml` | Decisions people have made |
| `docs/scale-factory-research-2026-11-26/` | Research moved from Shalomut: scale cards, sources, skills plan, retrieval contract draft, pipeline diagram |
| `scripts/check-skills.mjs` | Project gate |

## Skills

Domain pack, one skill per role of the pipeline:

| Code | Skill | Role |
| --- | --- | --- |
| D1 | `scale-domain-foundations` | vocabulary, item statuses, scale cards |
| D2 | `construct-analysis` | 1 · construct analyst |
| D3 | `item-quality-rules` | rules shared by roles 2 and 3 |
| D4 | `item-writing` | 2 · item writers |
| D5 | `item-review` | 3 · content reviewer |
| D6 | `scale-ip-guard` | 4 · rights guard |
| D7 | `item-translation` | 5 · translators |
| D8 | `translation-reconciliation` | 6 · reconciler |
| D9 | `respondent-personas` | 7 · simulated participants |
| D10 | `psychometric-analysis` | 8 · psychometrician |
| D11 | `scale-catalog-keeping` | 9 · catalog keeper |
| D12 | `bundle-assembly` | questionnaire assembly |
| D13 | `methodologist-panel` | M · agent panel, provisional decisions |
| P1 | `scale-factory-binding` | who decides, paths, models, values, kit pin |

None has an evaluation set yet, so by the kit's own rule all are drafts.

## Setup

```bash
git clone --recurse-submodules https://github.com/shteynu/scale-factory
```

The kit `shteynu/agent-skills` is a public repository (dl-006); cloning it
needs no access of its own. In Claude Code the kit is also enabled as the
project plugin `agent-skills@shteynu` (`.claude/settings.json`).

## Checks

```bash
node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs && node scripts/check-boundaries.mjs
```

The gate runs the kit's tree checks over project and kit skills together,
and checks that the binding's kit pin matches the submodule, that
`AGENTS.md` routes to every project skill, and that the binding's paths
exist. CI (`.github/workflows/gate.yml`) runs the same gate on every push
and on pull requests into main. The kit is public (dl-006, closing dq-012),
so the checkout needs no token; it fetches the full history, because the
driver tests read pinned commits (dq-035).
