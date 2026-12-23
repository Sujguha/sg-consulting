// Control room. Reads one file from the "records" branch, shows it as a room with the crew at work,
// and builds links that open Claude Code. crew.js draws the robots.
// It changes nothing itself. Everything from the records is shown as text, never as markup.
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
        const wait = s.dependsOn.filter((d) => jobOf(d)?.status !== 'released')
        const text = job ? (job.status === 'released' ? 'Released' : `With ${stand(job).who.replace('You', 'you')}`) : wait.length ? `Waits until slice ${wait.join(' and ')} is released` : s.size ? `Size ${s.size}, can start` : 'Can start'
        return h('li', null, h('div', null, `${s.n}. ${s.title}`, h('span', null, text)), !job && !wait.length && go('Start with Max', `/develop ${b.id} ${s.n}`, true))
      })),
      !b.planned && b.slices.length > 1 && h('div', { class: 'row' }, go('Let Sam plan the order', `/plan-work ${b.id}`)))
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
    // A job in an earlier station can still need a decision, for example when it is stuck there.
    const calls = open.filter((x) => x.s.you).length + incidents.length
    return [
      { id: 'dom', say: 'Got an idea? I cut it into small pieces.', mood: 'happy', pods: [] },
      { id: 'sam', say: unplanned.length ? `${count(unplanned.length, 'brief')} to plan.` : d.briefs.length ? 'All briefs have a plan.' : 'I plan once there is a brief.', mood: unplanned.length ? 'awake' : d.briefs.length ? 'happy' : 'sleepy', pods: unplanned.map((b) => ({ key: b.id, title: b.title, target: `brief-${b.id}` })) },
      { id: 'max', say: fix ? 'Tess found something. I fix it.' : max.length ? `${count(max.length, 'job')} on my desk.` : ready ? `${count(ready, 'piece')} ready to build.` : 'Give me something to build.', mood: max.some((x) => x.s.stuck) ? 'worried' : max.length || ready ? 'awake' : 'sleepy', pods: pods(max) },
      { id: 'tess', say: tess.length ? `${count(tess.length, 'job')} to test. I trust nothing.` : 'Nothing to test yet.', mood: tess.some((x) => x.s.stuck) ? 'worried' : tess.length ? 'awake' : 'sleepy', pods: pods(tess) },
      { id: 'otto', say: incidents.length ? `${count(incidents.length, 'open incident')}!` : otto.length ? 'I can prepare the release.' : 'Shall I check the site?', mood: incidents.length ? 'worried' : 'awake', pods: [...incidents.map((x) => ({ key: x.id, title: x.title, stuck: true, incident: x })), ...pods(otto)] },
      { id: 'you', say: calls ? `${count(calls, 'thing')} ${calls === 1 ? 'needs' : 'need'} you.` : 'Nothing for you. Enjoy the quiet.', calls, pods: pods(you) },
    ]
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
        h('div', { class: 'track' }, st.pods.map((p) => { now[p.key] = i; return h('button', { type: 'button', class: `pod${p.stuck ? ' stuck' : ''}`, 'data-key': p.key, on: () => (p.incident ? chat('otto') : show(p.target)) }, p.title) })),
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
    if (mine) show(mine.id)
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
      const links = buttons.map(([label, c, needs], i) => { const a = go(label, '/', i > 0); a.addEventListener('click', (e) => { if (needs && !box.value.trim()) { e.preventDefault(); box.focus(); toast('Write something first') } }); return [a, c] })
      const set = () => { for (const [a, c] of links) a.href = link(command(c, box.value)) }
      box.addEventListener('input', () => { $('idea').value = box.value; keep(); set() }); set()
      return [h('label', { for: 'chat-text' }, labelText), box, h('div', { class: 'row' }, links.map(([a]) => a))]
    }
    const part = {
      dom: () => ask('What is the idea?', 'People want to share a dashboard as a PDF', [['Brief Dom', 'brief', true]]),
      max: () => ask('What should I build?', 'Show a clear message when an uploaded file is empty', [['Give it to Max', 'develop', true]]),
      otto: () => ask('What did you notice? (optional)', 'The upload has been slow since this morning', [['Check the live product', 'check-live', false]]),
      sam: () => [h('div', { class: 'row' }, go('Ask for a status report', '/team-status'), data.briefs.filter((b) => !b.planned && b.slices.length > 1).map((b) => go(`Plan "${b.title}"`, `/plan-work ${b.id}`, true)))],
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
    $('jobs').replaceChildren(...open.map(jobRow)); $('jobs-s').hidden = !open.length
    $('briefs').replaceChildren(...d.briefs.slice().reverse().map((b) => briefRow(b, d.jobs))); $('briefs-s').hidden = !d.briefs.length
    const done = d.jobs.filter((j) => !isOpen(j)).reverse()
    $('done').replaceChildren(...done.map((j) => h('p', null, `${j.title}: ${j.status} ${ago(j.log.at(-1).at)}`))); $('done-s').hidden = !done.length
    for (const id of opened) if ($(id)) $(id).open = true
    const pick = $('product').value || store.get('product')
    $('product').replaceChildren(...d.products.map((p) => h('option', { value: p }, proper(p))))
    if (d.products.includes(pick)) $('product').value = pick
    $('product').hidden = $('product-l').hidden = d.products.length < 2
    ways()
  }

  // The start buttons follow what is typed.
  const command = (c, idea = $('idea').value) => `/${c} ${$('product').value || data.products[0]}${idea.trim() ? ` ${idea.trim()}` : ''}`
  const needIdea = (e) => { if (!$('idea').value.trim()) { e.preventDefault(); $('idea').focus(); toast('Write down what you want first') } }
  const links = [['brief', 'dom', 'Brief Dom', true], ['develop', 'max', 'Straight to Max', true]].map(([c, id, label], i) => {
    const a = go(label, '/', i > 0)
    a.prepend(Crew.head(id))
    a.addEventListener('click', needIdea)
    $('ways').append(a)
    return [a, c]
  })
  const ways = () => { for (const [a, c] of links) a.href = link(command(c)) }
  const keep = () => { store.set('idea', $('idea').value); ways() }
  $('idea').value = store.get('idea') ?? ''
  $('idea').addEventListener('input', keep)
  $('product').addEventListener('change', () => { store.set('product', $('product').value); ways() })
  $('form').addEventListener('submit', (e) => e.preventDefault())
  $('host').addEventListener('click', () => chat('charlie'))
  $('blue').append(Crew.head('blue'), 'Blue, release manager.')
  $('blue').addEventListener('click', () => chat('blue'))

  const EMPTY = data
  const say = (t) => { $('notice').textContent = t; $('notice').hidden = !t }
  let shown
  async function load() {
    $('sample').textContent = window.SHOW_SAMPLE ? 'Back to the real room' : 'Show a sample day'
    if (window.SHOW_SAMPLE) { $('state').textContent = 'Sample day'; say('This is a sample day with made-up jobs. The buttons are real: they open Claude Code with the command filled in.'); return render(window.SAMPLE) }
    try {
      const key = store.get('key')
      const r = await fetch(DATA, { cache: 'no-cache', headers: { Accept: 'application/vnd.github.raw+json', ...(key && { Authorization: `Bearer ${key}` }) } })
      if (r.status === 404) {
        say(key ? 'GitHub finds no records with this token. Check that it can read this repository.' : 'Jobs appear here with the first brief. If the repository is private, add a token below.')
        $('state').textContent = 'No jobs yet'
        return shown ?? render(EMPTY)
      }
      if (!r.ok) throw Error(r.status === 401 ? 'GitHub does not accept the token. Save a new one below.' : r.status === 403 || r.status === 429 ? 'GitHub limits how often this page may read. Wait a few minutes, then refresh.' : `GitHub answered with error ${r.status}. Refresh in a few minutes.`)
      shown = await r.json()
      say('')
      $('state').textContent = `Updated ${new Date().toLocaleTimeString([], { timeStyle: 'short' })}`
      render(shown)
    } catch (e) {
      $('state').textContent = shown ? 'Showing the last known state' : 'Records not loaded'
      say(e instanceof TypeError ? 'GitHub could not be reached. Check your connection, then refresh.' : e.message)
      if (!shown) render(EMPTY)
    }
  }
  $('repo-n').textContent = REPO
  $('refresh').addEventListener('click', load)
  $('sample').hidden = !!window.PREVIEW
  $('sample').addEventListener('click', () => { window.SHOW_SAMPLE = !window.SHOW_SAMPLE; load(); scrollTo({ top: 0 }) })
  $('key-save').addEventListener('click', () => { store.set('key', $('key').value.trim()); $('key').value = ''; toast('Token saved in this browser'); load() })
  $('key-clear').addEventListener('click', () => { store.set('key', ''); toast('Token removed'); load() })
  // Without a token GitHub allows 60 reads an hour, so look every two minutes, and only while visible.
  setInterval(() => document.visibilityState === 'visible' && load(), 120000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && load())
  load()
}
