/**
 * A small JSON Schema validator for the pipeline's own schemas.
 *
 * It supports exactly the keywords the files in `schemas/` use, so the
 * project needs no dependency: `type`, `enum`, `const`, `required`,
 * `properties`, `additionalProperties`, `items`, `minItems`, `minLength`,
 * `pattern`, `minimum`, `maximum`, `allOf`, `uniqueItems` and `$ref`
 * (`#/$defs/<name>` inside a schema, `<schema-file>` or
 * `<schema-file>#/$defs/<name>` across schemas). An unsupported keyword is
 * an error, so a schema can never silently check less than it says.
 */

const SUPPORTED = new Set([
  '$schema', '$id', '$defs', '$comment', 'title', 'description',
  'type', 'enum', 'const', 'required', 'properties', 'additionalProperties',
  'items', 'minItems', 'minLength', 'pattern', 'minimum', 'maximum', 'allOf',
  'uniqueItems', '$ref',
]);

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (Number.isInteger(value)) return 'integer';
  return typeof value;
}

function matchesType(value, type) {
  const actual = typeOf(value);
  if (type === 'number') return actual === 'number' || actual === 'integer';
  return actual === type;
}

function resolveRef(ref, current, registry) {
  const [file, pointer] = ref.split('#');
  const root = file ? registry[file] : current;
  if (!root) throw new Error(`unknown schema reference ${ref}`);
  if (!pointer) return root;
  let node = root;
  for (const part of pointer.split('/').filter(Boolean)) {
    node = node?.[part];
    if (node === undefined) throw new Error(`unresolved schema reference ${ref}`);
  }
  return { ...node, __root: root };
}

function check(value, schema, at, root, registry, errors) {
  const base = schema.__root ?? root;
  for (const key of Object.keys(schema)) {
    if (key !== '__root' && !SUPPORTED.has(key)) throw new Error(`schema keyword "${key}" at ${at} is not supported`);
  }
  if (schema.$ref) {
    const target = resolveRef(schema.$ref, base, registry);
    check(value, target, at, target.__root ?? target, registry, errors);
  }
  for (const part of schema.allOf ?? []) check(value, part, at, base, registry, errors);

  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(value, t))) {
      errors.push(`${at}: expected ${types.join(' or ')}, got ${typeOf(value)}`);
      return;
    }
  }
  if ('const' in schema && JSON.stringify(value) !== JSON.stringify(schema.const)) {
    errors.push(`${at}: must be ${JSON.stringify(schema.const)}`);
  }
  if (schema.enum && !schema.enum.some((option) => JSON.stringify(option) === JSON.stringify(value))) {
    errors.push(`${at}: must be one of ${schema.enum.map((o) => JSON.stringify(o)).join(', ')}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) errors.push(`${at}: shorter than ${schema.minLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${at}: does not match ${schema.pattern}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${at}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${at}: above ${schema.maximum}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${at}: fewer than ${schema.minItems} items`);
    if (schema.uniqueItems) {
      const seen = new Set(value.map((v) => JSON.stringify(v)));
      if (seen.size !== value.length) errors.push(`${at}: items are not unique`);
    }
    if (schema.items) value.forEach((item, i) => check(item, schema.items, `${at}[${i}]`, base, registry, errors));
  }
  if (typeOf(value) === 'object') {
    for (const key of schema.required ?? []) {
      if (!(key in value)) errors.push(`${at}: missing required field "${key}"`);
    }
    const props = schema.properties ?? {};
    for (const [key, child] of Object.entries(value)) {
      if (props[key]) check(child, props[key], `${at}.${key}`, base, registry, errors);
      else if (schema.additionalProperties === false) errors.push(`${at}: unexpected field "${key}"`);
      else if (typeof schema.additionalProperties === 'object') {
        check(child, schema.additionalProperties, `${at}.${key}`, base, registry, errors);
      }
    }
  }
}

/**
 * Validates `value` against `schema`. `registry` maps schema file names
 * (for example `envelope@1`) to schemas, for cross-schema `$ref`.
 * Returns a list of error messages; empty means valid.
 */
export function validate(value, schema, registry = {}) {
  const errors = [];
  check(value, schema, '$', schema, registry, errors);
  return errors;
}
