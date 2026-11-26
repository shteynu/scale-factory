import { createHash } from 'node:crypto';
import { createStore } from './store.mjs';
import { loadSchemas, validateFile } from './schemas.mjs';

/**
 * The coordinator of a pipeline, as code (orchestration skill).
 *
 * - The order of steps, the allowed transitions and who may perform each come
 *   from a definition object, never from an agent at run time.
 * - Every file is validated against its schema when it enters the store.
 * - A role receives its input files and returns output files. It never sees
 *   the coordinator, so it cannot change a status; the coordinator performs
 *   transitions on its behalf, and refuses any transition that the
 *   definition gives to a person unless a person performs it with a recorded
 *   decision (human-gates).
 * - A failing role is recorded as a failure and its step stops; nothing is
 *   substituted.
 * - `contentChecks` maps a schema to code checks beyond the schema (for
 *   example the citation check for construct-spec@1). They run wherever the
 *   schema check runs: on intake, on a role's outputs, on a transition's new
 *   version and on every read, so a file that fails them never enters the
 *   store and never reaches the next role.
 *
 * Definition shape:
 *   {
 *     name, unitSchema,
 *     transitions: [{ from: status|null, to, by: { kind: 'role'|'code'|'person', name },
 *                     provisional?: true, guard?: (unit, ctx) => string|null }],
 *     steps: { <name>: { role, skill, accepts: [{ schema, status }],
 *                        produces: [{ schema, status }], timeoutMs?,
 *                        writer? (the output's content.writer must equal it),
 *                        content? ({ key: value } the output's content must carry),
 *                        check? ((output, inputs) => string[], problems an output has
 *                                relative to its inputs, such as units a translation misses) } },
 *   }
 */

export class PipelineError extends Error {}

const refOf = (file) => ({ id: file.id, version: file.version });
const refKey = (ref) => `${ref.id}@${ref.version}`;
const isTransient = (error) => error?.transient === true || ['ETIMEDOUT', 'RATE_LIMIT'].includes(error?.code);

export function idempotencyKey(stepName, step, inputRefs) {
  const inputs = inputRefs.map(refKey).sort();
  return createHash('sha256').update(JSON.stringify({ step: stepName, role: step.role, skill: step.skill, inputs })).digest('hex').slice(0, 32);
}

export function createCoordinator({
  dir,
  definition,
  roles = {},
  schemas = loadSchemas(),
  contentChecks = {},
  decisions = new Map(),
  clock = () => new Date().toISOString(),
  budget = { calls: Infinity },
  maxAttempts = 3,
  backoffMs = (attempt) => 250 * 2 ** (attempt - 1),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  const store = createStore(dir);
  let calls = 0;

  function fileErrors(file) {
    const errors = validateFile(file, schemas);
    if (errors.length > 0) return errors;
    const checks = contentChecks[file.schema];
    return [checks ?? []].flat().flatMap((check) => check(file));
  }

  function validated(file) {
    const errors = fileErrors(file);
    if (errors.length > 0) throw new PipelineError(`${file?.id ?? '<no id>'}: does not match ${file?.schema}: ${errors.join('; ')}`);
    return file;
  }

  function putValidated(file) {
    validated(file);
    const existing = store.get(file.id, file.version);
    if (existing) {
      if (JSON.stringify(existing) === JSON.stringify(file)) return;
      throw new PipelineError(`${refKey(file)} already exists with other content; write a new version`);
    }
    store.put(file);
  }

  function read(ref) {
    const file = store.get(ref.id, ref.version);
    if (!file) throw new PipelineError(`${refKey(ref)}: missing input; a missing input is a block, not something to reconstruct`);
    return validated(file);
  }

  /** Checks a role's outputs against its step contract. Returns error messages. */
  function checkOutputs(stepName, step, inputs, outputs) {
    if (!Array.isArray(outputs) || outputs.length === 0) return [`${stepName}: the role returned no files`];
    const errors = [];
    const inputKeys = inputs.map((f) => refKey(f)).sort().join(',');
    const inheritsProvisional = inputs.some((f) => f.provisional);
    for (const out of outputs) {
      const label = `${out?.id ?? '<no id>'}`;
      const schemaErrors = fileErrors(out);
      if (schemaErrors.length > 0) {
        errors.push(`${label}: does not match ${out?.schema}: ${schemaErrors.join('; ')}`);
        continue;
      }
      const produced = step.produces.some((p) => p.schema === out.schema && p.status === out.status);
      if (!produced) {
        errors.push(`${label}: ${out.schema} in status "${out.status}" is not what step ${stepName} produces`);
      }
      if (out.produced_by.role !== step.role) errors.push(`${label}: produced_by.role is ${out.produced_by.role}, expected ${step.role}`);
      if (out.produced_by.skill !== step.skill) errors.push(`${label}: produced_by.skill is ${out.produced_by.skill}, expected ${step.skill}`);
      if (step.writer && out.content?.writer !== step.writer) errors.push(`${label}: written by ${out.content?.writer}, step ${stepName} is ${step.writer}'s`);
      for (const [key, value] of Object.entries(step.content ?? {})) {
        if (out.content?.[key] !== value) errors.push(`${label}: content.${key} is ${out.content?.[key]}, step ${stepName} expects ${value}`);
      }
      if (out.inputs.map(refKey).sort().join(',') !== inputKeys) errors.push(`${label}: inputs do not list exactly the files it was given`);
      if (inheritsProvisional && !out.provisional) errors.push(`${label}: an input is provisional, so the output must be provisional too`);
      if (out.transitions?.length) errors.push(`${label}: a role does not write transitions; the coordinator does`);
      if (step.check && produced) errors.push(...step.check(out, inputs).map((e) => `${label}: ${e}`));
      // An output never overwrites or shadows a stored file: an existing id@version with other content, or an id held by another kind of file.
      const existing = store.get(out.id, out.version);
      if (existing && JSON.stringify(existing) !== JSON.stringify(out)) errors.push(`${label}: ${refKey(out)} already exists with other content`);
      const holder = store.latest(out.id);
      if (holder && holder.schema !== out.schema) errors.push(`${label}: the id ${out.id} belongs to a stored ${holder.schema}`);
    }
    return errors;
  }

  function fail(entry) {
    store.append('attempts', { ...entry, ok: false, at: clock() });
  }

  async function callRole(step, inputs, attempt) {
    const role = roles[step.role];
    if (!role) throw new PipelineError(`no role "${step.role}" is registered`);
    const work = role({ inputs: structuredClone(inputs), attempt });
    if (!step.timeoutMs) return work;
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error(`timed out after ${step.timeoutMs} ms`), { code: 'ETIMEDOUT' })), step.timeoutMs);
    });
    try {
      return await Promise.race([work, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Runs one step on the given input refs. Returns
   * `{ ok: true, outputs, reused }` or `{ ok: false, failure }`.
   */
  async function runStep(stepName, inputRefs) {
    const step = definition.steps[stepName];
    if (!step) throw new PipelineError(`no step "${stepName}" in pipeline ${definition.name}`);
    const key = idempotencyKey(stepName, step, inputRefs);

    const recorded = store.getStep(key);
    if (recorded) {
      store.append('attempts', { step: stepName, key, ok: true, reused: true, at: clock() });
      return { ok: true, outputs: recorded.outputs, reused: true };
    }

    let inputs;
    try {
      inputs = inputRefs.map(read);
      for (const input of inputs) {
        if (!step.accepts.some((a) => a.schema === input.schema && a.status === input.status)) {
          throw new PipelineError(`${refKey(input)}: ${input.schema} in status "${input.status}" is not an input step ${stepName} accepts`);
        }
      }
    } catch (error) {
      const failure = { step: stepName, key, attempt: 0, kind: 'invalid_input', cause: error.message };
      fail(failure);
      return { ok: false, failure };
    }

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (calls >= budget.calls) {
        const failure = { step: stepName, key, attempt, kind: 'budget_exceeded', cause: `run budget of ${budget.calls} role calls is spent` };
        fail(failure);
        return { ok: false, failure };
      }
      calls++;
      let outputs;
      try {
        outputs = await callRole(step, inputs, attempt);
      } catch (error) {
        const transient = isTransient(error);
        const failure = { step: stepName, key, attempt, kind: error.code === 'ETIMEDOUT' ? 'timeout' : 'error', cause: error.message, transient };
        fail(failure);
        if (transient && attempt < maxAttempts) {
          await sleep(backoffMs(attempt));
          continue;
        }
        return { ok: false, failure };
      }
      const errors = checkOutputs(stepName, step, inputs, outputs);
      if (errors.length > 0) {
        const failure = { step: stepName, key, attempt, kind: 'invalid_output', cause: errors.join(' | ') };
        fail(failure);
        if (attempt < maxAttempts) continue;
        return { ok: false, failure };
      }
      for (const out of outputs) putValidated(out);
      const refs = outputs.map(refOf);
      store.putStep(key, { step: stepName, inputs: inputRefs, outputs: refs, at: clock() });
      store.append('attempts', { step: stepName, key, attempt, ok: true, outputs: refs.map(refKey), at: clock() });
      return { ok: true, outputs: refs, reused: false };
    }
    throw new PipelineError('unreachable');
  }

  /**
   * The checks `runStep` would run on `outputs` for this step and these
   * inputs, without calling a role or writing anything: for an agent to
   * check its file before handing it back. Returns error messages.
   */
  function checkStep(stepName, inputRefs, outputs) {
    const step = definition.steps[stepName];
    if (!step) return [`no step "${stepName}" in pipeline ${definition.name}`];
    let inputs;
    try {
      inputs = inputRefs.map(read);
    } catch (error) {
      return [error.message];
    }
    return checkOutputs(stepName, step, inputs, outputs);
  }

  /** Stores a file that comes from outside the pipeline (an owner's input, a fixture), after validation. */
  function intake(file) {
    putValidated(file);
    store.append('attempts', { step: 'intake', ok: true, outputs: [refKey(file)], at: clock() });
    return refOf(file);
  }

  function refuse(unitId, to, actor, reason, detail) {
    const refusal = { unit: unitId, to, actor, reason, detail, at: clock() };
    store.append('refusals', refusal);
    return { ok: false, refusal };
  }

  function findTransition(from, to) {
    return definition.transitions.find((t) => t.from === from && t.to === to);
  }

  /**
   * Decides whether `actor` may move a unit to `to`, without writing
   * anything except a refusal record. `actor` is `{ kind: 'role'|'code'|'person', name }`. A person's
   * transition also needs `decision`, the id of a decision-log entry decided
   * by the owner the definition names.
   */
  function authorize(unitId, to, actor, { evidence = [], decision } = {}) {
    const unit = store.latest(unitId);
    const from = unit ? unit.status : null;
    const rule = findTransition(from, to);
    if (!rule) return refuse(unitId, to, actor, 'no_such_transition', `${from ?? 'none'} -> ${to} is not in pipeline ${definition.name}`);
    if (rule.by.kind === 'person') {
      if (actor.kind !== 'person') {
        return refuse(unitId, to, actor, 'belongs_to_person', `${from} -> ${to} belongs to ${rule.by.name}; ${actor.kind} ${actor.name} may not perform it`);
      }
      const logged = decision && decisions.get(decision);
      if (!logged || logged.decided_by !== rule.by.name || actor.name !== rule.by.name) {
        return refuse(unitId, to, actor, 'no_decision', `${from} -> ${to} needs a decision-log entry decided by ${rule.by.name}`);
      }
    } else if (actor.kind !== rule.by.kind || actor.name !== rule.by.name) {
      return refuse(unitId, to, actor, 'wrong_actor', `${from ?? 'none'} -> ${to} is performed by ${rule.by.kind} ${rule.by.name}`);
    }
    if (rule.guard) {
      const problem = rule.guard(unit, { evidence: evidence.map(read), read });
      if (problem) return refuse(unitId, to, actor, 'guard_failed', problem);
    }
    return { ok: true, rule, from, unit };
  }

  /**
   * Performs a transition: authorizes it, then writes a new version of the
   * unit with the event appended. `content` replaces the unit's content
   * (required when the unit is created). Returns `{ ok, unit }` or
   * `{ ok: false, refusal }`.
   */
  function transition(unitId, to, actor, { content, inputs = [], evidence = [], decision, remarks, provisional } = {}) {
    const result = authorize(unitId, to, actor, { evidence, decision });
    if (!result.ok) return result;
    const prev = result.unit;
    const at = clock();
    const event = {
      from: result.from,
      to,
      by: actor,
      at,
      evidence: evidence.map(refKey),
      ...(decision ? { decision } : {}),
      ...(result.rule.provisional ? { provisional: true } : {}),
      ...(remarks ? { remarks } : {}),
    };
    const next = {
      id: unitId,
      version: prev ? prev.version + 1 : 1,
      schema: definition.unitSchema,
      produced_by: { role: 'coordinator', skill: `orchestration@${definition.name}` },
      inputs: [...(prev ? [refOf(prev)] : []), ...inputs, ...evidence].filter((r, i, all) => all.findIndex((o) => refKey(o) === refKey(r)) === i),
      produced_at: at,
      status: to,
      provisional: Boolean(provisional || prev?.provisional || result.rule.provisional),
      transitions: [...(prev?.transitions ?? []), event],
      content: content ?? prev.content,
    };
    putValidated(next);
    store.append('transitions', { unit: unitId, version: next.version, ...event });
    return { ok: true, unit: next };
  }

  return {
    store,
    runStep,
    checkStep,
    intake,
    transition,
    file: read,
    unit: (id) => store.latest(id),
    get calls() {
      return calls;
    },
  };
}
