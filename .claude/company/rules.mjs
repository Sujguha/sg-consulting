// Pure rules shared by the guard (before an action) and the job check (after the work).
import { posix } from 'node:path'

export const under = (path, rule) =>
  rule.endsWith('/') ? path === rule.slice(0, -1) || path.startsWith(rule)
    : path === rule || path.startsWith(rule + '.') // ".env" also covers ".env.local"

/** Why a change to this repository path is not allowed, or null. status: A(dded), M(odified), D(eleted)... */
export function pathProblem(path, status, config) {
  const p = posix.normalize(path)
  if (p.startsWith('../') || p === '..' || posix.isAbsolute(p)) return `${path} is outside the repository`
  const rule = config.protected.find((r) => under(p, r))
  if (rule) return `${p} is protected (${rule})`
  const add = config.addOnly.find((r) => under(p, r))
  if (add && status !== 'A') return `${p} already exists and ${add} is add-only`
  return null
}

const COMMANDS = [
  [/\bgit\b(?:\s+-{1,2}[\w-]+(?:[= ]\S+)?)*?\s+(push|commit|merge|rebase|reset|clean|stash|checkout|switch|restore|branch|tag|config|remote|cherry-pick|revert|am|apply|update-ref|worktree)\b/, 'agents only read with git; branches, commits and pushes happen later'],
  [/\bwrangler(?:@\S+)?(?=\s|$)(?!.*--dry-run)/, 'Cloudflare commands are for operations (a deploy with --dry-run is fine)'],
  [/\bnpm\s+(?:run\s+)?(?:run-script\s+)?(deploy|db:migrate)\S*/, 'deployments and database changes are for operations'],
  [/\b(npm|yarn|pnpm)\s+(publish|login|token)\b/, 'publishing is not part of this job'],
  [/(^|[\s;&|(])gh\s/, 'GitHub actions are done by the coordinator after the owner agrees'],
  [/\brm\s+-\w*[rf]\w*\s+(\/(?!tmp\/\w)|~|\.\s*$|\.\/?\s|\.\.)/, 'this would delete far more than the job needs'],
  [/job\.mjs/, 'only the coordinator updates the job record'],
]
const JOB_RECORD = /(^|\/)(jobs|plans|incidents)\/\d{4}-\d\d-\d\d-/
const WRITES = /(>|\btee\b|\bsed\b.*\s-\w*i|\b(rm|mv|cp|touch|chmod|ln|truncate|install)\b)/

/** Why a shell command is not allowed, or null. Catches mistakes; it is not a sandbox. */
export function commandProblem(command, config) {
  for (const part of command.split(/&&|\|\||;|\n/)) {
    for (const [pattern, why] of COMMANDS) if (pattern.test(part)) return why
    if (!WRITES.test(part.replace(/\d?>&\d|\d?>\s*\/dev\/null/g, ''))) continue
    const words = part.split(/[\s"'=<>|()]+/).filter(Boolean)
    // Paths may be absolute or start at another folder, so look for the rule at any depth.
    const hit = words.find((w) => {
      const p = posix.normalize(w).split('/')
      return JOB_RECORD.test(w) || p.some((_, i) => config.protected.some((r) => under(p.slice(i).join('/'), r)))
    })
    if (hit) return `${hit} is protected`
  }
  return null
}
