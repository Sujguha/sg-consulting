// Control room. Reads one file from the "records" branch and builds links that open Claude Code.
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

  const TEAM = [
    { name: 'Dom', role: 'Product manager', does: 'Turns an idea into a brief with small slices.', command: 'brief', say: 'Brief Dom', needs: true },
    { name: 'Sam', role: 'Project manager', does: 'Plans the order and the risks, and reports what needs you.', command: 'team-status', say: 'Ask Sam for a report' },
    { name: 'Max', role: 'Developer', does: 'Writes the code and its tests, one approved job at a time.', command: 'develop', say: 'Give Max a job', needs: true },
    { name: 'Tess', role: 'Tester', does: 'Tests every criterion. Works from the jobs list.' },
    { name: 'Otto', role: 'Operations', does: 'Prepares releases and checks that the product is up.', command: 'check-live', say: 'Let Otto check the site', product: true },
    { name: 'Blue', role: 'Release manager', does: 'Has an app of his own. Not connected to these jobs yet.', url: 'https://blue.sg-consulting.store/' },
    { name: 'Charlie', role: 'Scrum master', does: 'Runs the standup, looks back with the team and follows release dependencies.', commands: [['Standup', '/charlie standup'], ['Retro', '/charlie retro'], ['Release train', '/charlie train']] },
  ]
  // A face for each: same head, different hair and expression.
  const FACE = {
    Dom: ['#f2b880', 'M10 26C10 10 46 10 46 26 40 19 16 19 10 26Z', '#4a2c1a', 'M21 38q7 6 14 0'],
    Sam: ['#8d5a3b', 'M12 24C12 9 44 9 44 24L44 19Q28 13 12 19Z', '#1d1512', 'M22 39h12'],
    Max: ['#ffd7b0', 'M11 25L15 12 21 17 27 9 33 17 41 12 45 25Q28 17 11 25Z', '#c9782e', 'M20 37q8 8 16 0'],
    Tess: ['#e8a87c', 'M9 40C5 8 51 8 47 40L42 40C44 24 36 20 28 20 20 20 12 24 14 40Z', '#7a2e1d', 'M22 38q6 4 12 0'],
    Otto: ['#c98d62', 'M10 25Q28 5 46 25L46 28 10 28Z', '#f59e0b', 'M21 38q7 5 14 0'],
    Blue: ['#7d93a8', 'M9 14L18 17Q28 12 38 17L47 14 45 30 40 22Q28 17 16 22L11 30Z', '#33475b', 'M24 37q4 4 8 0'],
    Charlie: ['#f0c090', 'M10 27C8 8 48 8 46 27 42 22 34 23 28 18 22 23 14 22 10 27Z', '#2f2f36', 'M21 37q7 7 14 0'],
  }
  const face = (name) => {
    const [skin, hair, colour, mouth] = FACE[name]
    const s = (tag, a) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in a) e.setAttribute(k, a[k]); return e }
    const svg = s('svg', { viewBox: '0 0 56 56', 'aria-hidden': 'true' })
    svg.append(s('circle', { cx: 28, cy: 28, r: 28, fill: '#0f4a3a' }), s('ellipse', { cx: 28, cy: 30, rx: 16, ry: 18, fill: skin }), s('path', { d: hair, fill: colour }),
      s('circle', { cx: 22, cy: 30, r: 1.9, fill: '#14231e' }), s('circle', { cx: 34, cy: 30, r: 1.9, fill: '#14231e' }), s('path', { d: mouth, fill: 'none', stroke: '#14231e', 'stroke-width': 2, 'stroke-linecap': 'round' }))
    return svg
  }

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

  const jobRow = (j) => {
    const s = stand(j)
    const t = last(j)
    return h('article', { class: 'job' },
      h('h3', null, j.title),
      h('p', { class: 'now' }, h('b', null, s.who), ` ${s.text}. ${proper(j.product)}, last step ${ago(j.log.at(-1).at)}.`),
      h('ol', { class: 'relay', 'aria-label': `With ${s.who}` }, ['Max', 'Tess', 'Otto', 'You'].map((n, i) =>
        h('li', { class: i < s.at ? 'past' : i === s.at ? `here${s.stuck ? ' stuck' : ''}` : null, 'aria-current': i === s.at ? 'step' : null }, n))),
      h('div', { class: 'row' }, go(...s.go), copy(s.go[1])),
      h('details', { id: `d-${j.id}` }, h('summary', null, 'Details'),
        h('p', null, j.goal),
        list('Acceptance criteria', j.criteria, 'ol'),
        t && t.defects.length > 0 && [h('h4', null, 'Defects in the last test'), h('ul', null, t.defects.map((d) => h('li', { class: d.severity === 'minor' ? null : 'bad' }, `${d.title} (${d.severity})`)))],
        j.notes.length > 0 && [h('h4', null, 'Notes'), h('ul', null, j.notes.map((n) => h('li', null, h('a', { href: `${NOTES}jobs/${encodeURIComponent(j.id)}/${encodeURIComponent(n)}`, target: '_blank', rel: 'noopener' }, NOTE[n] ?? n))))],
        list('History', j.log.map((l) => `${new Date(l.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}: ${l.event}`).reverse())))
  }

  const briefRow = (b, jobs) => {
    const jobOf = (n) => jobs.find((j) => j.plan?.brief === b.id && j.plan.slice === n && j.status !== 'cancelled')
    return h('article', { class: 'brief' }, h('h3', null, b.title), h('p', null, b.problem),
      h('ul', { class: 'slices' }, b.slices.map((s) => {
        const job = jobOf(s.n)
        const wait = s.dependsOn.filter((d) => jobOf(d)?.status !== 'released')
        const text = job ? (job.status === 'released' ? 'Released' : `With ${stand(job).who.replace('You', 'you')}`) : wait.length ? `Waits until slice ${wait.join(' and ')} is released` : s.size ? `Size ${s.size}, can start` : 'Can start'
        return h('li', null, h('div', null, `${s.n}. ${s.title}`, h('span', null, text)), !job && !wait.length && go('Start with Max', `/develop ${b.id} ${s.n}`, true))
      })),
      !b.planned && b.slices.length > 1 && h('div', { class: 'row' }, go('Let Sam plan the order', `/plan-work ${b.id}`)))
  }

  function render(d) {
    const open = d.jobs.filter((j) => !['released', 'cancelled'].includes(j.status)).sort((a, b) => b.log.at(-1).at.localeCompare(a.log.at(-1).at))
    const waiting = [
      ...d.incidents.filter((x) => x.status === 'open').map((x) => h('article', null, h('h3', null, x.title), h('p', null, `Open incident in ${proper(x.product)}, ${x.environment}. ${x.containment}`), h('div', { class: 'row' }, go('Work on it with Otto', `/check-live ${x.product} ${x.environment} ${x.id}`), go('Give the fix to Max', `/develop ${x.product} ${x.id}`, true)))),
      ...open.map((j) => [j, stand(j)]).filter(([, s]) => s.you).map(([j, s]) => h('article', null, h('h3', null, j.title), h('p', null, s.you), h('div', { class: 'row' }, go(...s.go),
        j.notes.at(-1) && h('a', { class: 'go quiet', href: `${NOTES}jobs/${encodeURIComponent(j.id)}/${encodeURIComponent(j.notes.at(-1))}`, target: '_blank', rel: 'noopener' }, 'Read the note')))),
    ]
    const opened = new Set([...document.querySelectorAll('details[open]')].map((e) => e.id))
    $('you-list').replaceChildren(...(waiting.length ? waiting : [h('p', { class: 'empty' }, 'Nothing is waiting for you.')]))
    $('jobs').replaceChildren(...(open.length ? open.map(jobRow) : [h('p', { class: 'empty' }, 'No job is running. Write down what you want under "Start something".')]))
    $('briefs').replaceChildren(...d.briefs.slice().reverse().map((b) => briefRow(b, d.jobs))); $('briefs-s').hidden = !d.briefs.length
    const done = d.jobs.filter((j) => ['released', 'cancelled'].includes(j.status)).reverse()
    $('done').replaceChildren(...done.map((j) => h('p', null, `${j.title}: ${j.status} ${ago(j.log.at(-1).at)}`))); $('done-s').hidden = !done.length
    for (const id of opened) if ($(id)) $(id).open = true
    const pick = $('product').value || store.get('product')
    $('product').replaceChildren(...d.products.map((p) => h('option', { value: p }, proper(p))))
    if (d.products.includes(pick)) $('product').value = pick
    $('product').hidden = $('product-l').hidden = d.products.length < 2
    ways()
  }

  // The start buttons follow what is typed.
  const command = (c) => `/${c} ${$('product').value}${$('idea').value.trim() ? ` ${$('idea').value.trim()}` : ''}`
  const needIdea = (e) => { if (!$('idea').value.trim()) { e.preventDefault(); $('idea').focus(); toast('Write down what you want first') } }
  const WAYS = [['brief', 'Brief Dom', 'For an idea. He asks what matters and cuts it into small slices.', true], ['develop', 'Give it to Max', 'For something small and clear, or an issue number.', true], ['check-live', 'Report a problem to Otto', 'Checks whether the product is up, and looks into it.', false]]
  const links = WAYS.map(([c, label, text, needs], i) => {
    const a = go(label, `/${c}`, i > 0)
    if (needs) a.addEventListener('click', needIdea)
    $('ways').append(h('div', null, a, h('p', null, text)))
    return [a, c]
  })
  const ways = () => { for (const [a, c] of links) a.href = link(command(c)) }
  $('idea').value = store.get('idea') ?? ''
  $('idea').addEventListener('input', () => { store.set('idea', $('idea').value); ways() })
  $('product').addEventListener('change', () => { store.set('product', $('product').value); ways() })
  $('form').addEventListener('submit', (e) => e.preventDefault())

  $('team').append(...TEAM.map((m) => h('li', null, face(m.name), h('h3', null, `${m.name}, ${m.role.toLowerCase()}`), h('p', null, m.does),
    m.commands ? h('div', { class: 'row' }, m.commands.map(([label, c]) => go(label, c, true))) : m.needs ? h('div', { class: 'row' }, h('button', { type: 'button', class: 'quiet', on: () => { $('idea').focus(); $('idea').scrollIntoView({ block: 'center' }) } }, m.say))
      : m.url ? h('div', { class: 'row' }, h('a', { class: 'go quiet', href: m.url, target: '_blank', rel: 'noopener' }, `Open ${m.name}`))
        : m.command && h('div', { class: 'row' }, go(m.say, `/${m.command}${m.product ? ' chartwright' : ''}`, true)))))

  const EMPTY = { products: ['chartwright'], briefs: [], jobs: [], incidents: [] }
  const say = (t) => { $('notice').textContent = t; $('notice').hidden = !t }
  let shown
  async function load() {
    if (window.SAMPLE) { $('state').textContent = 'Sample data'; say('This is a preview with made-up jobs. The buttons are real: they open Claude Code with the command filled in.'); return render(window.SAMPLE) }
    try {
      const key = store.get('key')
      const r = await fetch(DATA, { cache: 'no-cache', headers: { Accept: 'application/vnd.github.raw+json', ...(key && { Authorization: `Bearer ${key}` }) } })
      if (r.status === 404) {
        say(key ? 'GitHub finds no records with this token. Check that it can read this repository.' : 'There are no records yet. They appear with the first brief or job. If the repository is private, add a token at the bottom of this page.')
        $('state').textContent = 'No records found'
        return shown ?? render(EMPTY)
      }
      if (!r.ok) throw Error(r.status === 401 ? 'GitHub does not accept the token. Save a new one at the bottom of this page.' : r.status === 403 || r.status === 429 ? 'GitHub limits how often this page may read. Wait a few minutes, then refresh.' : `GitHub answered with error ${r.status}. Refresh in a few minutes.`)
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
  $('key-save').addEventListener('click', () => { store.set('key', $('key').value.trim()); $('key').value = ''; toast('Token saved in this browser'); load() })
  $('key-clear').addEventListener('click', () => { store.set('key', ''); toast('Token removed'); load() })
  // Without a token GitHub allows 60 reads an hour, so look every two minutes, and only while visible.
  setInterval(() => document.visibilityState === 'visible' && load(), 120000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && load())
  load()
}
