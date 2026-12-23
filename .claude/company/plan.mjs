// Product briefs, approved by the owner. Jobs take their scope from here.
//   node .claude/company/plan.mjs brief < brief.json | show ID
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { bullets, checkId, input, list, newId, now, stop, text } from './io.mjs'
import { company, product } from './products.mjs'

export const plans = join(company, 'plans')
export function loadBrief(id) {
  const file = join(plans, checkId(id), 'brief.json')
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : stop(`No brief "${id}".`)
}
export const sliceOf = (brief, n) => brief.slices.find((s) => s.n === n) ?? stop(`Brief ${brief.id} has no slice ${n}.`)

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
    console.log(`Brief ${brief.id}\nFile plans/${brief.id}/brief.md\nSlices ${slices.length}`)
  },

  show(id) {
    console.log(JSON.stringify(loadBrief(id), null, 2))
  },
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, ...args] = process.argv.slice(2)
  if (!Object.hasOwn(commands, command ?? '')) stop(`Use: ${Object.keys(commands).join(' | ')}`)
  commands[command](...args)
}
