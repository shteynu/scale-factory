import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRetrieval } from '../retrieval-stub/retrieval.mjs';
import { createCoordinator } from './coordinator.mjs';
import { checkCitations, citationCheck } from './citations.mjs';
import { buildSpec } from './build-spec.mjs';
import { fixedClock, placeholderSpec } from './dry-run.mjs';
import { combineRatings, PANELISTS, recordPanelDecision, specPipeline } from './spec-pipeline.mjs';
import { loadSchemas, validateFile } from './schemas.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-spec-'));

// A fixture corpus with one V and one C source.
function corpus() {
  const dir = tmp();
  const meta = (id, verification) => ({ source_id: id, title: id, authors: [], year: null, language: 'en', access: 'open_access', verification, url: null, constructs: ['x'] });
  fs.writeFileSync(path.join(dir, 'v-src.json'), JSON.stringify(meta('v-src', 'V')));
  fs.writeFileSync(path.join(dir, 'v-src.txt'), 'Supervisor support is the care a supervisor shows for the work and well-being of staff.');
  fs.writeFileSync(path.join(dir, 'c-src.json'), JSON.stringify(meta('c-src', 'C')));
  fs.writeFileSync(path.join(dir, 'c-src.txt'), 'Colleagues also give support, but it is weaker than the support of supervisors.');
  return createRetrieval({ dir });
}

function specWith(retrieval, citations, extra = {}) {
  const spec = placeholderSpec('2026-11-26T12:00:00Z');
  spec.status = 'proposed';
  spec.content.definition = { text: 'A definition.', citations, ...extra };
  return spec;
}

const vFragment = (r) => r.search({ query: 'supervisor care', filters: { source_ids: ['v-src'] } }).hits[0].fragment.fragment_id;

test('citations: a verbatim quote passes; a changed, short, ellipsis or unknown one fails with its reason', () => {
  const r = corpus();
  const id = vFragment(r);
  const ok = specWith(r, [{ fragment: id, quote: 'the care a supervisor shows for the work', check: 'V', corpus_version: r.corpus_version }]);
  assert.deepEqual(checkCitations(ok, r), []);
  const cases = [
    [{ fragment: id, quote: 'the care a manager shows for the work', check: 'V' }, /not_found/],
    [{ fragment: id, quote: 'the care', check: 'V' }, /too_short/],
    [{ fragment: id, quote: 'the care a supervisor ... well-being', check: 'V' }, /ellipsis_not_allowed/],
    [{ fragment: 'nosuch@0123456789ab:0-10', quote: 'the care a supervisor shows for the work', check: 'V' }, /unknown_fragment/],
    [{ fragment: id.replace(/@[0-9a-f]+:/, '@ffffffffffff:'), quote: 'the care a supervisor shows for the work', check: 'V' }, /version_gone/],
  ];
  for (const [citation, reason] of cases) {
    const errors = checkCitations(specWith(r, [citation]), r);
    assert.equal(errors.length, 1, citation.quote);
    assert.match(errors[0], reason);
  }
});

test('citations: a C source cannot be cited as V, and a citation to another corpus version fails', () => {
  const r = corpus();
  const cId = r.search({ query: 'colleagues', filters: { source_ids: ['c-src'] } }).hits[0].fragment.fragment_id;
  const asV = checkCitations(specWith(r, [{ fragment: cId, quote: 'Colleagues also give support', check: 'V' }]), r);
  assert.match(asV[0], /check is V, the corpus records C/);
  const otherCorpus = checkCitations(specWith(r, [{ fragment: vFragment(r), quote: 'the care a supervisor shows for the work', check: 'V', corpus_version: 'deadbeef' }]), r);
  assert.match(otherCorpus[0], /cites corpus deadbeef/);
});

test('citations: an uncited claim must be the analyst proposal or carry not_found queries', () => {
  const r = corpus();
  assert.match(checkCitations(specWith(r, []), r)[0], /analyst's proposal/);
  assert.deepEqual(checkCitations(specWith(r, [], { not_found: ['time frame'] }), r), []);
});

test('the coordinator refuses a specification with a failing citation, on intake and as a role output', async () => {
  const r = corpus();
  const bad = specWith(r, [{ fragment: vFragment(r), quote: 'a quote that the source does not contain', check: 'V' }]);
  const c = createCoordinator({ dir: tmp(), definition: specPipeline, contentChecks: { 'construct-spec@1': citationCheck(r) }, clock: fixedClock(), maxAttempts: 1 });
  assert.throws(() => c.intake(bad), /verify_quote failed \(not_found\)/);
  const viaRole = createCoordinator({
    dir: tmp(), definition: specPipeline, contentChecks: { 'construct-spec@1': citationCheck(r) }, clock: fixedClock(), maxAttempts: 1,
    roles: { 'construct-analysis': async () => [{ ...bad, produced_by: { role: 'construct-analysis', skill: 'construct-analysis@draft' } }] },
  });
  const result = await viaRole.runStep('specify-construct', []);
  assert.equal(result.ok, false);
  assert.equal(result.failure.kind, 'invalid_output');
  assert.match(result.failure.cause, /verify_quote failed/);
  assert.deepEqual(viaRole.store.ids(), []);
});

test('the spec builder copies quotes from returned fragments and refuses a quote no hit holds', () => {
  const r = corpus();
  const draft = (quote) => ({ content: { ...placeholderSpec('2026-11-26T12:00:00Z').content, definition: { text: 'Def.', citations: [{ query: 'supervisor care', source_id: 'v-src', quote }] } } });
  const envelope = { ...placeholderSpec('2026-11-26T12:00:00Z'), status: 'proposed' };
  delete envelope.content;
  const { file, errors } = buildSpec(draft('the care a supervisor shows for the work'), r, envelope);
  assert.deepEqual(errors, []);
  const [cite] = file.content.definition.citations;
  assert.equal(cite.check, 'V');
  assert.equal(cite.corpus_version, r.corpus_version);
  assert.match(cite.fragment, /^v-src@/);
  assert.ok(file.content.queries.includes('supervisor care [source_ids=v-src]'));
  assert.match(buildSpec(draft('the care a manager shows'), r, envelope).errors[0], /no hit/);
});

// Panel combining and the approval gate.

const rating = (panelist, verdict, subject = { id: 'spec-x', version: 1 }, open = []) => ({
  id: `rating-${panelist}`, version: 1, schema: 'panel-rating@1',
  produced_by: { role: `panel-${panelist}`, skill: 'methodologist-panel@draft' }, inputs: [subject],
  produced_at: '2026-11-26T12:00:00Z', status: 'done', provisional: true,
  content: { subject, panelist, verdict, sections: [{ section: 'definition', assessment: 'ok' }], changes: verdict === 'approve_with_changes' ? ['tighten facet X'] : [], escalations: [], open_questions: open },
});

test('panel: unanimous approve approves; any change revises; a reject among others splits; all reject rejects', () => {
  const outcome = (...v) => combineRatings(PANELISTS.map((p, i) => rating(p, v[i]))).outcome;
  assert.equal(outcome('approve', 'approve', 'approve'), 'approve');
  assert.equal(outcome('approve', 'approve_with_changes', 'approve'), 'revise');
  assert.equal(outcome('approve', 'reject', 'approve'), 'split');
  assert.equal(outcome('reject', 'reject', 'reject'), 'reject');
  assert.throws(() => combineRatings([rating('psychometrician', 'approve'), rating('psychometrician', 'approve'), rating('cross-cultural', 'approve')]), /one rating from each/);
});

test('panel: open-question choices are agreed only when all three chose the same', () => {
  const open = (c) => [{ id: 'oq-a', choice: c, reason: 'r' }];
  const combined = combineRatings([rating('psychometrician', 'approve', undefined, open('proposal')), rating('subject-expert', 'approve', undefined, open('proposal')), rating('cross-cultural', 'approve', undefined, open('position-1'))]);
  assert.deepEqual(combined.open_questions, [{ id: 'oq-a', choices: ['proposal', 'proposal', 'position-1'], agreed: false }]);
});

test('spec approval: only the panel role, only with a unanimous decision on that version, and always provisional', async () => {
  const r = corpus();
  const clock = fixedClock();
  const spec = specWith(r, [], { analyst_proposal: true });
  spec.provisional = false;
  const ratingsFor = (verdict) => Object.fromEntries(PANELISTS.map((p) => [`panel-${p}`, async ({ inputs: [s] }) => [rating(p, verdict, { id: s.id, version: s.version })]]));
  const run = async (verdict) => {
    const c = createCoordinator({
      dir: tmp(), definition: specPipeline, clock, contentChecks: { 'construct-spec@1': citationCheck(r) },
      roles: { 'construct-analysis': async () => [{ ...spec, produced_by: { role: 'construct-analysis', skill: 'construct-analysis@draft' } }], ...ratingsFor(verdict) },
    });
    const [specRef] = (await c.runStep('specify-construct', [])).outputs;
    const refs = [];
    for (const p of PANELISTS) refs.push(...(await c.runStep(`rate-spec-${p}`, [specRef])).outputs);
    const decision = recordPanelDecision(c, refs, { id: 'decision-x', at: clock() });
    return { c, specRef, decision };
  };

  const revised = await run('approve_with_changes');
  const refused = revised.c.transition(revised.specRef.id, 'approved', { kind: 'role', name: 'methodologist-panel' }, { evidence: [revised.decision] });
  assert.equal(refused.ok, false);
  assert.equal(refused.refusal.reason, 'guard_failed');

  const { c, specRef, decision } = await run('approve');
  for (const actor of [{ kind: 'role', name: 'construct-analysis' }, { kind: 'code', name: 'coordinator' }]) {
    assert.equal(c.transition(specRef.id, 'approved', actor, { evidence: [decision] }).ok, false);
  }
  assert.equal(c.transition(specRef.id, 'approved', { kind: 'role', name: 'methodologist-panel' }).ok, false, 'no decision in the evidence');
  const approved = c.transition(specRef.id, 'approved', { kind: 'role', name: 'methodologist-panel' }, { evidence: [decision] });
  assert.equal(approved.ok, true);
  assert.equal(approved.unit.status, 'approved');
  assert.equal(approved.unit.provisional, true);
  assert.equal(approved.unit.transitions[0].provisional, true);
});

// The supervisor-support specification in the repository.

test('the supervisor-support specification matches its schema and every citation passes verify_quote', () => {
  const file = path.join(root, 'runs/supervisor-support/analysis/spec-supervisor-support@1.json');
  const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(validateFile(spec, loadSchemas()), []);
  const r = createRetrieval({ dir: path.join(root, 'corpus') });
  assert.deepEqual(checkCitations(spec, r), []);
  assert.equal(spec.provisional, true);
});
