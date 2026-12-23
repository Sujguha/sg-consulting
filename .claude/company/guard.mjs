// PreToolUse hook. Lets the Developer agent change files only in a product with an approved
// job, and stops protected files and commands that belong to another role. Every other session and agent passes through untouched.
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

const refuse = (why) => {
  console.error(`Blocked for the developer: ${why}. If the job needs this, stop and report it as BLOCKED.`)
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

let developer = true // until we know who is asking, fail closed
try {
  const event = JSON.parse(readFileSync(0, 'utf8'))
  developer = event.agent_type === 'developer'
  if (developer) {
    const { pathProblem, commandProblem } = await import('./rules.mjs')
    const { company, config, openProducts } = await import('./products.mjs')
    const input = event.tool_input ?? {}
    const open = openProducts()
    let why
    if (event.tool_name === 'Bash') {
      const all = [...config.protected, ...open.flatMap((p) => p.protected)]
      why = commandProblem(String(input.command ?? ''), { protected: all })
    } else {
      const file = resolve(event.cwd ?? company, String(input.file_path ?? input.notebook_path ?? ''))
      const target = real(file)
      const p = open.find((x) => target.startsWith(x.root + sep))
      why = p
        ? pathProblem(relative(p.root, target).split(sep).join('/'), existsSync(file) ? 'M' : 'A', p)
        : `${file} is not in a product with an approved job`
    }
    if (why) refuse(why)
  }
} catch (error) {
  if (developer) refuse(`the safety check could not run (${error.message})`)
}
