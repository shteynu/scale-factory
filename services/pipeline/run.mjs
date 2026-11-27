import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connectRetrieval } from '../retrieval/interface.mjs';
import { createCoordinator } from './coordinator.mjs';
import { citationCheck } from './citations.mjs';
import { acceptDecision, decisionMark, decisionRecord, loadDecisionLog, loadQueue, provisionalAuthority, supersedeProblem } from './decisions.mjs';
import { fileRole } from './file-roles.mjs';
import { advanceReviewed, blindId, buildReviewPacket, createItems, itemPipeline, reviewVerdicts, TRANSLATION_PANELISTS, whyNotReviewed } from './item-pipeline.mjs';
import { combineTranslationRatings, recordTranslationChoice, recordTranslationDecision } from './panel-translation.mjs';
import { advanceQuestionsReviewed, applyQuestionTranslations, buildQuestionReworkPacket, carriedQuestionRemarks, createQuestions, optionKey, QUESTION_WRITER, questionPipeline, questionReworkRounds } from './questions.mjs';
import { applyRework, buildReworkPackets, buildRoundReviewPacket, carriedDecisions, itemsNeedingReview, openRemarks, packetChecks, remarkIndex, reviewedVersions, sourceRemarks } from './rework.mjs';
import { rightsGuardRole } from './rights-guard.mjs';
import { combineRatings, MAX_SPEC_ROUNDS, PANELISTS, recordPanelDecision, specPipeline } from './spec-pipeline.mjs';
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
 *   for a session to hand to a subagent on the order's model and effort
 *   (`<order>.json`);
 * - a decision that belongs to a person is reported with its queue entry;
 *   once the queue entry is decided in the decision log (or, where the
 *   binding allows, names a provisional choice), the driver applies it
 *   (ADR-004) and reports it under `decisions`, a delegated decision marked.
 *
 *   node services/pipeline/run.mjs <construct>                 run, print the report
 *   node services/pipeline/run.mjs <construct> --check <order> check an agent's output
 *
 * Steps are recognized by the content of stored files, not by command
 * history, so the phase-2 and phase-3 files count as done. The driver never
 * fills in an agent's output, and performs a person's transition only on that
 * person's decided answer in the log, in that person's name (ADR-004).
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

/**
 * How an agent's parsed output departs from its order: exactly one file, with
 * the order's id, version and model. A file that is not an object is left to
 * the step contract, which reports its cause. Shared by the driver and
 * `--check`, so an agent's check passes only what the driver stores.
 */
export function orderBinding(parsed, { id, version, model }) {
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const first = list[0];
  const isFile = first !== null && typeof first === 'object' && !Array.isArray(first);
  return [
    ...(list.length !== 1 ? [`an order takes exactly one file, the output holds ${list.length}`] : []),
    ...(isFile && id !== undefined && (first.id !== id || first.version !== version) ? [`the order asks for ${id}@${version}, the file is ${first.id}@${first.version}`] : []),
    ...(isFile && first.model !== model ? [`the order assigns ${model}, the file says ${first.model}`] : []),
  ];
}

/** The client's effort levels, lowest first (the kit's session-management client profile). */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];

/** A role's effort: its value in models.json, or `inherited` (the handing session's own) when the file sets none. */
export const effortOf = (models, role) => (models.effort && Object.hasOwn(models.effort, role) ? models.effort[role] : 'inherited');

/**
 * Checks the model assignment: every role named, and roles that must differ
 * do (dq-009). When `effort` is set, every role has a known level, and in
 * each `effort_not_below` pair [a, b] the first runs at no lower effort than
 * the second: work that judges or feeds other work is not done with less
 * effort than that work (kit, session-management `Choosing the worker`).
 * Without `effort` every role is `inherited` and no pair is checked.
 */
export function checkModels(models) {
  const problems = [];
  for (const [a, b] of models.distinct ?? []) {
    if (!models.roles[a] || !models.roles[b]) problems.push(`models.json: ${!models.roles[a] ? a : b} has no model`);
    else if (models.roles[a] === models.roles[b]) problems.push(`models.json: ${a} and ${b} must run on different models, both are ${models.roles[a]}`);
  }
  if (models.effort === undefined || models.effort === null) {
    if (models.effort_not_below?.length) problems.push('models.json: effort_not_below is set but effort is not');
    return problems;
  }
  if (typeof models.effort !== 'object' || Array.isArray(models.effort)) {
    problems.push('models.json: effort must be an object from role to level');
    return problems;
  }
  const has = (role) => Object.hasOwn(models.effort, role);
  for (const role of Object.keys(models.roles)) {
    if (!has(role)) problems.push(`models.json: ${role} has no effort`);
  }
  for (const [role, level] of Object.entries(models.effort)) {
    if (!Object.hasOwn(models.roles, role)) problems.push(`models.json: effort names ${role}, which has no model`);
    if (!EFFORTS.includes(level)) problems.push(`models.json: ${role} has effort ${JSON.stringify(level)}, not one of ${EFFORTS.join(', ')}`);
  }
  for (const pair of models.effort_not_below ?? []) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair.some((r) => typeof r !== 'string')) {
      problems.push(`models.json: effort_not_below pair ${JSON.stringify(pair)} is not [role, role]`);
      continue;
    }
    const [a, b] = pair;
    if (!has(a) || !has(b)) { problems.push(`models.json: effort_not_below names ${!has(a) ? a : b}, which has no effort`); continue; }
    const [ra, rb] = [EFFORTS.indexOf(models.effort[a]), EFFORTS.indexOf(models.effort[b])];
    if (ra >= 0 && rb >= 0 && ra < rb) problems.push(`models.json: ${a} runs at ${models.effort[a]}, below ${b} at ${models.effort[b]}`);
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

export async function drive(construct, { retrieval, runsDir = path.join(root, 'runs'), clock = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z'), queueFile = path.join(root, 'decisions', 'queue.yaml'), logFile = path.join(path.dirname(queueFile), 'log.yaml') } = {}) {
  const runDir = path.join(runsDir, construct);
  const dir = path.join(runDir, 'store');
  const outputPath = (name) => path.join(runDir, 'agent-output', `${name}.json`);
  const rel = (p) => path.relative(root, p);
  const storePath = (r) => rel(path.join(dir, 'files', `${r.id}@${r.version}.json`));
  const models = JSON.parse(fs.readFileSync(path.join(runDir, 'models.json'), 'utf8'));
  const modelProblems = checkModels(models);
  if (modelProblems.length) throw new Error(modelProblems.join('; '));
  const personas = JSON.parse(fs.readFileSync(path.join(runDir, 'briefs', 'personas.json'), 'utf8')).personas;
  const contentChecks = { 'construct-spec@1': citationCheck(retrieval), ...translationChecks, ...packetChecks };
  // The decision log and queue (ADR-004): a person's decided answer, or a provisional choice the binding allows, is applied.
  // An entry it cannot read is held, not the whole run (decisions.mjs, strict: false).
  const log = loadDecisionLog(logFile, { strict: false });
  const queueMap = () => loadQueue(queueFile);
  const base = { dir, clock, contentChecks, maxAttempts: 1, decisions: log, queue: queueMap };
  const spec = createCoordinator({ ...base, definition: specPipeline });
  const items = createCoordinator({
    ...base, definition: itemPipeline,
    roles: { 'scale-ip-guard': rightsGuardRole({ retrieval, comparisonFile: path.join(root, 'corpus', 'comparison', 'comparison-set.json'), at: clock }) },
  });
  const questions = createCoordinator({ ...base, definition: questionPipeline });
  const store = items.store;
  const pipelines = { spec: [specPipeline, spec], item: [itemPipeline, items], question: [questionPipeline, questions] };

  const report = { construct, done: [], orders: [], waiting: [], decisions: [], held: [], notes: [], escalations: [] };
  const hold = (entry) => { if (!report.held.some((h) => JSON.stringify(h) === JSON.stringify(entry))) report.held.push(entry); };
  /** A person's decision the driver applied this run, with its log id and delegation (never shown as the owner's own). */
  const decide = (d, applied, extra = {}) => {
    const line = {
      queue: d.queue, decision: d.id, decided_by: d.decided_by, delegated_under: d.delegated_under ?? null, option: d.option,
      ...(d.provisional ? { provisional: true } : {}), ...(d.audit ? { audit: d.audit } : {}), ...extra, applied,
    };
    if (!report.decisions.some((x) => JSON.stringify(x) === JSON.stringify(line))) report.decisions.push(line);
  };
  const entryByKey = (k) => [...queueMap().values()].find((e) => e.driver_key === k);
  /** A queue entry that is decided but whose decision is not accepted, or that names a provisional choice where none is allowed: held, never applied. */
  const notApplied = (entry, acc, what) => {
    if (entry.provisional_choice) hold({ step: 'person-decision', queue: entry.id, failure: 'provisional_not_allowed', cause: `${entry.id} names the provisional choice ${entry.provisional_choice}; ${what} (binding, Decisions and owners): only a decided answer is applied` });
    if (entry.status === 'decided') hold({ step: 'person-decision', queue: entry.id, failure: 'decision_not_accepted', cause: acc.reason });
  };
  // Items a person's decision takes out of rework (ADR-004: a rework cap decided drop or accept, a rights drop); the
  // dropped ones also out of translation: a dropped item is never moved or packeted again.
  const settled = new Set();
  const dropped = new Set();
  const files = () => store.ids().map((id) => store.latest(id)).filter(Boolean);
  const all = (schema) => files().filter((f) => f.schema === schema);
  const codeDone = (name, k) => store.read('attempts').some((a) => a.step === `code:${name}` && a.key === k && a.ok);
  const codeStep = (name, k, fn) => {
    if (codeDone(name, k)) return false;
    const result = fn();
    store.append('attempts', { step: `code:${name}`, key: k, ok: true, ...(result && typeof result === 'object' ? { result } : {}), at: clock() });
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
      // The order fixes the file's id, version and model; a file that names others is held, not stored.
      let given = null;
      try { given = JSON.parse(fs.readFileSync(out, 'utf8')); } catch { /* the step contract reports it */ }
      const list = Array.isArray(given) ? given : [given];
      const wrong = given === null ? [] : orderBinding(given, { id: fileId, version: fileVersion, model: models.roles[modelOf] })
        .map((w) => w.replace(/^the order assigns (\S+),/, `the order assigns $1 to ${modelOf},`));
      const c = createCoordinator({ ...base, definition, roles: { [s.role]: fileRole(out) } });
      // Checked once the file meets its step contract, so that a broken file reports the contract's cause.
      if (wrong.length && (list.length !== 1 || c.checkStep(step, inputs, list).length === 0)) {
        failed.add(name);
        const cause = wrong.join('; ');
        // Logged once per cause: a held file met again on the next run is the same attempt.
        if (!store.read('attempts').some((a) => a.step === step && a.key === name && a.kind === 'not_the_order' && a.cause === cause)) {
          store.append('attempts', { step, key: name, ok: false, kind: 'not_the_order', cause, at: clock() });
        }
        hold({ step, order: name, failure: 'not_the_order', cause });
        return null;
      }
      const result = await c.runStep(step, inputs);
      if (result.ok) {
        const [stored] = result.outputs;
        const model = store.get(stored.id, stored.version).model;
        if (!result.reused) report.done.push({ step, stored: key(stored), model });
        return stored;
      }
      failed.add(name);
      hold({ step, order: name, failure: result.failure.kind, cause: result.failure.cause });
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
    fs.writeFileSync(path.join(orderDir, `${name}.json`), `${JSON.stringify({ pipeline, step, inputs, output: rel(out), file: { id: fileId, version: fileVersion }, model: models.roles[modelOf], effort: effortOf(models, modelOf), role: modelOf }, null, 2)}\n`);
    report.orders.push({ order: name, step, role: modelOf, model: models.roles[modelOf], effort: effortOf(models, modelOf), brief: rel(path.join(orderDir, `${name}.md`)) });
    return null;
  }

  function nextQueueId(text) {
    const n = Math.max(0, ...[...text.matchAll(/^- id: dq-(\d+)/gm)].map((m) => Number(m[1])));
    return `dq-${String(n + 1).padStart(3, '0')}`;
  }
  /**
   * The queue entry the driver keeps for `driverKey` (a decision file or a
   * unit and the reason it waits): found by its `driver_key`, else appended.
   * Returns its id. Idempotent across runs and interruptions.
   */
  function ensureQueue(driverKey, entry) {
    const text = fs.readFileSync(queueFile, 'utf8');
    const q = (v) => JSON.stringify(v);
    const found = text.split(/^(?=- id: )/m).find((block) => block.includes(`\n  driver_key: ${q(driverKey)}\n`));
    if (found) return found.match(/^- id: (dq-\d+)/)[1];
    const id = nextQueueId(text);
    const lines = [
      `- id: ${id}`, `  kind: ${entry.kind}`, `  question: ${q(entry.question)}`, '  options:',
      ...entry.options.map((o) => `    - {id: ${o.id}, summary: ${q(o.summary)}, consequence: ${q(o.consequence)}}`),
      `  evidence: [${entry.evidence.join(', ')}]`,
      `  recommendation: {option: ${entry.recommendation ?? null}, by: ${q('pipeline driver (code)')}, rationale: ${q(entry.rationale)}}`,
      `  provisional_choice: ${entry.provisional ? q(entry.provisional) : null}`,
      `  affects: [${entry.affects.join(', ')}]`, `  owner: ${entry.owner}`, `  opened_at: ${clock().slice(0, 10)}`, '  status: waiting',
      `  driver_key: ${q(driverKey)}`, '',
    ];
    fs.appendFileSync(queueFile, `\n${lines.join('\n')}`);
    report.notes.push(`queue entry ${id} added to ${rel(queueFile)}`);
    return id;
  }

  const queueText = () => fs.readFileSync(queueFile, 'utf8');
  /** An item a rework packet carries to its writer, with no answer stored yet: its rework order is pending. */
  const withWriter = (u) => [...all('rework-packet@1'), ...all('rework-packet@2')].some((p) => p.content.items.some((i) => i.id === u.id && i.version === u.version)
    && !all('item-rework@1').some((r) => sameRef(r.content.packet, ref(p))));
  const named = (text, id) => new RegExp(`(^|[^\\w-])${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\w-]|$)`).test(text);
  /** The queue entry about an item's rights: a rights question whose `affects` lists the item (else none). */
  const rightsEntryNaming = (id) => [...queueMap().values()]
    .find((e) => /rights question/i.test(e.question ?? '') && String(e.affects ?? '').replace(/^\[|\]$/g, '').split(',').map((x) => x.trim()).includes(id))?.id;

  /** Why a draft item's current version did not move to reviewed, from the packets that reviewed it (null when none says). */
  function draftReason(u, now = files()) {
    const of = (schema) => now.filter((f) => f.schema === schema);
    const packets = of('review-packet@1').filter((p) => reviewedVersions(store, p).includes(key(u)));
    const rated = [...of('review@1'), ...of('rights-check@1')];
    const evidence = packets.flatMap((p) => rated.filter((f) => sameRef(f.content.packet, ref(p))));
    if (!packets.length || evidence.length < 2 * packets.length) return null;
    const reason = whyNotReviewed(u, evidence);
    return reason ? { reason, evidence, packets } : null;
  }

  /**
   * The rights question of an item, along its chain of queue entries (ADR-004): the entry about rights that
   * names it (else `<id>|rights`), then `<id>|rights|2`, ... An accepted rewrite (`paraphrase`, or the driver's own
   * `rework`) carried for an earlier version moves on to the next entry; one carried for this version is pending.
   */
  const REWRITE = ['paraphrase', 'rework'];
  const INDEPENDENT = ['independent', 'keep'];
  function rightsState(u) {
    const carried = carriedDecisions(store);
    const keyOf = (k) => (k === 1 ? `${u.id}|rights` : `${u.id}|rights|${k}`);
    for (let k = 1; k < 100; k++) {
      const entry = k === 1 ? (queueMap().get(rightsEntryNaming(u.id)) ?? entryByKey(keyOf(1))) : entryByKey(keyOf(k));
      if (!entry) return { next: keyOf(k) };
      const acc = acceptDecision(entry, log);
      if (!acc.ok) { notApplied(entry, acc, 'rights questions are the owner\'s, with no provisional choice'); return { waiting: entry.id }; }
      // A delegated answer may only keep the item out (review of dq-027, B2): clearing it is the owner's own decision.
      if (INDEPENDENT.includes(acc.option) && acc.delegated_under) {
        hold({ step: 'person-decision', queue: entry.id, failure: 'delegated_rights_clearance', cause: `${decisionMark(acc)} decides ${acc.option} on a rights question; only the owner's own decision (decided_by: owner) clears an item, a delegated answer may only rewrite or drop it` });
        return { waiting: entry.id };
      }
      if (INDEPENDENT.includes(acc.option)) return { independent: acc };
      if (acc.option === 'drop') return { drop: acc };
      if (!REWRITE.includes(acc.option)) { hold({ step: 'person-decision', queue: entry.id, failure: 'unknown_option', cause: `${acc.id} decides ${acc.option}; no transition applies it to a rights question` }); return { waiting: entry.id }; }
      const c = acc.lineage.map((dl) => carried.get(`${dl}|${u.id}`)).find(Boolean);
      if (!c) return { rewrite: acc };
      if (c.version === u.version) return { pending: acc };
    }
    throw new Error(`${u.id}: rights entries do not end`);
  }

  /**
   * The rework cap of an item, along its chain of queue entries (ADR-004): `<id>|rework-cap`, then
   * `<id>|rework-cap|2`, ... Each accepted `rework` gives one more round, counted by the rounds actually given: a
   * rework packet that carried the decision (or one it supersedes), answered or not (review of dq-027, I5).
   * `drop` and `accept` end it.
   */
  const capKey = (id, k) => (k === 1 ? `${id}|rework-cap` : `${id}|rework-cap|${k}`);
  function reworkCapState(id) {
    const carried = carriedDecisions(store);
    const answers = all('item-rework@1');
    const reworks = [];
    for (let k = 1; k < 100; k++) {
      const entry = entryByKey(capKey(id, k));
      if (!entry) return { reworks, next: capKey(id, k) };
      const acc = acceptDecision(entry, log);
      if (!acc.ok) { notApplied(entry, acc, 'a rework cap is the owner\'s'); return { reworks, waiting: entry.id }; }
      if (acc.option === 'rework') {
        const packet = acc.lineage.map((dl) => carried.get(`${dl}|${id}`)).find(Boolean)?.packet ?? null;
        reworks.push({ d: acc, packet, answered: Boolean(packet && answers.some((r) => sameRef(r.content.packet, packet))) });
        continue;
      }
      if (['drop', 'accept'].includes(acc.option)) return { reworks, final: acc };
      hold({ step: 'person-decision', queue: entry.id, failure: 'unknown_option', cause: `${acc.id} decides ${acc.option}; a rework cap takes drop, rework or accept` });
      return { reworks, waiting: entry.id };
    }
    throw new Error(`${id}: rework-cap entries do not end`);
  }

  async function specPhase() {
    const specId = `spec-${construct}`;
    const unit = spec.unit(specId);
    if (!unit) {
      await agentStep({ pipeline: 'spec', step: 'specify-construct', inputs: [], name: `${specId}-v1`, brief: 'analyst', modelOf: 'analyst', fileId: specId, fileVersion: 1 });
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
    let decision = store.get(decisionId, 1) ? { id: decisionId, version: 1 } : null;
    if (!decision) {
      const { outcome } = combineRatings(ratings.map((r) => spec.file(r)));
      const queueEntry = ['split', 'reject'].includes(outcome) ? ensureQueue(decisionId, {
        kind: 'choose', owner: 'owner; human methodologist',
        question: `The methodologist panel's outcome on ${key(specRef)} is ${outcome}: decide whether the specification is approved, revised or dropped (methodologist-panel, Combining: a ${outcome} goes to a person).`,
        options: [{ id: 'approve', summary: 'Approve the specification', consequence: 'Writing starts from it' }, { id: 'revise', summary: 'Send it back to the analyst', consequence: 'A new version and a panel round' }, { id: 'drop', summary: 'Drop the construct', consequence: 'The run stops' }],
        evidence: ratings.map(storePath), rationale: 'No provisional choice: the panel did not agree.', affects: [specId],
      }) : null;
      // An approval or a request for changes is provisional too: the human methodologist confirms it at calibration.
      // Written before the decision is stored, so that an interrupted run finds its entry again (driver_key); a revise
      // at the round cap gets the run-budget entry below instead, which asks the person what follows.
      const atCap = outcome === 'revise' && unit.version >= MAX_SPEC_ROUNDS;
      const confirm = queueEntry ?? (atCap ? null : ensureQueue(decisionId, {
        kind: 'approve', owner: 'human methodologist (panel calibration); owner',
        question: `The methodologist panel (three agents, provisional) decided ${outcome} on ${key(specRef)}. Confirm the outcome (binding, Panel calibration).`,
        options: [{ id: 'confirm', summary: 'Confirm the outcome', consequence: 'It stands as decided' }, { id: 'overrule', summary: 'Overrule it', consequence: 'The specification is revised or approved as the person decides' }],
        evidence: [storePath({ id: decisionId, version: 1 }), ...ratings.map(storePath)], rationale: 'Every panel decision is recorded in the queue (methodologist-panel, Provisional by construction).', affects: [specId],
      }));
      decision = recordPanelDecision(spec, ratings, { id: decisionId, at: clock(), queueEntry });
      report.done.push({ code: 'panel-decision', key: key(decision), outcome, queue: confirm });
    }
    const outcome = spec.file(decision).content.outcome;
    if (outcome === 'approve') {
      const moved = spec.transition(specId, 'approved', { kind: 'role', name: 'methodologist-panel' }, { evidence: [decision], remarks: 'Provisional: panel of agents, not calibrated (binding, Panel calibration).' });
      if (!moved.ok) throw new Error(`approval refused: ${moved.refusal.detail}`);
      report.done.push({ code: 'approve-spec', key: key(moved.unit) });
      return ref(moved.unit);
    }
    if (outcome === 'revise' && unit.version < MAX_SPEC_ROUNDS) {
      await agentStep({ pipeline: 'spec', step: 'revise-construct', inputs: [specRef, decision], name: `${specId}-v${unit.version + 1}`, brief: 'analyst', modelOf: 'analyst', fileId: specId, fileVersion: unit.version + 1 });
    } else {
      const queue = spec.file(decision).content.queue_entry ?? ensureQueue(`${key(specRef)}|spec-rounds`, {
        kind: 'choose', owner: 'owner; human methodologist',
        question: `${key(specRef)} still needs revision after ${MAX_SPEC_ROUNDS} panel rounds (run budget): approve it as it stands, revise it once more, or drop the construct.`,
        options: [{ id: 'approve', summary: 'Approve as it stands', consequence: 'Writing starts from it' }, { id: 'revise', summary: 'One more round', consequence: 'The run budget is raised for it' }, { id: 'drop', summary: 'Drop the construct', consequence: 'The run stops' }],
        evidence: [storePath(decision)], rationale: 'The run budget is spent; the next step is a person\'s.', affects: [specId],
      });
      report.waiting.push({ on: 'person', queue, what: `${key(specRef)}: panel outcome ${outcome}${outcome === 'revise' ? ` after ${MAX_SPEC_ROUNDS} rounds` : ''}; the specification goes to a person (methodologist-panel, Combining)` });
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
        if (!result.ok) { hold({ step: 'check-rights', packet: key(pRef), failure: result.failure.kind, cause: result.failure.cause }); pending = true; continue; }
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

    // A person's decision on a rights question (ADR-004): independent -> reviewed, by the person; a rewrite -> its writer.
    const person = new Map();
    const needingNow = new Set(itemsNeedingReview(store, construct));
    const now = files();
    for (const u of now.filter((f) => f.schema === 'item@1' && f.content.construct === construct && f.status === 'draft' && !needingNow.has(f.id))) {
      const why = draftReason(u, now);
      if (!why || !/rights|resemblance/.test(why.reason) || /did not accept/.test(why.reason)) continue;
      const state = rightsState(u);
      if (state.independent) {
        const d = state.independent;
        const evidenceRefs = why.evidence.map(ref);
        // Its report line is built from the stored step below, so that every later run shows it too.
        codeStep('apply-rights-decision', `${key(u)}|${d.id}`, () => {
          const { moved, held } = advanceReviewed(items, [u.id], evidenceRefs, { decision: d });
          return { decision: decisionRecord(d), item: key(u), moved, held: held.map((h) => `${h.id}: ${h.reason}`) };
        });
      } else if (state.rewrite || state.pending) {
        const d = state.rewrite ?? state.pending;
        const packet = why.packets.at(-1);
        const rights = why.evidence.find((f) => f.schema === 'rights-check@1' && sameRef(f.content.packet, ref(packet)));
        person.set(u.id, {
          decision: { ...decisionRecord(d), basis: d.basis }, lineage: d.lineage,
          remarks: [{ from: 'rights', file: ref(rights), unit: blindId(packet.id, u.id), text: `${why.reason}. ${d.queue} decided ${d.option} in ${decisionMark(d)}: ${d.basis ?? '(no basis given)'}` }],
        });
        decide(d, `${u.id}: sent to ${u.content.writer} for a rewrite, then review and the rights check again`);
      } else if (state.drop) {
        settled.add(u.id);
        dropped.add(u.id);
        decide(state.drop, `${u.id}: dropped; it stays in draft and is not reworked, reviewed again or translated`);
      }
    }

    // Rework: open remarks go back to their writer, at most MAX_REWORK_ROUNDS times per item, one more per accepted
    // `rework` decision on its cap entries (ADR-004).
    const roundPending = new Set();
    for (const id of store.ids()) {
      const u = store.latest(id);
      if (u?.schema !== 'item@1' || u.content.construct !== construct) continue;
      const cap = reworkCapState(id);
      const rounds = u.content.rework_notes?.length ?? 0;
      cap.reworks.forEach((r, n) => {
        if (r.packet) decide(r.d, `${id}: one more rework round (${n + 1} of ${cap.reworks.length} given by decision) in ${key(r.packet)}; ${r.answered ? 'answered by its writer' : 'waiting for the writer\'s answer'}`);
      });
      if (cap.final) {
        settled.add(id);
        const d = cap.final;
        if (d.option === 'drop') { dropped.add(id); decide(d, `${id}: dropped; it stays ${u.status} and is not reworked, reviewed again or translated`); }
        else if (u.status === 'draft') decide(d, `${id}: accept is not built for a draft item (no person transition overrides a content review return; ADR-004, open questions); it stays in draft and is not reworked`, { not_built: true });
        else decide(d, `${id}: accepted as it stands; it stays ${u.status} and its open remarks are not sent to its writer`);
        continue;
      }
      const unused = cap.reworks.findIndex((r) => !r.packet);
      if (unused >= 0) {
        const { d } = cap.reworks[unused];
        if (person.has(id)) decide(d, `${id}: one more rework round (${unused + 1} of ${cap.reworks.length} given by decision) waits until the rights rewrite is carried`);
        else {
          person.set(id, { decision: { ...decisionRecord(d), basis: d.basis }, lineage: d.lineage });
          decide(d, `${id}: one more rework round (${unused + 1} of ${cap.reworks.length} given by decision); the packet quotes the decision's basis`);
        }
        continue;
      }
      // A round given by decision and not yet answered: nothing more goes to the writer until it is.
      if (cap.reworks.some((r) => !r.answered)) { roundPending.add(id); continue; }
      const given = Math.max(rounds, cap.reworks.length ? MAX_REWORK_ROUNDS + cap.reworks.length : 0);
      const open = given >= MAX_REWORK_ROUNDS ? openRemarks(store, id) : [];
      if (open.length) {
        const queue = cap.waiting ?? ensureQueue(cap.next, {
          kind: 'choose', owner: 'owner; human methodologist',
          question: `${key(u)} ("${u.content.text_en}") is still returned after ${given} rework rounds (run budget): ${open.map((r) => r.text).join(' / ')}. Drop it, ask its writer once more, or accept it as it stands?`,
          options: [{ id: 'drop', summary: 'Drop the item', consequence: 'Its facet keeps the other items' }, { id: 'rework', summary: 'One more rework round', consequence: 'The run budget is raised for it' }, { id: 'accept', summary: 'Accept it as it stands', consequence: 'A person overrides the review' }],
          evidence: [storePath(ref(u)), ...open.map((r) => storePath(r.file))], rationale: 'The run budget is spent; the next step is a person\'s.', affects: [id],
        });
        // The entry is one per item and keeps the text of the day it was written; the line names what is open now.
        report.waiting.push({ on: 'person', queue, what: `${id}: open remarks after ${given} rework rounds; the writer is not asked again (run budget). Open now on ${key(u)}: ${open.map((r) => storePath(r.file)).join(', ')}` });
      }
    }
    const capped = new Set([...report.waiting.map((w) => w.what.split(':')[0]), ...settled, ...roundPending]);
    const made = buildReworkPackets(items, { construct, at: clock(), skip: capped, person });
    for (const r of made) report.done.push({ code: 'rework-packet', key: key(r) });
    for (const packet of [...all('rework-packet@1'), ...all('rework-packet@2')].filter((p) => p.id.startsWith(`rework-${construct}-`))) {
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
    // Once per set version (an unchanged reviewed question keeps the set it was reviewed in).
    if (!codeDone('create-questions', key(setRef)) && set.content.questions.some((q) => !sameRef(questions.unit(q.id)?.content.set, setRef))) {
      codeStep('create-questions', key(setRef), () => ({ changed: createQuestions(questions, setRef) }));
    }
    const review = all('review@1').find((r) => sameRef(r.content.packet, setRef));
    const reviewRef = review ? ref(review) : await agentStep({ pipeline: 'question', step: 'review-questions', inputs: [setRef], name: `review-${setId}-v${set.version}`, brief: 'question-reviewer', modelOf: 'reviewer' });
    if (!reviewRef) return true;
    codeStep('advance-questions-reviewed', key(reviewRef), () => advanceQuestionsReviewed(questions, set.content.questions.map((q) => q.id), reviewRef));
    const returned = set.content.questions.filter((q) => questions.unit(q.id).status === 'draft');
    if (returned.length === 0) return questionRework(set, values);
    if (set.version >= MAX_SPEC_ROUNDS) {
      const queue = ensureQueue(`${key(setRef)}|question-rounds`, {
        kind: 'choose', owner: 'owner; human methodologist',
        question: `${returned.map((q) => q.id).join(', ')} of ${key(setRef)} are still returned after ${MAX_SPEC_ROUNDS} versions (run budget). Accept them as they stand, or ask the writer once more?`,
        options: [{ id: 'accept', summary: 'Accept as they stand', consequence: 'A person overrides the review' }, { id: 'revise', summary: 'One more version', consequence: 'The run budget is raised for them' }],
        evidence: [storePath(setRef), storePath(reviewRef)], rationale: 'The run budget is spent; the next step is a person\'s.', affects: returned.map((q) => q.id),
      });
      report.waiting.push({ on: 'person', queue, what: `${setId}@${set.version}: ${returned.map((q) => q.id).join(', ')} still returned after ${MAX_SPEC_ROUNDS} versions (run budget)` });
      return false;
    }
    await agentStep({ pipeline: 'question', step: 'revise-questions', inputs: [setRef, reviewRef], name: `${setId}-v${set.version + 1}`, brief: 'question-writer', modelOf: QUESTION_WRITER, fileId: setId, fileVersion: set.version + 1, values: { ...values, ID_NOTE: `The file's id is \`${setId}\` and its version is ${set.version + 1}: a new version of the set, answering the review \`${storePath(reviewRef)}\`.` } });
    return true;
  }

  /**
   * A choice for the split units of a packet (ADR-004): per language whose decision@2 is split, the person's
   * decided answer in the log (`unit_choices`), else the queue entry's provisional choice (`proposed`, the
   * reconciliation's proposed forms), applied only on a waiting entry set under the owner's delegation in a fixed
   * form (decisions.mjs, provisionalAuthority). It rests on the binding's provisional allowance for a translation
   * choice, not on the delegated-answer scope (delegationScope is not asked). A delegated answer is never applied here: a translation entry is the bilingual
   * experts' (review of dq-027, B1). Stored as translation-choice@1, with the panelists who chose otherwise; then
   * the split units' items and questions move to translated, by the person, or by code provisionally, as the
   * agreed units do (the packet must hold their current English text). Units whose source is with its writer
   * (an unanswered rework packet lists it) wait until it is answered.
   */
  function applyChoices(packet, decisions, unitIds) {
    const pRef = ref(packet);
    const choiceRefs = [];
    for (const dRef of decisions) {
      const d = items.file(dRef);
      if (d.schema !== 'translation-decision@2' || d.content.split.length === 0) continue;
      const entry = queueMap().get(d.content.queue_entry);
      if (!entry) { hold({ step: 'translation-choice', decision: key(dRef), failure: 'no_queue_entry', cause: `${d.content.queue_entry} is not in the queue` }); continue; }
      const acc = acceptDecision(entry, log);
      let choices;
      let basis;
      if (acc.ok && acc.delegated_under) {
        hold({ step: 'translation-choice', queue: entry.id, failure: 'delegated_not_allowed', cause: `${decisionMark(acc)} is a delegated answer; a translation choice is the bilingual experts' (${entry.owner}), so it waits for their own answer` });
        continue;
      } else if (acc.ok) {
        if (!acc.unit_choices) { hold({ step: 'translation-choice', queue: entry.id, failure: 'no_unit_choices', cause: `${acc.id} decides ${entry.id} but names no unit_choices; nothing is applied` }); continue; }
        choices = acc.unit_choices;
        basis = { kind: 'decision', decision: decisionRecord(acc) };
      } else if (entry.status === 'waiting' && entry.provisional_choice) {
        if (entry.provisional_choice !== 'proposed') { hold({ step: 'translation-choice', queue: entry.id, failure: 'unknown_token', cause: `provisional_choice ${entry.provisional_choice} is not a token the driver applies (proposed)` }); continue; }
        const authority = provisionalAuthority(entry, log);
        if (!authority.ok) { hold({ step: 'translation-choice', queue: entry.id, failure: 'provisional_without_authority', cause: authority.reason }); continue; }
        choices = Object.fromEntries(d.content.split.map((x) => [x.unit, 'proposed']));
        basis = { kind: 'provisional', queue_entry: entry.id, provisional_choice: 'proposed', provisional_basis: entry.provisional_basis ?? null, authority: authority.by };
      } else {
        if (entry.status === 'decided') hold({ step: 'translation-choice', queue: entry.id, failure: 'decision_not_accepted', cause: acc.reason });
        continue;
      }
      const choiceId = `translation-choice-${packet.id}-${d.content.language}`;
      const stored = store.latest(choiceId);
      // Compared by kind and authority, not by wording: an edited provisional_basis is the same basis.
      const basisKey = (b) => (b.kind === 'decision' ? `decision:${b.decision.id}` : `provisional:${b.queue_entry}:${b.provisional_choice}`);
      if (stored && basisKey(stored.content.basis) !== basisKey(basis)) {
        hold({ step: 'translation-choice', queue: entry.id, failure: 'not_built', cause: `${key(ref(stored))} rests on another basis (${stored.content.basis.kind}); applying a later answer over a stored choice is not built (ADR-004, open questions)` });
        choiceRefs.push(ref(stored));
        continue;
      }
      let cRef = stored ? ref(stored) : null;
      codeStep('translation-choice', `${key(dRef)}|${basis.kind}|${basis.decision?.id ?? entry.id}`, () => {
        const r = recordTranslationChoice(items, dRef, { choices, basis, at: clock() });
        cRef = r.ref;
        return { choice: r.ref ? key(r.ref) : null, refused: r.refused, left: r.left };
      });
      if (!cRef) continue;
      choiceRefs.push(cRef);
      const chosen = items.file(cRef).content.units;
      const n = chosen.length;
      // Per unit, the panelists whose own choice names other forms (review of dq-027, I2).
      const otherwise = chosen.filter((u) => u.panel_otherwise?.length).map((u) => `${u.unit}: ${u.panel_otherwise.map((o) => `${o.panelist} chose ${o.choice}`).join(', ')}`);
      const over = otherwise.length ? { panel_otherwise: otherwise } : {};
      if (acc.ok) decide(acc, `${key(cRef)}: the person's choice for ${n} split unit(s) of ${packet.id} (${d.content.language})`, over);
      else {
        const line = { queue: entry.id, decision: null, provisional: true, authority: items.file(cRef).content.basis.authority ?? null, option: 'proposed', ...over, applied: `${key(cRef)}: provisional choice for ${n} split unit(s) of ${packet.id} (${d.content.language}); the entry waits for ${entry.owner}` };
        if (!report.decisions.some((x) => JSON.stringify(x) === JSON.stringify(line))) report.decisions.push(line);
      }
    }
    if (!choiceRefs.length) return;
    const evidence = [...decisions, ...choiceRefs];
    const choiceFiles = choiceRefs.map((r) => items.file(r));
    const provisional = choiceFiles.some((c) => c.content.basis.kind === 'provisional');
    const personal = choiceFiles.find((c) => c.content.basis.kind === 'decision')?.content.basis.decision;
    const holds = (id, keys) => choiceFiles.some((c) => keys.some((k) => c.content.units.some((u) => u.unit === blindId(c.content.packet.id, k))));
    const reviewed = (id, schema) => store.latest(id).schema === schema && store.latest(id).status === 'reviewed';
    const itemIds = unitIds.filter((id) => reviewed(id, 'item@1') && holds(id, [id]) && !withWriter(store.latest(id)));
    const questionIds = unitIds.filter((id) => reviewed(id, 'question@1') && holds(id, [id, ...store.latest(id).content.options.map((o) => optionKey(id, o.id))]));
    if (!itemIds.length && !questionIds.length) return;
    // Keyed by the units it moves too: a unit held back while its source was with its writer is tried again later.
    codeStep('apply-translation-choices', `${key(pRef)}|${evidence.map(key).join(',')}|${[...itemIds, ...questionIds].join(',')}`, () => {
      const who = choiceFiles.map((c) => (c.content.basis.kind === 'provisional'
        ? `${key(ref(c))}: provisional choice of ${c.content.basis.queue_entry} (proposed: the reconciliation's proposed forms); ${c.content.basis.provisional_basis ?? ''}`
        : `${key(ref(c))}: ${c.content.basis.decision.queue_entry} decided in ${decisionMark({ ...c.content.basis.decision })}`)).join(' | ');
      const options = provisional
        ? { actor: { kind: 'code', name: 'coordinator' }, remarks: `Provisional choice for split units; the bilingual experts confirm or change it (binding, Decisions and owners). ${who}` }
        : { actor: { kind: 'person', name: personal.decided_by }, decision: personal.id, remarks: `A person's choice for split units. ${who}` };
      const a = applyTranslations(items, itemIds, evidence, options);
      const b = applyQuestionTranslations(questions, questionIds, evidence, options);
      return { moved: [...a.moved, ...b.moved], held: [...a.held, ...b.held].map((h) => `${h.id}: ${h.reason}`) };
    });
  }

  /**
   * Accepted log entries that reopen `unitId` (`reopens`), with their queue entry decided in them (ADR-004). An
   * entry whose queue entry waits (its decision withdrawn, or only a provisional choice named) reopens nothing, and
   * neither does a log entry another supersedes.
   */
  function reopening(unitId) {
    const queue = queueMap();
    // Only a supersede that stands takes the old entry out (decisions.mjs, supersedeProblem); one that does not is held.
    const superseded = new Set([...log].filter(([lid, e]) => e.supersedes && !supersedeProblem(lid, log, queue)).map(([, e]) => e.supersedes));
    const out = [];
    for (const [id, logged] of log) {
      if (!logged.reopens.includes(unitId) || superseded.has(id)) continue;
      const entry = logged.queue_entry ? queue.get(logged.queue_entry) : null;
      if (entry && entry.status !== 'decided') {
        report.notes.push(`${id} reopens ${unitId}, but ${entry.id} is ${entry.status}${entry.provisional_choice ? ` (provisional choice ${entry.provisional_choice}, not applied)` : ''}: not routed`);
        continue;
      }
      const acc = logged.queue_entry ? acceptDecision(entry, log)
        : (logged.decided_by === 'owner' && !logged.delegated_under ? { ok: true, id, queue: null, option: logged.option, basis: logged.basis, decided_by: logged.decided_by, delegated_under: null, lineage: [id] } : { ok: false, reason: `${id} has no queue entry and is not the owner's own` });
      if (acc.ok && acc.id === id) out.push(acc);
      else if (!acc.ok) hold({ step: 'reopen', unit: unitId, decision: id, failure: 'decision_not_accepted', cause: acc.reason });
    }
    return out;
  }

  /**
   * Question rework (ADR-004; ADR-002 open question 5): remarks from the translation stage on a question or an
   * option of the current set, and accepted decisions that reopen a question, go to the question writer in a
   * question-rework packet, capped like items; the writer answers with a new version of the set. Returns true
   * while a rework is pending.
   */
  async function questionRework(set, values) {
    const setRef = ref(set);
    const setId = set.id;
    let packet = all('question-rework-packet@1').find((p) => sameRef(p.content.set, setRef));
    // Open remarks are computed on every pass, so that a question at its cap is reported on each; a packet is built
    // only when none is pending for this set.
    const done = carriedQuestionRemarks(store);
    const index = remarkIndex(store);
    const remarks = {};
    for (const q of set.content.questions) {
      const unit = questions.unit(q.id);
      if (!unit || !['draft', 'reviewed', 'translated'].includes(unit.status)) continue;
      const list = [];
      for (const o of [null, ...unit.content.options]) {
        const k = o ? optionKey(q.id, o.id) : q.id;
        const text = o ? o.text_en : unit.content.text_en;
        for (const r of sourceRemarks(store, k, { index }).filter((x) => x.text_en === text && !done.has(`${key(x.file)}|${x.unit}`))) {
          list.push({ from: r.from, file: r.file, unit: r.unit, ...(o ? { option: o.id } : {}), text: r.text });
        }
      }
      for (const d of reopening(q.id).filter((x) => !x.lineage.some((dl) => done.has(`decision:${dl}|${q.id}`)))) {
        list.push({ from: 'decision', decision: { ...decisionRecord(d), basis: d.basis }, text: `${d.queue ?? 'The owner'} decided ${d.option} in ${decisionMark(d)}; it reopens ${q.id}: ${d.basis ?? '(no basis given)'}` });
      }
      if (!list.length) continue;
      const rounds = questionReworkRounds(store, q.id);
      if (rounds >= MAX_REWORK_ROUNDS) {
        const queue = ensureQueue(`${q.id}|question-rework-cap`, {
          kind: 'choose', owner: 'owner; human methodologist',
          question: `${key(unit)} ("${unit.content.text_en}") has open remarks after ${rounds} question rework rounds (run budget): ${list.map((r) => r.text).join(' / ')}. Ask its writer once more, or keep it as it stands?`,
          options: [{ id: 'rework', summary: 'One more rework round', consequence: 'The run budget is raised for it' }, { id: 'accept', summary: 'Keep it as it stands', consequence: 'A person overrides the remarks' }],
          evidence: [storePath(ref(unit)), ...list.filter((r) => r.file).map((r) => storePath(r.file))], rationale: 'The run budget is spent; the next step is a person\'s.', affects: [q.id],
        });
        report.waiting.push({ on: 'person', queue, what: `${q.id}: open remarks after ${rounds} question rework rounds; the writer is not asked again (run budget)` });
        continue;
      }
      remarks[q.id] = list;
    }
    if (!packet) {
      if (!Object.keys(remarks).length) return false;
      const round = all('question-rework-packet@1').filter((p) => p.id.startsWith(`qrework-${construct}-r`)).length + 1;
      const made = buildQuestionReworkPacket(questions, setRef, remarks, { id: `qrework-${construct}-r${round}`, at: clock() });
      report.done.push({ code: 'question-rework-packet', key: key(made), questions: Object.keys(remarks) });
      packet = store.get(made.id, made.version);
    }
    for (const q of packet.content.questions) {
      for (const r of q.remarks.filter((x) => x.decision)) decide({ ...r.decision, queue: r.decision.queue_entry }, `${q.id}: reopened; sent to ${QUESTION_WRITER} as a question rework (${packet.id})`);
    }
    await agentStep({
      pipeline: 'question', step: 'rework-questions', inputs: [setRef, ref(packet)], name: `${setId}-v${set.version + 1}`, brief: 'question-rework', modelOf: QUESTION_WRITER, fileId: setId, fileVersion: set.version + 1,
      values: { WRITER: values.WRITER, ID_NOTE: `The file's id is \`${setId}\` and its version is ${set.version + 1}: a new version of the set, answering the rework packet \`${storePath(ref(packet))}\`.` },
    });
    return true;
  }

  /** TRAPD rounds after round 1: packet, T, R, the panel's A, apply, then the persona probe. */
  async function translationPhase(upstreamPending) {
    const tpacketId = `tpacket-${construct}`;
    const tpackets = all('translation-packet@1').concat(all('translation-packet@2')).filter((p) => p.id === tpacketId || p.id.startsWith(`${tpacketId}-r`));
    const inPacket = new Set(tpackets.flatMap((p) => p.inputs.map(key)));
    const waitingUnits = files().filter((u) => (u.schema === 'item@1' || u.schema === 'question@1') && u.content.construct === construct && u.status === 'reviewed' && !inPacket.has(key(u)) && !dropped.has(u.id));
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
          const probe = combineTranslationRatings(ratings.map((r) => items.file(r)), {
            reconciliation: items.file(recRef), translations: { a: items.file(translations.a), b: items.file(translations.b) }, packet,
          });
          // Every panel decision goes to the queue (methodologist-panel, Provisional by construction): the bilingual
          // experts confirm the agreed units and choose for the split ones.
          const queueEntry = ensureQueue(decisionId, {
            kind: probe.split.length ? 'choose' : 'approve', owner: 'bilingual experts; owner',
            question: `The ${LANGUAGE_NAMES[language]} panel (three agents, provisional) agreed on ${probe.units.length} unit(s) of ${packet.id}${probe.split.length ? ` and split on ${probe.split.length} (${probe.split.map((u) => u.unit).join(', ')})` : ''}. Confirm the agreed versions${probe.split.length ? ' and choose a version for each split unit; the split units\' items and questions wait in reviewed' : ''} (binding, Decisions and owners: choose a translation).`,
            options: probe.split.length
              ? [{ id: 'choose', summary: 'Confirm the agreed units and choose per split unit', consequence: 'Recorded in the decision log, with unit_choices per split unit (proposed, alternative, a or b); the driver applies it (ADR-004)' }]
              : [{ id: 'confirm', summary: 'Confirm the panel\'s versions', consequence: 'The units stay translated and lose nothing; the decision is no longer provisional once logged' }, { id: 'change', summary: 'Change some versions', consequence: 'The changed units are retranslated or replaced by the expert\'s version' }],
            evidence: [storePath(recRef), ...ratings.map(storePath)],
            rationale: probe.split.length ? 'No provisional choice on a split: the panel skill sends it to a person (ADR-002, open question 3).' : 'The agreed units are provisional until the bilingual experts confirm them.',
            affects: [packet.id],
          });
          decision = recordTranslationDecision(items, ratings, { id: decisionId, at: clock(), queueEntry: probe.split.length ? queueEntry : null });
          report.done.push({ code: 'combine-translation-ratings', key: key(decision), decided: probe.units.length, split: probe.split.length, queue: queueEntry });
        }
        decisions.push(decision);
      }
      if (decisions.length < LANGUAGES.length) continue;
      // A dropped item is not moved on (ADR-004): not by the panel's decision, nor by a choice.
      const unitIds = packet.inputs.map((r) => r.id).filter((id) => !dropped.has(id));
      codeStep('apply-translations', `${key(pRef)}|${decisions.map(key).join(',')}`, () => {
        const itemIds = unitIds.filter((id) => store.latest(id).schema === 'item@1' && store.latest(id).status === 'reviewed');
        const questionIds = unitIds.filter((id) => store.latest(id).schema === 'question@1' && store.latest(id).status === 'reviewed');
        const a = applyTranslations(items, itemIds, decisions);
        const b = applyQuestionTranslations(questions, questionIds, decisions);
        return { moved: [...a.moved, ...b.moved], held: [...a.held, ...b.held].map((h) => `${h.id}: ${h.reason}`) };
      });
      applyChoices(packet, decisions, unitIds);
      for (const id of unitIds) {
        const u = store.latest(id);
        if (u.status !== 'reviewed' || !packet.inputs.some((r) => sameRef(r, ref(u)))) continue;
        const keys = [id, ...(u.schema === 'question@1' ? u.content.options.map((o) => optionKey(id, o.id)) : [])];
        for (const d of decisions.map((r) => items.file(r))) {
          if ((d.content.split ?? []).some((x) => keys.some((k) => x.unit === blindId(packet.id, k)))) {
            // A choice is stored, but its source is with its writer: say so, not that a person still chooses.
            const choice = store.latest(`translation-choice-${packet.id}-${d.content.language}`);
            const chosen = choice && keys.some((k) => choice.content.units.some((x) => x.unit === blindId(packet.id, k)));
            const what = chosen && withWriter(u)
              ? `${id}: a ${choice.content.basis.kind === 'provisional' ? 'provisional ' : ''}${d.content.language} choice is stored (${key(ref(choice))}); it waits for its writer's answer to the rework packet that holds it`
              : `${id}: the ${d.content.language} panel split on it; a person chooses`;
            report.waiting.push({ on: 'person', queue: d.content.queue_entry, what });
          }
        }
      }
      // The persona probe (P, simulated) on the panel's choice, round 2 onward.
      for (const decisionRef of decisions) {
        const d = items.file(decisionRef);
        if (d.schema !== 'translation-decision@2') continue;
        for (const persona of personas.filter((p) => p.language === d.content.language)) {
          const stored = all('persona-report@1').find((f) => sameRef(f.content.decision, decisionRef) && f.content.persona.id === persona.persona);
          if (stored) continue;
          await agentStep({ pipeline: 'item', step: `probe-${d.content.language}-${persona.persona}`, inputs: [decisionRef, pRef], name: `personas-${d.content.language}-${persona.persona}-${packet.id}`, brief: 'persona', modelOf: 'persona', values: { LANGUAGE: d.content.language, LANGUAGE_NAME: LANGUAGE_NAMES[d.content.language], PERSONA: persona.persona, FORMS: persona.forms_read, PERSONA_DESCRIPTION: persona.description, DECISION_FILE: storePath(decisionRef), PACKET_FILE: agentPath(pRef) } });
        }
      }
    }
  }

  // Passes until one makes no progress: a code step's result can make the
  // next step ready (a rework applied -> a review packet to build).
  for (let pass = 1; pass <= 20; pass++) {
    const before = report.done.length;
    Object.assign(report, { orders: [], waiting: [], notes: [], decisions: [] });
    settled.clear();
    dropped.clear();
    const specRef = await specPhase();
    if (specRef) {
      const itemsPending = await itemPhase(specRef);
      const questionsPending = await questionPhase(specRef);
      await translationPhase(itemsPending || questionsPending);
    }
    report.passes = pass;
    if (report.done.length === before) break;
  }

  // What code did not act on, from the store, so that every run shows it: reworks not applied, agents' escalations,
  // and feedback no code routes (ADR-002, open questions).
  for (const a of store.read('attempts').filter((x) => x.step === 'code:translation-choice' && x.ok && x.result)) {
    for (const e of a.result.refused ?? []) hold({ step: 'translation-choice', decision: a.key, failure: 'refused', cause: e.reason });
  }
  // Units a stored choice did not move (its English text changed, for example), while they are still reviewed.
  for (const a of store.read('attempts').filter((x) => x.step === 'code:apply-translation-choices' && x.ok && x.result)) {
    for (const h of a.result.held ?? []) {
      const id = h.split(':')[0];
      if (store.latest(id)?.status === 'reviewed') hold({ step: 'apply-translation-choices', unit: id, failure: 'not_moved', cause: h });
    }
  }
  // Log entries the driver could not read, and supersedes that do not stand: held by name, the rest goes on.
  for (const p of log.problems) hold({ step: 'decision-log', decision: p.id, failure: 'unreadable', cause: p.reason });
  for (const [lid, e] of log) {
    if (!e.supersedes) continue;
    const problem = supersedeProblem(lid, log, queueMap());
    if (problem) hold({ step: 'decision-log', decision: lid, failure: 'supersede_not_accepted', cause: problem });
  }
  // Decisions applied in earlier runs, from the store, so that every run shows them (review of dq-027, I4, I6): a
  // rights question decided independent (and a refusal of its move), and a rewrite after a rights question.
  for (const a of store.read('attempts').filter((x) => x.step === 'code:apply-rights-decision' && x.ok && x.result?.decision)) {
    const d = { ...a.result.decision, queue: a.result.decision.queue_entry };
    const [itemId] = a.result.item.split('@');
    decide(d, a.result.moved.includes(itemId) ? `${a.result.item} moved to reviewed by ${d.decided_by} (rights question decided ${d.option})` : `${a.result.item} not moved: see held (apply-rights-decision)`);
    for (const h of a.result.held) hold({ step: 'apply-rights-decision', decision: d.id, failure: 'refused', cause: h });
  }
  for (const u of files().filter((f) => f.schema === 'item@1' && f.content.construct === construct)) {
    for (const h of u.content.rights_history ?? []) {
      decide({ queue: h.queue_entry, id: h.decision, decided_by: h.decided_by, delegated_under: h.delegated_under, option: h.option }, `${u.id}: rewritten after the rights question (was @${h.previous_version}); now ${key(ref(u))}, ${u.status}`, { rights_mark: h.mark });
    }
  }
  for (const a of store.read('attempts').filter((x) => x.step === 'code:apply-rework' && x.ok && x.result)) {
    for (const e of [...(a.result.stale ?? []), ...(a.result.refused ?? [])]) hold({ step: 'apply-rework', rework: a.key, failure: 'not_applied', cause: e.reason });
  }
  for (const f of files()) {
    if (Array.isArray(f.content?.escalations) && f.content.escalations.length) report.escalations.push({ file: storePath(ref(f)), escalations: f.content.escalations });
    if (f.schema === 'persona-report@1') {
      for (const flag of f.content.flags.filter((x) => x.return_to && x.return_to !== 'writer')) report.escalations.push({ file: storePath(ref(f)), escalations: [`${flag.unit}: return to ${flag.return_to}: ${flag.reason}`] });
    }
  }
  // Items that stay in draft after their review: each with its reason and its queue entry, never silently.
  // A rights question goes under a queue entry about rights that names the item as a whole id, else one of its own.
  const needing = new Set(itemsNeedingReview(store, construct));
  const nowFiles = files();
  for (const u of nowFiles.filter((f) => f.schema === 'item@1' && f.content.construct === construct && f.status === 'draft')) {
    if (settled.has(u.id) || needing.has(u.id) || openRemarks(store, u.id).length || withWriter(u) || report.waiting.some((w) => w.what.startsWith(`${u.id}:`))) continue;
    const why = draftReason(u, nowFiles);
    if (!why) continue;
    const { reason, evidence } = why;
    const verdicts = reviewVerdicts(u, evidence).filter((v) => v !== 'accept');
    if (/did not accept/.test(reason) && verdicts.every((v) => v === 'reject')) {
      // The status of a rejected item is a person's question (dq-014 in this project); found by its driver_key.
      const queue = ensureQueue('rejected-items', {
        kind: 'choose', owner: 'owner',
        question: 'What status does an item get when the content reviewer rejects it (off the construct or a duplicate)? It stays in draft, not reworked, until this is decided.',
        options: [{ id: 'stay-draft', summary: 'It stays draft with the reject verdict recorded', consequence: 'Selection code skips items with a reject verdict' }, { id: 'dropped', summary: 'A terminal status dropped', consequence: 'The item schema and the item pipeline change' }],
        evidence: [storePath(ref(u))], rationale: 'No status for a rejected item exists in the item statuses.', affects: ['item statuses'],
      });
      report.waiting.push({ on: 'person', queue, what: `${u.id}: rejected by the content review; it stays in draft, not reworked (${queue})` });
    } else if (/did not accept/.test(reason)) {
      // Returned to its writer, and the rework did not move it (stale or refused: see held, apply-rework).
      hold({ step: 'advance-reviewed', unit: key(u), failure: 'stays_in_draft', cause: `${reason}: returned to its writer, and no rework moved this version` });
    } else if (/rights|resemblance/.test(reason)) {
      // Along the item's rights entries (ADR-004): a decision applied in the passes above is not reported as waiting.
      const state = rightsState(u);
      if (!state.waiting && !state.next) continue;
      const queue = state.waiting ?? ensureQueue(state.next, {
        kind: 'approve', owner: 'owner',
        question: `Rights question on ${key(u)} ("${u.content.text_en}"): ${reason}. Keep it, or rewrite or drop it? (binding, Decisions and owners: rights questions, owner, no provisional)`,
        options: [{ id: 'keep', summary: 'Keep it', consequence: 'It is reviewed and translated' }, { id: 'rework', summary: 'Have its writer rewrite it', consequence: 'A new version, reviewed and checked again' }, { id: 'drop', summary: 'Drop it', consequence: 'Its facet keeps the other items' }],
        evidence: [storePath(ref(u)), ...evidence.map((f) => storePath(ref(f)))], rationale: 'No provisional choice: rights are the owner\'s.', affects: [u.id],
      });
      report.waiting.push({ on: 'person', queue, what: `${u.id}: ${reason}` });
    } else {
      hold({ step: 'advance-reviewed', unit: key(u), failure: 'stays_in_draft', cause: reason });
    }
  }
  // Remarks from the translation stage on a question or an option that no question-rework packet carried yet
  // (the set's review is not settled, or the question is at its rework cap): shown, never dropped (ADR-004).
  const carriedQ = carriedQuestionRemarks(store);
  for (const q of files().filter((f) => f.schema === 'question@1' && f.content.construct === construct)) {
    const remarks = [q.id, ...q.content.options.map((o) => optionKey(q.id, o.id))].flatMap((k) => sourceRemarks(store, k)
      .filter((r) => r.text_en === (k === q.id ? q.content.text_en : q.content.options.find((o) => optionKey(q.id, o.id) === k)?.text_en)))
      .filter((r) => !carriedQ.has(`${key(r.file)}|${r.unit}`));
    if (remarks.length) report.escalations.push({ file: storePath(ref(q)), escalations: remarks.map((r) => `${r.text} (from ${storePath(r.file)}; open, not yet carried to ${QUESTION_WRITER})`) });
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
  const outputs = Array.isArray(parsed) ? parsed : [parsed];
  const bound = parsed === null ? [] : orderBinding(parsed, { id: order.file?.id, version: order.file?.version, model: order.model });
  return [...bound, ...c.checkStep(order.step, order.inputs, outputs)];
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
