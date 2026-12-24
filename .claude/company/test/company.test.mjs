import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const source = join(dirname(fileURLToPath(import.meta.url)), '..')
const scope = JSON.stringify({ product: 'demo', title: 'Größe: add “sum”', goal: 'Adds numbers', criteria: ['sum works', 'docs'] })
const report = JSON.stringify({ summary: 'Adds sum.', criteria: [{ n: 1, how: 'a', evidence: 'test' }, { n: 2, how: 'b', evidence: 'not tested automatically' }] })

const settings = {
  maxRounds: 3, maxTestCycles: 2, protected: ['.claude/', '.github/', '.git/', '.env', '.dev.vars', 'LICENSE'],
  products: {
    demo: { repo: 'https://example.com/x/Demo', protected: ['wrangler.jsonc'], addOnly: ['migrations/'], tests: ['tests/'], environments: ['staging', 'production'].map((name) => ({ name, url: 'http://127.0.0.1:9', deploys: 'd', migrations: 'm', pages: [{ path: '/' }] })), checks: [{ name: 'Tests', command: 'node tests/a.mjs', timeoutSeconds: 20 }] },
    other: { repo: 'https://example.com/x/Other' },
  },
}

// A company checkout with the product either inside it (products/demo) or beside it (Demo).
function repo(t, where = 'products/demo') {
  const top = realpathSync(mkdtempSync(join(tmpdir(), 'company-')))
  t.after(() => rmSync(top, { recursive: true, force: true }))
  const home = join(top, 'sg')
  const dir = join(home, where)
  const exec = (cwd) => (cmd, args, input) => {
    const r = spawnSync(cmd, args, { cwd, input, encoding: 'utf8' })
    return { code: r.status, out: r.stdout + r.stderr }
  }
  const putIn = (base) => (p, s) => (mkdirSync(dirname(join(base, p)), { recursive: true }), writeFileSync(join(base, p), s))
  cpSync(source, join(home, '.claude/company'), { recursive: true, filter: (p) => !p.endsWith('/test') })
  putIn(home)('.claude/company/config.json', JSON.stringify(settings))
  const put = putIn(dir)
  put('tests/a.mjs', "import { readFileSync } from 'node:fs'; process.exit(readFileSync('src.txt', 'utf8').includes('good') ? 0 : 1)")
  put('src.txt', 'start'); put('migrations/0001.sql', '-- one'); put('wrangler.jsonc', '{}')
  const run = exec(dir)
  run('git', ['init', '-qb', 'main']); run('git', ['config', 'user.email', 't@example.com']); run('git', ['config', 'user.name', 'T'])
  run('git', ['add', '-A']); run('git', ['commit', '-qm', 'start'])
  const job = (args, input) => exec(home)('node', ['.claude/company/job.mjs', ...args], input)
  const guard = (tool_name, tool_input, agent_type = 'max') =>
    exec(home)('node', ['.claude/company/guard.mjs'], typeof tool_name === 'string' ? JSON.stringify({ tool_name, tool_input, agent_type, cwd: home }) : 'not json').code
  const plan = (args, input) => exec(home)('node', ['.claude/company/plan.mjs', ...args], input)
  const ops = (args, input) => exec(home)('node', ['.claude/company/ops.mjs', ...args], input)
  const progress = (args, input) => exec(home)('node', ['.claude/company/progress.mjs', ...args], input)
  const open = () => job(['new'], scope).out.match(/^Job (\S+)/)[1]
  return { home, dir, run, put, job, plan, ops, progress, guard, open }
}

test('a job goes from scope to handoff on its own branch', (t) => {
  const r = repo(t), id = r.open()
  assert.match(id, /^\d{4}-\d\d-\d\d-[a-z0-9-]+$/)
  assert.equal(r.run('git', ['branch', '--show-current']).out.trim(), `dev/${id}`)
  r.put('src.txt', 'good'); r.put('new.txt', 'x')
  assert.equal(r.job(['verify', id]).code, 0)
  assert.equal(r.job(['handoff', id], report).code, 0)
  const h = JSON.parse(readFileSync(join(r.home, `records/jobs/${id}/1-developer.json`)))
  assert.deepEqual(h.files, [{ status: 'A', path: 'new.txt' }, { status: 'M', path: 'src.txt' }])
  assert.equal(h.to, 'tester')
})

test('work already committed still counts', (t) => {
  const r = repo(t), id = r.open()
  r.put('src.txt', 'good'); r.run('git', ['add', '-A']); r.run('git', ['commit', '-qm', 'x'])
  assert.equal(r.job(['verify', id]).code, 0)
  assert.equal(r.job(['handoff', id], report).code, 0)
})

test('no handoff without a passing check, or after a later change', (t) => {
  const r = repo(t), id = r.open()
  assert.match(r.job(['handoff', id], report).out, /Not verified/)
  r.put('src.txt', 'good'); r.job(['verify', id]); r.put('src.txt', 'good but later')
  assert.match(r.job(['handoff', id], report).out, /changed after/)
})

test('an unanswered criterion stops the handoff', (t) => {
  const r = repo(t), id = r.open()
  r.put('src.txt', 'good'); r.job(['verify', id])
  assert.match(r.job(['handoff', id], '{"summary":"x","criteria":[{"n":1,"how":"a","evidence":"b"}]}').out, /Criterion 2/)
  assert.ok(!existsSync(join(r.home, `records/jobs/${id}/1-developer.md`)))
})

test('three failed rounds go to the owner and stay there', (t) => {
  const r = repo(t), id = r.open()
  r.put('src.txt', 'bad')
  assert.match(r.job(['verify', id]).out, /in_development/)
  r.job(['verify', id])
  assert.match(r.job(['verify', id]).out, /needs_owner/)
  r.put('src.txt', 'good')
  assert.equal(r.job(['verify', id]).code, 1)
})

test('protected and add-only files are caught after the fact', (t) => {
  for (const [path, ok] of [['wrangler.jsonc', false], ['migrations/0001.sql', false], ['migrations/0002.sql', true], ['.github/workflows/x.yml', false]]) {
    const r = repo(t), id = r.open()
    r.put('src.txt', 'good'); r.put(path, 'changed')
    const v = r.job(['verify', id])
    assert.equal(v.code === 0, ok, path)
    if (!ok) assert.match(v.out, /needs_owner/)
  }
})

test('a changed existing test is flagged for the tester', (t) => {
  const r = repo(t), id = r.open()
  r.put('tests/a.mjs', 'process.exit(0)')
  r.job(['verify', id])
  assert.match(r.job(['handoff', id], report).out, /FLAG existing test file changed/)
})

test('a dirty tree or an empty scope opens no job', (t) => {
  const r = repo(t)
  assert.equal(r.job(['new'], '{"product":"demo","title":"x","goal":"y","criteria":[]}').code, 1)
  r.put('src.txt', 'dirty')
  assert.match(r.job(['new'], scope).out, /uncommitted/)
})

test('a product checked out beside the company works too', (t) => {
  const r = repo(t, '../Demo'), id = r.open()
  r.put('src.txt', 'good')
  assert.equal(r.job(['verify', id]).code, 0)
  assert.equal(r.guard('Edit', { file_path: join(r.dir, 'src.txt') }), 0)
})

test('unknown products and leftover job branches open no job', (t) => {
  const r = repo(t)
  assert.match(r.job(['new'], scope.replace('demo', 'nope')).out, /Unknown product/)
  assert.match(r.job(['new'], scope.replace('demo', 'other')).out, /not checked out/)
  r.open()
  assert.match(r.job(['new'], scope).out, /earlier job/)
})

test('the guard allows only products with an approved job, and only limits the developer', (t) => {
  const r = repo(t), f = (p) => ({ file_path: join(r.dir, p) })
  assert.equal(r.guard('Edit', f('src.txt')), 2, 'no job yet')
  const id = r.open()
  for (const p of ['src.txt', 'src/deep/new.js', 'migrations/0002.sql']) assert.equal(r.guard('Write', f(p)), 0, p)
  for (const p of ['wrangler.jsonc', '.env.local', 'migrations/0001.sql', '../../outside.txt', 'x/../.github/a.yml', '../../.claude/company/config.json', `../../records/jobs/${id}/job.json`])
    assert.equal(r.guard('Write', f(p)), 2, p)
  symlinkSync(join(r.home, '.claude'), join(r.dir, 'link'))
  assert.equal(r.guard('Write', f('link/new.json')), 2)
  assert.equal(r.guard('Edit', f('wrangler.jsonc'), 'other'), 0)
  assert.equal(r.guard('Edit', f('wrangler.jsonc'), null), 0)
  assert.equal(r.guard(null), 2)
})

test('the guard sorts shell commands', (t) => {
  const r = repo(t)
  r.open()
  for (const c of ['npm test', 'git status', 'git diff HEAD~1', 'git log --oneline', 'npm ci', 'npm test 2>&1 | tail -5', 'cat wrangler.jsonc', 'cat wrangler.jsonc 2>/dev/null', 'npx wrangler deploy --dry-run --env=""', 'rm -rf /tmp/x', 'grep -rn "push" src', 'node -e "1"'])
    assert.equal(r.guard('Bash', { command: c }), 0, c)
  for (const c of ['git push', 'git -C . push origin main', 'cd src && git commit -m x', 'npx wrangler deploy', 'npm run deploy:staging', 'npm run db:migrate', 'gh pr merge 1', 'echo x > wrangler.jsonc', 'sed -i s/a/b/ .github/workflows/test.yml', 'rm -rf .', 'rm -rf .claude', 'echo x > /a/b/products/demo/wrangler.jsonc', 'echo x > ../../records/jobs/2026-01-01-x/job.json', 'node .claude/company/job.mjs verify x', 'git checkout -- src'])
    assert.equal(r.guard('Bash', { command: c }), 2, c)
})

const tested = (results, defects = []) => JSON.stringify({ summary: 'Tested.', defects, criteria: results.map((result, i) => ({ n: i + 1, result, evidence: 'ran it' })) })
const defect = (severity) => ({ title: 'Broken', severity, steps: 'a', expected: 'b', actual: 'c' })
function handedOver(t) {
  const r = repo(t), id = r.open()
  r.put('src.txt', 'good'); r.job(['verify', id]); r.job(['handoff', id], report)
  return { ...r, id, status: () => JSON.parse(readFileSync(join(r.home, `records/jobs/${id}/job.json`))).status }
}

test('testing passes only when every criterion was seen working', (t) => {
  const a = handedOver(t)
  assert.equal(a.job(['test', a.id]).code, 0)
  assert.match(a.job(['result', a.id], tested(['pass', 'pass'])).out, /Verdict passed\n/)
  assert.equal(a.status(), 'ready_for_release')
  const b = handedOver(t)
  b.job(['test', b.id])
  assert.match(b.job(['result', b.id], tested(['pass', 'not_tested'])).out, /passed_with_gaps/)
})

test('a failed test sends the job back with fresh rounds, then to the owner', (t) => {
  const r = handedOver(t)
  r.job(['test', r.id])
  assert.match(r.job(['result', r.id], tested(['fail', 'pass'])).out, /describe it/)
  r.job(['result', r.id], tested(['fail', 'pass'], [defect('major')]))
  assert.equal(r.status(), 'in_development')
  r.put('src.txt', 'good, fixed')
  assert.match(r.job(['verify', r.id]).out, /Round 1 of 3: verified/)
  r.job(['handoff', r.id], report); r.job(['test', r.id])
  r.job(['result', r.id], tested(['pass', 'pass'], [defect('blocker')]))
  assert.equal(r.status(), 'needs_owner')
})

test('minor defects do not stop a job', (t) => {
  const r = handedOver(t)
  r.job(['test', r.id])
  assert.match(r.job(['result', r.id], tested(['pass', 'pass'], [defect('minor')])).out, /Verdict passed\n/)
})

test('the tester may not change the product or hide failing tests', (t) => {
  const r = handedOver(t)
  r.job(['test', r.id]); r.put('src.txt', 'good, helped')
  assert.match(r.job(['result', r.id], tested(['pass', 'pass'])).out, /only change test files/)
  r.put('src.txt', 'good'); r.put('tests/a.mjs', 'process.exit(1)')
  assert.match(r.job(['result', r.id], tested(['pass', 'pass'])).out, /no major or blocker/)
  assert.equal(r.status(), 'in_test')
})

test('testing starts only from an unchanged handoff', (t) => {
  const r = handedOver(t)
  r.put('src.txt', 'good, sneaked in')
  assert.match(r.job(['test', r.id]).out, /differs/)
  r.put('src.txt', 'good')
  assert.match(r.job(['result', r.id], tested(['pass', 'pass'])).out, /not in_test/)
  assert.equal(r.job(['test', r.id]).code, 0)
  assert.match(r.job(['verify', r.id]).out, /not in development/)
})

test('a developer change to a test the tester added is flagged', (t) => {
  const r = handedOver(t)
  r.job(['test', r.id]); r.put('tests/tess.mjs', '1')
  r.job(['result', r.id], tested(['fail', 'pass'], [defect('major')]))
  r.put('tests/tess.mjs', '2'); r.job(['verify', r.id])
  assert.match(r.job(['handoff', r.id], report).out, /FLAG test file changed since the tester/)
})

test('the guard keeps Tess in the test folders, and only while testing', (t) => {
  const r = handedOver(t), f = (p) => ({ file_path: join(r.dir, p) })
  assert.equal(r.guard('Write', f('tests/new.mjs'), 'tess'), 2, 'not started')
  r.job(['test', r.id])
  assert.equal(r.guard('Write', f('tests/new.mjs'), 'tess'), 0)
  assert.equal(r.guard('Edit', f('src.txt'), 'tess'), 2)
  assert.equal(r.guard('Edit', f('src.txt'), 'max'), 2, 'Max waits while Tess tests')
  assert.equal(r.guard('Bash', { command: 'git push' }, 'tess'), 2)
  assert.equal(r.guard('Bash', { command: 'npm test' }, 'tess'), 0)
})

const slice = (n) => ({ title: `Part ${n}`, goal: `Goal ${n}`, why: 'useful', criteria: [`works ${n}`] })
const brief = (extra) => JSON.stringify({ product: 'demo', title: 'Idea', problem: 'p', outcome: 'o', slices: [slice(1), slice(2)], ...extra })
const briefed = (r) => r.plan(['brief'], brief()).out.match(/^Brief (\S+)/)[1]

test('a job takes its scope word for word from the approved slice', (t) => {
  const r = repo(t), b = briefed(r)
  const out = r.job(['new'], JSON.stringify({ brief: b, slice: 2, criteria: ['something else'], product: 'other' })).out
  const job = JSON.parse(readFileSync(join(r.home, 'records/jobs', out.match(/^Job (\S+)/)[1], 'job.json')))
  assert.deepEqual([job.goal, job.criteria, job.plan, job.product], ['Goal 2', [{ n: 1, text: 'works 2' }], { brief: b, slice: 2 }, 'demo'])
  assert.match(r.job(['new'], JSON.stringify({ brief: b, slice: 2 })).out, /already has job/)
  assert.match(r.job(['new'], JSON.stringify({ brief: b, slice: 9 })).out, /no slice 9/)
  assert.match(r.job(['new'], JSON.stringify({ brief: '../x', slice: 1 })).out, /Give the id/)
})

test('a brief with open questions or without criteria is not recorded', (t) => {
  const r = repo(t)
  assert.match(r.plan(['brief'], brief({ openQuestions: ['Who pays?'] })).out, /open questions/)
  assert.match(r.plan(['brief'], brief({ slices: [{ ...slice(1), criteria: [] }] })).out, /no acceptance criteria/)
  assert.ok(!existsSync(join(r.home, 'records/plans')))
})

const schedule = (dependsOn, order, extra) => JSON.stringify({ slices: [{ n: 1, size: 'S', dependsOn: dependsOn[0], reason: 'r' }, { n: 2, size: 'M', dependsOn: dependsOn[1], reason: 'r' }], order, risks: [], ...extra })

test('a plan must respect its dependencies', (t) => {
  const r = repo(t), b = briefed(r)
  assert.match(r.plan(['schedule', b], schedule([[], [1]], [2, 1])).out, /1 must come first/)
  assert.match(r.plan(['schedule', b], schedule([[2], [1]], [1, 2])).out, /must come first/)
  assert.match(r.plan(['schedule', b], schedule([[], [7]], [1, 2])).out, /cannot depend on 7/)
  assert.match(r.plan(['schedule', b], schedule([[], [1]], [1])).out, /every slice/)
  assert.equal(r.plan(['schedule', b], schedule([[], [1]], [1, 2], { risks: [{ risk: 'a|b', likelihood: 'low', impact: 'high', response: 'x', owner: 'y' }] })).code, 0)
})

test('a dependent slice starts only after the first is released', (t) => {
  const r = repo(t), b = briefed(r)
  r.plan(['schedule', b], schedule([[], [1]], [1, 2]))
  const start = (slice) => r.job(['new'], JSON.stringify({ brief: b, slice }))
  assert.match(start(2).out, /wait until slice 1/)
  const id = start(1).out.match(/^Job (\S+)/)[1]
  assert.match(r.job(['close', id, 'released']).out, /not tested yet/)
  r.put('src.txt', 'good'); r.job(['verify', id])
  r.job(['handoff', id], JSON.stringify({ summary: 's', criteria: [{ n: 1, how: 'a', evidence: 'b' }] }))
  r.job(['test', id]); r.job(['result', id], tested(['pass']))
  assert.match(r.plan(['status']).out, /OWNER, to decide on the release/)
  assert.match(r.plan(['status']).out, /waiting for the release of slice 1/)
  const board = () => JSON.parse(r.plan(['board']).out).briefs[0].slices
  assert.equal(board()[0].job, id)
  assert.deepEqual(board()[1].waitingFor, [1])
  assert.equal(r.job(['close', id, 'released']).code, 0)
  assert.match(r.plan(['status']).out, /Slice 2 "Part 2": can start/)
  assert.deepEqual(board()[1].waitingFor, [])
  r.run('git', ['add', '-A']); r.run('git', ['commit', '-qm', 'x']); r.run('git', ['switch', '-q', 'main'])
  assert.equal(start(2).code, 0)
})

test('a cancelled job frees its slice', (t) => {
  const r = repo(t), b = briefed(r)
  const start = () => r.job(['new'], JSON.stringify({ brief: b, slice: 1 }))
  const id = start().out.match(/^Job (\S+)/)[1]
  r.job(['close', id, 'cancelled']); r.run('git', ['switch', '-q', 'main'])
  assert.equal(start().code, 0)
})

test('status says so when there is nothing yet', (t) => {
  assert.match(repo(t).plan(['status']).out, /Nothing recorded yet/)
})

const step = (environment, action = 'deploy') => ({ environment, who: 'owner', action, check: 'it works' })
const deployment = (steps, rollback = ['go back']) => JSON.stringify({ steps, rollback })

test('a deployment plan needs every environment in order, each migration and a way back', (t) => {
  const r = repo(t), id = r.open()
  r.put('src.txt', 'good'); r.put('migrations/0002_more.sql', '-- two')
  r.job(['verify', id]); r.job(['handoff', id], report)
  assert.match(r.ops(['facts', id]).out, /not ready_for_release/)
  r.job(['test', id]); r.job(['result', id], tested(['pass', 'not_tested']))
  assert.match(r.ops(['facts', id]).out, /passed_with_gaps[\s\S]*2\. docs[\s\S]*0002_more\.sql/)
  const m = 'apply 0002_more.sql'
  assert.match(r.ops(['deploy', id], deployment([step('production', m)])).out, /no step for staging/)
  assert.match(r.ops(['deploy', id], deployment([step('production', m), step('staging', m)])).out, /goes back to staging/)
  assert.match(r.ops(['deploy', id], deployment([step('staging', m), step('production')])).out, /No production step names/)
  assert.match(r.ops(['deploy', id], deployment([step('staging', m), step('production', m)], [])).out, /way back/)
  assert.equal(r.ops(['deploy', id], deployment([step('staging', m), step('production', m)])).code, 0)
  assert.match(readFileSync(join(r.home, `records/jobs/${id}/3-operations.md`), 'utf8'), /Nothing has been deployed/)
})

test('a page that cannot be reached is not reported as down', (t) => {
  const v = repo(t).ops(['live', 'demo', 'staging'])
  assert.equal(v.code, 2)
  assert.match(v.out, /NOT CHECKED staging/)
  assert.match(v.out, /0 FAIL/)
})

test('open incidents show in the status until they are resolved', (t) => {
  const r = repo(t)
  const id = r.ops(['incident'], JSON.stringify({ product: 'demo', environment: 'production', title: 'Login fails', severity: 'high', since: '9:00', observed: 'x', impact: 'y', containment: 'z' })).out.match(/^Incident (\S+)/)[1]
  const incidents = (name) => JSON.parse(r.plan(['board', name]).out).incidents
  assert.deepEqual(incidents('other'), [])
  assert.equal(incidents('demo')[0].id, id)
  assert.match(r.plan(['status']).out, /OPEN INCIDENT .*Login fails/)
  assert.match(r.ops(['resolve', id], '{"cause":"a"}').out, /"fix" is missing/)
  assert.equal(r.ops(['resolve', id], '{"cause":"a","fix":"b","prevention":"c"}').code, 0)
  assert.deepEqual(incidents('demo'), [])
  assert.match(r.plan(['status']).out, /Nothing recorded yet/)
})

// Two sessions: separate clones of the company and the product, sharing only the remotes.
function sessions(t) {
  const r = repo(t)
  const top = join(r.home, '..')
  const git = (cwd, ...args) => spawnSync('git', args, { cwd, encoding: 'utf8' })
  git(top, 'clone', '-q', '--bare', r.dir, 'product.git')
  rmSync(join(r.home, 'products'), { recursive: true })
  writeFileSync(join(r.home, '.gitignore'), 'products/\nrecords/\n')
  const cfg = JSON.parse(readFileSync(join(r.home, '.claude/company/config.json')))
  cfg.products.demo.repo = join(top, 'product.git')
  writeFileSync(join(r.home, '.claude/company/config.json'), JSON.stringify(cfg))
  git(r.home, 'init', '-qb', 'main'); git(r.home, 'add', '-A')
  git(r.home, '-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '-qm', 'company')
  git(top, 'clone', '-q', '--bare', 'sg', 'company.git')
  return ['one', 'two'].map((name) => {
    const home = join(top, name)
    git(top, 'clone', '-q', 'company.git', name)
    const call = (file) => (args, input) => {
      const x = spawnSync('node', [`.claude/company/${file}.mjs`, ...args], { cwd: home, input, encoding: 'utf8' })
      return { code: x.status, out: x.stdout + x.stderr }
    }
    const job = call('job')
    assert.match(job(['setup', 'demo']).out, /Ready: demo/)
    const product = join(home, 'products/demo')
    return { home, job, plan: call('plan'), put: (p, s) => writeFileSync(join(product, p), s), read: (p) => readFileSync(join(product, p), 'utf8'), index: () => JSON.parse(readFileSync(join(home, 'records/index.json'))) }
  })
}

test('another session continues a job where the first one left it', (t) => {
  const [one, two] = sessions(t)
  const id = one.job(['new'], scope).out.match(/^Job (\S+)/)[1]
  one.put('src.txt', 'good'); one.put('new.bin', '\0binary')
  assert.equal(one.job(['verify', id]).code, 0)
  const done = one.job(['handoff', id], report)
  assert.equal(done.code, 0); assert.doesNotMatch(done.out, /NOT SHARED/)
  assert.match(two.job(['resume', id]).out, /Ready: .*ready_for_test/)
  assert.equal(two.read('src.txt'), 'good'); assert.equal(two.read('new.bin'), '\0binary')
  assert.equal(two.job(['test', id]).code, 0)
  two.put('tests/tess.mjs', '1')
  assert.equal(two.job(['result', id], tested(['fail', 'pass'], [defect('major')])).code, 0)
  assert.match(one.job(['resume', id]).out, /Ready: .*in_development/)
  assert.equal(one.read('tests/tess.mjs'), '1')
  assert.equal(one.index().jobs[0].tests[0].verdict, 'failed')
  one.put('src.txt', 'good, not recorded yet')
  assert.match(one.job(['resume', id]).out, /not in the record/)
  assert.equal(one.read('src.txt'), 'good, not recorded yet')
})

test('two sessions can record at the same time', (t) => {
  const [one, two] = sessions(t)
  one.plan(['brief'], brief({ title: 'First' })); two.plan(['status'])
  // Session two works from a state that session one then moves on from.
  const a = one.plan(['brief'], brief({ title: 'Second' })), b = two.plan(['brief'], brief({ title: 'Third' }))
  assert.doesNotMatch(a.out + b.out, /NOT SHARED/)
  one.plan(['status'])
  assert.deepEqual(one.index().briefs.map((x) => x.title).sort(), ['First', 'Second', 'Third'])
})

test('work that is not in the record is never overwritten by resume', (t) => {
  const [one, two] = sessions(t)
  const id = one.job(['new'], scope).out.match(/^Job (\S+)/)[1]
  two.put('src.txt', 'mine')
  assert.match(two.job(['resume', id]).out, /not in the record/)
  assert.equal(two.read('src.txt'), 'mine')
})

test('a missing connection does not lose the record', (t) => {
  const [one] = sessions(t)
  spawnSync('git', ['remote', 'set-url', 'origin', '/nowhere'], { cwd: one.home })
  const r = one.plan(['brief'], brief())
  assert.equal(r.code, 0); assert.match(r.out, /NOT SHARED/)
  assert.equal(one.index().briefs.length, 1)
})

test('Charlie scopes the board to a product and omits raw job content', (t) => {
  const r = repo(t)
  const board = (name) => JSON.parse(r.plan(['board', name]).out)
  const empty = { jobs: [], briefs: [], incidents: [] }
  assert.deepEqual(board('demo'), empty)
  const id = r.open()
  assert.deepEqual(board('other'), empty)
  assert.equal(r.plan(['board', 'unknown']).code, 1)
  assert.equal(r.plan(['board', 'demo', 'other']).code, 1)
  const [job] = board('demo').jobs
  assert.equal(job.id, id)
  assert.equal(job.status, 'in_development')
  assert.match(job.next, /Max/)
  for (const key of ['log', 'rounds', 'criteria', 'goal']) assert.equal(Object.hasOwn(job, key), false)
})

test('a request to Dom can be followed from start to saved brief', (t) => {
  const r = repo(t)
  const index = () => JSON.parse(readFileSync(join(r.home, 'records/index.json'))).activity[0]
  assert.equal(r.progress(['start', 'brief', 'demo', 'k3f9x2'], '{"title":"Idea"}').code, 0)
  assert.deepEqual([index().agent, index().status], ['dom', 'working'])
  const id0 = process.env.CLAUDE_CODE_REMOTE_SESSION_ID
  assert.equal(index().session, id0 ? `https://claude.ai/code/${id0.replace('cse_', 'session_')}` : null)
  r.progress(['step', 'k3f9x2', 'you'])
  assert.equal(index().status, 'you')
  assert.match(r.progress(['step', 'k3f9x2', 'done', 'nope']).out, /not saved yet/)
  const id = briefed(r)
  assert.equal(r.progress(['step', 'k3f9x2', 'done', id]).code, 0)
  assert.deepEqual([index().status, index().result, index().steps.length], ['done', id, 3])
  assert.match(r.progress(['step', 'k3f9x2', 'working']).out, /already done/)
})

test('progress codes and kinds are checked', (t) => {
  const r = repo(t)
  assert.match(r.progress(['start', 'brief', 'demo', '../../x'], '{"title":"a"}').out, /small letters/)
  assert.match(r.progress(['start', 'cook', 'demo'], '{"title":"a"}').out, /brief, plan or report/)
  assert.match(r.progress(['start', 'report', 'all'], '{"title":"a"}').out, /^Progress [a-f0-9]{8}/)
  assert.match(r.progress(['step', 'zzzz', 'done']).out, /No progress/)
})

test('the private page is never built inside this public repository', () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('../page.mjs', import.meta.url)), fileURLToPath(new URL('../../../docs/x', import.meta.url)), 'chartwright'], { encoding: 'utf8' })
  assert.equal(r.status, 2)
})

test('Charlie publishes ceremony progress without private session or report content', (t) => {
  const r = repo(t)
  const progress = () => JSON.parse(readFileSync(join(r.home, 'records/index.json'))).activity[0]
  assert.equal(r.progress(['start','ceremony','all','abc123'], '{"mode":"bad"}').code, 1)
  assert.equal(r.progress(['start','ceremony','all','abc123'], '{"mode":"train","title":"secret"}').code, 0)
  assert.deepEqual([progress().agent, progress().status, progress().title], ['charlie','working','Release train review'])
  assert.equal(progress().session, undefined)
  assert.equal(r.progress(['step','abc123','done']).code, 0)
  assert.equal(progress().status, 'done')
})
