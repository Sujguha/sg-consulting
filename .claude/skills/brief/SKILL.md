---
name: brief
description: Hand an idea to Dom, the Product Manager agent. He turns it into a short product brief with slices and acceptance criteria for the owner to approve.
argument-hint: "[product] [idea, problem or issue number]"
disable-model-invocation: true
---

Prepare a brief for: $ARGUMENTS

You are the coordinator. Dom, the `dom` agent, writes the brief. The owner approves it.

1. Run `node .claude/company/job.mjs setup <product>`. Known products are in `.claude/company/config.json`. Look at the briefs in `plans/` for one that already covers the idea.
2. Start the `dom` agent with the owner's words, unchanged, and the product's folder. Wait for his report.
3. Show the owner the recommendation, the slices with their criteria, the assumptions and the questions, in plain language. Settle every question with the owner; never answer for them. If something bigger changes, send it back to Dom.
4. Wait for a clear yes to the slices and criteria. If the owner decides against it, stop here; nothing is recorded.
5. Record exactly what was approved:

       node .claude/company/plan.mjs brief <<'JSON'
       {"product":"chartwright","title":"...","problem":"...","outcome":"...",
        "slices":[{"title":"...","goal":"...","why":"...","criteria":["..."],"outOfScope":["..."]}],
        "assumptions":["..."],"openQuestions":[]}
       JSON

   It refuses while questions are open.
6. Commit `plans/<id>/` with the brief id in the message. Ask before pushing. Tell the owner the next step: `/plan-work <brief id>` when there are several slices, or `/develop <brief id> 1` for a single one.
