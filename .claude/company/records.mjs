// The shared memory of the company: briefs, jobs and incidents on the git branch "records".
// Every session reads it before a command and publishes after it, so agents in different
// sessions, and the control room, see the same state.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { company, config, records } from './products.mjs'

const BRANCH = 'records'
const run = (cwd, ...args) => {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } })
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() }
}
const must = (r) => (r.ok ? r.out : (() => { throw new Error(r.err.split('\n').at(-1)) })())
// The very first commit is identical everywhere, so sessions that start at the same moment still agree.
const first = (tree) => {
  const id = { NAME: 'Agent company', EMAIL: 'noreply@anthropic.com', DATE: '2026-01-01T00:00:00Z' }
  const env = Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap((r) => Object.entries(id).map(([k, v]) => [`GIT_${r}_${k}`, v])))
  const r = spawnSync('git', ['commit-tree', tree, '-m', 'Start the company records'], { cwd: company, encoding: 'utf8', env: { ...process.env, ...env } })
  return { ok: r.status === 0, out: r.stdout.trim(), err: r.stderr.trim() }
}
const isRepo = () => existsSync(join(company, '.git'))
const hasRemote = () => run(company, 'remote', 'get-url', 'origin').ok
const fetch = () => run(company, 'fetch', '-q', 'origin', `+refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}`)
const remote = () => run(company, 'rev-parse', '-q', '--verify', `refs/remotes/origin/${BRANCH}`).out

/** Brings the records up to date. Without git (a plain folder) they are just files. */
export function open() {
  if (!isRepo()) return void mkdirSync(records, { recursive: true })
  if (hasRemote()) {
    const f = fetch()
    if (!f.ok && !/couldn't find remote ref/.test(f.err)) console.error('NOTE the shared records could not be read; working with the last known state.')
  }
  if (!existsSync(join(records, '.git'))) {
    run(company, 'worktree', 'prune')
    if (!run(company, 'rev-parse', '-q', '--verify', `refs/heads/${BRANCH}`).ok) {
      const tree = must(run(company, 'hash-object', '-t', 'tree', '-w', '/dev/null'))
      const start = remote() || must(first(tree))
      must(run(company, 'branch', '--no-track', BRANCH, start))
    }
    must(run(company, 'worktree', 'add', '-q', records, BRANCH))
  }
  if (remote() && !run(records, 'status', '--porcelain').out) run(records, 'merge', '-q', '--ff-only', `origin/${BRANCH}`)
}

const who = () => (run(company, 'config', 'user.email').out ? [] : ['-c', 'user.name=Agent company', '-c', 'user.email=noreply@anthropic.com'])

/** Saves what a command changed and shares it. Never fails the command: the work itself is done. */
export function publish(message) {
  if (!isRepo()) return void overview()
  if (!run(records, 'status', '--porcelain').out && (!remote() || run(records, 'merge-base', '--is-ancestor', 'HEAD', `origin/${BRANCH}`).ok)) return
  const commit = () => {
    overview()
    must(run(records, 'add', '-A'))
    if (run(records, 'status', '--porcelain').out) must(run(records, ...who(), 'commit', '-qm', message))
  }
  try {
    if (!hasRemote()) return commit()
    for (let attempt = 1; ; attempt++) {
      fetch()
      const theirs = remote()
      if (theirs && !run(records, 'merge-base', '--is-ancestor', theirs, 'HEAD').ok) {
        // Another session published in between: put our changes on top of theirs.
        must(run(records, 'reset', '-q', must(run(records, 'merge-base', 'HEAD', theirs))))
        if (!run(records, 'checkout', '-q', '--', 'index.json').ok) run(records, 'clean', '-qf', 'index.json')
        const ours = run(records, 'status', '--porcelain').out
        if (ours) must(run(records, ...who(), 'stash', 'push', '-qu'))
        must(run(records, 'reset', '-q', '--hard', theirs))
        if (ours && !run(records, 'stash', 'pop', '-q').ok) {
          run(records, 'reset', '-q', '--hard', theirs)
          throw new Error('another session changed the same record; its version was kept. Your version is in "git stash" in the records folder')
        }
      }
      commit()
      const push = run(records, 'push', '-q', 'origin', `HEAD:refs/heads/${BRANCH}`)
      if (push.ok) return
      if (attempt === 3) throw new Error(push.err.split('\n').at(-1))
    }
  } catch (error) {
    console.error(`NOT SHARED: the record is saved here, but other sessions and the control room do not see it yet (${error.message}).`)
  }
}

const read = (folder, name) => {
  const dir = join(records, folder)
  return (existsSync(dir) ? readdirSync(dir).sort() : []).map((id) => join(dir, id, name)).filter((f) => existsSync(f)).map((f) => JSON.parse(readFileSync(f, 'utf8')))
}

/** One file with everything the control room shows. */
function overview() {
  const jobs = read('jobs', 'job.json').map((j) => ({
    id: j.id, title: j.title, goal: j.goal, product: j.product, status: j.status, plan: j.plan ?? null, source: j.source,
    criteria: j.criteria.map((c) => c.text), rounds: j.rounds.length, round: j.rounds.length - (j.roundsBefore ?? 0),
    tests: (j.tests ?? []).map(({ at, verdict, defects }) => ({ at, verdict, defects })), log: j.log,
    notes: readdirSync(join(records, 'jobs', j.id)).filter((f) => f.endsWith('.md')).sort(),
  }))
  const briefs = read('plans', 'brief.json').map((b) => {
    const file = join(records, 'plans', b.id, 'plan.json')
    const plan = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
    return {
      id: b.id, title: b.title, product: b.product, problem: b.problem, approvedAt: b.approvedAt, planned: !!plan, needsOwner: plan?.needsOwner ?? [], risks: plan?.risks ?? [],
      slices: (plan?.order ?? b.slices.map((s) => s.n)).map((n) => {
        const s = b.slices.find((x) => x.n === n)
        const p = plan?.slices.find((x) => x.n === n)
        return { n, title: s.title, goal: s.goal, criteria: s.criteria, size: p?.size ?? null, reason: p?.reason ?? null, dependsOn: p?.dependsOn ?? [] }
      }),
    }
  })
  const dir = join(records, 'activity')
  const activity = (existsSync(dir) ? readdirSync(dir) : []).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')))
    .sort((a, b) => a.steps[0].at.localeCompare(b.steps[0].at)).slice(-30)
  const data = { version: 1, activity, maxRounds: config.maxRounds, products: Object.keys(config.products), briefs, jobs, incidents: read('incidents', 'incident.json') }
  writeFileSync(join(records, 'index.json'), JSON.stringify(data, null, 1) + '\n')
}
