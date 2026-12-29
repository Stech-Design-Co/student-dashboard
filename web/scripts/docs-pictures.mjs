// Takes the pictures for the docs website, all of made-up data: npm run docs:pictures [-- accent]   (accent: blue, crimson, gray or a color such as #34d399; default orange)
// Home, Emails and Planner show the sample data; History, a new key and an import need the real API, in a temporary folder. Needs Python with api/requirements.txt.
import { chromium } from 'playwright-core'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const accent = process.argv[2] ?? 'orange', web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), root = path.resolve(web, '..')
const python = process.env.PYTHON ?? ['.venv/Scripts/python.exe', '.venv/bin/python'].map(p => path.join(root, 'api', p)).find(existsSync) ?? 'python'
const tmp = mkdtempSync(path.join(tmpdir(), 'pictures-')), app = path.join(tmp, 'app'), ZONE = 'America/New_York', PASS = 'made up for pictures only', PORT = 8799
const guides = path.join(root, 'docs', 'images'), start = path.join(root, 'docs', 'public')
mkdirSync(guides, { recursive: true })

for (const [source, outDir] of [['mock', path.join(tmp, 'sample')], ['http', path.join(app, 'web', 'dist')]]) {
  process.env.VITE_DATA_SOURCE = source
  await build({ root: web, logLevel: 'error', build: { outDir, emptyOutDir: true } })
}
const browser = await chromium.launch({ channel: 'msedge' })
const open = async (width, height, now) => {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1.5, locale: 'en-US', timezoneId: ZONE, reducedMotion: 'reduce' }), p = await ctx.newPage()
  if (now) await p.clock.install({ time: now })
  await p.addInitScript(accent => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', name: 'Alex', themes: { blueprint: { accent } } })) }, accent)
  return p
}
const wait = (p, ms = 700) => p.waitForTimeout(ms), button = (p, name) => p.getByRole('button', { name, exact: true })
const save = async (of, dir, name) => { await of.screenshot({ path: path.join(dir, `${name}.png`) }); console.log(name) }

/* --- The sample data */
const sample = await preview({ root: web, build: { outDir: path.join(tmp, 'sample') }, preview: { port: 0, host: '127.0.0.1' } })
for (const [name, page, width, height, dir] of [['home', null, 1707, 903, start], ['emails', 'Emails', 1440, 760, guides], ['planner', 'Planner', 1440, 760, guides]]) {
  const p = await open(width, height, new Date('2026-11-04T10:30:00-05:00'))
  await p.goto(sample.resolvedUrls.local[0]); await p.locator('.cal-title').waitFor()
  if (page) await button(p, page).click()
  await wait(p, 1500)
  if (name === 'emails') { await p.locator('button', { hasText: 'lab data' }).first().click(); await wait(p, 1500) }
  await save(p, dir, name)
  await p.context().close()
}
sample.httpServer.close(); sample.httpServer.closeAllConnections?.()

/* --- The real API */
mkdirSync(path.join(app, 'api'))
for (const f of readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.py'))) cpSync(path.join(root, 'api', f), path.join(app, 'api', f))
cpSync(path.join(root, 'contracts'), path.join(app, 'contracts'), { recursive: true })
const origin = `http://localhost:${PORT}`, cwd = path.join(app, 'api'), env = { ...process.env, DATA_DIR: path.join(tmp, 'data'), DASHBOARD_URL: origin, SMTP_HOST: '', SMTP_FROM: '', WEBHOOK_HOSTS: '' }
const server = spawn(python, ['-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', PORT, '--log-level', 'warning'], { cwd, env, stdio: 'inherit' })
try {
  for (let i = 0; !await fetch(`${origin}/api/health`).then(r => r.ok, () => false); i++) { if (i > 100) throw new Error('the API did not start'); await new Promise(r => setTimeout(r, 150)) }
  const p = await open(1180, 700)
  await p.goto(/\n(http\S+#\S+)/.exec(String(execFileSync(python, ['-m', 'login', 'invite'], { cwd, env })))[1])
  await p.getByLabel('Username', { exact: true }).fill('alex'); await p.getByLabel('Password', { exact: true }).fill(PASS)
  await button(p, 'Create account').click(); await p.locator('.cal-title').waitFor(); await wait(p)
  const menu = async item => { await p.locator('.bp-me').click(); await wait(p, 300); await p.locator('.bp-profile').getByRole('button', { name: item, exact: true }).click(); await wait(p) }

  await menu('Security'); await p.getByRole('tab', { name: 'Agents', exact: true }).click(); await button(p, 'new key').click()
  await p.getByRole('form', { name: 'New key' }).getByLabel('Name', { exact: true }).fill('My agent'); await wait(p)
  const all = await p.locator('.bp-dialog').boundingBox(), form = await p.getByRole('form', { name: 'New key' }).boundingBox()
  await p.screenshot({ path: path.join(guides, 'new-key.png'), clip: { ...all, height: form.y + form.height + 60 - all.y } }); console.log('new-key') // the dialog's empty foot is left out
  await p.getByLabel('Current password', { exact: true }).fill(PASS); await button(p, 'Make key').click()
  const key = await p.locator('.sig-key').inputValue()
  await button(p, 'Done').click(); await button(p, 'Close').click()

  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE', { timeZone: ZONE }) }
  const call = async (name, given) => {
    const res = await fetch(`${origin}/mcp`, { method: 'POST', headers: { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: given } }) })
    const got = (await res.json()).result
    if (!res.ok || got.isError) throw new Error(JSON.stringify(got))
  }
  await call('save_items', {
    assignments: ['Problem set 1', 'Lab report', 'Problem set 2', 'Problem set 3'].map((title, n) => ({ title, class: 'Physics', due_date: day(4 + 5 * n) })),
    exams: [{ title: 'Midterm', class: 'Physics', date: day(24), start: '10:00', end: '11:30', room: 'Hall 2' }], todos: [{ title: 'Print the syllabus' }],
  })
  await call('change_items', { items: [{ item: 'Midterm', date: day(26) }] })
  await call('set_plan', { day: 'today', put: [{ item: 'Problem set 1', minutes: 45 }, { item: 'Print the syllabus' }] })
  await call('delete_items', { items: [{ item: 'Problem set 3' }] })
  await p.reload(); await p.locator('.cal-title').waitFor(); await menu('History')
  await p.locator('.hy').getByRole('button', { name: /6 added/ }).first().click().catch(() => {}); await wait(p)
  await save(p.locator('.hy'), guides, 'history')

  await menu('Import and export')
  await p.getByLabel('or paste rows from a table', { exact: true }).fill(`Name\tClass\tDue date\nProblem set 1\tPhysics\t${day(6)}\nReading notes\tEnglish\t${day(3)}\nEssay 1\tEnglish\t${day(12)}\nPoster\tArt\tsoonish`)
  await button(p, 'Preview').click(); await p.locator('.im-counts').waitFor(); await p.locator('.im-counts').scrollIntoViewIfNeeded(); await wait(p)
  await save(p.locator('.im'), guides, 'import')
} finally {
  const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone
  await browser.close(); rmSync(tmp, { recursive: true, force: true })
}
process.exit()
