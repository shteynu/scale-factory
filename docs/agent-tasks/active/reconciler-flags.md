# Route persona flags addressed to the reconciler

## Metadata

- Branch: reconciler-flags (worktree `.claude/worktrees/reconciler-flags`)
- Base branch: main
- Base commit: 3cac6da
- Current HEAD: see `git log`; this file is updated with every step
- Status: spec v4 (draft: criterion 8 for P3, new criterion 36, owner questions P1 and P2) and ADR-005 (proposed) wait for the owner
- Last updated: 2026-12-01
- Last agent/tool: Antigravity (scope cleaned to questionnaire generator)

## Objective

Route simulated-persona flags addressed to the reconciler (`return_to:
reconciler`, `schemas/persona-report@1.json`,
`services/pipeline/briefs/persona.md`) to a pipeline step that acts on
them, by an approved spec (`reconciler-flags.spec.md`).

Today the driver routes only `return_to: writer` flags
(`services/pipeline/rework.mjs`, ADR-002 `Rework`); a reconciler flag is
only listed among the report's escalations (`services/pipeline/run.mjs`,
the loop over `persona-report@1`), and no step is ordered for it. Seen on
the real run: two simulated Russian personas of r5 flagged «Другой» to the
reconciler and the driver ordered no reconciler step (dq-024 `note`).
Phase 5 `Remaining` 4.

Owner's choice of this line: 2026-11-28, «Reconciler flags (Recommended)».
(Kit-level proving-run tracking lives separately in `shteynu/agent-skills`,
`docs/agent-tasks/active/kit-sdd-plan.md`.)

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
  - id: L2
    goal: The project role skills follow the approved spec (its criterion 34) - translation-reconciliation (persona flags as input), methodologist-panel (the flag shown to panelists, labeled simulated), scale-domain-foundations (Item statuses, translated -> translated correction).
    done_when: [spec criterion 34's checks; the role sets of methodologist-panel and translation-reconciliation against their baselines; the project gate]
    touches: [.agents/skills/translation-reconciliation/, .agents/skills/methodologist-panel/, .agents/skills/scale-domain-foundations/, evals/roles/]
    needs: [L1]   # the approved spec and decision record fix what the skills must say
    human_decisions: [owner accepts each changed project skill (provisional use allowed, dl-005); the human methodologist reviews domain skills at audit]
    kind: role-change
    roles:
      - {role: implementer, skill: implementation, runs_in: this-session, context: "the line's", model: inherited, effort: high, after: ["L1 gate:record approved"]}
      - {role: evals, skill: agent-evals, runs_in: subagent, context: fresh, model: "the role's own row in runs/<construct>/models.json; rubric grader sonnet", effort: "the role's", after: [implementer]}
      - {role: reviewer, skill: code-review, runs_in: subagent, context: fresh, model: fable, effort: high, after: [evals]}
    skipped_roles: {}
    skills: [skill-authoring, agent-evals, scale-factory-binding]
    gaps: [G1]   # translation-reconciliation has no role set; one is built before its evals step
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

- Spec v3, `approved` by the owner (v2 with answers A to D), written by
  the product role; the coordinating session checked that only criteria
  21, 24, 29, 30, 32 and 33 differ from v2. Reading to note for the owner:
  criterion 33 counts an entry whose recorded answer is not accepted (a
  delegated answer on an entry the bilingual experts co-own) as still
  waiting, even when its `status` reads `decided` (from v2's criterion 33
  and ADR-004 `Accepting a decision`).

- Architect role (subagent, fresh context, claude-opus-5-5, effort xhigh as
  briefed): `docs/adr/adr-005-reconciler-flags.md` (proposed), draft
  schemas `reconsideration-packet@1`, `reconsideration@1`,
  `translation-rating@2`, `translation-decision@3`. All 35 criteria
  mapped; 14 implementation steps; L2's skill changes listed. Checked by
  the coordinating session: only new files; gate 391 tests, 390 pass,
  0 fail, 1 todo; check-skills and check-boundaries pass.

- Product role: spec v4 answering the architect's findings: P3 from the
  records (criterion 8), the part of P1 about units past `translated`
  from the records (new criterion 36); P1 for units not yet `translated`
  and P2 are owner questions. Checked: only the header, the precedence
  sentence, criteria 8 and 36, `Open questions` and `Versions` differ
  from v3.

## In progress

- Waiting for the owner: approval of spec v4 (with answers to P1 and P2)
  and ADR-005.

## Remaining

1. Owner approval of spec v4 (with P1/P2) and ADR-005.
2. L1: implementer, reviewer, QA as in the plan.
3. L2: update the three domain skills (`translation-reconciliation`,
   `methodologist-panel`, `scale-domain-foundations`), add role-6 eval set,
   run evals and review.

## Verification evidence

### Passed

### Failed

### Blocked or not run

- Nothing run yet.

## Decisions made

- 2026-11-28, coordinating session (development-factory `The chain for
  each kind of line`): the project-skill changes of spec v2 criterion 34
  are line L2, a role-change line, not part of L1, because a change to a
  pipeline role skill is checked against that role's evaluation set
  (binding `Autonomous operation`). L2 follows L1's approved record on
  the same branch; the topology stays `this-session`.

- 2026-11-28, owner, answering "Take my recommended answers to the 8
  questions into spec v2?" with «Yes, write v2». The answers to spec v1's
  open questions, as the coordinating session recommended them:
  1. A `translated` unit whose panel chooses a changed version stays
     `translated`; a new version carries the new translation, provisional
     (a `translated -> translated` correction in `scale-domain-foundations`
     `Item statuses`; the skill change is the owner's to accept, provisional
     use allowed, dl-005; the human methodologist reviews it at audit).
  2. A flag on a unit whose matter a person's queue entry holds open (the r5
     «Другой» flags while dq-024 waits) is held, shown with that entry, and
     routed after the person answers if still current.
  3. The driver appends a note to the earlier decision's waiting
     confirmation entry, naming the new decision and the units it changed.
  4. Cap: one reconsideration per unit and language; the cap entry's owner
     is "bilingual experts; owner".
  5. The three r2 flags are routed as they stand, without redoing the
     probes first (a persona that saw the English and still misread gives
     a real signal).
  6. The reconciler's `keep` ends the flag; it is listed for the bilingual
     experts with the confirmation entry.
  7. Panelists rating a changed proposal see the persona's flag, labeled
     simulated (a `methodologist-panel` change, accepted by the owner,
     reviewed by the human methodologist at audit).
  8. A reconciler's escalation is shown only, with no queue entry of its
     own (as agents' escalations under ADR-004); the dq-024 case is
     answer 2.

- 2026-11-28, owner, answering "Approve spec v2 with my answers to A–D?"
  with «Approve with answers»: spec v2 is approved together with these
  answers to its open questions, as the coordinating session recommended
  them; the product role writes them into v3, which carries the approval:
  - A. A holding entry is a waiting queue entry with no `driver_key` whose
    `affects` names the flagged unit or its question (on the real run:
    dq-024 only; no entry is edited by hand).
  - B. A reconsideration already made on a flag whose report is later
    replaced by a redo stays as it is; nothing is undone. The redone
    report's flags are judged like any flag (current or not).
  - C. At the cap entry a person may answer `accept` (keep the current
    translation) or `rework` (one more reconsideration); the driver
    applies the answer as it applies rework-cap answers under ADR-004.
  - D. A held flag is shown in the driver report only, naming its holding
    entry; nothing is appended to that entry.

## Approval gates

- Spec: owner, never provisional. Approved 2026-11-28 (v2 with answers A to D).
- Decision record: owner, never provisional.
- Merge to `main`: owner.

## Questions requiring an owner decision

- Approve spec v4 with answers to its questions P1 (a flag on a unit not
  yet `translated`) and P2 (a person's answer to the split entry of a
  reconsideration decision); approve ADR-005.

## Next concrete step

Wait for the owner's answers to P1 and P2 and approval of spec v4 and
ADR-005; once approved, start L1 implementation (14 steps in ADR-005) and
L2 domain-skill updates + role-6 eval set.
