import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkFile, importsOf } from './check-boundaries.mjs';

// The stub's directory name is assembled so that this file's own fixtures
// are not imports the gate would report.
const STUB = ['retrieval', 'stub'].join('-');
const q = (s) => `'${s}'`;

test('boundaries: a pipeline module importing the stub is caught, with any import form', () => {
  for (const text of [
    `import { createRetrieval } from ${q(`../${STUB}/retrieval.mjs`)};`,
    `import ${q(`../${STUB}/normalize.mjs`)};`,
    `const m = await import(${q(`../${STUB}/retrieval.mjs`)});`,
    `export { normalize } from "../${STUB}/normalize.mjs";`,
  ]) {
    assert.equal(checkFile('services/pipeline/x.mjs', text).length, 1, text);
  }
  assert.equal(checkFile('scripts/x.mjs', `import a from ${q(`../services/${STUB}/retrieval.mjs`)};`).length, 1);
});

test('boundaries: the interface and the stub itself may import the stub', () => {
  assert.deepEqual(checkFile('services/retrieval/interface.mjs', `import { createRetrieval } from ${q(`../${STUB}/retrieval.mjs`)};`), []);
  assert.deepEqual(checkFile(`services/${STUB}/retrieval.test.mjs`, "import { chunk } from './retrieval.mjs';"), []);
});

test('boundaries: importing the interface, or a package with a similar name, is allowed', () => {
  assert.deepEqual(checkFile('services/pipeline/x.mjs', "import { openRetrieval } from '../retrieval/interface.mjs';"), []);
  assert.deepEqual(checkFile('services/pipeline/x.mjs', `import x from ${q(STUB)};`), []);
});

test('boundaries: accepted blind spot - a computed import path is not seen', () => {
  assert.deepEqual(importsOf("const p = '../retrieval-' + 'stub/retrieval.mjs'; await import(p);"), []);
});
