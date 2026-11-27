import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCoordinator } from './coordinator.mjs';
import { acceptDecision, AUDIT_MARK, delegationScope, lineage, loadDecisionLog, loadQueue, ownerRoles, provisionalAuthority, supersedeProblem } from './decisions.mjs';
import { itemEntryContent, readQueue, readRunStore } from '../catalog/catalog.mjs';
import { fixedClock, runDryRun } from './dry-run.mjs';
import { blindId, itemPipeline } from './item-pipeline.mjs';
import { questionPipeline } from './questions.mjs';
import { drive } from './run.mjs';
import { loadSchemas, validateFile } from './schemas.mjs';
import { translationChecks } from './translation.mjs';
import { openRetrieval } from '../retrieval/interface.mjs';

/**
 * ADR-004: the driver applies a person's decided answer (and, where the
 * binding allows, a queue entry's provisional choice). Every test works on
 * temporary copies: a fixture decision log and a copy of the queue and the
 * run as of RUN_SNAPSHOT, never the real files. Log ids here are the tests'
 * own (dl-9xx), so they do not depend on the real log's numbering.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const schemas = loadSchemas();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-person-'));
/** The run with the decisions of the owner's delegation queued, before any code applied them. */
const RUN_SNAPSHOT = '645b4fd00ab020bd946a78b1ba53574b396497da';
const DELEGATE = "coordinating agent session under dl-900 (owner's delegation)";

// ----------------------------------------------------------------------
// Fixtures
// ----------------------------------------------------------------------

/** A decision-log entry in the log's own format. */
function logEntry({ id, queue = null, by = DELEGATE, option, basis = 'Fixture basis.', delegated = by === DELEGATE ? 'dl-900' : null, reopens = [], unitChoices = null, extra = [], at = '2026-11-26' }) {
  return [
    `- id: ${id}`, `  queue_entry: ${queue ?? 'null'}`, '  question: A fixture question?', `  decided_by: ${by}`,
    ...(delegated ? [`  delegated_under: ${delegated}`] : []), `  decided_at: ${at}`, `  option: ${option}`, `  basis: '${basis.replace(/'/g, "''")}'`,
    ...(unitChoices ? [`  unit_choices: {${Object.entries(unitChoices).map(([k, v]) => `${k}: ${v}`).join(', ')}}`] : []),
    ...extra, '  overrides_provisional: false', `  reopens: [${reopens.join(', ')}]`, '',
  ].join('\n');
}
const DELEGATION = logEntry({ id: 'dl-900', by: 'owner', option: 'Yes, within a scope.', extra: ['  delegates_to: coordinating agent session'] });

/** Sets (or, with undefined, removes) top-level fields of a queue entry. */
function setEntry(queueFile, id, fields) {
  const blocks = fs.readFileSync(queueFile, 'utf8').split(/^(?=- id: )/m);
  const i = blocks.findIndex((b) => b.startsWith(`- id: ${id}\n`));
  assert.ok(i >= 0, `${id} is in the queue copy`);
  let b = blocks[i];
  for (const [k, v] of Object.entries(fields)) {
    const re = new RegExp(`^ {2}${k}:.*\\n`, 'm');
    const line = v === undefined ? '' : `  ${k}: ${v}\n`;
    b = re.test(b) ? b.replace(re, line) : b.replace(/\n(\n*)$/, `\n${line}$1`);
  }
  blocks[i] = b;
  fs.writeFileSync(queueFile, blocks.join(''));
}

/** The decided or provisional entries the snapshot queue holds, all back to waiting with nothing chosen. */
const PERSON_ENTRIES = ['dq-018', 'dq-024', 'dq-025', 'dq-028', 'dq-031', 'dq-032', 'dq-029', 'dq-030', 'dq-033'];

/**
 * A copy of the run and queue at RUN_SNAPSHOT, every person entry waiting
 * with no provisional choice, and the fixture log `entries` (after the
 * delegation dl-900). `queue` sets fields per entry.
 */
function fixture({ entries = [], queue = {} } = {}) {
  const base = tmp();
  const tar = execFileSync('git', ['-C', root, 'archive', '--format=tar', RUN_SNAPSHOT, 'runs/supervisor-support', 'decisions/queue.yaml'], { maxBuffer: 1 << 28 });
  execFileSync('tar', ['-x', '-C', base], { input: tar });
  const runsDir = path.join(base, 'runs');
  const runDir = path.join(runsDir, 'supervisor-support');
  for (const sub of ['agent-output', 'agent-output-held', 'orders']) fs.rmSync(path.join(runDir, sub), { recursive: true, force: true });
  const queueFile = path.join(base, 'decisions/queue.yaml');
  for (const id of PERSON_ENTRIES) setEntry(queueFile, id, { status: 'waiting', decided_in: undefined, provisional_choice: 'null', provisional_basis: undefined });
  for (const [id, fields] of Object.entries(queue)) setEntry(queueFile, id, fields);
  fs.writeFileSync(path.join(base, 'decisions/log.yaml'), `# fixture log\n\n${[DELEGATION, ...entries].join('\n')}`);
  const options = { retrieval: openRetrieval({ dir: path.join(root, 'corpus') }), runsDir, queueFile, clock: fixedClock() };
  const storeFile = (id, version) => JSON.parse(fs.readFileSync(path.join(runDir, 'store/files', `${id}@${version}.json`), 'utf8'));
  const latest = (id) => {
    const versions = fs.readdirSync(path.join(runDir, 'store/files')).filter((f) => f.startsWith(`${id}@`)).map((f) => Number(f.slice(id.length + 1, -5)));
    return versions.length ? storeFile(id, Math.max(...versions)) : null;
  };
  const initial = new Set(fs.readdirSync(path.join(runDir, 'store/files')));
  return { base, runsDir, runDir, queueFile, options, storeFile, latest, initial };
}

const DEFINITIONS = { item: itemPipeline, question: questionPipeline };
/** Writes an agent's output for a driver order, with the envelope the order names, and `content`. */
function answer(fx, orderName, content) {
  const order = JSON.parse(fs.readFileSync(path.join(fx.runDir, 'orders', `${orderName}.json`), 'utf8'));
  const step = DEFINITIONS[order.pipeline].steps[order.step];
  const file = {
    id: order.file.id, version: order.file.version, schema: step.produces[0].schema, produced_by: { role: step.role, skill: step.skill }, model: order.model,
    inputs: order.inputs, produced_at: '2026-11-27T10:00:00Z', status: step.produces[0].status,
    provisional: order.inputs.some((r) => fx.storeFile(r.id, r.version).provisional), content,
  };
  fs.mkdirSync(path.dirname(path.join(root, order.output)), { recursive: true });
  fs.writeFileSync(path.join(root, order.output), JSON.stringify(file, null, 2));
  return order;
}

const queueText = (fx) => fs.readFileSync(fx.queueFile, 'utf8');
/** Appends log entries to a fixture's log. */
const addLog = (fx, ...entries) => fs.appendFileSync(path.join(fx.base, 'decisions/log.yaml'), `\n${entries.join('\n')}`);
/** A provisional basis that cites the fixture's delegation (decisions.mjs, provisionalAuthority). */
const UNDER_DELEGATION = "'Under the owner''s delegation (dl-900): the reconciler''s version, provisional.'";
const choiceFile = (fx, name) => (fs.existsSync(path.join(fx.runDir, `store/files/${name}@1.json`)) ? fx.storeFile(name, 1) : null);
const entryByKey = (fx, k) => [...loadQueue(fx.queueFile).values()].find((e) => e.driver_key === k);
/** Rework packets the driver made in this fixture (not in the snapshot). */
const newPackets = (fx) => fs.readdirSync(path.join(fx.runDir, 'store/files')).filter((f) => f.startsWith('rework-supervisor-support-') && !f.includes('answer') && !fx.initial.has(f))
  .map((f) => JSON.parse(fs.readFileSync(path.join(fx.runDir, 'store/files', f), 'utf8')));

// ----------------------------------------------------------------------
// The format: the log, the queue, and when a decision is accepted
// ----------------------------------------------------------------------

test('the log reader reads delegated_under, basis, reopens and unit_choices; existing fields stay as they were', () => {
  const dir = tmp();
  const file = path.join(dir, 'log.yaml');
  fs.writeFileSync(file, [DELEGATION, logEntry({ id: 'dl-901', queue: 'dq-001', option: 'rework', basis: "It's the writer's", reopens: ['ss-q-gender', 'x'], unitChoices: { 'i-1': 'proposed', 'i-2': 'a' } })].join('\n'));
  const log = loadDecisionLog(file);
  assert.equal(log.get('dl-900').decided_by, 'owner');
  assert.equal(log.get('dl-900').delegates_to, 'coordinating agent session');
  const d = log.get('dl-901');
  assert.deepEqual([d.decided_by, d.delegated_under, d.option, d.queue_entry, d.basis], [DELEGATE, 'dl-900', 'rework', 'dq-001', "It's the writer's"]);
  assert.deepEqual(d.reopens, ['ss-q-gender', 'x']);
  assert.deepEqual(d.unit_choices, { 'i-1': 'proposed', 'i-2': 'a' });
  assert.match(d.text, /^- id: dl-901/);
  assert.deepEqual(loadDecisionLog(path.join(dir, 'none.yaml')), new Map(), 'no log file is an empty log');
  // supersedes, provisional, audit and decided_at; a quoted option is unquoted.
  fs.writeFileSync(file, [DELEGATION, logEntry({ id: 'dl-901', queue: 'dq-001', option: 'rework' }), logEntry({ id: 'dl-902', queue: 'dq-001', option: '"rework"', extra: ['  supersedes: dl-901', '  provisional: true', '  audit: not yet'] })].join('\n'));
  const l2 = loadDecisionLog(file);
  assert.deepEqual([l2.get('dl-902').option, l2.get('dl-902').supersedes, l2.get('dl-902').provisional, l2.get('dl-902').audit, l2.get('dl-902').decided_at], ['rework', 'dl-901', true, 'not yet', '2026-11-26']);
  assert.deepEqual(lineage(l2, 'dl-902'), ['dl-902', 'dl-901']);
  // A folded or block value is refused, not read as its first token or as empty.
  for (const bad of [["  basis: >-", "    folded text"], ['  reopens:', '    - ss-q-gender']]) {
    fs.writeFileSync(file, `${DELEGATION}\n- id: dl-903\n  queue_entry: dq-1\n  decided_by: owner\n  option: x\n${bad.join('\n')}\n`);
    assert.throws(() => loadDecisionLog(file), /not a single-line value/, bad[0]);
    // Not strict (the driver): that entry is left out and listed; the others are read.
    const tolerant = loadDecisionLog(file, { strict: false });
    assert.equal(tolerant.has('dl-903'), false);
    assert.ok(tolerant.has('dl-900'));
    assert.match(tolerant.problems[0].reason, /dl-903: .* not a single-line value/);
  }
  // The real log reads (shape only; its ids are not assumed).
  const real = loadDecisionLog(path.join(root, 'decisions/log.yaml'));
  assert.ok([...real.values()].some((e) => e.delegates_to && e.decided_by === 'owner'), 'the real log holds the owner\'s delegation');
  assert.ok([...real.values()].every((e) => Array.isArray(e.reopens)));
});

test('owner fields name their roles', () => {
  assert.deepEqual(ownerRoles('owner'), ['owner']);
  assert.deepEqual(ownerRoles('owner; human methodologist'), ['owner', 'human methodologist']);
  assert.deepEqual(ownerRoles('bilingual experts (Hebrew, Russian); owner'), ['bilingual experts', 'owner']);
  assert.deepEqual(ownerRoles('owner, with the bilingual experts'), ['owner', 'bilingual experts']);
  assert.deepEqual(ownerRoles('owner; human methodologist at audit'), ['owner', 'human methodologist at audit']);
});

test('the scope of the owner\'s delegation: the owner alone, or with the human methodologist (provisional until the audit); any other co-owner waits', () => {
  const e = (owner) => ({ id: 'dq-1', owner });
  assert.deepEqual(delegationScope(e('owner')), { ok: true, audit: false });
  assert.deepEqual(delegationScope(e('owner; human methodologist')), { ok: true, audit: true });
  assert.deepEqual(delegationScope(e('owner; human methodologist at audit')), { ok: true, audit: true });
  for (const owner of ['owner, with the bilingual experts', 'bilingual experts; owner', 'owner; responsible researcher', 'owner; human methodologist; bilingual experts', 'owner (with the bilingual experts)', 'owner; human methodologist (panel calibration)']) {
    const r = delegationScope(e(owner));
    assert.equal(r.ok, false, owner);
    assert.match(r.reason, /^waiting: delegated answer on a co-owned entry; needs the owner's own answer or a scope ruling/);
  }
  assert.equal(delegationScope(e('bilingual experts')).ok, false);
});

test('a decision is accepted when its entry is decided in it and it is by an owner the entry names, or delegated by the owner, by its delegate, on an entry in the delegation\'s scope', () => {
  const dir = tmp();
  const file = path.join(dir, 'log.yaml');
  fs.writeFileSync(file, [
    DELEGATION,
    logEntry({ id: 'dl-901', queue: 'dq-1', option: 'rework' }),
    logEntry({ id: 'dl-902', queue: 'dq-2', by: 'bilingual experts', option: 'choose' }),
    logEntry({ id: 'dl-903', queue: 'dq-3', option: 'rework', delegated: 'dl-404' }),
    logEntry({ id: 'dl-904', by: 'human methodologist', option: 'x' }),
    logEntry({ id: 'dl-905', queue: 'dq-5', option: 'rework', delegated: 'dl-904' }),
    logEntry({ id: 'dl-906', queue: 'dq-6', by: 'owner', option: 'y' }),
    logEntry({ id: 'dl-907', queue: 'dq-7', by: "coordinating agent session under dl-906 (owner's delegation)", option: 'rework', delegated: 'dl-906' }),
    logEntry({ id: 'dl-908', queue: 'dq-8', by: 'someone', option: 'z' }),
    logEntry({ id: 'dl-909', queue: 'dq-9', by: 'writer-b', option: 'independent', delegated: 'dl-900' }),
    logEntry({ id: 'dl-910', queue: 'dq-10', by: 'owner', option: 'rework', delegated: 'dl-900' }),
    logEntry({ id: 'dl-911', queue: 'dq-11', option: 'rework', at: '2026-11-25' }),
    logEntry({ id: 'dl-912', queue: 'dq-12', by: 'Owner', option: 'rework' }),
    logEntry({ id: 'dl-920', queue: 'dq-20', by: 'owner', option: 'rework' }),
    logEntry({ id: 'dl-921', queue: 'dq-20', option: 'drop', extra: ['  supersedes: dl-920'] }),
    logEntry({ id: 'dl-922', queue: 'dq-22', option: 'drop', extra: ['  supersedes: dl-901'] }),
    logEntry({ id: 'dl-923', queue: 'dq-1', option: 'drop', extra: ['  supersedes: dl-999'] }),
    logEntry({ id: 'dl-924', queue: 'dq-1', option: 'drop', extra: ['  supersedes: dl-901'] }),
    logEntry({ id: 'dl-925', by: 'owner', option: 'reopen', reopens: ['q'] }),
    logEntry({ id: 'dl-926', by: 'writer-b', delegated: null, option: 'never mind', extra: ['  supersedes: dl-925'] }),
  ].join('\n'));
  const log = loadDecisionLog(file);
  const entry = (id, owner, decidedIn, status = 'decided') => ({ id, owner, status, decided_in: decidedIn });
  const alone = acceptDecision(entry('dq-1', 'owner', 'dl-901'), log);
  assert.deepEqual([alone.ok, alone.delegated_under, alone.decided_by, alone.provisional, alone.audit], [true, 'dl-900', DELEGATE, false, null], 'a delegated decision is accepted as such, and marked');
  const audited = acceptDecision(entry('dq-1', 'owner; human methodologist', 'dl-901'), log);
  assert.deepEqual([audited.ok, audited.provisional, audited.audit], [true, true, AUDIT_MARK], 'beside the methodologist: provisional until the audit');
  const direct = acceptDecision(entry('dq-2', 'bilingual experts; owner', 'dl-902'), log);
  assert.deepEqual([direct.ok, direct.delegated_under, direct.audit], [true, null, null]);
  const refusals = [
    [entry('dq-1', 'owner', 'dl-901', 'waiting'), /waiting/],
    [entry('dq-1', 'owner', null), /names no decided_in/],
    [entry('dq-1', 'owner', 'dl-999'), /not in the decision log/],
    [entry('dq-9', 'owner', 'dl-901'), /answers dq-1, not dq-9/],
    [entry('dq-3', 'owner', 'dl-903'), /delegation dl-404 is not in the log/],
    [entry('dq-5', 'owner', 'dl-905'), /decided by human methodologist, not the owner/],
    [entry('dq-7', 'owner', 'dl-907'), /delegates nothing/],
    [entry('dq-1', 'bilingual experts', 'dl-901'), /not the owner/],
    [entry('dq-1', 'owner, with the bilingual experts', 'dl-901'), /waiting: delegated answer on a co-owned entry/],
    [entry('dq-1', 'bilingual experts; owner', 'dl-901'), /waiting: delegated answer on a co-owned entry/],
    [entry('dq-8', 'owner', 'dl-908'), /decided by someone/],
    [entry('dq-9', 'owner', 'dl-909'), /decided by writer-b, not by the delegate dl-900 names/],
    [entry('dq-10', 'owner', 'dl-910'), /decided by owner, not by the delegate/],
    [entry('dq-11', 'owner', 'dl-911'), /before its delegation/],
    [entry('dq-12', 'owner', 'dl-912'), /decided by Owner/],
    [entry('dq-20', 'owner', 'dl-921'), /delegated answer and supersedes dl-920, owner's own decision/],
    [entry('dq-22', 'owner', 'dl-922'), /supersedes dl-901, which answers dq-1, not dq-22/],
    [entry('dq-1', 'owner', 'dl-923'), /supersedes dl-999, which is not in the log/],
  ];
  for (const [e, why] of refusals) {
    const r = acceptDecision(e, log);
    assert.equal(r.ok, false, `${e.id} ${e.decided_in}`);
    assert.match(r.reason, why);
  }
  // A valid supersede: same queue entry, no more authority below; its lineage counts what the old one carried.
  const sup = acceptDecision(entry('dq-1', 'owner', 'dl-924'), log);
  assert.deepEqual([sup.ok, sup.lineage], [true, ['dl-924', 'dl-901']]);
  assert.deepEqual(lineage(log, 'dl-922'), ['dl-922'], 'an invalid supersede carries nothing over');
  const queue = new Map([['dq-1', entry('dq-1', 'owner', 'dl-924')], ['dq-20', entry('dq-20', 'owner', 'dl-921')]]);
  assert.equal(supersedeProblem('dl-924', log, queue), null);
  assert.match(supersedeProblem('dl-921', log, queue), /owner's own decision/);
  assert.match(supersedeProblem('dl-926', log, queue), /no queue entry and is not the owner's own decision/, 'a writer cannot cancel the owner\'s reopening');
  // A provisional choice is set under the owner's delegation, named in a fixed form: provisional_by, else the first dl-N.
  const pa = (fields) => provisionalAuthority({ id: 'dq-1', provisional_choice: 'proposed', ...fields }, log);
  assert.deepEqual(pa({ provisional_basis: 'Under dl-900.' }), { ok: true, by: 'dl-900' });
  assert.deepEqual(pa({ provisional_by: 'dl-900', provisional_basis: 'See dl-901.' }), { ok: true, by: 'dl-900' });
  for (const fields of [{}, { provisional_basis: 'Under dl-901.' }, { provisional_basis: 'Under dl-904.' }, { provisional_basis: 'See dl-901, under dl-900.' }, { provisional_by: 'dl-901', provisional_basis: 'Under dl-900.' }, { recommendation: '{option: proposed, by: "pipeline driver (code)", rationale: r}' }]) {
    assert.equal(pa(fields).ok, false, JSON.stringify(fields));
  }
});

// ----------------------------------------------------------------------
// The coordinator: a person's transition on a delegated decision
// ----------------------------------------------------------------------

async function dryCoordinator(log, queue, definition = itemPipeline) {
  const dir = tmp();
  const clock = fixedClock();
  await runDryRun({ dir, clock });
  return createCoordinator({ dir, definition, clock, contentChecks: translationChecks, decisions: log, queue });
}
/** The item pipeline with `translated -> interviewed` opted in to delegated answers: the mechanism, not a rule the project has. */
const OPT_IN = { ...itemPipeline, transitions: itemPipeline.transitions.map((t) => (t.from === 'translated' && t.to === 'interviewed' ? { ...t, by: { ...t.by, delegable: true } } : t)) };
const delegatedLog = (extra = []) => {
  const dir = tmp();
  const file = path.join(dir, 'log.yaml');
  fs.writeFileSync(file, [DELEGATION, logEntry({ id: 'dl-901', queue: 'dq-1', option: 'go' }), logEntry({ id: 'dl-902', queue: 'dq-2', option: 'go', delegated: 'dl-404' }), ...extra].join('\n'));
  return loadDecisionLog(file);
};

test('person rules take no delegated answer unless they opt in; where one does, a delegated decision performs it in the delegate\'s name, marked, and is refused without its queue entry, out of scope, or with a broken delegation', async () => {
  const log = delegatedLog();
  const queue = new Map([['dq-1', { id: 'dq-1', owner: 'owner', status: 'decided', decided_in: 'dl-901' }], ['dq-2', { id: 'dq-2', owner: 'owner', status: 'decided', decided_in: 'dl-902' }]]);
  const delegate = { kind: 'person', name: DELEGATE };
  // The project's rules: the owner's later transitions are the owner's own.
  const own = await dryCoordinator(log, queue);
  const translated = own.store.ids().map((x) => own.store.latest(x)).find((u) => u.schema === 'item@1' && u.status === 'translated').id;
  const refused = own.transition(translated, 'interviewed', delegate, { decision: 'dl-901' });
  assert.equal(refused.ok, false);
  assert.match(refused.refusal.detail, /takes no delegated answer \(not delegable\)/);
  for (const t of [...itemPipeline.transitions, ...questionPipeline.transitions].filter((r) => r.by.kind === 'person')) assert.notEqual(t.by.delegable, true, `${t.from} -> ${t.to}`);
  const c = await dryCoordinator(log, queue, OPT_IN);
  const id = c.store.ids().map((x) => c.store.latest(x)).find((u) => u.schema === 'item@1' && u.status === 'translated').id;
  assert.equal(c.transition(id, 'interviewed', { kind: 'person', name: 'owner' }, { decision: 'dl-901' }).refusal.reason, 'no_decision', 'the delegate\'s decision is not the owner\'s');
  assert.equal(c.transition(id, 'interviewed', delegate, { decision: 'dl-902' }).refusal.reason, 'no_decision', 'a delegation not in the log');
  const noQueue = await dryCoordinator(log, null, OPT_IN);
  assert.match(noQueue.transition(id, 'interviewed', delegate, { decision: 'dl-901' }).refusal.detail, /needs its queue entry/);
  const notOwners = await dryCoordinator(log, new Map([['dq-1', { id: 'dq-1', owner: 'bilingual experts', status: 'decided', decided_in: 'dl-901' }]]), OPT_IN);
  assert.match(notOwners.transition(id, 'interviewed', delegate, { decision: 'dl-901' }).refusal.detail, /belongs to bilingual experts, not the owner/);
  const coOwned = await dryCoordinator(log, new Map([['dq-1', { id: 'dq-1', owner: 'owner, with the bilingual experts', status: 'decided', decided_in: 'dl-901' }]]), OPT_IN);
  assert.match(coOwned.transition(id, 'interviewed', delegate, { decision: 'dl-901' }).refusal.detail, /waiting: delegated answer on a co-owned entry/);
  // Beside the methodologist: performed, provisional, and marked as waiting for the audit.
  const audited = await dryCoordinator(log, new Map([['dq-1', { id: 'dq-1', owner: 'owner; human methodologist', status: 'decided', decided_in: 'dl-901' }]]), OPT_IN);
  const a = audited.transition(id, 'interviewed', delegate, { decision: 'dl-901' });
  assert.equal(a.ok, true, a.refusal?.detail);
  assert.equal(a.unit.transitions.at(-1).provisional, true);
  assert.equal(a.unit.provisional, true);
  assert.match(a.unit.transitions.at(-1).remarks, new RegExp(`Provisional: ${AUDIT_MARK}\\.`));
  const notDecided = await dryCoordinator(log, new Map([['dq-1', { id: 'dq-1', owner: 'owner', status: 'waiting' }]]), OPT_IN);
  assert.match(notDecided.transition(id, 'interviewed', delegate, { decision: 'dl-901' }).refusal.detail, /not decided in dl-901/);
  const done = c.transition(id, 'interviewed', delegate, { decision: 'dl-901', remarks: 'Fixture.' });
  assert.equal(done.ok, true);
  const event = done.unit.transitions.at(-1);
  assert.deepEqual(event.by, delegate);
  assert.equal(event.decision, 'dl-901');
  assert.match(event.remarks, /^Delegated decision dl-901 under dl-900 \(the owner's delegation\).*not the owner's own judgement\. Fixture\.$/);
});

test('on a pair a person shares with code or a role, the actor\'s kind selects the rule: no agent or code reaches the person\'s rule', async () => {
  const dir = tmp();
  const file = path.join(dir, 'log.yaml');
  fs.writeFileSync(file, [DELEGATION, logEntry({ id: 'dl-901', queue: 'dq-1', by: 'owner', option: 'independent' })].join('\n'));
  const c = await dryCoordinator(loadDecisionLog(file), new Map([['dq-1', { id: 'dq-1', owner: 'owner', status: 'decided', decided_in: 'dl-901' }]]));
  // The dry run's rights-flagged item: accepted by the review, flagged by the rights check.
  const flagged = 'dry-run-f2-a3';
  const u = c.unit(flagged);
  assert.equal(u.status, 'draft');
  const evidence = c.store.ids().map((x) => c.store.latest(x)).filter((f) => ['review@1', 'rights-check@1'].includes(f.schema)).map((f) => ({ id: f.id, version: f.version }));
  assert.equal(evidence.length, 2);
  for (const actor of [{ kind: 'code', name: 'coordinator' }, { kind: 'role', name: 'scale-ip-guard' }, { kind: 'role', name: 'item-review' }]) {
    const r = c.transition(flagged, 'reviewed', actor, { evidence, decision: 'dl-901' });
    assert.equal(r.ok, false, `${actor.kind}:${actor.name}`);
    assert.ok(['guard_failed', 'wrong_actor'].includes(r.refusal.reason), r.refusal.reason);
    assert.doesNotMatch(r.refusal.detail, /decision/, 'refused under the code rule, not the person\'s');
  }
  assert.equal(c.unit(flagged).version, u.version);
  const moved = c.transition(flagged, 'reviewed', { kind: 'person', name: 'owner' }, { evidence, decision: 'dl-901' });
  assert.equal(moved.ok, true, moved.refusal?.detail);
  assert.equal(moved.unit.transitions.at(-1).decision, 'dl-901');
  // reviewed -> translated by a person needs a choice in the evidence; the panel's role and code keep their own rules.
  const t = c.transition(flagged, 'translated', { kind: 'person', name: 'owner' }, { decision: 'dl-901' });
  assert.match(t.refusal.detail, /no decided translation choice/);
  // A rights clearance is the owner's own: a delegated answer, valid in itself, does not perform it.
  fs.appendFileSync(file, `\n${logEntry({ id: 'dl-902', queue: 'dq-2', option: 'independent' })}`);
  const d = await dryCoordinator(loadDecisionLog(file), new Map([['dq-2', { id: 'dq-2', owner: 'owner', status: 'decided', decided_in: 'dl-902' }]]));
  const r = d.transition(flagged, 'reviewed', { kind: 'person', name: DELEGATE }, { evidence, decision: 'dl-902' });
  assert.equal(r.ok, false);
  assert.match(r.refusal.detail, /takes no delegated answer/);
});

// ----------------------------------------------------------------------
// The driver on a copy of the run
// ----------------------------------------------------------------------

describe('the driver applies people\'s decisions (copies of the run)', { concurrency: true }, () => {
  test('nothing decided: nothing is applied, the capped items and split units wait as before', async () => {
    const fx = fixture();
    const report = await drive('supervisor-support', fx.options);
    assert.deepEqual(report.decisions, []);
    assert.deepEqual(newPackets(fx), [], 'no rework packet for a capped item');
    for (const [id, q] of [['ss-appreciation-b3', 'dq-025'], ['ss-appreciation-b5', 'dq-028']]) assert.ok(report.waiting.some((w) => w.what.startsWith(`${id}:`) && w.queue === q), id);
    assert.ok(report.waiting.some((w) => w.what.startsWith('ss-emotional-b3:') && w.queue === 'dq-029'), 'a split unit waits for a person');
    assert.ok(['ss-emotional-b1', 'ss-instrumental-b1', 'ss-appreciation-b2'].every((id) => report.waiting.some((w) => w.what.startsWith(`${id}:`) && w.queue === 'dq-018')));
    assert.equal(fs.existsSync(path.join(fx.runDir, 'store/files/translation-choice-tpacket-supervisor-support-r2-ru@1.json')), false);
  });

  test('a rework cap decided rework (delegated, beside the methodologist): one more round, provisional until the audit; counted by the rounds given; a superseding entry is not carried again; then a second cap entry', async () => {
    const basis = 'Guidance: use a verb that carries recognition.';
    const fx = fixture({
      entries: [logEntry({ id: 'dl-901', queue: 'dq-025', option: 'rework', basis }), logEntry({ id: 'dl-902', queue: 'dq-031', option: 'rework', basis: 'Once more.' }), logEntry({ id: 'dl-904', queue: 'dq-032', option: 'rework', basis: 'Once more.' })],
      queue: { 'dq-025': { status: 'decided', decided_in: 'dl-901' }, 'dq-031': { status: 'decided', decided_in: 'dl-902' }, 'dq-032': { status: 'decided', decided_in: 'dl-904' }, 'dq-033': { provisional_choice: 'proposed', provisional_basis: UNDER_DELEGATION } },
    });
    const queueBefore = queueText(fx);
    let report = await drive('supervisor-support', fx.options);
    const packets = newPackets(fx);
    const packet = packets.find((p) => p.content.writer === 'writer-b');
    const packetA = packets.find((p) => p.content.writer === 'writer-a');
    assert.equal(packets.length, 2);
    assert.equal(packet.schema, 'rework-packet@2');
    assert.deepEqual(validateFile(packet, schemas), []);
    assert.deepEqual(packet.content.items.map((i) => i.id), ['ss-appreciation-b3'], 'only the decided item; the others stay capped');
    assert.deepEqual(packetA.content.items.map((i) => i.id), ['ss-appreciation-a4', 'ss-appreciation-a5']);
    // ss-appreciation-a5 is a split unit with a stored provisional choice, held back while its text is with its writer: the line says so.
    assert.equal(fx.latest('ss-appreciation-a5').status, 'reviewed');
    assert.ok(report.waiting.some((w) => w.what.startsWith('ss-appreciation-a5:') && /provisional he choice is stored .* waits for its writer's answer/.test(w.what)));
    assert.ok(!report.waiting.some((w) => w.what.startsWith('ss-appreciation-a5:') && /a person chooses/.test(w.what)));
    const item = packet.content.items[0];
    assert.deepEqual(item.person_decision, { id: 'dl-901', queue_entry: 'dq-025', option: 'rework', decided_by: DELEGATE, delegated_under: 'dl-900', provisional: true, audit: AUDIT_MARK, basis });
    assert.equal(packet.provisional, true);
    assert.ok(item.remarks.some((r) => r.from === 'review'), 'the open remarks go too');
    const line = report.decisions.find((d) => d.queue === 'dq-025');
    assert.deepEqual([line.decision, line.delegated_under, line.option, line.provisional, line.audit], ['dl-901', 'dl-900', 'rework', true, AUDIT_MARK]);
    assert.match(line.applied, /waiting for the writer's answer/);
    assert.ok(!report.waiting.some((w) => w.queue === 'dq-025'));
    assert.ok(report.waiting.some((w) => w.queue === 'dq-028'), 'an undecided cap still waits');
    const brief = fs.readFileSync(path.join(fx.runDir, 'orders', `${packet.id}-answer.md`), 'utf8');
    assert.match(brief, /person_decision/);
    // Idempotent: a second run changes nothing, in the store or the queue.
    const again = await drive('supervisor-support', fx.options);
    assert.deepEqual(again.done, []);
    assert.equal(queueText(fx), queueBefore);
    assert.equal(newPackets(fx).length, 2);
    // ss-appreciation-a4 is translated: its writer keeps it, which adds no rework note; the round is still used up.
    answer(fx, `${packetA.id}-answer`, { packet: { id: packetA.id, version: 1 }, writer: 'writer-a', items: ['ss-appreciation-a4', 'ss-appreciation-a5'].map((id) => ({ id, action: 'keep', note: 'The fixture keeps it.' })) });
    // The writer keeps b3's text; it is reviewed again and returned again: the run budget, raised by one round, is spent.
    answer(fx, `${packet.id}-answer`, { packet: { id: packet.id, version: 1 }, writer: 'writer-b', items: [{ id: 'ss-appreciation-b3', action: 'keep', note: 'The fixture keeps it.' }] });
    report = await drive('supervisor-support', fx.options);
    assert.equal(fx.latest('ss-appreciation-a4').content.rework_notes.length, 2, 'a keep on a translated item adds no note');
    assert.equal(fx.latest('ss-appreciation-a5').status, 'translated', 'once its writer answered, the stored choice moves it');
    assert.match(report.decisions.find((d) => d.queue === 'dq-031').applied, /in rework-supervisor-support-writer-a-r\d+@1; answered by its writer/);
    assert.ok(!report.decisions.some((d) => d.queue === 'dq-031' && /packet quotes/.test(d.applied)), 'the round is not reported as given again');
    const reviewOrder = report.orders.find((o) => o.step === 'review-items');
    assert.ok(reviewOrder, 'the kept draft is reviewed again');
    const order = JSON.parse(fs.readFileSync(path.join(fx.runDir, 'orders', `${reviewOrder.order}.json`), 'utf8'));
    const round = fx.storeFile(order.inputs[0].id, 1);
    assert.deepEqual(round.inputs.map((r) => r.id), ['ss-appreciation-b3']);
    const rating = { item: blindId(round.id, 'ss-appreciation-b3'), relevance: 3, other_facet: null, neighbor_confusion: null, clarity: 'ambiguous', double_barreled: false, leading: false, other_rule: null, verdict: 'return', remark: 'Still neutral (fixture).' };
    answer(fx, reviewOrder.order, { packet: order.inputs[0], ratings: [rating], patterns: [] });
    report = await drive('supervisor-support', fx.options);
    const second = entryByKey(fx, 'ss-appreciation-b3|rework-cap|2');
    assert.ok(second, 'a second cap entry, under its own key');
    assert.match(second.question, /after 3 rework rounds/);
    assert.ok(report.waiting.some((w) => w.what.startsWith('ss-appreciation-b3:') && w.queue === second.id));
    assert.equal(newPackets(fx).length, 2, 'no further round without a decision');
    const settled = queueText(fx);
    assert.deepEqual((await drive('supervisor-support', fx.options)).done, []);
    assert.equal(queueText(fx), settled, 'the second entry is found again, not added twice');
    // A log entry that supersedes dl-901 is the same decision: its round was given, nothing is sent again.
    addLog(fx, logEntry({ id: 'dl-903', queue: 'dq-025', option: 'rework', basis, extra: ['  supersedes: dl-901', '  provisional: true', '  audit: not yet'] }));
    setEntry(fx.queueFile, 'dq-025', { decided_in: 'dl-903' });
    const superseded = await drive('supervisor-support', fx.options);
    assert.deepEqual(superseded.done, []);
    assert.equal(newPackets(fx).length, 2);
    assert.match(superseded.decisions.find((d) => d.queue === 'dq-025').applied, /answered by its writer/);
  });

  test('a rework cap decided drop leaves the item where it is: never reworked, moved or translated, even when it sits in a packet; accept on a translated item overrides its remarks; accept on a draft item is reported as not built', async () => {
    const fx = fixture({
      entries: [logEntry({ id: 'dl-901', queue: 'dq-028', option: 'drop' }), logEntry({ id: 'dl-902', queue: 'dq-031', option: 'accept' }), logEntry({ id: 'dl-903', queue: 'dq-025', option: 'accept' }), logEntry({ id: 'dl-904', queue: 'dq-032', option: 'drop' })],
      queue: {
        'dq-028': { status: 'decided', decided_in: 'dl-901' }, 'dq-031': { status: 'decided', decided_in: 'dl-902' }, 'dq-025': { status: 'decided', decided_in: 'dl-903' }, 'dq-032': { status: 'decided', decided_in: 'dl-904' },
        'dq-033': { provisional_choice: 'proposed', provisional_basis: UNDER_DELEGATION },
      },
    });
    const a5Before = fx.latest('ss-appreciation-a5');
    const report = await drive('supervisor-support', fx.options);
    assert.deepEqual(newPackets(fx), [], 'none of them goes to its writer');
    const line = (q) => report.decisions.find((d) => d.queue === q);
    assert.match(line('dq-028').applied, /ss-appreciation-b5: dropped; it stays translated/);
    assert.equal(line('dq-028').audit, AUDIT_MARK, 'a delegated answer beside the methodologist waits for the audit');
    assert.match(line('dq-031').applied, /ss-appreciation-a4: accepted as it stands; it stays translated/);
    assert.match(line('dq-025').applied, /accept is not built for a draft item/);
    assert.equal(line('dq-025').not_built, true);
    // ss-appreciation-a5 is reviewed and a split unit of the r3 Hebrew packet, whose provisional choice is applied: dropped, it stays.
    assert.match(line('dq-032').applied, /ss-appreciation-a5: dropped; it stays reviewed/);
    const a5 = fx.latest('ss-appreciation-a5');
    assert.equal(a5.status, 'reviewed');
    assert.equal(a5.version, a5Before.version, 'no new version: not moved by the choice');
    assert.ok(choiceFile(fx, 'translation-choice-tpacket-supervisor-support-r3-he'), 'the choice itself is stored');
    for (const id of ['ss-appreciation-b5', 'ss-appreciation-a4', 'ss-appreciation-b3', 'ss-appreciation-a5']) assert.ok(!report.waiting.some((w) => w.what.startsWith(`${id}:`)), `${id} is not reported as waiting`);
    assert.ok(!report.held.some((h) => h.unit?.startsWith('ss-appreciation-b3@')), 'nor held as an unexplained draft');
    assert.equal(fx.latest('ss-appreciation-b3').status, 'draft');
    // Drop on a draft item: it stays in draft, skipped like a rejected item.
    const fx2 = fixture({ entries: [logEntry({ id: 'dl-901', queue: 'dq-025', option: 'drop' })], queue: { 'dq-025': { status: 'decided', decided_in: 'dl-901' } } });
    const r2 = await drive('supervisor-support', fx2.options);
    assert.match(r2.decisions.find((d) => d.queue === 'dq-025').applied, /ss-appreciation-b3: dropped; it stays draft/);
    assert.deepEqual(newPackets(fx2), []);
    assert.ok(!r2.waiting.some((w) => w.what.startsWith('ss-appreciation-b3:')));
  });

  test('a rights question decided paraphrase (delegated) sends each item to its writer as a rewrite; the revision drops the old flag, carries the mark that only the automated check passed it, and keeps the entry open in the catalog', async () => {
    const basis = 'Each is rewritten through its writer.';
    const fx = fixture({ entries: [logEntry({ id: 'dl-901', queue: 'dq-018', option: 'paraphrase', basis })], queue: { 'dq-018': { status: 'decided', decided_in: 'dl-901' } } });
    const report = await drive('supervisor-support', fx.options);
    const [packet] = newPackets(fx);
    assert.equal(packet.schema, 'rework-packet@2');
    const ids = ['ss-appreciation-b2', 'ss-emotional-b1', 'ss-instrumental-b1'];
    assert.deepEqual(packet.content.items.map((i) => i.id), ids);
    for (const i of packet.content.items) {
      assert.equal(i.person_decision.id, 'dl-901');
      assert.equal(i.person_decision.delegated_under, 'dl-900');
      assert.equal(i.person_decision.audit, undefined, 'the owner alone: no audit');
      const [r] = i.remarks;
      assert.equal(r.from, 'rights');
      assert.match(r.text, /dq-018 decided paraphrase in dl-901 \(delegated under dl-900; not the owner's own judgement\): Each is rewritten/);
      assert.equal(fx.storeFile(r.file.id, r.file.version).schema, 'rights-check@1');
    }
    assert.ok(!report.waiting.some((w) => w.queue === 'dq-018'), 'dq-018 is no longer reported as waiting');
    assert.equal(report.decisions.filter((d) => d.queue === 'dq-018').length, 3);
    answer(fx, `${packet.id}-answer`, { packet: { id: packet.id, version: 1 }, writer: 'writer-b', items: ids.map((id) => ({ id, action: 'revise', text_en: `New wording for ${id} (fixture).`, rationale: 'Rewritten after the rights decision.', note: 'Rewritten.' })) });
    const after = await drive('supervisor-support', fx.options);
    const run = readRunStore(path.join(fx.runDir, 'store'));
    for (const id of ids) {
      const u = fx.latest(id);
      assert.equal(u.status, 'draft');
      assert.equal(u.content.text_en, `New wording for ${id} (fixture).`);
      assert.equal(u.content.close_to_existing, undefined, `${id}: the old flag was about the old text`);
      const [h] = u.content.rights_history;
      assert.deepEqual([h.queue_entry, h.decision, h.delegated_under, h.option], ['dq-018', 'dl-901', 'dl-900', 'paraphrase']);
      assert.match(h.mark, /answered by a rewrite under dl-901 \(delegated under dl-900.*passed only the automated check, not the owner/);
      const line = after.decisions.find((d) => d.queue === 'dq-018' && d.applied.startsWith(`${id}:`));
      assert.equal(line.rights_mark, h.mark, `${id}: the mark is in the report`);
      const entry = itemEntryContent(run, readQueue(fx.queueFile), u, 'fixture');
      assert.ok(entry.open_decisions.includes('dq-018'), `${id}: the catalog keeps the rights entry open`);
      assert.deepEqual(entry.rights_marks, [h.mark]);
    }
    assert.ok(after.orders.some((o) => o.step === 'review-items'), 'the rewrites are reviewed again (and rights-checked)');
    assert.equal(newPackets(fx).length, 1, 'the decision is carried once');
  });

  test('a rights question decided independent by the owner moves the items to reviewed in the owner\'s name, with a report line for each on every run; a delegated rights drop keeps them out', async () => {
    const fx = fixture({ entries: [logEntry({ id: 'dl-901', queue: 'dq-018', by: 'owner', option: 'independent', basis: 'Independent wording.' })], queue: { 'dq-018': { status: 'decided', decided_in: 'dl-901' } } });
    const report = await drive('supervisor-support', fx.options);
    const ids = ['ss-appreciation-b2', 'ss-emotional-b1', 'ss-instrumental-b1'];
    for (const id of ids) {
      const reviewed = fx.storeFile(id, 2);
      assert.equal(reviewed.status, 'reviewed');
      const event = reviewed.transitions.at(-1);
      assert.deepEqual(event.by, { kind: 'person', name: 'owner' });
      assert.equal(event.decision, 'dl-901');
    }
    for (const r of [report, await drive('supervisor-support', fx.options)]) {
      const lines = r.decisions.filter((d) => d.queue === 'dq-018');
      assert.equal(lines.length, 3);
      assert.ok(lines.every((d) => d.decision === 'dl-901' && d.delegated_under === null && /moved to reviewed by owner/.test(d.applied)));
    }
    assert.deepEqual(newPackets(fx), []);
    const fx2 = fixture({ entries: [logEntry({ id: 'dl-901', queue: 'dq-018', option: 'drop' })], queue: { 'dq-018': { status: 'decided', decided_in: 'dl-901' } } });
    const r2 = await drive('supervisor-support', fx2.options);
    for (const id of ids) {
      assert.equal(fx2.latest(id).status, 'draft');
      assert.ok(!r2.waiting.some((w) => w.what.startsWith(`${id}:`)));
      assert.ok(r2.decisions.some((d) => d.queue === 'dq-018' && d.delegated_under === 'dl-900' && d.applied.startsWith(`${id}: dropped`)));
    }
    assert.deepEqual(newPackets(fx2), []);
  });

  test('a provisional token on a rights or a rework-cap entry is refused; a decided answer with a broken delegation is refused; nothing moves', async () => {
    const fx = fixture({
      entries: [logEntry({ id: 'dl-901', queue: 'dq-028', option: 'rework', delegated: 'dl-404' })],
      queue: { 'dq-018': { provisional_choice: 'independent' }, 'dq-025': { provisional_choice: 'rework' }, 'dq-028': { status: 'decided', decided_in: 'dl-901' } },
    });
    const report = await drive('supervisor-support', fx.options);
    assert.deepEqual(report.decisions, []);
    assert.deepEqual(newPackets(fx), []);
    for (const q of ['dq-018', 'dq-025']) assert.ok(report.held.some((h) => h.queue === q && h.failure === 'provisional_not_allowed'), q);
    assert.ok(report.held.some((h) => h.queue === 'dq-028' && h.failure === 'decision_not_accepted' && /dl-404 is not in the log/.test(h.cause)));
    assert.ok(report.waiting.some((w) => w.queue === 'dq-025') && report.waiting.some((w) => w.queue === 'dq-028'));
    assert.equal(fx.latest('ss-emotional-b1').status, 'draft');
  });

  test('refused and held: a delegated rights clearance, a wrong delegate, a delegated answer on an entry the bilingual experts share, a provisional choice on a decided entry, and one with no authority', async () => {
    const fx = fixture({
      entries: [
        logEntry({ id: 'dl-901', queue: 'dq-018', option: 'independent' }),
        logEntry({ id: 'dl-902', queue: 'dq-025', by: 'writer-b', delegated: 'dl-900', option: 'rework' }),
        logEntry({ id: 'dl-903', queue: 'dq-028', by: 'owner', delegated: 'dl-900', option: 'rework' }),
        logEntry({ id: 'dl-904', queue: 'dq-029', option: 'choose', unitChoices: { 'i-021e7817d52a': 'a' } }),
        logEntry({ id: 'dl-905', queue: 'dq-024', option: 'respondent-picks', reopens: ['ss-q-gender'] }),
      ],
      queue: {
        'dq-018': { status: 'decided', decided_in: 'dl-901' }, 'dq-025': { status: 'decided', decided_in: 'dl-902' }, 'dq-028': { status: 'decided', decided_in: 'dl-903' },
        'dq-029': { status: 'decided', decided_in: 'dl-904', provisional_choice: 'proposed', provisional_basis: UNDER_DELEGATION },
        'dq-033': { provisional_choice: 'proposed' }, 'dq-024': { status: 'decided', decided_in: 'dl-905' },
      },
    });
    const report = await drive('supervisor-support', fx.options);
    const held = (q, failure, cause) => report.held.some((h) => h.queue === q && h.failure === failure && cause.test(h.cause));
    assert.ok(held('dq-018', 'delegated_rights_clearance', /only the owner's own decision/));
    assert.ok(['ss-emotional-b1', 'ss-instrumental-b1', 'ss-appreciation-b2'].every((id) => fx.latest(id).status === 'draft' && report.waiting.some((w) => w.what.startsWith(`${id}:`) && w.queue === 'dq-018')));
    assert.ok(held('dq-025', 'decision_not_accepted', /decided by writer-b, not by the delegate/));
    assert.ok(held('dq-028', 'decision_not_accepted', /decided by owner, not by the delegate/), 'decided_by owner with a delegation is not the owner\'s own');
    assert.ok(held('dq-029', 'decision_not_accepted', /waiting: delegated answer on a co-owned entry/));
    assert.equal(choiceFile(fx, 'translation-choice-tpacket-supervisor-support-r2-ru'), null, 'a decided entry\'s provisional choice is not applied');
    assert.ok(held('dq-033', 'provisional_without_authority', /names no log entry/));
    assert.equal(choiceFile(fx, 'translation-choice-tpacket-supervisor-support-r3-he'), null);
    assert.ok(report.held.some((h) => h.step === 'reopen' && h.decision === 'dl-905' && /co-owned/.test(h.cause)));
    const q = choiceFile(fx, 'qrework-supervisor-support-r1');
    assert.ok(q && !q.content.questions.some((x) => x.remarks.some((r) => r.from === 'decision')), 'the refused reopen is not routed');
    assert.deepEqual(report.decisions, []);
    assert.deepEqual(newPackets(fx), []);
  });

  test('the provisional choice `proposed` on a split, under the owner\'s delegation: stored provisional, with its authority and the panelists who chose otherwise; the split units move to translated by code, provisionally, unless their English text changed; idempotent', async () => {
    const fx = fixture({ queue: { 'dq-029': { provisional_choice: 'proposed', provisional_basis: UNDER_DELEGATION }, 'dq-030': { provisional_choice: 'proposed', provisional_basis: UNDER_DELEGATION } } });
    // ss-emotional-b4's English text changes after its packet (a split unit in Russian): its choice is about the old text.
    const b4 = fx.latest('ss-emotional-b4');
    fs.writeFileSync(path.join(fx.runDir, 'store/files', `ss-emotional-b4@${b4.version}.json`), JSON.stringify({ ...b4, content: { ...b4.content, text_en: `${b4.content.text_en} (changed)` } }, null, 2));
    const report = await drive('supervisor-support', fx.options);
    const ru = fx.storeFile('translation-choice-tpacket-supervisor-support-r2-ru', 1);
    assert.deepEqual(validateFile(ru, schemas), []);
    assert.equal(ru.provisional, true);
    assert.deepEqual(ru.content.basis, { kind: 'provisional', queue_entry: 'dq-029', provisional_choice: 'proposed', provisional_basis: "Under the owner's delegation (dl-900): the reconciler's version, provisional.", authority: 'dl-900' });
    assert.equal(ru.content.units.length, 7);
    assert.ok(ru.content.units.every((u) => u.choice === 'proposed' && u.depends_on.includes('dq-029')));
    const rec = fx.storeFile('reconciliation-ru-tpacket-supervisor-support-r2', 1);
    const panel = fx.storeFile('translation-decision-tpacket-supervisor-support-r2-ru', 1);
    for (const u of ru.content.units) {
      assert.deepEqual(u.final, rec.content.units.find((x) => x.unit === u.unit).proposed, 'the reconciliation\'s proposed forms');
      const choices = panel.content.split.find((x) => x.unit === u.unit).choices;
      assert.deepEqual(u.panel_otherwise.map((o) => o.panelist).sort(), Object.keys(choices).filter((p) => choices[p] !== 'proposed').sort(), `${u.unit}: the panelists who chose otherwise`);
    }
    assert.ok(ru.content.units.some((u) => u.panel_otherwise.some((o) => o.panelist === 'cross-cultural')));
    // The two questions are in the question-rework packet this run built (remarks from the translation stage):
    // while it has no answer, the choice does not move them (review of dq-027, minor 7); the line says so.
    const qPacket = fx.storeFile('qrework-supervisor-support-r1', 1);
    for (const id of ['ss-q-gender', 'ss-q-role']) {
      assert.ok(qPacket.content.questions.some((q) => q.id === id), id);
      assert.equal(fx.latest(id).status, 'reviewed', `${id}: held while its text is with its writer`);
      assert.ok(report.waiting.some((w) => w.on === 'writer' && w.what.startsWith(`${id}:`) && /with its writer in qrework-supervisor-support-r1@1/.test(w.what)), id);
    }
    // The writer keeps both questions as they are: the stored choice now moves them.
    const qOrder = report.orders.find((o) => o.step === 'rework-questions');
    const set = fx.storeFile('questions-supervisor-support', 3);
    answer(fx, qOrder.order, { construct_spec: set.content.construct_spec, writer: 'writer-q', questions: set.content.questions });
    const answered = await drive('supervisor-support', fx.options);
    assert.ok(!answered.waiting.some((w) => w.on === 'writer'), 'nothing waits on the writer once it answered');
    for (const id of ['ss-emotional-b3', 'ss-q-gender', 'ss-q-role']) {
      const u = fx.latest(id);
      assert.equal(u.status, 'translated', id);
      const event = u.transitions.at(-1);
      assert.deepEqual(event.by, { kind: 'code', name: 'coordinator' });
      assert.equal(event.provisional, true);
      assert.match(event.remarks, /Provisional choice for split units/);
      assert.equal(u.content.translations.ru.decision.id, 'translation-choice-tpacket-supervisor-support-r2-ru');
    }
    assert.equal(fx.latest('ss-emotional-b4').status, 'reviewed', 'a unit revised after its packet is not moved by a choice');
    assert.ok(report.done.some((d) => d.code === 'apply-translation-choices' && d.result.held.some((h) => /^ss-emotional-b4: .*other English text/.test(h))));
    const line = report.decisions.find((d) => d.queue === 'dq-029');
    assert.deepEqual([line.provisional, line.decision, line.authority], [true, null, 'dl-900']);
    assert.ok(line.panel_otherwise.some((x) => /cross-cultural chose alternative/.test(x)), 'the report names the panelists who chose otherwise');
    assert.ok(report.waiting.filter((w) => w.queue === 'dq-029').every((w) => /^(ss-emotional-b4|ss-q-gender|ss-q-role):/.test(w.what)), 'before the answer: the revised unit and the two questions with their writer');
    assert.ok(!answered.waiting.some((w) => w.queue === 'dq-029' && !w.what.startsWith('ss-emotional-b4:')), 'after it: only the revised unit');
    const again = await drive('supervisor-support', fx.options);
    assert.ok(!again.done.some((d) => /translation-choice/.test(d.code)), 'a second run makes no new choice');
    assert.equal(fs.existsSync(path.join(fx.runDir, 'store/files/translation-choice-tpacket-supervisor-support-r2-ru@2.json')), false);
  });

  test('a person\'s choice (unit_choices) on a split moves the unit in that person\'s name with the decision; a token that names no version, and a unit that is not split, are refused', async () => {
    const fx = fixture({
      entries: [logEntry({ id: 'dl-901', queue: 'dq-033', by: 'bilingual experts', option: 'choose', unitChoices: { 'i-aaabf87cd08c': 'b', 'i-000000000000': 'a' } })],
      queue: { 'dq-033': { status: 'decided', decided_in: 'dl-901' } },
    });
    const report = await drive('supervisor-support', fx.options);
    const choice = fx.storeFile('translation-choice-tpacket-supervisor-support-r3-he', 1);
    assert.equal(choice.provisional, false);
    assert.deepEqual(choice.content.basis, { kind: 'decision', decision: { id: 'dl-901', queue_entry: 'dq-033', option: 'choose', decided_by: 'bilingual experts', delegated_under: null } });
    const b = fx.storeFile('translation-he-b-tpacket-supervisor-support-r3', 1).content.units.find((u) => u.unit === 'i-aaabf87cd08c');
    assert.deepEqual(choice.content.units[0].final, b.forms);
    assert.ok(choice.content.units[0].depends_on.includes('dq-033'));
    const a5 = fx.latest('ss-appreciation-a5');
    assert.equal(a5.status, 'translated');
    assert.deepEqual(a5.transitions.at(-1).by, { kind: 'person', name: 'bilingual experts' });
    assert.equal(a5.transitions.at(-1).decision, 'dl-901');
    assert.deepEqual(a5.content.translations.he.forms, b.forms);
    assert.ok(report.held.some((h) => h.step === 'translation-choice' && /i-000000000000 is not a split unit/.test(h.cause)));
    const fx2 = fixture({
      entries: [logEntry({ id: 'dl-901', queue: 'dq-033', by: 'bilingual experts', option: 'choose', unitChoices: { 'i-aaabf87cd08c': 'none' } })],
      queue: { 'dq-033': { status: 'decided', decided_in: 'dl-901' } },
    });
    const r2 = await drive('supervisor-support', fx2.options);
    assert.ok(r2.held.some((h) => h.step === 'translation-choice' && /none names no version/.test(h.cause)));
    assert.equal(fx2.latest('ss-appreciation-a5').status, 'reviewed');
  });

  test('a later answer over a stored provisional choice is held as not built; a delegated choice is never applied, even on an entry the owner holds alone', async () => {
    const fx = fixture({
      entries: [logEntry({ id: 'dl-901', queue: 'dq-033', by: 'bilingual experts', option: 'choose', unitChoices: { 'i-aaabf87cd08c': 'b' } })],
      queue: { 'dq-033': { provisional_choice: 'proposed', provisional_basis: UNDER_DELEGATION } },
    });
    await drive('supervisor-support', fx.options);
    assert.equal(fx.latest('ss-appreciation-a5').status, 'translated');
    setEntry(fx.queueFile, 'dq-033', { status: 'decided', decided_in: 'dl-901' });
    const later = await drive('supervisor-support', fx.options);
    assert.ok(later.held.some((h) => h.queue === 'dq-033' && h.failure === 'not_built' && /rests on another basis/.test(h.cause)));
    assert.equal(choiceFile(fx, 'translation-choice-tpacket-supervisor-support-r3-he').content.basis.kind, 'provisional');
    // An owner-alone entry with a delegated unit_choices: refused, nothing stored, the unit waits.
    const fx2 = fixture({
      entries: [logEntry({ id: 'dl-901', queue: 'dq-033', option: 'choose', unitChoices: { 'i-aaabf87cd08c': 'b' } })],
      queue: { 'dq-033': { status: 'decided', decided_in: 'dl-901', owner: 'owner' } },
    });
    const r2 = await drive('supervisor-support', fx2.options);
    assert.ok(r2.held.some((h) => h.queue === 'dq-033' && h.failure === 'delegated_not_allowed'));
    assert.equal(choiceFile(fx2, 'translation-choice-tpacket-supervisor-support-r3-he'), null);
    assert.equal(fx2.latest('ss-appreciation-a5').status, 'reviewed');
  });

  test('one language chosen by a person and the other provisional: the unit split in both moves by code, provisionally, each language from its own choice', async () => {
    const fx = fixture({
      entries: [logEntry({ id: 'dl-901', queue: 'dq-030', by: 'bilingual experts', option: 'choose', unitChoices: { 'i-d162915d56d5': 'proposed', 'i-e55f03db9688': 'a' } })],
      queue: { 'dq-030': { status: 'decided', decided_in: 'dl-901' }, 'dq-029': { provisional_choice: 'proposed', provisional_basis: UNDER_DELEGATION } },
    });
    const first = await drive('supervisor-support', fx.options);
    const he = fx.storeFile('translation-choice-tpacket-supervisor-support-r2-he', 1);
    assert.deepEqual([he.provisional, he.content.basis.kind], [false, 'decision']);
    // ss-q-role is in the unanswered question-rework packet: held until its writer answers (minor 7).
    assert.equal(fx.latest('ss-q-role').status, 'reviewed');
    const qOrder = first.orders.find((o) => o.step === 'rework-questions');
    const set = fx.storeFile('questions-supervisor-support', 3);
    answer(fx, qOrder.order, { construct_spec: set.content.construct_spec, writer: 'writer-q', questions: set.content.questions });
    await drive('supervisor-support', fx.options);
    const role = fx.latest('ss-q-role');
    assert.equal(role.status, 'translated');
    assert.deepEqual(role.transitions.at(-1).by, { kind: 'code', name: 'coordinator' });
    assert.equal(role.transitions.at(-1).provisional, true);
    assert.equal(role.content.translations.he.decision.id, he.id);
    assert.equal(role.content.translations.ru.decision.id, 'translation-choice-tpacket-supervisor-support-r2-ru');
  });

  test('a decision that reopens a question while its entry waits (a provisional choice named, not applied) is not routed; remarks from the translation stage still go to the question writer', async () => {
    const fx = fixture({
      entries: [
        logEntry({ id: 'dl-901', queue: 'dq-024', option: 'respondent-picks', reopens: ['ss-q-gender'] }),
        // The owner's own reopening, and a writer's entry that claims to supersede it: the supersede does not stand.
        logEntry({ id: 'dl-902', by: 'owner', option: 'reopen', basis: 'Look at the question again.', reopens: ['ss-q-role'] }),
        logEntry({ id: 'dl-903', by: 'writer-b', delegated: null, option: 'never mind', extra: ['  supersedes: dl-902'] }),
        // An entry the reader cannot read: held by itself, the run goes on.
        '- id: dl-904\n  queue_entry: null\n  decided_by: owner\n  option: x\n  basis: >-\n    folded text\n',
      ],
      queue: { 'dq-024': { provisional_choice: 'respondent-picks' } },
    });
    const report = await drive('supervisor-support', fx.options);
    const packet = fx.storeFile('qrework-supervisor-support-r1', 1);
    const gender = packet.content.questions.find((q) => q.id === 'ss-q-gender');
    assert.ok(gender.remarks.some((r) => r.from === 'reconciliation'));
    assert.ok(!gender.remarks.some((r) => r.from === 'decision'), 'the reopen waits with its entry');
    assert.ok(report.notes.some((n) => /dl-901 reopens ss-q-gender, but dq-024 is waiting \(provisional choice respondent-picks, not applied\): not routed/.test(n)));
    assert.ok(!report.held.some((h) => h.step === 'reopen'));
    const role = packet.content.questions.find((q) => q.id === 'ss-q-role');
    assert.ok(role.remarks.some((r) => r.from === 'decision' && r.decision.id === 'dl-902'), 'the owner\'s reopening stands');
    assert.ok(report.held.some((h) => h.decision === 'dl-903' && h.failure === 'supersede_not_accepted' && /not the owner's own decision/.test(h.cause)));
    assert.ok(report.held.some((h) => h.decision === 'dl-904' && h.failure === 'unreadable'));
    assert.ok(!report.decisions.some((d) => d.queue === 'dq-024'));
  });

  test('remarks from the translation stage on a question, and the owner\'s decision that reopens one, go to the question writer as a rework; the new set is reviewed', async () => {
    const fx = fixture({ entries: [logEntry({ id: 'dl-901', queue: 'dq-024', by: 'owner', option: 'respondent-picks', basis: 'Ask which form.', reopens: ['ss-q-gender'] })], queue: { 'dq-024': { status: 'decided', decided_in: 'dl-901' } } });
    const report = await drive('supervisor-support', fx.options);
    const packet = fx.storeFile('qrework-supervisor-support-r1', 1);
    assert.deepEqual(validateFile(packet, schemas), []);
    const byId = Object.fromEntries(packet.content.questions.map((q) => [q.id, q]));
    assert.deepEqual(Object.keys(byId).sort(), ['ss-q-gender', 'ss-q-role']);
    assert.ok(byId['ss-q-gender'].remarks.some((r) => r.from === 'reconciliation'));
    const reopen = byId['ss-q-gender'].remarks.find((r) => r.from === 'decision');
    assert.deepEqual(reopen.decision, { id: 'dl-901', queue_entry: 'dq-024', option: 'respondent-picks', decided_by: 'owner', delegated_under: null, basis: 'Ask which form.' });
    assert.match(reopen.text, /respondent-picks in dl-901 \(owner\)/);
    assert.ok(report.decisions.some((d) => d.queue === 'dq-024' && d.decision === 'dl-901'));
    assert.ok(byId['ss-q-role'].remarks.some((r) => r.from === 'persona' && r.option === 'principal'));
    const order = report.orders.find((o) => o.step === 'rework-questions');
    assert.equal(order.role, 'writer-q');
    assert.ok(!report.escalations.some((e) => e.escalations.some((x) => /not yet carried/.test(x))), 'carried remarks are not shown as unrouted');
    // The writer answers with a new set; changed questions return to draft and the set is reviewed.
    const set = fx.storeFile('questions-supervisor-support', 3);
    const questions = set.content.questions.map((q) => (q.id === 'ss-q-role' ? { ...q, options: q.options.map((o) => (o.id === 'principal' ? { ...o, text_en: 'School principal, deputy, or head of a unit (fixture)' } : o)), rationale: 'Answers the persona remark.' } : q));
    answer(fx, order.order, { construct_spec: set.content.construct_spec, writer: 'writer-q', questions });
    const after = await drive('supervisor-support', fx.options);
    assert.equal(fx.latest('ss-q-role').status, 'draft');
    assert.equal(fx.latest('ss-q-role').content.set.version, 4);
    assert.ok(after.orders.some((o) => o.step === 'review-questions'));
    assert.deepEqual((await drive('supervisor-support', fx.options)).done, [], 'idempotent');
  });

  test('a question at its rework cap is not sent again: it gets an entry of its own and its remarks stay shown', async () => {
    const fx = fixture();
    // Two earlier rounds that listed ss-q-role (with remarks from elsewhere, so the real remarks stay open).
    const c = createCoordinator({ dir: path.join(fx.runDir, 'store'), definition: questionPipeline, clock: fixedClock() });
    const setRef = { id: 'questions-supervisor-support', version: 3 };
    const unit = c.unit('ss-q-role');
    for (const n of [1, 2]) {
      c.intake({
        id: `qrework-supervisor-support-r${n}`, version: 1, schema: 'question-rework-packet@1', produced_by: { role: 'coordinator', skill: 'orchestration@question-pipeline.1' },
        inputs: [setRef], produced_at: '2026-11-26T12:00:00Z', status: 'ready', provisional: true,
        content: { construct_spec: c.file(setRef).content.construct_spec, set: { id: 'questions-supervisor-support', version: n }, writer: 'writer-q', questions: [{ id: 'ss-q-role', version: unit.version, status: unit.status, kind: unit.content.kind, text_en: unit.content.text_en, options: [], remarks: [{ from: 'decision', text: `fixture round ${n}` }] }] },
      });
    }
    const report = await drive('supervisor-support', fx.options);
    const cap = entryByKey(fx, 'ss-q-role|question-rework-cap');
    assert.ok(cap);
    assert.ok(report.waiting.some((w) => w.queue === cap.id && w.what.startsWith('ss-q-role:')));
    const packet = fx.storeFile('qrework-supervisor-support-r3', 1);
    assert.deepEqual(packet.content.questions.map((q) => q.id), ['ss-q-gender'], 'the other question still goes');
    assert.ok(report.escalations.some((e) => /ss-q-role@/.test(e.file) && e.escalations.length > 0), 'its remarks stay shown');
  });

  // Remarks on a question at its cap reach the person who decides the cap entry, and then the writer or nobody:
  // they are routed, not only shown (the ss-q-gender remarks under dq-052).
  const cappedRole = async () => {
    const fx = fixture();
    const c = createCoordinator({ dir: path.join(fx.runDir, 'store'), definition: questionPipeline, clock: fixedClock() });
    const setRef = { id: 'questions-supervisor-support', version: 3 };
    const unit = c.unit('ss-q-role');
    for (const n of [1, 2]) {
      c.intake({
        id: `qrework-supervisor-support-r${n}`, version: 1, schema: 'question-rework-packet@1', produced_by: { role: 'coordinator', skill: 'orchestration@question-pipeline.1' },
        inputs: [setRef], produced_at: '2026-11-26T12:00:00Z', status: 'ready', provisional: true,
        content: { construct_spec: c.file(setRef).content.construct_spec, set: { id: 'questions-supervisor-support', version: n }, writer: 'writer-q', questions: [{ id: 'ss-q-role', version: unit.version, status: unit.status, kind: unit.content.kind, text_en: unit.content.text_en, options: [], remarks: [{ from: 'decision', text: `fixture round ${n}` }] }] },
      });
    }
    const report = await drive('supervisor-support', fx.options);
    const cap = entryByKey(fx, 'ss-q-role|question-rework-cap');
    return { fx, report, cap };
  };
  const attachedLines = (fx, id) => (queueText(fx).split(/^(?=- id: )/m).find((b) => b.startsWith(`- id: ${id}\n`)).match(/^ {4}- \{ref: .*$/gm) ?? []);

  test('remarks on a question at its rework cap are attached to the cap entry, once; the report says so; the entry\'s rework sends them to the question writer with the decision', async () => {
    const { fx, report, cap } = await cappedRole();
    const lines = attachedLines(fx, cap.id);
    assert.ok(lines.length > 0, 'the open remarks are attached to the cap entry');
    assert.ok(lines.every((l) => /from: (persona|reconciliation|review), file: \S+, text: "/.test(l)), lines.join('\n'));
    const shown = report.escalations.find((e) => /ss-q-role@/.test(e.file)).escalations;
    assert.ok(shown.every((x) => x.includes(`attached to ${cap.id}, waiting on a person; carried to writer-q if it decides rework`)), shown.join('\n'));
    await drive('supervisor-support', fx.options);
    assert.equal(attachedLines(fx, cap.id).length, lines.length, 'attached once');
    // The owner decides rework: one more round, which carries the attached remarks and the decision to the writer.
    addLog(fx, logEntry({ id: 'dl-905', queue: cap.id, by: 'owner', option: 'rework', basis: 'Look at the role options once more.' }));
    setEntry(fx.queueFile, cap.id, { status: 'decided', decided_in: 'dl-905' });
    const decided = await drive('supervisor-support', fx.options);
    // The round given waits for the writer's answer to the packet pending for this set (one packet per set).
    assert.ok(decided.notes.some((n) => /^ss-q-role: \d+ remark\(s\) wait for the next question-rework packet; qrework-supervisor-support-r3@1 is pending/.test(n)), decided.notes.join('\n'));
    const pending = decided.orders.find((o) => o.step === 'rework-questions');
    const set = fx.storeFile('questions-supervisor-support', 3);
    answer(fx, pending.order, { construct_spec: set.content.construct_spec, writer: 'writer-q', questions: set.content.questions });
    // The new set is reviewed (all accepted), then the round given is built.
    const answered = await drive('supervisor-support', fx.options);
    const reviewOrder = answered.orders.find((o) => o.step === 'review-questions');
    assert.ok(reviewOrder, 'the new set is reviewed first');
    const v4 = fx.storeFile('questions-supervisor-support', 4);
    answer(fx, reviewOrder.order, { packet: { id: v4.id, version: v4.version }, patterns: [], ratings: v4.content.questions.map((q) => ({ item: q.id, relevance: 4, other_facet: null, neighbor_confusion: null, clarity: 'clear', double_barreled: false, leading: false, other_rule: null, verdict: 'accept' })) });
    const after = await drive('supervisor-support', fx.options);
    const packets = fs.readdirSync(path.join(fx.runDir, 'store/files')).filter((f) => f.startsWith('qrework-supervisor-support-r') && !fx.initial.has(f)).map((f) => JSON.parse(fs.readFileSync(path.join(fx.runDir, 'store/files', f), 'utf8')));
    const carrying = packets.find((p) => p.content.questions.some((q) => q.id === 'ss-q-role' && q.remarks.some((r) => r.decision?.id === 'dl-905')));
    assert.ok(carrying, 'a new question-rework packet lists ss-q-role with the decision');
    assert.equal(packets.filter((p) => p.content.questions.some((q) => q.id === 'ss-q-role' && !q.remarks.every((r) => /^fixture round/.test(r.text)))).length, 1, 'one round given');
    const remarks = carrying.content.questions.find((q) => q.id === 'ss-q-role').remarks;
    const refs = lines.map((l) => l.match(/ref: "([^"]+)"/)[1]);
    assert.deepEqual(refs.filter((r) => !remarks.some((x) => x.file && `${x.file.id}@${x.file.version}|${x.unit}` === r)), [], 'every attached remark is carried');
    assert.ok(remarks.some((r) => r.from === 'decision' && r.decision.id === 'dl-905'), 'with the decision');
    assert.ok(after.decisions.some((d) => d.queue === cap.id && d.decision === 'dl-905'));
    assert.ok(after.orders.some((o) => o.step === 'rework-questions'));
    assert.ok(!after.escalations.some((e) => /ss-q-role@/.test(e.file)), 'nothing about it is left unrouted');
  });

  test('a question rework cap decided accept keeps the question and overrides its remarks: no packet, a decision line, and the report says overridden', async () => {
    const { fx, cap } = await cappedRole();
    addLog(fx, logEntry({ id: 'dl-906', queue: cap.id, by: 'owner', option: 'accept', basis: 'Keep the role question as it is.' }));
    setEntry(fx.queueFile, cap.id, { status: 'decided', decided_in: 'dl-906' });
    const after = await drive('supervisor-support', fx.options);
    const packets = fs.readdirSync(path.join(fx.runDir, 'store/files')).filter((f) => f.startsWith('qrework-supervisor-support-r') && !fx.initial.has(f)).map((f) => JSON.parse(fs.readFileSync(path.join(fx.runDir, 'store/files', f), 'utf8')));
    assert.ok(!packets.some((p) => p.content.questions.some((q) => q.id === 'ss-q-role' && q.remarks.some((r) => !/^fixture round/.test(r.text)))), 'not sent to the writer');
    assert.ok(after.decisions.some((d) => d.queue === cap.id && d.decision === 'dl-906' && /kept as it stands/.test(d.applied)));
    const shown = after.escalations.find((e) => /ss-q-role@/.test(e.file)).escalations;
    assert.ok(shown.every((x) => x.includes(`overridden: ${cap.id} decided accept in dl-906`)), shown.join('\n'));
    assert.ok(!entryByKey(fx, 'ss-q-role|question-rework-cap|2'), 'no second cap entry');
  });

  test('after a cap accept, a person\'s decision that reopens the question still goes to its writer, and no second cap entry is opened for it', async () => {
    const { fx, cap } = await cappedRole();
    addLog(fx, logEntry({ id: 'dl-906', queue: cap.id, by: 'owner', option: 'accept', basis: 'Keep the role question as it is.' }));
    setEntry(fx.queueFile, cap.id, { status: 'decided', decided_in: 'dl-906' });
    addLog(fx, logEntry({ id: 'dl-907', by: 'owner', option: 'reopen', basis: 'The role options need another look after all.', reopens: ['ss-q-role'] }));
    const after = await drive('supervisor-support', fx.options);
    // The round waits for the writer's answer to the packet pending for this set (one packet per set), and says so.
    assert.ok(after.notes.some((n) => /^ss-q-role: 1 remark\(s\) wait for the next question-rework packet; qrework-supervisor-support-r3@1 is pending/.test(n)), after.notes.join('\n'));
    assert.ok(after.decisions.some((d) => d.decision === 'dl-906' && /kept as it stands; \d+ attached remark\(s\) overridden/.test(d.applied)), 'the accept still overrides the attached remarks');
    assert.ok(!entryByKey(fx, 'ss-q-role|question-rework-cap|2'), 'a person\'s reopening is not held by the run budget');
    assert.deepEqual(after.held, []);
  });

  test('a question rework cap shared with the methodologist: a provisional token, a wrong delegate and an unknown option are held; a delegated rework is applied, provisionally', async () => {
    const { fx, cap } = await cappedRole();
    assert.equal(cap.owner, 'owner; human methodologist');
    setEntry(fx.queueFile, cap.id, { provisional_choice: 'rework' });
    let r = await drive('supervisor-support', fx.options);
    assert.ok(r.held.some((h) => h.queue === cap.id && h.failure === 'provisional_not_allowed'), JSON.stringify(r.held));
    assert.ok(r.waiting.some((w) => w.queue === cap.id), 'it still waits');
    setEntry(fx.queueFile, cap.id, { provisional_choice: 'null' });
    addLog(fx, logEntry({ id: 'dl-908', queue: cap.id, by: 'writer-b', delegated: null, option: 'rework' }));
    setEntry(fx.queueFile, cap.id, { status: 'decided', decided_in: 'dl-908' });
    r = await drive('supervisor-support', fx.options);
    assert.ok(r.held.some((h) => h.queue === cap.id && h.failure === 'decision_not_accepted'), JSON.stringify(r.held));
    addLog(fx, logEntry({ id: 'dl-909', queue: cap.id, option: 'drop' }));
    setEntry(fx.queueFile, cap.id, { decided_in: 'dl-909' });
    r = await drive('supervisor-support', fx.options);
    assert.ok(r.held.some((h) => h.queue === cap.id && h.failure === 'unknown_option' && /takes rework or accept/.test(h.cause)), JSON.stringify(r.held));
    addLog(fx, logEntry({ id: 'dl-910', queue: cap.id, option: 'rework', basis: 'One more look, under the delegation.' }));
    setEntry(fx.queueFile, cap.id, { decided_in: 'dl-910' });
    r = await drive('supervisor-support', fx.options);
    assert.ok(!r.held.some((h) => h.queue === cap.id), JSON.stringify(r.held));
    assert.ok(!r.waiting.some((w) => w.queue === cap.id), 'the cap no longer waits');
    assert.ok(r.notes.some((n) => /^ss-q-role: \d+ remark\(s\) wait for the next question-rework packet/.test(n)), 'the round given waits for the pending packet');
  });

  test('a persona report on the redo list is ordered again as its next version, blind: the driver fills in what the order does not name; a wrong output is held; an unknown or malformed entry is held by name', async () => {
    const fx = fixture();
    const target = 'personas-he-newcomer-tpacket-supervisor-support-r3@1';
    fs.writeFileSync(path.join(fx.runDir, 'briefs/persona-redo.json'), JSON.stringify({ redo: [
      { report: target, reason: 'fixture: the probe read what it must not' },
      { report: 'personas-ru-nobody-tpacket-supervisor-support-r3@1', reason: 'a typing error' },
      { report: 'not a name' },
    ] }));
    const first = await drive('supervisor-support', fx.options);
    const name = 'personas-he-newcomer-tpacket-supervisor-support-r3-v2';
    const o = first.orders.find((x) => x.order === name);
    assert.ok(o, first.orders.map((x) => x.order).join(', '));
    assert.equal(o.step, 'probe-he-newcomer');
    assert.equal(first.orders.filter((x) => x.step.startsWith('probe-')).length, 1, 'no other probe is ordered');
    assert.ok(first.notes.some((n) => n.startsWith(`${target} is redone as version 2: fixture`)));
    assert.ok(first.held.some((h) => h.step === 'persona-redo' && h.failure === 'no_such_report' && h.report === 'personas-ru-nobody-tpacket-supervisor-support-r3@1'));
    assert.ok(first.held.some((h) => h.step === 'persona-redo' && h.failure === 'unreadable' && /not a name/.test(h.cause)));
    const order = JSON.parse(fs.readFileSync(path.join(fx.runDir, 'orders', `${name}.json`), 'utf8'));
    const decisionRef = { id: 'translation-decision-tpacket-supervisor-support-r3-he', version: 1 };
    assert.deepEqual(order.inputs, [decisionRef, { id: 'tpacket-supervisor-support-r3', version: 1 }, { id: 'personas-he-newcomer-tpacket-supervisor-support-r3', version: 1 }]);
    assert.deepEqual(order.fills, { decision: decisionRef });
    assert.deepEqual(order.file, { id: 'personas-he-newcomer-tpacket-supervisor-support-r3', version: 2 });
    const md = fs.readFileSync(path.join(fx.runDir, 'orders', `${name}.md`), 'utf8');
    for (const id of ['translation-decision-', 'tpacket-supervisor-support-r3@', '"tpacket-supervisor-support-r3"', `${target}`, 'reconciliation-', 'store/files/']) assert.ok(!md.includes(id), `the order names no ${id}`);
    // The view: the r3 decision's units, and the instruction as context from the decision on its current text (r2).
    const view = JSON.parse(fs.readFileSync(path.join(fx.runDir, 'orders/persona-views', `${name}.json`), 'utf8'));
    const decision = fx.storeFile(decisionRef.id, 1);
    assert.deepEqual(view.units.map((u) => u.unit), decision.content.units.map((u) => u.unit));
    const r2 = fx.storeFile('translation-decision-tpacket-supervisor-support-r2-he', 1);
    const instr = r2.content.units.find((u) => u.unit === blindId('tpacket-supervisor-support-r2', 'ss-q-instruction'));
    assert.ok(instr, 'round 2 decided the instruction');
    assert.deepEqual(view.context, { instruction: { form: '*/m', text: instr.final['*/m'] } });
    assert.ok(!JSON.stringify(view).includes(fx.latest('ss-q-instruction').content.text_en), 'not the English instruction');
    // The output, as a persona writes it from the order: no inputs, no content.decision. First with a unit the
    // decision does not hold: held.
    const probes = decision.content.units.map((u) => ({ unit: u.unit, restatement: 'r', answer: 'a', unsure: '', time_frame: 't', severity: 'understood' }));
    const write = (ps) => {
      answer(fx, name, { decision: { id: 'x', version: 9 }, language: 'he', simulated: true, persona: { id: 'newcomer', description: 'd', forms_read: '*/m' }, probes: ps, flags: [], escalations: [] });
      const out = path.join(root, order.output);
      const file = JSON.parse(fs.readFileSync(out, 'utf8'));
      delete file.inputs;
      delete file.content.decision;
      fs.writeFileSync(out, JSON.stringify(file, null, 2));
    };
    write([...probes, { ...probes[0], unit: 'i-000000000000' }]);
    const wrong = await drive('supervisor-support', fx.options);
    assert.ok(wrong.held.some((h) => h.order === name && /probes of units the decision does not hold: i-000000000000/.test(h.cause)), JSON.stringify(wrong.held));
    assert.equal(fx.latest('personas-he-newcomer-tpacket-supervisor-support-r3').version, 1, 'a wrong report does not replace the stored one');
    // The whole report: stored as version 2, with the inputs and the decision the driver filled in; not ordered again.
    write(probes);
    const stored = await drive('supervisor-support', fx.options);
    assert.ok(stored.done.some((d) => d.step === 'probe-he-newcomer' && d.stored === 'personas-he-newcomer-tpacket-supervisor-support-r3@2'), JSON.stringify(stored.held));
    const v2 = fx.storeFile('personas-he-newcomer-tpacket-supervisor-support-r3', 2);
    assert.deepEqual(v2.inputs, order.inputs);
    assert.deepEqual(v2.content.decision, decisionRef);
    const again = await drive('supervisor-support', fx.options);
    assert.ok(!again.orders.some((x) => x.step.startsWith('probe-')), 'a redo once stored is not ordered again');
  });

  test('an agreed unit whose text is with its writer is not moved by the panel\'s decisions until the writer answers; then it is', async () => {
    const fx = fixture();
    const files = path.join(fx.runDir, 'store/files');
    // ss-appreciation-a4 as it was when round 3 was decided: reviewed (@5), the decisions not yet applied ...
    fs.rmSync(path.join(files, 'ss-appreciation-a4@6.json'));
    const attempts = path.join(fx.runDir, 'store/log/attempts.jsonl');
    fs.writeFileSync(attempts, fs.readFileSync(attempts, 'utf8').split('\n').filter((l) => !l.includes('"step":"code:apply-translations","key":"tpacket-supervisor-support-r3@1|')).join('\n'));
    // ... and with its writer in a rework packet that has no answer yet.
    const old = fx.storeFile('rework-supervisor-support-writer-a-r2', 1);
    const a4 = fx.storeFile('ss-appreciation-a4', 5);
    const entry = { ...old.content.items.find((i) => i.id === 'ss-appreciation-a4'), version: 5, text_en: a4.content.text_en };
    fs.writeFileSync(path.join(files, 'rework-supervisor-support-writer-a-r9@1.json'), JSON.stringify({ ...old, id: 'rework-supervisor-support-writer-a-r9', inputs: [{ id: 'ss-appreciation-a4', version: 5 }], content: { ...old.content, items: [entry] } }, null, 2));
    const first = await drive('supervisor-support', fx.options);
    assert.equal(fx.latest('ss-appreciation-a4').status, 'reviewed', 'held while its text is with its writer');
    const lines = first.waiting.filter((w) => w.on === 'writer' && w.what.startsWith('ss-appreciation-a4:'));
    assert.equal(lines.length, 1, 'one line, from the packet that holds its current version');
    assert.match(lines[0].what, /with its writer in rework-supervisor-support-writer-a-r9@1, which has no answer yet/);
    assert.ok(first.done.some((d) => d.code === 'apply-translations' && d.key.endsWith('|held:ss-appreciation-a4')), JSON.stringify(first.done.map((d) => d.key ?? d.stored)));
    // The writer keeps it: the same decisions now move it.
    answer(fx, 'rework-supervisor-support-writer-a-r9-answer', { packet: { id: 'rework-supervisor-support-writer-a-r9', version: 1 }, writer: 'writer-a', items: [{ id: 'ss-appreciation-a4', action: 'keep', note: 'The remark is answered by the current text.' }] });
    const answered = await drive('supervisor-support', fx.options);
    const moved = fx.latest('ss-appreciation-a4');
    assert.equal(moved.status, 'translated', JSON.stringify(answered.held));
    assert.deepEqual(moved.inputs.slice(1).map((r) => r.id), ['translation-decision-tpacket-supervisor-support-r3-he', 'translation-decision-tpacket-supervisor-support-r3-ru']);
    assert.ok(!answered.waiting.some((w) => w.on === 'writer' && w.what.startsWith('ss-appreciation-a4:')), 'it no longer waits on its writer');
  });
});
