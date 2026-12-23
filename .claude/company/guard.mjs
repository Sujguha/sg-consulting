// PreToolUse hook. Max (developer) may change files only in a product with an approved job, Tess
// (tester) only the test folders of a product she is testing. Both are stopped before they touch
// protected files or run commands that belong to another role. Every other session and agent passes through untouched.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

const refuse = (why) => {
  console.error(`Blocked for ${role?.name ?? 'this agent'}: ${why}. If the job needs this, stop and report it.`)
  process.exit(2)
}

// Follow links in the part of the path that exists, so a link cannot lead around the rules.
function real(path) {
  const tail = []
  while (!existsSync(path)) {
    tail.unshift(basename(path))
    path = dirname(path)
  }
  return join(realpathSync(path), ...tail)
}

const ROLES = {
  max: { name: 'Max', states: ['in_development', 'verified'], where: 'a product with an approved job' },
  tess: { name: 'Tess', states: ['in_test'], testsOnly: true, where: 'the test folder of a product in testing' },
}
let role
let guarded = true // until we know who is asking, fail closed
try {
  const event = JSON.parse(readFileSync(0, 'utf8'))
  role = Object.hasOwn(ROLES, event.agent_type ?? '') ? ROLES[event.agent_type] : null
  guarded = !!role
  if (guarded) {
    const { pathProblem, commandProblem, under } = await import('./rules.mjs')
    const { company, config, openProducts } = await import('./products.mjs')
    const input = event.tool_input ?? {}
    const open = openProducts(role.states)
    let why
    if (event.tool_name === 'Bash') {
      const all = [...config.protected, ...open.flatMap((p) => p.protected)]
      why = commandProblem(String(input.command ?? ''), { protected: all })
    } else {
      const file = resolve(event.cwd ?? company, String(input.file_path ?? input.notebook_path ?? ''))
      const target = real(file)
      const p = open.find((x) => target.startsWith(x.root + sep))
      const path = p && relative(p.root, target).split(sep).join('/')
      const allowed = p && (!role.testsOnly || p.tests.some((t) => under(path, t)))
      why = allowed ? pathProblem(path, existsSync(file) ? 'M' : 'A', p) : `${file} is not in ${role.where}`
    }
    if (why) refuse(why)
  }
} catch (error) {
  if (guarded) refuse(`the safety check could not run (${error.message})`)
}
