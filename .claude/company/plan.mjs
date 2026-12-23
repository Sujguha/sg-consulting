// Product briefs and their plans, approved by the owner. Jobs take their scope and order from here.
//   node .claude/company/plan.mjs brief < brief.json | schedule ID < plan.json | status | board [product] | show ID
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { bullets, checkId, input, list, newId, now, stop, text } from './io.mjs'
import { config, jobs, product, records as store } from './products.mjs'
import { open, publish } from './records.mjs'

export const plans = join(store, 'plans')
export function loadBrief(id) {
  const file = join(plans, checkId(id), 'brief.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : stop(`No brief "${id}".`)
}
export const sliceOf = (brief, n) => brief.slices.find((s) => s.n === n) ?? stop(`Brief ${brief.id} has no slice ${n}.`)

const records = (folder, name) => (existsSync(folder) ? readdirSync(folder).sort() : [])
  .map((id) => join(folder, id, name)).filter((f) => existsSync(f)).map((f) => JSON.parse(readFileSync(f, 'utf8')))
export const allJobs = () => records(jobs, 'job.json')
/** The job that counts for a slice. A cancelled one does not. */
export const jobFor = (id, n, work = allJobs()) => work.find((j) => j.plan?.brief === id && j.plan.slice === n && j.status !== 'cancelled')
export function loadSchedule(id) {
  const file = join(plans, checkId(id), 'plan.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
}
/** Slices that must be released before slice n can start, and are not. */
export const waitingFor = (id, n, plan = loadSchedule(id), work = allJobs()) =>
  (plan?.slices.find((s) => s.n === n)?.dependsOn ?? []).filter((d) => jobFor(id, d, work)?.status !== 'released')

const WHO = {
  in_development: 'Max (developer)', verified: 'Coordinator, to write the handoff', ready_for_test: 'Tess (tester), start with /test-job',
  in_test: 'Tess (tester)', ready_for_release: 'OWNER, to decide on the release (/deploy-plan prepares it)', needs_owner: 'OWNER, it failed too often or touched a protected file',
}

const commands = {
  brief() {
    const r = input()
    if (!product(r.product)) stop(`Unknown product "${r.product}".`)
    if (list(r.openQuestions, 'openQuestions').length) stop('There are open questions. Settle them with the owner first.')
    const title = text(r.title, 'title')
    const slices = (Array.isArray(r.slices) && r.slices.length ? r.slices : stop('At least one slice is needed.')).map((s, i) => {
      const criteria = list(s?.criteria, `slice ${i + 1} criteria`)
      if (!criteria.length) stop(`Slice ${i + 1} has no acceptance criteria.`)
      return { n: i + 1, title: text(s.title, `slice ${i + 1} title`), goal: text(s.goal, `slice ${i + 1} goal`), why: text(s.why, `slice ${i + 1} why`), criteria, outOfScope: list(s.outOfScope, `slice ${i + 1} outOfScope`) }
    })
    const brief = { id: '', product: r.product, title, approvedAt: now(), problem: text(r.problem, 'problem'), outcome: text(r.outcome, 'outcome'), slices, assumptions: list(r.assumptions, 'assumptions') }
    brief.id = newId(title, plans)
    const folder = join(plans, brief.id)
    mkdirSync(folder, { recursive: true })
    writeFileSync(join(folder, 'brief.json'), JSON.stringify(brief, null, 2) + '\n')
    writeFileSync(join(folder, 'brief.md'), `# ${title}

Product brief by Dom (product manager), approved by the owner on ${brief.approvedAt.slice(0, 10)}. Product ${brief.product}, brief \`${brief.id}\`.

**Problem:** ${brief.problem}

**Outcome:** ${brief.outcome}

${slices.map((s) => `## Slice ${s.n}: ${s.title}

${s.goal}

**Why:** ${s.why}

${s.criteria.map((c, i) => `${i + 1}. ${c}`).join('\n')}

Not included:

${bullets(s.outOfScope)}`).join('\n\n')}

## Assumptions

${bullets(brief.assumptions)}
`)
    console.log(`Brief ${brief.id}\nFile records/plans/${brief.id}/brief.md\nSlices ${slices.length}`)
  },

  schedule(id) {
    const brief = loadBrief(id)
    const r = input()
    const numbers = brief.slices.map((s) => s.n)
    const level = (v, allowed, name) => (allowed.includes(v) ? v : stop(`"${name}" must be one of: ${allowed.join(', ')}.`))
    const given = Array.isArray(r.slices) ? r.slices : []
    const slices = numbers.map((n) => {
      const s = given.find((x) => x?.n === n) ?? stop(`Slice ${n} is not planned.`)
      const dependsOn = Array.isArray(s.dependsOn) ? s.dependsOn : stop(`Slice ${n} needs "dependsOn"; use [] for none.`)
      for (const d of dependsOn) if (d === n || !numbers.includes(d)) stop(`Slice ${n} cannot depend on ${d}.`)
      return { n, size: level(s.size, ['S', 'M', 'L'], `slice ${n} size`), dependsOn, reason: text(s.reason, `slice ${n} reason`) }
    })
    const order = Array.isArray(r.order) ? r.order : []
    if (order.length !== numbers.length || numbers.some((n) => !order.includes(n))) stop('"order" must name every slice exactly once.')
    // An order that respects every dependency also proves that there is no circle.
    for (const s of slices) for (const d of s.dependsOn) if (order.indexOf(d) > order.indexOf(s.n)) stop(`Slice ${s.n} depends on ${d}, so ${d} must come first.`)
    const risks = (Array.isArray(r.risks) ? r.risks : stop('"risks" must be a list; use [] for none.')).map((x, i) => ({
      risk: text(x?.risk, `risk ${i + 1}`), likelihood: level(x.likelihood, ['low', 'medium', 'high'], `risk ${i + 1} likelihood`),
      impact: level(x.impact, ['low', 'medium', 'high'], `risk ${i + 1} impact`), response: text(x.response, `risk ${i + 1} response`), owner: text(x.owner, `risk ${i + 1} owner`),
    }))
    const plan = { brief: id, agreedAt: now(), order, slices, risks, needsOwner: list(r.needsOwner, 'needsOwner') }
    writeFileSync(join(plans, id, 'plan.json'), JSON.stringify(plan, null, 2) + '\n')
    const cell = (v) => v.replace(/\|/g, '\\|').replace(/\s+/g, ' ')
    writeFileSync(join(plans, id, 'plan.md'), `# Plan: ${brief.title}

By Sam (project manager), agreed with the owner on ${plan.agreedAt.slice(0, 10)}. Brief \`${id}\`. Sizes compare the slices; they are not a forecast.

| Order | Slice | Size | Must be released first | Reason |
|---|---|---|---|---|
${order.map((n, i) => {
  const s = slices.find((x) => x.n === n)
  return `| ${i + 1} | ${n}. ${cell(sliceOf(brief, n).title)} | ${s.size} | ${s.dependsOn.map((d) => `Slice ${d}`).join(', ') || '-'} | ${cell(s.reason)} |`
}).join('\n')}

## Risks

${risks.length ? `| Risk | Likelihood | Impact | Response | Owner |\n|---|---|---|---|---|\n${risks.map((x) => `| ${cell(x.risk)} | ${x.likelihood} | ${x.impact} | ${cell(x.response)} | ${cell(x.owner)} |`).join('\n')}` : 'None reported.'}

## Needed from the owner

${bullets(plan.needsOwner)}
`)
    console.log(`Plan records/plans/${id}/plan.md\nOrder ${order.join(', ')}`)
    for (const s of slices) if (s.size === 'L') console.log(`NOTE slice ${s.n} is L; consider splitting it in a new brief`)
  },

  // Charlie gets a read-only snapshot without criteria, logs or check output.
  board(name, ...extra) {
    if (extra.length || (name !== undefined && !Object.hasOwn(config.products, name))) {
      stop('Use board with one configured product or no arguments.')
    }
    const selected = (row) => name === undefined || row.product === name
    const work = allJobs().filter(selected)
    const board = {
      jobs: work.map((j) => ({
        id: j.id, product: j.product, title: j.title, status: j.status, plan: j.plan,
        next: WHO[j.status] ?? null, lastActivity: j.log.at(-1)?.at,
        checks: j.rounds.length, testRuns: j.tests?.length ?? 0,
        lastVerdict: j.tests?.at(-1)?.verdict,
      })),
      briefs: records(plans, 'brief.json').filter(selected).map((b) => {
        const plan = loadSchedule(b.id)
        const order = plan?.order ?? b.slices.map((s) => s.n)
        return {
          id: b.id, product: b.product, planned: Boolean(plan),
          slices: order.map((n) => {
            const job = jobFor(b.id, n, work)
            return { n, title: sliceOf(b, n).title, job: job?.id ?? null, waitingFor: waitingFor(b.id, n, plan, work) }
          }),
        }
      }),
      incidents: records(join(store, 'incidents'), 'incident.json')
        .filter((x) => selected(x) && x.status === 'open')
        .map(({ id, product, severity, environment, since }) => ({ id, product, severity, environment, since })),
    }
    console.log(JSON.stringify(board, null, 2))
  },

  // Facts only. Sam turns them into a report.
  status() {
    const work = allJobs()
    const briefs = records(plans, 'brief.json')
    const problems = records(join(store, 'incidents'), 'incident.json').filter((x) => x.status === 'open')
    if (!work.length && !briefs.length && !problems.length) return console.log('Nothing recorded yet.')
    const line = (j) => {
      const days = Math.floor((Date.now() - Date.parse(j.log.at(-1).at)) / 86400000)
      const last = j.tests?.at(-1)
      return `  - job ${j.id} "${j.title}": ${j.status}${WHO[j.status] ? `; next: ${WHO[j.status]}` : ''}; checks run ${j.rounds.length}, test runs ${j.tests?.length ?? 0}${last ? ` (last: ${last.verdict}, defects ${last.defects.length})` : ''}; last activity ${days === 0 ? 'less than a day' : `${days} day(s)`} ago`
    }
    for (const x of problems) console.log(`OPEN INCIDENT ${x.id} "${x.title}" (${x.product}, ${x.environment}, ${x.severity}), since ${x.since}`)
    for (const b of briefs) {
      const plan = loadSchedule(b.id)
      console.log(`Brief ${b.id} "${b.title}" (${b.product})${plan ? '' : '; NOT PLANNED YET'}`)
      for (const n of plan?.order ?? b.slices.map((s) => s.n)) {
        const job = jobFor(b.id, n, work)
        const wait = waitingFor(b.id, n, plan, work)
        console.log(`  Slice ${n} "${sliceOf(b, n).title}": ${job ? 'started' : wait.length ? `waiting for the release of slice ${wait.join(', ')}` : 'can start'}`)
        if (job) console.log(line(job))
      }
    }
    const single = work.filter((j) => !j.plan)
    if (single.length) console.log('Jobs without a brief')
    for (const j of single) console.log(line(j))
  },

  show(id) {
    console.log(JSON.stringify({ ...loadBrief(id), plan: loadSchedule(id) }, null, 2))
  },
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2)
  if (!Object.hasOwn(commands, command ?? '')) stop(`Use: ${Object.keys(commands).join(' | ')}`)
  open()
  commands[command](...args)
  publish(`${command} ${args[0] ?? ''}`.trim())
}
