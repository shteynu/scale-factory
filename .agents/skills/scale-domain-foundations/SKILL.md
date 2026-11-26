---
name: scale-domain-foundations
description: Vocabulary and ground rules of the scale factory - construct, facet, item, scale, form, bundle, response format; validity as a property of score interpretations backed by data rather than of item text; the item as the unit of work and its statuses; and the scale card. Read before any domain role skill, and whenever a discussion of scales, items or validity needs shared terms.
metadata:
  tree-code: D1
  depends-on: agent-foundations, pipeline-artifacts
---

# Scale Domain Foundations

Draft. Domain rules are provisional until the human methodologist's audit
(see `scale-factory-binding`).

## How to read this skill

Always in force: `Vocabulary` — every other domain skill uses these terms;
`Validity lives in data` — it bounds what any agent may claim about an item;
`The item as unit of work` — it maps the pipeline mechanism onto this
project. Conditional: `Item statuses` — your step changes an item's status;
`Scale cards` — you read or write a card about an existing scale.

## Vocabulary

| Term | Meaning here |
| --- | --- |
| Construct | The attribute a scale is meant to measure (for example, perceived supervisor support). Defined by a construct specification |
| Facet | A distinct part of a construct that the specification names; every item belongs to exactly one facet |
| Neighbor construct | A related construct an item could be confused with; named in the specification so items can be kept apart from it |
| Item | One statement or question with its response format, written in the English source and translated to Hebrew and Russian |
| Response format | The answer options: number of points, anchor labels, type (frequency, agreement, intensity) |
| Time frame | The period the person reports on ("over the past four weeks") |
| Scale | A set of items scored together for one construct or facet |
| Form | A version of a scale: full or short |
| Bundle | An assembled questionnaire: ordered blocks of scales or forms, plus any client block |
| Pool | All candidate items for a construct before selection |

## Validity lives in data

Validity is a property of interpreting scores for a purpose, supported by
evidence: content review, how people understand the items, factor
structure, reliability, relations with other measures, equivalence across
languages. Item text alone proves none of these. Therefore:

- No agent calls an item or a scale "valid", "reliable" or "validated" on
  the strength of its wording, a panel's agreement or a persona probe.
- `Verified` is reached only through pilot data, analyzed against criteria
  fixed before the pilot, and confirmed by the owner.
- Before that, the strongest honest claim is "passed review", "passed
  cognitive interviews", "in pilot".

## The item as unit of work

The pipeline's unit of work
([pipeline-artifacts](../shared/pipeline-artifacts/SKILL.md)) is the
item. An item record carries: a stable id, its construct and facet, the
English source text, translations, response format and time frame, the
writer's rationale, every review, its status history, and provenance. The
construct specification and the scale card are supporting files with their
own ids and versions.

## Item statuses

| From | To | Performed by |
| --- | --- | --- |
| — | `draft` | item writer |
| `draft` | `reviewed` | content reviewer and rights guard, both passing |
| `reviewed` | `translated` | methodologist panel, provisionally, choosing the reconciled translation |
| `translated` | `interviewed` | people: cognitive interviews with live participants |
| `interviewed` | `in_pilot` | the owner admits the item to the pilot |
| `in_pilot` | `verified` | pre-registered criteria on pilot data, confirmed by the owner |
| `in_pilot` | `rejected` | the same criteria, confirmed by the owner |
| any before `verified` | `draft` | return with remarks; the original writer reworks it |

Transitions after `translated` belong to people
([human-gates](../shared/human-gates/SKILL.md)); the coordinator refuses
them from any agent.

## Scale cards

A card describes an existing published scale: what it measures, its forms,
response format, validated languages, licence and sources. The schema is
`CARD_SCHEMA.md` at the path the binding names. Two rules travel with it:

- A card never contains the item texts of a scale; it says where they are
  published.
- A language counts as `validated` only with a citation to a psychometric
  validation study of that language version.
