# SG Consulting: the virtual company

A small company of AI agents that builds software the way a delivery team does: clear scope, separate roles, independent checks and a human owner who decides. It runs in [Claude Code](https://code.claude.com/docs).

The company lives in this repository. Each product keeps its own repository and receives changes as pull requests.

## The team

| Name | Role | What they do | Status |
|---|---|---|---|
| You | Owner | Approve the scope, the release and the production deployment | - |
| [Dom](.claude/agents/dom.md) | Product manager | Turns an idea into a brief with small slices and acceptance criteria | Ready for a first idea |
| [Sam](.claude/agents/sam.md) | Project manager | Plans order, dependencies and risks, and reports what needs you | Ready for a first plan |
| [Max](.claude/agents/max.md) | Developer | Writes code and tests for one approved job at a time | Ready for a first job |
| [Blue](https://blue.sg-consulting.store/) | Release manager | Checks release readiness and recommends go or no-go | Separate app, not connected yet |
| [Charlie](.claude/agents/charlie.md) | Scrum master, Agile coach and release train engineer | Facilitates ceremonies and tracks release dependencies | Reads company records |
| [Tess](.claude/agents/tess.md) | Tester | Tests Max's work against the approved criteria and reports defects | Ready for a first job |
| [Otto](.claude/agents/otto.md) | Operations | Prepares deployment and rollback, checks that products are up, works through incidents | Ready for a first deployment plan |

## Control room

The [control room](https://sujguha.github.io/sg-consulting/) shows the crew as robots at their stations. Jobs travel along a belt from one to the next, and tapping a robot gives it work. It is a plain web page in [`docs/`](docs/).

Dom and Sam work on the page itself: you write to them, watch what they read, answer their questions in a form and approve the brief or plan. Max, Tess, Otto and Charlie open Claude Code with the command filled in, because they need a computer to build and test.

To switch it on once: Settings > Pages > Deploy from a branch > `main` and `/docs` > Save.

### The service behind Dom and Sam

A web page alone cannot reach Claude, so a small service of your own does it ([`service/`](service/), on Cloudflare at `room.sg-consulting.store`). It holds the Anthropic key, answers only to your access code and keeps the conversations. These are not in `records`. It costs what Claude costs through your Anthropic account, and stops after 200 calls a day; change both limit and model in `service/wrangler.jsonc`.

To set it up, add these under Settings > Secrets and variables > Actions > New repository secret:

| Secret | What to enter |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Cloudflare > My Profile > API Tokens > Create Token > template "Edit Cloudflare Workers", for your account and the zone `sg-consulting.store` |
| `CLOUDFLARE_ACCOUNT_ID` | The account ID on the Workers page in Cloudflare |
| `ANTHROPIC_API_KEY` | A key from the Claude Console, best a new one with a monthly spend limit |
| `ROOM_CODE` | A password you make up, at least 16 characters. The page asks for it once per device |
| `PRODUCT_TOKEN` | Optional, so that Dom can read Chartwright: a fine-grained GitHub token for `Chartwright` only, with read-only access to Contents |

Then go to Actions > "Deploy the control room service" > Run workflow. Run it again when the product has changed, because Dom reads a copy.

`node .claude/company/page.mjs FOLDER PRODUCT [BRANCH] [NOTE]` builds the same page as a private Claude artifact, which needs no service.

## How a job runs

```mermaid
flowchart TD
    A[You describe an idea] --> P[Dom writes a brief with slices and criteria]
    P --> B{You approve the scope?}
    B -- Not yet --> P
    B -- Yes --> S[Sam plans order, dependencies and risks]
    S --> C[Max writes code and tests on a separate branch]
    C --> D{Independent check passes?}
    D -- Failed, round 1 or 2 --> C
    D -- Failed 3 times, or a protected file changed --> E[The job comes to you]
    D -- Yes --> F[Handoff note for the tester]
    F --> G[Tess tests every criterion]
    G -- Defects found --> C
    G -- Failed 3 test runs --> E
    G -- Passed, or passed with gaps --> O[Otto prepares deployment and rollback]
    O --> H{You decide: release?}
    H -- Yes --> L[You release step by step, then Otto checks that it is up]
    L -- Problem --> I[Incident, fixed as a new job]
```

Max's own word does not count as proof. The coordinator, the Claude Code session you are talking to, runs the tests again itself. If the code changes after that check, the handoff is refused until the check has run again. Tess then tests on her own terms: she plans her tests from the criteria before she reads Max's notes. She calls a criterion passed only if she saw it work; anything else is listed as not tested, for you to try.

Nothing reaches the product's repository until you decide to release. Only then is a pull request opened.

## Get started

You need Claude Code, Git, Node.js 22 or later, and access to the product's repository.

1. Open this repository in Claude Code and trust the folder when asked. The safety guard only runs in a trusted folder.
2. Open only this repository, also on the web. The first job downloads the product into `products/`. With a second repository in the session, Claude Code ignores the safety guard.
3. For a bigger idea, start with Dom. For something small and clear, go straight to Max:

```
/brief chartwright people want to share a dashboard as a PDF
/plan-work 2026-12-23-pdf-export
/develop 2026-12-23-pdf-export 1
/develop chartwright add a PDF export button
/develop chartwright 12
```

The second line lets Sam plan the brief you approved, and the third builds its slice 1. The last one takes GitHub issue 12 from the product's repository. Start with something small.

4. When Max is done, let Tess test the job, using the job id he was given:

```
/test-job 2026-12-23-pdf-export
```

If she finds defects, `/develop` with the same job id sends it back to Max.

5. When Tess has passed it, let Otto prepare the release. Afterwards, check that the product is up:

```
/deploy-plan 2026-12-23-pdf-export
/check-live chartwright
```

6. Ask Sam where things stand at any time:

```
/team-status
```

Tell him when you have released a job. A slice that depends on it can start only then.

7. Run a ceremony with Charlie. Omit the product key to include the whole company.

```
/charlie standup
/charlie retro chartwright
/charlie train
```

Charlie reads jobs, planned dependencies and open incidents. The report proposes actions and leaves records unchanged. Run `node .claude/company/plan.mjs board` to inspect the underlying data. The private Charlie app and Jira connection run separately.

## What the agents may and may not do

**Dom**, **Sam**, **Charlie** and **Otto** have no tools to change files or run commands. They read, recommend and report; the coordinator records what you approved. Nobody in the company deploys on their own, Otto included.

**Max**

| Allowed | Not allowed |
|---|---|
| Change files in a product that has an approved job | Change anything else, including this repository |
| Add new database migrations | Edit existing migrations |
| Run tests and read the Git history | Commit, push, merge, publish or deploy |
| Ask you when the scope is unclear | Change workflows, secrets files, licences or the product's protected files |

**Tess** may change only the product's test folders, and only while she is testing. She never fixes the product. The Git, publishing and deployment limits are the same as for Max.

A guard stops these actions before they happen, and the check after the work applies the same file rules again. Changed or deleted existing tests are flagged in the handoff.

The guard catches mistakes. It is not a sandbox, because both agents can still run code. Keep production credentials out of their environment.

## Job records

An approved brief and its plan are kept in `plans/<id>/`. A job started from it takes its scope from there word for word.

Records are kept on their own branch, `records`, and shared automatically after every step. That is how an agent in a new session continues a job, and how the control room knows where it stands. Every job gets a folder, `jobs/<id>/`:

- `job.json`: the approved scope, each check and test run, and a log
- `change.patch`: the work itself, until it is released
- `1-developer.md` and `1-developer.json`: Max's handoff to Tess, for people and for agents
- `2-tester.md` and `2-tester.json`: Tess's verdict, results and defects
- `3-operations.md` and `3-operations.json`: Otto's deployment steps and the way back

Incidents are kept in `incidents/<id>/`. Never record an open security problem in a public repository.

This repository is public, and so are the records. Keep client names, personal data and confidential details out of jobs.

## How new agents join

Each agent is built on its own branch, named `agent/<name>`:

| Branch | Contents |
|---|---|
| `main` | The working team: every agent who has joined |
| `agent/max` | Max, the developer |
| `agent/tess` | Tess, the tester |
| `agent/dom` | Dom, the product manager |
| `agent/sam` | Sam, the project manager |
| `agent/charlie` | Charlie, the Scrum master |
| `agent/otto` | Otto, operations |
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
| `.claude/skills/` | The commands `/brief`, `/plan-work`, `/develop`, `/test-job`, `/deploy-plan`, `/check-live`, `/team-status` and `/charlie` |
| `.claude/company/config.json` | Products, round limit and protected files |
| `.claude/company/guard.mjs`, `rules.mjs` | The safety guard and its rules |
| `.claude/company/plan.mjs`, `job.mjs`, `ops.mjs` | Briefs, plans, status, job records, checks and operations |
| `records/` | The `records` branch: briefs, jobs and incidents |
| `docs/` | The control room |
| `service/` | The service that lets Dom and Sam work on the page |
| `products/` | Local copies of products, never committed here |

After changing anything in `.claude/company/`, run its tests:

```
node --test .claude/company/test/company.test.mjs
```

## Next steps

1. A first real job for the team
2. Connecting Blue to the job record
