import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadSchemas, validateFile } from './schemas.mjs';
import { coverageProblems, translationChecks } from './translation.mjs';

/**
 * What the coordinator will check on an agent's output, runnable by the
 * agent before it hands the file back:
 *
 *   node services/pipeline/check-file.mjs <file> [<packet file>]
 *
 * Schema, then the content checks for that schema, then (with a packet) that
 * the file's units are exactly the packet's. Prints [] when it passes.
 */
export function checkFile(file, packet) {
  const errors = validateFile(file, loadSchemas());
  if (errors.length) return errors;
  const content = translationChecks[file.schema];
  const more = content ? content(file) : [];
  return packet ? [...more, ...coverageProblems(file, packet)] : more;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [filePath, packetPath] = process.argv.slice(2);
  const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  console.log(JSON.stringify(checkFile(read(filePath), packetPath ? read(packetPath) : null), null, 2));
}
