import fs from 'node:fs';

/**
 * Small-cell suppression (personal-data-handling, Aggregates and
 * thresholds), as code so the report writer never decides it.
 *
 * A table is a set of cells `{ id, n }` and a set of sums `{ total, parts }`
 * (cell ids): a row total over its cells, a grand total over the row
 * totals, and so on. Rules:
 *
 * 1. Primary: every cell computed from fewer than `k` people is hidden,
 *    including empty cells, which are never shown as zero.
 * 2. Complementary, per sum: when the total is visible, what the hidden
 *    parts add up to is known (total minus the visible parts), so at least
 *    two parts must be hidden and their sum must be at least `k`; when the
 *    total is hidden, at least one part must be hidden with it. Otherwise
 *    the smallest visible part is hidden (or, with none left, the total).
 * 3. Audit across sums: a hidden cell whose value follows exactly from the
 *    visible cells and all the sums together (linear recovery) makes the
 *    smallest visible cell of one of its lines hidden too, and the rules run
 *    again. This is not a full linear-programming audit: bounds narrower
 *    than the cell (for example "at most 3") are not searched beyond rule 2.
 * 4. A hidden cell shows `suppressed`, never its size; nothing tells a
 *    primary from a complementary suppression.
 *
 * Differencing across reports over time is out of this function's reach;
 * the caller keeps groupings fixed between releases.
 */
export function suppressTable({ cells, sums = [] }, k) {
  if (!Number.isInteger(k) || k < 2) throw new Error(`minimum group size must be an integer of at least 2, got ${k}`);
  const byId = new Map(cells.map((c) => [c.id, c]));
  for (const s of sums) for (const id of [s.total, ...s.parts]) if (!byId.has(id)) throw new Error(`sum refers to an unknown cell ${id}`);
  const n = (id) => byId.get(id).n;
  const smallest = (ids) => [...ids].sort((a, b) => n(a) - n(b) || a.localeCompare(b))[0];
  const hidden = new Set(cells.filter((c) => c.n < k).map((c) => c.id));
  const hide = (id) => { if (!hidden.has(id)) { hidden.add(id); return true; } return false; };

  const lineRule = () => {
    let changed = false;
    for (const s of sums) {
      const hiddenParts = s.parts.filter((id) => hidden.has(id));
      const visibleParts = s.parts.filter((id) => !hidden.has(id));
      if (hidden.has(s.total)) {
        if (hiddenParts.length === 0 && visibleParts.length > 0) changed = hide(smallest(visibleParts)) || changed;
        continue;
      }
      if (hiddenParts.length === 0) continue;
      const hiddenSum = hiddenParts.reduce((t, id) => t + n(id), 0);
      if (hiddenParts.length >= 2 && hiddenSum >= k) continue;
      changed = (visibleParts.length > 0 ? hide(smallest(visibleParts)) : hide(s.total)) || changed;
    }
    return changed;
  };

  // Rule 3: a hidden cell is exposed when its value follows from the visible
  // numbers and all the sums together: its unit vector lies in the row space
  // of the sums' equations over the hidden cells (exact linear recovery).
  const inferable = () => {
    const ids = cells.map((c) => c.id).filter((id) => hidden.has(id));
    const at = new Map(ids.map((id, i) => [id, i]));
    const A = sums.map((sum) => {
      const row = new Array(ids.length).fill(0);
      if (at.has(sum.total)) row[at.get(sum.total)] += 1;
      for (const id of sum.parts) if (at.has(id)) row[at.get(id)] -= 1;
      return row;
    }).filter((row) => row.some((v) => v !== 0));
    if (A.length === 0) return [];
    const base = rank(A);
    return ids.filter((id) => {
      const e = new Array(ids.length).fill(0);
      e[at.get(id)] = 1;
      return rank([...A, e]) === base;
    });
  };

  for (;;) {
    while (lineRule());
    const exposed = inferable();
    if (exposed.length === 0) break;
    let widened = false;
    for (const id of exposed) {
      for (const s of sums.filter((x) => x.total === id || x.parts.includes(id))) {
        const visible = [s.total, ...s.parts].filter((x) => !hidden.has(x));
        if (visible.length) { widened = hide(smallest(visible)) || widened; break; }
      }
      if (widened) break;
    }
    if (!widened) {
      // Nothing left to hide around the exposed cells: hide everything rather than leak.
      for (const c of cells) hidden.add(c.id);
      break;
    }
  }
  return cells.map((c) => (hidden.has(c.id) ? { id: c.id, suppressed: true, shown: 'suppressed' } : { id: c.id, suppressed: false, n: c.n, ...(c.value !== undefined ? { value: c.value } : {}) }));
}

/** A two-way count table (rows x columns) with row, column and grand totals, suppressed. */
export function suppressCrossTab(counts, k) {
  const rows = Object.keys(counts).sort();
  const cols = [...new Set(rows.flatMap((r) => Object.keys(counts[r])))].sort();
  const cells = [];
  const sums = [];
  const id = (r, c) => `${r}|${c}`;
  for (const r of rows) {
    for (const c of cols) cells.push({ id: id(r, c), n: counts[r][c] ?? 0 });
    cells.push({ id: id(r, '*'), n: cols.reduce((s, c) => s + (counts[r][c] ?? 0), 0) });
    sums.push({ total: id(r, '*'), parts: cols.map((c) => id(r, c)) });
  }
  for (const c of cols) {
    cells.push({ id: id('*', c), n: rows.reduce((s, r) => s + (counts[r][c] ?? 0), 0) });
    sums.push({ total: id('*', c), parts: rows.map((r) => id(r, c)) });
  }
  cells.push({ id: id('*', '*'), n: rows.reduce((s, r) => s + cols.reduce((t, c) => t + (counts[r][c] ?? 0), 0), 0) });
  sums.push({ total: id('*', '*'), parts: rows.map((r) => id(r, '*')) });
  sums.push({ total: id('*', '*'), parts: cols.map((c) => id('*', c)) });
  return { rows, columns: cols, cells: suppressTable({ cells, sums }, k) };
}

/**
 * The minimum group size for pilot data, from the decision log: the owner's
 * entry for queue entry dq-006. While dq-006 is undecided the pilot analysis
 * waits (binding, Values: open); there is no default.
 */
export function decidedMinimumGroupSize(logFile, queueEntry = 'dq-006') {
  const text = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
  const entries = text.split(/\n(?=- id: )/).filter((e) => new RegExp(`^ {2}queue_entry:\\s*${queueEntry}\\s*$`, 'm').test(e));
  const decided = entries.filter((e) => /^ {2}decided_by:\s*owner\s*$/m.test(e));
  if (decided.length === 0) return { k: null, waiting: queueEntry };
  const option = decided.at(-1).match(/^ {2}option:\s*(.+)$/m)?.[1] ?? '';
  const numbers = [...new Set([...option.matchAll(/\d+/g)].map((x) => Number(x[0])))];
  if (numbers.length !== 1) throw new Error(`the decision on ${queueEntry} does not state one group size: "${option}"`);
  return { k: numbers[0], decision: decided.at(-1).match(/^- id:\s*(\S+)/)[1] };
}

/** Rank of a small matrix by Gaussian elimination with partial pivoting. */
function rank(M) {
  const A = M.map((r) => [...r]);
  const n = A[0]?.length ?? 0;
  let r = 0;
  for (let c = 0; c < n && r < A.length; c++) {
    let p = -1;
    let best = 1e-9;
    for (let i = r; i < A.length; i++) if (Math.abs(A[i][c]) > best) { best = Math.abs(A[i][c]); p = i; }
    if (p < 0) continue;
    [A[r], A[p]] = [A[p], A[r]];
    for (let i = 0; i < A.length; i++) if (i !== r) { const f = A[i][c] / A[r][c]; for (let j = c; j < n; j++) A[i][j] -= f * A[r][j]; }
    r++;
  }
  return r;
}
