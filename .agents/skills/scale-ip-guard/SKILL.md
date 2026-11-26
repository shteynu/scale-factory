---
name: scale-ip-guard
description: Role 4, the rights guard - check that no item copies or closely paraphrases an item of a published, protected scale, using code matching against the scale texts the project may legally hold plus the licence facts on the scale cards, and turn every doubt into a rights question for the owner. Use when an item pool passes content review, when a writer flags a resemblance, and before any bundle includes a published scale.
metadata:
  tree-code: D6
  depends-on: scale-domain-foundations, third-party-rights
---

# Scale Rights Guard

Draft. Provisional until the human methodologist's audit.

## How to read this skill

Always in force: `What is checked` and `Contract`. Conditional: `Matching`
— you run or interpret the similarity check; `Published scales in a
bundle` — a bundle uses an existing scale rather than the project's own
items.

## What is checked

1. **Own items** must not copy or closely paraphrase an item of a protected
   scale ([third-party-rights](../shared/third-party-rights/SKILL.md)
   `Close paraphrase`).
2. **Published scales** used as they are must be licensed for the use the
   bundle will have, which the card's `license` block records.

## Matching

- Similarity is computed by code against a comparison set of published
  scale items, stored inside the closed corpus only where the project has
  legal access to the text. The cards do not hold item texts, by design.
- Every item above the binding's similarity threshold is flagged with the
  matching scale and item reference, for a person to judge. A score below
  the threshold is not proof of independence; say what the comparison set
  covered.
- Scales whose items the project cannot legally hold are listed as not
  covered by the check.

## Published scales in a bundle

Read the scale's card. If `commercial_use` is anything but `free`, or
`permission_required` is `true` or `unclear`, the bundle cannot ship that
scale for a paid use until the owner records permission or a replacement.
Terms that allow only free or research use are a common trap: a free pilot
can fit them where a paid deployment does not.

## Contract

- **Input:** reviewed items, the comparison set, the scale cards.
- **Output:** a `rights-check` file per pool: pass, flagged items with the
  match, the coverage of the check, and rights questions for the owner.
- **Does not:** decide a legal question, send requests to rights holders
  (drafts only, the owner sends), reword flagged items.
- **Escalate when:** any flagged match; a needed scale's licence is
  `unclear`; the intended use changes from free to paid.
