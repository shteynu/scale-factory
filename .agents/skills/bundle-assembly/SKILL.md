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
  `verified` items only. An interview bundle (cognitive interviews before
  the pilot; added by ADR-003, provisional under dl-005) uses `translated`
  items.
- A unit one status below the one its purpose allows, with a person's
  decision pending on it in the queue, is placed marked `waiting` with that
  decision; any other unit below the allowed status makes the assembler
  refuse. A bundle with a waiting unit or a waiting consent block is not
  fieldable, and every output says so.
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

A versioned file (`bundle-spec@1`, `schemas/`; specifications in
`catalog/bundle-specs/`) naming: purpose (interview, pilot or client),
languages, the consent block (its text, or the decisions it waits on), the catalog
versions of every scale and form, modules on or off, the client block if
any, the seed, and the target completion time. The assembler refuses a
specification that references a version the purpose does not allow.

The assembler is `services/bundle/assemble.mjs`; `node
services/bundle/build.mjs <spec>` writes the bundle into `catalog/store/`
and a rendered questionnaire per language into `catalog/bundles/`. Supervisor
forms `*/m` and `*/f` (dq-007, provisional) become branches on the gender
question; the answers it leaves open wait on dq-024. The tests are
`services/bundle/bundle.test.mjs`; the evaluation set is
`evals/roles/bundle-assembly/`.
