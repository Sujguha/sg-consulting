---
name: team-status
description: Ask Sam, the Project Manager agent, where the company's work stands and what needs the owner.
argument-hint: "[product, brief id or job id]"
disable-model-invocation: true
---

Status report for: $ARGUMENTS (everything if empty)

1. Run `node .claude/company/plan.mjs status`. If it prints "Nothing recorded yet", tell the owner that and stop.
2. Start the `sam` agent with that output, unchanged, and what the owner asked about. Wait for his report.
3. Check his report against the output. Correct any state or number that differs. Pass it on in his four parts, starting with what needs the owner.

If the owner says a job has been released or should be dropped, ask for confirmation, then record it with
`node .claude/company/job.mjs close <job id> released` or `... cancelled`. Never do this on an agent's word, and never merge or deploy.
