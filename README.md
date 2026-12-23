# sg-consulting

A virtual company of AI agents, run in Claude Code. You are the owner: you approve the scope, the release and the production deployment.

| Role | Where | Status |
|---|---|---|
| Developer | [`.claude/agents/developer.md`](.claude/agents/developer.md), started with `/develop` | Ready for a first job |
| Release manager (Blue) | Own web app | To be connected |
| Scrum master (Charlie) | Own web app | To be connected |
| Product manager, project manager, tester, operations | - | Not built |

The company lives here. Each product keeps its own repository and gets its changes as pull requests. Chartwright is the first product.

## Give the developer a job

Open this repository in Claude Code and type `/develop chartwright add a PDF export button`, or `/develop chartwright 12` for GitHub issue 12. If you use Claude Code on the web, add the product's repository to the session too.

1. You approve the goal and the acceptance criteria.
2. The developer writes the code and tests on a separate branch of the product.
3. The coordinator runs the tests again itself. After three failed rounds the job comes to you.
4. You get a summary and decide whether to open a draft pull request.

Each job is recorded in `jobs/<id>/`: `job.json` (scope, rounds, log) and `1-developer.md` (handoff to the tester). This repository is public, so keep client names and confidential details out of jobs.

## Limits

[`config.json`](.claude/company/config.json) holds the products, their test commands, the round limit and the protected files. The guard lets the developer change files only in a product with an approved job, and stops it before it edits a protected file, commits, pushes or deploys. The check after the work applies the same file rules.

The guard catches mistakes. It is not a sandbox: the developer can still run code through the tests. Do not give its environment production credentials. Claude Code runs the guard only in a folder you have trusted.

## Grow the company

- **Another product:** add it under `products` in `config.json` with its repository, setup and test commands, and protected files.
- **Another role:** add an agent file and a skill, read `1-developer.json`, and write the next numbered handoff.

Test the rules with `node --test .claude/company/test/company.test.mjs`.
