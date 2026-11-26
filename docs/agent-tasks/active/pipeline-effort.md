# Pipeline effort: an effort level for each pipeline role

## Metadata

- Branch: pipeline-effort
- Base branch: phase-4-service (phases are not yet merged to main)
- Base commit: 741f7b0
- Status: in progress
- Last updated: 2026-11-26

## Objective

The owner asked for effort for the pipeline roles («Добавь effort для ролей
пайплайна»). `runs/<construct>/models.json` gets an effort per role, the
driver writes it into each order next to the model, and the session that
hands an order to a subagent passes both.

## Plan

Factory intake: one line, kind feature, topology `this-session`. The
change is small and touches only the driver, its tests, one run's
`models.json` and the binding.

```yaml
roles:
  - {role: implementer, runs_in: this-session, model: inherited, effort: high}
  - {role: reviewer, runs_in: subagent, context: fresh, model: fable, effort: high, after: [implementer]}
skipped_roles: {product: "the owner's request states the change", architect: "no new boundary: an optional field in an existing file", qa: "the unit and driver tests cover the field", evals: "no skill changes"}
models: {source: "binding Models, development roles (dl-007)", conflicts: []}
```

## Completed

- `services/pipeline/run.mjs`:
  - `EFFORTS` and `effortOf`;
  - `checkModels` checks the effort levels and the `effort_not_below` pairs;
  - each order (`.json`) and the report carry `effort`. With no `effort`
    in the file, every role is `inherited`, so the phase-4 snapshots the
    tests read stay valid.
- `runs/supervisor-support/models.json`: every role at high except persona
  at medium. Pairs: reviewer ≥ writers, reconciler ≥ translators, each
  panelist ≥ analyst and translators. All provisional (dq-044).
- `services/pipeline/service.test.mjs`: unit cases for the checks; the
  snapshot run's orders say `inherited`; a fresh run's order carries the
  analyst's model and effort.
- Binding `Models` and `AGENTS.md`: orders are handed on their model and
  effort.
- `decisions/queue.yaml`: dq-044, waiting for the owner.

## Open

- dq-044: the owner confirms or changes the levels.
- Effort is not part of a stored file's envelope (schema `envelope@1`
  unchanged), so a stored file does not record the effort it was made at.
  The committed order file records it.

## Next concrete step

Gates, the review on fable, then a PR into phase-4-service.
