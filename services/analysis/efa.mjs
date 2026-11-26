import { identity, inverse, matmul, seededRandom, symmetricEigen, transpose, zeros } from './numeric.mjs';

/**
 * Exploratory factor analysis (psychometric-analysis, What is computed:
 * exploratory then confirmatory): eigenvalues of the correlation matrix,
 * parallel analysis with seeded random data, principal-axis factoring with
 * iterated communalities, varimax then promax (power 4) rotation.
 */

export function correlation(rows) {
  const n = rows.length, p = rows[0].length;
  const mean = new Array(p).fill(0);
  for (const r of rows) for (let i = 0; i < p; i++) mean[i] += r[i] / n;
  const c = zeros(p, p);
  for (const r of rows) for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) c[i][j] += (r[i] - mean[i]) * (r[j] - mean[j]);
  const sd = c.map((row, i) => Math.sqrt(row[i]));
  for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) c[i][j] = c[j][i] = c[i][j] / (sd[i] * sd[j]);
  return c;
}

/**
 * Parallel analysis: the number of leading eigenvalues of the sample
 * correlation matrix that exceed the 95th percentile of eigenvalues from
 * random normal data of the same size.
 */
export function parallelAnalysis(R, n, { replicates = 30, seed = 'parallel-analysis', percentile = 0.95 } = {}) {
  const p = R.length;
  const rng = seededRandom(seed);
  const sims = Array.from({ length: p }, () => []);
  for (let r = 0; r < replicates; r++) {
    const rows = Array.from({ length: n }, () => Array.from({ length: p }, () => rng.normal()));
    const ev = symmetricEigen(correlation(rows)).values;
    ev.forEach((v, i) => sims[i].push(v));
  }
  const cut = sims.map((vals) => {
    const sorted = [...vals].sort((a, b) => a - b);
    return sorted[Math.min(sorted.length - 1, Math.floor(percentile * sorted.length))];
  });
  const observed = symmetricEigen(R).values;
  let factors = 0;
  while (factors < p && observed[factors] > cut[factors]) factors++;
  return { observed, random_95: cut, factors };
}

/** Principal-axis factoring with iterated communalities. Returns unrotated loadings (p x k). */
export function principalAxis(R, k, { maxIter = 500, tol = 1e-8 } = {}) {
  const p = R.length;
  const Rinv = inverse(R);
  let h = Rinv.map((row, i) => 1 - 1 / row[i]);
  let L = zeros(p, k);
  for (let it = 0; it < maxIter; it++) {
    const Rr = R.map((row, i) => row.map((v, j) => (i === j ? h[i] : v)));
    const { values, vectors } = symmetricEigen(Rr);
    L = vectors.map((row) => row.slice(0, k).map((v, j) => v * Math.sqrt(Math.max(values[j], 0))));
    const next = L.map((row) => row.reduce((s, v) => s + v * v, 0));
    const change = Math.max(...next.map((v, i) => Math.abs(v - h[i])));
    h = next.map((v) => Math.min(v, 0.995));
    if (change < tol) break;
  }
  return L;
}

/** Varimax rotation (Kaiser normalization). */
export function varimax(L, { maxIter = 500, tol = 1e-10 } = {}) {
  const p = L.length, k = L[0].length;
  const norms = L.map((row) => Math.sqrt(row.reduce((s, v) => s + v * v, 0)) || 1);
  let A = L.map((row, i) => row.map((v) => v / norms[i]));
  let R = identity(k);
  let d = 0;
  for (let it = 0; it < maxIter; it++) {
    const B = matmul(A, R);
    const colSq = Array.from({ length: k }, (_, j) => B.reduce((s, row) => s + row[j] ** 2, 0) / p);
    const T = B.map((row) => row.map((v, j) => v ** 3 - v * colSq[j]));
    const M = matmul(transpose(A), T);
    // Polar factor of M via its eigen-decomposition: R = M (M'M)^(-1/2).
    const { values, vectors } = symmetricEigen(matmul(transpose(M), M));
    const invSqrt = vectors.map((row) => row.map((v, j) => v / Math.sqrt(Math.max(values[j], 1e-300))));
    R = matmul(M, matmul(invSqrt, transpose(vectors)));
    const dNew = values.reduce((s, v) => s + Math.sqrt(Math.max(v, 0)), 0);
    if (dNew < d * (1 + tol)) break;
    d = dNew;
  }
  A = matmul(A, R);
  return A.map((row, i) => row.map((v) => v * norms[i]));
}

/** Promax rotation (power 4) from a varimax solution; returns pattern loadings and factor correlations. */
export function promax(L, power = 4) {
  const V = varimax(L);
  const P = V.map((row) => row.map((v) => Math.sign(v) * Math.abs(v) ** power));
  const Vt = transpose(V);
  let U = matmul(inverse(matmul(Vt, V)), matmul(Vt, P));
  const d = inverse(matmul(transpose(U), U)).map((row, i) => Math.sqrt(row[i]));
  U = U.map((row) => row.map((v, j) => v * d[j]));
  const pattern = matmul(V, U);
  const Ui = inverse(U);
  const phi = matmul(Ui, transpose(Ui));
  return { pattern, phi };
}

/**
 * Matches each extracted factor to the facet most of its primary items
 * belong to, and reports items whose primary factor maps to another facet.
 */
export function matchFactors(pattern, facetIds) {
  const k = pattern[0].length;
  const primary = pattern.map((row) => row.reduce((b, v, j) => (Math.abs(v) > Math.abs(row[b]) ? j : b), 0));
  const facets = [...new Set(facetIds)];
  const factorFacet = Array.from({ length: k }, (_, j) => {
    const counts = facets.map((f) => primary.filter((pj, i) => pj === j && facetIds[i] === f).length);
    const best = counts.indexOf(Math.max(...counts));
    return counts[best] > 0 ? facets[best] : null;
  });
  return { primary, factorFacet, misplaced: primary.map((pj, i) => (factorFacet[pj] === facetIds[i] ? null : i)).filter((i) => i !== null) };
}
