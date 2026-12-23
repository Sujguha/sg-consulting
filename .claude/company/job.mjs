// The shared job record. Every role reads it, and each adds its own handoff.
// Records live here in jobs/; the code stays in the product's own repository.
//   node .claude/company/job.mjs setup PRODUCT | new < scope.json | verify ID | handoff ID < report.json | show ID
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { company, config, jobs, product } from './products.mjs'
import { pathProblem, under } from './rules.mjs'

let p // the product this command works on
let root // its checkout
const now = () => new Date().toISOString()
const stop = (message) => {
  console.error(message)
  process.exit(1)
}
function use(name) {
  p = product(name) ?? stop(`Unknown product "${name}". Known: ${Object.keys(config.products).join(', ')}.`)
  root = p.root ?? stop(`${name} is not checked out here. Run: node .claude/company/job.mjs setup ${name}`)
}
function git(args, env = {}) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1 << 28 })
  if (r.status !== 0) stop(`git ${args[0]} failed: ${r.stderr.trim()}`)
  return r.stdout.trim()
}
const folder = (id) => {
  if (!/^[a-z0-9-]+$/.test(id ?? '')) stop('Give the job id, for example 2026-12-23-pdf-export.')
  return join(jobs, id)
}
const load = (id) => {
  const file = join(folder(id), 'job.json')
  if (!existsSync(file)) stop(`No job "${id}".`)
  const job = JSON.parse(readFileSync(file, 'utf8'))
  use(job.product)
  return job
}
const save = (job) => writeFileSync(join(folder(job.id), 'job.json'), JSON.stringify(job, null, 2) + '\n')
const input = () => {
  try {
    return JSON.parse(readFileSync(0, 'utf8'))
  } catch (e) {
    stop(`The input is not valid JSON: ${e.message}`)
  }
}
const text = (v, name) => (typeof v === 'string' && v.trim() ? v.trim() : stop(`"${name}" is missing.`))
const list = (v, name) =>
  v === undefined ? [] : Array.isArray(v) && v.every((x) => typeof x === 'string') ? v : stop(`"${name}" must be a list of texts.`)

// A snapshot of all work, committed or not, without touching the real index.
function snapshot(base) {
  const dir = mkdtempSync(join(tmpdir(), 'job-'))
  const env = { GIT_INDEX_FILE: join(dir, 'index') }
  try {
    git(['read-tree', 'HEAD'], env)
    git(['add', '-A'], env)
    const tree = git(['write-tree'], env)
    const out = git(['diff', '--no-renames', '--name-status', '-z', base, tree])
    const f = out.split('\0').filter(Boolean)
    const files = []
    for (let i = 0; i < f.length; i += 2) files.push({ status: f[i], path: f[i + 1] })
    return { fingerprint: tree, files }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const commands = {
  setup(name) {
    p = product(name) ?? stop(`Unknown product "${name}". Known: ${Object.keys(config.products).join(', ')}.`)
    const run = (command, args, options) => {
      const r = spawnSync(command, args, { stdio: 'inherit', ...options })
      if (r.status !== 0) stop(`Setup failed at: ${command} ${args.join(' ')}`)
    }
    if (!p.root) {
      run('git', ['clone', p.repo, join(company, 'products', name)])
      p = product(name)
    }
    if (p.setup) run(p.setup, [], { cwd: p.root, shell: true })
    console.log(`Ready: ${name} at ${p.root}`)
  },

  new() {
    const s = input()
    use(s.product)
    const title = text(s.title, 'title')
    const goal = text(s.goal, 'goal')
    const criteria = list(s.criteria, 'criteria').filter((c) => c.trim())
    if (!criteria.length) stop('At least one acceptance criterion is needed.')
    if (git(['status', '--porcelain'])) stop(p.name + ' has uncommitted changes. Commit or set them aside first.')
    const slug = title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '')
    let id = `${now().slice(0, 10)}-${slug || 'job'}`
    for (let n = 2, first = id; existsSync(folder(id)); n++) id = `${first}-${n}`
    let branch = git(['branch', '--show-current'])
    if (branch.startsWith('dev/')) stop(`${p.name} is still on ${branch} from an earlier job. Switch to the branch this job should start from.`)
    const base = git(['rev-parse', 'HEAD'])
    if (!branch || p.protectedBranches.includes(branch)) git(['switch', '-c', (branch = `dev/${id}`)])
    mkdirSync(folder(id), { recursive: true })
    save({
      id, product: p.name, title, goal, criteria: criteria.map((c, i) => ({ n: i + 1, text: c })),
      outOfScope: list(s.outOfScope, 'outOfScope'), source: s.source ?? 'owner',
      status: 'in_development', branch, base, createdAt: now(), rounds: [],
      log: [{ at: now(), by: 'owner', event: 'scope approved' }],
    })
    console.log(`Job ${id}\nProduct ${p.name} at ${root}\nBranch ${branch}\nFile jobs/${id}/job.json`)
  },

  verify(id) {
    const job = load(id)
    if (job.status === 'needs_owner') stop('needs_owner: this job is waiting for the owner. Close it or open a new one.')
    if (git(['branch', '--show-current']) !== job.branch) stop(`Switch to ${job.branch} first.`)
    const before = snapshot(job.base)
    if (!before.files.length) stop('Nothing has changed yet.')
    const problems = before.files.map((f) => pathProblem(f.path, f.status, p)).filter(Boolean)
    const checks = problems.length ? [] : p.checks.map((c) => {
      const t = Date.now()
      const r = spawnSync(c.command, { cwd: root, shell: true, encoding: 'utf8', timeout: c.timeoutSeconds * 1000, maxBuffer: 1 << 28 })
      const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`
      return { name: c.name, command: c.command, ok: r.status === 0, exitCode: r.status, seconds: Math.round((Date.now() - t) / 1000), tail: output.slice(-4000) }
    })
    const after = snapshot(job.base)
    if (after.fingerprint !== before.fingerprint) problems.push('running the checks changed files in the repository')
    const ok = !problems.length && checks.every((c) => c.ok)
    job.rounds.push({
      at: now(), ok, fingerprint: after.fingerprint, problems, files: after.files,
      checks: checks.map(({ tail, ...c }) => c), // full output stays out of the repository
    })
    const protectedHit = before.files.some((f) => pathProblem(f.path, f.status, p))
    job.status = ok ? 'verified' : protectedHit || job.rounds.length >= config.maxRounds ? 'needs_owner' : 'in_development'
    job.log.push({ at: now(), by: 'check', event: `round ${job.rounds.length}: ${ok ? 'passed' : 'failed'}` })
    save(job)
    for (const problem of problems) console.log(`PROBLEM ${problem}`)
    for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name} (${c.seconds}s)${c.ok ? '' : `\n${c.tail}`}`)
    console.log(`Round ${job.rounds.length} of ${config.maxRounds}: ${job.status}`)
    if (!ok) process.exitCode = 1
  },

  handoff(id) {
    const job = load(id)
    const last = job.rounds.at(-1)
    if (job.status !== 'verified' || !last?.ok) stop('Not verified yet. Run verify first.')
    if (snapshot(job.base).fingerprint !== last.fingerprint) stop('The code changed after the last check. Run verify again.')
    const r = input()
    const answers = Array.isArray(r.criteria) ? r.criteria : []
    const criteria = job.criteria.map((c) => {
      const a = answers.find((x) => x?.n === c.n) ?? stop(`Criterion ${c.n} is not answered.`)
      return { ...c, how: text(a.how, `criteria ${c.n} how`), evidence: text(a.evidence, `criteria ${c.n} evidence`) }
    })
    const files = last.files
    const flags = [
      ...files.filter((f) => f.status !== 'A' && p.tests.some((t) => under(f.path, t)))
        .map((f) => `existing test file ${f.status === 'D' ? 'deleted' : 'changed'}: ${f.path}`),
      ...files.flatMap((f) => Object.entries(p.flag).filter(([path]) => under(f.path, path)).map(([path, why]) => `${why}: ${path}`)),
    ]
    const h = {
      job: id, product: p.name, from: 'developer', to: 'tester', at: now(), branch: job.branch,
      summary: text(r.summary, 'summary'), criteria, files, flags,
      checks: last.checks, rounds: job.rounds.length,
      risks: list(r.risks, 'risks'), tryByHand: list(r.tryByHand, 'tryByHand'), notes: list(r.notes, 'notes'),
    }
    const bullets = (items) => (items.length ? items.map((i) => `- ${i}`).join('\n') : '- None reported')
    writeFileSync(join(folder(id), '1-developer.json'), JSON.stringify(h, null, 2) + '\n')
    writeFileSync(join(folder(id), '1-developer.md'), `# ${job.title}

Max (developer) to tester. Product ${p.name}, job \`${id}\`, branch \`${job.branch}\`.

${h.summary}

## Acceptance criteria

${criteria.map((c) => `${c.n}. **${c.text}**\n   - How: ${c.how}\n   - Evidence: ${c.evidence}`).join('\n')}

## Look at these closely

${bullets(flags)}

## Checks

${h.checks.map((c) => `- ${c.name}: passed in ${c.seconds}s (\`${c.command}\`)`).join('\n')}
- Rounds needed: ${h.rounds}

## Risks

${bullets(h.risks)}

## Try by hand

${bullets(h.tryByHand)}

## Notes

${bullets(h.notes)}

## Files

${files.map((f) => `- ${{ A: 'added', M: 'changed', D: 'deleted' }[f.status] ?? f.status}: ${f.path}`).join('\n')}
`)
    job.status = 'ready_for_test'
    job.log.push({ at: now(), by: 'developer', event: 'handed to tester' })
    save(job)
    console.log(`Handoff jobs/${id}/1-developer.md\nStatus ready_for_test`)
    for (const f of flags) console.log(`FLAG ${f}`)
  },

  show(id) {
    const { rounds, ...job } = load(id)
    console.log(JSON.stringify({ ...job, rounds: rounds.length, lastRound: rounds.at(-1) ?? null }, null, 2))
  },
}

const [command, id] = process.argv.slice(2)
if (!Object.hasOwn(commands, command ?? '')) stop('Use: setup PRODUCT | new | verify ID | handoff ID | show ID')
commands[command](id)
