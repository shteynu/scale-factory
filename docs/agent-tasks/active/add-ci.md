# Add CI: the project gate on GitHub Actions

## Metadata

- Branch: add-ci (from main at 629ac0b)
- Base branch: main
- Base commit: 629ac0b
- Status: done; merged into main (bcd5e90); green on GitHub on add-ci (run 46003092292) and on main (run 46003152362)
- Last updated: 2026-11-27

## Objective

The owner asked for CI («Добавь CI»). The kit became public (dl-006,
closing dq-012), so a GitHub Actions run can check out the submodule with
no token.

## Plan

Factory intake: small, kind feature, topology `this-session`; one workflow
file and the docs that said there was no CI.

## Completed

- `.github/workflows/gate.yml`: on every push and on pull requests into
  main, Node 22, checkout with submodules and full history (the driver
  tests read 492a402 and db56b9b, dq-035), then the tests, check-skills and
  check-boundaries. Read-only token permissions; a newer push on the same
  ref cancels the older run.
- README `Checks`: the full gate command and the CI note; AGENTS.md
  verification matrix: CI runs the second row; `main.md`: the "no CI"
  line replaced.

## Open

- The kit's own gate is not run here; it belongs in shteynu/agent-skills.
- Branch protection on main is not available: GitHub refuses it for a
  private repository on the free plan ("Upgrade to GitHub Pro or make this
  repository public", HTTP 403). It needs GitHub Pro or a public
  repository, both the owner's choice.
- Slow tests on phase-5: `services/pipeline/person-decisions.test.mjs`
  (driver on copies of the run) takes about 8 minutes, locally and in CI
  (run 46005459662: job about 10.5 minutes). The job timeout was raised
  from 15 to 30 minutes; making those tests faster is the phase-5 line's.

## Next concrete step

None on this line. Requiring the gate on main is the owner's repository setting.
