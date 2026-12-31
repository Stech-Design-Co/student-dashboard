// The Import and export page, against the real API and a real browser: there and back, pasted tables, choices, a lost connection, two people, 2,000 rows and every state pictured.
// Everyone is made up (Alex, Sam) and everything runs in a temporary folder; no data of yours is touched.
// npm run import:check [part ...]   Pictures land in .shots/import-*.png (SHOTS=... for elsewhere). Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
import { chromium } from 'playwright-core'
import { execFile, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), root = path.resolve(web, '..')
const python = process.env.PYTHON ?? ['.venv/Scripts/python.exe', '.venv/bin/python'].map(p => path.join(root, 'api', p)).find(existsSync) ?? 'python'
const out = path.resolve(process.env.SHOTS ?? path.join(web, '.shots')), tmp = mkdtempSync(path.join(tmpdir(), 'import-')), app = path.join(tmp, 'app')
mkdirSync(out, { recursive: true })
process.env.VITE_DATA_SOURCE = 'http'
await build({ root: web, logLevel: 'error', build: { outDir: path.join(app, 'web', 'dist'), emptyOutDir: true } })
mkdirSync(path.join(app, 'api'))
for (const f of readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.py'))) cpSync(path.join(root, 'api', f), path.join(app, 'api', f))
cpSync(path.join(root, 'contracts'), path.join(app, 'contracts'), { recursive: true })

// An exported workbook as someone's spreadsheet app would save it after an edit (as api/test_sheet.py does it).
// argv: in out edits(JSON: [[tab, row, column, value or {"date": "..."}]]) drop-the-hidden-tab
const EDIT = path.join(tmp, 'edit.py')
writeFileSync(EDIT, `
import json, sys
from datetime import date, datetime, time
import python_calamine, xlsxwriter
src, dst, edits, drop = sys.argv[1], sys.argv[2], json.loads(sys.argv[3]), sys.argv[4] == "1"
book = python_calamine.load_workbook(src)
tabs = {n: book.get_sheet_by_name(n).to_python(skip_empty_area=False) for n in book.sheet_names}
for tab, row, col, v in edits:
    r = tabs[tab][row]
    r[col] = date.fromisoformat(v["date"]) if isinstance(v, dict) else v
if drop:
    del tabs["dashboard data"]
out = xlsxwriter.Workbook(dst)
looks = {date: out.add_format({"num_format": "yyyy-mm-dd"}), time: out.add_format({"num_format": "hh:mm"}), datetime: out.add_format({"num_format": "yyyy-mm-dd hh:mm"})}
for name, rows in tabs.items():
    t = out.add_worksheet(name)
    if name == "dashboard data":
        t.hide()
    for i, row in enumerate(rows):
        for j, v in enumerate(row):
            if isinstance(v, str):
                t.write_string(i, j, v)
            elif v is not None:
                t.write(i, j, v, looks.get(type(v)))
out.close()
`)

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
    origin, errors, dir: data,
    invite: async () => /\n(http\S+#\S+)/.exec((await run(python, ['-m', 'login', 'invite'], { cwd, env })).stdout)[1],
    async page(options = {}) {
      const ctx = await browser.newContext({ viewport: { width: 1536, height: 864 }, locale: 'en-US', acceptDownloads: true, ...options }); contexts.push(ctx)
      ctx.setDefaultTimeout(15_000)
      ctx.on('page', p => p.on('pageerror', e => errors.push(`page error: ${e.message}`)))
      return ctx.newPage()
    },
    async close() { for (const c of contexts) await c.close(); const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone },
  }
}

const wait = (p, ms = 350) => p.waitForTimeout(ms)
const button = (p, name) => p.getByRole('button', { name, exact: true })
const field = (p, name) => p.getByLabel(name, { exact: true })
const ready = async p => { await p.locator('.cal-title, .im, .hy').first().waitFor(); await wait(p, 600) }
async function join(p, w, name) {
  await p.goto(await w.invite())
  await field(p, 'Username').fill(name); await field(p, 'Password').fill(PASS)
  await button(p, 'Create account').click()
  await ready(p)
}
const api = (p, method, url, body) => p.evaluate(async ([method, url, body]) => {
  const res = await fetch(`/api${url}`, { method, headers: { 'X-Dashboard-User': JSON.parse(localStorage.getItem('sd.who')), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) })
  return { status: res.status, body: await res.json() }
}, [method, url, body])
const snapshot = async p => (await api(p, 'GET', '/snapshot')).body
let mids = 0
const send = async (p, ...list) => { const got = await api(p, 'POST', '/mutations', list.map(m => ({ mid: `check-${++mids}-${Math.random()}`, at: new Date().toISOString(), ...m }))); if (got.status !== 200) throw new Error(`mutations: ${JSON.stringify(got.body)}`) }

/* Dates a year on, so they are ahead whenever this runs. */
const YEAR = new Date().getFullYear() + 1, Y = `, ${YEAR}`
const iso = (month, day, h = 23, m = 59) => new Date(YEAR, month - 1, day, h, m).toISOString()
const work = (id, title, month, day, course = 'Physics') => ({ type: 'assignment.add', assignment: { id, title, course, dueAt: iso(month, day), status: 'todo', completedAt: null, sortOrder: 0, source: 'manual' } })
const fill = p => send(p, work('a1', 'Essay 2', 3, 1, 'English'), work('a2', 'Lab report', 3, 4), work('a3', 'Problem set 4', 3, 6, 'Calculus'),
  { type: 'exam.add', exam: { id: 'x1', title: 'Midterm', course: 'Physics', startsAt: iso(3, 12, 10, 0), endsAt: iso(3, 12, 11, 30), location: 'Hall A', status: 'todo', completedAt: null, source: 'manual' } },
  { type: 'event.add', event: { id: 'e1', title: 'Study group', startsAt: iso(3, 9, 16, 0), endsAt: iso(3, 9, 17, 0), allDay: false, calendarId: 'cal-personal', notes: null, kind: 'other', source: 'manual' } },
  { type: 'todo.add', todo: { id: 't1', text: 'Email the tutor', status: 'todo', completedAt: null, sortOrder: 0, createdAt: iso(1, 2, 9, 0), source: 'manual' } })

const menu = async (p, item) => { await p.locator('.bp-me').click(); await wait(p, 250); await p.locator('.bp-profile').getByRole('button', { name: item, exact: true }).click() }
/** Opens the page fresh. */
async function open(p) {
  if (await p.locator('.im').count()) { await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click(); await p.locator('.cal-title').waitFor() }
  await menu(p, 'Import and export')
  await p.locator('.im-start').waitFor(); await wait(p)
}
const heading = p => p.locator('.im h3').first()
const paste = async (p, text) => { await field(p, 'or paste rows from a table').fill(text); await button(p, 'Preview').click(); await p.locator('.im-counts').waitFor() }
const counts = async p => (await p.locator('.im-counts').innerText()).replace(/^.*?: /, '')
const rows = (p, group) => p.locator(`.im-${group} .im-row`)
const texts = async l => (await l.allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim())
const importButton = p => p.locator('.im-go')
const result = p => p.locator('.im-done')
const focused = p => p.evaluate(() => { const a = document.activeElement; return a === document.body ? 'BODY' : a.getAttribute('aria-label') || a.closest('label')?.textContent.trim() || a.textContent.trim() })
/** Choosing in a field of our own. */
const choose = async (p, combo, option) => { await p.getByRole('combobox', { name: combo, exact: true }).click(); await p.getByRole('option', { name: option, exact: true }).click(); await wait(p, 700) }
const upload = async (p, name, buffer) => { await p.locator('.im input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(buffer) }) }
async function exported(p, w, to) {
  const [download] = await Promise.all([p.waitForEvent('download'), button(p, 'Export').click()])
  const file = path.join(w.dir, to)
  await download.saveAs(file)
  return { file, name: download.suggestedFilename() }
}
const edit = async (w, from, edits, drop = false) => { const to = path.join(w.dir, `edited-${++mids}.xlsx`); await run(python, [EDIT, from, to, JSON.stringify(edits), drop ? '1' : '0']); return to }
const noScroll = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

const PARTS = {
  async 'there and back'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await fill(p); await p.reload(); await ready(p)
    await open(p)
    const made = await exported(p, w, 'out.xlsx')
    ok(/^dashboard-\d{4}-\d\d-\d\d\.xlsx$/.test(made.name), `the file's name: ${made.name}`)
    ok((await p.locator('.im-start section').first().innerText()).includes('Saved'), 'says it was saved')
    await p.locator('.im input[type=file]').setInputFiles(made.file)
    await p.locator('.im-counts').waitFor()
    ok(await counts(p) === '6 unchanged', `unchanged: ${await counts(p)}`)
    ok(await importButton(p).innerText() === 'Import 0' && await importButton(p).getAttribute('aria-disabled') === 'true', 'nothing to import')
    ok(await focused(p) === 'Before anything is saved', `focus on the preview: ${await focused(p)}`)
    await button(p, 'choose something else').click()
    // One cell: the lab report's due date.
    const row = 2 // assignments are by due date: Essay 2, Lab report, Problem set 4
    const file = await edit(w, made.file, [['Assignments', row, 2, { date: `${YEAR}-03-08` }]])
    await p.locator('.im input[type=file]').setInputFiles(file)
    await p.locator('.im-counts').waitFor()
    ok(await counts(p) === '1 changed, 5 unchanged', `one cell: ${await counts(p)}`)
    ok((await texts(rows(p, 'change'))).join().includes(`Lab report due Mar 4${Y} → Mar 8${Y}`), `told: ${await texts(rows(p, 'change'))}`)
        ok(!await p.locator('.im-warn').count(), 'no warning with the hidden tab')
    ok((await texts(rows(p, 'change')))[0].includes('Assignment row 3') && !(await texts(rows(p, 'change')))[0].includes('Assignments'), 'the tab’s name isn’t said twice')
    ok(await p.locator('.im-cols').count() === 0, 'our own file hides the columns')
    await button(p, 'Columns of Assignments').click()
    ok(await p.locator('.im-cols li').count() === 6, `the columns button: ${await p.locator('.im-cols li').count()}`)
    const before = await snapshot(p)
    await importButton(p).click(); await result(p).waitFor()
    ok(await result(p).innerText() === '1 imported' && await focused(p) === '1 imported', `the result: ${await result(p).innerText()}, focus ${await focused(p)}`)
    const after = await snapshot(p)
    const changed = after.assignments.filter(a => JSON.stringify(a) !== JSON.stringify(before.assignments.find(b => b.id === a.id)))
    ok(changed.length === 1 && changed[0].id === 'a2' && new Date(changed[0].dueAt).getDate() === 8 && new Date(changed[0].dueAt).getHours() === 23, `only the date: ${JSON.stringify(changed)}`)
    ok(JSON.stringify(after.events) === JSON.stringify(before.events) && JSON.stringify(after.todos) === JSON.stringify(before.todos), 'nothing else moved')
    await button(p, 'Undo this import').click(); await p.locator('.im', { hasText: 'then undone' }).waitFor()
    ok((await snapshot(p)).assignments.find(a => a.id === 'a2').dueAt === before.assignments.find(a => a.id === 'a2').dueAt, 'undone')
    ok((await p.locator('.im').innerText()).includes('1 undone'), 'says so')
    await button(p, 'See it in History').click(); await p.locator('.hy').waitFor()
    // Without the hidden tab: a warning, and the dashboard's newer value would be replaced.
    await open(p)
    const bare = await edit(w, made.file, [['Assignments', row, 0, 'Lab write-up']], true)
    await p.locator('.im input[type=file]').setInputFiles(bare); await p.locator('.im-counts').waitFor()
    ok((await p.locator('.im-warn').innerText()).includes('old values in the file would replace newer ones'.slice(1)), 'warns without the hidden tab')
  },

  async 'pasted tables'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex')
    // What works: the sample on the page reads as it stands, and the empty file downloads. Before anything is there to be like it.
    await open(p)
    await paste(p, await p.locator('.im-works pre').textContent())
    ok(await counts(p) === '2 new' && (await texts(rows(p, 'add'))).join(' | ').includes('Essay 2 English, due Mar 12'), `the sample: ${await counts(p)} ${await texts(rows(p, 'add'))}`)
    await button(p, 'choose something else').click()
    const [empty] = await Promise.all([p.waitForEvent('download'), button(p, 'Empty Excel file').click()])
    ok(empty.suggestedFilename() === 'dashboard-empty.xlsx', `the empty file: ${empty.suggestedFilename()}`)
    await fill(p); await p.reload(); await ready(p)
    await open(p)
    await paste(p, 'Name\tClass\tDue date\nReading notes\tEnglish\tApr 2\nQuiz prep\tPhysics\tApr 3')
    ok(await counts(p) === '2 new', `with headings: ${await counts(p)}`)
    ok((await texts(rows(p, 'add'))).join(' | ').includes('Reading notes English, due Apr 2'), `rows: ${await texts(rows(p, 'add'))}`)
    await button(p, 'Leave all out: New').click()
    ok(await importButton(p).innerText() === 'Import 0' && (await p.locator('.im-stays').innerText()) === '2 left out', 'leave all out')
    await button(p, 'Take all: New').click(); await rows(p, 'add').first().locator('input').uncheck()
    ok(await importButton(p).innerText() === 'Import 1' && (await p.locator('.im-stays').innerText()) === '1 left out', 'one unticked')
    await importButton(p).click(); await result(p).waitFor()
    let s = await snapshot(p)
    ok(s.assignments.some(a => a.title === 'Quiz prep') && !s.assignments.some(a => a.title === 'Reading notes'), 'only the ticked one')
    await button(p, 'import more').click()
    ok(await focused(p) === 'Export', `focus on Import more: ${await focused(p)}`)

    // No headings: guessed, and every column can be corrected.
    await paste(p, 'Field trip form\tHistory\tApr 9\nPoster draft\tHistory\tApr 11')
    ok(await counts(p) === '2 new' && (await p.locator('.im-col').allInnerTexts()).join() === 'Column 1,Column 2,Column 3', `guessed: ${await counts(p)}`)
    const col = n => `Table 1, column Column ${n} is`
    ok((await p.getByRole('combobox', { name: col(1), exact: true }).innerText()).trim() === 'Name', 'the name column')
    await choose(p, col(2), 'Leave out')
    ok(await focused(p) === col(2), `focus stays on the column: ${await focused(p)}`)
    ok(!(await texts(rows(p, 'add'))).join().includes('History'), 'the class is left out')
    // Rows without a class get the one asked for.
    ok(await counts(p) === '2 can’t be read' || await counts(p) === '2 new', `without a class: ${await counts(p)}`)
    await field(p, 'Class for rows without one').fill('Geography'); await wait(p, 1500)
    ok((await texts(rows(p, 'add'))).join().includes('Geography'), `the class for them: ${await texts(rows(p, 'add'))} ${await texts(rows(p, 'problem'))}`)
    ok(await focused(p) === 'Class for rows without one', `focus stays in the class field: ${await focused(p)}`)
    await p.keyboard.press('Escape')
    // Another kind altogether.
    await choose(p, 'Pasted rows is read as', 'To-dos')
    ok((await texts(rows(p, 'add'))).join().includes('to-do'), `as to-dos: ${await texts(rows(p, 'add'))}`)
    ok(await focused(p) === 'Pasted rows is read as', `focus stays on the kind: ${await focused(p)}`)
    // An older answer that comes late is dropped.
    let first = true
    await p.route('**/api/sheet/preview**', async r => { if (first) { first = false; const got = await r.fetch(); await new Promise(d => setTimeout(d, 2500)); return r.fulfill({ response: got }) } return r.continue() })
    await choose(p, 'Pasted rows is read as', 'Exams'); await choose(p, 'Pasted rows is read as', 'Assignments'); await wait(p, 2500)
    ok((await p.getByRole('combobox', { name: 'Pasted rows is read as' }).innerText()).trim() === 'Assignments' && (await texts(rows(p, 'add'))).length === 2 && !(await texts(rows(p, 'add'))).join().includes('to-do'), `the newest answer stands: ${await texts(rows(p, 'add'))} ${await texts(rows(p, 'problem'))}`)
    await p.unroute('**/api/sheet/preview**')
    // Undo of an import of two, by two presses.
    await importButton(p).click(); await result(p).waitFor()
    await button(p, 'Undo this import').click(); await button(p, 'Click again to undo this import').click(); await p.locator('.im', { hasText: '2 undone' }).waitFor()
    s = await snapshot(p)
    ok(!s.assignments.some(a => a.title === 'Field trip form'), 'both gone')
  },

  async 'unclear and problems'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await fill(p); await p.reload(); await ready(p)
    for (const [label, check] of [
      ['Update', s => new Date(s.assignments.find(a => a.id === 'a1').dueAt).getDate() === 8 && s.assignments.filter(a => a.title === 'Essay 2').length === 1],
      ['Add as new', s => s.assignments.filter(a => a.title === 'Essay 2').length === 2],
      ['Skip', s => s.assignments.length === 4 && new Date(s.assignments.find(a => a.id === 'a1').dueAt).getDate() === 1],
    ]) {
      await open(p)
      await paste(p, `Name\tClass\tDue date\nEssay 2\tEnglish\tMar 8\nLab 9\tPhysics\tsoonish\nPoster ${label}\tArt\tMay 2`)
      ok(await counts(p) === '1 new, 1 unclear, 1 can’t be read', `counts: ${await counts(p)}`)
      const order = await p.locator('.im-group h4').allInnerTexts()
      ok(order.map(t => t.replace(/\s*\d+$/, '').toLowerCase()).join() === 'can’t be read,for you to decide,new', `order: ${order}`)
      ok((await texts(rows(p, 'problem')))[0].includes('Can’t read the date “soonish”') && (await texts(rows(p, 'problem')))[0].includes('row 3'), `problem: ${await texts(rows(p, 'problem'))}`)
      ok(await p.locator('.im-unclear input:checked').count() === 0, 'nothing chosen to begin with')
      const options = await texts(p.locator('.im-unclear fieldset > label'))
      ok(options.some(o => o.startsWith(`Update “Essay 2”, due Mar 1${Y} → Mar 8${Y}`)) && options.some(o => o.startsWith('Add as new')) && options.at(-1) === 'Skip', `options: ${options}`)
      ok((await p.locator('.im-stays').innerText()) === '1 to decide' && await importButton(p).innerText() === 'Import 1', 'one to decide')
      await p.locator('.im-unclear fieldset > label', { hasText: label }).click()
      ok((await p.locator('.im-stays').innerText()) === (label === 'Skip' ? '1 left out' : ''), `foot after ${label}: ${await p.locator('.im-stays').innerText()}`)
      await importButton(p).click(); await result(p).waitFor()
      const s = await snapshot(p)
      ok(check(s), `${label}: ${JSON.stringify(s.assignments.map(a => [a.title, a.dueAt]))}`)
      await button(p, 'Undo this import').click()
      const again = button(p, 'Click again to undo this import')
      if (await again.count()) await again.click()
      await p.locator('.im', { hasText: 'undone' }).waitFor()
    }
  },

  async 'years, schedules and our own empty tabs'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await open(p)
    const now = YEAR - 1
    await paste(p, `Name\tClass\tDue date\nOld\tArt\t1/5/${now - 1}\nNow\tArt\t1/5/${now}\nNext\tArt\t1/5/${now + 1}`)
    const said = (await texts(rows(p, 'add'))).join(' | ')
    ok(said.includes(`due Jan 5, ${now - 1}`) && said.includes(`due Jan 5, ${now + 1}`) && /Now Art, due Jan 5 (?!,)/.test(said), `years: ${said}`)
    await button(p, 'choose something else').click()
    await paste(p, 'Class\tDays\tTime\tRoom\nPhysics\tMWF\t9:05 AM - 9:55 AM\tHall A')
    ok(await field(p, 'First day of classes').count() === 1 && await field(p, 'Last day').count() === 1, `both date fields: ${await counts(p)} ${await texts(p.locator('.im-table'))}`)
    ok((await texts(rows(p, 'problem'))).join().includes('first or the last day is missing'), `without them: ${await texts(rows(p, 'problem'))}`)
    await field(p, 'First day of classes').fill(`Jan 11, ${YEAR}`); await wait(p, 1200)
    await field(p, 'Last day').fill(`May 7, ${YEAR}`); await wait(p, 1500)
    ok((await texts(rows(p, 'add'))).some(t => /Physics, \d+ meetings, the last on May \d/.test(t)), `with them: ${await texts(rows(p, 'add'))} ${await texts(rows(p, 'problem'))}`)
    ok(await focused(p) === 'Last day', `focus stays in the date: ${await focused(p)}`)
    await p.keyboard.press('Escape')
    await importButton(p).click(); await result(p).waitFor()
    ok((await snapshot(p)).events.length > 40, 'the meetings are there')
    // Our own export: tabs without rows aren't listed.
    await open(p)
    const made = await exported(p, w, 'events-only.xlsx')
    await p.locator('.im input[type=file]').setInputFiles(made.file); await p.locator('.im-counts').waitFor()
    ok((await p.locator('.im-name b').allInnerTexts()).join() === 'Events', `tables: ${await p.locator('.im-name b').allInnerTexts()}`)
  },

  async 'dropped files, kept text and a busy server'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await open(p)
    /** Drops made-up files on the page body; true if the browser was told not to open them. */
    const drop = (...names) => p.evaluate(names => {
      const dt = new DataTransfer()
      for (const n of names) dt.items.add(new File(['Name\tClass\tDue date\nDropped\tArt\tMay 2'], n))
      return ['dragover', 'drop'].every(type => { const e = new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }); document.querySelector('.bp-nav').dispatchEvent(e); return e.defaultPrevented })
    }, names)
    const alert = () => p.locator('.im [role=alert]').allInnerTexts()
    ok(await drop('a.csv', 'b.csv') && (await alert()).join() === 'One file at a time.', `two: ${await alert()}`)
    ok(await drop('notes.txt') && (await alert()).join() === 'Only Excel (.xlsx) and CSV files work here.', `other kind: ${await alert()}`)
    ok(await drop('list.csv'), 'cancelled'); await p.locator('.im-counts').waitFor()
    ok((await texts(rows(p, 'add'))).join().includes('Dropped'), 'a drop outside the box is taken')
    ok(await drop('other.csv'), 'cancelled on the preview too'); await wait(p, 800)
    ok((await p.locator('.im-counts').innerText()).startsWith('list.csv'), 'and ignored there')
    await importButton(p).click(); await result(p).waitFor()
    ok(await drop('other.csv') && await result(p).count() === 1, 'ignored on the result')
    await button(p, 'import more').click()
    const box = field(p, 'or paste rows from a table')
    await paste(p, 'Name\tClass\tDue date\nKept\tArt\tMay 3')
    await button(p, 'choose something else').click()
    ok((await box.inputValue()).includes('Kept'), 'the pasted text stays')
    await button(p, 'Preview').click(); await p.locator('.im-counts').waitFor()
    await importButton(p).click(); await result(p).waitFor(); await button(p, 'import more').click()
    ok(await box.inputValue() === '', 'until it is imported')
    const busy = 'The server is busy with another file. Try again in a moment.'
    await p.route('**/api/sheet/preview**', r => r.fulfill({ status: 429, contentType: 'application/json', body: JSON.stringify({ detail: [busy] }) }))
    await box.fill('Name\nx'); await button(p, 'Preview').click(); await p.locator('.im [role=alert]').waitFor()
    ok((await alert()).join() === busy, `busy: ${await alert()}`)
  },

  async 'repeating and a new calendar'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex')
    const table = `Name\tCalendar\tDate\tStarts\tEnds\tRepeats on\tUntil\nPhysics lecture\tLectures\t${YEAR}-01-11\t9:05 AM\t9:55 AM\tMon, Wed, Fri\t${YEAR}-05-07`
    await open(p); await paste(p, table)
    const got = await texts(rows(p, 'add'))
    ok(got.length === 2 && got.some(t => t.includes('Lectures A new calendar')) && got.some(t => /Physics lecture, \d+ meetings, the last on May \d/.test(t)), `rows: ${got}`)
    ok(await importButton(p).innerText() === 'Import 2', await importButton(p).innerText())
    // The calendar left out: said, and they land on Personal.
    await rows(p, 'add').filter({ hasText: 'Lectures' }).filter({ hasText: 'Calendar' }).first().locator('input').uncheck()
    ok((await p.locator('.im-foot').innerText()).includes('go to Personal'), `told: ${await p.locator('.im-foot').innerText()}`)
    ok(await importButton(p).innerText() === 'Import 1', 'one less')
    await importButton(p).click(); await result(p).waitFor()
    let s = await snapshot(p)
    ok(s.events.length > 40 && s.events.every(e => e.calendarId === 'cal-personal' && e.series) && !s.calendars.some(c => c.name === 'Lectures'), `on Personal: ${s.events.length}`)
    await button(p, 'Undo this import').click(); await p.locator('.im', { hasText: 'undone' }).waitFor()
    // With it.
    await open(p); await paste(p, table)
    await importButton(p).click(); await result(p).waitFor()
    s = await snapshot(p)
    const cal = s.calendars.find(c => c.name === 'Lectures')
    ok(cal && s.events.length > 40 && s.events.every(e => e.calendarId === cal.id), `with its calendar: ${s.events.length}`)
  },

  async 'files that can not be read'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await open(p)
    let asked = 0; p.on('request', r => { if (r.url().includes('/sheet/preview')) asked++ })
    await upload(p, 'picture.csv', [0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 0, 0])
    await p.locator('.im [role=alert]').waitFor()
    ok((await p.locator('.im [role=alert]').innerText()) === 'That isn’t a table. Use an Excel (.xlsx) or CSV file, or paste the rows.', `the server's words: ${await p.locator('.im [role=alert]').innerText()}`)
    await upload(p, 'damaged.xlsx', 'PK\u0003\u0004 not really')
    await p.locator('.im [role=alert]', { hasText: 'damaged' }).waitFor()
    const n = asked
    await upload(p, 'big.csv', 'a,b\n'.repeat(300_000))
    await p.locator('.im [role=alert]', { hasText: 'MB' }).waitFor()
    ok(asked === n, 'too large is said before sending')
    await field(p, 'or paste rows from a table').fill('x'.repeat(1_100_000)); await button(p, 'Preview').click()
    ok((await p.locator('.im [role=alert]').allInnerTexts()).some(t => t.includes('MB')) && asked === n, 'a large paste too')
    await p.route('**/api/sheet**', r => r.abort())
    await field(p, 'or paste rows from a table').fill('Name\nBuy paper'); await button(p, 'Preview').click()
    await p.locator('.im [role=alert]', { hasText: 'need the server' }).waitFor()
    await button(p, 'Export').click()
    await p.locator('.im [role=alert]', { hasText: 'Export needs the server' }).waitFor()
  },

  async 'connection lost'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await open(p)
    await paste(p, 'Name\tClass\tDue date\nReading notes\tEnglish\tApr 2\nQuiz prep\tPhysics\tApr 3')
    const bodies = []
    let mode = 'before'
    await p.route('**/api/sheet/apply', async r => {
      bodies.push(r.request().postData())
      if (mode === 'before') return r.abort()
      if (mode === 'after') { await r.fetch(); return r.abort() } // it arrived; the answer didn't
      return r.continue()
    })
    await importButton(p).click(); await p.locator('.im-foot [role=alert]').waitFor()
    ok((await p.locator('.im-foot [role=alert]').innerText()).includes('isn’t added twice'), 'says it is safe to press again')
    ok((await snapshot(p)).assignments.length === 0, 'nothing arrived')
    mode = 'after'; await importButton(p).click(); await wait(p, 800)
    ok((await snapshot(p)).assignments.length === 2, 'it arrived')
    mode = 'ok'; await importButton(p).click(); await result(p).waitFor()
    ok(new Set(bodies).size === 1, 'the same changes each time')
    ok(await result(p).innerText() === '2 imported' && (await p.locator('.im').innerText()).includes('arrived before'), `result: ${await p.locator('.im').innerText()}`)
    ok((await snapshot(p)).assignments.length === 2, 'and only once')
    await p.unroute('**/api/sheet/apply')
    // Pressed twice in a hurry: sent once.
    await open(p); await paste(p, 'Name\tClass\tDue date\nOne more\tEnglish\tApr 5')
    let sent = 0; p.on('request', r => { if (r.url().endsWith('/sheet/apply')) sent++ })
    await importButton(p).dblclick(); await result(p).waitFor()
    ok(sent === 1, `sent ${sent} times`)
  },

  async keyboard({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await fill(p); await p.reload(); await ready(p)
    const tabTo = async name => {
      for (let i = 0; i < 60; i++) {
        if ((await focused(p)).startsWith(name)) return true
        await p.keyboard.press('Tab')
      }
      ok(false, `Tab never reached ${name}`)
    }
    await p.locator('.bp-me').focus(); await p.keyboard.press('Enter'); await wait(p, 300)
    await tabTo('Import and export'); await p.keyboard.press('Enter'); await p.locator('.im-start').waitFor(); await wait(p)
    await p.locator('.im h3').first().focus()
    await tabTo('Export'); await p.keyboard.press('Tab'); await tabTo('Choose a file')
    ok(await p.locator('.im-drop').evaluate(e => getComputedStyle(e).outlineStyle !== 'none'), 'the file button shows focus')
    await tabTo('or paste rows'); await p.keyboard.type('Name,Class,Due date\nEssay 2,English,Mar 8\nPoster,Art,May 2')
    await tabTo('Preview'); await p.keyboard.press('Enter'); await p.locator('.im-counts').waitFor()
    ok(await focused(p) === 'Before anything is saved', `focus: ${await focused(p)}`)
    await tabTo('Update “Essay 2”') || await tabTo('Add as new'); await p.keyboard.press('Space')
    await tabTo('+'); await p.keyboard.press('Space'); await p.keyboard.press('Space')
    await tabTo('Import 2'); await p.keyboard.press('Enter'); await result(p).waitFor()
    ok(await focused(p) === '2 imported', `focus: ${await focused(p)}`)
    await tabTo('Undo this import'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.locator('.im', { hasText: 'undone' }).waitFor()
    ok(await focused(p) !== 'BODY', 'focus is not lost after undo')
    // Settings > Connected services leads here and closes Settings.
    await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click(); await p.locator('.cal-title').waitFor()
    await menu(p, 'All settings'); await p.locator('.bp-dialog').getByRole('button', { name: 'Connected services', exact: true }).click()
    await p.locator('.bp-dialog').getByRole('button', { name: 'Import and export', exact: true }).press('Enter'); await p.locator('.im-start').waitFor(); await wait(p)
    ok(await p.locator('.bp-dialog[open]').count() === 0 && await focused(p) === 'Export', `from Settings: ${await focused(p)}`)
  },

  async 'two people'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await open(p)
    await paste(p, 'Name\tClass\tDue date\nAlex only\tEnglish\tApr 2')
    // Sam takes over this browser in another tab.
    const other = await p.context().newPage()
    await other.goto(w.origin); await ready(other)
    await menu(other, 'Sign out'); await field(other, 'Username').waitFor()
    await join(other, w, 'sam')
    await wait(p, 1500)
    await importButton(p).click({ timeout: 3000 }).catch(() => {})
    await wait(p, 1500)
    ok(!(await p.locator('body').innerText()).includes('Alex only'), 'Alex’s preview is gone')
    ok((await snapshot(other)).assignments.length === 0, 'and nothing of it reached Sam')
  },

  async 'two thousand rows'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); await open(p)
    await field(p, 'or paste rows from a table').fill(`Name\n${Array.from({ length: 2000 }, (_, i) => `Task number ${i + 1}`).join('\n')}`)
    let t
    await button(p, 'Preview').click(); await p.locator('.im-counts').waitFor({ timeout: 60_000 })
    t = Date.now()
    await choose(p, 'Pasted rows is read as', 'To-dos') // a column of names alone reads as assignments, which need dates
    await p.locator('.im-counts', { hasNotText: 'reading again' }).waitFor()
    console.log(`     2,000 rows: read again as to-dos in ${Date.now() - t} ms, a pause of 700 ms included`)
    ok(await counts(p) === '2,000 new', `counts: ${await counts(p)}`)
    ok(await rows(p, 'add').count() === 100, 'the first 100')
    t = Date.now(); await rows(p, 'add').nth(3).locator('input').uncheck(); const ticked = Date.now() - t
    await button(p, 'Show 100 more: New').click(); ok(await rows(p, 'add').count() === 200, 'a hundred more')
    t = Date.now(); await button(p, 'Show all: New').click(); await rows(p, 'add').nth(1999).waitFor(); const all = Date.now() - t
    ok((await focused(p)).includes('Task number 201'), `focus on the first of the new ones: ${await focused(p)}`)
    t = Date.now(); await rows(p, 'add').nth(1500).locator('input').uncheck(); const tickedAll = Date.now() - t
    console.log(`     a tick ${ticked} ms, showing all ${all} ms, a tick with all shown ${tickedAll} ms`)
    ok(ticked < 500 && tickedAll < 1500, `smooth: ${ticked}, ${tickedAll}`)
    ok(await importButton(p).innerText() === 'Import 1,998', await importButton(p).innerText())
    ok(await importButton(p).evaluate(e => e.getBoundingClientRect().bottom <= innerHeight), 'the foot stays in view')
    t = Date.now(); await importButton(p).click(); await result(p).waitFor({ timeout: 60_000 })
    console.log(`     import ${Date.now() - t} ms`)
    ok((await snapshot(p)).todos.length === 1998, 'all there')
  },

  ...Object.fromEntries(['dark', 'light'].map(mode => [`looks ${mode}`, async ({ w, ok }) => {
    const p = await w.page(); await join(p, w, 'alex'); await fill(p)
    await api(p, 'PATCH', '/prefs', { themes: { blueprint: { mode } } })
    await p.reload(); await ready(p); await open(p)
    const made = await exported(p, w, 'look.xlsx')
    const changed = await edit(w, made.file, [['Assignments', 2, 2, { date: `${YEAR}-03-08` }]])
    const bare = await edit(w, made.file, [['Assignments', 2, 0, 'Lab write-up']], true)
    const mixed = `Name\tClass\tDue date\nEssay 2\tEnglish\tMar 8\nLab 9\tPhysics\tsoonish\nPoster draft with a rather long name to see how it wraps\tArt and design history\tMay 2\nReading notes\tEnglish\tApr 2`
    for (const [width, height] of [[1536, 864], [390, 844], ...(mode === 'dark' ? [[1920, 1080]] : [])]) {
      const tag = `${mode}-${width}`
      await p.setViewportSize({ width, height }); await p.reload(); await ready(p); await open(p)
      const shot = async (name, at) => {
        await wait(p, 500)
        if (at) await p.locator(at).first().evaluate(e => e.scrollIntoView({ block: 'center' }))
        await wait(p, 200)
        ok(await noScroll(p), `no sideways scroll: ${name} ${tag}`)
        await p.screenshot({ path: path.join(out, `import-${name}-${tag}.png`), fullPage: width < 700 })
      }
      await shot('start')
      await upload(p, 'big.csv', 'a,b\n'.repeat(300_000)); await shot('start-error')
      await paste(p, `Class\tDays\tTime\tRoom\nPhysics\tMWF\t9:05 AM - 9:55 AM\tHall A`); await shot('schedule')
      await field(p, 'First day of classes').fill(`Jan 11, ${YEAR}`); await field(p, 'Last day').fill(`May 7, ${YEAR}`); await wait(p, 1500); await p.keyboard.press('Escape'); await shot('schedule-filled')
      const colour = await p.locator('.pg-n').first().evaluate(e => {
        const rgb = v => v.match(/[\d.]+/g).map(Number), lum = c => c.slice(0, 3).reduce((s, x, i) => s + [0.2126, 0.7152, 0.0722][i] * (x /= 255, x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), 0)
        const over = (top, under) => under.map((u, i) => top[i] * (top[3] ?? 1) + u * (1 - (top[3] ?? 1)))
        const layers = []; for (let n = e; n; n = n.parentElement) layers.unshift(rgb(getComputedStyle(n).backgroundColor))
        const back = layers.reduce((under, c) => over(c, under), [255, 255, 255])
        const [a, b] = [lum(over(rgb(getComputedStyle(e).color), back)), lum(back)]
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
      })
      ok(colour >= 4.5, `the count’s contrast ${tag}: ${colour.toFixed(2)}`)
      await button(p, 'choose something else').click(); await field(p, 'or paste rows from a table').fill('')
      await paste(p, mixed); await shot('preview')
      ok(await importButton(p).evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight }), `Import is in view without scrolling: ${tag}`)
      await p.locator('.im-unclear fieldset > label').first().click(); await rows(p, 'add').first().locator('input').uncheck(); await shot('chosen', '.im-unclear')
      await button(p, 'choose something else').click()
      await p.locator('.im input[type=file]').setInputFiles(changed); await p.locator('.im-counts').waitFor(); await shot('own')
      await button(p, 'Columns of Assignments').click(); await shot('columns', '.im-cols')
      await p.getByRole('combobox', { name: 'Table 1, column Name is', exact: true }).click(); await shot('field-open'); await p.keyboard.press('Escape')
      await button(p, 'choose something else').click()
      await p.locator('.im input[type=file]').setInputFiles(bare); await p.locator('.im-counts').waitFor(); await shot('no-hidden-tab')
      await button(p, 'choose something else').click()
      await paste(p, `Name\tCalendar\tDate\tStarts\tEnds\tRepeats on\tUntil\nPhysics lecture\tLectures\t${YEAR}-01-11\t9:05 AM\t9:55 AM\tMWF\t${YEAR}-05-07`)
      await rows(p, 'add').filter({ hasText: 'Calendar' }).first().locator('input').uncheck(); await shot('repeating', '.im-add')
      await button(p, 'choose something else').click()
      await paste(p, `Name\tClass\tDue date\n${Array.from({ length: 130 }, (_, i) => `Task number ${i + 1} of ${tag}\tArt\tMay ${1 + i % 28}`).join('\n')}`); await shot('long'); await shot('long-more', '.im-add .hy-end')
      await button(p, 'choose something else').click()
      // A change in the meantime is left alone, and said; the answer lost first.
      await paste(p, mixed.replace('Reading notes', `Reading notes ${tag}`))
      await p.locator('.im-unclear fieldset > label').first().click()
      await p.route('**/api/sheet/apply', r => r.abort())
      await importButton(p).click(); await p.locator('.im-foot [role=alert]').waitFor(); await shot('broke')
      await p.unroute('**/api/sheet/apply')
      await send(p, { type: 'assignment.update', targetId: 'a1', patch: { dueAt: iso(3, 20) } })
      await importButton(p).click(); await result(p).waitFor(); await shot('result')
      ok((await p.locator('.im').innerText()).includes('changed in the meantime'), 'left alone is said')
      await button(p, 'Undo this import').click()
      if (await button(p, 'Click again to undo this import').count()) { await shot('undo-armed'); await button(p, 'Click again to undo this import').click() }
      await p.locator('.im', { hasText: 'undone' }).waitFor(); await shot('undone')
      await send(p, { type: 'assignment.update', targetId: 'a1', patch: { dueAt: iso(3, 1) } })
    }
    await p.locator('.bp-me').click(); await wait(p, 300); await p.setViewportSize({ width: 1536, height: 864 })
    await p.keyboard.press('Escape'); await p.locator('.bp-me').click(); await wait(p, 300); await p.screenshot({ path: path.join(out, `import-menu-${mode}.png`) })
    await p.locator('.bp-profile').getByRole('button', { name: 'All settings', exact: true }).click(); await p.locator('.bp-dialog').getByRole('button', { name: 'Connected services', exact: true }).click(); await wait(p, 600)
    await p.screenshot({ path: path.join(out, `import-settings-${mode}.png`) })
  }])),
}

const only = process.argv.slice(2)
let failed = 0
async function go(name) {
  const bad = [], began = Date.now()
  let w
  try {
    w = await world(name)
    await PARTS[name]({ w, ok: (is, what) => { if (!is) bad.push(what) } })
  } catch (e) {
    bad.push(`${e.message.split('\n').slice(0, 6).join(' ')} at line ${e.stack.match(/import-check\.mjs:\d+/g)?.map(x => x.split(':').at(-1))}`)
  }
  if (w) { bad.push(...w.errors); await w.close() }
  if (bad.length) failed++
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name} (${Math.round((Date.now() - began) / 1000)} s)${bad.map(b => `\n     ${b}`).join('')}`)
}
const queue = Object.keys(PARTS).filter(n => !only.length || only.some(o => n.includes(o)))
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await go(queue.shift()) }))
await browser.close()
await new Promise(r => setTimeout(r, 1500)) // Windows lets go of the folder a moment after the API has gone
try { rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch (e) { console.warn(`left behind: ${tmp} (${e.code})`) }
process.exit(failed ? 1 : 0)
