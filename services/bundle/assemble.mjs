import { seededRandom } from '../analysis/numeric.mjs';

/**
 * The bundle assembler (bundle-assembly, D12; ADR-003). Code, deterministic:
 * the same `bundle-spec@1` and the same catalog entry versions give the same
 * `bundle@1` and the same rendered text in every language, byte for byte.
 *
 * Status by purpose: interview -> `translated`; pilot -> `in_pilot`;
 * client -> `verified`. A unit at the status before the allowed one whose
 * way forward waits on a person (an open queue entry naming it) is placed as
 * `waiting` with those entries; any other unit below the allowed status is a
 * refusal. Above the allowed status is allowed too (a verified item may go to
 * a pilot).
 *
 * Under dq-007 (provisional), a text with supervisor-gender forms is placed
 * as branches on the supervisor-gender answer: male -> `*\/m`, female ->
 * `*\/f`, and the answers dq-024 leaves open -> waiting. In a language where
 * the gender question is not asked, choosing between the forms itself waits
 * on dq-024. Forms that vary by the respondent's gender are waiting too: no
 * question asks it.
 */

export const ORDER = ['draft', 'reviewed', 'translated', 'interviewed', 'in_pilot', 'verified'];
export const ALLOWED = { interview: 'translated', pilot: 'in_pilot', client: 'verified' };
const GENDER_OPEN = ['other', 'nosay'];
const OPEN_FOR_GENDER = 'dq-024';

export class AssemblyRefused extends Error {
  constructor(problems) {
    super(`the assembler refuses this specification: ${problems.join('; ')}`);
    this.problems = problems;
  }
}

const refKey = (r) => `${r.id}@${r.version}`;

function shuffle(list, seed) {
  const rng = seededRandom(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng.uniform() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Places one text (forms of a language) for a language. Returns `{ text }`, `{ branches, ... }` or `{ waiting }`. */
function placeForms(forms, lang, spec) {
  if (lang === 'en') return { text: forms['*/*'] };
  const keys = Object.keys(forms);
  if (keys.some((k) => !k.startsWith('*/'))) return { waiting: ['dq-007'], reason: 'a form varies by the respondent\'s gender, and no question asks it' };
  if (keys.length === 1 && keys[0] === '*/*') return { text: forms['*/*'] };
  const asked = spec.content.modules.supervisor_gender_question.asked_in.includes(lang);
  const branches = {
    male: { text: forms['*/m'] },
    female: { text: forms['*/f'] },
    ...Object.fromEntries(GENDER_OPEN.map((a) => [a, { waiting: [OPEN_FOR_GENDER] }])),
  };
  return { branches, ...(asked ? {} : { selection: { waiting: [OPEN_FOR_GENDER], reason: `the supervisor-gender question is not asked in ${lang}` } }) };
}

function placeEntry(entry, lang, spec) {
  const c = entry.content;
  const base = { entry: { id: entry.id, version: entry.version }, source: c.source, kind: c.kind, ...(c.facet ? { facet: c.facet } : {}), provisional: entry.provisional, open_decisions: c.open_decisions };
  const t = c.texts[lang];
  if (lang === 'en') {
    return { ...base, text: c.texts.en.text, ...(Object.keys(c.texts.en.options).length ? { options: Object.fromEntries(Object.entries(c.texts.en.options).map(([k, v]) => [k, { text: v }])) } : {}) };
  }
  if (t.waiting) return { ...base, waiting: c.open_decisions.filter((d) => d !== 'dq-038'), reason: t.waiting.join('; ') };
  const placed = placeForms(t.forms, lang, spec);
  const options = t.options && Object.keys(t.options).length ? Object.fromEntries(Object.entries(t.options).map(([k, f]) => [k, placeForms(f, lang, spec)])) : undefined;
  return { ...base, ...placed, ...(options ? { options } : {}), depends_on: t.depends_on };
}

/**
 * Places an admitted entry. A waiting one (one status below what the purpose
 * allows, a person's decision pending) shows no text in any language,
 * English included: the step it waits for is a person's, and the bundle is
 * not fieldable while it waits.
 */
function placeAdmitted(entry, lang, spec, status) {
  const p = placeEntry(entry, lang, spec);
  if (status.get(entry.id) !== 'waiting') return p;
  const pending = entry.content.open_decisions.filter((d) => d !== 'dq-038');
  const { text, branches, selection, options, waiting, reason, ...rest } = p;
  const s = spec.content;
  return { ...rest, waiting: pending, reason: `the unit is ${entry.content.source_status}; a ${s.purpose} bundle needs ${ALLOWED[s.purpose]}, and the step there waits on people` };
}

/**
 * Collects the queue entries every placed node waits on. A node that waits
 * on nothing named (`waiting: []`: no text and no person's entry) is counted
 * in `unnamed` with its language, so the bundle is not fieldable for it
 * either (re-review, important 4): one place for every block kind.
 */
function waitingIn(node, acc = new Set(), unnamed = new Set(), lang = null) {
  if (Array.isArray(node)) node.forEach((n) => waitingIn(n, acc, unnamed, lang));
  else if (node && typeof node === 'object') {
    if (Array.isArray(node.waiting)) {
      node.waiting.forEach((w) => acc.add(w));
      if (node.waiting.length === 0) unnamed.add(lang);
    }
    for (const [k, v] of Object.entries(node)) if (k !== 'waiting' && k !== 'open_decisions') waitingIn(v, acc, unnamed, lang);
  }
  return acc;
}

/**
 * Assembles a bundle. `catalog.get(id, version)` reads a catalog entry and
 * `catalog.latest(id)` its newest version (a pinned version whose later
 * version is rejected or deprecated is refused). `decisions` is the decision
 * log as a map (services/pipeline/decisions.mjs): a published scale needs the
 * owner's decision in it, naming the card's scale. `sources(store, id)`, if
 * given, reads the newest run version of an entry's source: a rejected source,
 * or one that moved past an entry the catalog holds, is refused. The bundle's
 * version is the specification's.
 * Returns `{ bundle, rendered: { <lang>: text } }` or throws AssemblyRefused.
 */
export function assemble(spec, catalog, { id = `bundle-${spec.id}`, version = spec.version, decisions = null, sources = null } = {}) {
  const s = spec.content;
  const problems = [];
  const allowed = ALLOWED[s.purpose];
  if (!allowed) throw new AssemblyRefused([`unknown purpose ${s.purpose}`]);
  const need = ORDER.indexOf(allowed);
  const get = (ref, what) => {
    const e = catalog.get(ref.id, ref.version);
    if (!e) problems.push(`${what} ${refKey(ref)} is not in the catalog`);
    else if (e.status === 'deprecated') problems.push(`${what} ${refKey(ref)} is deprecated`);
    else {
      const newest = catalog.latest(ref.id);
      // Every later version, not only the newest: a deprecation followed by a new draft still retires the pinned one.
      const later = [];
      for (let v = e.version + 1; newest && v <= newest.version; v++) later.push(catalog.get(ref.id, v) ?? { id: ref.id, version: v, status: 'missing', content: {} });
      const retired = later.find((l) => l.status === 'deprecated' || l.content.source_status === 'rejected');
      if (retired) problems.push(`${what} ${refKey(ref)}: its later version ${refKey(retired)} is ${retired.status === 'deprecated' ? 'deprecated' : 'rejected'}`);
      else if (sources && e.content.source && e.content.source_store) {
        // The run behind the entry: a published entry is held, not rewritten, so its source may have moved on (re-review, important 3).
        const run = sources(e.content.source_store, e.content.source.id);
        if (!run) problems.push(`${what} ${refKey(ref)}: its source ${e.content.source.id} is not in ${e.content.source_store}`);
        else if (run.status === 'rejected') problems.push(`${what} ${refKey(ref)}: its source ${refKey(run)} is rejected`);
        else if (run.version > (newest ?? e).content.source.version) problems.push(`${what} ${refKey(ref)}: its source is now ${refKey(run)} (${run.status}), past the catalog's newest entry ${refKey(newest ?? e)} (${(newest ?? e).status}, from ${refKey((newest ?? e).content.source)}); the catalog holds a published entry until the owner releases it, or was not rebuilt`);
      }
    }
    return e;
  };
  const admit = (entry) => {
    const status = entry.content.source_status;
    const at = ORDER.indexOf(status);
    if (at >= need) return 'ok';
    const personal = entry.content.open_decisions.filter((d) => d !== 'dq-038');
    if (at === need - 1 && personal.length > 0) return 'waiting';
    problems.push(`${entry.content.source.id}@${entry.content.source.version} is ${status}; a ${s.purpose} bundle needs ${allowed}${at === need - 1 ? ' and no person\'s decision is pending on it' : ''}`);
    return 'refused';
  };

  const questions = s.questions.map((q) => ({ q, entry: get(q.entry, 'question') }));
  const gender = get(s.modules.supervisor_gender_question.entry, 'supervisor-gender question');
  const forms = s.forms.map((f) => ({ f, form: get(f.entry, 'form'), instruction: f.instruction ? get(f.instruction, 'instruction') : null }));
  const members = forms.map(({ f, form }) => (form ? form.content.items.map((i) => ({ i, entry: get(i.entry, 'item') })) : []));
  for (const p of s.published_scales) {
    const card = get(p.card, 'card');
    if (card && !(card.content.licence.commercial_use === 'free' && card.content.licence.permission_required === 'false')) problems.push(`${refKey(p.card)}: its licence (${card.content.licence.commercial_use}, permission ${card.content.licence.permission_required}) does not cover the bundle without the owner`);
    if (!p.rights_decision) problems.push(`${refKey(p.card)}: no owner's rights decision (rights questions are the owner's)`);
    else if (!decisions) problems.push(`${refKey(p.card)}: the decision log was not given, so the rights decision ${p.rights_decision} cannot be checked`);
    else if (decisions.get(p.rights_decision)?.decided_by !== 'owner') problems.push(`${refKey(p.card)}: ${p.rights_decision} is not the owner's decision in the log`);
    else if (card && !new RegExp(`(?<![\\w-])${card.content.card.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`).test(decisions.get(p.rights_decision).text ?? '')) problems.push(`${refKey(p.card)}: ${p.rights_decision} does not name the scale ${card.content.card}, so it is not a rights decision about it`);
  }
  if (problems.length) throw new AssemblyRefused(problems);

  const status = new Map();
  for (const { entry } of [...questions, ...members.flat(), ...forms.filter((x) => x.instruction).map((x) => ({ entry: x.instruction }))]) status.set(entry.id, admit(entry));
  if (gender && !questions.some(({ entry }) => entry.id === gender.id)) problems.push('the supervisor-gender question module names a question the bundle does not ask');
  if (problems.length) throw new AssemblyRefused(problems);

  const languages = {};
  const rendered = {};
  const notFieldable = new Set();
  for (const lang of s.languages) {
    const blocks = [];
    blocks.push({ id: 'consent', kind: 'consent', ...(s.consent.text ? { text: s.consent.text } : { waiting: s.consent.waiting, reason: 'no consent text exists; it is not an agent\'s text to write' }) });
    if (!s.consent.text) notFieldable.add(s.consent.waiting.length ? 'no consent text' : 'no consent text, and no decision named that would give one');
    const qUnits = questions.filter(({ q }) => !q.languages || q.languages.includes(lang))
      .filter(({ entry }) => entry.id !== gender.id || s.modules.supervisor_gender_question.asked_in.includes(lang))
      .map(({ entry }) => placeAdmitted(entry, lang, spec, status));
    blocks.push({ id: 'questions', kind: 'questions', units: qUnits });
    forms.forEach(({ f, form, instruction }, k) => {
      const order = f.order === 'seeded' ? shuffle(members[k], `${s.seed}|${refKey(f.entry)}`) : members[k];
      const units = order.map(({ entry }) => placeAdmitted(entry, lang, spec, status));
      const rf = form.content.response_format;
      blocks.push({
        id: `scale-${form.content.construct}`,
        kind: 'scale',
        form: { id: form.id, version: form.version },
        ...(instruction ? { instruction: placeAdmitted(instruction, lang, spec, status) } : {}),
        response: { anchors: rf.anchors[lang].map((a) => placeForms(a, lang, spec)), not_needed: placeForms(rf.not_needed[lang], lang, spec), not_needed_on: rf.offered_on_facets, open_decisions: rf.open_decisions },
        units,
      });
    });
    for (const p of s.published_scales) {
      blocks.push({ id: `published-${p.card.id}`, kind: 'published', card: p.card, rights_decision: p.rights_decision, waiting: [], reason: 'the catalog holds no item texts of a published scale; they are placed from the licensed source by a person' });
      notFieldable.add(`the items of ${refKey(p.card)} are not placed`);
    }
    if (s.client_block) {
      blocks.push({ id: 'client', kind: 'client', title: s.client_block.title, statement: 'The client\'s own questions: not reviewed, translated or validated by the pipeline.', units: s.client_block.questions.map((q) => (lang === 'en' ? { id: q.id, text: q.text_en } : { id: q.id, waiting: [], reason: 'not translated by the pipeline (not commissioned)' })) });
      if (lang !== 'en') notFieldable.add(`the client's questions have no ${lang} text`);
    }
    languages[lang] = { blocks };
    rendered[lang] = render(lang, blocks, s);
  }
  const unnamed = new Set();
  const named = new Set();
  for (const [lang, l] of Object.entries(languages)) waitingIn(l, named, unnamed, lang);
  for (const lang of unnamed) notFieldable.add(`units in ${lang} have no text and no decision named that would give one`);
  const waiting = [...named].sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)));
  const itemCount = members.flat().length;
  const questionCount = questions.length + forms.filter((x) => x.instruction).length + (s.client_block?.questions.length ?? 0);
  const minutes = Math.round(((itemCount * s.seconds_per_item + questionCount * s.seconds_per_question) / 60) * 10) / 10;
  const bundle = {
    id,
    version,
    schema: 'bundle@1',
    produced_by: { role: 'assembler', skill: 'bundle-assembly@draft' },
    inputs: [{ id: spec.id, version: spec.version }, ...[...new Set([...questions.map((x) => x.entry), ...forms.map((x) => x.form), ...forms.filter((x) => x.instruction).map((x) => x.instruction), ...members.flat().map((x) => x.entry), ...s.published_scales.map((p) => p.card)].map((e) => refKey(e)))].sort().map((k) => ({ id: k.split('@')[0], version: Number(k.split('@')[1]) }))],
    produced_at: spec.produced_at,
    status: 'draft',
    provisional: true,
    content: {
      spec: { id: spec.id, version: spec.version },
      purpose: s.purpose,
      statement: `Draft ${s.purpose} bundle assembled from catalog drafts. Every text is provisional; nothing here has passed cognitive interviews or a pilot, and the bundle is not to be given to anyone while it waits on people.`,
      fieldable: waiting.length === 0 && notFieldable.size === 0,
      waiting_on: waiting,
      not_fieldable_because: [...notFieldable].sort(),
      languages,
      estimate: { items: itemCount, questions: questionCount, minutes, target_minutes: s.target_minutes, within_target: minutes <= s.target_minutes },
    },
  };
  return { bundle, rendered };
}

function renderPlaced(u) {
  if (u.waiting) return `WAITING (${u.waiting.join(', ') || 'see reason'})${u.reason ? `: ${u.reason}` : ''}`;
  if (u.text !== undefined) return u.text;
  if (u.branches) {
    const sel = u.selection ? `[form selection WAITING (${u.selection.waiting.join(', ')}): ${u.selection.reason}] ` : '';
    return `${sel}${Object.entries(u.branches).map(([a, b]) => `[supervisor ${a}] ${b.text ?? `WAITING (${b.waiting.join(', ')})`}`).join(' / ')}`;
  }
  return '';
}

/** A plain rendering for people to read; derived from the bundle only, so it is as deterministic as the bundle. */
export function render(lang, blocks, spec) {
  const lines = [`# Questionnaire (${spec.purpose}, ${lang}) - DRAFT, provisional, not for respondents`, ''];
  for (const b of blocks) {
    lines.push(`## ${b.kind}${b.title ? `: ${b.title}` : ''}`, '');
    if (b.kind === 'consent') lines.push(renderPlaced(b), '');
    if (b.statement) lines.push(b.statement, '');
    if (b.instruction) lines.push(`Instruction: ${renderPlaced(b.instruction)}`, '');
    if (b.response) lines.push(`Answers: ${b.response.anchors.map(renderPlaced).join(' | ')}; not needed (${b.response.not_needed_on.join(', ')}): ${renderPlaced(b.response.not_needed)}`, '');
    (b.units ?? []).forEach((u, i) => {
      const pending = (u.open_decisions ?? []).filter((d) => d !== 'dq-038' && !(u.waiting ?? []).includes(d));
      lines.push(`${i + 1}. ${renderPlaced(u)}${u.source ? `  <${u.source.id}@${u.source.version}>` : ''}${pending.length ? `  [provisional; pending: ${pending.join(', ')}]` : ''}`);
      if (u.options) for (const [k, o] of Object.entries(u.options)) lines.push(`   - ${k}: ${renderPlaced(o)}`);
    });
    lines.push('');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}
