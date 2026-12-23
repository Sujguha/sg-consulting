// Which products the company works on, where they are checked out, and which have an open job.
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
export const company = realpathSync(join(here, '..', '..'))
export const records = join(company, 'records')
export const jobs = join(records, 'jobs')
export const config = JSON.parse(readFileSync(join(here, 'config.json'), 'utf8'))

/** products/<name> in this folder, or a checkout next to it (as when Claude Code opens both repositories). */
export function locate(name) {
  const inside = join(company, 'products', name)
  if (existsSync(join(inside, '.git'))) return realpathSync(inside)
  const folder = config.products[name].repo.split('/').at(-1).toLowerCase()
  const beside = dirname(company)
  const hit = readdirSync(beside).find((d) => d.toLowerCase() === folder && existsSync(join(beside, d, '.git')))
  return hit ? realpathSync(join(beside, hit)) : null
}

export function product(name) {
  if (!Object.hasOwn(config.products, name ?? '')) return null
  const p = config.products[name]
  return { protectedBranches: ['main', 'master'], checks: [], addOnly: [], tests: [], flag: {}, ...p,
    name, root: locate(name), protected: [...config.protected, ...(p.protected ?? [])] }
}

/** Products with a job in one of these states. */
export function openProducts(states) {
  if (!existsSync(jobs)) return []
  const names = new Set()
  for (const id of readdirSync(jobs)) {
    const file = join(jobs, id, 'job.json')
    if (!existsSync(file)) continue
    const job = JSON.parse(readFileSync(file, 'utf8'))
    if (states.includes(job.status)) names.add(job.product)
  }
  return [...names].map(product).filter((p) => p?.root)
}
