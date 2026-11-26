import fs from 'node:fs';
import path from 'node:path';

/**
 * File store of one pipeline run. State is the files and the logs, so a run
 * can be resumed from the directory alone (orchestration, Resuming).
 *
 *   files/<id>@<version>.json   every pipeline file; never overwritten
 *   steps/<key>.json            recorded result of a step, by idempotency key
 *   log/transitions.jsonl       every status transition
 *   log/attempts.jsonl          every role call: success or failure, with cause
 *   log/refusals.jsonl          every transition the coordinator refused
 */
export function createStore(dir) {
  const sub = (name) => {
    const p = path.join(dir, name);
    fs.mkdirSync(p, { recursive: true });
    return p;
  };
  const filesDir = sub('files');
  const stepsDir = sub('steps');
  const logDir = sub('log');

  const fileName = (id, version) => path.join(filesDir, `${id}@${version}.json`);

  return {
    dir,
    put(file) {
      const target = fileName(file.id, file.version);
      if (fs.existsSync(target)) throw new Error(`${file.id}@${file.version} already exists; write a new version instead`);
      fs.writeFileSync(target, `${JSON.stringify(file, null, 2)}\n`, { flag: 'wx' });
    },
    get(id, version) {
      const target = fileName(id, version);
      return fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : null;
    },
    latest(id) {
      const versions = fs.readdirSync(filesDir)
        .map((f) => f.match(/^(.+)@(\d+)\.json$/))
        .filter((m) => m && m[1] === id)
        .map((m) => Number(m[2]));
      return versions.length === 0 ? null : this.get(id, Math.max(...versions));
    },
    ids() {
      return [...new Set(fs.readdirSync(filesDir).map((f) => f.replace(/@\d+\.json$/, '')))].sort();
    },
    getStep(key) {
      const target = path.join(stepsDir, `${key}.json`);
      return fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, 'utf8')) : null;
    },
    putStep(key, record) {
      fs.writeFileSync(path.join(stepsDir, `${key}.json`), `${JSON.stringify(record, null, 2)}\n`, { flag: 'wx' });
    },
    append(log, entry) {
      fs.appendFileSync(path.join(logDir, `${log}.jsonl`), `${JSON.stringify(entry)}\n`);
    },
    read(log) {
      const target = path.join(logDir, `${log}.jsonl`);
      if (!fs.existsSync(target)) return [];
      return fs.readFileSync(target, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
    },
  };
}
