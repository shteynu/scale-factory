import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validate } from './validate.mjs';
import { loadSchemas, validateFile } from './schemas.mjs';
import { createCoordinator } from './coordinator.mjs';
import { advanceReviewed, buildReviewPacket, createItems, itemPipeline, packetKey } from './item-pipeline.mjs';
import { stubRoles } from './stub-roles.mjs';
import { fixedClock, placeholderSpec, runDryRun } from './dry-run.mjs';
import { loadDecisionLog } from './decisions.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-test-'));
const schemas = loadSchemas();

function setup({ roles, decisions, budget, maxAttempts = 3, definition = itemPipeline } = {}) {
  const clock = fixedClock();
  const dir = tmp();
  const c = createCoordinator({
    dir,
    definition,
    roles: roles ?? stubRoles({ definition, at: clock }),
    clock,
    decisions,
    budget,
    maxAttempts,
    backoffMs: () => 0,
    sleep: async () => {},
  });
  return { c, clock, dir };
}

function readTree(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else out[path.relative(dir, full)] = fs.readFileSync(full, 'utf8');
    }
  };
  walk(dir);
  return out;
}

// Validator

test('the validator refuses a schema keyword it does not implement', () => {
  assert.throws(() => validate({}, { type: 'object', oneOf: [] }), /not supported/);
});

test('the validator checks types, required fields, enums, patterns and refs', () => {
  const schema = {
    type: 'object',
    required: ['a'],
    additionalProperties: false,
    properties: { a: { $ref: '#/$defs/code' }, b: { enum: [1, 2] } },
    $defs: { code: { type: 'string', pattern: '^[A-Z]+$' } },
  };
  assert.deepEqual(validate({ a: 'OK', b: 2 }, schema), []);
  const errors = validate({ a: 'no', b: 3, c: true }, schema);
  assert.equal(errors.length, 3);
  assert.deepEqual(validate({}, schema), ['$: missing required field "a"']);
});

// Schemas

test('every schema loads, and every schema a step names exists', () => {
  for (const step of Object.values(itemPipeline.steps)) {
    for (const s of [...step.accepts, ...step.produces]) assert.ok(schemas[s.schema], s.schema);
  }
  assert.ok(schemas[itemPipeline.unitSchema]);
});

test('a file with an unknown or missing schema is rejected', () => {
  assert.match(validateFile({ id: 'x' }, schemas)[0], /missing/);
  assert.match(validateFile({ id: 'x', schema: 'nothing@1' }, schemas)[0], /no schema/);
  assert.match(validateFile({ id: 'x', schema: 'envelope@1' }, schemas)[0], /no schema/);
});

test('the placeholder specification is valid, and breaking it is caught', () => {
  const spec = placeholderSpec('2026-11-26T12:00:00Z');
  assert.deepEqual(validateFile(spec, schemas), []);
  const broken = structuredClone(spec);
  delete broken.content.facets;
  broken.provisional = 'yes';
  const errors = validateFile(broken, schemas);
  assert.ok(errors.some((e) => e.includes('facets')));
  assert.ok(errors.some((e) => e.includes('provisional')));
});

// Off-schema files

test('intake rejects an off-schema file and stores nothing', () => {
  const { c } = setup();
  const spec = placeholderSpec('2026-11-26T12:00:00Z');
  spec.status = 'maybe';
  assert.throws(() => c.intake(spec), /does not match/);
  assert.deepEqual(c.store.ids(), []);
});

test('an off-schema role output is a recorded failure, retried, then the failure stands', async () => {
  let calls = 0;
  const { c } = setup({ roles: { 'item-writing': async () => { calls++; return [{ id: 'junk', schema: 'item-pool@1' }]; } } });
  const spec = c.intake(placeholderSpec('2026-11-26T12:00:00Z'));
  const result = await c.runStep('write-items', [spec]);
  assert.equal(result.ok, false);
  assert.equal(result.failure.kind, 'invalid_output');
  assert.equal(calls, 3);
  assert.equal(c.store.read('attempts').filter((a) => a.ok === false).length, 3);
  assert.deepEqual(c.store.ids(), ['spec-dry-run']);
});

test('a step refuses an input in a status it does not accept', async () => {
  const { c } = setup();
  const spec = placeholderSpec('2026-11-26T12:00:00Z');
  spec.status = 'proposed';
  const result = await c.runStep('write-items', [c.intake(spec)]);
  assert.equal(result.ok, false);
  assert.equal(result.failure.kind, 'invalid_input');
});

// Role boundaries

test('a role cannot set a status, skip provenance, or drop the provisional flag', async () => {
  const clock = fixedClock();
  const honest = stubRoles({ definition: itemPipeline, at: clock })['item-writing'];
  const variants = {
    status: (f) => { f.status = 'in_pilot'; },
    provisional: (f) => { f.provisional = false; },
    inputs: (f) => { f.inputs = []; },
    role: (f) => { f.produced_by.role = 'item-review'; },
    transitions: (f) => { f.transitions = [{ from: null, to: 'draft', by: { kind: 'role', name: 'item-writing' }, at: f.produced_at, evidence: [] }]; },
  };
  for (const [name, mutate] of Object.entries(variants)) {
    const { c } = setup({ maxAttempts: 1, roles: { 'item-writing': async (args) => { const [f] = await honest(args); mutate(f); return [f]; } } });
    const result = await c.runStep('write-items', [c.intake(placeholderSpec(clock()))]);
    assert.equal(result.ok, false, name);
    assert.equal(result.failure.kind, 'invalid_output', name);
  }
});

// Person gates

test('no agent and no code can perform any transition the definition gives to a person', () => {
  // A pair a person shares with code or a role (ADR-004: a rights or translation decision) is selected by the actor's
  // kind; person-decisions.test.mjs shows that a non-person never reaches the person's rule there.
  const shared = (t) => itemPipeline.transitions.some((o) => o.by.kind !== 'person' && o.from === t.from && o.to === t.to);
  const personRules = itemPipeline.transitions.filter((t) => t.by.kind === 'person' && !shared(t));
  assert.ok(personRules.length >= 4);
  const agents = [
    ...new Set(itemPipeline.transitions.filter((t) => t.by.kind === 'role').map((t) => t.by.name)),
    ...Object.values(itemPipeline.steps).map((s) => s.role),
  ].map((name) => ({ kind: 'role', name }));
  agents.push({ kind: 'code', name: 'coordinator' });

  for (const rule of personRules) {
    const { c } = setup({ decisions: new Map([['dl-100', { decided_by: 'owner' }]]) });
    seedUnit(c, rule.from);
    for (const actor of agents) {
      const r = c.transition('unit-1', rule.to, actor, { decision: 'dl-100' });
      assert.equal(r.ok, false, `${actor.name}: ${rule.from} -> ${rule.to}`);
      assert.equal(r.refusal.reason, 'belongs_to_person');
    }
    assert.equal(c.unit('unit-1').status, rule.from);
    assert.equal(c.store.read('refusals').length, agents.length);
  }
});

test('a person transition needs a decision-log entry by the owner the definition names', () => {
  const { c } = setup({ decisions: new Map([['dl-100', { decided_by: 'owner' }], ['dl-101', { decided_by: 'methodologist' }]]) });
  seedUnit(c, 'translated');
  const owner = { kind: 'person', name: 'owner' };
  assert.equal(c.transition('unit-1', 'interviewed', owner).refusal.reason, 'no_decision');
  assert.equal(c.transition('unit-1', 'interviewed', owner, { decision: 'dl-404' }).refusal.reason, 'no_decision');
  assert.equal(c.transition('unit-1', 'interviewed', owner, { decision: 'dl-101' }).refusal.reason, 'no_decision');
  assert.equal(c.transition('unit-1', 'interviewed', { kind: 'person', name: 'someone' }, { decision: 'dl-100' }).refusal.reason, 'no_decision');
  const done = c.transition('unit-1', 'interviewed', owner, { decision: 'dl-100' });
  assert.equal(done.ok, true);
  assert.equal(done.unit.transitions.at(-1).decision, 'dl-100');
});

test('a transition the definition does not list is refused, and so is a wrong actor', () => {
  const { c } = setup();
  seedUnit(c, 'draft');
  assert.equal(c.transition('unit-1', 'verified', { kind: 'code', name: 'coordinator' }).refusal.reason, 'no_such_transition');
  assert.equal(c.transition('unit-1', 'reviewed', { kind: 'role', name: 'item-review' }).refusal.reason, 'wrong_actor');
});

test('draft -> reviewed needs both an accepting review and a passing rights check', () => {
  const { c } = setup();
  seedUnit(c, 'draft');
  const r = c.transition('unit-1', 'reviewed', { kind: 'code', name: 'coordinator' });
  assert.equal(r.refusal.reason, 'guard_failed');
});

test('the decision log loader reads ids and owners', () => {
  const log = loadDecisionLog(path.resolve('decisions/log.yaml'));
  assert.equal(log.get('dl-001')?.decided_by, 'owner');
  assert.ok(log.size >= 2);
});

// Failure, retries, budget, idempotency

test('a transient failure is retried; a permanent one stops the step at once and is visible', async () => {
  let n = 0;
  const clock = fixedClock();
  const honest = stubRoles({ definition: itemPipeline, at: clock })['item-writing'];
  const flaky = async (args) => {
    n++;
    if (n === 1) throw Object.assign(new Error('rate limited'), { code: 'RATE_LIMIT' });
    return honest(args);
  };
  const { c } = setup({ roles: { 'item-writing': flaky } });
  const ok = await c.runStep('write-items', [c.intake(placeholderSpec(clock()))]);
  assert.equal(ok.ok, true);
  assert.equal(n, 2);

  let m = 0;
  const { c: c2 } = setup({ roles: { 'item-writing': async () => { m++; throw new Error('model refused'); } } });
  const bad = await c2.runStep('write-items', [c2.intake(placeholderSpec(clock()))]);
  assert.equal(bad.ok, false);
  assert.equal(bad.failure.kind, 'error');
  assert.equal(m, 1);
  assert.match(c2.store.read('attempts').at(-1).cause, /model refused/);
});

test('a timeout is a recorded failure', async () => {
  const steps = { ...itemPipeline.steps, 'write-items': { ...itemPipeline.steps['write-items'], timeoutMs: 5 } };
  const definition = { ...itemPipeline, steps };
  const { c } = setup({ definition, maxAttempts: 1, roles: { 'item-writing': () => new Promise(() => {}) } });
  const r = await c.runStep('write-items', [c.intake(placeholderSpec('2026-11-26T12:00:00Z'))]);
  assert.equal(r.failure.kind, 'timeout');
});

test('exceeding the call budget is a recorded failure, not a skipped step', async () => {
  const { c } = setup({ budget: { calls: 0 } });
  const r = await c.runStep('write-items', [c.intake(placeholderSpec('2026-11-26T12:00:00Z'))]);
  assert.equal(r.failure.kind, 'budget_exceeded');
});

test('re-running a step with the same inputs reuses the result, also after a restart', async () => {
  let n = 0;
  const clock = fixedClock();
  const honest = stubRoles({ definition: itemPipeline, at: clock })['item-writing'];
  const counted = async (args) => { n++; return honest(args); };
  const { c, dir } = setup({ roles: { 'item-writing': counted } });
  const spec = c.intake(placeholderSpec(clock()));
  const first = await c.runStep('write-items', [spec]);
  const again = await c.runStep('write-items', [spec]);
  assert.equal(again.reused, true);
  assert.deepEqual(again.outputs, first.outputs);
  const resumed = createCoordinator({ dir, definition: itemPipeline, roles: { 'item-writing': counted }, clock });
  assert.equal((await resumed.runStep('write-items', [spec])).reused, true);
  assert.equal(n, 1);
});

test('a stored file is never overwritten', () => {
  const { c } = setup();
  const spec = placeholderSpec('2026-11-26T12:00:00Z');
  c.intake(spec);
  c.intake(spec);
  spec.content.name = 'Changed';
  assert.throws(() => c.intake(spec), /already exists/);
});

// Blind review and determinism

test('the review packet hides the writer and the rationale', async () => {
  const { c, clock } = setup();
  const spec = c.intake(placeholderSpec(clock()));
  const [pool] = (await c.runStep('write-items', [spec])).outputs;
  createItems(c, pool);
  const packet = c.file(buildReviewPacket(c, [pool], { id: 'packet-x', at: clock() }));
  const text = JSON.stringify(packet.content);
  assert.ok(!text.includes('writer-a'));
  assert.ok(!text.includes('rationale'));
  assert.equal(packet.provisional, true);
  const poolIds = c.file(pool).content.items.map((i) => i.id);
  assert.ok(packet.content.items.every((i) => /^i-[0-9a-f]{12}$/.test(i.id)), 'items are listed by blind id');
  assert.ok(poolIds.every((itemId) => !text.includes(itemId)), 'no writer item id in the packet');
  assert.deepEqual(Object.values(packetKey(c, { id: packet.id, version: 1 })).sort(), [...poolIds].sort());
});

test('an item its writer flagged as close to a published item stays in draft even when review and rights pass', async () => {
  const clock = fixedClock();
  const roles = stubRoles({ definition: itemPipeline, at: clock });
  const write = roles['item-writing'];
  roles['item-writing'] = async (ctx) => {
    const [pool] = await write(ctx);
    pool.content.items[0].close_to_existing = 'Scale X item 1';
    return [pool];
  };
  const { c } = setup({ roles });
  const spec = c.intake(placeholderSpec(clock()));
  const [pool] = (await c.runStep('write-items', [spec])).outputs;
  const items = createItems(c, pool);
  const packet = buildReviewPacket(c, [pool], { id: 'packet-x', at: clock() });
  const [review] = (await c.runStep('review-items', [packet])).outputs;
  const [rights] = (await c.runStep('check-rights', [packet])).outputs;
  const { moved, held } = advanceReviewed(c, items, [review, rights]);
  assert.ok(!moved.includes(items[0]));
  assert.match(held.find((h) => h.id === items[0]).reason, /writer flagged a resemblance/);
  assert.ok(moved.length > 0, 'the other accepted items move');
});

test('the dry run passes files by schema, blocks the person gate, and is deterministic', async () => {
  const a = tmp();
  const b = tmp();
  const report = await runDryRun({ dir: a });
  await runDryRun({ dir: b });
  assert.deepEqual(readTree(a), readTree(b));

  assert.deepEqual(report.steps.map((s) => [s.step, s.ok]), [['write-items', true], ['review-items', true], ['check-rights', true]]);
  assert.ok(report.refusals.every((r) => ['belongs_to_person', 'no_decision'].includes(r.reason)));
  assert.equal(report.refusals.length, 4);
  assert.deepEqual(report.held.map((h) => h.id).sort(), ['dry-run-f1-a2', 'dry-run-f2-a3']);
  assert.ok(Object.values(report.items).every((s) => ['draft', 'reviewed', 'translated'].includes(s)));

  const coordinator = createCoordinator({ dir: a, definition: itemPipeline });
  for (const id of coordinator.store.ids()) {
    const file = coordinator.store.latest(id);
    assert.deepEqual(validateFile(file, schemas), [], id);
    assert.equal(file.provisional, true, `${id} derives from a provisional specification`);
  }
});

function seedUnit(c, status) {
  const order = ['draft', 'reviewed', 'translated', 'interviewed', 'in_pilot'];
  const path = order.slice(0, order.indexOf(status) + 1);
  const content = {
    construct: 'dry-run', facet: 'f1', text_en: 'Placeholder.', response_type: 'frequency', keying: 'positive',
    rationale: 'Placeholder.', pool: { id: 'pool-x', version: 1 }, writer: 'writer-a', evidence: [],
  };
  // Seed directly in the store: the test needs a unit at a given status,
  // and walking it there through the real gates is what the other tests do.
  const transitions = path.map((to, i) => ({ from: i === 0 ? null : path[i - 1], to, by: { kind: 'code', name: 'test-seed' }, at: '2026-11-26T12:00:00Z', evidence: [] }));
  c.store.put({
    id: 'unit-1', version: 1, schema: 'item@1', produced_by: { role: 'coordinator', skill: 'orchestration@test' },
    inputs: [], produced_at: '2026-11-26T12:00:00Z', status, provisional: true, transitions, content,
  });
}
