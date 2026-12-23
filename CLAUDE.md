# The agent company

This repository holds the company: its agents, rules and job records. Product code is never kept here; `products/` is a local checkout and is ignored by git. `records/` is a checkout of the branch `records`; the commands in `.claude/company/` read and publish it, so do not edit or commit it by hand.

- Owner: Sujoy, a product owner and not a full-time developer. Explain in plain language.
- Work on a product goes through `/develop`, so that scope, checks and handoff are recorded. Do not change product code outside a job.
- Never merge or deploy without the owner's explicit yes.
- This repository is public: no secrets, client names or confidential details, job records included.
- Start sessions on the web with this repository only. With several repositories Claude Code ignores the safety guard.
- After changing anything in `.claude/company/`, run `node --test .claude/company/test/company.test.mjs`. A new rule needs a test.
- Build or change each agent on its own branch, `agent/<name>`, started from the latest `main`. Merge into `main` only after the owner's explicit yes.
