// Operations: deployment plans, live checks and incidents. Nothing here deploys or changes a product.
//   node .claude/company/ops.mjs facts JOB | deploy JOB < plan.json | live PRODUCT [ENV] | incident < incident.json | resolve ID < outcome.json
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { bullets, checkId, input, list, newId, now, stop, text } from './io.mjs'
import { config, jobs, product, records } from './products.mjs'
import { open, publish } from './records.mjs'
import { under } from './rules.mjs'

const incidents = join(records, 'incidents')
const read = (file, what) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : stop(`No ${what}.`))
const write = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
const known = (name) => product(name) ?? stop(`Unknown product "${name}". Known: ${Object.keys(config.products).join(', ')}.`)
const oneOf = (v, allowed, name) => (allowed.includes(v) ? v : stop(`"${name}" must be one of: ${allowed.join(', ')}.`))

function facts(id) {
  const folder = join(jobs, checkId(id))
  const job = read(join(folder, 'job.json'), `job "${id}"`)
  if (job.status !== 'ready_for_release') stop(`This job is ${job.status}, not ready_for_release.`)
  const p = known(job.product)
  if (!p.environments?.length) stop(`${p.name} has no environments in config.json.`)
  const files = job.rounds.at(-1).files
  const report = read(join(folder, '2-tester.json'), 'test result')
  return {
    folder, job, p, report,
    migrations: files.filter((f) => f.status === 'A' && p.addOnly.some((r) => under(f.path, r))).map((f) => f.path),
    flags: files.flatMap((f) => Object.entries(p.flag).filter(([path]) => under(f.path, path)).map(([, why]) => `${why}: ${f.path}`)),
    untested: report.criteria.filter((c) => c.result === 'not_tested').map((c) => `${c.n}. ${c.text}`),
  }
}

/** Reads one page. Uses curl because it follows the computer's own proxy settings. */
function look(url, page) {
  const mark = '\n--status:'
  const r = spawnSync('curl', ['-sS', '-L', '--max-redirs', '3', '--max-time', '15', '--proto', '=http,https', '--proto-redir', '=http,https', '-w', `${mark}%{http_code} %{url_effective}`, url], { encoding: 'utf8', maxBuffer: 1 << 26 })
  if (r.status !== 0) return { result: 'NOT CHECKED', detail: (r.error?.message ?? r.stderr).trim().split('\n').at(-1) }
  const at = r.stdout.lastIndexOf(mark)
  const [status, final] = r.stdout.slice(at + mark.length).split(' ')
  const want = page.status ?? 200
  if (new URL(final).host !== new URL(url).host) return { result: 'FAIL', detail: `sent on to ${new URL(final).host}` }
  if (Number(status) !== want) return { result: 'FAIL', detail: `answered ${status}, expected ${want}` }
  if (page.contains && !r.stdout.slice(0, at).includes(page.contains)) return { result: 'FAIL', detail: `does not contain "${page.contains}"` }
  return { result: 'OK', detail: `answered ${status}` }
}

const commands = {
  facts(id) {
    const f = facts(id)
    console.log(`Job ${id} "${f.job.title}", product ${f.p.name}, branch ${f.job.branch}
Test verdict: ${f.report.verdict}
Not tested:\n${bullets(f.untested)}
New migrations:\n${bullets(f.migrations)}
Look at closely:\n${bullets(f.flags)}
Environments, in order:\n${f.p.environments.map((e) => `- ${e.name}: ${e.url}\n  Deploys: ${e.deploys}\n  Database changes: ${e.migrations}`).join('\n')}`)
  },

  deploy(id) {
    const f = facts(id)
    const r = input()
    const names = f.p.environments.map((e) => e.name)
    const steps = (Array.isArray(r.steps) ? r.steps : []).map((s, i) => ({
      environment: oneOf(s?.environment, names, `step ${i + 1} environment`), who: text(s.who, `step ${i + 1} who`),
      action: text(s.action, `step ${i + 1} action`), check: text(s.check, `step ${i + 1} check`),
    }))
    for (const n of names) if (!steps.some((s) => s.environment === n)) stop(`There is no step for ${n}.`)
    for (let i = 1; i < steps.length; i++)
      if (names.indexOf(steps[i].environment) < names.indexOf(steps[i - 1].environment)) stop(`Step ${i + 1} goes back to ${steps[i].environment}. Finish it before ${steps[i - 1].environment}.`)
    for (const m of f.migrations) for (const n of names)
      if (!steps.some((s) => s.environment === n && s.action.includes(basename(m)))) stop(`No ${n} step names the new migration ${basename(m)}.`)
    const rollback = list(r.rollback, 'rollback')
    if (!rollback.length) stop('A way back is needed.')
    const plan = {
      job: id, product: f.p.name, from: 'operations', to: 'owner', at: now(), branch: f.job.branch, verdict: f.report.verdict,
      untested: f.untested, migrations: f.migrations, flags: f.flags, steps, rollback, watch: list(r.watch, 'watch'), risks: list(r.risks, 'risks'),
    }
    write(join(f.folder, '3-operations.json'), plan)
    const cell = (v) => v.replace(/\|/g, '\\|').replace(/\s+/g, ' ')
    writeFileSync(join(f.folder, '3-operations.md'), `# Deployment: ${f.job.title}

Otto (operations) to owner. Product ${f.p.name}, job \`${id}\`, branch \`${f.job.branch}\`. Test verdict: ${f.report.verdict.replaceAll('_', ' ')}.

Nothing has been deployed. Each step needs the owner's go.

## Before you decide

Not tested:

${bullets(f.untested)}

Look at closely:

${bullets([...f.migrations.map((m) => `new database change: ${m}`), ...f.flags])}

## Steps

| # | Environment | Who | Do | Worked if |
|---|---|---|---|---|
${steps.map((s, i) => `| ${i + 1} | ${s.environment} | ${cell(s.who)} | ${cell(s.action)} | ${cell(s.check)} |`).join('\n')}

## Way back

${rollback.map((x, i) => `${i + 1}. ${x}`).join('\n')}

## Watch afterwards

${bullets(plan.watch)}

## Risks

${bullets(plan.risks)}
`)
    f.job.log.push({ at: now(), by: 'operations', event: 'deployment prepared' })
    write(join(f.folder, 'job.json'), f.job)
    console.log(`Plan records/jobs/${id}/3-operations.md`)
  },

  live(name, env) {
    const p = known(name)
    const all = p.environments ?? []
    const chosen = env ? all.filter((e) => e.name === env) : all
    if (!chosen.length) stop(`${name} has no such environment. Known: ${all.map((e) => e.name).join(', ') || 'none'}.`)
    const count = { OK: 0, FAIL: 0, 'NOT CHECKED': 0 }
    for (const e of chosen) for (const page of e.pages) {
      const url = new URL(page.path, e.url).href
      const r = look(url, page)
      count[r.result]++
      console.log(`${r.result} ${e.name} ${url}: ${r.detail}`)
    }
    console.log(`At ${now()}: ${count.OK} OK, ${count.FAIL} FAIL, ${count['NOT CHECKED']} NOT CHECKED`)
    if (count['NOT CHECKED']) console.log('NOT CHECKED means this computer could not reach the page. It does not mean that the page is down.')
    process.exitCode = count.FAIL ? 1 : count['NOT CHECKED'] ? 2 : 0
  },

  incident() {
    const r = input()
    const p = known(r.product)
    const x = {
      id: '', status: 'open', product: p.name, environment: oneOf(r.environment, (p.environments ?? []).map((e) => e.name), 'environment'),
      title: text(r.title, 'title'), severity: oneOf(r.severity, ['critical', 'high', 'low'], 'severity'), since: text(r.since, 'since'),
      observed: text(r.observed, 'observed'), impact: text(r.impact, 'impact'), containment: text(r.containment, 'containment'), openedAt: now(),
    }
    x.id = newId(x.title, incidents)
    mkdirSync(join(incidents, x.id), { recursive: true })
    write(join(incidents, x.id, 'incident.json'), x)
    console.log(`Incident ${x.id}\nFile records/incidents/${x.id}/incident.json`)
  },

  resolve(id) {
    const file = join(incidents, checkId(id), 'incident.json')
    const x = read(file, `incident "${id}"`)
    if (x.status !== 'open') stop('This incident is already resolved.')
    const r = input()
    Object.assign(x, { status: 'resolved', resolvedAt: now(), cause: text(r.cause, 'cause'), fix: text(r.fix, 'fix'), prevention: text(r.prevention, 'prevention'), followUps: list(r.followUps, 'followUps') })
    write(file, x)
    console.log(`Incident ${id} resolved`)
  },
}

const [command, ...args] = process.argv.slice(2)
if (!Object.hasOwn(commands, command ?? '')) stop('Use: facts JOB | deploy JOB | live PRODUCT [ENV] | incident | resolve ID')
open()
commands[command](...args)
publish(`${command} ${args[0] ?? ''}`.trim())
