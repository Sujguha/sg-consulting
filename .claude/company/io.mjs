// Small helpers for the record commands.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const now = () => new Date().toISOString()
export const stop = (message) => {
  console.error(message)
  process.exit(1)
}
export const input = () => {
  try {
    return JSON.parse(readFileSync(0, 'utf8'))
  } catch (e) {
    stop(`The input is not valid JSON: ${e.message}`)
  }
}
export const text = (v, name) => (typeof v === 'string' && v.trim() ? v.trim() : stop(`"${name}" is missing.`))
export const list = (v, name) =>
  v === undefined ? [] : Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.map((x) => x.trim()).filter(Boolean) : stop(`"${name}" must be a list of texts.`)
export const bullets = (items) => (items.length ? items.map((i) => `- ${i}`).join('\n') : '- None reported')
export const checkId = (id) => (/^[a-z0-9-]+$/.test(id ?? '') ? id : stop('Give the id, for example 2026-12-23-pdf-export.'))

/** A readable id that is still free in this folder. */
export function newId(title, folder) {
  const slug = title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40).replace(/-$/, '')
  const first = `${now().slice(0, 10)}-${slug || 'job'}`
  let id = first
  for (let n = 2; existsSync(join(folder, id)); n++) id = `${first}-${n}`
  return id
}
