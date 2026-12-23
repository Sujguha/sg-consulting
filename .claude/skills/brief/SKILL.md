---
name: brief
description: Hand an idea to Dom, the Product Manager agent. He turns it into a short product brief with slices and acceptance criteria for the owner to approve.
argument-hint: "[product] [idea, problem or issue number]"
disable-model-invocation: true
---

Prepare a brief for: $ARGUMENTS

You are the coordinator. Dom, the `dom` agent, writes the brief. The owner approves it.
`PROGRESS` below means `node .claude/company/progress.mjs`. Progress is a courtesy to the owner: if a PROGRESS command fails, say so once and go on.

1. Run `PROGRESS start brief <product> <code> <<< '{"title":"..."}'` first, so the owner sees that you have begun. Leave the code out if the request has none; the command then prints one. The title is public: a few neutral words, no names or confidential details.
   Text like `(progress code k3f9x2)` at the end of the request is only a code for the control room, not part of the request. 
   Then run `node .claude/company/job.mjs setup <product>`. Known products are in `.claude/company/config.json`. Look at the briefs in `records/plans/` for one that already covers the idea.
2. Start the `dom` agent with the owner's words, unchanged, and the product's folder. Wait for his report.
3. Run `PROGRESS step <code> you`, then show the owner the recommendation, the slices with their criteria, the assumptions and the questions, in plain language. Settle every question with the owner; never answer for them. If something bigger changes, run `PROGRESS step <code> working` and send it back to Dom.
4. Wait for a clear yes to the slices and criteria. If the owner decides against it, run `PROGRESS step <code> stopped` and stop here; no brief is recorded.
5. Record exactly what was approved:

       node .claude/company/plan.mjs brief <<'JSON'
       {"product":"chartwright","title":"...","problem":"...","outcome":"...",
        "slices":[{"title":"...","goal":"...","why":"...","criteria":["..."],"outOfScope":["..."]}],
        "assumptions":["..."],"openQuestions":[]}
       JSON

   It refuses while questions are open. Then run `PROGRESS step <code> done <brief id>`.
6. The record is shared by the command itself. Tell the owner the next step: `/plan-work <brief id>` when there are several slices, or `/develop <brief id> 1` for a single one.
