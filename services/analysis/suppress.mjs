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
 * 2. Complementary: for every sum, if its total is visible and exactly one
 *    part is hidden, the smallest visible part is hidden too; if its total
 *    is hidden and every part is visible, the smallest part is hidden. This
 *    repeats until nothing changes, so no hidden value can be recovered by
 *    subtraction within the table.
 * 3. A hidden cell shows `suppressed`, never its size; nothing tells a
 *    primary from a complementary suppression.
 *
 * Differencing across reports over time is out of this function's reach;
 * the caller keeps groupings fixed between releases.
 */
export function suppressTable({ cells, sums = [] }, k) {
  if (!Number.isInteger(k) || k < 2) throw new Error(`minimum group size must be an integer of at least 2, got ${k}`);
  const byId = new Map(cells.map((c) => [c.id, c]));
  for (const s of sums) for (const id of [s.total, ...s.parts]) if (!byId.has(id)) throw new Error(`sum refers to an unknown cell ${id}`);
  const hidden = new Set(cells.filter((c) => c.n < k).map((c) => c.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const s of sums) {
      const hiddenParts = s.parts.filter((id) => hidden.has(id));
      const visibleParts = s.parts.filter((id) => !hidden.has(id)).sort((a, b) => byId.get(a).n - byId.get(b).n || a.localeCompare(b));
      const totalHidden = hidden.has(s.total);
      const exposed = (!totalHidden && hiddenParts.length === 1) || (totalHidden && hiddenParts.length === 0);
      if (exposed && visibleParts.length > 0) {
        hidden.add(visibleParts[0]);
        changed = true;
      } else if (exposed && visibleParts.length === 0 && !totalHidden) {
        // Only the hidden part forms the sum: the total equals it, so hide the total.
        hidden.add(s.total);
        changed = true;
      }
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
