import { chiSquareSurvival, spdInverse, zeros } from './numeric.mjs';

/**
 * Maximum-likelihood confirmatory factor analysis with a mean structure, in
 * one or several groups (ADR-003). Each item loads on exactly one factor
 * (the facet the specification gives it); factors correlate; residuals are
 * uncorrelated. Items are treated as continuous (ML on 1-5 scores); this is
 * the estimator's stated limit, not a property of the data.
 *
 * Invariance levels (psychometric-analysis, Invariance across languages):
 *   configural: loadings and intercepts free per group; factor variances 1
 *               and factor means 0 in every group.
 *   metric:     loadings equal across groups (except `freeLoadings`);
 *               factor variances 1 in the first group, free elsewhere.
 *   scalar:     intercepts equal too (except `freeIntercepts`, and the items
 *               with free loadings); factor means 0 in the first group, free
 *               elsewhere.
 *
 * F = sum_g (n_g / N) [log|S_g| ... ] in the usual ML form with means;
 * chi-square = sum_g n_g F_g; df = G (p(p+1)/2 + p) - q.
 */

const LOG_PARAM = (name) => name.startsWith('theta.') || name.startsWith('phivar.');

/** Builds the parameter layout of a model. */
function layout({ p, m, facetOf, groups, level, freeLoadings = new Set(), freeIntercepts = new Set() }) {
  const names = [];
  const index = new Map();
  const param = (name) => {
    if (!index.has(name)) {
      index.set(name, names.length);
      names.push(name);
    }
    return index.get(name);
  };
  const G = groups;
  const spec = [];
  for (let g = 0; g < G; g++) {
    const lam = [], theta = [], tau = [], phivar = [], phicov = zeros(m, m).map((r) => r.map(() => null)), kappa = [];
    for (let i = 0; i < p; i++) {
      const sharedLam = level !== 'configural' && !freeLoadings.has(i);
      lam.push(param(sharedLam ? `lam.${i}` : `lam.${g}.${i}`));
      theta.push(param(`theta.${g}.${i}`));
      const sharedTau = level === 'scalar' && !freeIntercepts.has(i) && !freeLoadings.has(i);
      tau.push(param(sharedTau ? `tau.${i}` : `tau.${g}.${i}`));
    }
    for (let j = 0; j < m; j++) {
      phivar.push(level !== 'configural' && g > 0 ? param(`phivar.${g}.${j}`) : null);
      kappa.push(level === 'scalar' && g > 0 ? param(`kappa.${g}.${j}`) : null);
      for (let k = 0; k < j; k++) {
        phicov[j][k] = param(`phicov.${g}.${j}.${k}`);
        phicov[k][j] = phicov[j][k];
      }
    }
    spec.push({ lam, theta, tau, phivar, phicov, kappa });
  }
  return { names, spec, p, m, facetOf };
}

function unpack(lay, x, g) {
  const { p, m, facetOf, spec } = lay;
  const s = spec[g];
  const val = (k) => (LOG_PARAM(lay.names[k]) ? Math.exp(x[k]) : x[k]);
  const L = zeros(p, m);
  for (let i = 0; i < p; i++) L[i][facetOf[i]] = val(s.lam[i]);
  const Phi = zeros(m, m);
  for (let j = 0; j < m; j++) {
    Phi[j][j] = s.phivar[j] === null ? 1 : val(s.phivar[j]);
    for (let k = 0; k < j; k++) Phi[j][k] = Phi[k][j] = val(s.phicov[j][k]);
  }
  const theta = s.theta.map(val);
  const tau = s.tau.map(val);
  const kappa = s.kappa.map((k) => (k === null ? 0 : val(k)));
  return { L, Phi, theta, tau, kappa };
}

function implied({ L, Phi, theta, tau, kappa }, facetOf) {
  const p = L.length, m = Phi.length;
  const Sigma = zeros(p, p);
  for (let i = 0; i < p; i++) {
    const fi = facetOf[i];
    for (let j = 0; j <= i; j++) {
      const v = L[i][fi] * Phi[fi][facetOf[j]] * L[j][facetOf[j]] + (i === j ? theta[i] : 0);
      Sigma[i][j] = Sigma[j][i] = v;
    }
  }
  const mu = tau.map((t, i) => t + L[i][facetOf[i]] * kappa[facetOf[i]]);
  void m;
  return { Sigma, mu };
}

/** Value and gradient of the multi-group ML discrepancy. */
function objective(lay, data, x) {
  const { p, m, facetOf, spec } = lay;
  const N = data.reduce((s, d) => s + d.n, 0);
  const grad = new Array(x.length).fill(0);
  let F = 0;
  for (let g = 0; g < data.length; g++) {
    const d = data[g];
    const w = d.n / N;
    const par = unpack(lay, x, g);
    const { Sigma, mu } = implied(par, facetOf);
    const fac = spdInverse(Sigma);
    if (!fac) return { F: Infinity, grad };
    const A = fac.inv;
    const diff = d.mean.map((v, i) => v - mu[i]);
    const Ad = A.map((row) => row.reduce((s, v, j) => s + v * diff[j], 0));
    // tr(S A), d' A d, W = A - A S A - Ad Ad'
    let trSA = 0;
    const SA = zeros(p, p);
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) {
      let s = 0;
      for (let k = 0; k < p; k++) s += d.cov[i][k] * A[k][j];
      SA[i][j] = s;
    }
    for (let i = 0; i < p; i++) trSA += SA[i][i];
    const dAd = diff.reduce((s, v, i) => s + v * Ad[i], 0);
    F += w * (fac.logDet + trSA - d.logDetS - p + dAd);
    const W = zeros(p, p);
    for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) {
      let s = 0;
      for (let k = 0; k < p; k++) s += A[i][k] * SA[k][j];
      W[i][j] = A[i][j] - s - Ad[i] * Ad[j];
    }
    const gmu = Ad.map((v) => -2 * v);
    const s = spec[g];
    const chain = (k, v) => (LOG_PARAM(lay.names[k]) ? v * Math.exp(x[k]) : v);
    // WL = W L (p x m), LtWL = L' W L
    const WL = zeros(p, m);
    for (let i = 0; i < p; i++) for (let k = 0; k < p; k++) {
      const wk = W[i][k];
      WL[i][facetOf[k]] += wk * par.L[k][facetOf[k]];
    }
    const LtWL = zeros(m, m);
    for (let i = 0; i < p; i++) for (let j = 0; j < m; j++) LtWL[facetOf[i]][j] += par.L[i][facetOf[i]] * WL[i][j];
    for (let i = 0; i < p; i++) {
      const f = facetOf[i];
      let gl = 0;
      for (let j = 0; j < m; j++) gl += 2 * WL[i][j] * par.Phi[j][f];
      gl += gmu[i] * par.kappa[f];
      grad[s.lam[i]] += w * chain(s.lam[i], gl);
      grad[s.theta[i]] += w * chain(s.theta[i], W[i][i]);
      grad[s.tau[i]] += w * chain(s.tau[i], gmu[i]);
    }
    for (let j = 0; j < m; j++) {
      if (s.phivar[j] !== null) grad[s.phivar[j]] += w * chain(s.phivar[j], LtWL[j][j]);
      for (let k = 0; k < j; k++) grad[s.phicov[j][k]] += w * 2 * LtWL[j][k];
      if (s.kappa[j] !== null) {
        let gk = 0;
        for (let i = 0; i < p; i++) if (facetOf[i] === j) gk += par.L[i][j] * gmu[i];
        grad[s.kappa[j]] += w * gk;
      }
    }
  }
  return { F, grad };
}

/** BFGS with backtracking line search. */
function minimize(fn, x0, { maxIter = 3000, gtol = 1e-7 } = {}) {
  let x = [...x0];
  let { F, grad } = fn(x);
  if (!Number.isFinite(F)) throw new Error('the starting values give a non-positive-definite implied covariance');
  const n = x.length;
  let H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  let iter = 0;
  for (; iter < maxIter; iter++) {
    const gmax = Math.max(...grad.map(Math.abs));
    if (gmax < gtol) break;
    const dir = H.map((row) => -row.reduce((s, v, j) => s + v * grad[j], 0));
    let slope = dir.reduce((s, v, i) => s + v * grad[i], 0);
    if (slope >= 0) {
      H = H.map((row, i) => row.map((_, j) => (i === j ? 1 : 0)));
      for (let i = 0; i < n; i++) dir[i] = -grad[i];
      slope = -grad.reduce((s, v) => s + v * v, 0);
    }
    let step = 1, next;
    for (let k = 0; k < 60; k++) {
      const xs = x.map((v, i) => v + step * dir[i]);
      next = fn(xs);
      if (Number.isFinite(next.F) && next.F <= F + 1e-4 * step * slope) {
        next.x = xs;
        break;
      }
      step /= 2;
      next = null;
    }
    if (!next) break;
    const sv = next.x.map((v, i) => v - x[i]);
    const yv = next.grad.map((v, i) => v - grad[i]);
    const sy = sv.reduce((s, v, i) => s + v * yv[i], 0);
    const done = Math.abs(F - next.F) < 1e-14 * Math.max(1, Math.abs(F));
    x = next.x;
    F = next.F;
    grad = next.grad;
    if (sy > 1e-12) {
      const Hy = H.map((row) => row.reduce((s, v, j) => s + v * yv[j], 0));
      const yHy = yv.reduce((s, v, i) => s + v * Hy[i], 0);
      const c1 = (sy + yHy) / (sy * sy);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        H[i][j] += c1 * sv[i] * sv[j] - (Hy[i] * sv[j] + sv[i] * Hy[j]) / sy;
      }
    }
    if (done) break;
  }
  return { x, F, grad, iterations: iter, converged: Math.max(...grad.map(Math.abs)) < 1e-4 };
}

/** Sample moments of a group: ML covariance (divisor n), means, log-determinant. */
export function moments(rows) {
  const n = rows.length, p = rows[0].length;
  const mean = new Array(p).fill(0);
  for (const r of rows) for (let i = 0; i < p; i++) mean[i] += r[i] / n;
  const cov = zeros(p, p);
  for (const r of rows) for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) cov[i][j] += ((r[i] - mean[i]) * (r[j] - mean[j])) / n;
  for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) cov[j][i] = cov[i][j];
  const fac = spdInverse(cov);
  if (!fac) throw new Error('the sample covariance matrix is not positive definite');
  return { n, mean, cov, logDetS: fac.logDet };
}

function startValue(name, data, facetOf, warm) {
  if (warm) {
    if (name in warm) return warm[name];
    const [kind, ...rest] = name.split('.');
    // A parameter split per group starts from the shared one, and the reverse.
    if ((kind === 'lam' || kind === 'tau') && rest.length === 2 && `${kind}.${rest[1]}` in warm) return warm[`${kind}.${rest[1]}`];
    if ((kind === 'lam' || kind === 'tau') && rest.length === 1 && `${kind}.0.${rest[0]}` in warm) return warm[`${kind}.0.${rest[0]}`];
  }
  const [kind, a, b] = name.split('.');
  const g = b === undefined ? 0 : Number(a);
  const i = Number(b === undefined ? a : b);
  if (kind === 'lam') return 0.7 * Math.sqrt(data[g].cov[i][i]);
  if (kind === 'theta') return Math.log(0.5 * data[Number(a)].cov[Number(b)][Number(b)]);
  if (kind === 'tau') return data[g].mean[i];
  if (kind === 'phicov') return 0.4;
  if (kind === 'phivar') return 0;
  if (kind === 'kappa') return 0;
  void facetOf;
  throw new Error(`no start value for ${name}`);
}

/** Independence (baseline) model chi-square and df, with free means and variances per group. */
export function baseline(data) {
  const p = data[0].mean.length;
  let chi = 0;
  for (const d of data) {
    let logDiag = 0;
    for (let i = 0; i < p; i++) logDiag += Math.log(d.cov[i][i]);
    chi += d.n * (logDiag - d.logDetS);
  }
  return { chisq: chi, df: data.length * (p * (p - 1)) / 2 };
}

/**
 * Fits one model. `data`: per group `{ n, mean, cov, logDetS }`; `facetOf`:
 * factor index per item; `factors`: number of factors.
 */
export function fitCfa(data, { facetOf, factors, level = 'configural', freeLoadings, freeIntercepts, warm } = {}) {
  const p = facetOf.length;
  const lay = layout({ p, m: factors, facetOf, groups: data.length, level, freeLoadings, freeIntercepts });
  const x0 = lay.names.map((name) => startValue(name, data, facetOf, warm));
  const result = minimize((x) => objective(lay, data, x), x0);
  const N = data.reduce((s, d) => s + d.n, 0);
  const chisq = data.reduce((s, d, g) => s + d.n * groupF(lay, d, result.x, g), 0);
  const df = data.length * ((p * (p + 1)) / 2 + p) - lay.names.length;
  const base = baseline(data);
  const fit = fitIndices({ chisq, df, base, N, G: data.length });
  const groups = data.map((d, g) => {
    const par = unpack(lay, result.x, g);
    const { Sigma, mu } = implied(par, facetOf);
    const std = par.L.map((row, i) => (row[facetOf[i]] * Math.sqrt(par.Phi[facetOf[i]][facetOf[i]])) / Math.sqrt(Sigma[i][i]));
    return { ...par, Sigma, mu, std, n: d.n };
  });
  const srmr = data.reduce((s, d, g) => s + (d.n / N) * srmrOf(d.cov, groups[g].Sigma), 0);
  const estimates = Object.fromEntries(lay.names.map((name, k) => [name, result.x[k]]));
  return { level, chisq, df, ...fit, srmr, groups, estimates, converged: result.converged, iterations: result.iterations, parameters: lay.names.length };
}

function groupF(lay, d, x, g) {
  const par = unpack(lay, x, g);
  const { Sigma, mu } = implied(par, lay.facetOf);
  const fac = spdInverse(Sigma);
  const p = Sigma.length;
  let tr = 0;
  for (let i = 0; i < p; i++) for (let k = 0; k < p; k++) tr += d.cov[i][k] * fac.inv[k][i];
  const diff = d.mean.map((v, i) => v - mu[i]);
  let dAd = 0;
  for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) dAd += diff[i] * fac.inv[i][j] * diff[j];
  return fac.logDet + tr - d.logDetS - p + dAd;
}

function fitIndices({ chisq, df, base, N, G }) {
  const d = Math.max(chisq - df, 0);
  const d0 = Math.max(base.chisq - base.df, 0);
  const cfi = 1 - d / Math.max(d0, d, 1e-12);
  const tli = (base.chisq / base.df - chisq / df) / (base.chisq / base.df - 1);
  const rmsea = df > 0 ? Math.sqrt(d / (df * (N - G))) * Math.sqrt(G) : 0;
  return { cfi, tli, rmsea, p_value: chiSquareSurvival(chisq, df) };
}

function srmrOf(S, Sigma) {
  const p = S.length;
  let sum = 0, count = 0;
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
    const r = S[i][j] / Math.sqrt(S[i][i] * S[j][j]);
    const s = Sigma[i][j] / Math.sqrt(Sigma[i][i] * Sigma[j][j]);
    sum += (r - s) ** 2;
    count++;
  }
  return Math.sqrt(sum / count);
}

/** Residual correlations (sample minus implied) of a fitted single group. */
export function residualCorrelations(S, Sigma) {
  return S.map((row, i) => row.map((v, j) => (i === j ? 0 : v / Math.sqrt(S[i][i] * S[j][j]) - Sigma[i][j] / Math.sqrt(Sigma[i][i] * Sigma[j][j]))));
}

/** Likelihood-ratio test of a restricted model against a freer one. */
export function lrTest(restricted, free) {
  const delta = restricted.chisq - free.chisq;
  const ddf = restricted.df - free.df;
  return { delta_chisq: delta, delta_df: ddf, p_value: chiSquareSurvival(Math.max(delta, 0), ddf) };
}

/**
 * Stepwise location of non-invariant parameters at one level: frees, one
 * item at a time, the loadings (`kind: 'loadings'`) or intercepts of the
 * item whose release improves chi-square most, while that improvement has
 * p < alpha. Returns the final model and the freed items in order.
 */
export function locateNonInvariant(data, { facetOf, factors, level, kind, alpha, freeLoadings = new Set(), freeIntercepts = new Set(), maxFree }) {
  let current = fitCfa(data, { facetOf, factors, level, freeLoadings, freeIntercepts });
  const freed = [];
  const loads = new Set(freeLoadings), ints = new Set(freeIntercepts);
  const limit = maxFree ?? Math.floor(facetOf.length / 2);
  while (freed.length < limit) {
    let best = null;
    for (let i = 0; i < facetOf.length; i++) {
      if (kind === 'loadings' ? loads.has(i) : (ints.has(i) || loads.has(i))) continue;
      if (kind === 'loadings' && [...loads, i].filter((k) => facetOf[k] === facetOf[i]).length >= facetOf.filter((f) => f === facetOf[i]).length) continue;
      const tryL = kind === 'loadings' ? new Set([...loads, i]) : loads;
      const tryI = kind === 'intercepts' ? new Set([...ints, i]) : ints;
      const model = fitCfa(data, { facetOf, factors, level, freeLoadings: tryL, freeIntercepts: tryI, warm: current.estimates });
      const test = lrTest(current, model);
      if (!best || test.delta_chisq > best.test.delta_chisq) best = { item: i, model, test };
    }
    if (!best || !(best.test.p_value < alpha)) break;
    freed.push({ item: best.item, ...best.test });
    if (kind === 'loadings') loads.add(best.item);
    else ints.add(best.item);
    current = best.model;
  }
  return { model: current, freed, freeLoadings: loads, freeIntercepts: ints };
}
