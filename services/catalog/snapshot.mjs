import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { root } from './build.mjs';

/**
 * The catalog and bundle tests read the run, the queue, the log, the cards,
 * the comparison set and the catalog store (with the bundle specifications
 * and rendered bundles) as of a pinned commit, not the live files, so that
 * later progress of the run cannot break the gate without a code change (as
 * the driver tests do, services/pipeline/service.test.mjs; dq-035: the
 * commit is kept by the tag `gate/phase-5-catalog-snapshot`). Needs that
 * commit in the clone (not a shallow clone that lacks it).
 *
 * Blind spot: a test on the snapshot says nothing about the live catalog;
 * `node services/catalog/build.mjs` rebuilding it with nothing to write does.
 */
export const CATALOG_SNAPSHOT = '7de48d55ccec05fe121be5777b97f6f1ac2b4426';

const CARDS = 'docs/scale-factory-research-2026-11-26/cards';

/** The catalog paths (as `paths()` in build.mjs gives them) on a temp copy of the files at `commit`. */
export function pinnedPaths(commit = CATALOG_SNAPSHOT, construct = 'supervisor-support') {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'sf-catalog-snapshot-'));
  const tar = execFileSync('git', ['-C', root, 'archive', '--format=tar', commit, `runs/${construct}/store`, 'decisions/queue.yaml', 'decisions/log.yaml', 'catalog', CARDS, 'corpus/comparison'], { maxBuffer: 1 << 28 });
  execFileSync('tar', ['-x', '-C', base], { input: tar });
  return {
    catalogDir: path.join(base, 'catalog'),
    runDir: path.join(base, 'runs', construct, 'store'),
    cardsDir: path.join(base, CARDS),
    queueFile: path.join(base, 'decisions/queue.yaml'),
    logFile: path.join(base, 'decisions/log.yaml'),
    comparisonFile: path.join(base, 'corpus/comparison/comparison-set.json'),
    root: base,
  };
}
