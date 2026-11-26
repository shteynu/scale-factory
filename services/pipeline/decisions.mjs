import fs from 'node:fs';

/**
 * Reads the decision log (`decisions/log.yaml`) into a map from entry id to
 * `{ decided_by, decided_at, option, queue_entry, text, delegated_under,
 * delegates_to, basis, reopens, unit_choices, supersedes, provisional, audit }`.
 * The coordinator needs `decided_by` (and, for a delegated decision,
 * `delegated_under`) to check that a person's transition cites a real
 * decision by the right owner; the analysis and the assembler also check
 * what a decision is about (its queue entry, or the text of the entry); the
 * driver applies a decided answer (ADR-004).
 *
 * The log's format is fixed (human-gates, references/decision-record.md):
 * a YAML list whose entries start with `- id:` and carry `decided_by:` as a
 * top-level key. This reader handles exactly that shape: single-line values,
 * plain or quoted; `reopens` as a flow list `[a, b]`; `unit_choices` as a
 * flow map `{u-1: proposed, u-2: a}`. It refuses an entry it cannot read
 * rather than guessing: a folded or literal value (`>`, `|`) and a field it
 * reads that is left empty with its value on the lines below. A missing
 * file is an empty log.
 *
 * With `{ strict: false }` (the driver) an entry it cannot read is left out
 * and listed in the map's `problems` (`[{ id, reason }]`), so that one
 * unreadable entry holds that entry only; by default it throws.
 */
const FIELDS = ['decided_by', 'decided_at', 'option', 'queue_entry', 'delegated_under', 'delegates_to', 'basis', 'reopens', 'unit_choices', 'supersedes', 'provisional', 'audit'];

export function loadDecisionLog(file, { strict = true } = {}) {
  const entries = new Map();
  const problems = [];
  Object.defineProperty(entries, 'problems', { value: problems, enumerable: false });
  if (!fs.existsSync(file)) return entries;
  const done = (entry) => {
    try {
      if (entry.problem) throw new Error(entry.problem);
      finish(entry, entries);
    } catch (error) {
      if (strict) throw error;
      problems.push({ id: entry.id, reason: error.message });
    }
  };
  let current = null;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const start = line.match(/^- id:\s*(\S+)\s*$/);
    if (start) {
      if (current) done(current);
      current = { id: start[1], lines: [line] };
      continue;
    }
    if (current) current.lines.push(line);
    const field = line.match(new RegExp(`^ {2}(${FIELDS.join('|')}):\\s*(.*?)\\s*$`));
    if (current && field) {
      if (field[2] === '' || /^[>|][-+0-9]*$/.test(field[2])) current.problem ??= `decision log entry ${current.id}: ${field[1]} is not a single-line value; the reader does not guess at block values`;
      else current[field[1]] = field[2];
    }
  }
  if (current) done(current);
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
    decided_at: nullish(entry.decided_at) ? null : scalar(entry.decided_at),
    option: nullish(entry.option) ? null : scalar(entry.option),
    queue_entry: entry.queue_entry && entry.queue_entry !== 'null' ? entry.queue_entry : null,
    text: entry.lines.join('\n'),
    delegated_under: nullish(entry.delegated_under) ? null : scalar(entry.delegated_under),
    delegates_to: nullish(entry.delegates_to) ? null : scalar(entry.delegates_to),
    basis: nullish(entry.basis) ? null : scalar(entry.basis),
    reopens: flowList(entry.id, entry.reopens),
    unit_choices: flowMap(entry.id, entry.unit_choices),
    supersedes: nullish(entry.supersedes) ? null : scalar(entry.supersedes),
    provisional: scalar(entry.provisional) === 'true',
    audit: nullish(entry.audit) ? null : scalar(entry.audit),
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
 * `delegated_under: dl-X`; dl-X is a log entry decided by the owner that
 * delegates (`delegates_to`); the entry is decided by that delegate
 * (`decided_by` starts with dl-X's `delegates_to` and names dl-X); and it is
 * not dated before its delegation. Returns null when valid, else the reason.
 */
export function delegationProblem(logged, log) {
  if (!logged?.delegated_under) return 'it names no delegation';
  const delegation = log.get(logged.delegated_under);
  if (!delegation) return `its delegation ${logged.delegated_under} is not in the log`;
  if (delegation.decided_by !== 'owner') return `its delegation ${logged.delegated_under} is decided by ${delegation.decided_by}, not the owner`;
  if (!delegation.delegates_to) return `${logged.delegated_under} delegates nothing (no delegates_to)`;
  const by = String(logged.decided_by);
  if (!by.startsWith(delegation.delegates_to) || !named(by, logged.delegated_under)) {
    return `it is decided by ${by}, not by the delegate ${logged.delegated_under} names (${delegation.delegates_to}, under ${logged.delegated_under})`;
  }
  if (logged.decided_at && delegation.decided_at && logged.decided_at < delegation.decided_at) return `it is dated ${logged.decided_at}, before its delegation ${logged.delegated_under} (${delegation.decided_at})`;
  return null;
}
const named = (text, id) => new RegExp(`(^|[^\\w-])${id}([^\\w-]|$)`).test(text);

/**
 * The co-owners beside the owner on whose entries a delegated answer may
 * stand (the coordinating session's scope ruling on the review of dq-027,
 * finding B1): the human methodologist, who acts only at calibration and at
 * the audit at the end (binding). Such an answer stays provisional until
 * the methodologist confirms it at audit.
 */
export const DELEGABLE_CO_OWNERS = [/^human methodologist( at audit)?$/];
export const AUDIT_MARK = "methodologist's confirmation at audit: not yet";
export const CO_OWNED_REFUSAL = "waiting: delegated answer on a co-owned entry; needs the owner's own answer or a scope ruling";

/**
 * The scope of the owner's delegation over a queue entry, by its `owner`
 * field (the one place the scope rule lives): `{ ok: true, audit: false }`
 * when the owner owns it alone; `{ ok: true, audit: true }` when the only
 * co-owners are in DELEGABLE_CO_OWNERS (the answer stays provisional,
 * marked AUDIT_MARK); else `{ ok: false, reason }` (the entry waits for
 * the owner's own answer, or a wider scope ruling).
 */
export function delegationScope(entry) {
  // A parenthesis may hide a co-owner ("owner (with the bilingual experts)"): such a field is read closed.
  if (/[()]/.test(String(entry?.owner ?? ''))) return { ok: false, reason: `${CO_OWNED_REFUSAL} (${entry.id}: ${entry.owner}; an owner field with parentheses is read as co-owned)` };
  const roles = ownerRoles(entry?.owner);
  if (!roles.includes('owner')) return { ok: false, reason: `${entry?.id ?? 'the entry'} belongs to ${entry?.owner ?? 'nobody'}, not the owner; the owner's delegation does not reach it` };
  const others = roles.filter((r) => r !== 'owner');
  if (others.every((r) => DELEGABLE_CO_OWNERS.some((re) => re.test(r)))) return { ok: true, audit: others.length > 0 };
  return { ok: false, reason: `${CO_OWNED_REFUSAL} (${entry.id}: ${entry.owner})` };
}

/** How much a log entry's own authority weighs: a person's own decision over a delegated one. */
const weight = (logged) => (logged.delegated_under ? 1 : 2);

/**
 * Why `logged`'s `supersedes` may not stand (null when it may, or when it
 * supersedes nothing): the superseded entry is in the log, answers the same
 * queue entry, and was not decided with more authority (a person's own
 * decision is not narrowed or cancelled by a delegated one). Whether the
 * superseding entry is itself accepted is checked by its user
 * (acceptDecision, supersedeProblem).
 */
export function supersedeTargetProblem(logged, log) {
  if (!logged?.supersedes) return null;
  const old = log.get(logged.supersedes);
  if (!old) return `it supersedes ${logged.supersedes}, which is not in the log`;
  if (old.queue_entry !== logged.queue_entry) return `it supersedes ${logged.supersedes}, which answers ${old.queue_entry ?? 'no queue entry'}, not ${logged.queue_entry ?? 'no queue entry'}`;
  if (weight(logged) < weight(old)) return `it is a delegated answer and supersedes ${logged.supersedes}, ${old.decided_by}'s own decision`;
  return null;
}

/**
 * Whether log entry `id`'s `supersedes` stands (null when it does): its
 * target passes supersedeTargetProblem, and the entry itself is accepted:
 * its queue entry is decided in it, or in an entry that validly supersedes
 * it (acceptDecision), or, with no queue entry, it is the owner's own
 * decision.
 */
export function supersedeProblem(id, log, queue) {
  const logged = log.get(id);
  const target = supersedeTargetProblem(logged, log);
  if (target) return `${id}: ${target}`;
  if (logged.queue_entry) {
    const acc = acceptDecision(queue?.get(logged.queue_entry), log);
    if (!acc.ok) return `${id} is not accepted: ${acc.reason}`;
    // Decided in it, or in a later entry that validly supersedes it.
    if (!acc.lineage.includes(id)) return `${id} is not accepted: ${logged.queue_entry} is decided in ${acc.id}`;
    return null;
  }
  return logged.decided_by === 'owner' && !logged.delegated_under ? null : `${id} has no queue entry and is not the owner's own decision`;
}

/** A log entry and the entries it validly supersedes, newest first (`supersedes: dl-N`; supersedeTargetProblem). */
export function lineage(log, id) {
  const out = [];
  for (let cur = id; cur && !out.includes(cur); cur = log.get(cur)?.supersedes) {
    out.push(cur);
    if (!log.get(cur) || supersedeTargetProblem(log.get(cur), log)) break;
  }
  return out;
}

/**
 * The decided answer to a queue entry, when the driver may apply it
 * (ADR-004, Accepting a decision):
 *
 * - the entry has `status: decided` and `decided_in: dl-N`;
 * - dl-N is in the log and its `queue_entry` is this entry;
 * - dl-N names no delegation and is decided by a role the entry's `owner`
 *   names (compared exactly); or it names one (`delegated_under`), the
 *   delegation is valid (delegationProblem) and the entry is in its scope
 *   (delegationScope).
 *
 * Returns `{ ok: true, id, queue, option, basis, decided_by,
 * delegated_under, reopens, unit_choices, provisional, audit, lineage }`
 * (delegated_under null for a direct decision; provisional and audit set
 * for a delegated answer on an entry the methodologist co-owns, or when the
 * log entry says so) or `{ ok: false, reason }`. Callers record the
 * delegation and the audit mark wherever they use the decision.
 */
export function acceptDecision(entry, log) {
  if (!entry) return { ok: false, reason: 'no queue entry' };
  if (entry.status !== 'decided') return { ok: false, reason: `${entry.id} is ${entry.status ?? 'without a status'}` };
  const id = entry.decided_in;
  if (!id || !/^dl-\d+$/.test(id)) return { ok: false, reason: `${entry.id} is decided but names no decided_in` };
  const logged = log.get(id);
  const unreadable = log.problems?.find((p) => p.id === id);
  if (!logged) return { ok: false, reason: unreadable ? `${entry.id}: ${unreadable.reason}` : `${entry.id}: ${id} is not in the decision log` };
  if (logged.queue_entry !== entry.id) return { ok: false, reason: `${id} answers ${logged.queue_entry ?? 'no queue entry'}, not ${entry.id}` };
  const superseding = supersedeTargetProblem(logged, log);
  if (superseding) return { ok: false, reason: `${id}: ${superseding}` };
  let audit = false;
  if (!logged.delegated_under) {
    if (!ownerRoles(entry.owner).includes(logged.decided_by)) return { ok: false, reason: `${id} is decided by ${logged.decided_by}; ${entry.id} belongs to ${entry.owner}` };
  } else {
    const problem = delegationProblem(logged, log);
    if (problem) return { ok: false, reason: `${id} is delegated, but ${problem}` };
    const scope = delegationScope(entry);
    if (!scope.ok) return { ok: false, reason: `${id} is delegated by the owner: ${scope.reason}` };
    audit = scope.audit;
  }
  const pendingAudit = audit || /not yet/i.test(logged.audit ?? '');
  return {
    ok: true, id, queue: entry.id, option: logged.option, basis: logged.basis, decided_by: logged.decided_by,
    delegated_under: logged.delegated_under ?? null, reopens: logged.reopens, unit_choices: logged.unit_choices,
    provisional: pendingAudit || logged.provisional, audit: pendingAudit ? AUDIT_MARK : null, lineage: lineage(log, id),
  };
}

/** A short mark for a decision in reports and remarks: "dl-N (delegated under dl-X, not the owner's own judgement; ...)". */
export function decisionMark(d) {
  const marks = [
    ...(d.delegated_under ? [`delegated under ${d.delegated_under}; not the owner's own judgement`] : [d.decided_by]),
    ...(d.audit ? [`provisional; ${d.audit}`] : (d.provisional ? ['provisional'] : [])),
  ];
  return `${d.id} (${marks.join('; ')})`;
}

/**
 * The record a file carries of the decision it applies: `{ id, queue_entry,
 * option, decided_by, delegated_under }`, plus `provisional: true` and
 * `audit` (AUDIT_MARK) when the decision waits for the methodologist's audit.
 */
export function decisionRecord(d) {
  return {
    id: d.id, queue_entry: d.queue, option: d.option, decided_by: d.decided_by, delegated_under: d.delegated_under,
    ...(d.provisional ? { provisional: true } : {}), ...(d.audit ? { audit: d.audit } : {}),
  };
}

/**
 * Who stands behind a queue entry's provisional choice of a translation
 * (review of dq-027, I2; re-review, important 3). The choice rests on the
 * binding's provisional allowance ("Choose a translation - panel; bilingual
 * experts confirm - provisional allowed: yes"), not on the delegated-answer
 * scope (delegationScope is not asked); what this checks is who set it, in
 * a fixed form: the entry's `provisional_by: dl-N`, else the first `dl-N`
 * of its `provisional_basis`, must be a log entry decided by the owner
 * with `delegates_to` (the owner's delegation, under which the coordinating
 * session ordered the choice). A mention of a delegation later in the text
 * does not count. Returns `{ ok: true, by }` or `{ ok: false, reason }`.
 */
export function provisionalAuthority(entry, log) {
  const token = entry?.provisional_choice;
  if (!token) return { ok: false, reason: `${entry?.id} names no provisional choice` };
  const by = entry.provisional_by ?? String(entry.provisional_basis ?? '').match(/dl-\d+/)?.[0];
  if (!by) return { ok: false, reason: `${entry.id}'s provisional choice ${token} names no log entry (provisional_by, or the first dl-N of provisional_basis); it is not applied` };
  const d = log.get(by);
  if (!d || d.decided_by !== 'owner' || !d.delegates_to) return { ok: false, reason: `${entry.id}'s provisional choice ${token} is set under ${by}, which is not the owner's delegation; it is not applied` };
  return { ok: true, by };
}
