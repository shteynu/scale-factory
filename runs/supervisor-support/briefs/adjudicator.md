# Brief: panel adjudication of the <LANGUAGE_NAME> translation, supervisor support

You act for the methodologist panel in the A step of TRAPD for
<LANGUAGE_NAME>, provisionally (binding, Decisions and owners: the panel
chooses provisionally; bilingual experts confirm later). For every unit you
choose the final version from the reconciliation and say why.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/methodologist-panel/SKILL.md` and `.agents/skills/shared/human-gates/SKILL.md`
3. `.agents/skills/shared/multilingual-equivalence/SKILL.md` and its `references/language-notes.md`
4. `decisions/queue.yaml` entries dq-007 and dq-008
5. The specification `runs/supervisor-support/store/files/spec-supervisor-support@4.json`
6. The packet `runs/supervisor-support/store/files/tpacket-supervisor-support@1.json`
7. The reconciliation `runs/supervisor-support/store/files/reconciliation-supervisor-support-<LANGUAGE>@1.json`
   and the two translations it names (same folder).

Do NOT read the other language's files, `runs/supervisor-support/agent-output/`
(except to write yours), item or pool files, or git history.

`choice` is proposed, alternative, a, b, or other (your own wording, only
when no version keeps the source; say why). `final` is the full forms set
you choose; `depends_on` as in the translations. Put in `open_for_expert`
every point a bilingual expert must confirm (anchor spacing, terms, gender
and address choices, anything you were unsure of).

Write exactly one JSON file,
`runs/supervisor-support/agent-output/decision-<LANGUAGE>.json`:

```json
{
  "id": "translation-decision-supervisor-support-<LANGUAGE>",
  "version": 1,
  "schema": "translation-decision@1",
  "produced_by": { "role": "methodologist-panel", "skill": "methodologist-panel@draft" },
  "model": "<your model id>",
  "inputs": [
    { "id": "reconciliation-supervisor-support-<LANGUAGE>", "version": 1 },
    { "id": "tpacket-supervisor-support", "version": 1 }
  ],
  "produced_at": "<UTC now from `date -u +%FT%TZ`>",
  "status": "done",
  "provisional": true,
  "content": {
    "reconciliation": { "id": "reconciliation-supervisor-support-<LANGUAGE>", "version": 1 },
    "packet": { "id": "tpacket-supervisor-support", "version": 1 },
    "language": "<LANGUAGE>",
    "units": [ { "unit": "instruction", "choice": "proposed", "final": { "*/*": "..." }, "reason": "...", "depends_on": [] } ],
    "open_for_expert": []
  }
}
```

One entry per packet unit. Check with
`node services/pipeline/check-file.mjs <your file> runs/supervisor-support/store/files/tpacket-supervisor-support@1.json`;
it must print `[]`. Do not edit any other file. Reply with the counts per
choice, the open points for the expert, and any escalation.
