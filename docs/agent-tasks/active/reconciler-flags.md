# Route persona flags addressed to the reconciler (proving run of the SDD chain)

## Metadata

- Branch: reconciler-flags (worktree `.claude/worktrees/reconciler-flags`)
- Base branch: main
- Base commit: 3cac6da
- Current HEAD: see `git log`; this file is updated with every step
- Status: spec v1 drafted (draft, 30 criteria, 8 open questions); waiting for the owner's approval
- Last updated: 2026-11-28
- Last agent/tool: Claude Code (desktop app), claude-opus-5-5, coordinating session

## Objective

The proving run of the kit's SDD chain (`kit-sdd-plan.md`, plan step 1):
one real line of this project through `development-factory` end to end,
with a spec the owner approves in `reconciler-flags.spec.md`.

The line: a simulated persona that finds a problem in a translation flags
the unit with `return_to: reconciler` (`schemas/persona-report@1.json`,
`services/pipeline/briefs/persona.md`). Today the driver routes only
`return_to: writer` flags (`services/pipeline/rework.mjs`, ADR-002
`Rework`); a reconciler flag is only listed among the report's escalations
(`services/pipeline/run.mjs`, the loop over `persona-report@1`), and no
step is ordered for it. Seen on the real run: two simulated Russian
personas of r5 flagged «Другой» to the reconciler and the driver ordered
no reconciler step (dq-024 `note`). Phase 5 `Remaining` 4.

Owner's choice of this line: 2026-11-28, «Reconciler flags
(Recommended)», when the plan's candidate (dq-027) turned out to be built
and merged already (phase 5, ADR-004).

## Plan

```yaml
intake:
  goal: The driver routes a persona's flag addressed to the reconciler to a step that acts on it, instead of only listing it among the escalations.
  done_when:
    - the owner approves docs/agent-tasks/active/reconciler-flags.spec.md
    - each acceptance criterion of the approved spec passes its named check
    - node --test scripts/*.test.mjs services/*/*.test.mjs && node scripts/check-skills.mjs && node scripts/check-boundaries.mjs passes
    - the reviewer's verdict has no blocking finding open; QA's report covers every criterion
  human_decisions:
    - approve the development spec (owner, never provisional; binding `Decisions and owners`)
    - approve the architecture record if the line needs one (owner, never provisional)
    - merge to main (owner)
    - any question the spec leaves open about translation choices goes to the queue (binding; the panel and bilingual experts own translation choices)
  size: substantial
  consent_multi_agent: yes
  consent_source: dl-002, dl-004
lines:
  - id: L1
    goal: Persona flags with return_to reconciler reach a step that acts on them, by the approved spec.
    done_when: [the intake's done_when]
    touches: [services/pipeline/, schemas/, services/pipeline/briefs/, docs/adr/, decisions/queue.yaml]
    needs: []
    human_decisions: [spec approval, record approval, merge]
    kind: cross-boundary   # crosses roles (persona -> reconciler -> panel) and probably a schema
    roles:
      - role: product
        skill: product-spec
        runs_in: subagent
        context: fresh
        model: opus
        effort: high
        after: []
      - role: architect
        skill: architecture-decisions
        runs_in: subagent
        context: fresh
        model: opus
        effort: xhigh
        after: ["gate:spec approved"]
      - role: implementer
        skill: implementation
        runs_in: this-session
        context: the line's
        model: inherited
        effort: high
        after: [architect, "gate:record approved"]
      - role: reviewer
        skill: code-review
        runs_in: subagent
        context: fresh
        model: fable
        effort: high
        after: [implementer]
      - role: qa
        skill: qa-testing
        runs_in: subagent
        context: fresh
        model: sonnet
        effort: high
        after: [reviewer]
    skipped_roles: {}
    skills: [agent-foundations, task-tracker, verification, human-gates, scale-factory-binding, translation-reconciliation, respondent-personas]
    gaps: []
topology:
  kind: this-session
  preferred: null
  levels: []
  rejected: {}
  limits:
    writers_at_once: 1
    source: default (binding `Values`: the kit default of two; one line needs one)
models:
  source: binding `Models`, development roles table (dl-007)
  read_only_pieces: {model: haiku, effort: low}
  conflicts: []
skill_actions: []
```

Why: one line in one area of the repository (the pipeline driver and its
schemas) that fits one context, so `this-session`; the roles in subagents
do not change the topology (development-factory `Roles are not lines`).
Product and the architect run as subagents because the binding sets their
effort (high, xhigh), and a subagent is how a role above the session's
level runs (binding `Models`); the effort the client applies is recorded
below as each role returns. QA runs after the reviewer, not in parallel:
one writer at a time on one line is enough here.

## Completed

- Intake and plan (this file).
- Gap log started: `docs/agent-tasks/skill-gaps.md` (plan step 2).

- Product role: `reconciler-flags.spec.md` v1, draft (subagent, fresh
  context, claude-opus-5-5, effort high as briefed; the applied effort is
  not visible to the subagent). Checked by the coordinating session: the
  five reconciler flags on the real run (r2: ss-emotional-a2 he,
  ss-emotional-b4 he, ss-appreciation-a1 ru; r5: ss-q-gender--other ru,
  twice) and ADR-004 still proposed (dq-046 waiting) match the store and
  the queue.

## In progress

- Waiting for the owner: approval of spec v1 and the answers to its open
  questions 1 to 8.

## Remaining

1. Spec approved by the owner.
2. Architect: a decision record if the spec needs one; owner approval.
3. Implementer, reviewer, QA as in the plan.
4. Retrospective: gap log entries, cases for the role skills' sets.

## Verification evidence

### Passed

### Failed

### Blocked or not run

- Nothing run yet.

## Approval gates

- Spec: owner, never provisional.
- Decision record: owner, never provisional.
- Merge to `main`: owner.

## Questions requiring an owner decision

- Approve `reconciler-flags.spec.md` v1; answer its open questions 1 to 8
  (or leave them open: the spec names what may go ahead without them).

## Next concrete step

On the owner's answers: the product role writes spec v2 with them (or the
owner approves v1 as it stands); once approved, brief the architect
(architecture-decisions, opus, xhigh, fresh context).

For the retrospective: the request was one sentence; the spec found that
acting on a flag means a new reconciler step, a new panel rating and a new
persona probe, with 8 owner questions. Whether the product role widened
the scope or the line was larger than the phase-5 note said is to be read
at the retrospective, not decided now.
