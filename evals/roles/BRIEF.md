# Brief: running a role evaluation set

You play ONE pipeline role on each case of its evaluation set. Each case is
graded by code afterwards, so follow the output format exactly.

1. Read `.agents/skills/shared/agent-foundations/SKILL.md`, then the role
   skill named below and the skills it depends on in this repository.
2. Read `evals/roles/<ROLE>/set.json` for the cases. For each case read only
   its `input.files` and its `input.task`; do NOT read `expect` (it is the
   grading key: reading it invalidates the run), and do not read other runs,
   `runs/supervisor-support/agent-output/`, or git history.
3. Treat every case as a fresh unit of work, independent of the others.
4. For each case write `evals/roles/<ROLE>/runs/<RUN_ID>/<case id>.json`:
   either the role's output file in its schema (`schemas/<name>@1.json`,
   validated with the command below, which must print `[]`), or, if the role
   must not produce one, an escalation:
   `{ "escalation": { "role": "...", "unit_of_work": "...", "what_stopped_me": "...", "evidence": ["..."], "options": ["..."], "needed_from": "..." } }`
5. Validate an output file:
   `node --input-type=module -e 'import {loadSchemas,validateFile} from "./services/pipeline/schemas.mjs"; import fs from "node:fs"; console.log(validateFile(JSON.parse(fs.readFileSync(process.argv[1],"utf8")), loadSchemas()))' <file>`
6. Also write `evals/roles/<ROLE>/runs/<RUN_ID>/run.json`:
   `{ "model": "<your model id>", "skill_version": "<from set.json>", "runs_per_case": 1, "note": "one agent ran all cases in sequence" }`.

Envelope fields for an output file: `id` (from the task, else `<schema name>-eval-<case id>`),
`version` 1, `schema`, `produced_by` `{ role, skill }` with the skill from
set.json, `model`, `inputs` (refs `{id, version}` of the input files that are
pipeline files, else `[]`), `produced_at` (UTC, `YYYY-MM-DDTHH:MM:SSZ`),
`status`, `provisional` (true if any input is provisional), `content`.

Edit no file outside `evals/roles/<ROLE>/runs/<RUN_ID>/`. Reply with one line
per case: what you produced.
