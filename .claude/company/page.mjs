#!/usr/bin/env node
// Builds the private control room, where Dom and Sam work on the page itself:
//   node .claude/company/page.mjs FOLDER PRODUCT [BRANCH] [NOTE]
// FOLDER receives the page plus a copy of the product's text files. That copy can be private: never commit it.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { company, product } from './products.mjs'

const [folder, name, branch = 'main', extra = ''] = process.argv.slice(2)
const p = product(name)
const out = folder && resolve(folder)
if (!out || !p?.root) { console.error('Usage: page.mjs FOLDER PRODUCT [BRANCH] [NOTE]. The product must be checked out.'); process.exit(2) }
if (!relative(company, out).startsWith('..')) { console.error('Choose a folder outside this repository: the product copy must not end up in it.'); process.exit(2) }

const git = (...a) => execFileSync('git', ['-C', p.root, ...a], { encoding: 'utf8', maxBuffer: 1 << 27 }).trim()
const ref = `origin/${branch}`
const files = {}
let size = 0
for (const f of git('ls-tree', '-r', '--name-only', ref).split('\n')) {
  if (!/\.(md|html|js|mjs|css|jsonc|sql|ya?ml)$/.test(f) || /(^|\/)(vendor|samples|fixtures|node_modules|fonts)\//.test(f) || /(^|\/)(\.env|\.dev\.vars|package-lock)/.test(f)) continue
  const text = git('show', `${ref}:${f}`)
  if (text.length > 250000) continue
  files[f] = text
  size += text.length
}
const role = (a) => readFileSync(join(company, '.claude', 'agents', `${a}.md`), 'utf8').replace(/^---\n[\s\S]*?\n---\n/, '').trim()

mkdirSync(out, { recursive: true })
cpSync(join(company, 'docs'), out, { recursive: true, filter: (f) => !f.endsWith('.nojekyll') })
const index = join(out, 'index.html')
writeFileSync(index, readFileSync(index, 'utf8').replace('<script src="crew.js">', '<script>window.LIVE=true</script>\n<script src="crew.js">'))
writeFileSync(join(out, 'agents.json'), JSON.stringify({ dom: role('dom'), sam: role('sam') }))
writeFileSync(join(out, 'product.json'), JSON.stringify({ name, at: git('log', '-1', '--format=%cs', ref), note: `You can read a copy of the product's files, taken from the branch ${branch}, last changed ${git('log', '-1', '--format=%cs', ref)}.${extra && ` ${extra}`}`, files }))
console.log(`Built in ${out}: ${Object.keys(files).length} files of ${name}, ${Math.round(size / 1000)} KB.`)
