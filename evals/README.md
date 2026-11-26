# Evaluation sets

Evaluation sets and their recorded baselines (kit skills `agent-evals`, E5,
and `retrieval-corpus`, E9, Quality set). A gate fails on a drop from a
recorded baseline, never on an absolute threshold. Raising a baseline is a
deliberate, recorded step.

| Path | What | Run by |
| --- | --- | --- |
| `retrieval/supervisor-support.json` | E9 quality set: questions with expected evidence as source and verbatim quote | `services/retrieval/quality.test.mjs` |
| `retrieval/baseline-stub.json` | Its baseline on the lexical stub | same |

When the owner's search replaces the stub, run the same set through
`services/retrieval/quality.mjs` (`runQualitySet`) through the E9
interface (`connectRetrieval` with the new implementation) and record its own baseline next to the stub's; the stub's
numbers are not a target for it.
