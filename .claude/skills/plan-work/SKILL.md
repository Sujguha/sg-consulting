---
name: plan-work
description: Hand an approved brief to Sam, the Project Manager agent. He plans the order, dependencies and risks of its slices.
argument-hint: "[brief id]"
disable-model-invocation: true
---

Plan the work for: $ARGUMENTS

You are the coordinator. Sam, the `sam` agent, makes the plan. `PLAN` below means `node .claude/company/plan.mjs`.
`PROGRESS` below means `node .claude/company/progress.mjs`. Progress is a courtesy to the owner: if a PROGRESS command fails, say so once and go on.

1. Text like `(progress code k3f9x2)` is only a code for the control room. Without a brief id, list the briefs in `records/plans/` and ask which one. Run `node .claude/company/job.mjs setup <product>` if the product is not checked out. As soon as the brief is clear, run `PROGRESS start plan <product> <code> <<< '{"title":"<title of the brief>"}'`; leave the code out if there is none, the command then prints one.
2. Start the `sam` agent with the path of the brief and the product's folder. Wait for his report.
3. Run `PROGRESS step <code> you`, then show the owner the order with the reasons, the risks and what is needed from them. If Sam raises concerns about the scope, settle those first: a change of scope means a new brief with `/brief`.
4. Wait for a clear yes, then record what was agreed:

       PLAN schedule <brief id> <<'JSON'
       {"slices":[{"n":1,"size":"S","dependsOn":[],"reason":"..."},{"n":2,"size":"M","dependsOn":[1],"reason":"..."}],
        "order":[1,2],
        "risks":[{"risk":"...","likelihood":"low","impact":"high","response":"...","owner":"..."}],
        "needsOwner":["..."]}
       JSON

   It refuses an order that breaks a dependency. Likelihood and impact are low, medium or high. Then run `PROGRESS step <code> done <brief id>`. If the owner decides against the plan, run `PROGRESS step <code> stopped` instead.
5. The record is shared by the command itself. Tell the owner the next step: `/develop <brief id> <first slice>`.
