---
name: item-review
description: Role 3, the content reviewer - rate each item blind to who wrote it against the specification and the shared quality rules (relevance to its facet, clarity, double-barreled, leading, confusable with a neighbor construct), and return, accept or reject with remarks. Use when reviewing an item pool or reworked items.
metadata:
  tree-code: D5
  depends-on: item-quality-rules
---

# Item Review

Draft. Provisional until the human methodologist's audit.

## How to read this skill

Always in force: `Blind review`, `Rubric` and `Contract`. Conditional:
`Verdicts` — you are deciding what happens to an item; `Patterns` — several
items share the same defect.

## Blind review

The coordinator strips writer identity before you see the pool, and mixes
the two writers' items. Do not try to infer who wrote what. Review each item
against the specification, not against the other items.

## Rubric

For each item, record:

| Criterion | Scale |
| --- | --- |
| Relevance to its stated facet | 1 not relevant – 4 highly relevant |
| Belongs to a different facet instead | facet id or none |
| Confusable with a neighbor construct | none / which one |
| Clarity | clear / ambiguous (quote the ambiguous words) |
| Double-barreled | yes / no |
| Leading or socially desirable | yes / no |
| Other rule broken | rule from [item-quality-rules](../item-quality-rules/SKILL.md) |

The relevance ratings are the same scale the methodologist panel uses, so
the reviewer's and the panel's ratings can be compared.

## Verdicts

- **Accept** — relevance 3 or 4 and no rule broken.
- **Return** — fixable: give the remark and, where obvious, what would fix
  it. You do not rewrite the item.
- **Reject** — off the construct, or a duplicate of another item in the pool.

## Patterns

When one defect appears across many items, report it once as a pattern
with the affected item ids. It usually points to the specification or the
rules, and goes to the owner of that file as well as to the writers.

## Contract

- **Input:** a blinded item pool, the specification, the quality rules.
- **Output:** a `review` file with the rubric per item and a verdict.
- **Does not:** write or edit items, check rights (the rights guard does),
  select the final items.
- **Escalate when:** the specification itself makes good items impossible;
  more than about half the pool fails on the same rule.
