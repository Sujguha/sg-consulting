#!/usr/bin/env node
// What Dom and Sam need to work on a page: their instructions and a copy of the product's text files.
//   node .claude/company/page.mjs --service PRODUCT [BRANCH] [NOTE]   for the own service (service/private/, ignored by git)
//   node .claude/company/page.mjs FOLDER PRODUCT [BRANCH] [NOTE]      the whole page, as a private Claude artifact
// The copy can be private: never commit it.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { company, product } from './products.mjs'

const [target, name, branch = 'main', extra = ''] = process.argv.slice(2)
const service = target === '--service'
const p = product(name)
const out = service ? join(company, 'service', 'private') : target && resolve(target)
if (!out || !p || (!p.root && !service)) { console.error('Usage: page.mjs FOLDER|--service PRODUCT [BRANCH] [NOTE]. The product must be checked out.'); process.exit(2) }
if (!service && !relative(company, out).startsWith('..')) { console.error('Choose a folder outside this repository: the product copy must not end up in it.'); process.exit(2) }

const files = {}
let size = 0, note = 'You cannot read the product\'s files here. Say so, and mark what you believe about the product as an assumption.'
if (p.root) {
  const git = (...a) => execFileSync('git', ['-C', p.root, ...a], { encoding: 'utf8', maxBuffer: 1 << 27 }).trim()
  const ref = service ? 'HEAD' : `origin/${branch}`
  for (const f of git('ls-tree', '-r', '--name-only', ref).split('\n')) {
    if (!/\.(md|html|js|mjs|css|jsonc|sql|ya?ml)$/.test(f) || /(^|\/)(vendor|samples|fixtures|node_modules|fonts)\//.test(f) || /(^|\/)(\.env|\.dev\.vars|package-lock)/.test(f)) continue
    const text = git('show', `${ref}:${f}`)
    if (text.length > 250000) continue
    files[f] = text
    size += text.length
  }
  note = `You can read a copy of the product's files, taken from the branch ${branch}, last changed ${git('log', '-1', '--format=%cs', ref)}.${branch === 'main' ? '' : ' It can contain work that is not live yet; the changelog says what.'}${extra && ` ${extra}`}`
}
const role = (a) => readFileSync(join(company, '.claude', 'agents', `${a}.md`), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '').trim()
const knowledge = JSON.stringify({ agents: { dom: role('dom'), sam: role('sam') }, product: { name, note, files } })

mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'knowledge.json'), knowledge)
if (!service) {
  cpSync(join(company, 'docs'), out, { recursive: true, filter: (f) => !f.endsWith('.nojekyll') })
  const index = join(out, 'index.html')
  writeFileSync(index, readFileSync(index, 'utf8').replace(/<script>window\.SERVICE=.*?<\/script>/, '<script>window.LIVE=true</script>').replace(/\?v=\d+"/g, '"'))
}
console.log(`Built: ${Object.keys(files).length} files of ${name}, ${Math.round(size / 1000)} KB.`)
