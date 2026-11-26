import fs from 'node:fs';

/**
 * Reads the decision log (`decisions/log.yaml`) into a map from entry id to
 * `{ decided_by, option, queue_entry, text, delegated_under, delegates_to,
 * basis, reopens, unit_choices }`. The coordinator needs `decided_by` (and,
 * for a delegated decision, `delegated_under`) to check that a person's
 * transition cites a real decision by the right owner; the analysis and the
 * assembler also check what a decision is about (its queue entry, or the
 * text of the entry); the driver applies a decided answer (ADR-004).
 *
 * The log's format is fixed (human-gates, references/decision-record.md):
 * a YAML list whose entries start with `- id:` and carry `decided_by:` as a
 * top-level key. This reader handles exactly that shape: single-line values,
 * plain or quoted; `reopens` as a flow list `[a, b]`; `unit_choices` as a
 * flow map `{u-1: proposed, u-2: a}`. It refuses an entry it cannot read
 * rather than guessing. A missing file is an empty log.
 */
const FIELDS = ['decided_by', 'option', 'queue_entry', 'delegated_under', 'delegates_to', 'basis', 'reopens', 'unit_choices'];

export function loadDecisionLog(file) {
  const entries = new Map();
  if (!fs.existsSync(file)) return entries;
  let current = null;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const start = line.match(/^- id:\s*(\S+)\s*$/);
    if (start) {
      if (current) finish(current, entries);
      current = { id: start[1], lines: [line] };
      continue;
    }
    if (current) current.lines.push(line);
    const field = line.match(new RegExp(`^ {2}(${FIELDS.join('|')}):\\s*(.+?)\\s*$`));
    if (current && field) current[field[1]] = field[2];
  }
  if (current) finish(current, entries);
  return entries;
}

/** A single-line YAML scalar: plain, 'single-quoted' ('' is a quote) or "double-quoted". */
export function scalar(value) {
  if (value === undefined) return undefined;
  if (/^'.*'$/.test(value)) return value.slice(1, -1).replace(/''/g, "'");
  if (/^".*"$/.test(value)) {
    try { return JSON.parse(value); } catch { return value.slice(1, -1); }
  }
  return value;
}

const nullish = (v) => v === undefined || v === 'null' || v === '~' || v === '';

/** A flow list `[a, b]` -> ['a', 'b']; refuses anything else. */
function flowList(id, value) {
  if (nullish(value)) return [];
  const m = value.match(/^\[(.*)\]$/);
  if (!m) throw new Error(`decision log entry ${id}: reopens is not a flow list`);
  return m[1].split(',').map((s) => scalar(s.trim())).filter(Boolean);
}

/** A flow map `{a: x, b: y}` -> { a: 'x', b: 'y' }; refuses anything else. */
function flowMap(id, value) {
  if (nullish(value)) return null;
  const m = value.match(/^\{(.*)\}$/);
  if (!m) throw new Error(`decision log entry ${id}: unit_choices is not a flow map`);
  const out = {};
  for (const pair of m[1].split(',').map((s) => s.trim()).filter(Boolean)) {
    const kv = pair.match(/^([^:]+):\s*(.+)$/);
    if (!kv) throw new Error(`decision log entry ${id}: unit_choices has an unreadable pair "${pair}"`);
    out[scalar(kv[1].trim())] = scalar(kv[2].trim());
  }
  return out;
}

function finish(entry, entries) {
  if (!/^dl-\d+$/.test(entry.id) || !entry.decided_by) throw new Error(`decision log entry ${entry.id}: no id or no decided_by`);
  if (entries.has(entry.id)) throw new Error(`decision log entry ${entry.id} appears twice`);
  entries.set(entry.id, {
    decided_by: scalar(entry.decided_by),
    option: entry.option,
    queue_entry: entry.queue_entry && entry.queue_entry !== 'null' ? entry.queue_entry : null,
    text: entry.lines.join('\n'),
    delegated_under: nullish(entry.delegated_under) ? null : scalar(entry.delegated_under),
    delegates_to: nullish(entry.delegates_to) ? null : scalar(entry.delegates_to),
    basis: nullish(entry.basis) ? null : scalar(entry.basis),
    reopens: flowList(entry.id, entry.reopens),
    unit_choices: flowMap(entry.id, entry.unit_choices),
  });
}

/**
 * Reads the decision queue (`decisions/queue.yaml`) into a map from entry id
 * to its top-level single-line fields (`owner`, `status`, `decided_in`,
 * `driver_key`, `provisional_choice`, `provisional_basis`, `kind`,
 * `question`), values unquoted. The driver writes the same shape
 * (run.mjs, ensureQueue). A missing file is an empty queue.
 */
export function loadQueue(file) {
  const entries = new Map();
  if (!fs.existsSync(file)) return entries;
  for (const block of fs.readFileSync(file, 'utf8').split(/^(?=- id: )/m)) {
    const id = block.match(/^- id: (dq-\d+)\s*$/m)?.[1];
    if (!id) continue;
    const entry = { id };
    for (const m of block.matchAll(/^ {2}([a-z_]+):[ \t]*(.*?)\s*$/gm)) {
      if (!(m[1] in entry)) entry[m[1]] = nullish(m[2]) ? null : scalar(m[2]);
    }
    entries.set(id, entry);
  }
  return entries;
}

/**
 * The roles a queue entry's `owner` field names: `owner`,
 * `owner; human methodologist`, `bilingual experts (Hebrew, Russian); owner`,
 * `owner, with the bilingual experts` -> lower-case role names.
 */
export function ownerRoles(owner) {
  if (!owner) return [];
  return String(owner).replace(/\([^)]*\)/g, '').split(/[;,]/)
    .map((s) => s.trim().toLowerCase().replace(/^with\s+/, '').replace(/^the\s+/, '').trim()).filter(Boolean);
}

/**
 * Whether a log entry is a valid delegated decision: it names
 * `delegated_under: dl-X`, and dl-X is a log entry decided by the owner
 * that delegates (`delegates_to`). Returns null when valid, else the reason.
 */
export function delegationProblem(logged, log) {
  if (!logged?.delegated_under) return 'it names no delegation';
  const delegation = log.get(logged.delegated_under);
  if (!delegation) return `its delegation ${logged.delegated_under} is not in the log`;
  if (delegation.decided_by !== 'owner') return `its delegation ${logged.delegated_under} is decided by ${delegation.decided_by}, not the owner`;
  if (!delegation.delegates_to) return `${logged.delegated_under} delegates nothing (no delegates_to)`;
  return null;
}

/**
 * The decided answer to a queue entry, when the driver may apply it
 * (ADR-004, Accepting a decision):
 *
 * - the entry has `status: decided` and `decided_in: dl-N`;
 * - dl-N is in the log and its `queue_entry` is this entry;
 * - dl-N is decided by a role the entry's `owner` names, or it is a
 *   delegated decision (`delegated_under` a delegation by the owner) and the
 *   entry's owner includes `owner`.
 *
 * Returns `{ ok: true, id, queue, option, basis, decided_by, delegated_under,
 * reopens, unit_choices }` (delegated_under null for a direct decision) or
 * `{ ok: false, reason }`. A delegated decision is accepted as such: callers
 * record `delegated_under` wherever they use it.
 */
export function acceptDecision(entry, log) {
  if (!entry) return { ok: false, reason: 'no queue entry' };
  if (entry.status !== 'decided') return { ok: false, reason: `${entry.id} is ${entry.status ?? 'without a status'}` };
  const id = entry.decided_in;
  if (!id || !/^dl-\d+$/.test(id)) return { ok: false, reason: `${entry.id} is decided but names no decided_in` };
  const logged = log.get(id);
  if (!logged) return { ok: false, reason: `${entry.id}: ${id} is not in the decision log` };
  if (logged.queue_entry !== entry.id) return { ok: false, reason: `${id} answers ${logged.queue_entry ?? 'no queue entry'}, not ${entry.id}` };
  const roles = ownerRoles(entry.owner);
  const decidedBy = String(logged.decided_by).toLowerCase();
  let delegatedUnder = null;
  if (!roles.includes(decidedBy)) {
    if (!logged.delegated_under) return { ok: false, reason: `${id} is decided by ${logged.decided_by}; ${entry.id} belongs to ${entry.owner}` };
    const problem = delegationProblem(logged, log);
    if (problem) return { ok: false, reason: `${id} is delegated, but ${problem}` };
    if (!roles.includes('owner')) return { ok: false, reason: `${id} is delegated by the owner, but ${entry.id} belongs to ${entry.owner}, not the owner` };
    delegatedUnder = logged.delegated_under;
  }
  return {
    ok: true, id, queue: entry.id, option: logged.option, basis: logged.basis, decided_by: logged.decided_by,
    delegated_under: delegatedUnder, reopens: logged.reopens, unit_choices: logged.unit_choices,
  };
}

/** A short mark for a decision in reports and remarks: "dl-N (delegated under dl-X, not the owner's own judgement)". */
export function decisionMark(d) {
  return d.delegated_under ? `${d.id} (delegated under ${d.delegated_under}; not the owner's own judgement)` : `${d.id} (${d.decided_by})`;
}

/** The record a file carries of the decision it applies: `{ id, queue_entry, option, decided_by, delegated_under }`. */
export function decisionRecord(d) {
  return { id: d.id, queue_entry: d.queue, option: d.option, decided_by: d.decided_by, delegated_under: d.delegated_under };
}
