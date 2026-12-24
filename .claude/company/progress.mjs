// Live progress of a request to Dom, Sam or Charlie, so the owner can follow it in the control room.
//   node .claude/company/progress.mjs start KIND PRODUCT [CODE] < {"title":"..."} | step CODE STATE [RESULT ID]
// KIND: brief (Dom), plan or report (Sam), ceremony (Charlie). STATE: working, you, done, stopped.
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { input, now, stop, text } from './io.mjs'
import { product, records } from './products.mjs'
import { open, publish } from './records.mjs'

const AGENT = { brief: 'dom', plan: 'sam', report: 'sam', ceremony: 'charlie' }
const folder = join(records, 'activity')
const file = (code) => join(folder, /^[a-z0-9]{4,12}$/.test(code ?? '') ? `${code}.json` : stop('A progress code has 4 to 12 small letters and digits.'))
const write = (a) => (mkdirSync(folder, { recursive: true }), writeFileSync(file(a.code), JSON.stringify(a, null, 2) + '\n'))

const commands = {
  start(kind, name, code = randomBytes(4).toString('hex')) {
    if (!Object.hasOwn(AGENT, kind ?? '')) stop('Say brief, plan or report, or ceremony.')
    if (name !== 'all' && !product(name)) stop(`Unknown product "${name}".`)
    if (existsSync(file(code))) return console.log(`Progress ${code} (already started)`)
    // The link opens only for the person who owns the session.
    const id = process.env.CLAUDE_CODE_REMOTE_SESSION_ID?.replace(/^cse_/, 'session_')
    const session = /^[\w-]{8,80}$/.test(id ?? '') ? `https://claude.ai/code/${id}` : null
    if (kind === 'ceremony') {
      const mode = input().mode
      if (!['standup', 'retro', 'train'].includes(mode)) stop('Choose standup, retro or train.')
      const title = { standup: 'Daily standup', retro: 'Retrospective', train: 'Release train review' }[mode]
      write({ code, kind, agent: AGENT[kind], product: name, title, status: 'working', steps: [{ at: now(), status: 'working' }] })
    } else write({ code, kind, agent: AGENT[kind], product: name, title: text(input().title, 'title').slice(0, 90), session, status: 'working', result: null, steps: [{ at: now(), status: 'working' }] })
    console.log(`Progress ${code}`)
  },

  step(code, status, result) {
    if (!existsSync(file(code))) stop(`No progress "${code}". Start it first.`)
    if (!['working', 'you', 'done', 'stopped'].includes(status)) stop('Say working, you, done or stopped.')
    const a = JSON.parse(readFileSync(file(code), 'utf8'))
    if (['done', 'stopped'].includes(a.status)) stop(`This request is already ${a.status}.`)
    if (status === 'done' && ['brief', 'plan'].includes(a.kind)) {
      const saved = join(records, 'plans', /^[a-z0-9-]+$/.test(result ?? '') ? result : stop('Give the id of the saved brief.'), a.kind === 'brief' ? 'brief.json' : 'plan.json')
      if (!existsSync(saved)) stop(`The ${a.kind} is not saved yet.`)
      a.result = result
    }
    a.status = status
    a.steps.push({ at: now(), status })
    write(a)
    console.log(`Progress ${code}: ${status}`)
  },
}

const [command, ...args] = process.argv.slice(2)
if (!Object.hasOwn(commands, command ?? '')) stop('Use: start KIND PRODUCT [CODE] | step CODE STATE [RESULT ID]')
open()
commands[command](...args)
publish(`progress ${args[0] ?? ''}`.trim())
