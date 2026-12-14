// Fills the Liquid wireframes: pages declare the layout, this supplies the same mock content everywhere.
// <x-p> style placeholders: any element with data-p="name" gets that panel's contents.
const ICON = {
  home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  tasks: '<path d="M4 7l2 2 3-4M4 16l2 2 3-4M12 7h8M12 16h8"/>',
  mail: '<path d="M3 6h18v12H3zM3 7l9 7 9-7"/>',
  plan: '<path d="M5 6h14M5 12h9M5 18h5M18 12v8M15 17l3 3 3-3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  layers: '<path d="M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4"/>',
  cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5"/>',
  paper: '<path d="M6 3h9l4 4v14H6zM9 9h5M9 13h7M9 17h4"/>',
  board: '<path d="M8 5H5v16h14V5h-3"/><rect x="8" y="3" width="8" height="4" rx="1"/><path d="M9 17l3-7 3 7M10 15h4"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><text x="12" y="18.5" font-size="7.5" text-anchor="middle" fill="currentColor" stroke="none">4</text>',
  chev: '<path d="M15 6l-6 6 6 6"/>',
}
const svg = n => `<svg viewBox="0 0 24 24">${ICON[n]}</svg>`

const ASSIGN = [['1d', 'Lab report', 'Physics · Nov 5'], ['2d', 'Problem set 7', 'Calculus · Nov 6'], ['4d', 'Essay draft', 'Writing · Nov 8'], ['7d', 'Project milestone', 'Design · Nov 11'], ['9d', 'Reading response', 'Writing · Nov 13']]
const EXAMS = [['3d', 'Midterm', 'Calculus · Nov 7'], ['5d', 'Quiz 4', 'Physics · Nov 9'], ['15d', 'Final exam', 'Physics · Nov 19']]
const EMAIL = [['Dr. Okafor', 'Re: Thermo midterm review session moved to Thursday', 'From professor', '2h'], ['Canvas', 'Grade posted: Statics Homework 7', 'Grade posted', '5h'], ['Priya Nair', 'Can you send the lab data before Friday?', 'Reply needed', 'Yesterday'], ['University Registrar', 'Spring course registration closes November 15', 'Deadline', 'Yesterday'], ['Prof. Lindqvist', 'Fluid Mechanics project groups assigned', 'From professor', 'Mon'], ['Career Services', 'Reminder: internship fair RSVP due this week', 'Deadline', 'Sun']]
const AGENDA = ['Finish Thermo problem set', 'Email Dr. Okafor about review session', 'Statics lab write-up', 'Gym', 'Read Fluids chapter 6']
const TODO = ['Reply to advisor email', 'Book lab slot', 'Laundry', 'Renew library books']
const EVENTS = [[1, 9.08, .84, 'Physics lecture', '9:05–9:55 AM'], [3, 9.08, .84, 'Physics lecture', '9:05–9:55 AM'], [5, 9.08, .84, 'Physics lecture', '9:05–9:55 AM'], [2, 11, 1.25, 'Calculus', '11 AM–12:15 PM'], [4, 11, 1.25, 'Calculus', '11 AM–12:15 PM'], [3, 14, 2, 'Design studio', '2–4 PM'], [1, 18, 1, 'Gym', '6–7 PM'], [4, 18, 1, 'Gym', '6–7 PM'], [4, 19.5, 1.5, 'Robotics club', '7:30–9 PM'], [3, 23, 1, 'Late study session', '11 PM–12:30 AM'], [4, 23, 1, 'Lab report', 'Due 11:59 PM', 1], [5, 17, 1, 'Problem set 7', 'Due 5 PM', 1], [6, 10, 1.5, 'Midterm', '10–11:30 AM', 1]]
const HOURS = ['7 AM', '8 AM', '9 AM', '10 AM', '11 AM', 'Noon', '1 PM', '2 PM', '3 PM', '4 PM', '5 PM', '6 PM', '7 PM', '8 PM', '9 PM', '10 PM', '11 PM']

const head = (t, n, right = '') => `<div class="head"><h2>${t}${n ? `<span class="count">${n}</span>` : ''}</h2>${right}</div>`
const row = ([c, t, s]) => `<li class="row"><span class="chip">${c}</span><div class="main"><div class="ti">${t}</div><div class="su">${s}</div></div></li>`
const meters = `<div class="meter"><div class="lbl"><span>Session · 42% used</span><small>resets in 2h</small></div><div class="track"><i style="width:42%"></i></div></div><div class="meter"><div class="lbl"><span>Weekly · 82% used</span><small>resets Fri</small></div><div class="track"><i style="width:82%"></i></div></div>`
const todoRows = TODO.map(t => `<li class="row"><span class="box"></span><div class="main"><div class="ti">${t}</div></div></li>`).join('')
const agendaRows = AGENDA.map((t, i) => `<li class="row"><span class="num">${i + 1}</span><div class="main"><div class="ti">${t}</div></div></li>`).join('')
const mailRows = EMAIL.map(([a, b, c, d]) => `<div class="mail"><b>${a}</b><span class="sb">${b}</span><span class="tg">${c}</span><span class="tm">${d}</span></div>`).join('')

const gauge = (p, t) => `<div class="gauge"><svg viewBox="0 0 44 26"><path class="tr" pathLength="100" d="M4 24a18 18 0 0 1 36 0"/><path class="fl" pathLength="100" stroke-dasharray="${p} 100" d="M4 24a18 18 0 0 1 36 0"/></svg><b>${p}%</b><small>${t}</small></div>`
const gauges = `<div class="gauges">${gauge(42, 'Session')}${gauge(82, 'Weekly')}</div>`
const rings = `<svg class="rings" viewBox="0 0 44 44"><circle class="tr" cx="22" cy="22" r="19"/><circle class="fl" pathLength="100" stroke-dasharray="42 100" cx="22" cy="22" r="19"/><circle class="tr" cx="22" cy="22" r="13"/><circle class="fl" pathLength="100" stroke-dasharray="82 100" cx="22" cy="22" r="13"/></svg>`
const vbar = (p, t) => `<div class="vb"><span><i style="height:${p}%"></i></span><small>${t}</small></div>`
// The four collapsed forms of Claude usage
const RAIL_USAGE = {
  both: () => `${rings}<div class="rn">42 · 82</div>`,
  rings: () => rings,
  vbars: () => `<div class="vbs">${vbar(42, 'S')}${vbar(82, 'W')}</div>`,
  nums: () => `<div class="nums"><div><small>S</small>42</div><div><small>W</small>82</div></div>`,
}

const PANELS = {
  assignments: () => head('Assignments', ASSIGN.length) + `<ul>${ASSIGN.map(row).join('')}</ul>`,
  exams: () => head('Upcoming exams', EXAMS.length) + `<ul>${EXAMS.map(row).join('')}</ul>`,
  usage: () => head('Claude usage', '', '<span class="seg g"><span class="on">Bars</span><span>Gauges</span><span>Rings</span></span>') + meters,
  agenda: () => head('Agenda') + `<ul>${agendaRows}</ul>`,
  todo: () => head('To-do', TODO.length) + `<ul>${todoRows}</ul><div class="done"><span>›</span> Done · 1</div><div class="add"><div class="field g">New task</div><div class="round g">+</div></div>`,
  email: () => head('Email highlights', EMAIL.length) + mailRows,
  calendar: () => `<div class="head"><h2>Nov 1 – 7, 2026</h2><div class="tools"><span class="btn g">${svg('layers').replace('<svg', '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6"')}</span><span class="seg g"><span>D</span><span>5D</span><span class="on">W</span><span>M</span></span><span class="btn g">‹</span><span class="btn g">Today</span><span class="btn g">›</span></div></div>
    <div class="days"><div></div>${['Sun 1', 'Mon 2', 'Tue 3', 'Wed 4', 'Thu 5', 'Fri 6', 'Sat 7'].map((d, i) => { const [w, n] = d.split(' '); return `<div class="${i === 3 ? 'today' : ''}">${w}<b>${n}</b></div>` }).join('')}</div>
    <div class="allday"><span>all-day</span><i style="grid-column:7">Club fair</i></div>
    <div class="hours">${HOURS.map(h => `<div class="hr">${h}</div>`).join('')}${[0, 1, 2, 3, 4, 5, 6].map(d => `<span class="vl" style="--d:${d}"></span>`).join('')}
      ${EVENTS.map(([d, s, l, t, x, due]) => `<div class="ev${due ? ' due' : ''}" style="--d:${d};--s:${s - 7};--l:${l}"><b>${t}</b>${l >= 1 ? x : ''}</div>`).join('')}<div class="now" style="--s:5.5"></div></div>`,
  // Sidebar sizes of the same data
  sideExams: () => EXAMS.map(row).join(''),
  sideUsage: () => meters,
  sideCalendars: () => ['Classes', 'Personal', 'Deadlines', 'Clubs'].map(c => `<div class="toggle"><span class="dotc"></span>${c}</div>`).join(''),
  nav: () => [['home', 'Home', 1], ['tasks', 'Assignments'], ['mail', 'Email highlights'], ['plan', 'Daily planner']].map(([i, t, on]) => `<a href="#" class="${on ? 'on g' : ''}">${svg(i)}${t}</a>`).join(''),
  // Stage-and-list sizes
  listEmail: () => EMAIL.slice(0, 4).map(([a, b, , d]) => `<li class="row"><div class="main"><div class="ti">${a}</div><div class="su">${b}</div></div><small>${d}</small></li>`).join(''),
  listAssign: () => `<ul>${ASSIGN.map(row).join('')}</ul>`,
  listTodo: () => `<ul>${todoRows}</ul><div class="add"><div class="field g">New task</div><div class="round g">+</div></div>`,
  listExams: () => `<ul>${EXAMS.map(row).join('')}</ul>`,
  listAgenda: () => `<ul>${agendaRows}</ul>`,
  listUsage: () => meters,
  // Pop-out sidebar: the same links carry labels when open and icons alone when collapsed
  railNav: () => [['home', 'Home', 1], ['tasks', 'Assignments'], ['mail', 'Email highlights'], ['plan', 'Daily planner']].map(([i, t, on]) => `<a href="#" class="${on ? 'on g' : ''}" aria-label="${t}"><span class="sv">${svg(i)}</span><span class="open-only">${t}</span></a>`).join(''),
  calSwitches: () => ['Classes', 'Personal', 'Deadlines', 'Clubs'].map((c, i) => `<div class="toggle" style="justify-content:space-between">${c}<span class="sw${i === 3 ? '' : ' on'}"><i class="g"></i></span></div>`).join(''),
  iconCap: () => svg('cap'), iconPaper: () => svg('paper'), iconBoard: () => svg('board'), iconCal: () => svg('cal'), iconChev: () => svg('chev'),
  // Top bar right side
  actions: () => `<div class="capsule g"><button class="ic on" aria-label="Home">${svg('home')}</button><button class="ic" aria-label="Assignments">${svg('tasks')}</button><button class="ic" aria-label="Email">${svg('mail')}</button><button class="ic" aria-label="Planner">${svg('plan')}</button><span class="sep"></span><button class="ic" data-gear aria-label="Settings">${svg('gear')}</button></div>`,
  gear: () => `<div class="capsule g"><button class="ic" data-gear aria-label="Settings">${svg('gear')}</button></div>`,
}
document.querySelectorAll('[data-p]').forEach(el => { el.insertAdjacentHTML('beforeend', PANELS[el.dataset.p]()) })

// Liquid's own Appearance section. Backdrop and Panes are Atrium's and don't appear.
const layouts = [['Fused', 'liquid-a-fused.html'], ['Sidebar', 'liquid-b-sidebar.html'], ['Stage', 'liquid-c-stage.html'], ['Floating', 'liquid-d-floating.html'], ['Pop-out', 'liquid-e-sidebar.html']]
const here = location.pathname.split('/').pop()
const slider = (p, held) => `<span class="sl${held ? ' held' : ''}" style="--p:${p}%"><span class="rail"></span><span class="fill"></span><span class="tick"></span><span class="thumb g"></span></span>`
document.querySelector('.win').insertAdjacentHTML('beforeend', `
<div class="pop" id="pop"><div class="top"><h2>Settings</h2><button class="ic" data-gear aria-label="Close settings">${svg('gear')}</button></div>
  <div class="cols"><nav><span class="on">Appearance</span><span>Calendar</span><span>Claude usage</span><span>Data sources</span><span>About</span></nav>
  <div>
    <section><h3>Theme · <span>Liquid</span></h3><div class="tiles"><div class="tile"><i></i>Atrium</div><div class="tile on"><i></i>Liquid</div></div></section>
    <section><h3>Layout</h3><span class="seg g">${layouts.map(([n, f]) => `<a href="${f}#settings" class="${f === here ? 'on' : ''}">${n}</a>`).join('')}</span></section>
    <section><h3>Surface · <span>Graphite</span></h3><div class="tiles">${[['Graphite', '#1f1f22', 1], ['Charcoal', '#121214'], ['Slate', '#1d2229'], ['Stone', '#26241f'], ['Light', '#ececef']].map(([n, c, on]) => `<div class="tile${on ? ' on' : ''}"><i style="background:${c}"></i>${n}</div>`).join('')}</div></section>
    <section><div class="sr"><h3>Glass</h3><span style="display:flex;align-items:center;gap:1rem">${slider(50)}<span class="pct">50%</span></span></div></section>
    <section><div class="sr"><h3>Density</h3><span class="seg g"><span class="on">Comfortable</span><span>Compact</span></span></div></section>
    <section><h3>Accent · <span>Steel blue</span></h3><div class="dots"><i class="on"></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></section>
    <p class="aside">Atrium's Backdrop and Panes sections are gone here: there's no backdrop behind floating panes. Each theme brings its own Appearance section.</p>
  </div></div>
</div>`)
const pop = document.getElementById('pop')
document.addEventListener('click', e => { if (e.target.closest('[data-gear]')) pop.classList.toggle('open') })
if (location.hash === '#settings') pop.classList.add('open')
