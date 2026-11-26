import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './validate.mjs';

export const SCHEMA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../schemas');

/** Loads every `<name>@<version>.json` in the schema directory, keyed by `<name>@<version>`. */
export function loadSchemas(dir = SCHEMA_DIR) {
  const registry = {};
  for (const file of fs.readdirSync(dir)) {
    const match = file.match(/^([a-z][a-z0-9-]*@\d+)\.json$/);
    if (!match) continue;
    const schema = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (schema.$id !== match[1]) throw new Error(`${file}: $id is ${schema.$id}, expected ${match[1]}`);
    registry[match[1]] = schema;
  }
  return registry;
}

/**
 * Validates a pipeline file against the schema it claims in its `schema`
 * field. A file whose schema is unknown fails: a file type with no schema is
 * a defect in the pipeline definition (pipeline-artifacts, Off-schema files).
 */
export function validateFile(file, registry) {
  const name = file?.schema;
  if (typeof name !== 'string') return ['$.schema: missing; every pipeline file names its schema'];
  if (name === 'envelope@1' || !registry[name]) return [`$.schema: no schema "${name}" in schemas/`];
  return validate(file, registry[name], registry);
}
