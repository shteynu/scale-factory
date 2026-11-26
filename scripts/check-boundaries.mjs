import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Gate: import boundaries of the scale factory.
 *
 * Rule (skills plan, section 9, phase 4: "search goes through the E9
 * interface"; retrieval-corpus, Who builds what): code reaches the corpus
 * only through `services/retrieval/interface.mjs`. Only that directory and
 * the stub's own directory may import from `services/retrieval-stub/`. A
 * caller that imports the stub directly keeps working on the stub when the
 * owner's implementation is swapped in, silently, which is why an ordinary
 * test cannot hold this rule: the violation arrives in a new file.
 *
 * Scope: every .mjs and .js file in the repository except `.git`,
 * `node_modules`, the pinned kit (`.agents/skills/shared`), and recorded run
 * artifacts (`runs/`, `evals/roles/<role>/runs/`), which are records of what
 * ran, not code in force.
 *
 * Blind spots, accepted: an import path computed at run time, and a module
 * that reads the stub's files with `fs` instead of importing them.
 */

export const ALLOWED_DIRS = ['services/retrieval', 'services/retrieval-stub'];
const SKIP = [/^\.git\//, /(^|\/)node_modules\//, /^\.agents\/skills\/shared\//, /^runs\//, /^evals\/roles\/[^/]+\/runs\//];
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)(['"])([^'"]+)\1/gm;

/** Import specifiers in a module's source text. */
export function importsOf(text) {
  return [...text.matchAll(SPECIFIER)].map((m) => m[2]);
}

/** Violations for one file: `{ file, specifier }` for each import of the stub from outside the allowed directories. */
export function checkFile(file, text) {
  const dir = path.posix.dirname(file);
  if (ALLOWED_DIRS.some((d) => dir === d || dir.startsWith(`${d}/`))) return [];
  return importsOf(text)
    .filter((s) => s.startsWith('.'))
    .filter((s) => path.posix.normalize(path.posix.join(dir, s)).startsWith('services/retrieval-stub/'))
    .map((specifier) => ({ file, specifier }));
}

export function listModules(root, rel = '') {
  const out = [];
  for (const entry of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${entry.name}` : entry.name;
    if (SKIP.some((re) => re.test(entry.isDirectory() ? `${p}/` : p))) continue;
    if (entry.isDirectory()) out.push(...listModules(root, p));
    else if (/\.(mjs|js)$/.test(entry.name)) out.push(p);
  }
  return out.sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const files = listModules(root);
  const violations = files.flatMap((f) => checkFile(f, fs.readFileSync(path.join(root, f), 'utf8')));
  for (const v of violations) {
    console.error(`${v.file}: imports ${v.specifier}; reach the corpus through services/retrieval/interface.mjs (E9 interface) instead.`);
  }
  if (violations.length) process.exit(1);
  console.log(`Boundaries check passed: ${files.length} modules, none imports the retrieval stub from outside ${ALLOWED_DIRS.join(' and ')}.`);
}
