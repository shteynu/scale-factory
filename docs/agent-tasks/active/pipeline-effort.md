# Pipeline effort: an effort level for each pipeline role

## Metadata

- Branch: pipeline-effort, then persona-effort (from main at e0b9f4b), then confirm-dq-045 (from main at bd31f17)
- Base branch: phase-4-service (phases are not yet merged to main)
- Base commit: 741f7b0
- Status: done; pipeline-effort merged into main (shteynu/scale-factory#6, e0b9f4b), persona-effort merged into main (shteynu/scale-factory#7, bd31f17); dq-045 confirmed (dl-044)
- Last updated: 2026-11-27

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
- `runs/supervisor-support/models.json`: every role at high (persona
  raised from medium, dq-045). Pairs: reviewer ≥ writers, reconciler ≥ translators, each
  panelist ≥ analyst and translators. Confirmed by the owner (dq-044, dl-008).
- `services/pipeline/service.test.mjs`: unit cases for the checks; the
  snapshot run's orders say `inherited`; a fresh run's order carries the
  analyst's model and effort.
- Binding `Models` and `AGENTS.md`: orders are handed on their model and
  effort.
- `decisions/queue.yaml`: dq-044, decided; `decisions/log.yaml`: dl-008.
- Code review (fable, high): pass with fixes. Fixed: the pairs now cover
  panelists over the reconciler and the analyst over the writers; `effort:
  null` reports instead of crashing; inherited object keys and malformed
  pairs are refused; ADR-002 and the binding name effort and where the
  applied level is recorded.
- dq-045 (persona): the owner left the choice to the agent («реши сам»).
  The agent chose `raise`, its own recommendation: persona at high, with
  pairs persona ≥ writer-a, writer-b and writer-q. Recorded as the
  provisional choice; an agent does not decide for the owner (AGENTS.md,
  rule 2). The owner then confirmed it («Подтверждаю dq-045», dl-044;
  numbered after the phase-5 branch's dl-009 to dl-043).

## Open

- Effort is not part of a stored file's envelope (schema `envelope@1`
  unchanged): a subagent cannot check its own effort. The order shows the
  assigned level only, and is rewritten while it is open; the handing
  session records the applied model and effort (binding `Models`).

## Next concrete step

None on this line. When the phase-5 branch next takes main, its dq-045 (still `keep`, waiting, from before persona-effort) takes main's decided entry.
