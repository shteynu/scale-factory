# ADR-001: Pipeline files, schemas and the coordinator

- **Status:** proposed, waiting for the owner (dq-013). Code built on it in
  branch `phase-1-core` is provisional; merging it to `main` is the owner's
  decision.
- **Date:** 2026-11-26.
- **Skills:** pipeline-artifacts (U2), human-gates (U3), orchestration (E6),
  architecture-decisions (E1), qa-testing (E4); scale-domain-foundations (D1).

## Context

The skills plan, phase 1, ends with a dry run: stub roles pass a file by
schema, and a person's transition is blocked. That needs three things the
repository did not have: a persisted file format, schemas for the files the
first four roles exchange, and a coordinator that enforces the transitions.
The kit fixes the rules (envelope with provenance, finite statuses, refusal
of person transitions, visible failure, idempotent steps) but not the
format or the technology.

Constraints: the project gate already runs on Node 22 with no dependencies;
the kit repository is private, so CI is not available yet (dq-012); a person
must be able to audit a file without tools.

## Options

1. **JSON files, JSON Schema subset, dependency-free Node coordinator.**
   Readable; validation is code on both sides; no supply-chain surface. Cost:
   a small validator to maintain, limited to the keywords the schemas use.
2. **YAML files with a full JSON Schema library (for example, Ajv).** Nicer
   to read; full schema language. Cost: npm dependencies and a lockfile in a
   project that has none; YAML parsing quirks.
3. **A database as the store.** Querying is easier. Cost: state no longer
   lives in Git, which the plan's autonomous mode relies on.

## Decision

Option 1.

- Every pipeline file is JSON with the `envelope@1` fields: `id`, `version`,
  `schema`, `produced_by {role, skill}`, `model`, `inputs`, `produced_at`,
  `status`, `provisional`, `transitions`, `content`.
- Schemas live in `schemas/<name>@<version>.json`. A file schema is
  `allOf` the envelope and its own `content`. The first set:
  `construct-spec@1`, `item-pool@1`, `item@1` (the unit), `review-packet@1`,
  `review@1`, `rights-check@1`.
- The validator (`services/pipeline/validate.mjs`) implements only the
  keywords the schemas use and throws on any other keyword, so a schema can
  never check less than it says.
- A run's state is a directory: immutable `files/<id>@<version>.json`,
  `steps/<key>.json` by idempotency key, and append-only logs of
  transitions, attempts and refusals. Resuming reads the directory.
- The coordinator (`services/pipeline/coordinator.mjs`) takes a definition
  (statuses, transitions with their actor, steps with accepted and produced
  schemas). A role is a function from input files to output files; it never
  receives the coordinator. Outputs are checked for schema, the step's
  status, the role and skill, exact `inputs`, inherited `provisional`, and
  the absence of role-written transitions.
- A transition the definition gives to a person is refused to every role
  and to code; a person's transition also needs a decision-log entry by the
  named owner.
- The item pipeline (`services/pipeline/item-pipeline.mjs`) encodes the item
  statuses of D1. `draft -> reviewed` is code, guarded by an accepting
  review and a passing rights check.

## Consequences

- Easier: auditing a unit by reading files; proving the gate properties in
  tests; replacing stub roles with agents without touching the coordinator.
- Harder: any new schema keyword needs validator support first; YAML-only
  files (the decision queue and log) are read by a narrow reader.
- Must be maintained: schemas as contracts, versioned; the consumer-first
  rollout of architecture-decisions applies to every change.
- Would make this wrong: files too large to review by hand, or many
  concurrent writers to one run directory (the store assumes one
  coordinator per run).

## Open questions

1. A review verdict `reject` (off the construct, a duplicate) has no status
   in D1; the item stays `draft` with the verdict recorded (dq-014).
2. Where finished runs live in the repository (for example `runs/`) is
   decided with the first real run in phase 2.
