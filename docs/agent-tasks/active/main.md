# Project setup: repository, skill tree, readiness

## Metadata

- Branch: main
- Base branch: main
- Base commit: 9fba9cd (import of the research)
- Current HEAD: the commit that adds this file; the previous HEAD was 9b8d555
- Status: setup done; development not started, waiting for the owner
- Last updated: 2026-11-26
- Last agent/tool: Claude Code (desktop app)

## Objective

Prepare this repository so that the work of the skills plan
(`docs/scale-factory-research-2026-11-26/skills-plan.md`) can start. Do not
start the development itself until the owner says so.

## User-visible outcome

The private repository `shteynu/scale-factory` contains:

- the research;
- the universal kit, as a pinned submodule and as a plugin;
- 13 domain skills and the binding;
- the project gate;
- the decision queue and the decision log.

## Context

The universal skills (layers U and E) live in `shteynu/agent-skills`. They
were added there in shteynu/agent-skills#1, which is merged; kit main is
db02090. This repository uses the kit as the submodule
`.agents/skills/shared`, pinned at db02090, and in Claude Code also as the
plugin `agent-skills@shteynu`.

## Scope

- Skill tree setup.
- Readiness check against the plan.
- Owner-start items from section 13 of the plan.

## Non-goals

- Pipeline development: schemas, catalog, corpus, retrieval stub, items.
- Enabling the plugin in the owner's other projects. The owner deferred this.

## Acceptance criteria

- The project gate passes.
- A fresh clone with `--recurse-submodules` works.
- The owner-start items are recorded.

## Relevant repository instructions

- `AGENTS.md`.
- `.agents/skills/scale-factory-binding/SKILL.md`.
- Pushing: plain `git push` from the repository folder. It is allowed in
  `.claude/settings.json`; force-push and deleting remote branches are
  denied there.

## Relevant architecture and contracts

- `docs/scale-factory-research-2026-11-26/adr-e9-retrieval-contract.md`
  (draft, waiting for the owner, dq-004).
- The kit's `retrieval-corpus/references/contract.md`.

## Decisions made

- dl-001: the kit and the project each live in their own repository.
- dl-002: the owner allows autonomous work as the plan defines it. This
  grants no tool permissions.
- Repository and folder name: `scale-factory` (owner's choice).

## Assumptions

- The provisional entries in `decisions/queue.yaml` (dq-001..dq-012) are in
  force until the owner decides them.

## Completed

- 9fba9cd: imported the research (25 files) unchanged.
- 0926bd4: set up the skill tree:
  - kit submodule;
  - domain skills D1–D13;
  - binding P1;
  - `AGENTS.md` and `CLAUDE.md`;
  - `scripts/check-skills.mjs` with tests;
  - decision queue and log.
- e0fb7ad: fixed readiness gaps found against the plan:
  - research README wording;
  - E0/E7 name mapping in the binding.
- b2cc130: autonomy consent recorded as dl-002.
- 9b8d555 (owner's commit): allow rule for `git push` in
  `.claude/settings.json`.
- This commit: this task file. The task-file row in the binding's `Paths`
  is no longer marked planned.

## In progress

Nothing.

## Remaining

These are gaps the readiness check found. All of them are development or
owner decisions, so none is started:

- The kit's tree gate does not yet check that every schema a skill
  mentions exists, or that every role skill has an eval set. This is an
  upstream change in `shteynu/agent-skills`.
- `schemas/`, `catalog/` and `services/retrieval-stub/` do not exist yet.
  The binding marks them planned.
- The E9 retrieval contract is waiting for approval (dq-004).
- CI runs the project gate on every push (`.github/workflows/gate.yml`, added on add-ci after the kit became public, dl-006).
- Cloud sessions' access to the private submodule has not been checked.

## Changed files

This session:

- `docs/agent-tasks/active/main.md` (new).
- `.agents/skills/scale-factory-binding/SKILL.md`: the task-file path is no
  longer marked planned.

## Verification evidence

### Passed

- `node --test scripts/*.test.mjs && node scripts/check-skills.mjs`, run on
  2026-11-26 with this commit's changes: 5 of 5 tests passed, and "Skills
  check passed: 14 project skills on 21 kit skills".
- A fresh clone with `--recurse-submodules`; its gate passed.
- `agent-pipeline.html` in the repository is identical to artifact version
  1795678471-c61a.

### Failed

None.

### Blocked or not run

- A plain `git push` by the agent under the new allow rule. The rule takes
  effect only after a session restart; the owner pushed by hand in the
  meantime.

### Environment

macOS, Node 22, zsh.

### Residual risk

- The plugin follows the kit's latest commit, while the submodule is pinned.
  If they drift, the submodule is the version in force.

## Failed approaches

- `node --test scripts/` does not work on Node 22; use
  `scripts/*.test.mjs`.
- `git -C <path> push` does not match the allow rule.

## Known risks

- Whether an agent methodologist panel is acceptable is unresolved (dq-005,
  Chief Scientist). Check before the first pilot.
- Some published scales are noncommercial only; see each card's `license`.

## Approval gates

These are listed in the binding's `Decisions and owners`. Before
development, the relevant ones are:

- dq-004: E9 approval.
- dq-011: first constructs.
- dq-012: CI access to the kit.

## Questions requiring an owner decision

- Start pipeline development, and from which phase of the plan.
- The open entries of `decisions/queue.yaml`, above all dq-004, dq-011 and
  dq-012.

## Next concrete step

Wait for the owner's go-ahead to start development. In the next session:

1. Run a plain `git push` from the repository folder to confirm the allow
   rule works.
2. Start with phase 1 of the skills plan, on a separate branch with its own
   task file.
