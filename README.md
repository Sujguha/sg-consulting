# SG Consulting: the virtual company

A small company of AI agents that builds software the way a delivery team does: clear scope, separate roles, independent checks and a human owner who decides. It runs in [Claude Code](https://code.claude.com/docs).

The company lives in this repository. Each product keeps its own repository and receives changes as pull requests.

## The team

| Name | Role | What they do | Status |
|---|---|---|---|
| You | Owner | Approve the scope, the release and the production deployment | - |
| [Max](.claude/agents/max.md) | Developer | Writes code and tests for one approved job at a time | Ready for a first job |
| [Blue](https://blue.sg-consulting.store/) | Release manager | Checks release readiness and recommends go or no-go | Separate app, not connected yet |
| Charlie | Scrum master | Runs the board, ceremonies and dependencies | Separate app, not connected yet |
| - | Product manager, project manager, tester, operations | - | Not built yet |

## How a job runs

```mermaid
flowchart TD
    A[You describe what you need] --> B{You approve the scope?}
    B -- Not yet --> A
    B -- Yes --> C[Max writes code and tests on a separate branch]
    C --> D{Independent check passes?}
    D -- Failed, round 1 or 2 --> C
    D -- Failed 3 times, or a protected file changed --> E[The job comes to you]
    D -- Yes --> F[Handoff note for the tester]
    F --> G{You approve a pull request?}
    G -- Yes --> H[Draft pull request in the product's repository]
```

Max's own word does not count as proof. The coordinator, the Claude Code session you are talking to, runs the tests again itself. If the code changes after that check, the handoff is refused until the check has run again.

## Get started

You need Claude Code, Git, Node.js 22 or later, and access to the product's repository.

1. Open this repository in Claude Code and trust the folder when asked. The safety guard only runs in a trusted folder.
2. On the web, add the product's repository to the same session. On your own computer, the first job downloads it into `products/`.
3. Give Max a job:

```
/develop chartwright add a PDF export button
/develop chartwright 12
```

The second form takes GitHub issue 12 from the product's repository. Start with something small.

## What Max may and may not do

| Allowed | Not allowed |
|---|---|
| Change files in a product that has an approved job | Change anything else, including this repository |
| Add new database migrations | Edit existing migrations |
| Run tests and read the Git history | Commit, push, merge, publish or deploy |
| Ask you when the scope is unclear | Change workflows, secrets files, licences or the product's protected files |

A guard stops these actions before they happen, and the check after the work applies the same file rules again. Changed or deleted existing tests are flagged in the handoff.

The guard catches mistakes. It is not a sandbox, because Max can still run code through the tests. Keep production credentials out of his environment.

## Job records

Every job gets a folder, `jobs/<id>/`:

- `job.json`: the approved scope, each test round and a log
- `1-developer.md` and `1-developer.json`: the handoff to the tester, for people and for agents

This repository is public. Keep client names, personal data and confidential details out of jobs.

## How new agents join

Each agent is built on its own branch, named `agent/<name>`:

| Branch | Contents |
|---|---|
| `main` | The working team: every agent who has joined |
| `agent/max` | Max, the developer |
| `agent/<name>` | The next agent, started from the latest `main` |

An agent joins the team when the owner merges their branch into `main`. Agents can only work together once they are on the same branch, so run real jobs from `main`.

## Products

| Product | Repository | Checks |
|---|---|---|
| Chartwright: turns spreadsheets into dashboards | [Sujguha/Chartwright](https://github.com/Sujguha/Chartwright) | `npm test` |

To add one, copy the `chartwright` block in [`.claude/company/config.json`](.claude/company/config.json) and set its repository, branches, setup and test commands, and protected files.

## What is where

| Path | Contents |
|---|---|
| `.claude/agents/` | One file per agent: role, method and boundaries |
| `.claude/skills/develop/` | The `/develop` command |
| `.claude/company/config.json` | Products, round limit and protected files |
| `.claude/company/guard.mjs`, `rules.mjs` | The safety guard and its rules |
| `.claude/company/job.mjs`, `products.mjs` | Job records, checks and finding products |
| `jobs/` | Job records, created with the first job |
| `products/` | Local copies of products, never committed here |

After changing anything in `.claude/company/`, run its tests:

```
node --test .claude/company/test/company.test.mjs
```

## Next steps

1. A first real job for Max
2. The tester, who picks up Max's handoff
3. Connecting Blue and Charlie to the job record
4. Product manager, project manager and operations
