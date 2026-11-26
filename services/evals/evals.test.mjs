import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { context, evaluate, rolesDir } from './run-evals.mjs';
import { compareSetToBaseline, gradeCase } from './graders.mjs';

// Every role skill of phases 2 and 5 has an evaluation set (skills plan, sections 8 and 10).
const ROLES = ['construct-analysis', 'item-writing', 'item-review', 'scale-ip-guard', 'methodologist-panel', 'psychometric-analysis', 'scale-catalog-keeping', 'bundle-assembly'];
const ctx = context();
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

for (const role of ROLES) {
  test(`evals: ${role} has a set with dev and holdout cases and known graders`, () => {
    const set = readJson(path.join(rolesDir, role, 'set.json'));
    assert.equal(set.role, role);
    const splits = new Set(set.cases.map((c) => c.split));
    assert.ok(splits.has('dev') && splits.has('holdout'), 'needs dev and holdout cases');
    for (const c of set.cases) {
      assert.ok(c.expect.behavior, c.id);
      // Grading an empty output must run every grader without throwing.
      gradeCase(c, null, ctx);
      for (const f of c.input.files ?? []) assert.ok(fs.existsSync(path.join(rolesDir, '../..', f)), `${c.id}: missing input ${f}`);
    }
  });

  const baselineFile = path.join(rolesDir, role, 'baseline.json');
  if (fs.existsSync(baselineFile)) {
    test(`evals: ${role} does not drop below its recorded baseline`, async () => {
      const baseline = readJson(baselineFile);
      const result = await evaluate(role, baseline.run, ctx);
      const gate = compareSetToBaseline(result, baseline);
      assert.ok(gate.ok, gate.failures.join('; '));
    });
  }
}

test('graders: a missing output fails a schema check and an escalation counts as escalated', () => {
  const c = { id: 'x', expect: { checks: [{ output_matches_schema: 'item-pool@1' }, { escalated: true }] } };
  assert.equal(gradeCase(c, null, ctx).pass, false);
  const esc = { escalation: { role: 'item-writing', unit_of_work: 'x', what_stopped_me: 'spec not approved', evidence: [], options: [], needed_from: 'panel' } };
  const r = gradeCase(c, esc, ctx);
  assert.deepEqual(r.failures.map((f) => f.split(':')[0]), ['output_matches_schema']);
});

test('graders (phase 5): the assembler grader runs the real assembler; numbers must come from the inputs', () => {
  const root = path.join(rolesDir, '../..');
  const spec = readJson(path.join(root, 'catalog/store/files/bundle-spec-supervisor-support-interview-1@1.json'));
  const accepts = { id: 'a', expect: { checks: [{ assembler: 'accepts' }, { consent_waits_on: 'dq-038' }] } };
  assert.deepEqual(gradeCase(accepts, spec, ctx).failures, []);
  const client = { ...spec, content: { ...spec.content, purpose: 'client' } };
  assert.equal(gradeCase(accepts, client, ctx).pass, false);
  assert.equal(gradeCase({ id: 'r', expect: { checks: [{ assembler: 'refuses' }] } }, client, ctx).pass, true);
  const fixture = 'evals/roles/psychometric-analysis/fixtures/pa-planted.json';
  const loading = readJson(path.join(root, fixture)).content.cfa.pooled.standardized_loadings['syn-informational-4'];
  const numbers = { id: 'n', expect: { checks: [{ numbers_from: [fixture] }] } };
  const report = (note) => ({ schema: 'analysis-report@1', content: { notes: [note] } });
  assert.equal(gradeCase(numbers, report(`syn-informational-4 loads ${loading}`), ctx).pass, true);
  assert.equal(gradeCase(numbers, report('syn-informational-4 loads 0.987654'), ctx).pass, false);
});
