// Signing in, against the real API and a real browser: invite to dashboard, two people in one browser, sessions that end, passkeys, devices and keys.
// Everyone is made up and everything runs in a temporary folder; no data of yours is touched.
// npm run login:check [part ...]   The pictures of every screen take longer and only run when named: npm run login:check looks
// Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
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
const out = path.join(web, '.shots'), tmp = mkdtempSync(path.join(tmpdir(), 'login-')), app = path.join(tmp, 'app')
mkdirSync(out, { recursive: true })
process.env.VITE_DATA_SOURCE = 'http'
await build({ root: web, logLevel: 'error', build: { outDir: path.join(app, 'web', 'dist'), emptyOutDir: true } })
mkdirSync(path.join(app, 'api'))
for (const f of readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.py'))) cpSync(path.join(root, 'api', f), path.join(app, 'api', f))
cpSync(path.join(root, 'contracts'), path.join(app, 'contracts'), { recursive: true })

const freePort = () => new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
const run = promisify(execFile)
const PASS = 'made up for tests only', OTHER = 'another made up phrase'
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
  const command = async (...args) => (await run(python, ['-m', 'login', ...args], { cwd, env })).stdout
  const link = async (...args) => /\n(http\S+#\S+)/.exec(await command(...args))[1]
  return {
    origin, errors, command, invite: () => link('invite'), reset: who => link('reset', who),
    async browser(options = {}) {
      const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 }, locale: 'en-US', ...options }); contexts.push(ctx)
      ctx.setDefaultTimeout(10_000)
      ctx.on('page', p => p.on('pageerror', e => errors.push(`page error: ${e.message}`)))
      return ctx
    },
    async page(options) { return (await this.browser(options)).newPage() },
    async close() { for (const c of contexts) await c.close(); const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone },
  }
}

const wait = (p, ms = 500) => p.waitForTimeout(ms)
const ready = async p => { await p.locator('.cal-title').waitFor(); await wait(p, 600) }
const heading = (p, name) => p.getByRole('heading', { name, level: 1, exact: true }).waitFor()
const field = (p, name) => p.getByLabel(name, { exact: true })
const button = (p, name) => p.getByRole('button', { name, exact: true })
const kept = p => p.evaluate(() => Object.fromEntries(Object.entries(localStorage)))
const who = p => p.evaluate(() => JSON.parse(localStorage.getItem('sd.who')))
const todos = p => p.locator('.pn-c.todo li .tx').allInnerTexts()
/** What the server holds for the person this page shows. */
const server = p => p.evaluate(async () => (await fetch('/api/snapshot', { headers: { 'X-Dashboard-User': JSON.parse(localStorage.getItem('sd.who')) } })).json())
const profile = p => p.evaluate(async () => (await fetch('/api/profile', { headers: { 'X-Dashboard-User': JSON.parse(localStorage.getItem('sd.who')) } })).json())
const task = async (p, text) => { await p.locator('#add-task').fill(text); await p.locator('#add-task').press('Enter'); await wait(p, 400) }

/** From an invite link to the dashboard. */
async function join(p, w, name, link) {
  await p.goto(link ?? await w.invite())
  await heading(p, 'Create your account')
  await field(p, 'Username').fill(name); await field(p, 'Password').fill(PASS)
  await button(p, 'Create account').click()
  await ready(p)
}
async function signIn(p, name, password = PASS) {
  await heading(p, 'Sign in')
  await field(p, 'Username').fill(name); await field(p, 'Password').fill(password); await field(p, 'Password').press('Enter')
}
const menu = async (p, item) => { await p.locator('.bp-me').click(); await wait(p, 250); await p.locator('.bp-profile').getByRole('button', { name: item }).click() }
const settings = async p => { await menu(p, 'All settings'); await p.locator('.pop-nav >> text=Security').click(); await p.getByRole('heading', { name: 'Devices' }).waitFor(); await wait(p) }
const tab = async (p, name) => { await p.getByRole('tab', { name, exact: true }).click(); await wait(p, 300) }

/** Where the keyboard is, by its name; after an action it must never be nowhere (BODY). */
const at = p => p.evaluate(() => { const a = document.activeElement; return a === document.body ? 'BODY' : a.getAttribute('aria-label') || (a.matches('.sig-key') ? 'the key' : a.textContent) })
const focus = async (p, ok, name, after) => { await wait(p, 300); const is = await at(p); ok(is === name, `focus after ${after}: ${is}, not ${name}`) }
const armed = p => p.locator('.sig-act.danger')

const PARTS = {
  async 'invite to dashboard'({ w, ok }) {
    const p = await w.page()
    await p.goto(w.origin); await heading(p, 'No account yet')
    ok(await p.locator('.si-cmd').innerText() === 'docker compose exec dashboard python -m login invite', 'shows the command')
    const link = await w.invite()
    await p.goto('about:blank'); await p.goto(link); await heading(p, 'Create your account')
    ok(new URL(p.url()).hash === '', `the token is out of the address bar: ${new URL(p.url()).hash}`)
    ok(!JSON.stringify(await kept(p)).includes(link.split('=')[1]), 'and was never stored')
    ok(await field(p, 'Username').evaluate(e => e === document.activeElement), 'starts in the first field')
    ok(await field(p, 'Email (optional)').count() === 0, 'no email field without mail')
    await field(p, 'Username').fill('alex'); await field(p, 'Password').fill('too short'); await button(p, 'Create account').click()
    await p.getByRole('alert').waitFor()
    ok(await field(p, 'Password').evaluate(e => e === document.activeElement && e.getAttribute('aria-invalid') === 'true' && document.getElementById(e.getAttribute('aria-describedby').split(' ')[0]).textContent.includes('12')), 'the short password is pointed at')
    await field(p, 'Password').fill(PASS); await button(p, 'Show password').click()
    ok(await field(p, 'Password').getAttribute('type') === 'text', 'show shows it')
    await button(p, 'Create account').click(); await ready(p)
    const id = await who(p)
    ok(!!id && `sd.${id}.ui.v2` in await kept(p) && !('sd.ui.v2' in await kept(p)) && 'sd.look' in await kept(p), `kept under the person: ${Object.keys(await kept(p))}`)
    const mine = await profile(p), zone = await p.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
    ok(mine.name === 'alex' && mine.timeZone === zone, `starts with the username and the time zone: ${JSON.stringify(mine)}`)
    await task(p, 'From the first browser')
    const asked = []; p.on('request', r => asked.push({ url: new URL(r.url()).pathname, as: r.headers()['x-dashboard-user'] }))
    await p.reload(); await ready(p)
    ok(!asked.some(r => r.url === '/api/session'), 'a known person starts without asking who is signed in')
    ok(asked.filter(r => r.url.startsWith('/api/')).every(r => r.as === id), `every request names them: ${JSON.stringify(asked.filter(r => r.url.startsWith('/api/') && r.as !== id))}`)
    ok((await todos(p)).includes('From the first browser'), 'still there')
    const q = await w.page(); await q.goto(w.origin); await signIn(q, 'alex'); await ready(q)
    ok((await todos(q)).includes('From the first browser') && await who(q) === id, 'a second browser shows the same')
    const again = await w.page(); await again.goto(link); await heading(again, 'This link doesn’t work')
    await button(again, 'Go to sign in').click(); await heading(again, 'Sign in')
    await q.goto(`${w.origin}/#invite=made-up`); await heading(q, 'This link doesn’t work'); await button(q, 'Go to sign in').click(); await ready(q)
    // Without a name the field shows what you sign in as.
    await p.locator('.bp-me').click(); await wait(p, 250)
    const name = p.locator('.bp-profile').getByRole('textbox', { name: 'Name' })
    await name.fill(''); await name.press('Enter'); await wait(p, 600)
    ok((await profile(p)).name === null && await name.getAttribute('placeholder') === 'alex', `an empty name shows the username: ${await name.getAttribute('placeholder')}`)
      },

  async 'wrong password and the wait'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w, 'alex')
    const q = await w.page(); await q.goto(w.origin)
    let sent = 0; q.on('request', r => { if (r.method() === 'POST' && r.url().endsWith('/api/session')) sent++ })
    await heading(q, 'Sign in')
    await field(q, 'Username').fill('alex'); await field(q, 'Password').fill(OTHER)
    await field(q, 'Password').press('Enter'); await field(q, 'Password').press('Enter')
    await q.getByRole('alert').filter({ hasText: "That username and password don't match." }).waitFor()
    ok(sent === 1, `Enter twice sends once: ${sent}`)
    ok(await field(q, 'Password').evaluate(e => e === document.activeElement && !e.value && e.getAttribute('aria-invalid') === 'true'), 'empty, marked and focused')
    await shot('wrong', q)
    for (let i = 2; i <= 6; i++) { await field(q, 'Password').fill(OTHER); const done = q.waitForResponse(r => r.url().endsWith('/api/session') && r.request().method() === 'POST'); await field(q, 'Password').press('Enter'); await done; await wait(q, 100) }
    const go = q.locator('button[type=submit]').first()
    ok(await q.getByRole('alert').innerText() === 'Too many tries. Wait a moment.', `the line keeps no number of its own: ${await q.getByRole('alert').innerText()}`)
    ok(await go.getAttribute('aria-disabled') === 'true' && /Sign in\s*0:[23]\d/.test(await go.innerText()), `counts down: ${await go.innerText()}`)
    const before = await go.innerText(); await wait(q, 2100); ok(await go.innerText() !== before, 'the seconds go by'); await shot('wait', q)
    const n = sent; await field(q, 'Password').fill(PASS); await field(q, 'Password').press('Enter'); await wait(q); ok(sent === n, 'nothing is sent while waiting')
    await field(q, 'Username').fill('sam'); ok(/^Sign in$/.test((await go.innerText()).trim()), 'another name need not wait')
  },

  async reset({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); const id = await who(p)
    const q = await w.page(); await q.goto(await w.reset('alex')); await heading(q, 'Choose a new password')
    ok(await q.locator('input[autocomplete=username]').inputValue() === 'alex', 'password managers learn whose it is')
    await field(q, 'New password').fill(OTHER); await field(q, 'New password').press('Enter'); await ready(q)
    ok(await who(q) === id, 'signed in as the same person')
    await task(p, 'Typed where the old password was'); await heading(p, 'Sign in')
    await signIn(p, 'alex'); await p.getByRole('alert').waitFor()
    await field(p, 'Password').fill(OTHER); await field(p, 'Password').press('Enter'); await ready(p)
    ok((await server(p)).todos.some(t => t.text === 'Typed where the old password was'), 'what was not sent goes after signing in again')
    await p.goto(w.origin); await ready(p)
    const r = await w.page(); await r.goto(w.origin); await button(r, 'Forgot your password?').click()
    await r.getByText('Ask the person who runs this dashboard for a reset link.').waitFor()
    await button(r, 'Back to sign in').click(); await heading(r, 'Sign in')
  },

  async 'sign out leaves nothing'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); const id = await who(p)
    await task(p, 'Private errand')
    await p.goto(`${w.origin}/?second`); await ready(p)
    const tab = await p.context().newPage(); await tab.goto(w.origin); await ready(tab)
    // Something that can't be sent: it asks first.
    await p.context().route('**/api/mutations', r => r.abort())
    await task(p, 'Never sent'); await menu(p, 'Sign out')
    const ask = p.getByRole('alertdialog')
    await ask.getByText('1 change can’t be sent. Signing out loses it.').waitFor()
    await ask.getByRole('button', { name: 'Stay' }).click()
    ok(await p.locator('.cal-title').count() === 1 && await who(p) === id, 'stays signed in')
    await focus(p, ok, 'Sign out', 'Stay')
    const open = () => p.locator('.bp-profile:popover-open').count()
    await p.locator('.bp-profile').getByRole('button', { name: 'Sign out', exact: true }).click(); await ask.waitFor(); await p.keyboard.press('Escape'); await wait(p, 300)
    ok(await open() === 1 && await ask.count() === 0, 'Esc on the question is Stay: the menu stays open, the question goes')
    await focus(p, ok, 'Sign out', 'Esc on the question')
    // In Settings too.
    if (!await open()) await p.locator('.bp-me').click()
    await p.keyboard.press('Escape'); await wait(p, 300); await settings(p)
    const here = p.locator('.sig-act[aria-label^="Sign out "]').first(); await here.click(); await armed(p).click(); await ask.waitFor()
    await p.keyboard.press('Escape'); await wait(p, 600)
    ok(await p.locator('.sig').count() === 1 && await ask.count() === 0, 'Esc on the question in Settings leaves Settings open')
    if (await p.locator('.sig').count()) { ok((await at(p)).startsWith('Sign out '), `focus after Esc in Settings: ${await at(p)}`); await p.keyboard.press('Escape'); await wait(p) }
    await p.locator('.bp-me').click(); await wait(p, 250)
    await p.locator('.bp-profile').getByRole('button', { name: 'Sign out', exact: true }).click()
    await ask.getByRole('button', { name: 'Sign out anyway' }).click()
    await heading(p, 'Sign in'); await heading(tab, 'Sign in'); await wait(p, 1000)
    const left = await kept(p)
    ok(Object.keys(left).every(k => !k.startsWith(`sd.${id}.`) && k !== 'sd.who') && !JSON.stringify(left).includes('Private errand') && !JSON.stringify(left).includes('Never sent'), `nothing of theirs: ${Object.keys(left)}`)
    await p.goBack(); await wait(p, 800)
    ok(!(await p.locator('body').innerText()).includes('Private errand') && await p.locator('.cal-title').count() === 0, 'Back shows nothing')
    ok((await p.context().cookies()).length === 0, 'the cookie is gone')
  },

  async 'two people in one browser'({ w, ok }) {
    const ctx = await w.browser(), alex = await ctx.newPage(); await join(alex, w, 'alex'); const a = await who(alex)
    await task(alex, 'Alex sent this')
    await alex.route('**/api/mutations', r => r.abort())
    await task(alex, 'Alex has not sent this')
    const sent = []; alex.on('request', r => { if (r.method() !== 'GET' && r.url().includes('/api/')) sent.push(`${r.method()} ${new URL(r.url()).pathname} as ${r.headers()['x-dashboard-user']}`) })
    const sam = await ctx.newPage(); await join(sam, w, 'sam', await w.invite()); const s = await who(sam)
    await ready(alex)
    ok(s !== a && await who(alex) === s, 'Alex’s tab follows')
    ok(!(await todos(alex)).some(t => t.startsWith('Alex')), `and shows nothing of Alex’s: ${await todos(alex)}`)
    await task(sam, 'Sam sent this'); await wait(alex, 800)
    ok((await server(sam)).todos.map(t => t.text).join() === 'Sam sent this', `nothing of Alex’s is with Sam: ${(await server(sam)).todos.map(t => t.text)}`)
    const left = await kept(sam)
    ok(`sd.${a}.outbox.v1` in left && left[`sd.${a}.outbox.v1`].includes('Alex has not sent this') && !(`sd.${a}.last.v1` in left), `Alex’s unsent change waits, the saved copy is gone: ${Object.keys(left)}`)
    ok(sent.every(x => !x.endsWith(a) || x.includes('/mutations')), `${sent}`)
    await alex.unroute('**/api/mutations')
    await menu(sam, 'Sign out'); await heading(sam, 'Sign in'); await signIn(sam, 'alex'); await ready(sam)
    await wait(sam, 800)
    const mine = (await server(sam)).todos.map(t => t.text).sort()
    ok(mine.join() === 'Alex has not sent this,Alex sent this', `sent on Alex’s return, and nothing of Sam’s: ${mine}`)
    // The cookie changes hands without this browser's storage saying so: only the header tells them apart.
    await ready(alex)
    await alex.evaluate(async password => { await fetch('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'sam', password }) }) }, PASS)
    const refused = alex.waitForResponse(r => r.url().endsWith('/api/mutations') && r.status() === 409)
    await alex.locator('#add-task').fill('Typed into a stale tab'); await alex.locator('#add-task').press('Enter'); await refused
    await alex.waitForFunction(id => localStorage.getItem('sd.who') === JSON.stringify(id), s); await ready(alex); await wait(alex, 800)
    ok(!(await server(alex)).todos.some(t => t.text.includes('stale') || t.text.startsWith('Alex')), 'refused, and Sam gets none of it')
    ok((await kept(alex))[`sd.${a}.outbox.v1`]?.includes('Typed into a stale tab'), 'and it waits for Alex')
    ok(await alex.locator('.data-note').count() === 0, 'never called offline')
  },

  async 'session ended on the server'({ w, ok }) {
    const p = await w.page(); await join(p, w, 'alex'); const id = await who(p)
    await p.route('**/api/mutations', r => r.abort())
    await task(p, 'Written before it ended')
    await w.command('signout', 'alex')
    await p.unroute('**/api/mutations')
    await p.locator('#add-task').fill('Written after it ended'); await p.locator('#add-task').press('Enter')
    await heading(p, 'Sign in')
    const left = await kept(p)
    ok(!('sd.who' in left) && !(`sd.${id}.last.v1` in left) && !(`sd.${id}.profile.v1` in left) && !(`sd.${id}.ui.v2` in left), `the saved copies are gone: ${Object.keys(left)}`)
    ok(left[`sd.${id}.outbox.v1`]?.includes('before it ended') && left[`sd.${id}.outbox.v1`]?.includes('after it ended'), 'what was not sent is kept')
    await signIn(p, 'alex'); await ready(p); await wait(p, 800)
    const there = (await server(p)).todos.map(t => t.text).sort()
    ok(there.join() === 'Written after it ended,Written before it ended', `and sent: ${there}`)
  },

  async 'offline, known person'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w, 'alex')
    await task(p, 'Seen offline'); await p.reload(); await ready(p)
    await p.route('**/api/**', r => r.abort())
    await p.reload(); await ready(p)
    ok((await todos(p)).includes('Seen offline') && await p.locator('.data-note').count() === 1, 'the week and the note')
    await shot('offline', p)
    const q = await w.page(); await q.route('**/api/**', r => r.abort()); await q.goto(w.origin); await heading(q, 'Can’t reach the server')
    await q.unroute('**/api/**'); await button(q, 'Try again').click(); await heading(q, 'Sign in')
  },

  async 'old copies move to the first account only'({ w, ok }) {
    const old = async () => {
      const p = await w.page()
      await p.addInitScript(() => {
        if (sessionStorage.getItem('seeded')) return
        sessionStorage.setItem('seeded', '1')
        const at = new Date().toISOString()
        localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', weekStart: 1, name: 'Robin' }))
        localStorage.setItem('sd.outbox.v1', JSON.stringify([{ mid: 'old-1', at, type: 'todo.add', todo: { id: 'old', text: 'From before accounts', status: 'todo', completedAt: null, sortOrder: 0, createdAt: at, source: 'manual' } }]))
      })
      return p
    }
    const alex = await old(); await join(alex, w, 'alex'); await wait(alex, 800)
    const a = await kept(alex), id = await who(alex)
    ok(!('sd.ui.v2' in a) && !('sd.outbox.v1' in a) && JSON.parse(a[`sd.${id}.ui.v2`]).weekStart === 1, `moved: ${Object.keys(a)}`)
    ok((await server(alex)).todos.some(t => t.text === 'From before accounts'), 'and what waited is sent')
    ok((await profile(alex)).name === 'Robin', `the name kept from before stays: ${(await profile(alex)).name}`)
    const sam = await old(); await join(sam, w, 'sam'); await wait(sam, 800)
    const s = await kept(sam)
    ok(s['sd.outbox.v1']?.includes('From before accounts') && 'sd.ui.v2' in s, `left alone for anyone else: ${Object.keys(s)}`)
    ok(!(await server(sam)).todos.length && JSON.parse(s[`sd.${await who(sam)}.ui.v2`]).weekStart === 0, 'and not theirs')
  },

  async passkeys({ w, ok, shot }) {
    const p = await w.page()
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('WebAuthn.enable')
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })
    await join(p, w, 'alex'); const id = await who(p)
    await settings(p)
    await button(p, 'Add a passkey').click()
    const form = p.getByRole('form', { name: 'Add a passkey' })
    await form.getByLabel('Name for this passkey').fill('Alex’s laptop'); await form.getByLabel('Current password', { exact: true }).fill(OTHER); await form.getByRole('button', { name: 'Add passkey' }).click()
    await form.getByText('That is not your current password.').waitFor()
    await form.getByLabel('Current password', { exact: true }).fill(PASS); await form.getByRole('button', { name: 'Add passkey' }).click()
    await p.locator('.sig-title', { hasText: 'Alex’s laptop' }).waitFor()
    await focus(p, ok, 'Add a passkey', 'adding a passkey')
    await p.keyboard.press('Escape'); await wait(p)
    await menu(p, 'Sign out'); await heading(p, 'Sign in'); await shot('passkey', p)
    // Closing the system's dialog is not an error.
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false })
    await button(p, 'Use a passkey').click(); await wait(p, 1500)
    ok(await p.getByRole('alert').count() === 0, `cancelled quietly: ${await p.getByRole('alert').allInnerTexts()}`)
    await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true })
    await button(p, 'Use a passkey').click(); await ready(p)
    ok(await who(p) === id, 'signed in with no typing')
    await settings(p)
    const remove = button(p, 'Remove passkey Alex’s laptop'); await remove.click()
    ok(await p.locator('.sig-title', { hasText: 'Alex’s laptop' }).count() === 1, 'one press only asks')
    ok(await armed(p).getAttribute('aria-label') === 'Click again to remove passkey Alex’s laptop', `armed, it keeps its name: ${await armed(p).getAttribute('aria-label')}`)
    await armed(p).click(); await p.locator('.sig-title', { hasText: 'Alex’s laptop' }).waitFor({ state: 'detached' })
    await wait(p, 300); ok(await at(p) !== 'BODY', 'focus after removing a passkey')
  },

  async 'devices and keys'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w, 'alex')
    const phone = await w.page({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/605.1' }); await phone.goto(w.origin); await signIn(phone, 'alex'); await ready(phone)
    await settings(p)
    ok(await p.locator('.sig-this').count() === 1 && await button(p, 'Sign out Safari on iPhone').count() === 1, 'both devices, one of them this')
    ok(!(await p.locator('.sig').innerText()).includes('Email'), 'no email row without mail')
    await button(p, 'Rename Safari on iPhone').click(); await field(p, 'New name for Safari on iPhone').fill('Alex’s phone'); await p.keyboard.press('Enter')
    await button(p, 'Sign out Alex’s phone').waitFor()
    await focus(p, ok, 'Rename Alex’s phone', 'Enter on a new name')
    await button(p, 'Rename Alex’s phone').click(); await p.keyboard.press('Escape')
    await focus(p, ok, 'Rename Alex’s phone', 'Esc on the name')
    // As long a name as fits: the pencil stays beside it.
    const long = 'Alex’s very long phone name '.padEnd(60, 'x')
    await button(p, 'Rename Alex’s phone').click(); await field(p, 'New name for Alex’s phone').fill(long); await p.keyboard.press('Enter'); await button(p, `Rename ${long}`).waitFor()
    ok(await button(p, `Rename ${long}`).evaluate(pen => { const a = pen.previousElementSibling.getBoundingClientRect(), b = pen.getBoundingClientRect(); return b.left >= a.right - 1 && b.top < a.bottom && b.bottom > a.top }), 'the pencil stays beside a long name')
    await shot('long-name', p)
    await button(p, `Rename ${long}`).click(); await field(p, `New name for ${long}`).fill('Alex’s phone'); await p.keyboard.press('Enter'); await button(p, 'Sign out Alex’s phone').waitFor()
    const days = p.getByRole('combobox', { name: /Alex’s phone/ })
    await days.click(); await p.getByRole('option', { name: '7 days', exact: true }).click()
    await days.filter({ hasText: '7 days' }).waitFor()
    await p.getByRole('group', { name: /new devices/i }).getByRole('button', { name: 'No limit' }).click(); await wait(p)
    // Real tabs: one stop for Tab, the arrows and Home and End choose.
    const signIns = p.getByRole('tab', { name: 'Sign-in', exact: true }), agents = p.getByRole('tab', { name: 'Agents', exact: true })
    const chosen = async t => await t.getAttribute('aria-selected') === 'true' && await t.evaluate(e => e === document.activeElement) && await p.getByRole('tabpanel').count() === 1 && await p.getByRole('tabpanel').getAttribute('id') === await t.getAttribute('aria-controls')
    await signIns.focus()
    await p.keyboard.press('ArrowRight'); ok(await chosen(agents), 'right: Agents'); await p.keyboard.press('ArrowRight'); ok(await chosen(signIns), 'and round again')
    await p.keyboard.press('ArrowLeft'); ok(await chosen(agents), 'left, round'); await p.keyboard.press('Home'); ok(await chosen(signIns), 'Home'); await p.keyboard.press('End'); ok(await chosen(agents), 'End')
    ok(await agents.getAttribute('tabindex') === '0' && await signIns.getAttribute('tabindex') === '-1', 'one stop for Tab')
    await p.keyboard.press('Tab'); ok(await at(p) === 'new key', `Tab goes into the panel: ${await at(p)}`)
    await p.getByRole('button', { name: 'new key' }).click()
    const form = p.getByRole('form', { name: 'New key' })
    await p.keyboard.press('Escape'); await focus(p, ok, 'new key', 'Esc on the key form')
    await p.getByRole('button', { name: 'new key' }).click(); await form.getByRole('button', { name: 'Cancel' }).click(); await focus(p, ok, 'new key', 'Cancel on the key form')
    await p.getByRole('button', { name: 'new key' }).click()
    await form.getByRole('button', { name: 'Claude usage', exact: true }).click()
    await form.getByLabel('Name', { exact: true }).fill('Usage script'); await form.getByLabel('Current password', { exact: true }).fill(PASS)
    // At the end of the scrolled pane the form gives way to the shorter key, which moves everything: the brackets must stay on their option, not glide after it.
    await p.locator('.pop-body').evaluate(e => { e.scrollTop = 9999 }); await wait(p, 100)
    const off = p.evaluate(async () => {
      let most = 0
      for (const until = performance.now() + 1500; performance.now() < until; await new Promise(requestAnimationFrame)) { const [a, b] = ['.sg-pill', '.on'].map(s => document.querySelector(`.sig-tabs ${s}`).getBoundingClientRect()); most = Math.max(most, Math.abs(a.top + a.height / 2 - b.top - b.height / 2)) }
      return Math.round(most)
    })
    await form.getByRole('button', { name: 'Make key' }).click()
    const key = await p.locator('.sig-key').inputValue()
    ok(key.startsWith('sd_') && (await p.locator('.sig-made').innerText()).includes('won’t be shown again'), 'shown once')
    await focus(p, ok, 'Your new key', 'Make key')
    ok(!JSON.stringify(await kept(p)).includes(key), 'and not stored in the browser')
    const read = await fetch(`${w.origin}/api/snapshot`, { headers: { Authorization: `Bearer ${key}` } })
    ok(read.status === 403, `a key can’t read: ${read.status}`)
    await p.evaluate(() => { let kept = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { kept = t }, readText: async () => kept } }) }); await button(p, 'Copy key').click(); await p.getByText('Copied.').waitFor()
    ok(await off < 3, `the brackets left their option by ${await off}px`)
    await shot('settings', p)
    // The key is shown once: a look at the other tab must not lose it.
    await tab(p, 'Sign-in'); await tab(p, 'Agents'); ok(await p.locator('.sig-key').inputValue() === key, 'still there after a look at the other tab')
    await button(p, 'Done').click(); ok(await p.locator('.sig-key').count() === 0, 'gone after Done')
    await focus(p, ok, 'new key', 'Done')
    await button(p, 'Remove key Usage script').click()
    ok(await armed(p).getAttribute('aria-label') === 'Click again to remove key Usage script' && await p.getByRole('status').filter({ hasText: 'Click again to remove key Usage script' }).count() === 1, 'armed, it keeps its name and says so')
    await armed(p).press('Escape')
    ok(await armed(p).count() === 0 && await p.getByRole('tab', { name: 'Agents' }).isVisible(), 'Esc takes back only the first press, and Settings stays')
    await p.getByRole('button', { name: 'Remove key Usage script' }).click()
    await armed(p).click(); await p.getByText('No keys yet.').waitFor()
    await focus(p, ok, 'Keys for scripts', 'removing the last key')
    await tab(p, 'Sign-in')
    await button(p, 'Sign out Alex’s phone').click(); await armed(p).click(); await button(p, 'Sign out Alex’s phone').waitFor({ state: 'detached' })
    await wait(p, 300); ok(await at(p) !== 'BODY', 'focus after signing a device out')
    await task(phone, 'From a removed phone'); await heading(phone, 'Sign in')
    await signIn(phone, 'alex'); await ready(phone)
    await button(p, 'Change password').click(); await p.keyboard.press('Escape'); await focus(p, ok, 'Change password', 'Esc on the password form')
    await button(p, 'Change password').click()
    const change = p.getByRole('form', { name: 'Change password' })
    await change.getByLabel('Current password', { exact: true }).fill(PASS); await change.getByLabel('New password', { exact: true }).fill(OTHER); await change.getByRole('button', { name: 'Save' }).click()
    await p.getByText('Password changed. Other devices are signed out.').waitFor()
    await focus(p, ok, 'Change password', 'saving a new password')
    await task(phone, 'After the password changed'); await heading(phone, 'Sign in')
    await signIn(phone, 'alex', OTHER); await ready(phone)
    await p.keyboard.press('Escape'); await wait(p); await settings(p)
    await button(p, 'sign out all others').click(); await armed(p).click(); await wait(p, 800)
    await focus(p, ok, 'Devices', 'signing out all others')
    ok(await p.locator('.sig-this').count() === 1 && await p.locator('.sig-pen').count() === 1, 'only this one is left')
    await button(p, 'Sign out Edge on Windows').click(); await armed(p).click(); await heading(p, 'Sign in')
    ok(!('sd.who' in await kept(p)), 'signing out this one signs out')
  },

  /** Atrium and Liquid are put away, but Settings > Security shares its fields with the sign-in page. */
  async 'settings forms in the other themes'({ w, ok, shot }) {
    const p = await w.page(); await p.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('sd.themes', '1') })
    await join(p, w, 'alex')
    const nav = name => p.locator('.pop-nav button', { hasText: name }).click()
    await menu(p, 'All settings')
    for (const theme of ['Atrium', 'Liquid']) {
      await nav('Appearance'); await p.locator('button.sw', { hasText: theme }).click(); await wait(p, 1200)
      // The new theme draws its own dashboard and gear.
      if (!await p.locator('.pop-nav').count()) await p.getByRole('button', { name: 'Settings', exact: true }).click()
      await nav('Security'); await button(p, 'Change password').click()
      const form = p.getByRole('form', { name: 'Change password' }); await form.getByRole('button', { name: 'Save' }).click(); await form.getByRole('alert').waitFor(); await wait(p, 300)
      const bad = await form.evaluate(f => {
        const css = (s, k) => getComputedStyle(f.querySelector(s))[k], box = s => f.querySelector(s).getBoundingClientRect()
        const red = document.body.appendChild(Object.assign(document.createElement('i'), { style: 'color: var(--red)' })), want = getComputedStyle(red).color; red.remove()
        return Object.entries({ 'label above its field': box('label').bottom <= box('input.gi').top, 'show sits in the field': box('.si-show').right <= box('input.gi').right + 1 && box('.si-show').left > box('input.gi').left,
          'show has no grey box': css('.si-show', 'backgroundColor') === 'rgba(0, 0, 0, 0)', 'the error is red': css('.si-err', 'color') === want, 'the typed text is not': css('input.gi[aria-invalid]', 'color') !== want }).filter(([, is]) => !is).map(([what]) => what)
      })
      ok(!bad.length, `${theme} is not styled: ${bad}`)
      await shot(`settings-${theme.toLowerCase()}`, p)
      await form.getByRole('button', { name: 'Cancel' }).click()
    }
  },

  /** The server here sends no mail and is reached over localhost, so what depends on either is played by the browser. */
  async 'email and https screens'({ w, ok, shot }) {
    const session = { user: null, accounts: true, url: w.origin, email: true }, sent = []
    const p = await w.page()
    await p.route('**/api/session', r => r.fulfill({ json: r.request().method() === 'GET' ? session : { user: { id: 'made-up', username: 'alex', first: false } } }))
    await p.route('**/api/forgot', r => { sent.push(r.request().postDataJSON()); return r.fulfill({ status: 202, json: { ok: true } }) })
    await p.route('**/api/links/look', r => r.fulfill({ json: { kind: 'invite', username: null } }))
    await p.route('**/api/links/use', r => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: { confirmed: true } }) })
    await p.goto(w.origin); await heading(p, 'Sign in'); await field(p, 'Username').fill('alex'); await button(p, 'Forgot your password?').click()
    ok(await field(p, 'Username').inputValue() === 'alex', 'the name comes along'); await shot('forgot', p)
    await button(p, 'Email me a link').click(); await p.getByRole('status').filter({ hasText: 'a link is on its way' }).waitFor()
    await p.goto(`${w.origin}/#email=made-up`); await heading(p, 'Email confirmed'); await shot('email', p)
    ok(sent.filter(b => b.token).length === 1, `the link is used once: ${JSON.stringify(sent)}`)
    await p.goto('about:blank'); await p.goto(`${w.origin}/#invite=made-up`); await field(p, 'Email (optional)').waitFor()
    await p.goto('about:blank'); await p.goto(w.origin); await signIn(p, 'alex'); await heading(p, 'This address needs HTTPS'); await shot('https', p)
    ok(!('sd.who' in await kept(p)), 'nobody is remembered')
  },

  // Every screen, at the laptop, the monitor and a phone, dark and light; nothing may scroll sideways, and a phone's targets are 44px.
  async looks({ w, ok, shot }) {
    const sizes = { laptop: [1707, 903, 1.5], monitor: [2560, 1277, 1], phone: [390, 844, 2], small: [360, 740, 2] }
    const first = await w.page(); await join(first, w, 'alex'); await first.context().close()
    for (const [size, [width, height, deviceScaleFactor]] of Object.entries(sizes)) for (const mode of ['dark', 'light']) {
      const p = await w.page({ viewport: { width, height }, deviceScaleFactor })
      await p.addInitScript(mode => { if (location.protocol !== 'about:' && !localStorage.getItem('sd.look')) localStorage.setItem('sd.look', JSON.stringify({ mode })) }, mode)
      const see = async name => {
        await wait(p, 500)
        // On the dashboard only what this adds is looked at: the menu and the settings dialog.
        ok(await p.evaluate(() => (document.querySelector('.si') ? document.documentElement.scrollWidth <= innerWidth : [...document.querySelectorAll('.bp-profile:popover-open, .bp-dialog[open] .pop-body')].every(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= document.documentElement.scrollWidth))), `${size} ${mode} ${name} scrolls sideways`)
        if (width < 720) {
          const small = await p.evaluate(() => [...document.querySelectorAll('.si-card button, .si-card input:not([hidden]), .sig button, .sig input:not([hidden])')].filter(e => e.offsetParent && !e.closest('.seg') && e.getBoundingClientRect().height < 43.5).map(e => `${e.className || e.tagName} ${Math.round(e.getBoundingClientRect().height)}`))
          ok(!small.length, `${size} ${name}: under 44px ${small}`)
        }
        await shot(`${name}-${size}-${mode}`, p)
      }
      await p.goto(w.origin); await heading(p, 'Sign in'); ok(await p.evaluate(() => document.documentElement.dataset.mode) === mode, 'the look last used'); await see('signin')
      await field(p, 'Username').fill(`nobody-${size}-${mode}`); await field(p, 'Password').fill(OTHER); await field(p, 'Password').press('Enter'); await p.getByRole('alert').waitFor(); await see('wrong')
      await button(p, 'Forgot your password?').click(); await see('forgot-no-mail')
      await p.goto('about:blank'); await p.goto(await w.invite()); await heading(p, 'Create your account'); await see('invite')
      await p.goto('about:blank'); await p.goto(await w.reset('alex')); await heading(p, 'Choose a new password'); await see('reset')
      await p.goto('about:blank'); await p.goto(`${w.origin}/#reset=made-up`); await heading(p, 'This link doesn’t work'); await see('gone')
      await p.goto(w.origin); await signIn(p, 'alex'); await ready(p)
      if (width < 720) await p.locator('.bp-me').scrollIntoViewIfNeeded()
      await p.locator('.bp-me').click(); await wait(p, 250); const set = p.locator('.bp-profile').getByRole('button', { name: mode === 'light' ? 'Light' : 'Dark' })
      if (await set.getAttribute('aria-pressed') !== 'true') await set.click()
      await p.keyboard.press('Escape'); await wait(p, 1200)
      await p.locator('.bp-me').click(); await wait(p, 300); await see('menu'); await p.keyboard.press('Escape')
      await settings(p); await see('settings')
      await tab(p, 'Agents'); await see('settings-agents')
      await p.getByRole('button', { name: 'new key' }).click(); await p.getByRole('form', { name: 'New key' }).scrollIntoViewIfNeeded(); await see('settings-newkey')
      await p.context().close()
    }
  },
}

const only = process.argv.slice(2)
let failed = 0
async function go(name) {
  const bad = [], began = Date.now()
  let w
  try {
    w = await world(name)
    const shot = (n, p) => p.screenshot({ path: path.join(out, `login-${n}.png`) })
    await PARTS[name]({ w, shot, ok: (is, what) => { if (!is) bad.push(what) } })
  } catch (e) {
    bad.push(`${e.message.split('\n').slice(0, 6).join(' ')} at line ${e.stack.match(/login-check\.mjs:\d+/g)?.map(x => x.split(':')[1])}`)
  }
  if (w) { bad.push(...w.errors); await w.close() }
  if (bad.length) failed++
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name} (${Math.round((Date.now() - began) / 1000)} s)${bad.map(b => `\n     ${b}`).join('')}`)
}
const queue = Object.keys(PARTS).filter(n => (only.length ? only.some(o => n.includes(o)) : n !== 'looks'))
await Promise.all(Array.from({ length: 5 }, async () => { while (queue.length) await go(queue.shift()) }))
await browser.close()
await new Promise(r => setTimeout(r, 1500)) // Windows lets go of the folder a moment after the API has gone
rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
process.exit(failed ? 1 : 0)
