import fs from 'node:fs';

/**
 * Reads the decision log (`decisions/log.yaml`) into a map from entry id to
 * `{ decided_by, option, queue_entry, text }`. The coordinator needs only
 * `decided_by` to check that a person's transition cites a real decision by
 * the right owner; the analysis and the assembler also check what a decision
 * is about (its queue entry, or the text of the entry).
 *
 * The log's format is fixed (human-gates, references/decision-record.md):
 * a YAML list whose entries start with `- id:` and carry `decided_by:` as a
 * top-level key. This reader handles exactly that shape and refuses an
 * entry it cannot read rather than guessing.
 */
export function loadDecisionLog(file) {
  const entries = new Map();
  let current = null;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const start = line.match(/^- id:\s*(\S+)\s*$/);
    if (start) {
      if (current) finish(current, entries);
      current = { id: start[1], lines: [line] };
      continue;
    }
    if (current) current.lines.push(line);
    const field = line.match(/^ {2}(decided_by|option|queue_entry):\s*(.+?)\s*$/);
    if (current && field) current[field[1]] = field[2];
  }
  if (current) finish(current, entries);
  return entries;
}

function finish(entry, entries) {
  if (!/^dl-\d+$/.test(entry.id) || !entry.decided_by) throw new Error(`decision log entry ${entry.id}: no id or no decided_by`);
  if (entries.has(entry.id)) throw new Error(`decision log entry ${entry.id} appears twice`);
  entries.set(entry.id, { decided_by: entry.decided_by, option: entry.option, queue_entry: entry.queue_entry && entry.queue_entry !== 'null' ? entry.queue_entry : null, text: entry.lines.join('\n') });
}
