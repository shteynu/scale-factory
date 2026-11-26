import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkTree, parseFrontmatter } from '../.agents/skills/shared/scripts/check-skill-tree.mjs';

/**
 * Project gate for the skills of the scale factory.
 *
 * The project's domain skills (D) and binding (P) live in `.agents/skills/`
 * and depend on the universal kit pinned as the submodule
 * `.agents/skills/shared`. This gate runs the kit's own tree checks over both
 * together, so a domain skill that depends on or links to a universal skill
 * is checked against the pinned kit, and adds what only this project knows:
 *
 * 1. Project skills carry D or P tree codes only, and no project skill shares
 *    a name with a kit skill. A U or E skill written here is a fork of the
 *    kit.
 * 2. `metadata.kit-commit` in the binding matches the commit the submodule
 *    has checked out, so the binding and the kit in force cannot drift.
 * 3. `AGENTS.md` routes to every project skill. A skill no route reaches is
 *    read by no client that lacks automatic discovery.
 * 4. Every path in the binding's `Paths` table exists, except rows marked
 *    `(planned)`.
 *
 * It cannot check that a domain rule is right; the human methodologist's
 * audit does that.
 */

const SKILLS = '.agents/skills';
const KIT = `${SKILLS}/shared`;
const BINDING = 'scale-factory-binding';

/**
 * Builds the inputs of the kit's `checkTree`. Every skill is keyed by its bare
 * name, which `checkTree` requires; kit files are also keyed under `shared/`
 * so that a project skill's `../shared/<name>/...` link resolves.
 */
export function buildTree(projectFiles, kitFiles) {
  const files = {};
  for (const [file, contents] of Object.entries(projectFiles)) files[file] = contents;
  for (const [file, contents] of Object.entries(kitFiles)) {
    files[file] = contents;
    files[`shared/${file}`] = contents;
  }
  const dirsOf = (map) =>
    [...new Set(Object.keys(map).filter((f) => f.endsWith('/SKILL.md') && f.split('/').length === 2).map((f) => f.split('/')[0]))].sort();
  return { files, projectDirs: dirsOf(projectFiles), kitDirs: dirsOf(kitFiles) };
}

export function checkLayers(projectDirs, kitDirs, files) {
  const errors = [];
  for (const dir of projectDirs) {
    if (kitDirs.includes(dir)) {
      errors.push(`${SKILLS}/${dir}: shares its name with a kit skill; rename it or fix the kit upstream.`);
    }
    const code = parseFrontmatter(files[`${dir}/SKILL.md`])?.metadata?.['tree-code'] ?? '';
    if (/^[UE]/.test(code)) {
      errors.push(`${SKILLS}/${dir}: tree-code ${code} is a kit layer; U and E skills live in shteynu/agent-skills.`);
    }
  }
  return errors;
}

export function checkKitPin(bindingSource, kitHead) {
  const pinned = parseFrontmatter(bindingSource)?.metadata?.['kit-commit'];
  if (!pinned) return [`${SKILLS}/${BINDING}/SKILL.md: no \`metadata.kit-commit\`.`];
  if (!kitHead) return [`${KIT}: submodule is not checked out; run \`git submodule update --init\`.`];
  if (!kitHead.startsWith(pinned)) {
    return [`${SKILLS}/${BINDING}/SKILL.md: kit-commit ${pinned} does not match the submodule at ${kitHead.slice(0, 12)}. Update one deliberately.`];
  }
  return [];
}

export function findMissingRoutes(agentsSource, projectDirs) {
  return projectDirs
    .filter((dir) => !agentsSource.includes(`${SKILLS}/${dir}/SKILL.md`))
    .map((dir) => `AGENTS.md: no route to \`${SKILLS}/${dir}/SKILL.md\`.`);
}

export function findBindingPaths(bindingSource) {
  const start = bindingSource.indexOf('\n## Paths');
  if (start === -1) return [];
  const rest = bindingSource.slice(start + 1);
  const end = rest.indexOf('\n## ');
  const section = end === -1 ? rest : rest.slice(0, end);
  const paths = [];
  for (const line of section.split('\n')) {
    if (!line.startsWith('|') || line.includes('(planned)')) continue;
    for (const match of line.matchAll(/`([^`]+)`/g)) paths.push(match[1]);
  }
  return paths;
}

function readTree(dir, base, files, skip = new Set()) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) readTree(full, base, files);
    else if (entry.isFile()) files[path.posix.relative(base, full)] = fs.readFileSync(full, 'utf8');
  }
  return files;
}

function main() {
  if (!fs.existsSync(`${KIT}/scripts/check-skill-tree.mjs`)) {
    console.error(`Skills check failed:\n- ${KIT}: submodule is not checked out; run \`git submodule update --init\`.`);
    process.exit(1);
  }
  const projectFiles = readTree(SKILLS, SKILLS, {}, new Set(['shared']));
  const kitFiles = {};
  for (const entry of fs.readdirSync(KIT, { withFileTypes: true })) {
    if (entry.isDirectory() && fs.existsSync(`${KIT}/${entry.name}/SKILL.md`)) {
      readTree(`${KIT}/${entry.name}`, KIT, kitFiles);
    }
  }

  const { files, projectDirs, kitDirs } = buildTree(projectFiles, kitFiles);
  const errors = [];
  errors.push(...checkLayers(projectDirs, kitDirs, files));
  errors.push(...checkTree([...projectDirs, ...kitDirs.filter((d) => !projectDirs.includes(d))], files, null).errors);

  const binding = files[`${BINDING}/SKILL.md`];
  if (!binding) {
    errors.push(`${SKILLS}/${BINDING}/SKILL.md: the project binding is missing.`);
  } else {
    let kitHead = null;
    try {
      kitHead = execFileSync('git', ['-C', KIT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    } catch {}
    errors.push(...checkKitPin(binding, kitHead));
    for (const p of findBindingPaths(binding)) {
      if (!fs.existsSync(p)) errors.push(`${SKILLS}/${BINDING}/SKILL.md: path \`${p}\` in \`Paths\` does not exist; mark it (planned) or fix it.`);
    }
  }
  errors.push(...findMissingRoutes(fs.readFileSync('AGENTS.md', 'utf8'), projectDirs));

  if (errors.length > 0) {
    console.error('Skills check failed:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log(`Skills check passed: ${projectDirs.length} project skills on ${kitDirs.length} kit skills.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
