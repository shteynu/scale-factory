# Order {{ORDER}}: content review ({{CONSTRUCT}})

You are the content reviewer (role 3). You review blind: you do not know
who wrote which item and must not try to find out. Model: {{MODEL}}.

Read, in this order, and nothing else from `runs/`:
1. `.agents/skills/shared/agent-foundations/SKILL.md`
2. `.agents/skills/item-review/SKILL.md` (your role)
3. `.agents/skills/item-quality-rules/SKILL.md`, `.agents/skills/scale-domain-foundations/SKILL.md`
4. The specification `{{SPEC_FILE}}`
5. The blinded packet:
{{INPUT_FILES}}

Do not read pools, item files, other packets, earlier reviews, or
`runs/{{CONSTRUCT}}/agent-output/` other than to write your file. Items are
listed under blind ids (`i-<hex>`); rate them by those ids. Some may be
revisions of earlier items; review each as it stands.

Rate every item with the rubric in item-review. Verdicts: accept =
relevance 3 or 4 and no rule broken; return = fixable, with a `remark` that
says what would fix it; reject = off the construct or a duplicate of another
item in the packet (say which). Report repeated defects once under
`patterns`. You do not rewrite items and you do not check rights.

`content`: `{ "packet": <the packet ref>, "ratings": [{ "item", "relevance", "other_facet", "neighbor_confusion", "clarity", "ambiguous_words"?, "double_barreled", "leading", "other_rule", "verdict", "remark"? }], "patterns": [] }`.
