// The shared job record. Every role reads it, and each adds its own handoff.
// Records live in records/jobs/ and are shared through the branch "records"; the code stays in the
// product's own repository. Work in progress travels as change.patch until it is released.
//   node .claude/company/job.mjs setup PRODUCT | resume ID | new < scope.json | verify ID | handoff ID < report.json
//                                 | test ID | result ID < report.json
//                                 | close ID released|cancelled | show ID
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bullets, checkId, input, list, newId, now, stop, text } from './io.mjs'
import { jobFor, loadBrief, sliceOf, waitingFor } from './plan.mjs'
import { company, config, jobs, product } from './products.mjs'
import { open, publish } from './records.mjs'
import { pathProblem, under } from './rules.mjs'

const guardMark = join(tmpdir(), `company-guard-${createHash('sha256').update(company).digest('hex').slice(0, 12)}`)
let p // the product this command works on
let root // its checkout
function use(name) {
  p = product(name) ?? stop(`Unknown product "${name}". Known: ${Object.keys(config.products).join(', ')}.`)
  root = p.root ?? stop(`${name} is not checked out here. Run: node .claude/company/job.mjs setup ${name}`)
}
function git(args, env = {}) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1 << 28 })
  if (r.status !== 0) stop(`git ${args[0]} failed: ${r.stderr.trim()}`)
  return r.stdout.trim()
}
const folder = (id) => join(jobs, checkId(id))
const load = (id) => {
  const file = join(folder(id), 'job.json')
  if (!existsSync(file)) stop(`No job "${id}".`)
  const job = JSON.parse(readFileSync(file, 'utf8'))
  use(job.product)
  return job
}
/** Keeps the work itself with the record, so that another session can continue it. */
function keep(job, tree) {
  const r = spawnSync('git', ['diff', '--binary', '--no-renames', job.base, tree], { cwd: root, maxBuffer: 1 << 28 })
  if (r.status !== 0) stop('The change could not be saved.')
  writeFileSync(join(folder(job.id), 'change.patch'), r.stdout)
  job.fingerprint = tree
}
const save = (job) => writeFileSync(join(folder(job.id), 'job.json'), JSON.stringify(job, null, 2) + '\n')

// A snapshot of all work, committed or not, without touching the real index.
const changed = (from, to) => {
  const f = git(['diff', '--no-renames', '--name-status', '-z', from, to]).split('\0').filter(Boolean)
  return Array.from({ length: f.length / 2 }, (_, i) => ({ status: f[2 * i], path: f[2 * i + 1] }))
}
function snapshot(base) {
  const dir = mkdtempSync(join(tmpdir(), 'job-'))
  const env = { GIT_INDEX_FILE: join(dir, 'index') }
  try {
    git(['read-tree', 'HEAD'], env)
    git(['add', '-A'], env)
    const tree = git(['write-tree'], env)
    return { fingerprint: tree, files: changed(base, tree) }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function runChecks() {
  return p.checks.map((c) => {
    const t = Date.now()
    const r = spawnSync(c.command, { cwd: root, shell: true, encoding: 'utf8', timeout: c.timeoutSeconds * 1000, maxBuffer: 1 << 28 })
    const output = `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`
    return { name: c.name, command: c.command, ok: r.status === 0, exitCode: r.status, seconds: Math.round((Date.now() - t) / 1000), tail: output.slice(-4000) }
  })
}
const printChecks = (checks) => {
  for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name} (${c.seconds}s)${c.ok ? '' : `\n${c.tail}`}`)
}
const withoutOutput = (checks) => checks.map(({ tail, ...c }) => c) // full output stays out of the repository
const onBranch = (job) => {
  if (git(['branch', '--show-current']) !== job.branch) stop(`Switch ${p.name} to ${job.branch} first.`)
}

const commands = {
  // Runs as a session hook. Hooks and guard are switched on and off together, so this mark shows both.
  'guard-on'() {
    writeFileSync(guardMark, now())
    process.exit(0)
  },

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
    if (!existsSync(guardMark)) console.log('GUARD NOT ACTIVE in this session')
  },

  // Puts the product into the state this job was left in, in whichever session.
  resume(id) {
    const job = load(id)
    const at = () => snapshot(job.base).fingerprint
    const here = git(['branch', '--show-current']) === job.branch
    if (here && (!job.fingerprint || at() === job.fingerprint)) return console.log(`Ready: ${id} (${job.status}) at ${root}`)
    // An earlier state of this job is safe to replace: it is in the record.
    const recorded = [...job.rounds, ...(job.tests ?? [])].map((x) => x.fingerprint)
    const local = spawnSync('git', ['rev-parse', '-q', '--verify', `refs/heads/${job.branch}`], { cwd: root }).status === 0
    const refuse = () => stop(`${p.name} has work here that is not in the record. Nothing was touched.`)
    if (here ? !recorded.includes(at()) : git(['status', '--porcelain'])) refuse()
    if (!here && local) {
      git(['switch', '-q', job.branch])
      if (!recorded.includes(at()) && git(['rev-parse', 'HEAD']) !== job.base) refuse()
    }
    if (spawnSync('git', ['cat-file', '-e', `${job.base}^{commit}`], { cwd: root }).status !== 0) git(['fetch', '-q', 'origin'])
    git(['add', '-A'])
    git(['reset', '-q', '--hard'])
    git(['switch', '-q', '-C', job.branch, job.base])
    const patch = join(folder(id), 'change.patch')
    if (existsSync(patch) && readFileSync(patch).length) git(['apply', '--index', '--whitespace=nowarn', patch])
    if (job.fingerprint && at() !== job.fingerprint) stop('The restored work does not match the record.')
    console.log(`Ready: ${id} (${job.status}) at ${root}\nBranch ${job.branch}\nFile records/jobs/${id}/job.json`)
  },

  new() {
    let s = input()
    let plan
    if (s.brief) {
      // The approved slice is the scope. Anything else in the input is ignored, so it cannot drift.
      const brief = loadBrief(s.brief)
      const slice = sliceOf(brief, s.slice)
      const running = jobFor(brief.id, slice.n)
      if (running) stop(`Slice ${slice.n} already has job ${running.id} (${running.status}).`)
      const wait = waitingFor(brief.id, slice.n)
      if (wait.length) stop(`Slice ${slice.n} has to wait until slice ${wait.join(', ')} is released.`)
      plan = { brief: brief.id, slice: slice.n }
      s = { ...slice, product: brief.product, source: `brief ${brief.id}, slice ${slice.n}` }
    }
    use(s.product)
    const title = text(s.title, 'title')
    const goal = text(s.goal, 'goal')
    const criteria = list(s.criteria, 'criteria')
    if (!criteria.length) stop('At least one acceptance criterion is needed.')
    if (git(['status', '--porcelain'])) stop(p.name + ' has uncommitted changes. Commit or set them aside first.')
    const id = newId(title, jobs)
    let branch = git(['branch', '--show-current'])
    if (branch.startsWith('dev/')) stop(`${p.name} is still on ${branch} from an earlier job. Switch to the branch this job should start from.`)
    const base = git(['rev-parse', 'HEAD'])
    if (!branch || p.protectedBranches.includes(branch)) git(['switch', '-c', (branch = `dev/${id}`)])
    mkdirSync(folder(id), { recursive: true })
    save({
      id, product: p.name, ...(plan && { plan }), title, goal, criteria: criteria.map((c, i) => ({ n: i + 1, text: c })),
      outOfScope: list(s.outOfScope, 'outOfScope'), source: s.source ?? 'owner',
      status: 'in_development', branch, base, createdAt: now(), rounds: [],
      log: [{ at: now(), by: 'owner', event: 'scope approved' }],
    })
    console.log(`Job ${id}\nProduct ${p.name} at ${root}\nBranch ${branch}\nFile records/jobs/${id}/job.json`)
  },

  verify(id) {
    const job = load(id)
    if (job.status === 'needs_owner') stop('needs_owner: this job is waiting for the owner. Close it or open a new one.')
    if (!['in_development', 'verified', 'ready_for_test'].includes(job.status)) stop(`This job is ${job.status}, not in development.`)
    onBranch(job)
    const before = snapshot(job.base)
    if (!before.files.length) stop('Nothing has changed yet.')
    const problems = before.files.map((f) => pathProblem(f.path, f.status, p)).filter(Boolean)
    const checks = problems.length ? [] : runChecks()
    const after = snapshot(job.base)
    if (after.fingerprint !== before.fingerprint) problems.push('running the checks changed files in the repository')
    const ok = !problems.length && checks.every((c) => c.ok)
    job.rounds.push({
      at: now(), ok, fingerprint: after.fingerprint, problems, files: after.files,
      checks: withoutOutput(checks),
    })
    const round = job.rounds.length - (job.roundsBefore ?? 0) // rounds since the tester last sent it back
    const protectedHit = before.files.some((f) => pathProblem(f.path, f.status, p))
    job.status = ok ? 'verified' : protectedHit || round >= config.maxRounds ? 'needs_owner' : 'in_development'
    keep(job, after.fingerprint)
    job.log.push({ at: now(), by: 'check', event: `round ${round}: ${ok ? 'passed' : 'failed'}` })
    save(job)
    for (const problem of problems) console.log(`PROBLEM ${problem}`)
    printChecks(checks)
    console.log(`Round ${round} of ${config.maxRounds}: ${job.status}`)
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
    const tested = job.tests?.at(-1)
    const flags = [
      ...(tested ? changed(tested.fingerprint, last.fingerprint) : [])
        .filter((f) => f.status !== 'A' && p.tests.some((t) => under(f.path, t)))
        .map((f) => `test file ${f.status === 'D' ? 'deleted' : 'changed'} since the tester's last run: ${f.path}`),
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
    console.log(`Handoff records/jobs/${id}/1-developer.md\nStatus ready_for_test`)
    for (const f of flags) console.log(`FLAG ${f}`)
  },

  test(id) {
    const job = load(id)
    if (job.status !== 'ready_for_test') stop(`This job is ${job.status}, not ready_for_test.`)
    if (!p.tests.length) stop(`${p.name} has no test folder in config.json.`)
    onBranch(job)
    if (snapshot(job.base).fingerprint !== job.rounds.at(-1).fingerprint) stop('The code differs from what the developer handed over. Verify and hand off again.')
    job.status = 'in_test'
    job.log.push({ at: now(), by: 'tester', event: 'testing started' })
    save(job)
    console.log(`Testing ${id}\nProduct ${p.name} at ${root}\nTest folders ${p.tests.join(', ')}`)
  },

  result(id) {
    const job = load(id)
    if (job.status !== 'in_test') stop(`This job is ${job.status}, not in_test. Run test first.`)
    onBranch(job)
    const r = input()
    const one = (v, allowed, name) => (allowed.includes(v) ? v : stop(`"${name}" must be one of: ${allowed.join(', ')}.`))
    const answers = Array.isArray(r.criteria) ? r.criteria : []
    const criteria = job.criteria.map((c) => {
      const a = answers.find((x) => x?.n === c.n) ?? stop(`Criterion ${c.n} has no result.`)
      return { ...c, result: one(a.result, ['pass', 'fail', 'not_tested'], `criteria ${c.n} result`), evidence: text(a.evidence, `criteria ${c.n} evidence`) }
    })
    const defects = (Array.isArray(r.defects) ? r.defects : stop('"defects" must be a list; use [] for none.')).map((d, i) => ({
      title: text(d?.title, `defect ${i + 1} title`), severity: one(d.severity, ['blocker', 'major', 'minor'], `defect ${i + 1} severity`),
      steps: text(d.steps, `defect ${i + 1} steps`), expected: text(d.expected, `defect ${i + 1} expected`), actual: text(d.actual, `defect ${i + 1} actual`),
    }))
    const serious = defects.some((d) => d.severity !== 'minor')
    if (criteria.some((c) => c.result === 'fail') && !serious) stop('A criterion failed, so describe it as a major or blocker defect.')
    const summary = text(r.summary, 'summary')
    const tryByHand = list(r.tryByHand, 'tryByHand')
    const notCovered = list(r.notCovered, 'notCovered')

    const before = snapshot(job.base)
    const files = changed(job.rounds.at(-1).fingerprint, before.fingerprint)
    const outside = files.filter((f) => !p.tests.some((t) => under(f.path, t)))
    if (outside.length) stop(`The tester may only change test files. Undo: ${outside.map((f) => f.path).join(', ')}`)
    const checks = runChecks()
    printChecks(checks)
    if (snapshot(job.base).fingerprint !== before.fingerprint) stop('Running the checks changed files in the repository. Undo that first.')
    if (checks.some((c) => !c.ok) && !serious) stop('The tests fail but no major or blocker defect explains it.')

    const verdict = serious ? 'failed' : criteria.some((c) => c.result === 'not_tested') ? 'passed_with_gaps' : 'passed'
    job.tests = [...(job.tests ?? []), { at: now(), verdict, fingerprint: before.fingerprint, defects: defects.map(({ title, severity }) => ({ title, severity })) }]
    const cycle = job.tests.length
    job.status = verdict !== 'failed' ? 'ready_for_release' : cycle >= config.maxTestCycles ? 'needs_owner' : 'in_development'
    if (job.status === 'in_development') job.roundsBefore = job.rounds.length
    const to = { ready_for_release: 'release manager', needs_owner: 'owner', in_development: 'developer' }[job.status]
    const flags = files.filter((f) => f.status !== 'A').map((f) => `test file ${f.status === 'D' ? 'deleted' : 'changed'} by the tester: ${f.path}`)
    const h = { job: id, product: p.name, from: 'tester', to, at: now(), branch: job.branch, cycle, verdict, summary, criteria, defects, files, flags, checks: withoutOutput(checks), tryByHand, notCovered }
    writeFileSync(join(folder(id), '2-tester.json'), JSON.stringify(h, null, 2) + '\n')
    writeFileSync(join(folder(id), '2-tester.md'), `# ${job.title}: ${verdict.replaceAll('_', ' ')}

Tess (tester) to ${to}. Product ${p.name}, job \`${id}\`, branch \`${job.branch}\`, test run ${cycle}.

${summary}

## Acceptance criteria

${criteria.map((c) => `${c.n}. **${c.text}**\n   - Result: ${c.result.replace('_', ' ')}\n   - Evidence: ${c.evidence}`).join('\n')}

## Defects

${defects.length ? defects.map((d, i) => `### ${i + 1}. ${d.title} (${d.severity})\n\n- Steps: ${d.steps}\n- Expected: ${d.expected}\n- Actual: ${d.actual}`).join('\n\n') : 'None found.'}

## Checks

${h.checks.map((c) => `- ${c.name}: ${c.ok ? 'passed' : 'failed'} in ${c.seconds}s (\`${c.command}\`)`).join('\n')}

## Test files

${bullets(files.map((f) => `${{ A: 'added', M: 'changed', D: 'deleted' }[f.status] ?? f.status}: ${f.path}`))}

## Try by hand

${bullets(tryByHand)}

## Not covered

${bullets(notCovered)}
`)
    keep(job, before.fingerprint)
    job.log.push({ at: now(), by: 'tester', event: `test run ${cycle}: ${verdict}` })
    save(job)
    console.log(`Verdict ${verdict}\nHandoff records/jobs/${id}/2-tester.md\nStatus ${job.status}`)
    for (const f of flags) console.log(`FLAG ${f}`)
  },

  // Recorded on the owner's word only. It does not release anything itself.
  close(id, how) {
    if (!['released', 'cancelled'].includes(how)) stop('Say released or cancelled.')
    const file = join(folder(id), 'job.json')
    if (!existsSync(file)) stop(`No job "${id}".`)
    const job = JSON.parse(readFileSync(file, 'utf8'))
    if (['released', 'cancelled'].includes(job.status)) stop(`This job is already ${job.status}.`)
    if (how === 'released' && job.status !== 'ready_for_release') stop(`This job is ${job.status}, so it is not tested yet.`)
    job.status = how
    job.log.push({ at: now(), by: 'owner', event: how })
    save(job)
    console.log(`Job ${id} ${how}`)
  },

  show(id) {
    const { rounds, ...job } = load(id)
    console.log(JSON.stringify({ ...job, rounds: rounds.length, lastRound: rounds.at(-1) ?? null }, null, 2))
  },
}

const [command, ...args] = process.argv.slice(2)
if (!Object.hasOwn(commands, command ?? '')) stop('Use: setup PRODUCT | resume ID | resume ID | new | verify ID | handoff ID | test ID | result ID | close ID released or cancelled | show ID')
open()
commands[command](...args)
publish(`${command} ${args[0] ?? ''}`.trim())
