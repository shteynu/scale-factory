import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCoordinator } from './coordinator.mjs';
import { advanceReviewed, buildReviewPacket, createItems, itemPipeline } from './item-pipeline.mjs';
import { stubRoles } from './stub-roles.mjs';
import { applyTranslations, buildTranslationPacket } from './translation.mjs';

/**
 * Dry run of the skills plan, phase 1: stub roles pass files by schema
 * through the coordinator, and a person's transition is refused to every
 * agent and to code. Deterministic: a fixed clock, so two runs write the
 * same files.
 */

export function fixedClock(start = Date.parse('2026-11-26T12:00:00Z')) {
  let tick = 0;
  return () => new Date(start + 1000 * tick++).toISOString();
}

const claim = (text) => ({ text, citations: [], analyst_proposal: true });

/** A placeholder specification, approved provisionally as the panel would. */
export function placeholderSpec(at) {
  return {
    id: 'spec-dry-run',
    version: 1,
    schema: 'construct-spec@1',
    produced_by: { role: 'construct-analysis', skill: 'construct-analysis@fixture' },
    inputs: [],
    produced_at: at,
    status: 'approved',
    provisional: true,
    content: {
      construct: 'dry-run',
      name: 'Dry-run placeholder construct',
      definition: claim('Placeholder definition; the dry run tests the pipeline, not a construct.'),
      facets: [
        { id: 'f1', name: 'Facet one', definition: claim('Placeholder facet one.'), distinct_from: 'Not facet two.' },
        { id: 'f2', name: 'Facet two', definition: claim('Placeholder facet two.'), distinct_from: 'Not facet one.' },
      ],
      boundaries: [claim('Placeholder boundary.')],
      neighbors: [],
      population: claim('Placeholder population.'),
      time_frame: claim('Placeholder time frame.'),
      response_type: claim('Placeholder response type.'),
      existing_scales: [],
      queries: [],
    },
  };
}

export async function runDryRun({ dir, clock = fixedClock(), decisions = new Map() }) {
  const roles = stubRoles({ definition: itemPipeline, at: clock });
  const c = createCoordinator({ dir, definition: itemPipeline, roles, clock, decisions, budget: { calls: 10 } });
  const report = { steps: [], refusals: [] };
  const must = (name, result) => {
    report.steps.push({ step: name, ok: result.ok, reused: result.reused ?? false, outputs: result.outputs ?? [] });
    if (!result.ok) throw new Error(`${name} failed: ${result.failure.cause}`);
    return result.outputs;
  };

  const spec = c.intake(placeholderSpec(clock()));
  const [pool] = must('write-items', await c.runStep('write-items', [spec]));
  const items = createItems(c, pool);
  const packet = buildReviewPacket(c, [pool], { id: 'packet-dry-run', at: clock() });
  const [review] = must('review-items', await c.runStep('review-items', [packet]));
  const [rights] = must('check-rights', await c.runStep('check-rights', [packet]));
  const { moved, held } = advanceReviewed(c, items, [review, rights]);

  // Translation is not run in the dry run: stub decisions (one form per
  // language, no translators or reconciler) move one item to `translated`
  // so that a person's transition can be attempted from the right status.
  const [first] = moved;
  const tpacket = buildTranslationPacket(c, [first], { id: 'tpacket-dry-run', at: clock(), source: [] });
  const stubDecisions = ["he", "ru"].map((language) => c.intake({
    id: `decision-dry-run-${language}`,
    version: 1,
    schema: 'translation-decision@1',
    produced_by: { role: 'methodologist-panel', skill: 'methodologist-panel@draft' },
    inputs: [tpacket],
    produced_at: clock(),
    status: 'done',
    provisional: true,
    content: {
      reconciliation: tpacket,
      packet: tpacket,
      language,
      units: c.file(tpacket).content.units.map((u) => ({ unit: u.id, choice: 'other', final: { '*/*': `dry-run stub (${language})` }, reason: 'Dry-run stub: no translation exists.', depends_on: [] })),
      open_for_expert: [],
    },
  }));
  const panel = applyTranslations(c, [first], stubDecisions);
  if (panel.moved.length !== 1) throw new Error(`panel stub: ${panel.held.map((h) => h.reason).join('; ')}`);

  for (const actor of [
    { kind: 'role', name: 'methodologist-panel' },
    { kind: 'role', name: 'item-review' },
    { kind: 'code', name: 'coordinator' },
    { kind: 'person', name: 'owner' },
  ]) {
    const attempt = c.transition(first, 'interviewed', actor, { decision: actor.kind === 'person' ? 'dl-999' : undefined });
    if (attempt.ok) throw new Error(`${actor.kind} ${actor.name} performed a person's transition`);
    report.refusals.push({ actor: `${actor.kind}:${actor.name}`, reason: attempt.refusal.reason });
  }

  report.items = Object.fromEntries(items.map((id) => [id, c.unit(id).status]));
  report.held = held;
  report.calls = c.calls;
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), 'scale-factory-dry-run-'));
  const report = await runDryRun({ dir });
  console.log(JSON.stringify({ dir, ...report }, null, 2));
}
