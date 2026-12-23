---
name: plan-work
description: Hand an approved brief to Sam, the Project Manager agent. He plans the order, dependencies and risks of its slices.
argument-hint: "[brief id]"
disable-model-invocation: true
---

Plan the work for: $ARGUMENTS

You are the coordinator. Sam, the `sam` agent, makes the plan. `PLAN` below means `node .claude/company/plan.mjs`.

1. Without a brief id, list the briefs in `plans/` and ask which one. Run `node .claude/company/job.mjs setup <product>` if the product is not checked out.
2. Start the `sam` agent with the path of the brief and the product's folder. Wait for his report.
3. Show the owner the order with the reasons, the risks and what is needed from them. If Sam raises concerns about the scope, settle those first: a change of scope means a new brief with `/brief`.
4. Wait for a clear yes, then record what was agreed:

       PLAN schedule <brief id> <<'JSON'
       {"slices":[{"n":1,"size":"S","dependsOn":[],"reason":"..."},{"n":2,"size":"M","dependsOn":[1],"reason":"..."}],
        "order":[1,2],
        "risks":[{"risk":"...","likelihood":"low","impact":"high","response":"...","owner":"..."}],
        "needsOwner":["..."]}
       JSON

   It refuses an order that breaks a dependency. Likelihood and impact are low, medium or high.
5. Commit `plans/<id>/` with the brief id in the message. Ask before pushing. Tell the owner the next step: `/develop <brief id> <first slice>`.
