import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectRetrieval } from '../retrieval/interface.mjs';
import { createCoordinator } from './coordinator.mjs';
import { citationCheck } from './citations.mjs';
import { fileRole } from './file-roles.mjs';
import { advanceReviewed, blindId, buildReviewPacket, createItems, itemPipeline, TRANSLATION_PANELISTS } from './item-pipeline.mjs';
import { recordTranslationDecision } from './panel-translation.mjs';
import { advanceQuestionsReviewed, applyQuestionTranslations, createQuestions, QUESTION_WRITER, questionPipeline } from './questions.mjs';
import { applyRework, buildReworkPackets, buildRoundReviewPacket, itemsNeedingReview, openRemarks, reviewedVersions, sourceRemarks } from './rework.mjs';
import { rightsGuardRole } from './rights-guard.mjs';
import { MAX_SPEC_ROUNDS, PANELISTS, recordPanelDecision, specPipeline } from './spec-pipeline.mjs';
import { applyTranslations, buildRoundTranslationPacket, LANGUAGES, TRANSLATORS, translationChecks } from './translation.mjs';

/**
 * The driver of the scale-factory pipeline for one construct (ADR-002,
 * Driver; orchestration). It reads the store `runs/<construct>/store/` and
 * loops until nothing more can be done without an agent or a person:
 *
 * - a code step whose inputs are stored runs (packets, combining ratings,
 *   transitions);
 * - an agent step whose output `runs/<construct>/agent-output/<order>.json`
 *   exists is stored through the coordinator's step contract;
 * - an agent step whose output is missing gets an order,
 *   `runs/<construct>/orders/<order>.md` (brief, model, inputs, output path),
 *   for a session to hand to a subagent;
 * - a decision that belongs to a person is reported with its queue entry.
 *
 *   node services/pipeline/run.mjs <construct>                 run, print the report
 *   node services/pipeline/run.mjs <construct> --check <order> check an agent's output
 *
 * Steps are recognized by the content of stored files, not by command
 * history, so the phase-2 and phase-3 files count as done. The driver never
 * performs a person's transition and never fills in an agent's output.
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BRIEFS = path.join(root, 'services', 'pipeline', 'briefs');
/** Rework rounds per item before further remarks go to a person instead of the writer (run budget). */
export const MAX_REWORK_ROUNDS = 2;

/** Packets an agent reads blind: their provenance (`inputs`, `produced_by`) names the items and so the writers. */
export const BLIND_SCHEMAS = ['review-packet@1', 'translation-packet@1', 'translation-packet@2'];

/** What an agent may see of a blind packet: its ref, schema, status, provisional flag and content. */
export function blindView(file) {
  const { id, version, schema, status, provisional, content } = file;
  return { id, version, schema, status, provisional, content, note: 'Blind view: the packet\'s provenance is withheld from the agent; its ref is the one to name.' };
}
const LANGUAGE_NAMES = { he: 'Hebrew', ru: 'Russian' };

const ref = (f) => ({ id: f.id, version: f.version });
const key = (r) => `${r.id}@${r.version}`;
const sameRef = (a, b) => a && b && a.id === b.id && a.version === b.version;

/** Checks the model assignment: every role named, and roles that must differ do (dq-009). */
export function checkModels(models) {
  const problems = [];
  for (const [a, b] of models.distinct ?? []) {
    if (!models.roles[a] || !models.roles[b]) problems.push(`models.json: ${!models.roles[a] ? a : b} has no model`);
    else if (models.roles[a] === models.roles[b]) problems.push(`models.json: ${a} and ${b} must run on different models, both are ${models.roles[a]}`);
  }
  return problems;
}

/** Fills `{{KEY}}` placeholders; a placeholder left unfilled is an error. */
export function render(template, values) {
  const text = template.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in values ? String(values[k]) : m));
  const left = [...new Set([...text.matchAll(/\{\{([A-Z_]+)\}\}/g)].map((m) => m[1]))];
  if (left.length) throw new Error(`brief placeholders left unfilled: ${left.join(', ')}`);
  return text;
}

export async function drive(construct, { retrieval, runsDir = path.join(root, 'runs'), clock = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z'), queueFile = path.join(root, 'decisions', 'queue.yaml') } = {}) {
  const runDir = path.join(runsDir, construct);
  const dir = path.join(runDir, 'store');
  const outputPath = (name) => path.join(runDir, 'agent-output', `${name}.json`);
  const rel = (p) => path.relative(root, p);
  const storePath = (r) => rel(path.join(dir, 'files', `${r.id}@${r.version}.json`));
  const models = JSON.parse(fs.readFileSync(path.join(runDir, 'models.json'), 'utf8'));
  const modelProblems = checkModels(models);
  if (modelProblems.length) throw new Error(modelProblems.join('; '));
  const personas = JSON.parse(fs.readFileSync(path.join(runDir, 'briefs', 'personas.json'), 'utf8')).personas;
  const contentChecks = { 'construct-spec@1': citationCheck(retrieval), ...translationChecks };
  const base = { dir, clock, contentChecks, maxAttempts: 1 };
  const spec = createCoordinator({ ...base, definition: specPipeline });
  const items = createCoordinator({
    ...base, definition: itemPipeline,
    roles: { 'scale-ip-guard': rightsGuardRole({ retrieval, comparisonFile: path.join(root, 'corpus', 'comparison', 'comparison-set.json'), at: clock }) },
  });
  const questions = createCoordinator({ ...base, definition: questionPipeline });
  const store = items.store;
  const pipelines = { spec: [specPipeline, spec], item: [itemPipeline, items], question: [questionPipeline, questions] };

  const report = { construct, done: [], orders: [], waiting: [], held: [], notes: [] };
  const files = () => store.ids().map((id) => store.latest(id)).filter(Boolean);
  const all = (schema) => files().filter((f) => f.schema === schema);
  const codeDone = (name, k) => store.read('attempts').some((a) => a.step === `code:${name}` && a.key === k && a.ok);
  const codeStep = (name, k, fn) => {
    if (codeDone(name, k)) return false;
    const result = fn();
    store.append('attempts', { step: `code:${name}`, key: k, ok: true, at: clock() });
    report.done.push({ code: name, key: k, ...(result && typeof result === 'object' ? { result } : {}) });
    return true;
  };

  /**
   * An agent step: stored -> nothing; output file present -> stored through
   * the step contract; else an order. Returns the stored output ref or null.
   */
  const failed = new Set();
  /** The path an agent is given for a stored file: a blind view for a packet read blind, else the store file. */
  function agentPath(r) {
    const file = store.get(r.id, r.version);
    if (!BLIND_SCHEMAS.includes(file?.schema)) return storePath(r);
    const view = path.join(runDir, 'orders', 'views', `${key(r)}.json`);
    fs.mkdirSync(path.dirname(view), { recursive: true });
    fs.writeFileSync(view, `${JSON.stringify(blindView(file), null, 2)}\n`);
    return rel(view);
  }
  async function agentStep({ pipeline, step, inputs, name, brief, modelOf, values = {}, contentHint = '', fileId = name, fileVersion = 1 }) {
    const [definition, coordinator] = pipelines[pipeline];
    const s = definition.steps[step];
    const out = outputPath(name);
    if (failed.has(name)) return null;
    if (fs.existsSync(out)) {
      const c = createCoordinator({ ...base, definition, roles: { [s.role]: fileRole(out) } });
      const result = await c.runStep(step, inputs);
      if (result.ok) {
        const [stored] = result.outputs;
        const model = store.get(stored.id, stored.version).model;
        if (!result.reused) report.done.push({ step, stored: key(stored), model });
        if (model && model !== models.roles[modelOf]) report.notes.push(`${key(stored)}: written by ${model}, models.json assigns ${models.roles[modelOf]} to ${modelOf}`);
        return stored;
      }
      failed.add(name);
      report.held.push({ step, order: name, failure: result.failure.kind, cause: result.failure.cause });
      return null;
    }
    const produces = s.produces[0];
    const skeleton = {
      id: fileId, version: fileVersion, schema: produces.schema, produced_by: { role: s.role, skill: s.skill }, model: models.roles[modelOf],
      inputs, produced_at: '<UTC now, from `date -u +%FT%TZ`>', status: produces.status,
      provisional: inputs.some((r) => coordinator.file(r).provisional), content: contentHint || `<per schemas/${produces.schema}.json>`,
    };
    const orderDir = path.join(runDir, 'orders');
    fs.mkdirSync(orderDir, { recursive: true });
    const text = render(fs.readFileSync(path.join(BRIEFS, `${brief}.md`), 'utf8'), {
      CONSTRUCT: construct, MODEL: models.roles[modelOf], OUTPUT: rel(out), ORDER: name,
      SPEC_FILE: store.latest(`spec-${construct}`) ? storePath(ref(store.latest(`spec-${construct}`))) : '(no specification yet)',
      INPUT_FILES: inputs.map((r) => `- \`${agentPath(r)}\``).join('\n'), ...values,
    });
    const footer = [
      '', '## Output', '',
      `Write exactly one file, \`${rel(out)}\`, schema \`schemas/${produces.schema}.json\`. Envelope (copy it; \`inputs\` exactly as given):`, '',
      '```json', JSON.stringify(skeleton, null, 2), '```', '',
      `Check it with \`node services/pipeline/run.mjs ${construct} --check ${name}\`; it must print \`[]\`.`,
      'Do not edit any other file. Reply with a short summary and any escalation.',
    ].join('\n');
    fs.writeFileSync(path.join(orderDir, `${name}.md`), `${text.trimEnd()}\n${footer}\n`);
    fs.writeFileSync(path.join(orderDir, `${name}.json`), `${JSON.stringify({ pipeline, step, inputs, output: rel(out), model: models.roles[modelOf], role: modelOf }, null, 2)}\n`);
    report.orders.push({ order: name, step, role: modelOf, model: models.roles[modelOf], brief: rel(path.join(orderDir, `${name}.md`)) });
    return null;
  }

  function nextQueueId() {
    const text = fs.readFileSync(queueFile, 'utf8');
    const n = Math.max(0, ...[...text.matchAll(/^- id: dq-(\d+)/gm)].map((m) => Number(m[1])));
    return `dq-${String(n + 1).padStart(3, '0')}`;
  }
  function appendQueue(entry) {
    const q = (v) => JSON.stringify(v);
    const lines = [
      `- id: ${entry.id}`, `  kind: ${entry.kind}`, `  question: ${q(entry.question)}`, '  options:',
      ...entry.options.map((o) => `    - {id: ${o.id}, summary: ${q(o.summary)}, consequence: ${q(o.consequence)}}`),
      `  evidence: [${entry.evidence.join(', ')}]`,
      `  recommendation: {option: null, by: ${q('pipeline driver (code)')}, rationale: ${q(entry.rationale)}}`,
      `  affects: [${entry.affects.join(', ')}]`, `  owner: ${entry.owner}`, `  opened_at: ${clock().slice(0, 10)}`, '  status: waiting', '',
    ];
    fs.appendFileSync(queueFile, `\n${lines.join('\n')}`);
    report.notes.push(`queue entry ${entry.id} added to ${rel(queueFile)}`);
  }

  async function specPhase() {
    const specId = `spec-${construct}`;
    const unit = spec.unit(specId);
    if (!unit) {
      await agentStep({ pipeline: 'spec', step: 'specify-construct', inputs: [], name: `${specId}-v1`, brief: 'analyst', modelOf: 'analyst' });
      return null;
    }
    if (unit.status === 'approved') return ref(unit);
    const specRef = ref(unit);
    const ratings = [];
    for (const p of PANELISTS) {
      const stored = all('panel-rating@1').find((r) => sameRef(r.content.subject, specRef) && r.content.panelist === p);
      ratings.push(stored ? ref(stored) : await agentStep({ pipeline: 'spec', step: `rate-spec-${p}`, inputs: [specRef], name: `panel-${p}-${specId}-v${unit.version}`, brief: 'panel-spec', modelOf: `panel-${p}`, values: { PANELIST: p } }));
    }
    if (ratings.some((r) => !r)) return null;
    const decisionId = `panel-decision-${specId}-v${unit.version}`;
    const decision = store.get(decisionId, 1) ? { id: decisionId, version: 1 } : recordPanelDecision(spec, ratings, { id: decisionId, at: clock() });
    const outcome = spec.file(decision).content.outcome;
    if (outcome === 'approve') {
      const moved = spec.transition(specId, 'approved', { kind: 'role', name: 'methodologist-panel' }, { evidence: [decision], remarks: 'Provisional: panel of agents, not calibrated (binding, Panel calibration).' });
      if (!moved.ok) throw new Error(`approval refused: ${moved.refusal.detail}`);
      report.done.push({ code: 'approve-spec', key: key(moved.unit) });
      return ref(moved.unit);
    }
    if (outcome === 'revise' && unit.version < MAX_SPEC_ROUNDS) {
      await agentStep({ pipeline: 'spec', step: 'revise-construct', inputs: [specRef, decision], name: `${specId}-v${unit.version + 1}`, brief: 'analyst', modelOf: 'analyst' });
    } else {
      report.waiting.push({ on: 'person', what: `${key(specRef)}: panel outcome ${outcome}${outcome === 'revise' ? ` after ${MAX_SPEC_ROUNDS} rounds` : ''}; the specification goes to a person (methodologist-panel, Combining)` });
    }
    return null;
  }

  /** Writing, review rounds and rework. Returns true while anything upstream of translation is pending. */
  async function itemPhase(specRef) {
    let pending = false;
    const pools = [];
    for (const w of ['a', 'b']) {
      const stored = all('item-pool@1').find((p) => sameRef(p.content.construct_spec, specRef) && p.content.writer === `writer-${w}`);
      const pool = stored ? ref(stored) : await agentStep({ pipeline: 'item', step: `write-items-${w}`, inputs: [specRef], name: `pool-${construct}-writer-${w}`, brief: 'writer', modelOf: `writer-${w}`, values: { WRITER: `writer-${w}`, WRITER_LETTER: w } });
      if (!pool) { pending = true; continue; }
      const p = items.file(pool);
      if (p.content.items.some((i) => !items.unit(i.id))) { createItems(items, pool); report.done.push({ code: 'create-items', key: key(pool) }); }
      pools.push(pool);
    }
    if (pools.length < 2) return true;

    // Review rounds: round 1 from the pools, later rounds from item versions.
    const packetId = `packet-${construct}`;
    if (!store.latest(packetId)) { const r = buildReviewPacket(items, pools, { id: packetId, at: clock() }); report.done.push({ code: 'review-packet', key: key(r) }); }
    const needing = itemsNeedingReview(store, construct);
    if (needing.length) {
      const round = store.ids().filter((id) => id.startsWith(`${packetId}-r`)).length + 2;
      const r = buildRoundReviewPacket(items, needing, { id: `${packetId}-r${round}`, at: clock() });
      report.done.push({ code: 'review-packet', key: key(r), items: needing });
    }
    for (const packet of all('review-packet@1').filter((p) => p.id === packetId || p.id.startsWith(`${packetId}-r`))) {
      const pRef = ref(packet);
      const review = all('review@1').find((r) => sameRef(r.content.packet, pRef));
      const reviewRef = review ? ref(review) : await agentStep({ pipeline: 'item', step: 'review-items', inputs: [pRef], name: `review-${packet.id}-v${packet.version}`, brief: 'reviewer', modelOf: 'reviewer' });
      const rights = all('rights-check@1').find((r) => sameRef(r.content.packet, pRef));
      let rightsRef = rights ? ref(rights) : null;
      if (!rightsRef) {
        const result = await items.runStep('check-rights', [pRef]);
        if (!result.ok) throw new Error(`check-rights failed (${result.failure.kind}): ${result.failure.cause}`);
        [rightsRef] = result.outputs;
        report.done.push({ step: 'check-rights', stored: key(rightsRef) });
      }
      if (!reviewRef) { pending = true; continue; }
      codeStep('advance-reviewed', key(pRef), () => {
        const versions = new Set(reviewedVersions(store, packet));
        const ids = [...versions].map((v) => v.replace(/@\d+$/, '')).filter((id) => { const u = items.unit(id); return u.status === 'draft' && versions.has(key(u)); });
        const { moved, held } = advanceReviewed(items, ids, [reviewRef, rightsRef]);
        return { moved, held: held.map((h) => h.id) };
      });
    }

    // Rework: open remarks go back to their writer, at most MAX_REWORK_ROUNDS times per item.
    for (const id of store.ids()) {
      const u = store.latest(id);
      if (u?.schema !== 'item@1' || u.content.construct !== construct) continue;
      if ((u.content.rework_notes?.length ?? 0) >= MAX_REWORK_ROUNDS && openRemarks(store, id).length) {
        report.waiting.push({ on: 'person', what: `${id}: open remarks after ${MAX_REWORK_ROUNDS} rework rounds; the writer is not asked again (run budget)` });
      }
    }
    const capped = new Set(report.waiting.map((w) => w.what.split(':')[0]));
    const made = buildReworkPackets(items, { construct, at: clock(), skip: capped });
    for (const r of made) report.done.push({ code: 'rework-packet', key: key(r) });
    for (const packet of all('rework-packet@1').filter((p) => p.id.startsWith(`rework-${construct}-`))) {
      const pRef = ref(packet);
      const answer = all('item-rework@1').find((r) => sameRef(r.content.packet, pRef));
      const w = packet.content.writer.replace('writer-', '');
      const answerRef = answer ? ref(answer) : await agentStep({ pipeline: 'item', step: `rework-items-${w}`, inputs: [pRef], name: `${packet.id}-answer`, brief: 'rework', modelOf: packet.content.writer, values: { WRITER: packet.content.writer } });
      if (!answerRef) { pending = true; continue; }
      if (codeStep('apply-rework', key(answerRef), () => applyRework(items, answerRef))) pending = true;
    }
    if (itemsNeedingReview(store, construct).length) pending = true;
    return pending;
  }

  /** The questions besides the items. Returns true while anything upstream of translation is pending. */
  async function questionPhase(specRef) {
    const setId = `questions-${construct}`;
    const latest = store.latest(setId);
    const round1 = store.get(`tpacket-${construct}`, 1);
    const instruction = round1?.content.units.find((u) => u.id === 'instruction');
    const remarks = instruction ? sourceRemarks(store, 'instruction').filter((r) => r.text_en === instruction.text_en) : [];
    const values = {
      WRITER: QUESTION_WRITER,
      DRAFT_INSTRUCTION: instruction ? instruction.text_en : '(none: write it from the specification)',
      INSTRUCTION_REMARKS: remarks.length ? remarks.map((r) => `- ${r.text} (from \`${storePath(r.file)}\`)`).join('\n') : '- none',
    };
    if (!latest) {
      const setRef = await agentStep({ pipeline: 'question', step: 'write-questions', inputs: [specRef], name: `${setId}-v1`, brief: 'question-writer', modelOf: QUESTION_WRITER, fileId: setId, values: { ...values, ID_NOTE: `The file's id is \`${setId}\` (not the order name), version 1.` } });
      if (!setRef) return true;
    }
    const set = store.latest(setId);
    const setRef = ref(set);
    if (set.content.questions.some((q) => !sameRef(questions.unit(q.id)?.content.set, setRef))) {
      const changed = createQuestions(questions, setRef);
      report.done.push({ code: 'create-questions', key: key(setRef), changed });
    }
    const review = all('review@1').find((r) => sameRef(r.content.packet, setRef));
    const reviewRef = review ? ref(review) : await agentStep({ pipeline: 'question', step: 'review-questions', inputs: [setRef], name: `review-${setId}-v${set.version}`, brief: 'question-reviewer', modelOf: 'reviewer' });
    if (!reviewRef) return true;
    codeStep('advance-questions-reviewed', key(reviewRef), () => advanceQuestionsReviewed(questions, set.content.questions.map((q) => q.id), reviewRef));
    const returned = set.content.questions.filter((q) => questions.unit(q.id).status === 'draft');
    if (returned.length === 0) return false;
    if (set.version >= MAX_SPEC_ROUNDS) {
      report.waiting.push({ on: 'person', what: `${setId}@${set.version}: ${returned.map((q) => q.id).join(', ')} still returned after ${MAX_SPEC_ROUNDS} versions (run budget)` });
      return false;
    }
    await agentStep({ pipeline: 'question', step: 'revise-questions', inputs: [setRef, reviewRef], name: `${setId}-v${set.version + 1}`, brief: 'question-writer', modelOf: QUESTION_WRITER, fileId: setId, fileVersion: set.version + 1, values: { ...values, ID_NOTE: `The file's id is \`${setId}\` and its version is ${set.version + 1}: a new version of the set, answering the review \`${storePath(reviewRef)}\`.` } });
    return true;
  }

  /** TRAPD rounds after round 1: packet, T, R, the panel's A, apply, then the persona probe. */
  async function translationPhase(upstreamPending) {
    const tpacketId = `tpacket-${construct}`;
    const tpackets = all('translation-packet@1').concat(all('translation-packet@2')).filter((p) => p.id === tpacketId || p.id.startsWith(`${tpacketId}-r`));
    const inPacket = new Set(tpackets.flatMap((p) => p.inputs.map(key)));
    const waitingUnits = files().filter((u) => (u.schema === 'item@1' || u.schema === 'question@1') && u.content.construct === construct && u.status === 'reviewed' && !inPacket.has(key(u)));
    if (waitingUnits.length && !upstreamPending) {
      const round = tpackets.filter((p) => p.id.startsWith(`${tpacketId}-r`)).length + 2;
      const r = buildRoundTranslationPacket(items, {
        itemIds: waitingUnits.filter((u) => u.schema === 'item@1').map((u) => u.id),
        questionIds: waitingUnits.filter((u) => u.schema === 'question@1').map((u) => u.id),
        id: `${tpacketId}-r${round}`, at: clock(),
      });
      report.done.push({ code: 'translation-packet', key: key(r), units: waitingUnits.map((u) => u.id) });
      tpackets.push(store.get(r.id, r.version));
    } else if (waitingUnits.length) {
      report.notes.push(`${waitingUnits.length} reviewed units wait for the next translation round until review and rework settle`);
    }
    const round1Decisions = Object.fromEntries(LANGUAGES.map((l) => [l, all('translation-decision@1').find((d) => d.content.language === l && d.content.packet.id === tpacketId)]));
    for (const packet of tpackets) {
      const pRef = ref(packet);
      const decisions = [];
      for (const language of LANGUAGES) {
        const legacy = all('translation-decision@1').find((d) => sameRef(d.content.packet, pRef) && d.content.language === language);
        if (legacy) { decisions.push(ref(legacy)); continue; }
        const context = round1Decisions[language] ? `\`${storePath(round1Decisions[language])}\` (round 1, the panel's choices: keep its terms, anchors and not-needed wording)` : 'none';
        const lv = { LANGUAGE: language, LANGUAGE_NAME: LANGUAGE_NAMES[language], CONTEXT_DECISION: context, PACKET_FILE: agentPath(pRef) };
        const translations = {};
        for (const t of TRANSLATORS) {
          const stored = all('translation@1').find((f) => sameRef(f.content.packet, pRef) && f.content.language === language && f.content.translator === `translator-${t}`);
          translations[t] = stored ? ref(stored) : await agentStep({ pipeline: 'item', step: `translate-${language}-${t}`, inputs: [pRef], name: `translation-${language}-${t}-${packet.id}`, brief: 'translator', modelOf: `translator-${t}`, values: { ...lv, TRANSLATOR: `translator-${t}` } });
        }
        if (!translations.a || !translations.b) continue;
        const rec = all('reconciliation@1').find((f) => sameRef(f.content.translations.a, translations.a) && sameRef(f.content.translations.b, translations.b));
        const recRef = rec ? ref(rec) : await agentStep({ pipeline: 'item', step: `reconcile-${language}`, inputs: [translations.a, translations.b, pRef], name: `reconciliation-${language}-${packet.id}`, brief: 'reconciler', modelOf: 'reconciler', values: lv });
        if (!recRef) continue;
        const ratings = [];
        for (const p of TRANSLATION_PANELISTS) {
          const stored = all('translation-rating@1').find((f) => sameRef(f.content.reconciliation, recRef) && f.content.panelist === p);
          ratings.push(stored ? ref(stored) : await agentStep({ pipeline: 'item', step: `rate-translation-${language}-${p}`, inputs: [recRef, translations.a, translations.b, pRef], name: `rating-${language}-${p}-${packet.id}`, brief: 'panelist-translation', modelOf: `panel-${p}`, values: { ...lv, PANELIST: p } }));
        }
        if (ratings.some((r) => !r)) continue;
        const decisionId = `translation-decision-${packet.id}-${language}`;
        let decision = store.get(decisionId, 1) ? { id: decisionId, version: 1 } : null;
        if (!decision) {
          const probe = (await import('./panel-translation.mjs')).combineTranslationRatings(ratings.map((r) => items.file(r)), {
            reconciliation: items.file(recRef), translations: { a: items.file(translations.a), b: items.file(translations.b) }, packet,
          });
          let queueEntry = null;
          if (probe.split.length) {
            queueEntry = nextQueueId();
            appendQueue({
              id: queueEntry, kind: 'choose', owner: 'bilingual experts; owner',
              question: `The ${LANGUAGE_NAMES[language]} panel split on ${probe.split.length} unit(s) of ${packet.id} (${probe.split.map((s) => s.unit).join(', ')}): choose the version for each (binding, Decisions and owners: choose a translation; methodologist-panel, Combining: a split goes to a person). The units' items and questions wait in reviewed.`,
              options: [{ id: 'choose', summary: 'Choose a version per split unit', consequence: 'A person decision file moves the waiting units to translated' }],
              evidence: [storePath(recRef), ...ratings.map(storePath)],
              rationale: 'No provisional choice: the panel skill sends a split to a person (ADR-002, open question 3).',
              affects: [packet.id],
            });
          }
          decision = recordTranslationDecision(items, ratings, { id: decisionId, at: clock(), queueEntry });
          report.done.push({ code: 'combine-translation-ratings', key: key(decision), decided: probe.units.length, split: probe.split.length, queue: queueEntry });
        }
        decisions.push(decision);
      }
      if (decisions.length < LANGUAGES.length) continue;
      const unitIds = packet.inputs.map((r) => r.id);
      codeStep('apply-translations', `${key(pRef)}|${decisions.map(key).join(',')}`, () => {
        const itemIds = unitIds.filter((id) => store.latest(id).schema === 'item@1' && store.latest(id).status === 'reviewed');
        const questionIds = unitIds.filter((id) => store.latest(id).schema === 'question@1' && store.latest(id).status === 'reviewed');
        const a = applyTranslations(items, itemIds, decisions);
        const b = applyQuestionTranslations(questions, questionIds, decisions);
        return { moved: [...a.moved, ...b.moved], held: [...a.held, ...b.held].map((h) => `${h.id}: ${h.reason}`) };
      });
      for (const id of unitIds) {
        const u = store.latest(id);
        if (u.status === 'reviewed' && inPacket.has(key(u))) report.waiting.push({ on: 'person', what: `${id}: translation split in the panel; see the queue entry of ${decisions.map((d) => d.id).join(', ')}` });
      }
      // The persona probe (P, simulated) on the panel's choice, round 2 onward.
      for (const decisionRef of decisions) {
        const d = items.file(decisionRef);
        if (d.schema !== 'translation-decision@2') continue;
        for (const persona of personas.filter((p) => p.language === d.content.language)) {
          const stored = all('persona-report@1').find((f) => sameRef(f.content.decision, decisionRef) && f.content.persona.id === persona.persona);
          if (stored) continue;
          await agentStep({ pipeline: 'item', step: `probe-${d.content.language}-${persona.persona}`, inputs: [decisionRef, pRef], name: `personas-${d.content.language}-${persona.persona}-${packet.id}`, brief: 'persona', modelOf: 'persona', values: { LANGUAGE: d.content.language, LANGUAGE_NAME: LANGUAGE_NAMES[d.content.language], PERSONA: persona.persona, FORMS: persona.forms_read, PERSONA_DESCRIPTION: persona.description, DECISION_FILE: storePath(decisionRef), PACKET_FILE: storePath(pRef) } });
        }
      }
    }
  }

  // Passes until one makes no progress: a code step's result can make the
  // next step ready (a rework applied -> a review packet to build).
  for (let pass = 1; pass <= 20; pass++) {
    const before = report.done.length;
    Object.assign(report, { orders: [], waiting: [], held: [], notes: [] });
    const specRef = await specPhase();
    if (specRef) {
      const itemsPending = await itemPhase(specRef);
      const questionsPending = await questionPhase(specRef);
      await translationPhase(itemsPending || questionsPending);
    }
    report.passes = pass;
    if (report.done.length === before) break;
  }

  const units = files().filter((u) => (u.schema === 'item@1' || u.schema === 'question@1') && u.content.construct === construct);
  report.status = {};
  for (const u of units) {
    const k = `${u.schema === 'item@1' ? 'items' : 'questions'}.${u.status}`;
    report.status[k] = (report.status[k] ?? 0) + 1;
  }
  report.status.provisional = units.every((u) => u.provisional);
  return report;
}

/** `--check <order>`: what the coordinator will check on the order's output, without storing it. */
export function checkOrder(construct, name, { retrieval, runsDir = path.join(root, 'runs') }) {
  const runDir = path.join(runsDir, construct);
  const order = JSON.parse(fs.readFileSync(path.join(runDir, 'orders', `${name}.json`), 'utf8'));
  const definition = { spec: specPipeline, item: itemPipeline, question: questionPipeline }[order.pipeline];
  const c = createCoordinator({ dir: path.join(runDir, 'store'), definition, contentChecks: { 'construct-spec@1': citationCheck(retrieval), ...translationChecks } });
  const out = path.join(root, order.output);
  if (!fs.existsSync(out)) return [`${order.output}: no such file`];
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(out, 'utf8'));
  } catch (error) {
    return [`${order.output}: not JSON: ${error.message}`];
  }
  return c.checkStep(order.step, order.inputs, Array.isArray(parsed) ? parsed : [parsed]);
}

export { blindId };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [construct, flag, name] = process.argv.slice(2);
  if (!construct) {
    console.error('usage: run.mjs <construct> [--check <order>]');
    process.exit(2);
  }
  try {
    const retrieval = await connectRetrieval({ dir: path.join(root, 'corpus') });
    if (flag === '--check') console.log(JSON.stringify(checkOrder(construct, name, { retrieval }), null, 2));
    else console.log(JSON.stringify(await drive(construct, { retrieval }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
