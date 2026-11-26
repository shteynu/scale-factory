import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runDryRun } from './dry-run.mjs';
import { drawCalibrationSample } from './calibration.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sf-cal-'));

test('the calibration sample is drawn by code, deterministic, blind to the agents, and says when it is short', async () => {
  const dir = tmp();
  await runDryRun({ dir });
  const a = drawCalibrationSample([dir], { items: 3, specs: 2, at: '2026-11-26T12:00:00Z' });
  const b = drawCalibrationSample([dir], { items: 3, specs: 2, at: '2026-11-26T12:00:00Z' });
  assert.deepEqual(a, b);
  assert.equal(a.items.length, 3);
  assert.ok(a.population.items >= 3);
  const shown = JSON.stringify([a.items, a.specs]);
  for (const word of ['verdict', 'relevance', 'rationale', 'writer', 'outcome']) assert.ok(!shown.includes(word), word);
  assert.deepEqual(Object.keys(a.agent_ratings.items).sort(), a.items.map((i) => i.id).sort());
  assert.match(a.short.join(' '), /0 of 2 specification versions/);
  const other = drawCalibrationSample([dir], { items: 3, specs: 2, seed: 'another', at: '2026-11-26T12:00:00Z' });
  assert.equal(other.items.length, 3);
});
