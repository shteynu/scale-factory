import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTree, checkKitPin, checkLayers, findBindingPaths, findMissingRoutes } from './check-skills.mjs';

const skill = (name, code, extra = '') =>
  `---\nname: ${name}\ndescription: d\nmetadata:\n  tree-code: ${code}\n  kit-commit: abc1234\n---\n\n## How to read this skill\n\nAlways in force: \`Paths\`.\n\n## Paths\n\n${extra}\n`;

test('kit files are reachable both by name and under shared/', () => {
  const { files, projectDirs, kitDirs } = buildTree(
    { 'd1/SKILL.md': skill('d1', 'D1') },
    { 'u1/SKILL.md': skill('u1', 'U1'), 'u1/references/r.md': 'r' },
  );
  assert.deepEqual(projectDirs, ['d1']);
  assert.deepEqual(kitDirs, ['u1']);
  assert.ok(files['u1/references/r.md'] && files['shared/u1/references/r.md']);
});

test('a project skill may not take a kit layer or a kit name', () => {
  const { files, projectDirs, kitDirs } = buildTree(
    { 'u9/SKILL.md': skill('u9', 'U9'), 'u1/SKILL.md': skill('u1', 'D2') },
    { 'u1/SKILL.md': skill('u1', 'U1') },
  );
  const errors = checkLayers(projectDirs, kitDirs, files);
  assert.ok(errors.some((e) => e.includes('u9') && e.includes('kit layer')));
  assert.ok(errors.some((e) => e.includes('u1') && e.includes('shares its name')));
});

test('the kit pin must match the checked-out submodule', () => {
  const binding = skill('b', 'P1');
  assert.deepEqual(checkKitPin(binding, 'abc1234def'), []);
  assert.match(checkKitPin(binding, 'fff0000')[0], /does not match/);
  assert.match(checkKitPin(binding, null)[0], /not checked out/);
  assert.match(checkKitPin(skill('b', 'P1').replace('  kit-commit: abc1234\n', ''), 'abc')[0], /no `metadata.kit-commit`/);
});

test('every project skill needs a route in AGENTS.md', () => {
  const agents = 'Read `.agents/skills/d1/SKILL.md`.';
  assert.deepEqual(findMissingRoutes(agents, ['d1']), []);
  assert.match(findMissingRoutes(agents, ['d1', 'd2'])[0], /d2/);
});

test('binding paths are collected from the Paths table, skipping planned rows', () => {
  const binding = skill('b', 'P1', '| What | Path |\n| --- | --- |\n| A | `docs/a.md` |\n| B | `schemas/` (planned) |\n\n## Next\n\n`not/a/path`');
  assert.deepEqual(findBindingPaths(binding), ['docs/a.md']);
});
