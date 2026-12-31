// A student's first week against the real API and its database: add, change, reload, a second browser, midnight, and saves that fail.
// The other checks use a made-up API or none. Everything runs in a temporary folder; no data of yours is touched.
// npm run real:check   Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), root = path.resolve(web, '..')
const python = process.env.PYTHON ?? ['.venv/Scripts/python.exe', '.venv/bin/python'].map(p => path.join(root, 'api', p)).find(existsSync) ?? 'python'
const out = path.join(web, '.shots'), tmp = mkdtempSync(path.join(tmpdir(), 'real-')), app = path.join(tmp, 'app')
mkdirSync(out, { recursive: true })
// The same shape as in the Dockerfile: the API serves the built app.
process.env.VITE_DATA_SOURCE = 'http'
await build({ root: web, logLevel: 'error', build: { outDir: path.join(app, 'web', 'dist'), emptyOutDir: true } })
mkdirSync(path.join(app, 'api'))
for (const f of readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.py'))) cpSync(path.join(root, 'api', f), path.join(app, 'api', f))
cpSync(path.join(root, 'contracts'), path.join(app, 'contracts'), { recursive: true })

const freePort = () => new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
const PASS = 'made up for tests only'
async function api(name) {
  const port = await freePort(), url = `http://localhost:${port}/`, data = path.join(tmp, name); let child, mine
  const env = { ...process.env, DATA_DIR: data, DASHBOARD_URL: url.slice(0, -1) }, cwd = path.join(app, 'api')
  const up = () => fetch(`${url}api/health`).then(r => r.ok, () => false)
  const post = (route, body, headers) => fetch(`${url}api/${route}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })
  /** Makes Alex's account from an invite link, and keeps a session of the check's own to look at the data with. */
  const enrol = async () => {
    const token = /#invite=(\S+)/.exec(execFileSync(python, ['-m', 'login', 'invite'], { cwd, env, encoding: 'utf8' }))[1]
    const res = await post('links/use', { token, username: 'alex', password: PASS })
    if (!res.ok) throw new Error(`no account: ${res.status} ${await res.text()}`)
    mine = { Cookie: res.headers.get('set-cookie').split(';')[0], 'X-Dashboard-User': (await res.json()).user.id }
  }
  const get = async route => (await fetch(`${url}api/${route}`, { headers: mine })).json()
  return {
    url,
    async start() {
      child = spawn(python, ['-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', port, '--log-level', 'warning'], { cwd, env, stdio: 'inherit' })
      for (let i = 0; i < 100; i++) { if (await up()) { if (!mine) await enrol(); return } await new Promise(r => setTimeout(r, 150)) }
      throw new Error(`the API did not start (${python})`)
    },
    async stop() { const gone = new Promise(r => child.once('exit', r)); child.kill(); await gone }, // on Windows this is a hard kill, as in a power cut
    snapshot: () => get('snapshot'),
    prefs: async () => (await get('prefs')).prefs,
    change: list => post('mutations', list, mine),
  }
}

const NOW = Date.parse('2026-11-04T10:30:00-05:00') // a Wednesday
const browser = await chromium.launch({ channel: 'msedge' })
/** A browser of its own, with nothing saved in it. Only the date is made up; `skew` moves it. */
async function visitor(s, errors, zone = 'America/New_York', at = NOW) {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 }, locale: 'en-US', timezoneId: zone })
  await ctx.addInitScript(t => { const Real = Date, off = () => t - performance.timeOrigin + (globalThis.skew ?? 0); globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + off()])) } static now() { return Real.now() + off() } } }, at)
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(`page error: ${e.message}`))
  const wait = (ms = 500) => p.waitForTimeout(ms), box = p.locator('dialog.wf'), field = n => box.getByLabel(n, { exact: n !== 'Room' })
  const ready = async () => { await p.locator('.cal-title').waitFor(); await wait(900) }
  const v = {
    ctx, p, wait, box, field,
    /** A browser with nothing saved in it signs in first. */
    open: async () => {
      await p.goto(s.url)
      const name = p.getByLabel('Username', { exact: true })
      await name.or(p.locator('.cal-title')).first().waitFor()
      if (await name.count()) { await name.fill('alex'); await p.getByLabel('Password', { exact: true }).fill(PASS); await p.keyboard.press('Enter') }
      await ready()
    },
    reload: async () => { await p.reload(); await ready() },
    task: async text => { await p.locator('#add-task').fill(text); await p.locator('#add-task').press('Enter') },
    fill: async values => { for (const [n, x] of Object.entries(values)) { await field(n).fill(x); if (n === 'Class') await p.keyboard.press('Tab') } },
    work: async (kind, values) => { await p.locator(`[data-add="${kind}"]:visible`).first().click(); await v.fill(values); await v.press('Add') },
    press: async name => { await box.getByRole('button', { name, exact: true }).click(); await box.waitFor({ state: 'detached' }); await wait(300) },
    row: (pane, name) => p.locator(`.pn-c.${pane} li`, { hasText: name }).first(),
    menu: async (pane, name, item) => { await v.row(pane, name).click({ button: 'right' }); await p.locator('.cmenu').getByRole('menuitem', { name: item, exact: true }).click(); await wait() },
    tick: async (pane, name) => { await v.row(pane, name).locator(pane === 'todo' ? '.cb-box' : 'input[type=checkbox]').click() },
    /** What the lists show, and each block of the week with the day it stands under. */
    screen: () => p.evaluate(() => {
      const text = q => [...document.querySelectorAll(q)].map(e => e.innerText.replace(/\s+/g, ' ').trim())
      const heads = [...document.querySelectorAll('.wh')].map(h => h.getBoundingClientRect())
      const week = [...document.querySelectorAll('.cal-panel [data-ek]')].map(e => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2; return `${heads.findIndex(h => x >= h.left && x < h.right)} ${e.innerText.replace(/\s+/g, ' ').trim()}` }).sort()
      return { assignments: text('.pn-c.assignments li .t1'), exams: text('.pn-c.exams li .t1'), todo: text('.pn-c.todo li .tx'), week, cols: [...document.querySelectorAll('.pn-col')].map(c => [...c.children].filter(x => x.matches('.pn-c')).map(x => x.className.replace('pn-c ', '')).join()).join('|') }
    }),
    settings: async section => {
      await p.locator('.bp-me').click(); await wait(250); await p.click('.bp-profile >> text=All settings')
      await p.click(`.pop-nav >> text=${section}`); await wait(400)
    },
    shut: async () => { await p.keyboard.press('Escape'); await wait() },
  }
  return v
}

const CHECKS = {
  async 'add a week'({ a, s, ok }) {
    await a.open()
    await a.settings('Classes')
    for (const c of ['Biology', 'History']) { await a.p.getByLabel('New class').fill(c); await a.p.keyboard.press('Enter') }
    await a.shut()
    await a.work('assignment', { Name: 'Lab write-up', Class: 'Biology', 'Due date': '2026-11-06', 'Due time': '23:59' })
    await a.work('assignment', { Name: 'Midnight reading', Class: 'History', 'Due date': '2026-11-06', 'Due time': '00:00' })
    await a.work('exam', { Name: 'Unit test', Class: 'Biology', Date: '2026-11-05', Starts: '09:00', Ends: '10:15', Room: 'Hall B' })
    await a.work('exam', { Name: 'Night exam', Class: 'History', Date: '2026-11-06', Starts: '22:00', Ends: '00:30' })
    await a.task('Buy index cards'); await a.task('Email Alex 🎒 "quotes" & <b>'); await a.wait()
    const col = await a.p.locator('.cal-panel .col').nth(4).boundingBox(), scroll = await a.p.locator('.cal-panel .wk-scroll').boundingBox()
    await a.p.mouse.dblclick(col.x + col.width * 0.8, scroll.y + scroll.height * 0.7); await a.p.locator('.cp').waitFor()
    await a.p.getByLabel('Title', { exact: true }).fill('Study group'); await a.shut(); await a.wait()
    const d = await s.snapshot(), one = (list, t) => list.filter(x => (x.title ?? x.text) === t)
    ok(d.classes.join() === 'Biology,History', `classes: ${d.classes}`)
    ok(one(d.assignments, 'Lab write-up')[0]?.dueAt === '2026-11-06T23:59:00-05:00', `11:59 PM: ${JSON.stringify(d.assignments)}`)
    ok(one(d.assignments, 'Midnight reading')[0]?.dueAt === '2026-11-06T00:00:00-05:00', '12 AM is that same day')
    ok(one(d.exams, 'Unit test')[0]?.location === 'Hall B', 'the room')
    ok(one(d.exams, 'Night exam')[0]?.endsAt === '2026-11-07T00:30:00-05:00', 'past midnight ends on the next day')
    ok(one(d.events, 'Study group').length === 1 && one(d.events, 'Study group')[0].startsAt.startsWith('2026-11-05'), `event: ${JSON.stringify(d.events)}`)
    ok(d.assignments.length === 2 && d.exams.length === 2 && d.todos.length === 2 && d.events.length === 1, 'nothing twice')
  },
  async 'the right day'({ a, ok, shot }) {
    const { week } = await a.screen(), day = n => week.filter(w => w.includes(n)).map(w => w[0]).join()
    ok(day('Lab write') === '5' && day('Midnight') === '5' && day('Unit') === '4' && day('Study') === '4', `under the right days: ${JSON.stringify(week)}`)
    ok(day('Night').startsWith('5'), `the night exam starts on Friday: ${day('Night')}`); await shot('week')
  },
  async 'change and reload'({ a, s, ok }) {
    const same = async what => { const was = await a.screen(); await a.reload(); const is = await a.screen(); ok(JSON.stringify(was) === JSON.stringify(is), `${what}: ${JSON.stringify(was)} became ${JSON.stringify(is)}`) }
    await same('after adding')
    await a.menu('assignments', 'Lab write-up', 'Edit'); await a.fill({ Name: 'Lab report', 'Due date': '2026-11-09' }); await a.press('Save')
    await a.menu('exams', 'Unit test', 'Delete')
    await a.row('todo', 'Buy index cards').locator('input').focus(); await a.p.keyboard.press('F2'); await a.p.keyboard.type('Buy pens'); await a.p.keyboard.press('Enter')
    await a.wait(); await same('after changing')
    await a.menu('todo', 'Buy pens', 'Delete'); await a.p.locator('.cal-toast').getByRole('button', { name: 'Undo' }).click(); await a.wait()
    ok((await a.screen()).todo.filter(t => t === 'Buy pens').length === 1, 'undo brings it back once'); await same('after undo')
    await a.tick('assignments', 'Midnight reading'); await a.wait(2500); await same('after ticking')
    const d = await s.snapshot(), lab = d.assignments.find(x => x.title === 'Lab report')
    ok(lab?.dueAt === '2026-11-09T23:59:00-05:00' && d.assignments.length === 2, `edited: ${JSON.stringify(d.assignments)}`)
    ok(d.assignments.find(x => x.title === 'Midnight reading')?.status === 'completed', 'ticked')
    ok(d.exams.length === 1 && d.todos.length === 2, 'deleted stays deleted')
  },
  async 'leaving at once'({ a, s, ok }) {
    await a.task('Typed, then closed'); await a.reload()
    ok((await a.screen()).todo.filter(t => t === 'Typed, then closed').length === 1, 'a task added right before a reload')
    // A tick is held for a moment before it's saved (useHold.ts), a click on the name a little longer: closing the page inside that moment must not lose it.
    const done = async () => (await s.snapshot()).todos.find(t => t.text === 'Typed, then closed').status === 'completed'
    await a.tick('todo', 'Typed, then closed'); await a.p.goto('about:blank'); await a.wait(1000)
    ok(await done(), 'a tick just before closing reaches the server by itself, so another device sees it')
    await a.open()
    await a.task('Ticked by its name'); await a.wait()
    await a.row('todo', 'Ticked by its name').locator('.tx').click(); await a.reload(); await a.wait()
    ok((await s.snapshot()).todos.find(t => t.text === 'Ticked by its name').status === 'completed', 'a click on the name just before a reload')
    // Hidden, then shown again, as on a phone: it's saved once, and nothing ticks a second time.
    await a.task('Ticked, then hidden'); await a.wait(); await a.tick('todo', 'Ticked, then hidden')
    const kept = await a.p.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.visibilityState
      return Object.entries(localStorage).some(([k, v]) => k.endsWith('.outbox.v1') && v.includes('todo.setStatus')) // at that very moment
    })
    ok(kept, 'a tick is stored the moment the page is hidden'); await a.wait(1200)
    ok((await s.snapshot()).todos.find(t => t.text === 'Ticked, then hidden').status === 'completed', 'and stays ticked')
  },
  async 'a second browser'({ a, s, ok, errors, shot }) {
    const start = (await a.screen()).cols
    const grip = a.p.getByRole('button', { name: 'Move assignments' }); await grip.focus(); await a.p.keyboard.press('ArrowDown'); await a.wait()
    const moved = (await a.screen()).cols; ok(moved !== start, `the pane moved: ${moved}`)
    await a.settings('Calendar'); await a.p.getByRole('group', { name: 'Week starts on' }).or(a.p.getByLabel('Week starts on')).first().getByText('Monday').click(); await a.shut(); await a.wait(1500)
    const b = await visitor(s, errors); await b.open(); await b.wait(1000)
    const [x, y] = [await a.screen(), await b.screen()]
    ok(JSON.stringify(x) === JSON.stringify(y), `the same in both: ${JSON.stringify(x)} and ${JSON.stringify(y)}`); await shot('second', b.p)
    ok((await s.prefs()).weekStart === 1, 'Monday was saved')
    // Both open: each adds one, and one deletes what the other still shows.
    await a.task('From one'); await b.task('From two'); await b.menu('todo', 'Buy pens', 'Delete'); await a.wait(); await a.reload(); await b.reload()
    const [t, u] = [(await a.screen()).todo, (await b.screen()).todo]
    ok(t.join() === u.join() && ['From one', 'From two'].every(n => t.filter(q => q === n).length === 1) && !t.includes('Buy pens'), `both changes, once each: ${t} and ${u}`)
    await b.ctx.close()
  },
  async 'saves that fail'({ a, s, ok, shot }) {
    const note = a.p.locator('.data-note'), count = async t => (await s.snapshot()).todos.filter(x => x.text === t).length
    await s.stop(); await a.task('While it was off'); await note.waitFor()
    ok(/Offline/.test(await note.innerText()) && /sent later/.test(await note.innerText()), `it says so: ${await note.innerText()}`); await shot('off')
    await a.tick('todo', 'From one'); await a.wait(2500)
    await s.start(); await a.reload(); await a.wait(1000)
    ok(await count('While it was off') === 1 && (await s.snapshot()).todos.find(x => x.text === 'From one').status === 'completed', 'sent once the server is back')
    ok(await note.count() === 0, 'and the note is gone')
    ok((await s.snapshot()).assignments.length === 2, 'all the rest survived the stop')
    // The server took it, but the answer got lost.
    await a.p.route('**/api/mutations', async r => { await r.fetch(); await r.abort() }, { times: 1 })
    await a.task('Answer lost'); await a.wait(); await a.reload(); await a.wait()
    ok(await count('Answer lost') === 1 && (await a.screen()).todo.filter(t => t === 'Answer lost').length === 1, 'not twice when the answer is lost')
    for (const status of [500, 503]) {
      await a.p.route('**/api/mutations', r => r.fulfill({ status, body: 'no' }), { times: 1 })
      await a.task(`Error ${status}`); await a.wait(); ok(await note.count() === 1, `says so after a ${status}`)
      await a.reload(); await a.wait(); ok(await count(`Error ${status}`) === 1, `sent again after a ${status}`)
    }
  },
  // On a server of its own, beside the rest: it has to wait for the clock.
  async midnight({ s, ok, errors, shot }) {
    const lab = { id: 'lab', title: 'Lab report', course: 'Biology', dueAt: '2026-11-09T23:59:00-05:00', status: 'todo', completedAt: null, sortOrder: 0, source: 'manual' }
    await s.change([{ mid: 'm1', at: '2026-11-04T15:30:00Z', type: 'assignment.add', assignment: lab }])
    // Open since before midnight: it moves to the new day by itself.
    const late = await visitor(s, errors, 'America/New_York', Date.parse('2026-11-09T23:58:00-05:00')); await late.open()
    const head = () => late.p.locator('.wh.today').innerText().then(t => t.match(/\d+/)?.[0]), tag = () => late.row('assignments', 'Lab report').innerText()
    ok(await head() === '9', `today is the 9th: ${await head()}`); const before = await tag()
    ok(!/overdue|late/i.test(before), `due at 11:59 PM, not late at 11:58: ${before}`)
    await late.p.evaluate(() => { globalThis.skew = 180_000 }); await late.wait(31_000)
    ok(await head() === '10', `three minutes on, today is the 10th: ${await head()}`)
    ok(await tag() !== before, `and the assignment is no longer due today: ${await tag()}`); await shot('midnight', late.p)
    await late.task('After midnight'); await late.wait(); const made = (await s.snapshot()).todos.find(t => t.text === 'After midnight')
    ok(made?.createdAt.startsWith('2026-11-10T05:0'), `dated right: ${made?.createdAt}`); await late.ctx.close()
    // Another time zone: the same moments.
    const west = await visitor(s, errors, 'America/Los_Angeles'); await west.open()
    await west.p.getByRole('button', { name: /^Next week$/ }).click(); await west.wait()
    const there = (await west.screen()).week.find(w => w.includes('Lab report'))
    ok(there?.[0] === '1' && there.includes('8:59 PM'), `8:59 PM on Monday out west: ${there}`); await west.ctx.close()
  },
}

let failed = 0
async function go(server, names) {
  const s = await api(server), errors = []; await s.start()
  const a = await visitor(s, errors)
  for (const name of names) {
    const bad = [], shot = (n, p = a.p) => p.screenshot({ path: path.join(out, `real-${n}.png`) })
    try { await CHECKS[name]({ a, s, errors, shot, ok: (is, what) => { if (!is) bad.push(what) } }) } catch (e) { bad.push(`${e.message.split('\n').slice(0, 4).join(' ')} at line ${e.stack.match(/real-check\.mjs:\d+/g)?.map(x => x.split(':')[1])}`); await shot(`stuck-${name.replaceAll(' ', '-')}`).catch(() => {}) }
    bad.push(...errors.splice(0)); if (bad.length) failed++
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name}${bad.map(b => `\n     ${b}`).join('')}`)
  }
  await a.ctx.close(); await s.stop()
}
await Promise.all([go('week', Object.keys(CHECKS).filter(n => n !== 'midnight')), go('late', ['midnight'])])
await browser.close()
await new Promise(r => setTimeout(r, 1500)) // Windows lets go of the folder a moment after the API has gone
rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
process.exit(failed ? 1 : 0)
