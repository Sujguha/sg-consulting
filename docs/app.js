// Control room. Reads one file from the "records" branch, shows it as a room with the crew at work,
// and builds links that open Claude Code. crew.js draws the robots.
// It changes nothing itself, except where live.js lets Dom and Sam work on the page. Everything from the records is shown as text, never as markup.
{
  const REPO = 'Sujguha/sg-consulting'
  const DATA = `https://api.github.com/repos/${REPO}/contents/index.json?ref=records`
  const NOTES = `https://github.com/${REPO}/blob/records/`
  const $ = (id) => document.getElementById(id)
  const store = {
    get: (k) => { try { return localStorage.getItem(k) } catch { return null } },
    set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch { /* private window */ } },
  }
  // h('p', {class: 'x'}, 'text', child): text stays text.
  const h = (tag, props, ...kids) => {
    const e = document.createElement(tag)
    for (const [k, v] of Object.entries(props ?? {})) if (k === 'on') e.addEventListener('click', v); else if (v != null && v !== false) e.setAttribute(k, v)
    e.append(...kids.flat().filter((x) => x != null && x !== false))
    return e
  }

  const link = (command) => `https://claude.ai/code/new?repo=${REPO}&q=${encodeURIComponent(command)}`
  const go = (label, command, quiet) => h('a', { class: `go${quiet ? ' quiet' : ''}`, href: link(command), target: '_blank', rel: 'noopener' }, label)
  const copy = (command) => h('button', { type: 'button', class: 'quiet', on: () => navigator.clipboard.writeText(command).then(() => toast('Command copied'), () => toast(command)) }, 'Copy command')
  let timer
  const toast = (t) => { $('toast').textContent = t; clearTimeout(timer); timer = setTimeout(() => ($('toast').textContent = ''), 4000) }
  const ago = (iso) => {
    const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000))
    return m < 2 ? 'just now' : m < 60 ? `${m} minutes ago` : m < 120 ? 'an hour ago' : m < 1440 ? `${Math.floor(m / 60)} hours ago` : m < 2880 ? 'yesterday' : `${Math.floor(m / 1440)} days ago`
  }

  const bot = (id, mood) => Crew.bot(id, mood)

  const proper = (p) => p[0].toUpperCase() + p.slice(1)

  // A request to Dom or Sam: the page gives it a code, so its progress can be found in the records.
  const sent = () => { try { return JSON.parse(store.get('sent')) ?? [] } catch { return [] } }
  const follow = (a, kind, command, title) => a.addEventListener('click', (e) => {
    if (e.defaultPrevented) return
    const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), (n) => 'abcdefghijkmnpqrstuvwxyz23456789'[n % 32]).join('')
    const full = `${command()} (progress code ${code})`
    a.href = link(full)
    store.set('sent', JSON.stringify([...sent(), { code, kind, title: title(), command: full, at: new Date().toISOString() }].slice(-12)))
    // Claude Code opens in its own tab or app; this page turns into the progress page.
    setTimeout(() => { $('chat').close(); location.hash = code }, 60)
  })
  // Where the page may ask Claude, Dom and Sam start right here instead.
  const begin = (kind, idea, brief) => {
    if (Live.state() === 'locked') return door(() => begin(kind, idea, brief))
    if (Live.state() !== 'ready') return toast(Live.state() === 'connecting' ? 'Still connecting, try again in a moment' : 'Dom and Sam are not connected yet')
    const product = $('product').value || data.products[0]
    if (kind === 'brief') { $('idea').value = ''; keep() }
    if (dialog.open) dialog.close()
    window.SHOW_SAMPLE = false
    location.hash = Live.start(kind, product, idea, brief)
  }
  const here = (label, quiet, on) => h('button', { type: 'button', class: quiet ? 'quiet' : null, on }, label)
  const toMax = (brief, n, label, quiet) => {
    const command = Live.forMax(brief, n)
    if (!command) return null
    const a = go(label, command, quiet)
    a.addEventListener('click', () => setTimeout(() => Live.sentToMax(brief, n), 60))
    return a
  }
  const tracked = (label, kind, command, title, quiet, brief) => { if (Live.on && (!brief || Live.has(brief))) return here(label, quiet, () => begin(kind, '', brief)); const a = go(label, command, quiet); follow(a, kind, () => command, () => title); return a }

  // Where a job stands: the stop on the track, what to say, and the next command.
  const last = (j) => j.tests.at(-1)
  const stand = (j) => {
    const planned = j.notes.includes('3-operations.md')
    switch (j.status) {
      case 'in_development': return last(j)?.verdict === 'failed'
        ? { at: 0, who: 'Max', text: `has to fix what Tess found`, go: ['Continue with Max', `/develop ${j.id}`] }
        : { at: 0, who: 'Max', text: j.round ? `is working on it, check ${j.round} did not pass` : 'is working on it', go: ['Continue with Max', `/develop ${j.id}`] }
      case 'verified': return { at: 0, who: 'Max', text: 'is done, the handoff note is missing', go: ['Finish the handoff', `/develop ${j.id}`] }
      case 'ready_for_test': return { at: 1, who: 'Tess', text: 'can start testing', go: ['Let Tess test it', `/test-job ${j.id}`] }
      case 'in_test': return { at: 1, who: 'Tess', text: 'is testing', go: ['Continue the test', `/test-job ${j.id}`] }
      case 'ready_for_release': return planned
        ? { at: 3, who: 'You', text: 'decide on the release', you: 'Otto has prepared the release. Read his steps, then decide.', go: ['Decide on the release', `/deploy-plan ${j.id}`] }
        : { at: 2, who: 'Otto', text: 'can prepare the release', go: ['Let Otto prepare it', `/deploy-plan ${j.id}`], you: last(j)?.verdict === 'passed_with_gaps' && 'Tess could not test everything. Her note says what to try by hand.' }
      case 'needs_owner': return { at: last(j)?.verdict === 'failed' ? 1 : 0, who: 'You', stuck: true, text: 'have to decide', you: 'It failed too often or touched a protected file, so the agents stopped.', go: ['Ask Sam what happened', `/team-status ${j.id}`] }
      default: return { at: 4, who: '', text: j.status }
    }
  }
  const list = (title, items, tag = 'ul') => items.length > 0 && [h('h4', null, title), h(tag, null, items.map((i) => h('li', null, i)))]
  const NOTE = { '1-developer.md': 'Max: what was built', '2-tester.md': 'Tess: test result', '3-operations.md': 'Otto: release steps' }

  const WHO = ['max', 'tess', 'otto', 'you']
  const note = (j, n) => `${NOTES}jobs/${encodeURIComponent(j.id)}/${encodeURIComponent(n)}`
  const jobRow = (j) => {
    const s = stand(j)
    const t = last(j)
    const id = WHO[s.at]
    return h('article', { class: `job${s.you ? ' yours' : ''}`, id: `job-${j.id}`, tabindex: '-1' },
      id === 'you' ? Crew.gate(true) : Crew.head(id, s.stuck ? 'worried' : 'awake'),
      h('h3', null, j.title),
      h('p', { class: 'now' }, h('b', null, s.who), ` ${s.text}. ${proper(j.product)}, last step ${ago(j.log.at(-1).at)}.`),
      s.you && h('p', null, s.you),
      h('div', { class: 'row' }, go(...s.go), copy(s.go[1])),
      h('details', { id: `d-${j.id}` }, h('summary', null, 'Details'),
        h('p', null, j.goal),
        list('Acceptance criteria', j.criteria, 'ol'),
        t && t.defects.length > 0 && [h('h4', null, 'Defects in the last test'), h('ul', null, t.defects.map((d) => h('li', { class: d.severity === 'minor' ? null : 'bad' }, `${d.title} (${d.severity})`)))],
        j.notes.length > 0 && [h('h4', null, 'Notes'), h('ul', null, j.notes.map((n) => h('li', null, h('a', { href: note(j, n), target: '_blank', rel: 'noopener' }, NOTE[n] ?? n))))],
        list('History', j.log.map((l) => `${new Date(l.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}: ${l.event}`).reverse())))
  }

  const briefRow = (b, jobs) => {
    const jobOf = (n) => jobs.find((j) => j.plan?.brief === b.id && j.plan.slice === n && j.status !== 'cancelled')
    return h('article', { class: 'brief', id: `brief-${b.id}`, tabindex: '-1' }, h('h3', null, b.title), h('p', null, b.problem),
      h('ul', { class: 'slices' }, b.slices.map((s) => {
        const job = jobOf(s.n)
        const wait = s.dependsOn.filter((d) => jobOf(d)?.status !== 'released' && !b.slices.find((x) => x.n === d)?.sentAt)
        const text = s.sentAt ? `Given to Max ${ago(s.sentAt)}, he works in Claude Code` : job ? (job.status === 'released' ? 'Released' : `${s.size ? `Size ${s.size}, with` : 'With'} ${stand(job).who.replace('You', 'you')}`) : wait.length ? `${s.size ? `Size ${s.size}. ` : ''}Waits until slice ${wait.join(' and ')} is released` : s.size ? `Size ${s.size}, can start` : 'Can start'
        return h('li', null, h('div', null, `${s.n}. ${s.title}`, h('span', null, text)), !job && !wait.length && (Live.has(b.id) ? toMax(b.id, s.n, s.sentAt ? 'Open Max again' : 'Give it to Max', true) : go('Start with Max', `/develop ${b.id} ${s.n}`, true)))
      })),
      !b.planned && b.slices.length > 1 && h('div', { class: 'row' }, tracked('Let Sam plan the order', 'plan', `/plan-work ${b.id}`, b.title, false, b.id)))
  }

  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
  const isOpen = (j) => !['released', 'cancelled'].includes(j.status)
  let data = { products: ['chartwright'], briefs: [], jobs: [], incidents: [] }

  // What each station holds and says. Only what the records show; nobody pretends to be busy.
  function stations(d) {
    const open = d.jobs.filter(isOpen).map((j) => ({ j, s: stand(j) }))
    const at = (i) => open.filter((x) => x.s.at === i)
    const pods = (list) => list.map(({ j, s }) => ({ key: j.id, title: j.title, stuck: s.stuck, target: `job-${j.id}` }))
    const unplanned = d.briefs.filter((b) => !b.planned && b.slices.length > 1)
    const jobOf = (b, n) => d.jobs.find((j) => j.plan?.brief === b.id && j.plan.slice === n && j.status !== 'cancelled')
    const ready = d.briefs.filter((b) => !unplanned.includes(b)).flatMap((b) => b.slices.filter((s) => !jobOf(b, s.n) && s.dependsOn.every((x) => jobOf(b, x)?.status === 'released'))).length
    const fix = at(0).some((x) => last(x.j)?.verdict === 'failed')
    const incidents = d.incidents.filter((x) => x.status === 'open')
    const [max, tess, otto, you] = [0, 1, 2, 3].map(at)
    const live = running(d)
    const asks = (id) => live.filter((x) => x.agent === id)
    const livePods = (id) => asks(id).map((x) => ({ key: x.code, title: x.title, code: x.code }))
    const mine = (id) => asks(id).some((x) => x.status === 'you')
    // A job in an earlier station can still need a decision, for example when it is stuck there.
    const calls = open.filter((x) => x.s.you).length + incidents.length + live.filter((x) => x.status === 'you').length
    return [
      { id: 'dom', say: mine('dom') ? 'I have questions for you.' : asks('dom').length ? 'I am working on a brief.' : 'Got an idea? I cut it into small pieces.', mood: asks('dom').length ? 'awake' : 'happy', pods: livePods('dom') },
      { id: 'sam', say: mine('sam') ? 'My plan needs your yes.' : asks('sam').length ? 'I am on it.' : unplanned.length ? `${count(unplanned.length, 'brief')} to plan.` : d.briefs.length ? 'All briefs have a plan.' : 'I plan once there is a brief.', mood: unplanned.length || asks('sam').length ? 'awake' : d.briefs.length ? 'happy' : 'sleepy', pods: [...livePods('sam'), ...unplanned.filter((b) => !asks('sam').some((x) => x.title === b.title)).map((b) => ({ key: b.id, title: b.title, target: `brief-${b.id}` }))] },
      { id: 'max', say: fix ? 'Tess found something. I fix it.' : max.length ? `${count(max.length, 'job')} on my desk.` : ready ? `${count(ready, 'piece')} ready to build.` : 'Give me something to build.', mood: max.some((x) => x.s.stuck) ? 'worried' : max.length || ready ? 'awake' : 'sleepy', pods: pods(max) },
      { id: 'tess', say: tess.length ? `${count(tess.length, 'job')} to test. I trust nothing.` : 'Nothing to test yet.', mood: tess.some((x) => x.s.stuck) ? 'worried' : tess.length ? 'awake' : 'sleepy', pods: pods(tess) },
      { id: 'otto', say: incidents.length ? `${count(incidents.length, 'open incident')}!` : otto.length ? 'I can prepare the release.' : 'Shall I check the site?', mood: incidents.length ? 'worried' : 'awake', pods: [...incidents.map((x) => ({ key: x.id, title: x.title, stuck: true, incident: x })), ...pods(otto)] },
      { id: 'you', say: calls ? `${count(calls, 'thing')} ${calls === 1 ? 'needs' : 'need'} you.` : 'Nothing for you. Enjoy the quiet.', calls, pods: pods(you) },
    ]
  }

  // Requests from the records, plus those just sent from here that nobody has picked up yet.
  const QUIET = 24 * 3600000
  const requests = (d) => {
    const known = d.activity ?? []
    return [...known, ...sent().filter((x) => !known.some((k) => k.code === x.code)).map((x) => ({ ...x, agent: x.kind === 'brief' ? 'dom' : 'sam', status: 'sent', steps: [{ at: x.at, status: 'sent' }] }))]
  }
  const running = (d) => (d.activity ?? []).filter((x) => ['working', 'you'].includes(x.status) && Date.now() - Date.parse(x.steps.at(-1).at) < QUIET)
  const WORD = { sent: 'sent', working: 'in progress', you: 'needs you', done: 'finished', stopped: 'stopped' }
  const recent = (id) => requests(data).filter((x) => x.agent === id).sort((a, b) => b.steps[0].at.localeCompare(a.steps[0].at)).slice(0, 4)

  // The progress page of one request.
  const STAGES = {
    brief: ['Picked up in Claude Code', 'Dom reads the product and writes the brief', 'You answer his questions and approve', 'The brief is saved'],
    plan: ['Picked up in Claude Code', 'Sam reads the brief and the code', 'You agree on order and risks', 'The plan is saved'],
    report: ['Picked up in Claude Code', 'Sam reads all records', 'The report is ready in Claude Code'],
  }
  const clock = (iso) => new Date(iso).toLocaleTimeString([], { timeStyle: 'short' })
  function drawFollow(d) {
    const code = location.hash.slice(1)
    const on = /^[a-z0-9]{4,12}$/.test(code)
    const was = !$('follow').hidden
    $('follow').hidden = !on
    $('home').hidden = on
    if (!on) return was && scrollTo(0, 0)
    if (Live.on && !window.SHOW_SAMPLE) {
      if (Live.draw($('follow'), code, { max: toMax })) return
      const wait = Live.state() === 'connecting'
      if (!requests(d).some((r) => r.code === code)) return void $('follow').replaceChildren(h('div', { class: 'wrap' }, h('a', { class: 'back', href: '#the-room' }, 'Back to the room'), h('h1', null, wait ? 'Opening the conversation' : 'Nothing here'), h('p', { class: 'empty' }, wait ? 'One moment.' : Live.state() === 'locked' ? 'Enter your access code to see this conversation.' : 'This conversation does not exist, or it could not be loaded.'), Live.state() === 'locked' && here('Enter the code', false, () => door())))
    }
    const x = requests(d).find((r) => r.code === code)
    const mine = sent().find((r) => r.code === code)
    const back = h('a', { class: 'back', href: '#the-room' }, 'Back to the room')
    if (!x) return void $('follow').replaceChildren(h('div', { class: 'wrap' }, back, h('h1', null, 'Nothing here yet'), h('p', { class: 'empty' }, 'This request is not in the records. It may have been sent from another device a moment ago. Refresh in a minute.')))
    const look = Crew.LOOK[x.agent]
    const stages = STAGES[x.kind]
    const end = stages.length - 1
    const at = { sent: 0, working: 1, you: 2, done: end + 1, stopped: -1 }[x.status]
    // When a stage was entered last, for example after going back to Dom with a change.
    const when = (status) => x.steps.filter((s) => s.status === status).at(-1)?.at
    const times = [x.steps[0].status === 'sent' ? null : x.steps[0].at, when('working'), x.kind === 'report' ? when('done') : when('you'), when('done')]
    const late = Date.now() - Date.parse(x.steps.at(-1).at)
    const say = { sent: late > 600000 ? 'I have not heard anything yet. Did you send the command in Claude Code?' : 'Send the command in Claude Code, then I start.', working: x.kind === 'brief' ? 'Give me a few minutes. I read before I write.' : x.kind === 'plan' ? 'I am looking for what depends on what.' : 'I am collecting the facts.',
      you: x.kind === 'brief' ? 'Your turn! I have a brief and maybe a few questions.' : 'Your turn! Please look at the order and the risks.', done: x.kind === 'report' ? 'Your report is ready.' : x.kind === 'brief' ? 'Done. The brief is saved.' : 'Done. The plan is saved.', stopped: 'We stopped this one. Nothing was saved.' }[x.status]
    const b = x.result && d.briefs.find((r) => r.id === x.result)
    const first = !was || $('follow').dataset.code !== code
    $('follow').dataset.code = code
    $('follow').replaceChildren(h('div', { class: 'wrap' }, back,
      h('div', { class: 'stage', style: `--c:${look.c}` },
        h('div', { class: `who${['working'].includes(x.status) ? ' busy' : ''}` }, h('p', { class: 'bubble' }, say), h('div', { class: 'bot' }, bot(x.agent, x.status === 'done' ? 'happy' : x.status === 'sent' || x.status === 'stopped' ? 'sleepy' : 'awake')), h('p', { class: 'plate' }, h('b', null, look.name), h('span', null, look.role))),
        h('div', { class: 'what' }, h('h1', null, x.title),
          h('ol', { class: 'steps' }, stages.map((s, i) => h('li', { class: i < at ? 'past' : i === at ? `here${x.status === 'you' ? ' you' : ''}` : null, 'aria-current': i === at ? 'step' : null }, h('b', null, s), h('span', null, i < at && times[i] ? clock(times[i]) : i === at ? (x.status === 'sent' ? 'Waiting' : `Since ${clock(x.steps.at(-1).at)}`) : '')))),
          x.status === 'stopped' && h('p', { class: 'empty' }, `Stopped at ${clock(x.steps.at(-1).at)}.`),
          ['working', 'you'].includes(x.status) && late > QUIET && h('p', { class: 'empty' }, `No news since ${ago(x.steps.at(-1).at)}. The session may have ended.`),
          h('div', { class: 'row' },
            x.status === 'sent' && mine && [go('Open Claude Code again', mine.command), copy(mine.command)],
            x.session?.startsWith('https://claude.ai/code/') && h('a', { class: `go${x.status === 'you' || x.kind === 'report' ? '' : ' quiet'}`, href: x.session, target: '_blank', rel: 'noopener' }, x.status === 'you' ? 'Answer in Claude Code' : 'Open the session'))),
      ),
      b && h('section', { class: 'result' }, h('h2', null, x.kind === 'plan' ? 'The plan' : 'The brief'), h('p', null, b.problem),
        h('ol', { class: 'pieces' }, b.slices.map((s) => h('li', null, h('h3', null, `${s.n}. ${s.title}`, s.size && h('span', { class: 'size' }, `Size ${s.size}`)), h('p', null, x.kind === 'plan' && s.reason ? s.reason : s.goal), s.dependsOn.length > 0 && h('p', null, `Starts after slice ${s.dependsOn.join(' and ')} is released.`), x.kind === 'brief' && s.criteria && h('details', { id: `c-${s.n}` }, h('summary', null, 'Acceptance criteria'), h('ol', null, s.criteria.map((c) => h('li', null, c))))))),
        x.kind === 'plan' && b.risks?.length > 0 && [h('h3', null, 'Risks'), h('ul', null, b.risks.map((r) => h('li', null, `${r.risk} (likelihood ${r.likelihood}, impact ${r.impact}). ${r.response}`)))],
        x.kind === 'plan' && b.needsOwner.length > 0 && [h('h3', null, 'Needed from you'), h('ul', null, b.needsOwner.map((n) => h('li', null, n)))],
        h('div', { class: 'row' }, !b.planned && b.slices.length > 1 ? tracked('Let Sam plan the order', 'plan', `/plan-work ${b.id}`, b.title) : go('Start the first piece with Max', `/develop ${b.id} ${b.slices[0].n}`))),
    ))
    if (first) { scrollTo(0, 0); $('follow').focus({ preventScroll: true }) }
  }

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  function drawLine(d) {
    // Jobs travel from where you last saw them to where they are now.
    let seen = {}
    try { seen = JSON.parse(store.get(window.SHOW_SAMPLE ? 'seen-sample' : 'seen')) ?? {} } catch { /* first visit */ }
    const now = {}
    const all = stations(d)
    $('line').replaceChildren(...all.map((st, i) => {
      const look = Crew.LOOK[st.id]
      const you = st.id === 'you'
      return h('li', { class: (you ? st.calls : st.pods.length) ? 'busy' : null, style: `--c:${look?.c ?? '#a797fb'}`, 'data-i': i },
        h('p', { class: 'bubble' }, st.say),
        h('button', { type: 'button', class: 'bot', 'aria-label': you ? 'See what needs you' : `Talk to ${look.name}, ${look.role.toLowerCase()}`, on: () => (you ? toYou() : chat(st.id)) }, you ? Crew.gate(st.calls > 0) : bot(st.id, st.mood)),
        h('div', { class: 'track' }, st.pods.map((p) => { now[p.key] = i; return h('button', { type: 'button', class: `pod${p.stuck ? ' stuck' : ''}`, 'data-key': p.key, on: () => (p.code ? (location.hash = p.code) : p.incident ? chat('otto') : show(p.target)) }, p.title) })),
        h('div', { class: 'plate' }, h('b', null, you ? 'You' : look.name), h('span', null, you ? 'Decide' : look.role)))
    }))
    store.set(window.SHOW_SAMPLE ? 'seen-sample' : 'seen', JSON.stringify(now))
    if (reduced.matches) return
    for (const pod of $('line').querySelectorAll('.pod')) {
      const from = seen[pod.dataset.key]
      const li = $('line').children[from]
      if (li == null || from === now[pod.dataset.key]) continue
      const a = li.querySelector('.plate').getBoundingClientRect(), b = pod.getBoundingClientRect()
      const across = matchMedia('(min-width: 861px)').matches
      pod.style.zIndex = 3
      pod.animate([{ translate: across ? `${a.left - b.left}px 0` : `0 ${a.top - b.top}px` }, { translate: '0 0' }], { duration: 1600, delay: 500, fill: 'backwards', easing: 'cubic-bezier(.5,0,.2,1)' })
    }
  }

  function show(id) {
    const e = $(id)
    if (!e) return
    document.querySelectorAll('.opened').forEach((x) => x.classList.remove('opened'))
    e.classList.add('opened')
    const more = e.querySelector('details')
    if (more) more.open = true
    e.scrollIntoView({ block: 'center', behavior: reduced.matches ? 'auto' : 'smooth' })
    e.focus({ preventScroll: true })
  }
  const toYou = () => {
    const mine = document.querySelector('.job.yours')
    const ask = running(data).find((x) => x.status === 'you')
    if (ask) location.hash = ask.code
    else if (mine) show(mine.id)
    else if (data.incidents.some((x) => x.status === 'open')) chat('otto')
    else toast('Nothing needs you right now')
  }

  // Talking to a robot: what it says and what you can ask of it.
  const SAY = {
    dom: 'Tell me what bothers people, not how to build it. I come back with a short brief and small pieces you can approve.',
    sam: 'I put the pieces in order, watch the risks and tell you what needs you today. No invented dates.',
    max: 'I build one approved job at a time, with tests. Small and clear is best.',
    tess: 'I test against what you approved, before I read what Max says about it. If I did not see it work, it did not pass.',
    otto: 'I prepare releases with a way back, and I look after the live product. I never deploy without you.',
    charlie: 'I keep the crew moving. Shall we do a quick round, look back, or check what waits for a release?',
    blue: 'I recommend go or no-go for releases. I have my own app and do not see these jobs yet.',
  }
  const dialog = $('chat')
  // A person when you talk to someone; the robot stays the fallback.
  const person = (id) => {
    if (!Crew.portrait(id)) return bot(id, 'happy')
    const img = h('img', { src: `faces/${id}.jpg`, alt: `AI-generated portrait of ${Crew.LOOK[id].name}`, width: 640, height: 640 })
    img.addEventListener('error', () => img.replaceWith(bot(id, 'happy')))
    return img
  }
  function chat(id) {
    const look = Crew.LOOK[id]
    const jobs = data.jobs.filter(isOpen).filter((j) => WHO[stand(j).at] === id)
    const ask = (labelText, holder, buttons) => {
      const box = h('textarea', { id: 'chat-text', rows: 3, maxlength: 3000, placeholder: holder })
      box.value = $('idea').value
      const links = buttons.map(([label, c, needs], i) => { if (c === 'brief' && Live.on) return [here(label, false, () => (box.value.trim() ? begin('brief', box.value.trim()) : (box.focus(), toast('Write something first')))), c]; const a = go(label, '/', i > 0); a.addEventListener('click', (e) => { if (needs && !box.value.trim()) { e.preventDefault(); box.focus(); toast('Write something first') } }); return [a, c] })
      const set = () => { for (const [a, c] of links) if (c !== 'brief') a.href = link(command(c, box.value)) }
      box.addEventListener('input', () => { $('idea').value = box.value; keep(); set() }); set()
      return [h('label', { for: 'chat-text' }, labelText), box, h('div', { class: 'row' }, links.map(([a]) => a))]
    }
    const part = {
      dom: () => ask('What is the idea?', 'People want to share a dashboard as a PDF', [['Talk to Dom', 'brief', true]]),
      max: () => ask('What should I build?', 'Show a clear message when an uploaded file is empty', [['Give it to Max', 'develop', true]]),
      otto: () => ask('What did you notice? (optional)', 'The upload has been slow since this morning', [['Check the live product', 'check-live', false]]),
      sam: () => [h('div', { class: 'row' }, tracked('Ask for a status report', 'report', '/team-status', 'Status report'), data.briefs.filter((b) => !b.planned && b.slices.length > 1).map((b) => tracked(`Plan "${b.title}"`, 'plan', `/plan-work ${b.id}`, b.title, true, b.id)))],
      charlie: () => [h('div', { class: 'row' }, go('Standup', '/charlie standup'), go('Retro', '/charlie retro', true), go('Release train', '/charlie train', true))],
      blue: () => [h('div', { class: 'row' }, h('a', { class: 'go', href: 'https://blue.sg-consulting.store/', target: '_blank', rel: 'noopener' }, 'Open Blue'))],
      tess: () => [],
    }[id]()
    $('chat-body').replaceChildren(
      h('div', { class: 'chat-top', style: `--c:${look.c}` }, person(id), h('div', null, h('h2', { id: 'chat-h' }, look.name), h('p', null, look.role), Crew.portrait(id) && h('p', { class: 'ai' }, 'AI agent, AI-generated portrait'))),
      h('div', { class: 'chat-in' }, h('p', null, SAY[id]),
        jobs.map((j) => { const s = stand(j); return h('div', { class: 'row' }, go(`${s.go[0]}: ${j.title}`, s.go[1])) }),
        id === 'tess' && !jobs.length && h('p', { class: 'empty' }, 'There is nothing to test yet. I get a job when Max hands one over.'),
        part,
        (id === 'dom' || id === 'sam') && recent(id).length > 0 && [h('h3', { class: 'latest' }, 'Latest requests'), recent(id).map((x) => h('button', { type: 'button', class: 'quiet wide', on: () => { dialog.close(); location.hash = x.code } }, `${x.title}: ${WORD[x.status]}`))],
        id === 'otto' && data.incidents.filter((x) => x.status === 'open').map((x) => h('div', { class: 'row' }, go(`Work on: ${x.title}`, `/check-live ${x.product} ${x.environment} ${x.id}`), go('Give the fix to Max', `/develop ${x.product} ${x.id}`, true))),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'quiet', on: () => dialog.close() }, 'Close'))))
    dialog.showModal()
  }
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close() })

  function render(d) {
    data = d
    const open = d.jobs.filter(isOpen).sort((a, b) => !!stand(b).you - !!stand(a).you || b.log.at(-1).at.localeCompare(a.log.at(-1).at))
    const calls = open.filter((j) => stand(j).you)
    const incidents = d.incidents.filter((x) => x.status === 'open')
    const hour = new Date().getHours()
    $('hello').textContent = hour < 12 ? 'Good morning!' : hour < 18 ? 'Good afternoon!' : 'Good evening!'
    $('briefing').textContent = incidents.length ? `${incidents.length === 1 ? `"${incidents[0].title}" is an open incident` : `There are ${incidents.length} open incidents`}. Otto is the one to talk to.`
      : calls.length ? `${calls.length === 1 ? `"${calls[0].title}" is` : `${calls.length} jobs are`} waiting for you. ${open.length > calls.length ? `The crew has ${count(open.length - calls.length, 'more job')}.` : ''}`
        : open.length ? `The crew has ${count(open.length, 'job')}. Nothing needs you right now.` : 'The crew is here and the belt is empty. What shall we build first?'
    if (!$('host').firstChild || $('host').dataset.mood !== String(incidents.length > 0)) { $('host').dataset.mood = String(incidents.length > 0); $('host').replaceChildren(Crew.host(incidents.length ? 'worried' : 'happy')) }
    const opened = new Set([...document.querySelectorAll('.lists details[open]')].map((e) => e.id))
    drawLine(d)
    const openHere = new Set([...$('follow').querySelectorAll('details[open]')].map((e) => e.id))
    drawFollow(d)
    for (const id of openHere) if ($(id)) $(id).open = true
    $('jobs').replaceChildren(...open.map(jobRow)); $('jobs-s').hidden = !open.length
    $('briefs').replaceChildren(...d.briefs.slice().reverse().map((b) => briefRow(b, d.jobs))); $('briefs-s').hidden = !d.briefs.length
    const done = d.jobs.filter((j) => !isOpen(j)).reverse()
    $('done').replaceChildren(...done.map((j) => h('p', null, `${j.title}: ${j.status} ${ago(j.log.at(-1).at)}`))); $('done-s').hidden = !done.length
    for (const id of opened) if ($(id)) $(id).open = true
    const pick = $('product').value || store.get('product')
    $('product').replaceChildren(...d.products.map((p) => h('option', { value: p }, p === 'new' ? 'Something new' : proper(p))))
    if (d.products.includes(pick)) $('product').value = pick
    $('product').hidden = $('product-l').hidden = d.products.length < 2
    ways()
  }

  // The start buttons follow what is typed.
  const command = (c, idea = $('idea').value) => `/${c} ${$('product').value || data.products[0]}${idea.trim() ? ` ${idea.trim()}` : ''}`
  const needIdea = (e) => { if (!$('idea').value.trim()) { e.preventDefault(); $('idea').focus(); toast('Write down what you want first') } }
  const links = [['brief', 'dom', 'Talk to Dom'], ['develop', 'max', 'Straight to Max']].map(([c, id, label], i) => {
    const a = c === 'brief' && Live.on ? here(label, false, () => ($('idea').value.trim() ? begin('brief', $('idea').value.trim()) : ($('idea').focus(), toast('Write down what you want first')))) : go(label, '/', i > 0)
    a.prepend(Crew.head(id))
    if (c !== 'brief') a.addEventListener('click', needIdea)
    $('ways').append(a)
    return [a, c]
  })
  const ways = () => { links[1][0].hidden = $('product').value === 'new'; for (const [a, c] of links) if (c !== 'brief') a.href = link(command(c)) }
  const keep = () => { store.set('idea', $('idea').value); ways() }
  $('idea').value = store.get('idea') ?? ''
  $('idea').addEventListener('input', keep)
  $('product').addEventListener('change', () => { store.set('product', $('product').value); ways() })
  $('form').addEventListener('submit', (e) => e.preventDefault())
  $('host').addEventListener('click', () => chat('charlie'))
  $('blue').append(Crew.head('blue'), 'Blue, release manager.')
  $('blue').addEventListener('click', () => chat('blue'))

  // The access code of the owner's service, asked once per device.
  let after
  const connect = () => Live.init(() => {
    if (!window.SHOW_SAMPLE) load(false)
    if (!$('door').open || Live.state() === 'connecting') return
    if (Live.state() === 'ready') { $('door').close(); const go = after; after = null; go?.() } else $('door-bad').textContent = Live.state() === 'locked' ? 'This code is not right.' : Live.problem() === 'too_many_tries' ? 'Too many wrong codes. Try again in 15 minutes.' : 'The service cannot be reached. Try again in a minute.'
  }, () => (shown?.jobs ?? []).map((j) => ({ id: j.id, title: j.title, product: j.product, status: j.status, tests: j.tests.map((t) => t.verdict), last: j.log.at(-1) })))
  const door = (then) => { after = then; $('door-bad').textContent = ''; $('door-code').value = ''; if (dialog.open) dialog.close(); $('door').showModal() }
  $('door-f').addEventListener('submit', (e) => { e.preventDefault(); $('door-bad').textContent = ''; Service.setCode($('door-code').value.trim()); connect() })
  $('door-no').addEventListener('click', () => $('door').close())
  $('leave').addEventListener('click', () => { Service.setCode(''); location.reload() })

  const EMPTY = data
  const say = (t) => { $('notice').textContent = t; $('notice').hidden = !t }
  let shown
  // What Dom and Sam do here, together with the jobs from the records.
  const merged = () => {
    const base = shown ?? EMPTY
    if (!Live.on) return base
    const l = Live.data([])
    return { ...base, products: [...base.products, 'new'], briefs: [...base.briefs, ...l.briefs], activity: [...(base.activity ?? []), ...l.activity] }
  }
  async function load(records = true) {
    $('sample').textContent = window.SHOW_SAMPLE ? 'Back to the real room' : 'Show a sample day'
    if (Live.on && !window.SHOW_SAMPLE) {
      const s = Live.state()
      $('state').textContent = { connecting: 'Connecting', ready: 'Dom and Sam are here', locked: 'Dom and Sam wait for your code', unavailable: 'Dom and Sam are not connected' }[s]
      $('leave-p').hidden = Live.artifact || s !== 'ready'
      say(s !== 'unavailable' ? '' : Live.artifact ? 'Dom and Sam cannot work here right now. Open this page in Claude while signed in, then reload it.' : Live.problem() === 'too_many_tries' ? 'Too many wrong codes. Try again in 15 minutes.' : 'Dom and Sam are not connected. Their service is not set up yet or cannot be reached. The README of the repository says how to set it up.')
      if (Live.artifact || !records) return render(merged())
    }
    if (window.SHOW_SAMPLE) { $('state').textContent = 'Sample day'; say('This is a sample day with made-up jobs. The buttons are real: they open Claude Code with the command filled in.'); return render(window.SAMPLE) }
    try {
      const key = store.get('key')
      const r = await fetch(DATA, { cache: 'no-cache', headers: { Accept: 'application/vnd.github.raw+json', ...(key && { Authorization: `Bearer ${key}` }) } })
      left = Number(r.headers.get('x-ratelimit-remaining') ?? 60)
      if (r.status === 404) {
        if (Live.on) return render(merged())
        say(key ? 'GitHub finds no records with this token. Check that it can read this repository.' : 'Jobs appear here with the first brief. If the repository is private, add a token below.')
        $('state').textContent = 'No jobs yet'
        return shown ?? render(EMPTY)
      }
      if (!r.ok) throw Error(r.status === 401 ? 'GitHub does not accept the token. Save a new one below.' : r.status === 403 || r.status === 429 ? 'GitHub limits how often this page may read. Wait a few minutes, then refresh.' : `GitHub answered with error ${r.status}. Refresh in a few minutes.`)
      shown = await r.json()
      if (!Live.on) say('')
      if (!Live.on) $('state').textContent = `Updated ${new Date().toLocaleTimeString([], { timeStyle: 'short' })}`
      render(merged())
    } catch (e) {
      if (Live.on) { if (e.message !== 'Failed to fetch') toast(e.message); return render(merged()) }
      $('state').textContent = shown ? 'Showing the last known state' : 'Records not loaded'
      say(e instanceof TypeError ? 'GitHub could not be reached. Check your connection, then refresh.' : e.message)
      if (!shown) render(EMPTY)
    }
  }
  $('repo-n').textContent = REPO
  $('refresh').addEventListener('click', () => load())
  $('sample').hidden = !!window.PREVIEW
  $('sample').addEventListener('click', () => { window.SHOW_SAMPLE = !window.SHOW_SAMPLE; load(); scrollTo({ top: 0 }) })
  $('key-save').addEventListener('click', () => { store.set('key', $('key').value.trim()); $('key').value = ''; toast('Token saved in this browser'); load() })
  $('key-clear').addEventListener('click', () => { store.set('key', ''); toast('Token removed'); load() })
  // Without a token GitHub allows 60 reads an hour, so look every two minutes, and only while visible.
  // A progress page looks more often, and slows down before GitHub's limit is used up.
  let left = 60
  const next = () => setTimeout(() => { if (document.visibilityState === 'visible') load(); next() }, store.get('key') ? 10000 : left < 12 ? 300000 : $('follow').hidden ? 120000 : 30000)
  if (!Live.artifact) next()
  addEventListener('hashchange', () => { render(window.SHOW_SAMPLE ? window.SAMPLE : data); if (!$('follow').hidden) load(!Live.on) })
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && load())
  if (Live.on) {
    if (Live.artifact) $('settings').hidden = $('refresh').hidden = true
    connect()
  }
  load()
}
