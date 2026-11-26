import { cholesky, seededRandom } from './numeric.mjs';

/**
 * Synthetic data with a known answer (personal-data-handling, Testing;
 * psychometric-analysis, Testing the analysis). The true model is a
 * `synthetic-model@1` file: facets, items with standardized loadings on a
 * latent response scale (residual variance 1 - loading^2), intercepts,
 * factor correlations, thresholds that cut the latent response into the
 * five frequency points, a not-needed rate, groups with sizes, and planted
 * defects (`intercept_shift` and `loading_shift` per group).
 *
 * The output is a `dataset@1` file of kind `synthetic`. It is never pilot
 * data and never called so. Respondent ids are sequence numbers; there are
 * no people behind them.
 */

/** The latent standardized loading of an item in a group, after planted shifts. */
export function trueLoading(model, item, group) {
  const shift = (model.content.planted ?? []).filter((d) => d.kind === 'loading_shift' && d.item === item.id && d.groups.includes(group.id))
    .reduce((s, d) => s + d.shift, 0);
  return item.loading + shift;
}

/** The latent intercept of an item in a group, after planted shifts. */
export function trueIntercept(model, item, group) {
  const shift = (model.content.planted ?? []).filter((d) => d.kind === 'intercept_shift' && d.item === item.id && d.groups.includes(group.id))
    .reduce((s, d) => s + d.shift, 0);
  return (item.intercept ?? 0) + shift;
}

/** Composite reliability (omega) of a facet on the latent response scale, from the true loadings. */
export function trueOmega(model, facet) {
  const ls = model.content.items.filter((i) => i.facet === facet).map((i) => i.loading);
  const sum = ls.reduce((s, l) => s + l, 0);
  const err = ls.reduce((s, l) => s + (1 - l * l), 0);
  return (sum * sum) / (sum * sum + err);
}

function categorize(y, thresholds) {
  let k = 1;
  for (const t of thresholds) if (y > t) k++;
  return k;
}

/**
 * Generates the dataset. `at` is the production timestamp for the envelope;
 * the content depends only on the model and its seed.
 */
export function generate(modelFile, { at, id = `dataset-${modelFile.id}`, version = 1 } = {}) {
  const model = modelFile.content;
  const rng = seededRandom(model.seed);
  const facets = model.facets.map((f) => f.id);
  const m = facets.length;
  const phi = facets.map((a, j) => facets.map((b, k) => (j === k ? 1 : model.factor_correlations[`${a}|${b}`] ?? model.factor_correlations[`${b}|${a}`] ?? model.factor_correlation)));
  const lphi = cholesky(phi);
  if (!lphi) throw new Error('the factor correlations are not positive definite');
  const respondents = [];
  let seq = 0;
  for (const group of model.groups) {
    const roles = [];
    for (const [role, count] of Object.entries(group.roles ?? {})) for (let r = 0; r < count; r++) roles.push(role);
    if (roles.length && roles.length !== group.n) throw new Error(`group ${group.id}: role counts sum to ${roles.length}, not ${group.n}`);
    for (let r = 0; r < group.n; r++) {
      const z = facets.map(() => rng.normal());
      const eta = facets.map((_, j) => lphi[j].reduce((s, v, k) => s + v * z[k], 0) + (group.factor_means?.[facets[j]] ?? 0));
      const answers = model.items.map((item) => {
        const f = facets.indexOf(item.facet);
        const lambda = trueLoading(modelFile, item, group);
        const y = trueIntercept(modelFile, item, group) + lambda * eta[f] + Math.sqrt(Math.max(1 - lambda * lambda, 1e-6)) * rng.normal();
        const u = rng.uniform();
        const offersNotNeeded = model.facets.find((x) => x.id === item.facet).offers_not_needed;
        if (offersNotNeeded && u < model.not_needed_rate) return 'nn';
        if (u > 1 - (model.skip_rate ?? 0)) return null;
        return categorize(y, model.thresholds);
      });
      seq++;
      respondents.push({
        id: `r-${String(seq).padStart(5, '0')}`,
        language: group.language,
        supervisor_form: group.supervisor_form ?? null,
        role: roles[r] ?? null,
        answers,
      });
    }
  }
  return {
    id,
    version,
    schema: 'dataset@1',
    produced_by: { role: 'synthetic-generator', skill: 'psychometric-analysis@draft' },
    inputs: [{ id: modelFile.id, version: modelFile.version }],
    produced_at: at,
    status: 'ready',
    provisional: Boolean(modelFile.provisional),
    content: {
      kind: 'synthetic',
      statement: 'Synthetic data generated from a stated model and seed, with no people behind it. Not pilot data.',
      model: { id: modelFile.id, version: modelFile.version },
      seed: model.seed,
      construct_spec: model.construct_spec,
      items: model.items.map((i) => ({ id: i.id, facet: i.facet, keying: i.keying ?? 'positive' })),
      response_points: model.thresholds.length + 1,
      respondents,
    },
  };
}
