// Lets Dom and Sam work on this public page through the owner's own service (service/ in this repository).
// It offers the same two things as a Claude artifact does, "sample" and "db", so live.js works with both.
window.Service = (() => {
  const URL = window.SERVICE
  const KEY = 'room-code'
  const code = { get: () => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } }, set: (v) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY) } catch { /* private window */ } } }
  let current = code.get()

  async function call(path, opts = {}) {
    const r = await fetch(URL + path, { ...opts, headers: { Authorization: `Bearer ${current}`, ...(opts.body && { 'Content-Type': 'application/json' }) } })
    if (r.ok) return r
    throw { code: (await r.json().catch(() => ({}))).code ?? 'failed' }
  }

  // Reads the answer as it arrives and calls on(event) for each part.
  async function events(body, on) {
    const reader = body.pipeThrough(new TextDecoderStream()).getReader()
    let rest = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      const parts = (rest + value).split('\n')
      rest = parts.pop()
      for (const line of parts) if (line.startsWith('data:')) on(JSON.parse(line.slice(5)))
    }
  }

  async function sample(input, { signal, onText, tools = [] } = {}) {
    const messages = input.map((m) => ({ ...m }))
    const offer = tools.map(({ name, description, inputSchema }) => ({ name, description, input_schema: inputSchema }))
    let said = ''
    const fail = (e) => ({ code: signal?.aborted ? 'aborted' : e?.code ?? 'failed', text: said })
    for (let round = 0; round < 30; round++) {
      const blocks = []
      let stop, ended
      const before = said && `${said.trimEnd()}\n\n`
      try {
        const r = await call('/ask', { method: 'POST', signal, body: JSON.stringify({ messages, tools: offer }) })
        await events(r.body, (e) => {
          if (e.type === 'error') throw { code: e.error?.type === 'overloaded_error' ? 'overloaded' : 'failed' }
          if (e.type === 'content_block_start') blocks[e.index] = { ...e.content_block, ...(e.content_block.type === 'tool_use' && { json: '' }) }
          const b = blocks[e.index], d = e.delta
          if (e.type === 'content_block_delta') {
            if (d.type === 'text_delta') { b.text += d.text; said = before + blocks.filter((x) => x?.type === 'text').map((x) => x.text).join(''); onText?.({ text: said, delta: d.text }) }
            if (d.type === 'input_json_delta') b.json += d.partial_json
            if (d.type === 'thinking_delta') b.thinking += d.thinking
            if (d.type === 'signature_delta') b.signature = (b.signature ?? '') + d.signature
          }
          if (e.type === 'message_delta') stop = d.stop_reason
          if (e.type === 'message_stop') ended = true
        })
      } catch (e) { throw fail(e) }
      if (!ended) throw fail()
      if (stop === 'refusal') throw fail({ code: 'refused' })
      if (stop !== 'tool_use') return { text: said, truncated: stop === 'max_tokens' }
      const results = []
      const content = blocks.filter((b) => b && !(b.type === 'text' && !b.text)).map(({ json, ...b }) => {
        if (b.type !== 'tool_use') return b
        let out, bad
        try { if (json) b.input = JSON.parse(json); const t = tools.find((x) => x.name === b.name); if (!t) throw Error('There is no such tool.'); out = String(t.execute(b.input)) } catch (e) { bad = true; out = e.message }
        results.push({ type: 'tool_result', tool_use_id: b.id, content: out, ...(bad && { is_error: true }) })
        return b
      })
      messages.push({ role: 'assistant', content }, { role: 'user', content: results })
    }
    throw fail()
  }

  const db = {
    doc: (path) => ({ set: (v) => call(`/${path}`, { method: 'PUT', body: JSON.stringify(v) }) }),
    collection: (path) => ({
      onSnapshot(on, bad) {
        const look = () => call(`/${path}`).then((r) => r.json()).then((list) => on({ docs: list.map((v) => ({ id: v.code, data: () => v })) }), (e) => first && bad(e)).finally(() => (first = false))
        let first = true
        look()
        setInterval(() => document.visibilityState === 'visible' && look(), 30000)
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && look())
      },
    }),
  }

  return {
    sample, db,
    knowledge: () => call('/knowledge').then((r) => r.json()),
    there: () => fetch(`${URL}/health`).then((r) => r.ok, () => false),
    hasCode: () => !!current,
    setCode: (v) => { current = v; code.set(v) },
  }
})()
