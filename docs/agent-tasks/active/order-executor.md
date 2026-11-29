# Order executor without Claude Code

## Metadata

- Branch: order-executor
- Base branch: main
- Base commit: 3cac6da
- Status: planned, not started; the design needs the owner's decisions below
- Last updated: 2026-11-29
- Last agent/tool: Claude Code (desktop app), claude-opus-5-5

## Objective

Run the pipeline's agent steps (the orders that `services/pipeline/run.mjs`
writes to `runs/<construct>/orders/`) without starting a Claude Code
subagent for each one. Each order goes straight to the model, carrying the
order and the files it names, and the answer comes back as JSON in the
step's schema. The aim is to cut the token cost of an autonomous run
without changing what each role reads or how its output is checked (owner,
2026-11-29).

## Why: what was measured

These figures come from the usage records in the transcripts of the 8
Claude Code sessions in this project, read on 2026-11-29.

- **Starting context.** Before a subagent reads anything it already holds
  about 71k tokens (median of its first call); the main session holds about
  93k. This is Claude Code's system prompt, its tool definitions and the
  lists of MCP servers and plugins.
- **What the skills add.** A role reads about 5–7k tokens of skills for its
  order (for example writer-q: agent-foundations, item-writing,
  item-quality-rules, scale-domain-foundations, one section of the
  binding). So about 90% of a subagent's input is the environment, not
  the skills. The skills are small enough: all of the kit's SKILL.md
  files together are about 21k words, and the project's about 8.5k.
- **Totals over the 8 sessions.** Main sessions: 396M tokens read from
  cache, 5.4M written to cache, 1.6M output. Subagents: 114M read from
  cache, 17.5M written to cache, 3.5M output. With cache writes and output
  weighted at their higher prices, the two halves cost roughly the same.
- **What was not measured.** How much smaller the starting context is
  without the project's unrelated MCP servers and plugins. A headless call
  (`claude -p`) returned 401: no API key is set up on this machine.

Estimate, not measured: an order sent straight to the API with only its
named files starts at about 6–10k tokens instead of about 71k, so about
7–10 times less per agent step.

## Design sketch (provisional, before an ADR)

The executor is a code step beside the driver (ADR-002). The driver keeps
writing orders, storing outputs and refusing ones that do not fit the step
contract; that does not change.

1. Read `runs/<construct>/orders/<order>.json` (pipeline, step, inputs,
   output, model, role) and the brief `<order>.md`.
2. Build the prompt from the files the brief tells the role to read and
   nothing else. To do this, the driver should write that list into
   `<order>.json` as data. Today the list is only prose in the `.md`.
3. Put the shared part first (agent-foundations, the binding's sections,
   the role skill) so that it is cached across orders of the same role, and
   the order's own inputs after it.
4. Call the model and effort that `<order>.json` names. Ask for the
   output schema of the step (`schemas/`) as structured output.
5. Write the answer to the order's `output` path, plus a run record: the
   model and effort actually applied, the token counts, the time. Then run
   the driver again. Validation stays with the driver; the executor does
   not judge the answer.
6. Batch where the pipeline allows it: one call per panelist per round,
   not one per item.

What stays with Claude Code sessions: the coordinator, development work
(implementer, reviewer, QA), and any step that has to run tools or
commands. The executor serves only the pipeline's agent steps, which only
read inputs and write one JSON answer.

## Owner decisions needed

1. **Billing and the key.** The executor calls the Anthropic API with an
   API key, and that usage is billed separately from the Claude
   subscription. Is that acceptable, and who creates the key? An agent does
   not create or enter one.
2. **Model identity check.** Writer and reviewer must run on different
   models (binding `Models`, dq-009). The executor would apply the model
   named in the order exactly. Confirm that this replaces the session's
   record of "the model the client actually applied".
3. **Scope.** Should the first version cover all agent steps, or only one
   kind of step (for example the panel ratings, which are the most
   numerous) as a trial?

## Plan

1. Owner decisions above.
2. ADR for the executor (architecture-decisions): interface, where the key
   is read from, run records, failure handling (timeouts and errors are
   recorded failures, never retried silently or cached as answers).
3. The driver writes each order's reading list into `<order>.json`.
4. Executor with a stub model for tests (no network in tests), then one
   real order. Compare the output and the tokens with the same order run
   through a subagent.
5. Hold quality: rerun the eval sets of the roles it serves (agent-evals)
   through the executor, against the current baselines.
6. Separately, without waiting for the executor: disable the MCP servers
   and plugins that scale-factory does not use, in the project's Claude
   Code settings, and measure the starting context again. That change is
   the owner's, since it changes settings.

## Next concrete step

A new session reads this file and asks the owner the three decisions.
Nothing else starts until decision 1 is made.
