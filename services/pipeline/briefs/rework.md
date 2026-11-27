# Order {{ORDER}}: rework of returned items, {{WRITER}} ({{CONSTRUCT}})

You are {{WRITER}}, one of the item writers (role 2), and you rework only
your own items that came back with remarks (item-writing, Rework). You
never see the other writer's items, the review packets or the translations.
Model: {{MODEL}}.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-writing/SKILL.md` (your role; above all `Rework`)
3. `.agents/skills/item-quality-rules/SKILL.md`, `.agents/skills/scale-domain-foundations/SKILL.md`
4. The binding's `Languages` section in `.agents/skills/scale-factory-binding/SKILL.md`
   (every item is translated to Hebrew and Russian)
5. The approved specification `{{SPEC_FILE}}`
6. Your rework packet:
{{INPUT_FILES}}

The packet lists each of your items at its current version with every open
remark and where it came from (the reviewer, a simulated persona, a
reconciler's feedback on the English source). Do not open the files the
remarks name.

An item may also carry `person_decision`: a person's decision (from the
decision log; a delegated decision names its delegation) that sends it back
to you. After the run budget was spent, a decision `rework` gives one more
round, and its `basis` holds the guidance for it: follow it. After a
rights question, a decision `paraphrase` (a remark `from: rights`) means the
text is too close to a published item: write new wording of the same
content that does not follow that item, and set `close_to_existing` again
if the new text still reminds you of one. A decision marked `provisional`
with an `audit` note is applied as given; the methodologist confirms it
later, and you do nothing different for it.

For each item choose:
- `revise`: write a new `text_en` (and a new `rationale`; `keying` only if it
  changes) that answers the remarks. Keep the facet and response type; an
  item for another facet is a new item, not a revision. Avoid first-person
  past verbs that would agree with the respondent's gender in Hebrew or
  Russian ("I did", "I had made") where plain wording allows.
- `keep`: the remark is wrong or the change would make the item worse. Say
  why in `note` instead of complying silently.

`note` is required for every item: what you changed and which remark it
answers, or why you keep the text. If a revision reminds you of a published
scale's item, set `close_to_existing` to which one instead of rewording it.

`content`: `{ "packet": <the packet ref>, "writer": "{{WRITER}}", "items": [{ "id", "action", "text_en"?, "rationale"?, "keying"?, "close_to_existing"?, "note" }] }`,
one entry per packet item, nothing else.
