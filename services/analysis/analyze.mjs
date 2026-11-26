import { fitCfa, locateNonInvariant, moments, residualCorrelations } from './cfa.mjs';
import { correlation, matchFactors, parallelAnalysis, principalAxis, promax } from './efa.mjs';
import { round } from './numeric.mjs';
import { loadDecisionLog } from '../pipeline/decisions.mjs';
import { decidedMinimumGroupSize, suppressCrossTab } from './suppress.mjs';

/**
 * The pilot analysis (psychometric-analysis, What is computed; ADR-003).
 * Code computes every number; the role-8 agent reads the output and never
 * computes. Input: a `dataset@1` file, an `analysis-criteria@1` file and the
 * minimum group size. Output: an `analysis-output@1` file with aggregates
 * only; group counts pass through suppression first.
 *
 * Refusals (thrown, nothing written):
 * - a dataset that is not `dataset@1` of kind `synthetic` or `pilot`
 *   (persona reports are not data); synthetic data without its model and seed;
 * - pilot data: a minimum group size passed by the caller (it is read only
 *   from the owner's decision on dq-006 in the decision log), dq-006 not
 *   decided, or criteria that are not `fixed` by an owner's decision in the
 *   log;
 * - synthetic data with a minimum group size that is not a declared test value;
 * - a sample, or its complete cases, below the minimum group size, or too
 *   small for the factor models.
 *
 * Every output is provisional while the method is: ADR-003 is proposed
 * (dq-036) and the estimator is the owner's (dq-037).
 *
 * Reverse-keyed items are recoded (points + 1 - answer) before every
 * statistic, so totals, alpha, omega and loadings read in the facet's
 * direction.
 *
 * Disclosure (personal-data-handling): group sizes appear only in the
 * suppressed count tables. A per-language block is written only for a
 * language whose row total is visible there, and it states no count; an
 * answer share whose numerator is below the minimum (including zero) is
 * `suppressed`.
 */

export const ESTIMATOR = {
  method: 'ML on 1-5 scores treated as continuous, with a mean structure',
  missing: 'listwise deletion over the scale items: not-needed and skipped answers drop the respondent from the models',
  limits: 'ML on ordinal 5-point scores underestimates loadings compared with polychoric (WLSMV) estimation; listwise deletion assumes answers are missing completely at random. The protocol chooses the estimator for real data (dq-037).',
  keying: 'reverse-keyed items are recoded (points + 1 - answer) before every statistic',
  status: 'provisional: ADR-003 is proposed (dq-036) and the estimator is the owner\'s decision (dq-037); no output of this code is presented as settled',
};

const isAnswer = (a) => Number.isInteger(a);
const mean = (xs) => xs.reduce((s, v) => s + v, 0) / xs.length;
const sd = (xs) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((s, v) => s + (v - m) ** 2, 0) / (xs.length - 1));
};
const pearson = (x, y) => {
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxy / Math.sqrt(sxx * syy);
};

function checkInputs(dataset, criteria, k, decisionLog) {
  if (dataset?.schema !== 'dataset@1') throw new Error(`not a dataset: ${dataset?.schema ?? 'no schema'} (persona reports and other files are not data)`);
  const kind = dataset.content?.kind;
  if (!['synthetic', 'pilot'].includes(kind)) throw new Error(`dataset kind ${kind} is not analysed`);
  if (criteria?.schema !== 'analysis-criteria@1') throw new Error('the criteria must be an analysis-criteria@1 file');
  if (kind === 'synthetic') {
    if (!dataset.content.model || !dataset.content.seed) throw new Error('synthetic data must name the model and seed it was generated from');
    if (!k || !Number.isInteger(k.value)) throw new Error('the minimum group size is required (binding, Values; dq-006)');
    if (!['decision', 'test-value'].includes(k.basis)) throw new Error(`unknown basis ${k.basis} for the minimum group size`);
    if (k.basis !== 'test-value') throw new Error('synthetic data use a declared test value for the minimum group size, never a decision');
    return { value: k.value, basis: 'test-value' };
  }
  if (k) throw new Error('for pilot data the minimum group size comes only from the owner\'s decision on dq-006 in the decision log; the caller does not pass it');
  if (!decisionLog) throw new Error('pilot data need the decision log (dq-006 and the criteria decision are read from it)');
  const decided = decidedMinimumGroupSize(decisionLog);
  if (decided.k === null) throw new Error('for pilot data the minimum group size comes from the owner\'s decision on dq-006, which is not made');
  const log = loadDecisionLog(decisionLog);
  if (criteria.status !== 'fixed' || !criteria.content.decision || log.get(criteria.content.decision)?.decided_by !== 'owner') throw new Error(`pilot data are analysed only against criteria the owner fixed by a decision in the log; these are ${criteria.status}${criteria.content.decision ? ` (${criteria.content.decision} is not the owner's decision in the log)` : ', with no decision named'}`);
  return { value: decided.k, basis: 'decision', decision: decided.decision };
}

/** Per-item descriptives. A share whose numerator is below `k` (zero included) is `suppressed`; no count is stated. */
function itemStats(rows, items, points, k) {
  const share = (count, of) => (count < k ? 'suppressed' : round(count / of));
  return items.map((item, i) => {
    const vals = rows.map((r) => r.answers[i]);
    const answered = vals.filter(isAnswer);
    const counts = Array.from({ length: points }, (_, c) => answered.filter((v) => v === c + 1).length);
    const of = Math.max(answered.length, 1);
    return {
      item: item.id,
      mean: round(mean(answered)),
      sd: round(sd(answered)),
      skipped_share: share(vals.filter((v) => v === null).length, vals.length),
      not_needed_share: share(vals.filter((v) => v === 'nn').length, vals.length),
      distribution: counts.map((n) => share(n, of)),
      floor_share: share(counts[0], of),
      ceiling_share: share(counts[points - 1], of),
      // For the criteria only; removed before the output is written.
      _raw: { skipped: vals.filter((v) => v === null).length / vals.length, floor: counts[0] / of, ceiling: counts[points - 1] / of },
    };
  });
}

function facetStats(rows, items, facets, { withCount = true } = {}) {
  const complete = rows.filter((r) => r.answers.every(isAnswer));
  const out = {};
  for (const f of facets) {
    const idx = items.map((it, i) => (it.facet === f ? i : -1)).filter((i) => i >= 0);
    const cols = idx.map((i) => complete.map((r) => r.answers[i]));
    const total = complete.map((_, r) => idx.reduce((s, i) => s + complete[r].answers[i], 0));
    const varTotal = sd(total) ** 2;
    const alpha = (idx.length / (idx.length - 1)) * (1 - cols.reduce((s, c) => s + sd(c) ** 2, 0) / varTotal);
    out[f] = {
      ...(withCount ? { n: complete.length } : {}),
      alpha: round(alpha),
      corrected_item_total: Object.fromEntries(idx.map((i, c) => [items[i].id, round(pearson(cols[c], total.map((t, r) => t - cols[c][r])))])),
    };
  }
  return out;
}

function cfaSummary(fit, items, facets) {
  const g = fit.groups[0];
  const omega = {};
  for (const [j, f] of facets.entries()) {
    const idx = items.map((it, i) => (it.facet === f ? i : -1)).filter((i) => i >= 0);
    const sumL = idx.reduce((s, i) => s + g.L[i][j] * Math.sqrt(g.Phi[j][j]), 0);
    const err = idx.reduce((s, i) => s + g.theta[i], 0);
    omega[f] = round((sumL * sumL) / (sumL * sumL + err));
  }
  const phi = {};
  for (let a = 0; a < facets.length; a++) for (let b = a + 1; b < facets.length; b++) {
    phi[`${facets[a]}|${facets[b]}`] = round(g.Phi[a][b] / Math.sqrt(g.Phi[a][a] * g.Phi[b][b]));
  }
  return {
    fit: { chisq: round(fit.chisq, 2), df: fit.df, p_value: round(fit.p_value), cfi: round(fit.cfi), tli: round(fit.tli), rmsea: round(fit.rmsea), srmr: round(fit.srmr) },
    converged: fit.converged,
    standardized_loadings: Object.fromEntries(items.map((it, i) => [it.id, round(g.std[i])])),
    factor_correlations: phi,
    omega,
  };
}

function invarianceAcross(groupRows, items, facets, criteria) {
  const facetOf = items.map((it) => facets.indexOf(it.facet));
  const data = groupRows.map(({ rows }) => moments(rows.map((r) => r.answers)));
  const m = facets.length;
  const { max_delta_cfi: dCfi, max_delta_rmsea: dRmsea, item_alpha: alpha } = criteria.content.thresholds.invariance;
  const configural = fitCfa(data, { facetOf, factors: m, level: 'configural' });
  const metric = fitCfa(data, { facetOf, factors: m, level: 'metric', warm: configural.estimates });
  const scalar = fitCfa(data, { facetOf, factors: m, level: 'scalar', warm: metric.estimates });
  const loadings = locateNonInvariant(data, { facetOf, factors: m, level: 'metric', kind: 'loadings', alpha });
  const intercepts = locateNonInvariant(data, { facetOf, factors: m, level: 'scalar', kind: 'intercepts', alpha, freeLoadings: loadings.freeLoadings });
  const fitOf = (f) => ({ chisq: round(f.chisq, 2), df: f.df, cfi: round(f.cfi), tli: round(f.tli), rmsea: round(f.rmsea), srmr: round(f.srmr), converged: f.converged });
  const step = (restricted, free) => {
    const delta = { delta_cfi: round(free.cfi - restricted.cfi), delta_rmsea: round(restricted.rmsea - free.rmsea) };
    return { ...delta, holds: delta.delta_cfi <= dCfi && delta.delta_rmsea <= dRmsea };
  };
  const metricStep = step(metric, configural);
  const scalarStep = step(scalar, metric);
  const partialMetricStep = step(loadings.model, configural);
  const partialScalarStep = step(intercepts.model, loadings.model);
  const located = (res, kind) => res.freed.map((f) => ({
    item: items[f.item].id,
    parameter: kind,
    delta_chisq: round(f.delta_chisq, 2),
    delta_df: f.delta_df,
    p_value: round(f.p_value, 8),
    by_group: Object.fromEntries(groupRows.map(({ id }, g) => [id, round(kind === 'loading' ? res.model.groups[g].std[f.item] : res.model.groups[g].tau[f.item])])),
  }));
  let level;
  if (!configural.converged) level = 'none';
  else if (metricStep.holds && loadings.freed.length === 0) level = scalarStep.holds && intercepts.freed.length === 0 ? 'scalar' : partialScalarStep.holds ? 'partial_scalar' : 'metric';
  else if (partialMetricStep.holds) level = partialScalarStep.holds ? 'partial_scalar' : 'partial_metric';
  else level = 'configural';
  return {
    groups: groupRows.map(({ id, rows }) => ({ id, n_model: rows.length })),
    models: { configural: fitOf(configural), metric: fitOf(metric), scalar: fitOf(scalar), partial_metric: fitOf(loadings.model), partial_scalar: fitOf(intercepts.model) },
    steps: { metric: metricStep, scalar: scalarStep, partial_metric: partialMetricStep, partial_scalar: partialScalarStep },
    non_invariant: [...located(loadings, 'loading'), ...located(intercepts, 'intercept')],
    level,
    scores_comparable: ['metric', 'partial_metric', 'scalar', 'partial_scalar'].includes(level),
    partial_scalar_standardized_loadings: Object.fromEntries(items.map((it, i) => [it.id, round(intercepts.model.groups[0].std[i])])),
  };
}

/** Applies the criteria to the computed statistics; returns every failure, per item and per facet. */
function applyCriteria(out, criteria, items) {
  const t = criteria.content.thresholds;
  const failures = [];
  const fail = (item, criterion, value, threshold, scope) => failures.push({ item, criterion, value, threshold, scope });
  for (const s of out.descriptives.pooled) {
    // Decided on the unrounded shares; the value shown is the output's (suppressed if its numerator is below k).
    if (s._raw.skipped > t.max_missing_share) fail(s.item, 'max_missing_share', s.skipped_share, t.max_missing_share, 'pooled');
    const extreme = s._raw.floor >= s._raw.ceiling ? 'floor_share' : 'ceiling_share';
    if (Math.max(s._raw.floor, s._raw.ceiling) > t.max_extreme_share) fail(s.item, 'max_extreme_share', s[extreme], t.max_extreme_share, 'pooled');
  }
  for (const [facet, f] of Object.entries(out.reliability.pooled)) {
    for (const [item, r] of Object.entries(f.corrected_item_total)) if (r < t.min_item_total) fail(item, 'min_item_total', r, t.min_item_total, 'pooled');
    if (out.cfa.pooled.omega[facet] < t.min_omega) fail(null, 'min_omega', out.cfa.pooled.omega[facet], t.min_omega, `facet ${facet}`);
  }
  for (const [item, l] of Object.entries(out.cfa.pooled.standardized_loadings)) if (l < t.min_std_loading) fail(item, 'min_std_loading', l, t.min_std_loading, 'pooled');
  for (const r of out.local_dependence.flagged) fail(r.items.join('|'), 'max_residual_correlation', r.residual, t.max_residual_correlation, 'pooled');
  for (const [grouping, inv] of Object.entries(out.invariance)) {
    if (inv.skipped) continue;
    for (const ni of inv.non_invariant) fail(ni.item, `invariance_${ni.parameter}`, ni.p_value, t.invariance.item_alpha, `across ${grouping}`);
  }
  const guides = t.fit_guides;
  const f = out.cfa.pooled.fit;
  const fitGuides = {
    cfi: { value: f.cfi, guide: `>= ${guides.cfi_min}`, within: f.cfi >= guides.cfi_min },
    tli: { value: f.tli, guide: `>= ${guides.tli_min}`, within: f.tli >= guides.tli_min },
    rmsea: { value: f.rmsea, guide: `<= ${guides.rmsea_max}`, within: f.rmsea <= guides.rmsea_max },
    srmr: { value: f.srmr, guide: `<= ${guides.srmr_max}`, within: f.srmr <= guides.srmr_max },
  };
  const failingItems = [...new Set(failures.map((x) => x.item).filter((x) => x && items.some((it) => it.id === x)))].sort();
  return { failures, failing_items: failingItems, fit_guides: fitGuides };
}

/**
 * Runs the analysis. `k`: `{ value, basis: 'decision'|'test-value', decision? }`.
 * Returns an `analysis-output@1` file (not stored; the caller stores it
 * through the coordinator).
 */
export function analyze(dataset, criteria, { k: given, at, id = `analysis-output-${dataset?.id}`, version = 1, decisionLog = null } = {}) {
  const k = checkInputs(dataset, criteria, given, decisionLog);
  const c = dataset.content;
  const t = criteria.content.thresholds;
  const items = c.items;
  const facets = [...new Set(items.map((i) => i.facet))];
  const reverseIdx = items.map((it, i) => (it.keying === 'reverse' ? i : -1)).filter((i) => i >= 0);
  const respondents = c.respondents.map((r) => (reverseIdx.length ? { ...r, answers: r.answers.map((a, i) => (isAnswer(a) && reverseIdx.includes(i) ? c.response_points + 1 - a : a)) } : r));
  try {
    return run({ dataset, criteria, k, at, id, version, c, t, items, facets, respondents });
  } catch (e) {
    if (/singular|positive definite|NaN/i.test(e.message)) throw new Error(`the analysis cannot run on this sample (too few complete cases for the factor models): ${e.message}`);
    throw e;
  }
}

function run({ dataset, criteria, k, at, id, version, c, t, items, facets, respondents }) {
  const languages = [...new Set(respondents.map((r) => r.language))].sort();

  // Group counts, suppressed before anything else is written.
  const count = (key) => {
    const table = {};
    for (const r of respondents) {
      const col = r[key] ?? 'not asked';
      table[r.language] ??= {};
      table[r.language][col] = (table[r.language][col] ?? 0) + 1;
    }
    return suppressCrossTab(table, k.value);
  };
  const groupCounts = { language_by_role: count('role'), language_by_supervisor_form: count('supervisor_form') };

  const eligible = (rows) => rows.length >= k.value;
  const complete = respondents.filter((r) => r.answers.every(isAnswer));
  if (!eligible(respondents) || !eligible(complete)) throw new Error('the sample, or its complete cases, is below the minimum group size: nothing is reported');
  // A language's own block only where its row total is visible in the suppressed table.
  const visibleLanguage = (lang) => groupCounts.language_by_role.cells.some((x) => x.id === `${lang}|*` && !x.suppressed);
  const out = {
    data: {
      kind: c.kind,
      statement: c.kind === 'synthetic' ? 'Synthetic data from a stated model and seed. Not pilot data; nothing here describes real people or the project items.' : 'Pilot data, aggregated; no record leaves the analysis code.',
      dataset: { id: dataset.id, version: dataset.version },
      ...(c.model ? { model: c.model, seed: c.seed } : {}),
    },
    estimator: ESTIMATOR,
    minimum_group_size: { value: k.value, basis: k.basis, ...(k.decision ? { decision: k.decision } : { note: 'dq-006 is waiting; this value is declared for the synthetic test only and is not the project\'s minimum group size' }) },
    criteria: { id: criteria.id, version: criteria.version, status: criteria.status },
    group_counts: groupCounts,
    model_sample: { respondents: respondents.length, complete_cases: complete.length },
    descriptives: { pooled: itemStats(respondents, items, c.response_points, k.value) },
    reliability: { pooled: facetStats(respondents, items, facets) },
  };
  for (const lang of languages) {
    const rows = respondents.filter((r) => r.language === lang);
    if (!visibleLanguage(lang) || !eligible(rows)) continue;
    out.descriptives[lang] = itemStats(rows, items, c.response_points, k.value);
    if (eligible(rows.filter((r) => r.answers.every(isAnswer)))) out.reliability[lang] = facetStats(rows, items, facets, { withCount: false });
  }

  // Exploratory, on the pooled complete cases.
  const R = correlation(complete.map((r) => r.answers));
  const pa = parallelAnalysis(R, complete.length, { seed: `${c.seed ?? dataset.id}-parallel` });
  const rotated = promax(principalAxis(R, facets.length));
  const match = matchFactors(rotated.pattern, items.map((i) => i.facet));
  out.efa = {
    eigenvalues: pa.observed.map((v) => round(v)),
    parallel_analysis: { random_95th: pa.random_95.map((v) => round(v)), suggested_factors: pa.factors },
    extracted_factors: facets.length,
    rotation: 'promax (power 4) after varimax, principal-axis factoring',
    factor_facets: match.factorFacet,
    primary_factor: Object.fromEntries(items.map((it, i) => [it.id, match.primary[i]])),
    pattern: Object.fromEntries(items.map((it, i) => [it.id, rotated.pattern[i].map((v) => round(v))])),
    items_off_their_facet: match.misplaced.map((i) => items[i].id),
  };

  // Confirmatory: pooled and per language.
  const facetOf = items.map((i) => facets.indexOf(i.facet));
  const pooledMoments = moments(complete.map((r) => r.answers));
  const pooledFit = fitCfa([pooledMoments], { facetOf, factors: facets.length });
  out.cfa = { model: 'correlated facets, each item on the facet the specification gives it', pooled: cfaSummary(pooledFit, items, facets) };
  for (const lang of languages) {
    const rows = complete.filter((r) => r.language === lang);
    if (!visibleLanguage(lang) || !eligible(rows) || rows.length < t.min_group_n) continue;
    out.cfa[lang] = cfaSummary(fitCfa([moments(rows.map((r) => r.answers))], { facetOf, factors: facets.length }), items, facets);
  }

  const resid = residualCorrelations(pooledMoments.cov, pooledFit.groups[0].Sigma);
  const flagged = [];
  for (let i = 0; i < items.length; i++) for (let j = 0; j < i; j++) {
    if (Math.abs(resid[i][j]) > t.max_residual_correlation) flagged.push({ items: [items[j].id, items[i].id], residual: round(resid[i][j]) });
  }
  out.local_dependence = { threshold: t.max_residual_correlation, flagged };
  const reverse = items.map((it, i) => (it.keying === 'reverse' ? i : -1)).filter((i) => i >= 0);
  if (reverse.length < 2) {
    out.method_effects = { reverse_keyed_items: reverse.map((i) => items[i].id), applicable: false, note: 'fewer than two reverse-keyed items: no method factor can be estimated' };
  } else {
    const pairs = [];
    for (const a of reverse) for (const b of reverse) if (a > b) pairs.push(resid[a][b]);
    out.method_effects = { reverse_keyed_items: reverse.map((i) => items[i].id), applicable: true, mean_residual_among_reverse: round(mean(pairs)), flagged: mean(pairs) > t.max_residual_correlation };
  }

  // Invariance across languages, and across supervisor-gender versions within a language.
  out.invariance = {};
  const short = [];
  const langGroups = languages.map((lang) => ({ id: lang, rows: complete.filter((r) => r.language === lang) }));
  if (langGroups.length >= 2 && langGroups.every((g) => g.rows.length >= Math.max(t.min_group_n, k.value))) out.invariance.languages = invarianceAcross(langGroups, items, facets, criteria);
  else {
    out.invariance.languages = { skipped: true, reason: `a language group has fewer complete cases than the criteria's minimum of ${t.min_group_n}` };
    short.push('languages');
  }
  for (const lang of languages) {
    const forms = [...new Set(respondents.filter((r) => r.language === lang && r.supervisor_form).map((r) => r.supervisor_form))].sort();
    if (forms.length < 2) continue;
    const formGroups = forms.map((f) => ({ id: `${lang}-${f}`, rows: complete.filter((r) => r.language === lang && r.supervisor_form === f) }));
    const key = `supervisor_form_${lang}`;
    if (formGroups.every((g) => g.rows.length >= Math.max(t.min_group_n, k.value))) out.invariance[key] = invarianceAcross(formGroups, items, facets, criteria);
    else {
      out.invariance[key] = { skipped: true, reason: `a version group has fewer complete cases than the criteria's minimum of ${t.min_group_n}` };
      short.push(key);
    }
  }

  out.criteria_results = applyCriteria(out, criteria, items);
  for (const list of Object.values(out.descriptives)) for (const x of list) delete x._raw;
  out.escalation_signals = {
    // Parallel analysis is reported apart: with facets correlated about .6 it
    // often suggests fewer factors than the specification has (ADR-003).
    structure_differs_from_specification: new Set(match.factorFacet).size !== facets.length || match.factorFacet.includes(null) || out.efa.items_off_their_facet.length > 0 || !Object.values(out.criteria_results.fit_guides).every((g) => g.within),
    parallel_analysis_differs: pa.factors !== facets.length,
    invariance_not_reached: Object.entries(out.invariance).filter(([, v]) => !v.skipped && !v.scores_comparable).map(([key]) => key),
    sample_short: short,
  };

  return {
    id,
    version,
    schema: 'analysis-output@1',
    produced_by: { role: 'analysis', skill: 'psychometric-analysis@draft' },
    inputs: [{ id: dataset.id, version: dataset.version }, { id: criteria.id, version: criteria.version }],
    produced_at: at,
    status: 'done',
    provisional: true,
    content: out,
  };
}
