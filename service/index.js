// The control room's own service on Cloudflare. It lets Dom and Sam work on the public page:
// it holds the Anthropic key, checks the owner's access code and keeps the conversations.
// It answers nothing without the code, except "are you there?".
import { DurableObject } from 'cloudflare:workers'

const MAX_ASK = 1_500_000, MAX_SAVE = 1_000_000
const ID = /^[a-z0-9]{6}$/

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS requests(id TEXT PRIMARY KEY, body TEXT NOT NULL, at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS counts(name TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL)')
  }
  list() { return this.ctx.storage.sql.exec('SELECT body FROM requests ORDER BY at DESC LIMIT 200').toArray().map((r) => JSON.parse(r.body)) }
  save(id, body, at) { this.ctx.storage.sql.exec('INSERT INTO requests VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body, at=excluded.at WHERE excluded.at >= requests.at', id, body, at) }
  /** Counts up and says whether the limit still holds. With add 0 it only looks. */
  count(name, limit, seconds, add = 1) {
    const now = Date.now(), sql = this.ctx.storage.sql
    sql.exec('DELETE FROM counts WHERE until < ?', now)
    const n = (sql.exec('SELECT n FROM counts WHERE name=?', name).toArray()[0]?.n ?? 0) + add
    if (add) sql.exec('INSERT INTO counts VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET n=excluded.n', name, n, now + seconds * 1000)
    return add ? n <= limit : n < limit
  }
}

const same = async (a, b) => {
  const [x, y] = await Promise.all([a, b].map((s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
  return crypto.subtle.timingSafeEqual(x, y)
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin')
    const allowed = origin === env.PAGE_ORIGIN
    const head = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Origin', ...(allowed && { 'Access-Control-Allow-Origin': origin }) }
    const json = (body, status = 200) => Response.json(body, { status, headers: head })
    const no = (status, code) => json({ code }, status)

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...head, 'Access-Control-Allow-Methods': 'GET, POST, PUT', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' } })
    if (origin && !allowed) return no(403, 'wrong_page')
    if (url.pathname === '/health') return json({ ok: true })

    const store = env.STORE.get(env.STORE.idFromName('room'))
    if ((env.ROOM_CODE ?? '').length < 16 || !env.ANTHROPIC_API_KEY) return no(503, 'not_set_up')
    const from = `wrong:${request.headers.get('CF-Connecting-IP') ?? 'unknown'}`
    if (!(await store.count(from, 10, 900, 0))) return no(429, 'too_many_tries')
    const given = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? ''
    if (!(await same(given, env.ROOM_CODE))) {
      if (given) await store.count(from, 10, 900)
      return no(401, 'locked')
    }

    if (request.method === 'GET' && url.pathname === '/knowledge') {
      const r = await env.ASSETS.fetch(new URL('/knowledge.json', url))
      return new Response(r.body, { status: r.status, headers: { ...head, 'Content-Type': 'application/json' } })
    }
    if (request.method === 'GET' && url.pathname === '/requests') return json(await store.list())

    const read = async (max) => {
      const text = await request.text()
      if (text.length > max) return null
      try { const v = JSON.parse(text); return v && typeof v === 'object' ? { v, text } : null } catch { return null }
    }
    const id = url.pathname.match(/^\/requests\/(.+)$/)?.[1]
    if (request.method === 'PUT' && id) {
      const b = await read(MAX_SAVE)
      if (!ID.test(id) || b?.v.code !== id || typeof b.v.updatedAt !== 'string') return no(400, 'bad_request')
      await store.save(id, b.text, b.v.updatedAt)
      return json({ ok: true })
    }

    if (request.method === 'POST' && url.pathname === '/ask') {
      const b = await read(MAX_ASK)
      if (!Array.isArray(b?.v.messages) || !b.v.messages.length) return no(400, 'bad_request')
      if (!(await store.count(`day:${new Date().toISOString().slice(0, 10)}`, Number(env.CALLS_PER_DAY), 172800))) return no(429, 'daily_limit')
      // What was sent before is read from the cache, which costs a fraction.
      const messages = b.v.messages.map((m) => ({ role: m.role, content: typeof m.content === 'string' ? [{ type: 'text', text: m.content }] : m.content }))
      const end = messages.at(-1).content?.at?.(-1)
      if (end && typeof end === 'object') end.cache_control = { type: 'ephemeral' }
      const r = await fetch(`${env.API ?? 'https://api.anthropic.com'}/v1/messages`, {
        method: 'POST', signal: request.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model: env.MODEL, max_tokens: 16000, stream: true, messages, ...(Array.isArray(b.v.tools) && b.v.tools.length && { tools: b.v.tools }) }),
      })
      if (!r.ok) {
        const text = await r.text()
        console.error('Anthropic', r.status, text.slice(0, 500))
        return no(502, r.status === 401 || r.status === 403 ? 'key' : /credit balance/i.test(text) ? 'credit' : r.status === 429 ? 'rate_limited' : r.status === 529 ? 'overloaded' : 'failed')
      }
      return new Response(r.body, { headers: { ...head, 'Content-Type': 'text/event-stream' } })
    }
    return no(404, 'not_found')
  },
}
