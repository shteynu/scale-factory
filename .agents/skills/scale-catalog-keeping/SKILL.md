---
name: scale-catalog-keeping
description: Role 9, the catalog keeper - maintain the catalog of the project's items and scales and the cards of published scales, with versions, lineage, statuses, licences and the documentation step (D) of TRAPD. Use when an item or scale is published, revised, deprecated or rejected, when a scale card is added or updated, or when someone needs to trace where an item came from.
metadata:
  tree-code: D11
  depends-on: scale-domain-foundations, provenance-versioning
---

# Catalog Keeping

Draft. Provisional until the human methodologist's audit.

## How to read this skill

Always in force: `What the catalog holds` and `Contract`. Conditional:
`Publishing a version` — an item or scale moves to a status others will
rely on; `Scale cards` — adding or updating a card of a published scale;
`Documentation` — closing the TRAPD record of an item; `The catalog code` —
building the catalog or reading its entries.

## What the catalog holds

- **Items**: every version, with construct, facet, texts in all languages,
  response format, status history, the files it was produced from, and its
  licence (the project's own).
- **Scales and forms**: which item versions they contain, in which order,
  with scoring rules.
- **Scale cards** of published scales, following the card schema the
  binding names.

Rejected items stay in the catalog with their reasons, so they are not
rewritten later by accident.

## Publishing a version

Once an item or scale version is used in a bundle that reaches anyone
outside the project, it is immutable
([provenance-versioning](../shared/provenance-versioning/SKILL.md)
`Published is immutable`). A change after that is a new version with a
change log entry saying whether earlier results are affected.

## Scale cards

- Follow the card schema exactly; unknown is a valid value, a guess is not.
- Never store item texts of a published scale on the card.
- A card's licence block is updated only from the owner's or the original
  paper's terms, quoted with the URL.
- Record every URL actually opened; list what could not be checked under
  `open_questions`.

## Documentation

For each item, the catalog record links the full TRAPD trail: both
translations, the reconciliation, the decision record, persona and interview
findings, and the final texts. Missing pieces are listed, not glossed over.

## The catalog code

`services/catalog/catalog.mjs` mirrors every item and question of a run
store into a `catalog-item@1` entry with the unit's real status and
provisional flag, builds the forms (`catalog-form@1`) and indexes the cards
(`catalog-card@1`); `catalog/README.md` describes the store. Entries are
`draft` until the owner publishes them by a decision in the log; code and
agents cannot. A published entry whose source changed is reported as held,
never rewritten. Lineage (`lineage()`) reads both ways: what an entry is
made from and what is made from a file. An item's licence reads "project's
own; terms not set (dq-037)" until the owner decides dq-037. The tests are
`services/catalog/catalog.test.mjs`; the evaluation set is
`evals/roles/scale-catalog-keeping/`.

## Contract

- **Input:** item records at each status change, decision records, cards.
- **Output:** catalog entries and change log entries are written by code
  (`node services/catalog/build.mjs`, into `catalog/store/`; ADR-003,
  proposed); the agent writes a `catalog-update@1` (`schemas/`): card
  changes, each with the URL opened and a verbatim quote, change log
  records, and escalations.
- **Does not:** change an item's content or status itself; decide licences.
- **Escalate when:** a published version would need to change in place; a
  card's licence terms change.
