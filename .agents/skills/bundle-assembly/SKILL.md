---
name: bundle-assembly
description: Rules for assembling a questionnaire bundle from catalog versions - block order, full or short forms, optional modules, a client's own block kept separate and marked unvalidated, all three languages in parallel, and a deterministic assembler where the same input always yields the same questionnaire. Use when specifying or changing the assembler, or when composing a bundle for a pilot or a client.
metadata:
  tree-code: D12
  depends-on: scale-catalog-keeping
---

# Bundle Assembly

Draft. Provisional until the human methodologist's audit.

## How to read this skill

Always in force: `Determinism` and `What a bundle may contain`.
Conditional: `Order` — composing or changing a bundle's layout; `Client
blocks` — a client adds their own questions; `The bundle specification` —
writing the input to the assembler.

## Determinism

The assembler is code. Given the same bundle specification and the same
catalog versions, it produces byte-identical questionnaires in every
language. Any randomization of item order is seeded, and the seed is part
of the specification.

## What a bundle may contain

- Catalog versions of the project's scales, at a status the bundle's purpose
  allows: a pilot bundle may use `in_pilot` items; a client bundle uses
  `verified` items only.
- Published scales only where the card's licence covers the bundle's use and
  the rights guard has passed it.
- A client block, under the rules below.

## Order

- Instructions and consent first; demographic questions the binding allows,
  at the end.
- General before specific; the most sensitive scales after neutral ones.
- Items of one scale stay together under one instruction and one time
  frame.
- Total length is checked against the estimated completion time in the
  specification.

## Client blocks

A client's own questions go in a separate, labeled block after the
project's scales. They are not reviewed, translated or validated by the
pipeline unless commissioned, and every output marks them as such. They
never change the wording or order of the project's scales.

## The bundle specification

A versioned file naming: purpose (pilot or client), languages, the catalog
versions of every scale and form, modules on or off, the client block if
any, the seed, and the target completion time. The assembler refuses a
specification that references a version the purpose does not allow.
