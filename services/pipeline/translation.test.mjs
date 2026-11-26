import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCoordinator } from './coordinator.mjs';
import { itemPipeline } from './item-pipeline.mjs';
import { fixedClock, runDryRun } from './dry-run.mjs';
import { applyTranslations, buildTranslationPacket, coverageProblems, formsCheck, formsProblem, SUPERVISOR_SUPPORT_SOURCE, translationChecks } from './translation.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-tr-'));

async function reviewedStore() {
  const dir = tmp();
  await runDryRun({ dir });
  const clock = fixedClock(Date.parse('2026-11-27T12:00:00Z'));
  const c = createCoordinator({ dir, definition: itemPipeline, clock, contentChecks: translationChecks, roles: {} });
  const reviewed = c.store.ids().map((id) => c.store.latest(id)).filter((f) => f.schema === 'item@1' && f.status === 'reviewed').map((f) => f.id);
  return { c, clock, reviewed };
}

const translation = (language, translator, packetRef, units, extra = {}) => ({
  id: `tr-${language}-${translator}`, version: 1, schema: 'translation@1',
  produced_by: { role: 'item-translation', skill: 'item-translation@draft' }, inputs: [packetRef],
  produced_at: '2026-11-27T12:00:00Z', status: 'done', provisional: true,
  content: { packet: packetRef, language, translator: `translator-${translator}`, strategy: 's', terms: [], units, escalations: [], ...extra },
});

test('forms: only whole sets of respondent/supervisor keys', () => {
  assert.equal(formsProblem({ '*/*': 'x' }), null);
  assert.equal(formsProblem({ '*/m': 'x', '*/f': 'y' }), null);
  assert.equal(formsProblem({ 'm/m': 'a', 'm/f': 'b', 'f/m': 'c', 'f/f': 'd' }), null);
  assert.match(formsProblem({ '*/m': 'x' }), /not one of/);
  assert.match(formsProblem({ '*/*': 'x', '*/m': 'y' }), /not one of/);
});

test('depends_on: gendered forms name dq-007; Russian вы names dq-008', () => {
  const ref = { id: 'p', version: 1 };
  const he = translation('he', 'a', ref, [{ unit: 'u1', forms: { '*/m': 'הקשיב', '*/f': 'הקשיבה' }, notes: [], depends_on: [] }]);
  assert.match(formsCheck(he).join(), /dq-007/);
  he.content.units[0].depends_on = ['dq-007'];
  assert.deepEqual(formsCheck(he), []);
  const ru = translation('ru', 'a', ref, [{ unit: 'u1', forms: { '*/*': 'Как часто ваш руководитель…' }, notes: [], depends_on: [] }]);
  assert.match(formsCheck(ru).join(), /dq-008/);
  ru.content.units[0].depends_on = ['dq-008'];
  assert.deepEqual(formsCheck(ru), []);
  const plain = translation('ru', 'b', ref, [{ unit: 'u1', forms: { '*/*': 'Руководитель выслушал меня.' }, notes: [], depends_on: [] }]);
  assert.deepEqual(formsCheck(plain), []);
});

test('the translation packet lists reviewed items under blind ids with the source units; coverage is exact', async () => {
  const { c, clock, reviewed } = await reviewedStore();
  const ref = buildTranslationPacket(c, reviewed, { id: 'tp', at: clock(), source: SUPERVISOR_SUPPORT_SOURCE });
  const packet = c.file(ref);
  assert.equal(packet.content.units.length, reviewed.length + SUPERVISOR_SUPPORT_SOURCE.length);
  assert.ok(reviewed.every((id) => !JSON.stringify(packet.content).includes(id)));
  const units = packet.content.units.map((u) => ({ unit: u.id, forms: { '*/*': 't' }, notes: [], depends_on: [] }));
  assert.deepEqual(coverageProblems(translation('ru', 'a', ref, units), packet), []);
  assert.match(coverageProblems(translation('ru', 'a', ref, units.slice(1)), packet).join(), /no unit/);
});

test('a translator step refuses an output for another language or translator', async () => {
  const { c, clock, reviewed } = await reviewedStore();
  const ref = buildTranslationPacket(c, reviewed, { id: 'tp', at: clock(), source: [] });
  const units = c.file(ref).content.units.map((u) => ({ unit: u.id, forms: { '*/*': 't' }, notes: [], depends_on: [] }));
  const run = (file) => createCoordinator({ dir: c.store.dir, definition: itemPipeline, clock, contentChecks: translationChecks, maxAttempts: 1, roles: { 'item-translation': async () => [file] } }).runStep('translate-ru-a', [ref]);
  const wrong = await run(translation('ru', 'b', ref, units));
  assert.equal(wrong.ok, false);
  assert.match(wrong.failure.cause, /content.translator is translator-b/);
  assert.equal((await run(translation('ru', 'a', ref, units))).ok, true);
});

test('reviewed -> translated needs a panel decision holding the item in both languages', async () => {
  const { c, clock, reviewed } = await reviewedStore();
  const [item] = reviewed;
  const ref = buildTranslationPacket(c, [item], { id: 'tp', at: clock(), source: [] });
  const decision = (language) => c.intake({
    id: `dec-${language}`, version: 1, schema: 'translation-decision@1',
    produced_by: { role: 'methodologist-panel', skill: 'methodologist-panel@draft' }, inputs: [ref],
    produced_at: clock(), status: 'done', provisional: true,
    content: { reconciliation: ref, packet: ref, language, units: c.file(ref).content.units.map((u) => ({ unit: u.id, choice: 'proposed', final: { '*/*': language }, reason: 'r', depends_on: [] })), open_for_expert: [] },
  });
  const he = decision('he');
  assert.match(applyTranslations(c, [item], [he]).held[0].reason, /no panel decision on the ru translation/);
  assert.equal(c.transition(item, 'translated', { kind: 'code', name: 'coordinator' }, { evidence: [he, decision('ru')] }).ok, false, 'code may not adjudicate');
  const { moved } = applyTranslations(c, [item], [he, { id: 'dec-ru', version: 1 }]);
  assert.deepEqual(moved, [item]);
  const unit = c.unit(item);
  assert.equal(unit.status, 'translated');
  assert.equal(unit.provisional, true);
  assert.equal(unit.content.translations.ru.forms['*/*'], 'ru');
});
