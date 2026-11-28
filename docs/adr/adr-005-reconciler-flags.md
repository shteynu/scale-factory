# ADR-005: Persona flags to the reconciler - a reconsideration step, the panel's revised decision, a `translated -> translated` correction

- **Status:** proposed, for the owner (binding, Decisions and owners:
  architecture records are the owner's, never provisional). Nothing built on
  it is in force until the owner approves it; the four draft schemas say so
  in their descriptions.
- **Date:** 2026-11-28
- **Written by:** the architect role (architecture-decisions, E1), line L1,
  branch `reconciler-flags`.
- **Builds on:** ADR-001 (accepted): files with an envelope, the coordinator
  as code. ADR-002 (accepted, dl-035): the driver, `driver_key`, rework, the
  panel's A step. ADR-004 (proposed, dq-046 waiting; its code is merged and
  is the current behaviour): accepting a decision, `attached_remarks`, caps,
  persona views and redo.
- **Answers:** the approved spec v3,
  `docs/agent-tasks/active/reconciler-flags.spec.md` (cited as "criterion
  N"; the owner's answers as OA-1 to OA-8 and OA-A to OA-D). Also the
  reconciler half of ADR-002 open question 5, which ADR-004 left "still only
  shown".
- **Schemas (drafts, new files only):** `schemas/reconsideration-packet@1.json`,
  `schemas/reconsideration@1.json`, `schemas/translation-rating@2.json`,
  `schemas/translation-decision@3.json`. No existing schema file changes.
- **Skills:** architecture-decisions (E1), human-gates (U4), orchestration
  (E6); translation-reconciliation, methodologist-panel, respondent-personas,
  scale-domain-foundations (domain).

## Context

Known (the code at HEAD; the store and queue at 5973d29; the current driver
run once on a scratch copy of that snapshot):

- A persona report flags a unit `return_to: writer` or
  `return_to: reconciler`. Writer flags become remarks for the writer
  (`rework.mjs` `remarkIndex`, lines 98–107). Reconciler flags are only
  pushed into `report.escalations` (`run.mjs` lines 1173–1178). On the run
  there are five (the spec's F1–F5). Today's driver, run on a copy at
  5973d29, orders nothing, holds nothing, and changes no byte of the queue.
  It lists the five among the escalations.
- The roles: the reconciler proposes and does not choose; the panel
  chooses, provisionally; the bilingual experts confirm (binding, "Choose a
  translation"; translation-reconciliation `Contract`; methodologist-panel
  `Combining`).
- The driver works by content and is idempotent:
  - an agent step is found again by its output's content or a fixed id;
  - a code step is found by its key in `log/attempts.jsonl`;
  - a queue entry is found by its `driver_key`.

  `store.latest(id)` is the only version most reads see.
- Three fixed keys collide with a second reconsideration of the same
  packet and language (spec, notes for the architect):
  - the reconciliation is found by its pair of translations (`run.mjs`
    line 1014);
  - the panel decision has the fixed id `translation-decision-<packet>-<lang>`
    at version 1 (lines 1023–1024);
  - its entry has that id as its `driver_key` (lines 1031–1040).

  A new version of an existing id would hide the earlier version from
  `remarkIndex` and from `all(schema)`.
- No transition changes a `translated` unit's translation
  (`item-pipeline.mjs` lines 263–273, `questions.mjs` lines 53–57).
  `findTransition` picks among the rules for one (from, to) pair by the
  actor's kind. A guard sees only `{evidence, read, decision}`.
- The validator has no `oneOf`, `if`/`then` or `maxItems`
  (`validate.mjs`). Fields that depend on a value's kind are therefore
  checked by code, as `reworkCoverage` does for item-rework@1.
- `attachRemarks` rewrites the whole queue file (`run.mjs` lines 381–399);
  `ensureQueue` only appends. People may edit the file by hand while a run
  is under way, and they take no lock. ADR-004's limit "attached lines are
  not withdrawn" still stands.
- `checkModels` refuses an `effort_not_below` pair whose first role runs at
  lower effort. The pairs live in `runs/<construct>/models.json`.
- The pinned snapshot tests extract a commit with `git archive` into a
  temporary directory. `drive()` takes `runsDir`, `queueFile` and
  `logFile`.
- The pinned snapshot `645b4fd` (used by `person-decisions.test.mjs`)
  already holds three reconciler flags (F1–F3). `492a402` and `db56b9b`
  hold none.

Assumed (not verified; the design changes if any is false):

- The owner and the bilingual experts read the entries in
  `decisions/queue.yaml`, including `attached_remarks` lines, and answer
  through the log as ADR-004 describes.
- Reconciler flags come only from a decision's agreed units. Persona views
  list decided units only, so a split unit never reaches a persona.

## Options

For each area the chosen option comes first, then the rejected ones and why
they were rejected.

### 1. Where the reconciler answers a flag

- **A (chosen): a new agent step per language, `reconsider-<lang>`, with
  its own packet and answer.** The coordinator writes a packet holding only
  the flagged units, with everything a reconciler needs. The reconciler
  answers each flag with one of the four kinds. Cost: one step, one brief,
  two schemas, and a step check for the rules that depend on the kind.
- B: a new version of the reconciliation (same id, version 2). Rejected:
  - `remarkIndex` reads only the latest version, so source feedback in
    version 1 that no packet has carried yet would disappear;
  - the rating lookup by `content.reconciliation` would collide, and so
    would the decision's fixed id;
  - the coverage check would make the reconciler answer every unit of the
    packet again;
  - reconciliation@1 has no place for `keep` or `escalate`.
- C: a new reconciliation@1 under a new id, through the existing
  `reconcile-<lang>` step. Rejected: the same coverage and collision
  problems, and the lookup by translation pair (line 1014) would take it
  for the round's reconciliation.
- D: do nothing and keep listing the flags. Rejected by the spec.

### 2. Schemas: new names or new versions

- **`reconsideration-packet@1` and `reconsideration@1`: new names.** They
  are new contracts between the coordinator and role 6 with a new meaning:
  answers to flags, per unit, of four kinds. They are not a reshaped
  reconciliation. A version of reconciliation@1 is rejected for the
  reasons in 1B.
- **`translation-rating@2` and `translation-decision@3`: new versions.**
  - They mean what @1 and @2 mean (one panelist's choice; the panel's
    combined choice), for fewer units and with one more version to choose
    from (`current`).
  - Readers already match the prefix: `formsCheck` matches
    `translation-decision@`, and so does the catalog.
  - The decision keeps its units under the translation packet's blind
    ids, so `finalFor`, `decidedIn` and `personaView` read it unchanged.
  - The precedent is rework-packet@2: a variant version written by its own
    path while @1 stays valid.

  Rejected:
  - editing @2: its files must stay valid, and existing schema files are
    not edited;
  - new names (`reconsideration-rating@1`, `reconsideration-decision@1`):
    every reader of ratings and decisions would have to learn a second
    name for the same thing.
- **Rollout** (architecture-decisions, `Changing a schema`):
  1. The four files are published first (step 1).
  2. Consumers accept @3 before any producer writes it (`DECISION_SCHEMAS`,
     `translationChecks`, the probe step).
  3. The A step keeps writing rating@1 and decision@2. Moving it to the
     new versions is not decided here.
- **Item and question schemas do not change** (compare ADR-004 open
  question 5):
  - the unit's `translations[L].decision` names the new decision;
  - its `content.evidence` names the reconsideration and the reports;
  - the decision names, per unit, the reports whose flags led to it.

  Rejected: a `flags` field in `translations[L]`. It would be a new
  version of item@1 and question@1 for a field the decision already holds.

### 3. Recognition and ids

- **A (chosen): new ids per reconsideration, numbered by content, each
  file found again by content.** The details are in `Decision`, `Files`.
- B: new versions of the existing ids (a decision version 2, the same
  entry). Rejected: latest-only reads would hide the first decision, and
  the earlier confirmation entry would be reused for another decision,
  against criterion 6.
- C: ids from a hash of the flags. Rejected: they are unreadable in the
  queue and the report. A count is stable, because packets are only ever
  added.

### 4. The correction move

- **A (chosen): a role rule `translated -> translated` performed by the
  methodologist panel, provisional, with its own guard, in both
  pipelines.**
- B: return the unit to `reviewed`, then move it forward again. Rejected:
  no `translated -> reviewed` rule exists; the unit would leave
  `translated` in between, but OA-1 says it stays; and the forward move
  needs decisions in both languages.
- C: a rule performed by code (`CODE`). Rejected: the panel chooses
  (binding), and OA-1 and criterion 11 make the move the panel's,
  provisional, as `reviewed -> translated` is.
- D: change the translation in place. Impossible: stored files are
  immutable.

### 5. Holding entries and the cap

- **A (chosen): holding entries are only read; cap entries are keyed and
  chained like the question-rework cap (ADR-004, amended).**
- B: mark the held flags in the holding entry. Rejected by OA-D.
- C: count the cap from the orders written. Rejected: orders are rewritten,
  removed in snapshots and not stored. The store is the record.

### 6. Appending to people's entries

- **A (chosen): one list, `attached_remarks`. Each write is one contiguous
  insertion, checked, and written through a temporary file and a rename
  after the file is read again.**
- B: a lock file. Rejected: a person editing by hand takes no lock.
- C: a separate notes file. Rejected: the spec requires lines under the
  entry.
- D: today's whole-file rewrite, unchanged, for three new callers.
  Rejected: the open minor would grow.
- E: a separate list per kind (`notes:`, `kept_flags:`). Rejected:
  `attachedRemarks` and every reader of entries know one list; another
  list needs another parser; and each line's `from` already names its
  source.

### 7. The effort relation (criterion 27)

- **A (chosen): add the pair `["persona", "reconciler"]` to the run's
  models file.**
- B: a pair that code requires whenever both roles exist. Rejected: the
  rule would live in two places. The other relations live in the models
  file (dq-044, dq-045), and existing fixtures might break.

### 8. The snapshot test (criteria 29, 30)

- **A (chosen):**
  - extract `git archive 5973d29 runs/supervisor-support decisions` into a
    temporary directory;
  - run the driver with that directory's `runsDir`, `queueFile` and
    `logFile`;
  - compare a digest of the real directories before and after.
- B: run on the real run with a dry-run flag. Rejected: it adds a flag
  that must not be forgotten, and the spec forbids writing the real run in
  this line.

## Decision

Option A in each area, as follows.

### Files

| File | Schema | Written by | Id | Found again by |
| --- | --- | --- | --- | --- |
| reconsideration packet | reconsideration-packet@1, `ready` | coordinator (code) | `reconsideration-packet-<lang>-<P>-<n>` | the flags it lists |
| the reconciler's answer | reconsideration@1, `done` | reconciler, step `reconsider-<lang>` | `reconsideration-<lang>-<P>-<n>` (also the order's name) | `content.packet` |
| ratings | translation-rating@2, `done` | each panelist, step `rate-reconsideration-<lang>-<p>` | `rating-<lang>-<p>-<P>-reconsideration-<n>` | `content.reconsideration` and `panelist` |
| decision | translation-decision@3, `done` | coordinator (code) | `translation-decision-<P>-<lang>-reconsideration-<n>`, version 1 | its id |
| its confirmation entry | queue | driver | the next dq-N | `driver_key` = the decision's id |
| persona reports on it | persona-report@1 | persona, step `probe-<lang>-<persona>` | `personas-<lang>-<persona>-<P>-reconsideration-<n>` | `content.decision` and the persona |
| the unit's new version | item@1 or question@1, `translated` | coordinator; the transition is the panel role's | the unit's id, next version | code step `apply-reconsideration` |
| cap entry | queue | driver | the next dq-N | `driver_key` `<unit key>\|<lang>\|reconsideration-cap`, then `\|2`, and so on |

- `<P>` is the translation packet's id.
- `<n>` is the packet's `number`. When a packet is built, `<n>` is 1 plus
  the number of stored reconsideration packets with that `content.packet`
  and `content.language`. It is counted by content and stored in the
  packet. Later ids are built from the stored number, never parsed out of
  an id.
- Every file is version 1 of a new id. The only existing ids that get new
  versions are the flagged units.
- How each collision is avoided:
  - the answer is not a reconciliation@1, so the lookup by translation
    pair never sees it;
  - the decision and its entry get one id and one key per
    reconsideration;
  - `all('translation-rating@1')` does not see a rating@2;
  - no earlier file is replaced, so nothing is hidden from latest-only
    reads, and the source feedback in the reconciliation stays readable.

### A flag and its state

- A reconciler flag is an entry of `flags` with `return_to: reconciler` in
  the latest version of a persona report.
- It is keyed `<report id>@<version>|<blind id>`. Two flags of one report
  on one unit share the key and are carried together.
- One function, `flagStates`, reads the store, the queue and the log, and
  gives each flag exactly one state:
  - the new phase acts on those states;
  - the report prints them after the passes (criteria 22, 26).

For a flag that no packet carries yet, the checks run in this order and the
first that applies wins. This order is the spec's precedence over criterion
1.

1. Held, `unknown_unit` (criterion 14) when any of these holds:
   - the report's decision or its packet is missing;
   - the decision does not hold the blind id;
   - the blind id maps to no stored item, question or option of the packet
     (`packetUnits`).
2. Held, `no_reconciliation` (criterion 20): no step reconciles the
   language, or the decision's reconciliation is not in the store.
3. Carried: a stored packet lists the key. The chain's state applies
   (below).
4. Held, `dropped` (criterion 18): a person's decision dropped the unit
   (`dropped`, ADR-004). Shown with the log id.
5. Waiting on the writer (criterion 17): the unit's current version is in
   a rework packet or question-rework packet with no answer (`withWriter`,
   `writerPacket`).
6. Not current, earlier English (criterion 15): the packet's `text_en` for
   the blind id differs from the unit's current English text (the item,
   the question or the option).
7. Held, `not_translated` (finding P1): the unit is not `translated` (for
   an option, its question is not).
8. Not current, earlier translation (criterion 16): the unit's current
   forms for that key, in that language, differ from the decision's
   `final` for it.
9. Waiting on a person, with the log id (criterion 19). A person has
   decided this translation when either holds:
   - the confirmation entry of a decision of the packet in that language
     that holds the key with the current forms has a decision
     `acceptDecision` accepts;
   - a translation-choice@1 with `basis.kind: decision` holds the key with
     those forms.
10. Held by an entry (criterion 32), naming the entry.
11. Held, `reconsideration_pending` (criterion 23): a packet with no answer
    carries a flag on the same unit and language. The cause names its
    order.
12. At the cap, or answered by a person's `accept` (criterion 24).
13. Otherwise the flag is routed (criterion 1).

`flagStates` reads confirmation entries without calling `notApplied`; their
provisional choices are already reported elsewhere. It holds only for cap
entries, as `questionCapState` does.

A carried flag's state follows its chain:

- **Decided by a person** (criterion 35; human-gates `The rule`).
  - When: the confirmation entry of the version the unit held
    (`current_from`) has an accepted decision, and this chain has not yet
    moved the unit.
  - State: waiting on a person, with the log id.
  - Effect: the chain orders, combines, moves and appends nothing more.
  - This applies only while the chain could still move the unit: no answer
    yet, or a changed answer not yet applied. A `keep`, `escalate` or
    `source` answer stays answered.
- **No answer stored:** carried, with its order. An answer that was held
  is shown in `report.held`.
- **`keep`:** answered, kept, naming the confirmation entry.
- **`escalate`:** answered, escalated, with the question. The flag is also
  pushed into `report.escalations`.
- **`source`:** answered, source feedback.
- **`changed`**, which moves through these states:
  - waiting on the panel, until the three ratings and the decision are
    stored;
  - waiting on a person (the decision's entry), when the decision is split
    on the unit;
  - answered, changed, naming the decision and the unit's new version, once
    the unit has moved;
  - answered, changed, "the panel kept the current version", when the
    agreed forms equal the current ones;
  - waiting on the writer, not current, or held (`dropped`), when a
    condition for the move fails at the time of the move.

### The reconsideration packet and its order

The packet is built by code in `reconsiderationPhase()`, a new phase that
runs after `translationPhase` in each pass. One packet is built per
translation packet and language that has routed flags:

- it holds all the routed flags at that time, grouped by unit (criterion
  4);
- a unit released by a person's decision is included in the same way;
- there are never two packets without an answer for one unit and language
  (criterion 23).

So F1 and F2 share one Hebrew packet, and F3 has one Russian packet
(criterion 29).

Each unit in the packet (see the draft schema) has:

- its blind id, kind and what a reader needs, as in the translation packet;
- its English text;
- both translations' forms and `depends_on`;
- the earlier reconciliation's proposal (`reconciled`);
- the current version and the decision it comes from (`current_from`);
- earlier reconsiderations of the unit (`earlier`);
- each flag:
  - an id (`f1`, `f2`, ...) and the report;
  - the persona: id, description, the forms it reads;
  - the form and text it read (`personaForm`);
  - the reason and the quote;
  - the probe's restatement and severity;
  - `simulated: true`;
- `person_decisions` (criteria 24, 33).

The packet's inputs (its provenance) are:

- the decisions named in `current_from`;
- the reconciliation, both translations and the translation packet;
- the units' current versions;
- the reports.

The packet has `provisional: true` (a const in the schema). It joins
`BLIND_SCHEMAS`, so the agent reads `blindView`, which has no inputs and so
no unit id.

The step:

```
reconsider-<lang>: role translation-reconciliation, skill translation-reconciliation@draft,
  content {language},
  accepts reconsideration-packet@1 (ready), persona-report@1 (done),
  produces reconsideration@1 (done),
  check reconsiderationCheck
```

The order:

```
agentStep({ pipeline: 'item', step: `reconsider-${lang}`, inputs: [packet, ...reports],
  name: `reconsideration-${lang}-${P}-${n}`, brief: 'reconsideration', modelOf: 'reconciler',
  fills: { packet }, carries: <the packet's blind view> })
```

- **Who fills what.** The driver fills in `inputs` and `content.packet`.
  The agent copies no refs, and the stored answer names the reports in its
  provenance (criterion 7).
- **Model.** The model and effort are those of the `reconciler` row
  (criterion 1). No new models row is needed. The panelists reuse their
  `panel-<p>` rows.
- **Contents.** `agentStep` gains a `carries` field, written into the
  order's `.json`. The brief renders the same flags into the `.md`
  (criterion 2).
- **The brief.** The implementer writes `briefs/reconsideration.md`. It
  says that the reconciler proposes and the panel chooses, labels every
  quote simulated, and names the person decisions as not reopened. Its
  placeholders are the packet view, the flags, the earlier
  reconsiderations and the person decisions. `render()` throws on a
  placeholder left unfilled.

`reconsiderationCheck(out, inputs)` lives in `item-pipeline.mjs`, beside
`reworkCoverage`, so that the driver and `--check` reach one verdict
(criterion 5). It checks:

- the answer names the packet it was given;
- the reports among the inputs are exactly the ones the packet's flags
  name;
- there is one answer per packet unit, none for any other unit, and none
  twice;
- each answer's `flags` are exactly that unit's flag ids, each with a
  note;
- per kind:

  | Kind | Must have | Must not have |
  | --- | --- | --- |
  | `changed` | `proposed` (different from the current forms), `proposed_from`, `reason`, `differences` (at least one), `open_points`, `depends_on` | `question`, `note` |
  | `keep` | `reason` | `proposed`, `alternative`, `differences` |
  | `escalate` | `question` | |
  | `source` | `note` | |

- an answer text that contains a flag's quote also says "simulated"
  (criterion 13).

Other checks:

- `translationChecks` gains:
  - `reconsideration@1`: the forms and `depends_on` of `proposed` and
    `alternative`, as for reconciliation@1;
  - `translation-decision@3`: `formsCheck`.
- `checkOrder` uses `translationChecks` and the step's `check`, so both
  paths check the same things. `packetChecks` applies only on intake of
  the code-written packet.
- An output with another id, version or model, or more than one file, is
  held by `orderBinding` as for any order (criterion 25).

### After the answer

- **`keep`** (criterion 8): nothing changes, and no panel step is ordered.
  One line is added under the confirmation entry, if that entry has no
  accepted decision (see `Appending to people's entries`).
- **`escalate`** (criterion 9): nothing changes, no entry is written, and
  no further order is made. Every report shows the flag among the
  escalations, with the question.
- **`source`** (criterion 10):
  - `remarkIndex` reads a `source` answer as a remark with
    `from: 'reconciliation'`, `file` the answer, and `unit` the blind id.
    The unit is mapped through the translation packet the packet names
    (`packetUnits`).
  - The existing paths then carry it: a rework packet, a question-rework
    packet, or the question cap's `attached_remarks`.
  - No schema changes: both packets' `from` enums already include
    `reconciliation`.
- **`changed`** (criterion 6): the unit does not change.
  1. Three orders `rate-reconsideration-<lang>-<p>`:
     - role `panel-<p>`, skill `methodologist-panel@draft`, content
       `{language, panelist}`;
     - inputs [the answer, the packet]; each on the panelist's own model;
     - brief `panelist-reconsideration.md`, written by the implementer;
     - for each changed unit, the order shows the flags, labeled
       simulated, beside the versions: proposed, alternative, a, b,
       current;
     - each panelist works alone: no rating is among its inputs;
     - the check: it rates exactly the answer's changed units, names the
       answer and the packet it was given, and its language matches.
  2. When all three ratings are stored, `combineReconsiderationRatings`
     resolves the choices:
     - `proposed` and `alternative` from the answer;
     - `a` and `b` from the packet's translations;
     - `current` from the packet's current version;
     - `none` to nothing.

     Three choices with the same forms decide the unit; anything else
     splits it, as in `combineTranslationRatings`.
  3. The driver writes the decision's own confirmation entry first
     (`ensureQueue(<decision id>, ...)`):
     - kind `approve`, or `choose` when a unit is split;
     - owner "bilingual experts; owner";
     - `affects: [<P>]`;
     - evidence: the answer, the packet and the ratings.

     Then it stores the decision@3, provisional (criteria 6, 13). On a
     split, the entry says that its answer is recorded but not yet applied
     (finding P2).
  4. The decision's agreed units whose `final` differs from the current
     forms are moved (next section), and the personas probe the decision
     (criterion 12; the probe of `translationPhase`, lines 1081–1110,
     moved into a helper used by both phases; `chosenInstruction` also
     reads @3).

### The correction `translated -> translated`

A new rule in both pipelines, beside `reviewed -> translated`:

```
{ from: 'translated', to: 'translated', by: ROLE('methodologist-panel'), provisional: true,
  guard: reconsideredGuard(keysOf, textsOf) }
```

`reconsideredGuard` lives in `item-pipeline.mjs` and is exported for
`questions.mjs`. It passes only when all of these hold:

- among the evidence, exactly one translation-decision@3 holds one of the
  unit's keys (the item; or the question and its options) with a `final`
  that differs from the unit's current forms for that key in its language.
  Call it D and its language L. (The revised decision may itself be a
  decision@3 in the evidence; it holds the current forms, so it does not
  count.)
- for each such key of D:
  - D's packet holds the unit's current English text (as `decidedIn`
    checks);
  - the decision named in that unit's `revises` is among the evidence and
    holds the key with the unit's current forms, so the version that was
    reconsidered is still the one the unit holds.

The code step `apply-reconsideration` calls it, keyed
`<decision>@1|<unit ids moved>`. It moves a unit only when the unit:

- is not dropped;
- is not with its writer (held back as `apply-translations` does;
  criterion 17);
- rests on a confirmation entry that no person has decided (criterion 35).

It moves the unit through
`coordinator.transition(id, 'translated', ROLE('methodologist-panel'), ...)`
and writes:

- for an item: `translations[L] = { forms: final, decision: <decision@3>,
  depends_on }`;
- for a question: the current `translations[L]`, with the forms of each
  changed key (the question's or an option's) replaced,
  `decision: <decision@3>`, and `depends_on` the union;
- the other language as it was (criterion 3);
- in `content.evidence`: the decision, the answer and the reports;
- in the transition's evidence: the decision, the revised decisions, the
  answer, the packet and the reports;
- in the transition's remarks: the flags, quoted and labeled simulated,
  and a statement that the move is provisional (criteria 11, 13).

The earlier version stays: the store is immutable.

How it fits the existing transitions and guards:

- P1 (`proveUnreachable`) checks only person rules; this is a role rule.
- `findTransition` finds it as the only rule for the pair. If ADR-004 open
  question 3 is answered yes, a person rule would sit beside it and be
  chosen by the actor's kind.
- `BEFORE_VERIFIED -> draft` still returns a translated unit when its
  writer reworks it, and `translated -> interviewed` is unchanged. This
  rule moves no unit past `translated` or back from it.
- `DECISION_SCHEMAS` gains `translation-decision@3`, so the probe step and
  `probeCheck` accept it. The callers of `reviewed -> translated` pass only
  a round's A decisions, so their guards never see a @3.

### Holding entries (criteria 32, 33)

A **holding entry** for a flag:

- has no `driver_key`;
- has an `affects` that names the unit (an item id or an option key) or,
  for an option, its question. `affects` is read as a flow list and
  matched by exact tokens;
- waits: its `status` is `waiting`, or `decided` with an answer that
  `acceptDecision` does not accept (OA-A).

Confirmation entries and cap entries always have a `driver_key`, so they
never hold a flag.

While an entry holds a flag:

- the flag is reported as held, naming the entry;
- nothing is written to the queue (OA-D);
- no packet is made, so no round counts toward the cap (criterion 32).

Once the entry's answer is accepted, the next run judges the flag again,
with criteria 15, 16, 18 and 19 in their places. If it is routed, the packet
carries `person_decisions`:

- every accepted entry with no `driver_key` whose `affects` names the unit
  or its question;
- each with `kind: holding-entry`, the log id, option, `decided_by`,
  `delegated_under` and basis, and `provisional` and `audit` as
  `decisionRecord` gives them.

The order shows these as decisions the reconciler does not reopen
(criterion 33). On the run, only dq-024 holds, and only F4 and F5.

### The cap (criterion 24)

`reconsiderationCapState(key, lang)` is modelled on `questionCapState`. It
walks the chain of entries `<key>|<lang>|reconsideration-cap`, then
`<key>|<lang>|reconsideration-cap|2`, and so on:

- **Rounds given:** the stored packets that carry a flag on the unit key
  and language. A round counts once it is ordered, whatever its answer.
- **Rounds allowed:** 1 plus the accepted `rework` answers along the
  chain.
- **Entry missing:** the chain ends here.
- **Entry without an accepted answer:** it is the waiting entry. A
  delegated answer is not accepted, because the bilingual experts co-own
  the entry (`delegationScope`); `notApplied` holds it as
  `decision_not_accepted`.
- **`rework` accepted:** one more round is allowed.
- **`accept` accepted:** the flags whose lines are attached to that entry
  are answered by that log id. The unit does not change.
- **Any other option:** held as `unknown_option`, and the entry counts as
  waiting.

A flag that reaches check 12 with rounds given at least rounds allowed:

- is shown at the cap, with the entry;
- is attached to the waiting entry with `from: persona`. If no entry
  waits, it opens the next entry of the chain, carrying the opening flags
  as its first lines.

The cap entry:

- kind `choose`;
- options `accept` (keep the current translation: the flags attached here
  are not carried, and the unit does not change) and `rework` (one more
  reconsideration of the open flags);
- owner "bilingual experts; owner";
- `affects: [<item id or question id>]`;
- no recommendation and no `provisional_choice`;
- a question that quotes the open flags, labeled simulated.

When rounds given are below rounds allowed, the flag is routed. Its unit in
the packet carries the earliest accepted `rework` answer that no packet has
carried yet (`kind: reconsideration-cap`, log id, basis). That round takes
every open flag on the unit and language, attached or not. While it waits
for an answer, nothing more is carried (check 11).

Rounds are counted per unit and language across translation packets, as
the spec says.

### Appending to people's entries (criteria 8, 24, 31)

The driver appends three kinds of line under an entry's `attached_remarks`,
in the existing line format
`    - {ref: "<ref>", from: <source>, file: <path>, text: "<text>"}`:

| For | Target entry | `ref` | `from` | `file` | Text |
| --- | --- | --- | --- | --- | --- |
| a kept flag (criterion 8) | the confirmation entry of `current_from` | `<report>@<v>\|<blind id>` | `reconsideration` | the answer | unit id and blind id; the persona (simulated), the text and form it read, its quote and reason; the reconciler's reason (provisional) |
| a note (criterion 31) | the confirmation entry of each moved unit's `revises`, one note per entry and `apply-reconsideration` step | `<decision>@1\|<unit ids moved, sorted, comma-separated>` | `panel-decision` | the decision | the new decision's id and version, its entry, the units and language changed; provisional |
| a capped flag (criterion 24) | the chain's waiting entry | `<report>@<v>\|<blind id>` | `persona` | the report | unit id; the persona (simulated), the text read, its quote and reason |

Lines are appended only to an entry with no accepted decision. Each line is
appended once, recognised by `ref` through `attachedRemarks`. Quotes are
labeled simulated (criterion 13).

The write, `insertUnderEntry`, is shared with `attachRemarks`:

1. Read the file as text T.
2. Build one insertion S at an offset inside the entry's block: after its
   last `    - {ref:` line or, if there is none, as `  attached_remarks:`
   plus the lines at the block's end, as today.
3. Check that the new text with S removed is T, byte for byte. Every other
   field of every entry is then byte-equal.
4. Write the new text to a temporary file beside the queue.
5. Read the queue again:
   - if it is still T, rename the temporary file over it;
   - if it has changed, rebuild S once from the new text;
   - if it changes again, delete the temporary file, write nothing, and
     hold `queue_changed_during_run`. The next run tries again; appends
     are idempotent by `ref`.

`ensureQueue` still appends, and it takes an optional list of opening lines
that it writes in the same append.

Limit: the window is narrowed, not closed. An editor that saves a buffer it
read before the rename overwrites the new lines. The next run finds them
missing by `ref` and appends them again. Lines are never withdrawn (ADR-004's
limit stays). Each line names its source file and version, and the report
shows the flag's current state.

### The report (criterion 26)

- **The list.** `report.reconciler_flags` has one line per flag, sorted by
  key:

  ```
  { flag, unit, language, persona, state, detail, order?, queue?, decision?, file?, provisional: true }
  ```

- **States:**
  - `carried`;
  - `answered` (the detail says changed, kept, escalated, source or
    accepted);
  - `waiting-panel`;
  - `waiting-person`;
  - `held-by-entry`;
  - `waiting-writer`;
  - `held`;
  - `at-cap`;
  - `not-current`.
- **Quotes.** Any quote in `detail` is labeled simulated.
- **When it is computed.** `flagStates` computes the list after the passes,
  so every run that finds a state prints it.
- **Escalations.**
  - The loop at `run.mjs` lines 1175–1177 is removed.
  - Escalated answers are also pushed into `report.escalations`.
  - An answer's own `escalations` list is shown as for any agent file
    (lines 1173–1174, unchanged).

### Models and effort (criterion 27)

- Add `["persona", "reconciler"]` to `effort_not_below` in
  `runs/supervisor-support/models.json`.
- Extend its `note`: the persona runs at no lower effort than the
  reconciler, whose reconsideration its flags feed (ADR-005).
- Both roles run at `high` today, so the file passes. `checkModels` does
  not change.

### The snapshot test (criteria 29, 30)

1. Pin `5973d29a8153802bd8071cd90bf0d1afc3ec130e`. CI clones with fetch
   depth 0, as for the existing pins.
2. Extract `runs/supervisor-support` and `decisions` from it into
   `fs.mkdtempSync(os.tmpdir())`, and remove `agent-output`,
   `agent-output-held` and `orders`.
3. Digest every file under the real `runs/supervisor-support` and
   `decisions/`.
4. Run
   `drive('supervisor-support', { retrieval, runsDir, queueFile, logFile, clock: fixedClock() })`
   with the temporary paths.

Assert:

- **The orders:**
  - exactly two `reconsider-*` orders: `reconsider-he`, whose `.md` and
    `.json` carry F1 and F2, and `reconsider-ru`, which carries F3;
  - each shows its quotes labeled simulated;
  - each has the reconciler's model and effort.
- **F4 and F5:**
  - held, with dq-024 and no other entry;
  - no packet holds `ss-q-gender--other`.
- **Nothing else for the five:**
  - no `rate-reconsideration-*` order, decision@3 or new unit version;
  - none of the five among `report.escalations`.
- **The queue:**
  - the temporary queue is byte-equal to the one extracted;
  - the blocks of dq-024, dq-050, dq-052, dq-053 and dq-054 are byte-equal
    (criterion 30).
- **A second run:**
  - the same orders, the same flag lines and no new store file
    (criterion 22).
- **The real directories:** the digest of the real directories is
  unchanged.

## What it does not decide

- **The catalog trail.** `catalog.mjs` `trailOf` does not list
  reconsideration packets, answers or rating@2. It will list a decision@3
  only where it lists decisions by prefix. This is for the catalog line.
- **Stale appended lines.** Withdrawing them stays an open limit (ADR-004).
- **The A step.** Whether a translation round's A step moves to
  rating@2 and decision@3 is not decided.
- **The binding's Models sentence.** "Persona ... not below the writers its
  flags feed" would also name the reconciler. Changing it is the owner's
  edit of the binding.
- **A person's later choice on translated units.** This record adds only
  the panel's role rule. It does not answer ADR-004 open question 3.
- **New translations because of a flag.** Retranslation (the T step) is
  out of scope (a non-goal).
- **A role set for translation-reconciliation.** Whether one is needed
  under `evals/roles/` before line L2 is the coordinator's to raise (gap
  G1).
- **Distinct models.** No `distinct` pair is added for the reconsideration.
  The persona and the reconciler already run on different models.
- **The open items in `Findings for the product role`** are not built
  beyond the interim behaviour named there.

## Consequences

- **Easier:**
  - each reconciler flag gets an answer from the role that owns it, and a
    changed choice reaches the unit without a session acting by hand;
  - the bilingual experts see the kept flags and the replaced versions
    under the entries they answer;
  - every report shows where each flag stands.
- **Harder:**
  - a `translated` unit can now get a new version without going back
    through `reviewed`;
  - readers of a unit's translation must take its latest version (the
    bundle and the catalog do), and the catalog sees a new source version;
  - two versions of the rating and decision schemas are in use at once.
- **Must now be maintained:**
  - the order of checks in `flagStates`;
  - the cap chain's keys and option vocabulary (`accept`, `rework`);
  - the `from` vocabulary of `attached_remarks` (`reconsideration`,
    `panel-decision`, `persona`);
  - the guarded queue write;
  - the two new briefs;
  - the `carries` field of orders.
- **Existing tests:**
  - tests on the pinned snapshot `645b4fd` (`person-decisions.test.mjs`)
    will see F1–F3 routed: two more stored packets and two more orders. An
    assertion over the whole set of orders, stored files or `done` may need
    to change. Criterion 28 requires each such change to be named in the
    review;
  - no existing test asserts the escalation lines that are removed.
- **Would be wrong if any of these is observed:**
  - two stored packets list the same flag key;
  - a unit moves after a person decided the entry its version rested on;
  - a unit's translation changes in one language with neither a decision@3
    nor a person's decision among the transition's evidence;
  - a byte outside an inserted span of `decisions/queue.yaml` changes;
  - the snapshot run writes under the real `runs/` or `decisions/`;
  - the same store gives a flag two states.

## Criteria and where the design meets them

| # | Where | Step |
| --- | --- | --- |
| 1 | `A flag and its state` (check 13); `The reconsideration packet and its order` (step, order, `reconciler` row) | 5 |
| 2 | packet content; the brief; `carries` in `.json`; `render()` | 5 |
| 3 | `The correction`: only changed keys, the other language carried over | 9 |
| 4 | the packet groups all of a unit's flags; the check requires each flag answered | 5, 6 |
| 5 | `reconsiderationCheck` (one verdict for the driver and `--check`); held through `agentStep` | 6 |
| 6 | `After the answer`, `changed`: three blind ratings, combination, the entry written before the decision | 7, 8 |
| 7 | new ids only; the answer's inputs [packet, reports] filled in by the driver | 6 |
| 8 | `keep`; `Appending to people's entries`, row 1 | 6 |
| 9 | `escalate`; `The report`, escalations | 6 |
| 10 | `source`: `remarkIndex` reads the answer | 6 |
| 11 | `The correction`: rule, guard, writer check, evidence, remarks | 9 |
| 12 | `After the answer` 4: the probe helper for decision@3 | 10 |
| 13 | `provisional: {const: true}` in the four schemas; the unit move is provisional; simulated labels in the packet, the answer check, lines, remarks, report | 1, 5–11 |
| 14 | check 1 | 4 |
| 15 | check 6; also at move time in the guard | 4, 9 |
| 16 | check 8; also at move time (`revises`) | 4, 9 |
| 17 | check 5; the move's caller | 4, 9 |
| 18 | check 4 | 4 |
| 19 | check 9 | 4 |
| 20 | check 2 | 4 |
| 21 | latest versions only; carried keys keep their chain; redone flags judged by checks 1–13 | 4, 11 |
| 22 | recognition by content, fixed ids, `driver_key`, code-step keys, appends by `ref`; `flagStates` after the passes | 5, 13 |
| 23 | check 11 | 5 |
| 24 | `The cap` | 11 |
| 25 | `orderBinding` through `agentStep`, unchanged | 6 |
| 26 | `The report` | 4, 13 |
| 27 | `Models and effort` | 2 |
| 28 | `Implementation steps` 14 | 14 |
| 29 | `The snapshot test` | 13 |
| 30 | `The snapshot test` (the five entries' blocks; nothing appended to dq-024) | 13 |
| 31 | `Appending to people's entries`, row 2 | 9 |
| 32 | `Holding entries`; check 10 | 4 |
| 33 | `Holding entries` (release, `person_decisions`) | 4, 12 |
| 34 | `Line L2` | L2 |
| 35 | the carried chain's first rule; the move's caller | 9 |

Every criterion is mapped. Criteria 1, 6 and 11 are mapped with the
reservations in P1 and P2 below.

## Findings for the product role

Each finding is a part of the spec that is silent or cannot be built as
written. The record does not decide them. Until they are answered, the
interim behaviour is: build nothing for that part, and show the flag in the
report.

- **P1 (criteria 1, 11, 16; `In scope`, first bullet).** The spec does not
  cover a flag on a unit that is not `translated`.
  - Example: an agreed unit whose item or question is still `reviewed`
    because the other language, or a sibling option, was split; or a unit
    the owner has moved past `translated`.
  - Criterion 1's condition ("its translation in that language [is] the
    one the persona read") and criterion 11's move both assume a stored
    translation. `In scope` says every flag is carried unless a failure
    case stops it, and no failure case names this one.
  - Interim: held, `not_translated` (check 7). Once the unit is
    `translated`, the flag is judged by the checks after check 7 and,
    unless one of them applies, routed under criterion 1.
  - No such flag is on the run.
- **P2 (criterion 6, with criterion 11 and `Non-goals`).** The spec does
  not say what applying a person's answer to the split entry of a
  reconsideration decision does.
  - ADR-004 applies `unit_choices` only through `reviewed -> translated`,
    and a `translated` unit has no person rule for this (ADR-004 open
    question 3).
  - Interim: the entry is written and the unit stays (as criterion 6's
    check asks), and the flag shows waiting on a person with the entry. A
    recorded answer is reported, not applied, and the entry's option text
    says so.
- **P3 (criterion 8, with criterion 35).** Criterion 8 appends a kept flag
  to the confirmation entry, but it does not say what happens when a
  person decided that entry after the order was made. Criterion 31 limits
  its own note to an entry that "waits"; criterion 8 does not.
  - Interim: append only to an entry with no accepted decision, as
    `attachRemarks` does today. The flag is shown kept, with the entry and
    the log id.

## Implementation steps

Each step is one commit and leaves the gate passing. Write the listed tests
first.

1. **Schemas.** Once the owner approves, remove "Draft (ADR-005,
   proposed ...)" from the four descriptions.
   - Tests: P2 `SAMPLES` and `OFF_SCHEMA` for the four schemas; decision@2
     content under @3 and rating@1 content under @2 are refused; @2 does
     not accept the choice `current`.
   - Foundation for criteria 5, 6, 11 and 13.
2. **Models.** Add the pair and the note.
   - Tests: `checkModels` on a copy of the real file with the persona at
     `medium` is refused, naming the pair; the real file passes.
   - Criterion 27.
3. **Queue write.** Add `insertUnderEntry` (a small module with injectable
   read and rename, so it can be tested), move `attachRemarks` onto it,
   and give `ensureQueue` opening lines.
   - Tests: the existing `attached_remarks` tests pass unchanged; an
     insertion leaves every other byte equal; a queue changed between read
     and rename keeps the person's change, and the line is retried or held
     `queue_changed_during_run`.
   - Groundwork for the byte-equal clause of criteria 8, 24 and 31.
4. **`flagStates` and the report.** Checks 1–13 without routing: routed
   flags are shown held, `not_built`, for this one commit. Add
   `report.reconciler_flags` and remove the escalation loop.
   - Tests (each with the queue byte-equal):
     - criterion 14: an unknown blind id beside a valid flag;
     - criterion 15: the item revised after the probe;
     - criterion 16: the unit's forms changed;
     - criterion 17: both branches;
     - criterion 18: an accepted `drop`;
     - criterion 19: a confirmation entry decided `confirm`;
     - criterion 20: the reconciliation removed;
     - criterion 21: a redo of a report whose flag is not yet carried;
     - criterion 32: the five holding-entry cases;
     - criterion 33: a delegated answer on a co-owned entry stays held,
       also when its status reads `decided`;
     - no "return to reconciler" escalation line remains.
   - Criteria 14–20, 21 (first branch), 26 (partly), 32 and 33 (the hold).
5. **The packet and the order.** The packet builder (code); add the packet
   to `BLIND_SCHEMAS`; the step `reconsider-<lang>`; `briefs/reconsideration.md`;
   `carries`; `reconsiderationPhase()`.
   - Tests:
     - criterion 1: one order, with the reconciler's model and effort,
       carries the flag;
     - criterion 2: the `.md` and `.json` contain the quote, the reason,
       "simulated", the English text and both translations; an unfilled
       placeholder is an error;
     - criterion 4: two reports on one unit give one order with both
       quotes;
     - criterion 22: a second run is byte-equal;
     - criterion 23: a second report while the first is unanswered makes
       no second order.
   - Criteria 1, 2, 4, 22 and 23.
6. **The answer.** `reconsiderationCheck`; the `translationChecks`
   entries; `keep` lines (criterion 8); `escalate` (criterion 9); `source`
   in `remarkIndex` (criterion 10).
   - Tests:
     - criterion 5: an answer missing a flag, one naming an uncarried
       unit, and one with no reason are held and not stored; the four
       valid kinds are stored; `--check` gives the driver's verdict;
     - criterion 7: the earlier files are byte-equal, and the inputs name
       the reports;
     - criterion 25: the order-binding cases;
     - criterion 8: one line, every other byte equal, and nothing on a
       second run;
     - criterion 9: two runs, both show the escalation, no order, the
       queue byte-equal;
     - criterion 10: an item's feedback reaches a rework packet; an
       option's reaches a question-rework packet, or the cap entry while
       it waits.
   - Criteria 5, 7, 8, 9, 10 and 25.
7. **Ratings.** The step `rate-reconsideration-<lang>-<p>`,
   `briefs/panelist-reconsideration.md` and the rating@2 check.
   - Tests: after a `changed` answer the unit's translation is unchanged;
     there are three rating orders, each with each flag's quote, reason
     and "simulated", none with another panelist's rating, each on its
     own model.
   - Criterion 6, the first part.
8. **Combination and the decision's entry.** `combineReconsiderationRatings`
   and `recordReconsiderationDecision`; the entry is written before the
   decision is stored.
   - Tests: three agreeing ratings give a provisional decision@3 with its
     own entry, distinct from the earlier one; a split writes an entry and
     the translation stays; agreement on `current` moves nothing.
   - Criteria 6 and 13.
9. **The correction.** The rule in both pipelines, `reconsideredGuard`,
   `apply-reconsideration` and the note (criterion 31).
   - Tests:
     - criterion 11, for an item and for an option: the latest version is
       `translated` and provisional, holds the new choice, and names the
       decision and the reports; the previous file is byte-equal; a
       decision about other English text moves nothing and is reported;
     - criterion 3: unflagged units are unchanged, and the other language
       is carried over;
     - criterion 16: after the move, an older report's flag is not
       current;
     - criterion 35: a person decides between the order and the ratings;
       the unit is unchanged and the log id is reported;
     - criterion 31: exactly one note, nothing on a second run, a second
       note for a second decision;
     - P1 (`proveUnreachable`) still passes.
   - Criteria 3, 11, 15–17 at move time, 31 and 35.
10. **The probe of decision@3.** Add @3 to `DECISION_SCHEMAS`, move the
    probe into a helper, and let `chosenInstruction` read @3.
    - Tests: persona orders for a decision@3, each naming only its persona
      view.
    - Criterion 12.
11. **The cap chain.** `reconsiderationCapState`, the entries and the
    attached flags.
    - Tests (criterion 24's four tests):
      - one round answered, then a new flag: no order; one entry with the
        owner "bilingual experts; owner" and the options `accept` and
        `rework`; a second run adds nothing; a third flag adds one line;
      - an accepted `accept`;
      - an accepted `rework` with the log id and basis in the order, and
        the next entry of the chain;
      - an unknown option and a delegated answer.
    - Also criterion 21's second branch: an answered chain is byte-equal
      after a redo; the redone flag on a changed unit is not current; the
      one on a kept unit reaches the cap entry.
    - Criteria 21 and 24.
12. **Released holding entries.** `person_decisions` of
    `kind: holding-entry`, shown in the order.
    - Tests: an accepted decision of the holding entry gives an order on
      the next run containing the log id, option and basis.
    - Criterion 33.
13. **The full report and the snapshot.**
    - Tests: one store with a flag in each state shows each flag once,
      with its state; then the snapshot test at 5973d29, with its second
      run.
    - Criteria 22, 26, 29 and 30.
14. **The gate.** Run the verification matrix (AGENTS.md). Name in the
    review each existing test changed, and why (for example the
    `645b4fd` tests, which now see F1–F3 routed).
    - Criterion 28.

## Line L2: project-skill changes (criterion 34)

This list is not part of L1. Each change is marked as a draft until the
owner accepts it (dl-005). Each skill must newly say:

- **`scale-domain-foundations`, `Item statuses`:**
  - the `translated -> translated` correction;
  - who performs it: the methodologist panel, provisionally, on its
    decision after a reconsideration;
  - its limits: one language's translation of a `translated` unit; the
    English text and the other language do not change; not while the unit
    is with its writer, dropped, or under a person's decision; the earlier
    version stays; the bilingual experts confirm it.
- **`methodologist-panel`:**
  - for a changed proposal of a reconsideration, the panelists' inputs:
    the reconsideration, the flags labeled simulated (persona, reason,
    quoted restatement), and the versions to choose from (proposed,
    alternative, a, b, and the current version);
  - a flag is a filter, not data;
  - each panelist still rates alone, and the combination is unchanged;
  - the new decision gets its own confirmation entry.

  Checked against `evals/roles/methodologist-panel` and its baseline.
- **`translation-reconciliation`:**
  - among its inputs, persona flags in a reconsideration packet: the
    flagged unit, both translations, the current version, the text each
    persona read, and each flag labeled simulated;
  - for a released flag, the person's decision (log id, option, basis),
    which it does not reopen;
  - the four kinds of answer (a changed proposal with its reason and
    classified differences; the current version kept, with a reason; an
    escalation with its question; feedback to the source), and that each
    flag is answered;
  - that it still does not choose or edit a translation in place;
  - the cap of one reconsideration per unit and language.

  This skill has no set under `evals/roles/` (gap G1; the coordinator's to
  raise).
