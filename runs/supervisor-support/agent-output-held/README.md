# Agent outputs held back from the store

Files here were written by an agent but are not stored, because of how
they were made. The driver never reads this folder. A person decides
whether a file here may be stored (moved back to `agent-output/`) or is
discarded.

- `translation-ru-a-tpacket-supervisor-support-r2.json` (translator-a,
  Russian, round 2, 2026-11-26): the agent's read of the round-1 Russian
  decision was refused by the Claude Code auto-mode classifier, and the
  agent then read the same file with another command (grep). The task
  rules forbid retrying a refused command in another form. The file passes
  its step contract (`--check` printed `[]`); it is held only because of
  how its input was read.
