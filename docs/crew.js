// The crew, drawn in one hand: same shell, own colour, own tool. No text from the records in here.
const Crew = (() => {
  const O = 'stroke="#242143" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"'
  const EYES = {
    awake: '<g fill="#fff"><ellipse class="eye" cx="65" cy="68" rx="5" ry="7.5"/><ellipse class="eye" cx="95" cy="68" rx="5" ry="7.5"/></g>',
    happy: '<path d="M57 72q8-12 16 0M87 72q8-12 16 0" fill="none" stroke="#fff" stroke-width="4.5" stroke-linecap="round"/>',
    sleepy: '<path d="M57 68q8 6 16 0M87 68q8 6 16 0" fill="none" stroke="#cfcbf5" stroke-width="4" stroke-linecap="round"/>',
    worried: '<g fill="#fff"><circle cx="65" cy="70" r="6"/><circle cx="95" cy="70" r="6"/></g><path d="M57 58l13-4M103 58l-13-4" stroke="#fff" stroke-width="4" stroke-linecap="round"/>',
  }
  const MOUTH = { awake: 'M73 80q7 5 14 0', happy: 'M71 78q9 10 18 0', sleepy: 'M75 82h10', worried: 'M73 84q7-6 14 0' }
  const HAND = (x, y, c) => `<circle cx="${x}" cy="${y}" r="10" fill="${c}" ${O}/>`
  // hat: drawn over the head; tool: held in front of the body.
  const LOOK = {
    dom: { name: 'Dom', role: 'Product manager', c: '#ec6fae',
      top: `<path d="M80 34V28" ${O}/><path d="M69 14a11 11 0 1 1 22 0q0 5-5 9v5H74v-5q-5-4-5-9Z" fill="#ffd65c" ${O}/><path d="M76 23h8" ${O}/>`,
      tool: (c) => `<g transform="rotate(-7 80 142)"><rect x="52" y="122" width="56" height="42" rx="6" fill="#fff" ${O}/><path d="M61 134h24M61 143h36M61 152h28" stroke="${c}" stroke-width="4" stroke-linecap="round"/></g>${HAND(48, 146, c)}${HAND(111, 140, c)}` },
    sam: { name: 'Sam', role: 'Project manager', c: '#22b3c8',
      top: `<path d="M80 34V20" ${O}/><path d="M80 8h22l-6 6 6 6H80Z" fill="#22b3c8" ${O}/>`,
      tool: (c) => `<rect x="50" y="118" width="60" height="48" rx="7" fill="#fff" ${O}/><path d="M60 131h20M68 142h26M78 153h22" stroke="${c}" stroke-width="7" stroke-linecap="round"/>${HAND(47, 142, c)}${HAND(113, 142, c)}` },
    max: { name: 'Max', role: 'Developer', c: '#f2783c',
      top: `<path d="M52 40Q42 24 58 27 56 10 73 19 80 2 91 17 108 8 105 25 121 25 108 40 80 27 52 40Z" fill="#f2783c" ${O}/>`,
      tool: (c) => `<path d="M44 124h72l6 40H38Z" fill="#403d73" ${O}/><path d="M68 136l-9 8 9 8M92 136l9 8-9 8M84 133l-8 22" fill="none" stroke="#9ff0cf" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>${HAND(40, 158, c)}${HAND(120, 158, c)}` },
    tess: { name: 'Tess', role: 'Tester', c: '#16ad80',
      top: `<path d="M80 34V22" ${O}/><circle cx="80" cy="15" r="8" fill="#16ad80" ${O}/>`,
      tool: (c) => `<path d="M112 92L126 128" stroke="#242143" stroke-width="12" stroke-linecap="round"/><path d="M112 92L126 128" stroke="#ffd65c" stroke-width="5" stroke-linecap="round"/><circle cx="98" cy="68" r="23" fill="#bff5e2" fill-opacity=".3" ${O}/><path d="M86 58q5-7 13-7" stroke="#fff" stroke-width="3.5" stroke-linecap="round" fill="none"/>${HAND(124, 128, c)}<path d="M64 140l9 9 17-19" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` },
    otto: { name: 'Otto', role: 'Operations', c: '#f0b323',
      top: `<path d="M34 48q0-34 46-34t46 34Z" fill="#f0b323" ${O}/><path d="M70 15v20M90 15v20" ${O}/><path d="M26 48h108" stroke="#242143" stroke-width="13" stroke-linecap="round"/><path d="M27 48h106" stroke="#ffd65c" stroke-width="5" stroke-linecap="round"/>`,
      tool: (c) => `<path d="M116 158L128 116" stroke="#242143" stroke-width="15" stroke-linecap="round"/><path d="M116 158L128 116" stroke="#c9c6ee" stroke-width="7" stroke-linecap="round"/><path d="M120 116a13 13 0 1 1 20 5l-6-9-7 0Z" fill="#c9c6ee" ${O}/>${HAND(119, 146, c)}<path d="M60 146h9l6-14 9 24 6-10h9" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` },
    blue: { name: 'Blue', role: 'Release manager', c: '#4d86e8',
      top: `<path d="M44 44Q18 26 20 62q12 6 22-4ZM116 44q26-18 24 18-12 6-22-4Z" fill="#4d86e8" ${O}/>`,
      tool: (c) => `<circle cx="80" cy="130" r="9" fill="#ffd65c" ${O}/><path d="M54 152l10 9 18-20" fill="none" stroke="${c}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>` },
    charlie: { name: 'Charlie', role: 'Scrum master', c: '#7b61f0',
      top: `<path d="M80 34V20" ${O}/><circle cx="80" cy="14" r="8" fill="#7b61f0" ${O}/>`,
      tool: () => '<path d="M80 128q3 14 16 16-13 2-16 16-3-14-16-16 13-2 16-16Z" fill="#7b61f0"/>' },
  }

  const inner = (id, mood) => {
    const { c, top, tool } = LOOK[id]
    const dog = id === 'blue'
    return `<path d="M54 112h52q17 5 17 26v32H37v-32q0-21 17-26Z" fill="url(#shell)" ${O}/>
      <rect x="55" y="103" width="50" height="15" rx="7.5" fill="${c}" ${O}/>
      ${dog ? '' : `<rect x="20" y="54" width="18" height="36" rx="9" fill="${c}" ${O}/><rect x="122" y="54" width="18" height="36" rx="9" fill="${c}" ${O}/>`}
      ${id === 'max' || id === 'otto' ? '' : top}
      <rect x="31" y="32" width="98" height="77" rx="33" fill="url(#shell)" ${O}/>
      ${id === 'max' || id === 'otto' ? top : ''}
      <rect x="43" y="47" width="74" height="47" rx="21" fill="url(#visor)" ${O}/>
      <path d="M54 58q3-5 9-5" stroke="#6d69a8" stroke-width="3.5" stroke-linecap="round" fill="none"/>
      ${EYES[mood]}<path d="${MOUTH[mood]}" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>
      ${mood === 'happy' ? '<path d="M52 80h7M101 80h7" stroke="#ff9db1" stroke-width="5" stroke-linecap="round"/>' : ''}
      ${mood === 'sleepy' ? '<g fill="none" stroke="#6950e5" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"><path d="M132 34h9l-9 11h9"/><path d="M146 14h7l-7 9h7"/></g>' : ''}
      ${tool(c)}`
  }
  const wrap = (box, body) => {
    const t = document.createElement('template')
    t.innerHTML = `<svg viewBox="${box}" fill="none" aria-hidden="true">${body}</svg>`
    return t.content.firstChild
  }

  // Who has a portrait in faces/<id>.jpg. All of them are AI-generated people; never use a photo of a real person.
  const PORTRAITS = []

  return {
    LOOK,
    portrait: (id) => PORTRAITS.includes(id),
    bot: (id, mood = 'awake') => wrap('8 0 152 170', inner(id, mood)),
    head: (id, mood = 'awake') => wrap('14 4 132 112', inner(id, mood)),
    // Charlie at the door, waving, with the night sky of the control room behind him.
    host: (mood) => wrap('0 0 300 262', `
      <path d="M-260 262Q-90 252 0 210T140 178 290 206 420 190V262Z" fill="#a593f7" opacity=".32"/>
      <g stroke="#8d78f5" stroke-width="2" stroke-linecap="round"><path d="M14 120C60 150 66 60 34 74s14 52 60-24" stroke-dasharray="5 7"/><path d="M262 150v12m-6-6h12M30 176v10m-5-5h10"/></g>
      <g fill="#ffcf4f" stroke="#242143" stroke-width="2.4" stroke-linejoin="round"><path d="M60 34q2 13 14 15-12 2-14 15-2-13-14-15 12-2 14-15Z"/><path d="M270 186q2 9 10 10-8 2-10 11-2-9-10-11 8-1 10-10Z"/></g>
      <g transform="translate(56 34) scale(1.34)"><path d="M118 142Q150 140 148 96" stroke="#242143" stroke-width="24" stroke-linecap="round"/><path d="M118 142Q150 140 148 96" stroke="#f4f3ff" stroke-width="16" stroke-linecap="round"/>
        <g ${O} fill="url(#shell)"><path d="M136 88q-14-10-12-20 6-6 11 5l-4-24q3-9 10 0l3 17 3-19q7-7 10 2l-2 20 8-12q8-3 7 6l-8 20q-4 10-13 10-9 1-13-5Z"/></g>${inner('charlie', mood)}</g>`),
    // Your place at the end of the line: one big button, lit when something waits.
    gate: (lit) => wrap('8 0 152 170', `
      <path d="M26 170l10-52h96l10 52Z" fill="#6950e5" ${O}/><path d="M32 118h104l-10-22H42Z" fill="#a797fb" ${O}/>
      <ellipse cx="84" cy="100" rx="34" ry="10" fill="#403d73" ${O}/>
      <g class="lamp"><path d="M58 97V82q0-14 26-14t26 14v15q-26 12-52 0Z" fill="${lit ? '#ff6b57' : '#c9c6ee'}" ${O}/><path d="M68 81q5-5 14-5" stroke="#fff" stroke-width="5" stroke-linecap="round"/></g>
      ${lit ? '<g stroke="#ff6b57" stroke-width="6" stroke-linecap="round"><path d="M84 54V38M50 62L39 50M118 62l11-12"/></g>' : ''}
      <g fill="#ffd65c" ${O}><circle cx="54" cy="142" r="7"/><circle cx="114" cy="142" r="7"/></g><rect x="70" y="135" width="28" height="15" rx="5" fill="#242143"/>`),
  }
})()
