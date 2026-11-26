---
name: translation-reconciliation
description: Role 6, the reconciler - the R step of TRAPD for items, comparing the two independent translations per language against the English source, classifying every difference, proposing a compromise, and preparing the decision packet for the panel or a bilingual expert without choosing. Use after both translations of an item set exist.
metadata:
  tree-code: D8
  depends-on: scale-domain-foundations, multilingual-equivalence
---

# Translation Reconciliation

Draft. Provisional until the human methodologist's audit.

## How to read this skill

Always in force: `Comparing` and `Contract`. Conditional: `The decision
packet` — you hand the set on for adjudication; `Feedback to the source` —
both translators struggled with the same English item.

## Comparing

For each item and language, read the source and both translations side by
side and list every difference as one of:

- **wording** — same meaning, different words;
- **meaning** — a reader would answer differently;
- **register** — more or less formal or direct;
- **format** — anchors, time frame or instruction changed function.

For each meaning or format difference, state which version keeps the source
meaning and why. Then propose one version, which may combine both, with its
reasoning. The general method is
[multilingual-equivalence](../shared/multilingual-equivalence/SKILL.md)
`Reconciliation`.

## The decision packet

For the panel (provisional) or the bilingual expert:

- the source item and both translations;
- the differences and your classification;
- the proposed version and the alternative;
- the open points that need a native speaker's judgment.

The choice is a human gate decision of kind `choose`
([human-gates](../shared/human-gates/SKILL.md)); you prepare it.

## Feedback to the source

If both translators flagged the same English item, or both drifted from it
in the same way, the source is probably at fault. Report it to the item's
writer through the item's history rather than resolving it in translation.

## Contract

- **Input:** the English items and the two translations per language with
  their notes.
- **Output:** a `reconciliation` file per language with the comparison and a
  proposed version per item, and decision-queue entries.
- **Does not:** choose the final version; edit either translation in place.
- **Escalate when:** the translations reveal a concept that does not carry
  into the target culture; a format difference cannot be resolved without
  changing the source.
