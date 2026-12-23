---
name: deploy-plan
description: Ask Otto, the Operations agent, to prepare the deployment and rollback of a tested job for the owner's release decision.
argument-hint: "[job id]"
disable-model-invocation: true
---

Prepare the deployment of: $ARGUMENTS

You are the coordinator. Otto, the `otto` agent, prepares the plan. `OPS` below means `node .claude/company/ops.mjs`.

1. Without a job id, list the jobs in `records/jobs/` with status `ready_for_release` and ask which one. Run `node .claude/company/job.mjs setup <product>` and `node .claude/company/job.mjs resume <job id>`, which restore the tested work here.
2. Run `OPS facts <job id>`.
3. Start the `otto` agent with that output, the path of the job folder and the product's folder. Wait for his report. Take open points to the owner.
4. Record the plan. It refuses a plan that skips an environment, forgets a new migration or has no way back.

       OPS deploy <job id> <<'JSON'
       {"steps":[{"environment":"staging","who":"owner","action":"...","check":"..."},{"environment":"production","who":"owner","action":"...","check":"..."}],
        "rollback":["..."],"watch":["..."],"risks":["..."]}
       JSON

5. Show the owner the steps, the way back, the risks and anything not tested. Then ask for the decision: release or not. Until Blue is connected there is no separate go or no-go recommendation; say so.
After a yes, the first step is a pull request in the product's repository: run `resume` once more, commit exactly that state with the job id in the message, push the job's branch and open a draft pull request. If this session may not push there, ask the owner to add the product's repository now. That switches the safety guard off for the rest of this session, so start no developer or tester in it afterwards.
Then help with one step at a time and check its result before the next. Do only what the owner confirms for that step; merging into a branch that deploys counts as a deployment. If a check fails, stop and go to the way back.
Run `/check-live` afterwards. When the owner confirms that it is live, record it with `node .claude/company/job.mjs close <job id> released`.
