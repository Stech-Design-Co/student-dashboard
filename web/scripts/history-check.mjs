// The History page, against the real API and a real browser: changes in words, undo, deleted items, how long it is kept, offline, two people, and every state pictured.
// Everyone is made up (Alex, Sam, an agent called Hermes) and everything runs in a temporary folder; no data of yours is touched.
// npm run history:check [part ...]   Pictures land in .shots/history-*.png. Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
import { chromium } from 'playwright-core'
import { execFile, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), root = path.resolve(web, '..')
const python = process.env.PYTHON ?? ['.venv/Scripts/python.exe', '.venv/bin/python'].map(p => path.join(root, 'api', p)).find(existsSync) ?? 'python'
const out = path.join(web, '.shots'), tmp = mkdtempSync(path.join(tmpdir(), 'history-')), app = path.join(tmp, 'app')
mkdirSync(out, { recursive: true })
process.env.VITE_DATA_SOURCE = 'http'
await build({ root: web, logLevel: 'error', build: { outDir: path.join(app, 'web', 'dist'), emptyOutDir: true } })
mkdirSync(path.join(app, 'api'))
for (const f of readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.py'))) cpSync(path.join(root, 'api', f), path.join(app, 'api', f))
cpSync(path.join(root, 'contracts'), path.join(app, 'contracts'), { recursive: true })

const freePort = () => new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
const run = promisify(execFile)
const PASS = 'made up for tests only'
const browser = await chromium.launch({ channel: 'msedge' })

/** A server of its own, with an empty database, and the browsers that visit it. */
async function world(name) {
  const port = await freePort(), origin = `http://localhost:${port}`, data = path.join(tmp, name.replace(/\W+/g, '-'))
  const env = { ...process.env, DATA_DIR: data, DASHBOARD_URL: origin, SMTP_HOST: '', SMTP_FROM: '' }, cwd = path.join(app, 'api')
  const server = spawn(python, ['-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', port, '--log-level', 'warning'], { cwd, env, stdio: 'inherit' })
  for (let i = 0; ; i++) {
    if (await fetch(`${origin}/api/health`).then(r => r.ok, () => false)) break
    if (i > 200) throw new Error(`the API did not start (${python})`)
    await new Promise(r => setTimeout(r, 150))
  }
  const errors = [], contexts = []
  return {
    origin, errors,
    invite: async () => /\n(http\S+#\S+)/.exec((await run(python, ['-m', 'login', 'invite'], { cwd, env })).stdout)[1],
    /** Makes entries older, as if they had been made then; only the database can. */
    age: (days, where = '1') => run(python, ['-c', `import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.execute('UPDATE history SET at = at - ${days * 86400} WHERE ' + sys.argv[2]); c.commit()`, path.join(data, 'dashboard.db'), where]),
    async page(options = {}) {
      const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 }, locale: 'en-US', ...options }); contexts.push(ctx)
      ctx.setDefaultTimeout(10_000)
      ctx.on('page', p => p.on('pageerror', e => errors.push(`page error: ${e.message}`)))
      return ctx.newPage()
    },
    async close() { for (const c of contexts) await c.close(); const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone },
  }
}

const wait = (p, ms = 400) => p.waitForTimeout(ms)
const ready = async p => { await p.locator('.cal-title').waitFor(); await wait(p, 600) }
const button = (p, name) => p.getByRole('button', { name, exact: true })
const field = (p, name) => p.getByLabel(name, { exact: true })

/** From an invite link to the dashboard. */
async function join(p, w, name) {
  await p.goto(await w.invite())
  await field(p, 'Username').fill(name); await field(p, 'Password').fill(PASS)
  await button(p, 'Create account').click()
  await ready(p)
}

/* Dates near today, so the words stay true whenever this runs. */
const at = (days, h = 12, m = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days, h, m).toISOString() }
const day = days => new Date(at(days)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const planDay = days => { const d = new Date(at(days)), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` }
const work = (id, title, due, course = 'Physics') => ({ id, title, course, dueAt: at(due, 23, 59), status: 'todo', completedAt: null, sortOrder: 0, source: 'canvas' })
const todo = (id, text) => ({ type: 'todo.add', todo: { id, text, status: 'todo', completedAt: null, sortOrder: 0, createdAt: at(0), source: 'manual' } })

/** A request from the page, as the person it shows. */
const api = (p, method, url, body) => p.evaluate(async ([method, url, body]) => {
  const res = await fetch(`/api${url}`, { method, headers: { 'X-Dashboard-User': JSON.parse(localStorage.getItem('sd.who')), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}, [method, url, body])
const snapshot = async p => (await api(p, 'GET', '/snapshot')).body
let mids = 0
/** Changes made on this device, without clicking through the dashboard. */
const send = async (p, ...list) => { const got = await api(p, 'POST', '/mutations', list.map(m => ({ mid: `check-${++mids}-${Math.random()}`, at: new Date().toISOString(), ...m }))); if (got.status !== 200) throw new Error(`mutations: ${JSON.stringify(got.body)}`) }

/** A key named Hermes, made over the API, and what it sends. */
async function agent(p, w) {
  const made = await api(p, 'POST', '/keys', { password: PASS, name: 'Hermes', may: 'import' })
  return async (kind, list) => {
    const res = await fetch(`${w.origin}/api/ingest/${kind}`, { method: 'POST', headers: { Authorization: `Bearer ${made.body.key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(list) })
    if (!res.ok) throw new Error(`import: ${res.status} ${await res.text()}`)
  }
}

const menu = async (p, item) => { await p.locator('.bp-me').click(); await wait(p, 250); await p.locator('.bp-profile').getByRole('button', { name: item, exact: true }).click() }
const nav = (p, name) => p.locator('.bp-nav').getByRole('button', { name, exact: true }).click()
/** Opens History; again if it is open, so it asks the server anew. */
async function history(p, view = 'Changes') {
  if (await p.locator('.hy').count()) { await nav(p, 'Home'); await p.locator('.cal-title').waitFor() }
  await menu(p, 'History')
  await p.locator('.hy').waitFor()
  if (view === 'Deleted') await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Deleted' }).click()
  await p.locator('.hy-keep, .hy-area .pg-group h3, .hy-failed').first().waitFor(); await wait(p, 500)
}

const runs = p => p.locator('.hy-run')
const runOf = (p, text) => runs(p).filter({ hasText: text }).first()
const rowText = l => l.locator('.hy-open').innerText().then(t => t.replace(/\s+/g, ' ').trim())
const said = p => p.locator('.hy-said').innerText()
const says = async (p, ok, text, after) => { await p.locator('.hy-said', { hasText: text }).waitFor({ timeout: 6000 }).catch(() => {}); ok((await said(p)).includes(text), `after ${after} it says ${JSON.stringify(await said(p))}, not ${JSON.stringify(text)}`) }
/** Where the keyboard is, by its name; after an action it must never be nowhere (BODY). */
const focused = p => p.evaluate(() => { const a = document.activeElement; return a === document.body ? 'BODY' : a.getAttribute('aria-label') || a.textContent })
const focus = async (p, ok, name, after) => { await wait(p, 300); const is = await focused(p); ok(is.startsWith(name), `focus after ${after}: ${JSON.stringify(is)}, not ${JSON.stringify(name)}`) }
const armed = p => p.locator('.hy .sig-act.danger')
/** Every entry's words, by its title. */
const entries = async run => Object.fromEntries(await run.locator('.hy-entry').evaluateAll(rows => rows.map(r => [`${r.querySelector('.hy-sign').textContent}${r.querySelector('.hy-title > span:last-child').textContent}`, r.querySelector('.hy-words').textContent])))
const open = async run => { await run.locator('.hy-open').click(); await run.locator('.hy-entry').first().waitFor() }

const PARTS = {
  async 'changes in words'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w, 'alex')
    await history(p)
    ok(await p.getByText('Nothing has changed yet.').count() === 1, 'a new account says nothing changed')
    await shot('empty', p)
    ok(await p.locator('.bp-nav [aria-current]').count() === 0, 'no sidebar item is marked')
    await p.locator('.bp-me').click(); await wait(p, 250)
    const items = (await p.locator('.bp-profile .cm-item').allInnerTexts()).map(t => t.trim())
    ok(items.join() === 'History,Import and export,Profile,Security,Appearance,All settings,Sign out', `the menu: ${items}`)
    // The docs and the code are linked from Settings > About, each in a tab of its own.
    await p.locator('.bp-profile').getByRole('button', { name: 'All settings' }).click(); await p.locator('.pop-nav').getByRole('button', { name: 'About' }).click(); await p.getByText('Designed by Stech in Portland, OR').waitFor()
    const out = await p.locator('.pop-body a').evaluateAll(l => l.map(e => `${e.innerText} ${e.href} ${e.target}`))
    ok(out.join() === 'Open the docs https://stech-design-co.github.io/student-dashboard/ _blank,View on GitHub https://github.com/Stech-Design-Co/student-dashboard _blank', `About: ${out}`)
    await p.locator('.bp-close').click(); await wait(p, 300); await p.locator('.bp-me').click(); await wait(p, 250)
    await p.keyboard.press('Escape'); await nav(p, 'Assignments'); await wait(p)
    ok(await p.locator('.hy').count() === 0 && await p.locator('.assignments-pg').count() === 1, 'the sidebar leads away')
    await nav(p, 'Home'); await ready(p)
    // A change in the browser, seen on opening the page again.
    await p.locator('#add-task').fill('Buy graph paper'); await p.locator('#add-task').press('Enter'); await wait(p)
    await history(p)
    ok(await rowText(runs(p).first()).then(t => /^You, Edge on Windows .*\+ ?added Buy graph paper, to-do$/.test(t)), `one new to-do: ${await rowText(runs(p).first())}`)
    ok(await p.locator('.hy h3').first().textContent() === 'Today', 'under Today')
    await nav(p, 'Home'); await p.locator('.pn-c.todo li', { hasText: 'Buy graph paper' }).locator('.cb-box').click(); await wait(p, 900)
    await history(p)
    ok(await rowText(runs(p).first()).then(t => t.includes('1 added, 1 resolved')), `the same device's changes are one run: ${await rowText(runs(p).first())}`)

    const hermes = await agent(p, w)
    await hermes('assignments', [work('lab', 'Lab report', 6), work('ps', 'Problem set 4', 9, 'Calculus')])
    await hermes('assignments', [work('lab', 'Lab report', 8), work('ps', 'Problem set 4', 9, 'Calculus')])
    await history(p)
    ok(await rowText(runs(p).nth(0)).then(t => t.startsWith('Hermes ') && t.endsWith(`changed Lab report, due ${day(6)} → ${day(8)}`)), `the import that moved a date: ${await rowText(runs(p).nth(0))}`)
    ok(await rowText(runs(p).nth(1)).then(t => t.startsWith('Hermes ') && t.endsWith('2 added')), `the first import: ${await rowText(runs(p).nth(1))}`)
    const two = runs(p).nth(1), head = two.locator('.hy-open')
    ok(await head.getAttribute('aria-expanded') === 'false', 'shut')
    await head.focus(); await p.keyboard.press('Enter'); await two.locator('.hy-entry').first().waitFor()
    ok(await head.getAttribute('aria-expanded') === 'true', 'open')
    const got = await entries(two)
    ok(got['+Lab report'] === `due ${day(6)}` && got['+Problem set 4'] === `due ${day(9)}`, `its entries: ${JSON.stringify(got)}`)
    ok(await two.locator('button', { hasText: 'undo' }).count() === 3, 'the run and each entry have an undo')
    await p.keyboard.press('Tab'); ok(await focused(p) === await two.locator('.hy-do button').first().getAttribute('aria-label'), `Tab goes to the run's undo: ${await focused(p)}`)
    await p.keyboard.press('Tab'); ok((await focused(p)).startsWith('Undo: '), `then to the first entry's: ${await focused(p)}`)
    ok(await p.locator(':focus').evaluate(e => getComputedStyle(e).outlineStyle !== 'none'), 'focus shows')

    // Every kind of detail has words.
    const event = { id: 'ev', title: 'Study group', startsAt: at(3, 10), endsAt: at(3, 11), allDay: false, calendarId: 'cal-personal', notes: null, kind: 'other', source: 'manual' }
    const exam = { id: 'ex', title: 'Midterm', course: 'Calculus', startsAt: at(12, 10), endsAt: at(12, 11), location: 'Hall A', status: 'todo', completedAt: null, source: 'manual' }
    await send(p, { type: 'event.add', event }, { type: 'exam.add', exam }, { type: 'class.add', name: 'Chemistry' }, todo('t1', 'Email the tutor'), todo('t2', 'Old flyer'))
    await p.evaluate(() => fetch('/api/session', { method: 'DELETE' })) // a session of its own, so what follows is a run of its own
    await p.evaluate(password => fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'alex', password }) }), PASS)
    await w.age(1)
    await send(p, { type: 'event.update', targetId: 'ev', patch: { startsAt: at(3, 14), endsAt: at(3, 15), title: 'Study hall', notes: 'Bring notes' } }, { type: 'exam.update', targetId: 'ex', patch: { location: 'Hall B' } },
      { type: 'class.rename', from: 'Chemistry', to: 'Organic chemistry' }, { type: 'todo.rename', targetId: 't1', text: 'Write to the tutor' }, { type: 'todo.delete', targetId: 't2' },
      { type: 'plan.put', ref: 'todo:t1', day: planDay(1), before: null })
    await send(p, { type: 'plan.length', ref: 'todo:t1', minutes: 45 })
    await send(p, { type: 'plan.rename', ref: 'todo:t1', title: 'Tutor mail' })
    await send(p, { type: 'plan.remove', ref: 'todo:t1' })
    await history(p)
    const mine = runs(p).first(); await open(mine)
    const all = await mine.locator('.hy-entry').evaluateAll(rows => rows.map(r => r.textContent.replace(/undo$/, '')))
    for (const want of [`~changed Study hall`, `renamed from “Study group”`, 'time 10–11 AM → 2–3 PM', 'notes', 'room Hall A → Hall B', '−deleted Old flyer', `+added Write to the tutor`, `planned for ${day(1)}`, 'length 45 min', 'renamed in the plan', 'taken off the plan', '+added Organic chemistry', '−removed Chemistry'])
      ok(all.some(t => t.includes(want)), `no entry says ${JSON.stringify(want)}: ${JSON.stringify(all)}`)
    const text = await p.locator('.hy').innerText()
    ok(!/check-\d|todo:t|cal-personal|[{}]|changed Tutor mail changed/.test(text), 'no ids or JSON')
    ok(await p.locator('.hy h3').allTextContents().then(t => t.join() === 'Today,Yesterday'), `days: ${await p.locator('.hy h3').allTextContents()}`)
    await shot('open', p)
  },

  async undo({ w, ok, shot }) {
    const p = await w.page(); await join(p, w, 'alex')
    const hermes = await agent(p, w)
    await hermes('assignments', [work('lab', 'Lab report', 6), work('ps', 'Problem set 4', 9, 'Calculus'), work('es', 'Essay draft', 10, 'English')])
    await hermes('assignments', [work('lab', 'Lab report', 8), work('ps', 'Problem set 4', 9, 'Calculus'), work('es', 'Essay draft', 10, 'English')])
    await send(p, { type: 'assignment.setStatus', targetId: 'lab', status: 'completed' })
    await history(p)
    const moved = runOf(p, `due ${day(6)} → ${day(8)}`), undoMoved = moved.locator('.hy-do button')
    const posts = []; p.on('request', r => { if (r.url().endsWith('/history/undo')) posts.push(r.postDataJSON()) })
    // One entry, so no second press. The date goes back; my tick stays.
    await undoMoved.focus(); await p.keyboard.press('Enter'); await says(p, ok, '1 undone', 'undoing the moved date')
    let lab = (await snapshot(p)).assignments.find(a => a.id === 'lab')
    ok(Date.parse(lab.dueAt) === Date.parse(at(6, 23, 59)) && lab.status === 'completed', `date back, tick kept: ${JSON.stringify(lab)}`)
    await focus(p, ok, 'Undo: Lab report', 'undoing one change')
    ok(await runs(p).first().locator('.hy-who').textContent() === 'Undo, Edge on Windows', 'the undo is a run of its own'); ok((await rowText(runs(p).first())).includes('changed back'), `told by what it did: ${await rowText(runs(p).first())}`)
    await nav(p, 'Home'); await ready(p)
    ok((await snapshot(p)).assignments.length === 3, 'three still')
    // Undo of an undo.
    await history(p)
    await runOf(p, 'Undo, Edge').locator('.hy-do button').click(); await says(p, ok, '1 undone', 'undoing the undo')
    lab = (await snapshot(p)).assignments.find(a => a.id === 'lab')
    ok(Date.parse(lab.dueAt) === Date.parse(at(8, 23, 59)) && lab.status === 'completed', `the date is moved again: ${lab.dueAt}`)

    // A whole import: two presses, and what was changed since is left alone and named.
    const first = runOf(p, '3 added'), all = first.locator('.hy-do button'), n = posts.length
    await all.click(); await wait(p)
    ok(posts.length === n && await armed(p).count() === 1, 'one press only asks')
    ok(await said(p) === 'Takes back these 3 changes. What was changed again since stays.', `and says what the second does: ${await said(p)}`)
    ok((await armed(p).getAttribute('aria-label')).startsWith('Click again to undo: Hermes, '), `armed: ${await armed(p).getAttribute('aria-label')}`)
    ok((await snapshot(p)).assignments.length === 3, 'nothing undone yet')
    await shot('armed', p)
    await armed(p).click(); await says(p, ok, '2 undone, 1 left alone', 'undoing the import')
    ok((await said(p)).includes('Lab report, it was changed since'), `which and why: ${await said(p)}`)
    ok((await snapshot(p)).assignments.map(a => a.id).join() === 'lab', `only the touched one is left: ${(await snapshot(p)).assignments.map(a => a.id)}`)
    ok(JSON.stringify(posts.at(-1)).includes('run'), 'by run')
    ok((await focused(p)).startsWith('Undo: Hermes'), `focus after undoing a run: ${await focused(p)}`)
    await shot('left', p)
    // One entry out of a run, from the open run.
    await open(runOf(p, '2 removed'))
    await runOf(p, '2 removed').locator('.hy-entry', { hasText: 'Essay draft' }).locator('button').click(); await says(p, ok, '1 undone', 'undoing one entry of a run')
    ok((await snapshot(p)).assignments.map(a => a.id).sort().join() === 'es,lab', `that one only: ${(await snapshot(p)).assignments.map(a => a.id)}`)
    await focus(p, ok, 'Undo: Essay draft', 'undoing an entry')
    // Home shows it without a reload.
    await nav(p, 'Home'); await wait(p, 800)
    ok(await p.locator('.pn-c.assignments').getByText('Essay draft').count() === 1, 'the dashboard has it')
  },

  async deleted({ w, ok, shot }) {
    const p = await w.page(); await join(p, w, 'alex')
    await history(p, 'Deleted')
    ok(await p.getByText('Nothing deleted.').count() === 1, 'empty, in words')
    await shot('nothing-deleted', p)
    await nav(p, 'Home'); await ready(p)
    await send(p, todo('a', 'Return the library book'), todo('b', 'Old flyer'), todo('c', 'Pay the lab fee'), { type: 'assignment.add', assignment: { ...work('lab', 'Lab report', 6), source: 'manual' } })
    for (const id of ['a', 'b', 'c']) await send(p, { type: 'todo.delete', targetId: id })
    await send(p, { type: 'assignment.delete', targetId: 'lab' })
    await p.reload(); await ready(p)
    await history(p, 'Deleted')
    const rows = p.locator('.hy-gone'), titles = () => rows.locator('.hy-title').allTextContents()
    ok((await titles()).join() === 'Lab report,Pay the lab fee,Old flyer,Return the library book', `newest first: ${await titles()}`)
    const meta = (await rows.first().innerText()).replace(/\s+/g, ' ')
    ok(/Assignment Today, \d.* You, Edge on Windows/.test(meta), `kind, when, who: ${meta}`)
    await shot('deleted', p)
    let asked = 0; p.on('request', r => { if (r.url().endsWith('/history/undo') || r.method() === 'DELETE') asked++ })
    await button(p, 'Restore: Pay the lab fee').focus(); await p.keyboard.press('Enter'); await says(p, ok, 'Restored: Pay the lab fee', 'restoring')
    await focus(p, ok, 'Restore: Old flyer', 'restoring')
    ok((await titles()).length === 3, `it left the list: ${await titles()}`)
    await button(p, 'Erase: Old flyer').click(); await wait(p)
    ok(asked === 1 && (await titles()).length === 3, 'one press only asks')
    ok(await armed(p).getAttribute('aria-label') === 'Click again to erase: Old flyer' && (await said(p)).includes('Erases “Old flyer” and its history. This can’t be undone.'), `and says what: ${await said(p)}`)
    await armed(p).click(); await says(p, ok, 'Erased for good. Daily copies keep it for up to 14 days.', 'erasing')
    ok((await titles()).join() === 'Lab report,Return the library book', `gone: ${await titles()}`)
    await focus(p, ok, 'Restore: Return the library book', 'erasing')
    ok(!JSON.stringify((await api(p, 'GET', '/history')).body).includes('Old flyer'), 'gone from the history too')
    await shot('erased', p)
    // The last row goes: the focus goes to the heading.
    await button(p, 'Restore: Return the library book').click(); await says(p, ok, 'Restored: Return the library book', 'restoring the last row')
    await focus(p, ok, 'Deleted items', 'restoring the last row')
    await button(p, 'Erase all deleted items').click(); await wait(p)
    ok((await titles()).length === 1 && (await said(p)).includes('Erases 1 item and all'), `erase all asks: ${await said(p)}`)
    await armed(p).click(); await p.getByText('Nothing deleted.').waitFor()
    await focus(p, ok, 'Deleted items', 'erasing all')
    // Restored things are on Home without a reload.
    await nav(p, 'Home'); await wait(p, 800)
    const home = await p.locator('.pn-c.todo').innerText()
    ok(home.includes('Pay the lab fee') && home.includes('Return the library book'), `on Home: ${home}`)
  },

  async 'keeping time and a long list'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w, 'alex')
    const hermes = await agent(p, w)
    for (let i = 1; i <= 33; i++) await hermes('assignments', [work('lab', `Lab report ${i}`, 6)])
    await history(p)
    ok(await runs(p).count() === 30, `thirty at first: ${await runs(p).count()}`)
    await button(p, 'Show older changes').click(); await wait(p, 800)
    ok(await runs(p).count() === 33 && await button(p, 'Show older changes').count() === 0, `all of them: ${await runs(p).count()}`)
    ok((await focused(p)).includes('Lab report 3'), `focus after showing older: ${await focused(p)}`)
    // An undo keeps what is on screen.
    await runs(p).first().locator('.hy-do button').click(); await says(p, ok, '1 undone', 'undoing the newest'); await wait(p, 800)
    ok(await runs(p).count() === 34, `still as far down: ${await runs(p).count()}`)

    const choice = name => p.getByRole('group', { name: 'Keep history for' }).getByRole('button', { name, exact: true })
    ok(await choice('Forever').getAttribute('aria-pressed') === 'true', 'forever to start with')
    await choice('1 year').click(); await says(p, ok, 'History is kept for 1 year.', 'a choice that removes nothing')
    ok(await p.locator('.hy-ask').count() === 0, 'so no question')
    await focus(p, ok, '1 year', 'choosing 1 year')
    await w.age(200, "id <= (SELECT min(id) + 11 FROM history WHERE kind = 'assignments')")
    await history(p)
    await choice('90 days').click(); const ask = p.locator('.hy-ask'); await ask.waitFor()
    ok((await ask.innerText()).includes('This removes 12 older entries for good.'), `asks with the number: ${await ask.innerText()}`)
    await focus(p, ok, 'keep them', 'choosing 90 days')
    await ask.scrollIntoViewIfNeeded(); await shot('keep-ask', p)
    const count = async () => (await api(p, 'GET', '/history/settings')).body
    await p.keyboard.press('Enter'); await focus(p, ok, '1 year', 'keeping them')
    ok((await count()).days === 365 && (await count()).removes['90'] === 12 && await ask.count() === 0, `nothing removed: ${JSON.stringify(await count())}`)
    await choice('90 days').click(); await ask.waitFor(); await button(p, 'Remove the older entries').click()
    await says(p, ok, 'History is kept for 90 days.', 'removing them')
    await focus(p, ok, '90 days', 'removing them')
    ok((await count()).days === 90 && (await count()).removes['90'] === 0, `removed: ${JSON.stringify(await count())}`)
  },

  async 'offline and errors'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w, 'alex')
    await send(p, todo('a', 'Return the library book'))
    await p.route('**/api/history**', r => r.abort())
    await history(p)
    ok((await p.locator('.hy-failed').innerText()).includes('Can’t reach the server.'), 'says what is wrong')
    await shot('error', p)
    await p.unroute('**/api/history**')
    await button(p, 'try again').click(); await runs(p).first().waitFor()
    ok(await p.locator('.hy-failed').count() === 0, 'and recovers')
    await focus(p, ok, 'Today', 'trying again')
    // The undo itself can't be sent: said, and the list stays.
    await p.route('**/api/history/undo', r => r.abort())
    await runs(p).first().locator('.hy-do button').click(); await says(p, ok, 'Can’t reach the server.', 'an undo that can’t be sent')
    ok(await runs(p).count() === 1, 'the list stays')
    await focus(p, ok, 'Undo: Return the library book', 'an undo that failed')
    await p.unroute('**/api/history/undo')
    // Something still waiting here: nothing is undone.
    await nav(p, 'Home'); await ready(p)
    await p.route('**/api/mutations', r => r.abort())
    await p.locator('#add-task').fill('Typed offline'); await p.locator('#add-task').press('Enter'); await wait(p)
    await history(p)
    let posted = 0; p.on('request', r => { if (r.url().endsWith('/history/undo')) posted++ })
    await runs(p).first().locator('.hy-do button').click(); await says(p, ok, '1 change hasn’t reached the server yet, so nothing was undone.', 'undo with a change waiting')
    ok(!posted && (await snapshot(p)).todos.length === 1, 'and nothing was sent')
    await shot('waiting', p)
    // With the server there again, the waiting change goes first.
    await p.unroute('**/api/mutations')
    await history(p)
    ok(await runs(p).first().innerText().then(t => t.includes('2 added')), `what waited shows: ${await runs(p).first().innerText()}`)
  },

  async 'two people'({ w, ok }) {
    const alex = await w.page(); await join(alex, w, 'alex')
    await send(alex, todo('a', 'Alex’s errand'), todo('b', 'Alex’s other errand'))
    await send(alex, { type: 'todo.delete', targetId: 'b' })
    const run = (await api(alex, 'GET', '/history')).body.runs[0].run
    const sam = await w.page(); await join(sam, w, 'sam')
    await history(sam)
    ok(await sam.getByText('Nothing has changed yet.').count() === 1 && !(await sam.locator('body').innerText()).includes('Alex’s'), 'Sam sees nothing of Alex’s')
    await history(sam, 'Deleted')
    ok(await sam.getByText('Nothing deleted.').count() === 1, 'nor in Deleted')
    ok((await api(sam, 'GET', `/history/${run}`)).status === 404 && (await api(sam, 'POST', '/history/undo', { run })).status === 404, 'and Alex’s run is unknown to Sam')
  },

  /** Joining two classes can be taken back from History, so Settings no longer says it can't. */
  async 'joining classes'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex')
    await send(p, { type: 'class.add', name: 'Maths' }, { type: 'class.add', name: 'Math' })
    await p.reload(); await ready(p)
    await menu(p, 'All settings'); await p.locator('.pop-nav >> text=Classes').click()
    await button(p, 'Rename Maths').click(); await field(p, 'New name for Maths').fill('Math'); await p.keyboard.press('Enter')
    const text = await p.locator('.cls-ask').innerText()
    ok(text.includes('You can undo this from History.') && !text.includes('can’t be undone'), text)
  },
}

/* Every state, at the laptop, the monitor and two phones; nothing may scroll sideways, a phone's targets are 44px, and columns stay in line. */
const SIZES = { laptop: [1707, 903, 1.5], monitor: [2560, 1277, 1], phone: [390, 844, 2], small: [360, 740, 2] }
for (const mode of ['dark', 'light']) PARTS[`looks ${mode}`] = async ({ w, ok, shot }) => {
  const first = await w.page(); await join(first, w, 'alex')
  const hermes = await agent(first, w)
  const week = [work('lab', 'Lab report', 6), work('ps', 'Problem set 4', 9, 'Calculus'), work('es', 'Essay draft on the causes of the industrial revolution, with a bibliography and two primary sources', 10, 'History')]
  await hermes('assignments', week)
  await w.age(6)
  await send(first, todo('t', 'Buy graph paper'), todo('u', 'Old flyer'), todo('v', 'Pay the lab fee'))
  await w.age(1, 'kind = \'todos\'')
  await send(first, { type: 'todo.delete', targetId: 'u' }, { type: 'todo.delete', targetId: 'v' })
  await hermes('assignments', [{ ...week[0], dueAt: at(8, 23, 59) }, week[1], week[2]])
  await send(first, { type: 'assignment.setStatus', targetId: 'lab', status: 'completed' }, { type: 'plan.put', ref: 'assignment:ps', day: planDay(0), before: null })
  await first.context().close()
  for (const [size, [width, height, deviceScaleFactor]] of Object.entries(SIZES)) {
    const p = await w.page({ viewport: { width, height }, deviceScaleFactor })
    await p.addInitScript(mode => { if (location.protocol !== 'about:' && !localStorage.getItem('sd.look')) localStorage.setItem('sd.look', JSON.stringify({ mode })) }, mode)
    await p.goto(w.origin); await field(p, 'Username').fill('alex'); await field(p, 'Password').fill(PASS); await field(p, 'Password').press('Enter'); await ready(p)
    await p.locator('.bp-me').scrollIntoViewIfNeeded(); await p.locator('.bp-me').click(); await wait(p, 250)
    const theme = p.locator('.bp-profile').getByRole('button', { name: mode === 'light' ? 'Light' : 'Dark' })
    if (await theme.getAttribute('aria-pressed') !== 'true') await theme.click()
    await p.keyboard.press('Escape'); await wait(p, 1000)
    const see = async name => {
      await wait(p, 500)
      const wide = await p.evaluate(() => [...document.querySelectorAll('.hy, .hy *')].filter(e => !e.closest('.sr-only, .sig-said, .drift') && e.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).map(e => e.className))
      ok(!wide.length && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.hy .list-scroll')].every(e => e.scrollWidth <= e.clientWidth + 1)), `${size} ${name} scrolls sideways: ${wide.slice(0, 4)}`)
      if (width < 720) {
        const small = await p.evaluate(() => [...document.querySelectorAll('.hy button')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e => `${e.className} ${Math.round(e.getBoundingClientRect().height)}`))
        ok(!small.length, `${size} ${name}: under 44px ${small}`)
      }
      await shot(`${name}-${size}-${mode}`, p)
    }
    /** The left edges (or right ones) that one column's cells have. */
    const edges = (selector, side) => p.evaluate(([selector, side]) => [...new Set([...document.querySelectorAll(selector)].map(e => Math.round(e.getBoundingClientRect()[side])))], [selector, side])
    const toTop = () => p.evaluate(() => { scrollTo(0, 0); for (const e of document.querySelectorAll('.hy .list-scroll')) e.scrollTop = 0 })
    await history(p); await see('changes')
    if (width > 1100) {
      for (const [cell, side] of [['.hy-open .hy-who', 'left'], ['.hy-open .hy-time', 'right'], ['.hy-open .hy-what', 'left'], ['.hy-run > .hy-row > .hy-do', 'right']])
        ok((await edges(cell, side)).length === 1, `${size}: ${cell} is not in line: ${await edges(cell, side)}`)
    }
    await open(runOf(p, '3 added'))
    if (width > 1100) ok((await edges('.hy-words, .hy-open .hy-what', 'left')).length === 1, `${size}: an entry's words don't stand under "what": ${await edges('.hy-words, .hy-open .hy-what', 'left')}`)
    await see('open')
    await runOf(p, '3 added').locator(':scope > .hy-row > .hy-do button').click(); await see('armed')
    await p.locator('.hy-keep').scrollIntoViewIfNeeded(); await see('foot')
    await p.route('**/api/history/undo', r => r.fulfill({ json: { undone: 20, left: [{ title: 'Lab report', why: 'changed since: due date' }] } }))
    await toTop()
    const last = runs(p).first().locator(':scope > .hy-row > .hy-do button'); await last.click()
    if (await last.getAttribute('class').then(c => c.includes('danger'))) await last.click()
    await says(p, ok, '20 undone, 1 left alone', 'the pictured undo'); await see('left')
    await p.unroute('**/api/history/undo')
    await history(p, 'Deleted')
    if (width > 1100) for (const cell of ['.hy-kind', '.hy-when', '.hy-gone .hy-who']) ok((await edges(cell, 'left')).length === 1, `${size}: ${cell} is not in line: ${await edges(cell, 'left')}`)
    await see('deleted')
    await p.context().close()
  }
}

const only = process.argv.slice(2)
let failed = 0
async function go(name) {
  const bad = [], began = Date.now()
  let w
  try {
    w = await world(name)
    const shot = (n, p) => p.screenshot({ path: path.join(out, `history-${n}.png`) })
    await PARTS[name]({ w, shot, ok: (is, what) => { if (!is) bad.push(what) } })
  } catch (e) {
    bad.push(`${e.message.split('\n').slice(0, 6).join(' ')} at line ${e.stack.match(/history-check\.mjs:\d+/g)?.map(x => x.split(':').at(-1))}`)
  }
  if (w) { bad.push(...w.errors); await w.close() }
  if (bad.length) failed++
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name} (${Math.round((Date.now() - began) / 1000)} s)${bad.map(b => `\n     ${b}`).join('')}`)
}
const queue = Object.keys(PARTS).filter(n => !only.length || only.some(o => n.includes(o)))
await Promise.all(Array.from({ length: 5 }, async () => { while (queue.length) await go(queue.shift()) }))
await browser.close()
await new Promise(r => setTimeout(r, 1500)) // Windows lets go of the folder a moment after the API has gone
rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
process.exit(failed ? 1 : 0)
