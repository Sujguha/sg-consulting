---
name: team-status
description: Ask Sam, the Project Manager agent, where the company's work stands and what needs the owner.
argument-hint: "[product, brief id or job id]"
disable-model-invocation: true
---

Status report for: $ARGUMENTS (everything if empty)

Text like `(progress code k3f9x2)` is only a code for the control room. `PROGRESS` below means `node .claude/company/progress.mjs`. Progress is a courtesy to the owner: if a PROGRESS command fails, say so once and go on.

1. Run `PROGRESS start report <product, or all> <code> <<< '{"title":"Status report"}'`; leave the code out if there is none, the command then prints one. Then run `node .claude/company/plan.mjs status`. If it prints "Nothing recorded yet", tell the owner that, run `PROGRESS step <code> done` and stop.
2. Start the `sam` agent with that output, unchanged, and what the owner asked about. Wait for his report.
3. Check his report against the output. Correct any state or number that differs. Pass it on in his four parts, starting with what needs the owner. Run `PROGRESS step <code> done` just before you show it.

If the owner says a job has been released or should be dropped, ask for confirmation, then record it with
`node .claude/company/job.mjs close <job id> released` or `... cancelled`. Never do this on an agent's word, and never merge or deploy.
