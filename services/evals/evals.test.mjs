import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { context, evaluate, rolesDir } from './run-evals.mjs';
import { compareSetToBaseline, gradeCase } from './graders.mjs';

// Every role skill of phase 2 has an evaluation set (skills plan, section 8).
const ROLES = ['construct-analysis', 'item-writing', 'item-review', 'scale-ip-guard', 'methodologist-panel'];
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
