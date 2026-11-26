import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectRetrieval, openRetrieval } from '../retrieval/interface.mjs';
import { createCoordinator } from './coordinator.mjs';
import { citationCheck } from './citations.mjs';
import { fileRole } from './file-roles.mjs';
import { advanceReviewed, blindId, buildReviewPacket, createItems, itemPipeline, packetKey, PERSONAS } from './item-pipeline.mjs';
import { applyTranslations, buildTranslationPacket, coverageProblems, LANGUAGES, SUPERVISOR_SUPPORT_SOURCE, TRANSLATORS, translationChecks } from './translation.mjs';
import { MAX_SPEC_ROUNDS, PANELISTS, recordPanelDecision, specPipeline } from './spec-pipeline.mjs';
import { rightsGuardRole } from './rights-guard.mjs';

/**
 * The phase-2 pilot run for one construct, step by step, on a store kept in
 * the repository (`runs/<construct>/store`), so any session can resume it
 * (orchestration, Resuming). Agent roles (analyst, panelists, writers,
 * reviewer) write their output files to `runs/<construct>/agent-output/`;
 * the coordinator checks and stores them. The rights guard is code.
 *
 *   node services/pipeline/pilot-run.mjs <construct> <command>
 *
 * Commands, in order: spec, panel (and revise, panel again while the
 * panel asks for changes), write, review, status. Each is
 * idempotent: a step already recorded is reused.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function pilot(construct, { clock = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z'), retrieval = openRetrieval({ dir: path.join(root, 'corpus') }) } = {}) {
  const runDir = path.join(root, 'runs', construct);
  const out = (name) => path.join(runDir, 'agent-output', `${name}.json`);
  const contentChecks = { 'construct-spec@1': citationCheck(retrieval), ...translationChecks };
  const dir = path.join(runDir, 'store');
  const specId = `spec-${construct}`;
  const packetId = `packet-${construct}`;
  const tpacketId = `tpacket-${construct}`;

  const specCoordinator = createCoordinator({
    dir, definition: specPipeline, clock, contentChecks, maxAttempts: 1,
    roles: {
      'construct-analysis': fileRole((inputs) => {
        const prev = inputs.find((f) => f.schema === 'construct-spec@1');
        return path.join(runDir, 'analysis', `${specId}@${prev ? prev.version + 1 : 1}.json`);
      }),
      ...Object.fromEntries(PANELISTS.map((p) => [`panel-${p}`, fileRole(([spec]) => out(spec.version === 1 ? `panel-${p}` : `panel-${p}-v${spec.version}`))])),
    },
  });
  const itemCoordinator = createCoordinator({
    dir, definition: itemPipeline, clock, contentChecks, maxAttempts: 1,
    roles: {
      'item-writing': fileRole(() => { throw new Error('use the write-items-a or -b step'); }),
      'item-review': fileRole(out('review')),
      'scale-ip-guard': rightsGuardRole({ retrieval, comparisonFile: path.join(root, 'corpus', 'comparison', 'comparison-set.json'), at: clock }),
    },
  });

  const must = (name, result) => {
    if (!result.ok) throw new Error(`${name} failed (${result.failure.kind}): ${result.failure.cause}`);
    return result.outputs;
  };
  const latestSpec = () => specCoordinator.unit(specId);
  // A step whose role is the same for several steps (writers, translators,
  // personas) runs on its own coordinator with that step's output file.
  const roleOfStep = (step) => itemPipeline.steps[step].role;
  const runAs = (step, file, inputs) => createCoordinator({ dir, definition: itemPipeline, clock, contentChecks, maxAttempts: 1, roles: { [roleOfStep(step)]: fileRole(file) } }).runStep(step, inputs);
  const latestOutputOf = (step) => {
    const attempts = specCoordinator.store.read('attempts').filter((a) => a.step === step && a.ok && a.outputs);
    if (attempts.length === 0) throw new Error(`no output of ${step} yet`);
    const [key] = attempts.at(-1).outputs;
    const [, id, version] = key.match(/^(.+)@(\d+)$/);
    return { id, version: Number(version) };
  };
  const checkCoverage = (ref, packet) => {
    const problems = coverageProblems(itemCoordinator.file(ref), itemCoordinator.file(packet));
    if (problems.length) throw new Error(problems.join('; '));
  };

  return {
    store: specCoordinator.store,

    async spec() {
      const [ref] = must('specify-construct', await specCoordinator.runStep('specify-construct', []));
      return ref;
    },

    async revise() {
      const spec = latestSpec();
      const decision = { id: `panel-decision-${spec.id}-v${spec.version}`, version: 1 };
      const combined = specCoordinator.file(decision).content;
      if (combined.outcome !== 'revise') throw new Error(`the panel's outcome on ${spec.id}@${spec.version} is ${combined.outcome}, not revise`);
      if (spec.version >= MAX_SPEC_ROUNDS) {
        throw new Error(`${spec.id}@${spec.version}: ${MAX_SPEC_ROUNDS} panel rounds without unanimous approval; the specification goes to a person (decision queue), not to another round`);
      }
      const [ref] = must('revise-construct', await specCoordinator.runStep('revise-construct', [{ id: spec.id, version: spec.version }, decision]));
      return ref;
    },

    async panel({ queueEntry } = {}) {
      const spec = latestSpec();
      if (spec.status === 'approved') return { outcome: 'approve', spec: { id: spec.id, version: spec.version }, reused: true };
      const specRef = { id: spec.id, version: spec.version };
      const ratings = [];
      for (const p of PANELISTS) ratings.push(...must(`rate-spec-${p}`, await specCoordinator.runStep(`rate-spec-${p}`, [specRef])));
      const decisionId = `panel-decision-${spec.id}-v${spec.version}`;
      const existing = specCoordinator.store.get(decisionId, 1);
      const decision = existing ? { id: decisionId, version: 1 } : recordPanelDecision(specCoordinator, ratings, { id: decisionId, at: clock(), queueEntry: queueEntry ?? null });
      const combined = specCoordinator.file(decision).content;
      if (combined.outcome !== 'approve') return { outcome: combined.outcome, decision, combined };
      const moved = specCoordinator.transition(spec.id, 'approved', { kind: 'role', name: 'methodologist-panel' }, {
        evidence: [decision],
        remarks: `Provisional: panel of agents, not calibrated (binding, Panel calibration); queue ${combined.queue_entry ?? 'none'}.`,
      });
      if (!moved.ok) throw new Error(`approval refused: ${moved.refusal.detail}`);
      return { outcome: 'approve', decision, spec: { id: spec.id, version: moved.unit.version } };
    },

    async write() {
      const spec = latestSpec();
      if (spec.status !== 'approved') throw new Error(`${spec.id} is ${spec.status}; writers start only from an approved specification`);
      const specRef = { id: spec.id, version: spec.version };
      const pools = [];
      for (const w of ['a', 'b']) {
        const step = `write-items-${w}`;
        const c = createCoordinator({ dir, definition: itemPipeline, clock, contentChecks, maxAttempts: 1, roles: { 'item-writing': fileRole(out(`pool-writer-${w}`)) } });
        const result = await c.runStep(step, [specRef]);
        const [pool] = must(step, result);
        if (!result.reused) createItems(c, pool);
        pools.push(pool);
      }
      // A packet whose items are not all under blind ids was built before
      // blindId existed (supervisor-support v1); it is kept on record and
      // superseded by the next version, never reviewed.
      const latest = specCoordinator.store.latest(packetId);
      const blind = latest && latest.content.items.every((i) => /^i-[0-9a-f]{12}$/.test(i.id));
      const packet = blind
        ? { id: packetId, version: latest.version }
        : buildReviewPacket(itemCoordinator, pools, { id: packetId, at: clock(), version: (latest?.version ?? 0) + 1 });
      return { pools, packet };
    },

    async review() {
      const latest = specCoordinator.store.latest(packetId);
      if (!latest) throw new Error(`no ${packetId}; run write first`);
      const packet = { id: packetId, version: latest.version };
      const [review] = must('review-items', await itemCoordinator.runStep('review-items', [packet]));
      const [rights] = must('check-rights', await itemCoordinator.runStep('check-rights', [packet]));
      const key = packetKey(itemCoordinator, packet);
      const items = itemCoordinator.file(packet).content.items.map((i) => key[i.id]);
      const pending = items.filter((id) => itemCoordinator.unit(id).status === 'draft' && !itemCoordinator.unit(id).content.evidence.some((e) => e.id === review.id));
      const { moved, held } = advanceReviewed(itemCoordinator, pending, [review, rights]);
      return { review, rights, packet, key, moved, held };
    },

    // Translation (phase 3). Each agent role writes agent-output/<name>.json.

    translationPacket() {
      const existing = specCoordinator.store.get(tpacketId, 1);
      if (existing) return { id: tpacketId, version: 1 };
      const store = specCoordinator.store;
      const reviewed = store.ids().map((id) => store.latest(id)).filter((f) => f.schema === 'item@1' && f.status === 'reviewed' && f.content.construct === specCoordinator.file({ id: specId, version: latestSpec().version }).content.construct).map((f) => f.id);
      return buildTranslationPacket(itemCoordinator, reviewed, { id: tpacketId, at: clock(), source: SUPERVISOR_SUPPORT_SOURCE });
    },

    async translate() {
      const packet = { id: tpacketId, version: 1 };
      const done = [];
      for (const language of LANGUAGES) {
        for (const t of TRANSLATORS) {
          const name = `translation-${language}-${t}`;
          if (!fs.existsSync(out(name))) continue;
          const [ref] = must(`translate-${language}-${t}`, await runAs(`translate-${language}-${t}`, out(name), [packet]));
          checkCoverage(ref, packet);
          done.push(ref);
        }
      }
      return done;
    },

    async reconcile() {
      const packet = { id: tpacketId, version: 1 };
      const done = [];
      for (const language of LANGUAGES) {
        const name = `reconciliation-${language}`;
        if (!fs.existsSync(out(name))) continue;
        const translations = TRANSLATORS.map((t) => latestOutputOf(`translate-${language}-${t}`));
        const [ref] = must(`reconcile-${language}`, await runAs(`reconcile-${language}`, out(name), [...translations, packet]));
        checkCoverage(ref, packet);
        done.push(ref);
      }
      return done;
    },

    async adjudicate() {
      const packet = { id: tpacketId, version: 1 };
      const decisions = [];
      for (const language of LANGUAGES) {
        const name = `decision-${language}`;
        if (!fs.existsSync(out(name))) continue;
        const [ref] = must(`adjudicate-${language}`, await runAs(`adjudicate-${language}`, out(name), [latestOutputOf(`reconcile-${language}`), packet]));
        checkCoverage(ref, packet);
        decisions.push(ref);
      }
      if (decisions.length < LANGUAGES.length) return { decisions, moved: [], held: [], note: 'both languages need a decision before items move' };
      const items = itemCoordinator.file(packet).inputs.map((r) => r.id);
      const pending = items.filter((id) => itemCoordinator.unit(id).status === 'reviewed');
      return { decisions, ...applyTranslations(itemCoordinator, pending, decisions) };
    },

    async probe() {
      const packet = { id: tpacketId, version: 1 };
      const done = [];
      for (const [language, personas] of Object.entries(PERSONAS)) {
        for (const persona of personas) {
          const name = `personas-${language}-${persona}`;
          if (!fs.existsSync(out(name))) continue;
          const [ref] = must(`probe-${language}-${persona}`, await runAs(`probe-${language}-${persona}`, out(name), [latestOutputOf(`adjudicate-${language}`), packet]));
          const report = itemCoordinator.file(ref);
          if (report.content.persona.id !== persona) throw new Error(`${ref.id}: persona ${report.content.persona.id}, step is ${persona}'s`);
          done.push(ref);
        }
      }
      return done;
    },

    /** Alias -> item id for the translation packet, for reports to people. */
    translationKey() {
      const packet = itemCoordinator.file({ id: tpacketId, version: 1 });
      return Object.fromEntries(packet.inputs.map((r) => [blindId(packet.id, r.id), r.id]));
    },

    status() {
      const store = specCoordinator.store;
      const items = store.ids().map((id) => store.latest(id)).filter((f) => f.schema === 'item@1');
      const byStatus = {};
      for (const i of items) byStatus[i.status] = (byStatus[i.status] ?? 0) + 1;
      const spec = latestSpec();
      return {
        spec: spec ? { id: spec.id, version: spec.version, status: spec.status, provisional: spec.provisional } : null,
        items: items.length,
        by_status: byStatus,
        refusals: store.read('refusals').length,
        failures: store.read('attempts').filter((a) => !a.ok).length,
      };
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [construct, command, ...args] = process.argv.slice(2);
  const p = pilot(construct, { retrieval: await connectRetrieval({ dir: path.join(root, 'corpus') }) });
  if (!p[command]) {
    console.error('usage: pilot-run.mjs <construct> spec|panel|revise|write|review|translationPacket|translate|reconcile|adjudicate|probe|translationKey|status');
    process.exit(2);
  }
  const options = command === 'panel' && args[0] ? { queueEntry: args[0] } : undefined;
  try {
    console.log(JSON.stringify(await p[command](options), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
