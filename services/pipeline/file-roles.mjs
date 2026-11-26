import fs from 'node:fs';

/**
 * A role whose output an agent wrote to a file (a subagent, or a session
 * acting in one role). The coordinator treats it like any role: it checks the
 * file against the step contract and stores it only if it passes. A missing
 * file is a failure with a visible cause, never an empty result.
 */
export function fileRole(pathOf) {
  return async ({ inputs }) => {
    const file = typeof pathOf === 'function' ? pathOf(inputs) : pathOf;
    if (!fs.existsSync(file)) {
      throw Object.assign(new Error(`no output file ${file}; the agent for this role has not written it`), { code: 'MISSING_OUTPUT' });
    }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed) ? parsed : [parsed];
  };
}
