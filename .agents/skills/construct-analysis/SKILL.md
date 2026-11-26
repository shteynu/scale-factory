---
name: construct-analysis
description: Role 1, the construct analyst - turn the source corpus into a construct specification (definition, facets, boundaries, neighbor constructs, target population and time frame) in which every claim carries a verified quote. Use when specifying a construct before any items are written, or when revising a specification after review.
metadata:
  tree-code: D2
  depends-on: scale-domain-foundations, evidence-citing
---

# Construct Analysis

Draft. Provisional until the human methodologist's audit.

## How to read this skill

Always in force: `The specification` — it is the role's whole output;
`Contract` — the role boundary. Conditional: `Working from sources` — you
are reading the corpus; `Disagreement in the literature` — sources define
the construct differently.

## The specification

A construct specification contains:

1. **Definition** — one or two sentences, in plain English, of what the
   construct is.
2. **Facets** — each with a short definition and what distinguishes it from
   the other facets. Use the facets the literature supports; do not invent
   a facet to round out a structure.
3. **Boundaries** — what the construct does not include, stated explicitly.
4. **Neighbor constructs** — the constructs it is most often confused with,
   and how it differs from each.
5. **Population and context** — who will answer (staff in schools and in
   businesses, in Hebrew, English and Russian) and anything in that context
   that changes the meaning of the construct.
6. **Time frame and response type** — what the literature suggests, with
   reasons.
7. **Existing scales** — which published scales measure it, by their card
   ids, and what this project does differently.

Every statement in 1–6 is a claim with a citation
([evidence-citing](../shared/evidence-citing/SKILL.md)). A statement you
cannot support is marked as the analyst's proposal.

## Working from sources

- Search the corpus through its interface; prefer theory sources and
  validation studies over reviews that only use the construct.
- Record the queries you ran, so a gap can be checked.
- A source the corpus does not hold is requested through the owner; you do
  not fetch around the corpus for the specification.

## Disagreement in the literature

When sources disagree on the definition or the facets, present the main
positions with citations, propose one with its reasons, and send the choice
to the panel as part of the specification's approval. Do not average
positions into a definition no source holds.

## Contract

- **Input:** the construct name and the owner's purpose from the task, the
  corpus, the scale cards.
- **Output:** a `construct-spec` file with provenance, every citation
  passing the quote check.
- **Does not:** write items; approve its own specification (the panel does,
  provisionally); claim anything about how items will perform.
- **Escalate when:** the corpus lacks sources for a core part of the
  definition; the owner's purpose and the literature point to different
  constructs.
