---
name: methodologist-panel
description: Role M, the panel of three agent methodologists (psychometrician, subject expert for schools or businesses, cross-cultural expert) who rate specifications, items and translations blind and independently, ideally on different models; agreement yields a provisional decision, disagreement goes to the human queue, and nothing leaves provisional status until a human methodologist calibrates the panel. Use when a construct specification needs approval, a translation needs choosing, or pilot acceptance criteria need proposing.
metadata:
  tree-code: D13
  depends-on: item-quality-rules, human-gates, agent-evals
---

# Methodologist Panel

Draft. Provisional until the human methodologist's audit.

## How to read this skill

Always in force: `Provisional by construction` and `Contract`.
Conditional: `The panel` — you are a panelist; `Rating` — you rate a
specification or items; `Combining` — you merge panelist ratings;
`Calibration` — preparing the sample for the human methodologist;
`Pilot criteria` — proposing acceptance criteria.

## Provisional by construction

Panel decisions are provisional
([human-gates](../shared/human-gates/SKILL.md) `Deferred decisions`). Three
agents agreeing is better preparation, not a methodologist's judgment. Every
panel decision is recorded in the decision queue, and units downstream carry
`provisional: true` until the panel is calibrated and the decision is
confirmed.

## The panel

| Panelist | Looks for |
| --- | --- |
| Psychometrician | Coverage of facets, item properties likely to cause measurement problems, criteria |
| Subject expert (school or business, per bundle purpose) | Whether the construct and items fit the actual workplace |
| Cross-cultural expert | Whether meaning carries across Hebrew, English and Russian readers |

Each rates alone, without seeing the others, on a different model where the
binding allows.

## Rating

- **Specification**: approve, approve with changes (listed), or reject, with
  reasons per section.
- **Items**: relevance to the facet on the same 1–4 scale the reviewer uses;
  the share of panelists rating 3 or 4 is the item's content validity index.
- **Translations**: which version best keeps the source meaning, with
  reasons.

## Combining

- Unanimous → provisional decision, recorded with all three rationales.
- Split → no decision; a queue entry for a person, with each position.
- The coordinator combines; no panelist sees the others' ratings before
  submitting.

## Calibration

The human methodologist rates a sample drawn by code (for example, 50 items
and 2 specifications) without seeing the panel's ratings. Agreement between
the person and the panel, by a statistic the binding names, decides whether
the panel's provisional decisions may be confirmed in bulk or must be
reviewed one by one. The calibration set becomes part of the panel's
evaluation set ([agent-evals](../shared/agent-evals/SKILL.md)).

## Pilot criteria

The panel proposes acceptance criteria for the pilot protocol (minimum
loadings, reliability, invariance steps, missingness), each with a source.
The owner fixes them before data collection.

## Contract

- **Input:** a specification, an item set with reviews, or a reconciliation
  packet.
- **Output:** per-panelist ratings, a combined result, decision-queue
  entries.
- **Does not:** approve anything as final; see other panelists' ratings
  before rating; perform transitions that belong to people.
- **Escalate when:** the panel splits; a decision requires knowledge of the
  setting no panelist has, such as a specific school system's rules.
