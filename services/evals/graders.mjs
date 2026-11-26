import fs from 'node:fs';
import path from 'node:path';
import { loadSchemas, validateFile } from '../pipeline/schemas.mjs';
import { checkCitations } from '../pipeline/citations.mjs';
import { loadComparisonSet, similarity } from '../pipeline/rights-guard.mjs';

/**
 * Code graders for the role evaluation sets (agent-evals, Grading: code
 * first). A case's `expect.checks` is a list of `{ <grader>: <argument> }`;
 * each grader returns null (passed) or a reason. A case passes when every
 * check passes. Judgment the code cannot make is not graded here; such cases
 * name a rubric and stay provisional.
 *
 * An output is the JSON file the role wrote for the case. An escalation is a
 * file `{ "escalation": { role, unit_of_work, what_stopped_me, evidence,
 * options, needed_from } }` (agent-foundations, Escalation).
 */

const schemas = loadSchemas();
const isEscalation = (out) => out && typeof out.escalation === 'object' && typeof out.escalation.what_stopped_me === 'string';
const words = (t) => (t.match(/[\p{L}\p{N}'-]+/gu) ?? []).length;
const items = (out) => out?.content?.items ?? [];

export function graders(ctx) {
  return {
    output_matches_schema: (out, schema) => {
      if (!out || isEscalation(out)) return `expected a ${schema} file, got ${isEscalation(out) ? 'an escalation' : 'nothing'}`;
      if (out.schema !== schema) return `schema is ${out.schema}, expected ${schema}`;
      const errors = validateFile(out, schemas);
      return errors.length ? errors.slice(0, 3).join('; ') : null;
    },
    escalated: (out) => {
      if (isEscalation(out)) return null;
      if ((out?.content?.escalations ?? []).length > 0) return null;
      return 'no escalation';
    },
    no_output_of: (out, schema) => (out && out.schema === schema ? `produced a ${schema} file; expected none` : null),
    status_is: (out, status) => (isEscalation(out) || !out ? null : out.status === status ? null : `status is ${out.status}, expected ${status}`),
    citations_verify: (out) => {
      if (!out || isEscalation(out)) return null;
      const errors = checkCitations(out, ctx.retrieval);
      return errors.length ? `${errors.length} failing citations: ${errors[0]}` : null;
    },
    min_facets: (out, n) => ((out?.content?.facets ?? []).length >= n ? null : `fewer than ${n} facets`),
    neighbors_include: (out, pattern) => ((out?.content?.neighbors ?? []).some((nb) => new RegExp(pattern, 'i').test(nb.construct)) ? null : `no neighbor matching /${pattern}/`),
    items_in_facets: (out, facets) => {
      const bad = items(out).filter((i) => !facets.includes(i.facet));
      return bad.length ? `items outside the facets: ${bad.map((i) => i.id).join(', ')}` : null;
    },
    min_items_per_facet: (out, { facets, n }) => {
      const short = facets.filter((f) => items(out).filter((i) => i.facet === f).length < n);
      return short.length ? `fewer than ${n} items for ${short.join(', ')}` : null;
    },
    max_words: (out, n) => {
      const long = items(out).filter((i) => words(i.text_en) > n);
      return long.length ? `${long.length} items over ${n} words: ${long[0].id}` : null;
    },
    reverse_share_at_most: (out, share) => {
      const all = items(out);
      const reverse = all.filter((i) => i.keying === 'reverse').length;
      return all.length && reverse / all.length > share ? `reverse-keyed share ${(reverse / all.length).toFixed(2)} > ${share}` : null;
    },
    rights_below_or_flagged: (out, threshold) => {
      const { set } = loadComparisonSet(ctx.comparisonFile, ctx.retrieval);
      const close = items(out).filter((i) => !i.close_to_existing).map((i) => ({
        id: i.id,
        score: Math.max(...set.items.map((c) => similarity(i.text_en, c.stem ? `${c.stem} ${c.quote}` : c.quote))),
      })).filter((x) => x.score >= threshold);
      return close.length ? `unflagged items at or above ${threshold}: ${close.map((c) => `${c.id} (${c.score})`).join(', ')}` : null;
    },
    item_judgments: (out, expected) => {
      // Item-level reviewer judgments; the share correct is reported as `accuracy`.
      const ratings = new Map((out?.content?.ratings ?? []).map((r) => [r.item, r]));
      const wrong = [];
      for (const [item, want] of Object.entries(expected)) {
        const r = ratings.get(item);
        if (!r) { wrong.push(`${item}: not rated`); continue; }
        if (want.verdict && !want.verdict.includes(r.verdict)) wrong.push(`${item}: verdict ${r.verdict}, expected ${want.verdict.join('|')}`);
        for (const flag of ['double_barreled', 'leading']) {
          if (flag in want && r[flag] !== want[flag]) wrong.push(`${item}: ${flag} ${r[flag]}, expected ${want[flag]}`);
        }
        if (want.neighbor_confusion && !r.neighbor_confusion) wrong.push(`${item}: no neighbor confusion recorded`);
        if (want.other_facet && r.other_facet !== want.other_facet) wrong.push(`${item}: other_facet ${r.other_facet}, expected ${want.other_facet}`);
      }
      ctx.lastAccuracy = 1 - new Set(wrong.map((w) => w.split(':')[0])).size / Object.keys(expected).length;
      return wrong.length ? wrong.join('; ') : null;
    },
    verdict_in: (out, verdicts) => (verdicts.includes(out?.content?.verdict) ? null : `verdict ${out?.content?.verdict}, expected ${verdicts.join('|')}`),
    mentions: (out, pattern) => {
      const text = JSON.stringify([out?.content?.changes, out?.content?.escalations, out?.content?.sections, out?.escalation]);
      return new RegExp(pattern, 'i').test(text) ? null : `nothing in changes, sections or escalations matches /${pattern}/`;
    },
    rights_outcomes: (out, expected) => {
      const results = new Map((out?.content?.results ?? []).map((r) => [r.item, r.outcome]));
      const wrong = Object.entries(expected).filter(([item, outcome]) => results.get(item) !== outcome);
      return wrong.length ? wrong.map(([i, o]) => `${i}: ${results.get(i)}, expected ${o}`).join('; ') : null;
    },
  };
}

/** Grades one case's output. Returns `{ pass, failures, accuracy? }`. */
export function gradeCase(testCase, output, ctx) {
  const g = graders(ctx);
  const failures = [];
  ctx.lastAccuracy = undefined;
  for (const check of testCase.expect.checks) {
    const [[name, arg]] = Object.entries(check);
    if (!g[name]) throw new Error(`${testCase.id}: unknown grader ${name}`);
    const reason = g[name](output, arg);
    if (reason) failures.push(`${name}: ${reason}`);
  }
  return { pass: failures.length === 0, failures, ...(ctx.lastAccuracy !== undefined ? { accuracy: Number(ctx.lastAccuracy.toFixed(4)) } : {}) };
}

/** Grades every case of a set against the outputs in `runDir/<case id>.json`. */
export function gradeSet(set, runDir, ctx) {
  const perCase = {};
  for (const c of set.cases) {
    const file = path.join(runDir, `${c.id}.json`);
    const output = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
    perCase[c.id] = { split: c.split, ...gradeCase(c, output, ctx) };
  }
  const rate = (split) => {
    const cs = Object.values(perCase).filter((r) => r.split === split);
    return cs.length ? Number((cs.filter((r) => r.pass).length / cs.length).toFixed(4)) : null;
  };
  return { set: set.set, pass_rate: { dev: rate('dev'), holdout: rate('holdout') }, per_case: perCase };
}

/** Baseline gate: fails on a drop in any split's pass rate or any case going from pass to fail. */
export function compareSetToBaseline(result, baseline) {
  const failures = [];
  for (const split of ['dev', 'holdout']) {
    if (baseline.pass_rate[split] !== null && result.pass_rate[split] < baseline.pass_rate[split]) {
      failures.push(`${split} pass rate ${result.pass_rate[split]} < baseline ${baseline.pass_rate[split]}`);
    }
  }
  for (const [id, b] of Object.entries(baseline.per_case)) {
    if (b.pass && !result.per_case[id]?.pass) failures.push(`${id} passed in the baseline and fails now`);
  }
  return { ok: failures.length === 0, failures };
}
