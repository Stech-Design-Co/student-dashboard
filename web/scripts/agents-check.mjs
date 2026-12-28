// Agents and messages, against the real API and a real browser: an agent's key made in Settings and used on /mcp as an agent would,
// what it put in on the page and in History, the reading switches, messages to a receiver of our own, and real emails in the highlights.
// Everyone is made up (Alex, agents called Hermes and Claude Code) and everything runs in a temporary folder; no data of yours is touched.
// npm run agents:check [part ...]   Pictures land in .shots/agents-*.png. Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
import { chromium } from 'playwright-core'
import { execFile, spawn } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer as createWeb } from 'node:http'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), root = path.resolve(web, '..')
const python = process.env.PYTHON ?? ['.venv/Scripts/python.exe', '.venv/bin/python'].map(p => path.join(root, 'api', p)).find(existsSync) ?? 'python'
const out = path.join(web, '.shots'), tmp = mkdtempSync(path.join(tmpdir(), 'agents-')), app = path.join(tmp, 'app')
mkdirSync(out, { recursive: true })
process.env.VITE_DATA_SOURCE = 'http'
await build({ root: web, logLevel: 'error', build: { outDir: path.join(app, 'web', 'dist'), emptyOutDir: true } })
mkdirSync(path.join(app, 'api'))
for (const f of readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.py'))) cpSync(path.join(root, 'api', f), path.join(app, 'api', f))
cpSync(path.join(root, 'contracts'), path.join(app, 'contracts'), { recursive: true })

const freePort = () => new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
const run = promisify(execFile)
const PASS = 'made up for tests only', ZONE = 'America/New_York'
const browser = await chromium.launch({ channel: 'msedge' })

/** What takes the messages: keeps each, and answers with `answer`. */
async function receiver() {
  const got = [], me = { got, answer: 200 }
  const server = createWeb((req, res) => {
    let body = ''
    req.on('data', d => { body += d }).on('end', () => { got.push({ path: req.url, headers: req.headers, body }); res.writeHead(me.answer).end() })
  })
  await new Promise(done => server.listen(0, '127.0.0.1', done))
  return Object.assign(me, { host: `127.0.0.1:${server.address().port}`, close: () => server.close() })
}

/** A server of its own, with an empty database, and the browsers that visit it. hosts: where it may send messages. */
async function world(name, hosts = '') {
  const port = await freePort(), origin = `http://localhost:${port}`, data = path.join(tmp, name.replace(/\W+/g, '-'))
  const env = { ...process.env, DATA_DIR: data, DASHBOARD_URL: origin, SMTP_HOST: '', SMTP_FROM: '', WEBHOOK_HOSTS: hosts }, cwd = path.join(app, 'api')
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
    async page(options = {}) {
      const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 }, locale: 'en-US', timezoneId: ZONE, ...options }); contexts.push(ctx)
      ctx.setDefaultTimeout(10_000)
      // A clipboard of its own: the parts run side by side, and the real one belongs to whoever sits at this computer.
      await ctx.addInitScript(() => { let kept = ''; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { kept = t }, readText: async () => kept } }) })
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
const tabs = p => p.getByRole('tab').allInnerTexts().then(t => t.map(s => s.trim().toLowerCase()).join())
const panel = p => p.getByRole('tabpanel')
const tab = async (p, name) => { await p.getByRole('tab', { name, exact: true }).click(); await wait(p, 300) }
const clip = p => p.evaluate(() => navigator.clipboard.readText())
/** Where the keyboard is; after an action it must never be nowhere (BODY). */
const at = p => p.evaluate(() => { const a = document.activeElement; return a === document.body ? 'BODY' : a.getAttribute('aria-label') || a.textContent })

/** From an invite link to the dashboard. */
async function join(p, w) {
  await p.goto(await w.invite())
  await field(p, 'Username').fill('alex'); await field(p, 'Password').fill(PASS)
  await button(p, 'Create account').click()
  await ready(p)
}
/** A request from the page, as the person it shows. */
const api = (p, method, url, body) => p.evaluate(async ([method, url, body]) => {
  const res = await fetch(`/api${url}`, { method, headers: { 'X-Dashboard-User': JSON.parse(localStorage.getItem('sd.who')), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) })
  return res.json()
}, [method, url, body])
const snapshot = p => api(p, 'GET', '/snapshot')
const agentsOf = async p => (await api(p, 'GET', '/account')).keys.filter(k => k.may === 'agent')

const menu = async (p, item) => { await p.locator('.bp-me').scrollIntoViewIfNeeded(); await p.locator('.bp-me').click(); await wait(p, 250); await p.locator('.bp-profile').getByRole('button', { name: item, exact: true }).click() }
const security = async (p, name) => { await menu(p, 'Security'); await p.getByRole('heading', { name: 'Devices' }).waitFor(); if (name) await tab(p, name) }
const close = async p => { await button(p, 'Close').click(); await wait(p, 300) }

/** Makes a key in the open Agents tab. */
async function newKey(p, name, kind = 'Agent') {
  await button(p, 'new key').click()
  const form = p.getByRole('form', { name: 'New key' })
  await form.getByRole('button', { name: kind, exact: true }).click()
  await form.getByLabel('Name', { exact: true }).fill(name); await form.getByLabel('Current password', { exact: true }).fill(PASS)
  await form.getByRole('button', { name: 'Make key' }).click()
}
const lines = (p, i) => panel(p).locator('.sig-pre').nth(i).innerText() // of the tab on screen: the others keep theirs
/** An agent, set up as the ready command says. */
async function connect(p) {
  const [, url, key] = /--transport http dashboard (\S+) --header "Authorization: Bearer (sd_[\w-]+)"/.exec(await lines(p, 0))
  return async (tool, given) => {
    const res = await fetch(url, { method: 'POST', headers: { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: given } }) })
    if (!res.ok) throw new Error(`${tool}: ${res.status} ${await res.text()}`)
    const got = (await res.json()).result
    if (got.isError) throw new Error(`${tool}: ${got.content[0].text}`)
    return got.content[0].text
  }
}

/* Dates near today, so this runs on any day. */
const two = n => String(n).padStart(2, '0')
const local = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return local(d) }
const hoursAgo = n => { const d = new Date(Date.now() - n * 3_600_000); return new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE, dateStyle: 'short', timeStyle: 'short' }).format(d).replace(' ', 'T') }
const LONG = 'The Office of Undergraduate Academic Integrity and Student Conduct, Appeals and Records'

const PARTS = {
  async 'keys and switches'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w); await security(p)
    ok(await tabs(p) === 'sign-in,agents,messages', `tabs: ${await tabs(p)}`)
    // Real tabs: the arrows choose, and Tab goes on into the panel.
    await p.getByRole('tab', { name: 'Sign-in', exact: true }).focus()
    for (const [key, name] of [['ArrowRight', 'Agents'], ['ArrowRight', 'Messages'], ['ArrowRight', 'Sign-in'], ['End', 'Messages'], ['ArrowLeft', 'Agents']]) {
      await p.keyboard.press(key)
      const t = p.getByRole('tab', { name, exact: true })
      ok(await t.getAttribute('aria-selected') === 'true' && await at(p) === name && await panel(p).count() === 1 && await panel(p).getAttribute('id') === await t.getAttribute('aria-controls'), `${key}: ${name}, at ${await at(p)}`)
    }
    ok((await panel(p).innerText()).includes('No agents yet.'), 'no agents at first')
    await shot('empty', p)
    const sent = []; p.on('request', r => { if (r.url().endsWith('/api/keys') && r.method() === 'POST') sent.push(r.postDataJSON()) })
    await button(p, 'new key').click()
    ok(await p.getByRole('form', { name: 'New key' }).getByRole('button', { name: 'Agent', exact: true }).getAttribute('aria-pressed') === 'true', 'an agent comes first')
    await p.keyboard.press('Escape'); await wait(p, 300); ok(await at(p) === 'new key' && await p.locator('.bp-dialog').isVisible(), 'Esc closes the form, not Settings')
    await newKey(p, 'Hermes'); await p.locator('.sig-key').waitFor()
    ok(sent[0]?.may === 'agent' && sent[0]?.zone === ZONE, `the browser’s time zone goes along: ${JSON.stringify(sent[0])}`)
    const key = await p.locator('.sig-key').inputValue()
    ok(key.startsWith('sd_') && (await p.locator('.sig-made').innerText()).includes('won’t be shown again'), 'shown once')
    ok(await lines(p, 0) === `claude mcp add --transport http dashboard ${w.origin}/mcp --header "Authorization: Bearer ${key}"`, `the command: ${await lines(p, 0)}`)
    ok(await lines(p, 1) === `mcp_servers:\n  dashboard:\n    url: "${w.origin}/mcp"\n    headers:\n      Authorization: "Bearer ${key}"`, `for Hermes: ${await lines(p, 1)}`)
    for (const [name, want] of [['Copy the Claude Code command', await lines(p, 0)], ['Copy the lines for Hermes', await lines(p, 1)], ['Copy key', key]]) {
      await button(p, name).click(); await wait(p, 200)
      ok((await clip(p)).replaceAll('\r', '') === want, `${name}: ${await clip(p)}`)
    }
    await shot('key-made', p)
    await tab(p, 'Sign-in'); await tab(p, 'Agents'); ok(await p.locator('.sig-key').inputValue() === key, 'still there after a look at another tab')
    await p.locator('.pop-nav button', { hasText: 'Classes' }).click(); await wait(p); await p.locator('.pop-nav button', { hasText: 'Security' }).click(); await p.getByRole('heading', { name: 'Devices' }).waitFor(); await tab(p, 'Agents')
    ok(await p.locator('.sig-key').count() === 0 && !(await p.locator('body').innerText()).includes(key), 'gone once you leave')
    ok(!JSON.stringify(await p.evaluate(() => ({ ...localStorage }))).includes(key), 'and never stored')

    await newKey(p, 'hermes')
    const name = p.getByRole('form', { name: 'New key' }).getByLabel('Name', { exact: true })
    await p.getByText('Another agent has this name. History tells agents apart by name.').waitFor()
    ok(await name.getAttribute('aria-invalid') === 'true' && await at(p) !== 'BODY', 'a taken name is pointed at')
    await shot('name-taken', p)
    await p.getByRole('form', { name: 'New key' }).getByRole('button', { name: 'Cancel' }).click()
    await newKey(p, 'Usage script', 'Claude usage'); await p.locator('.sig-key').waitFor()
    ok(await p.locator('.sig-pre').count() === 0, 'a script’s key has no lines for agents')
    await button(p, 'Done').click()
    const text = await panel(p).innerText()
    ok(text.indexOf('Hermes') < text.toLowerCase().indexOf('keys for scripts') && text.indexOf('Usage script') > text.toLowerCase().indexOf('keys for scripts'), 'agents stand first, apart from scripts')

    // Seeing more asks for the password, seeing less doesn’t.
    const sw = (title, value) => p.getByRole('group', { name: `${title}: Hermes` }).getByRole('button', { name: value, exact: true })
    const may = async () => { const [a] = await agentsOf(p); return `${a.read},${a.emails}` }
    ok(await sw('Can read', 'Off').getAttribute('aria-pressed') === 'true' && await p.getByRole('group', { name: 'Can read emails: Hermes' }).count() === 0, 'both off, and the second not offered')
    ok((await panel(p).innerText()).includes('Without “Can read”'), 'says what no reading means')
    await sw('Can read', 'On').click()
    const ask = p.getByRole('form', { name: 'Let Hermes read' })
    await ask.waitFor(); ok(await may() === 'false,false' && await at(p) !== 'BODY', 'asks first')
    await shot('password-asked', p)
    await ask.getByLabel('Current password', { exact: true }).fill('not the password at all'); await ask.getByRole('button', { name: 'Allow' }).click()
    await p.getByText('That is not your current password.').waitFor(); ok(await may() === 'false,false', 'wrong password changes nothing')
    await shot('wrong-password', p)
    await ask.getByLabel('Current password', { exact: true }).fill(PASS); await ask.getByRole('button', { name: 'Allow' }).click()
    await ask.waitFor({ state: 'detached' }); await wait(p, 300)
    ok(await may() === 'true,false' && await sw('Can read', 'On').evaluate(e => e === document.activeElement), `reads now, and the focus is on its switch: ${await at(p)}`)
    await sw('Can read emails', 'On').click()
    const mail = p.getByRole('form', { name: 'Let Hermes read emails' })
    await mail.getByLabel('Current password', { exact: true }).fill(PASS); await mail.getByRole('button', { name: 'Allow' }).click(); await mail.waitFor({ state: 'detached' })
    ok(await may() === 'true,true', 'reads emails')
    await shot('reads', p)
    await sw('Can read', 'Off').click(); await wait(p)
    ok(await may() === 'false,false' && await p.locator('.sig-form').count() === 0 && await p.getByRole('group', { name: 'Can read emails: Hermes' }).count() === 0, 'off takes emails with it, and asks nothing')
    await sw('Can read', 'On').click(); await ask.waitFor(); await p.keyboard.press('Escape'); await wait(p, 300)
    ok(await p.locator('.sig-form').count() === 0 && await p.locator('.bp-dialog').isVisible() && await sw('Can read', 'Off').evaluate(e => e === document.activeElement), 'Esc goes back to the switch')
    await button(p, 'Remove agent Hermes').click(); await p.locator('.sig-act.danger').click(); await p.getByText('No agents yet.').waitFor()
    await wait(p, 300); ok(await at(p) !== 'BODY' && (await agentsOf(p)).length === 0, 'removed')
  },

  async 'an agent at work'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w); await security(p, 'Agents')
    await newKey(p, 'Hermes'); await p.locator('.sig-key').waitFor()
    const call = await connect(p)
    await close(p)
    const batch = {
      assignments: [{ title: 'Essay 2', class: 'English', due_date: day(3) }, { title: 'Lab report', class: 'Physics', due_date: day(5), due_time: '17:00' }],
      exams: [{ title: 'Midterm', class: 'Physics', date: day(6), start: '10:00', end: '11:30' }],
      emails: [
        { from: 'Priya Nair', subject: 'Can you send the lab data?', received: hoursAgo(2), need: 'Send Priya the lab data', due_date: day(1) },
        { from: LONG, subject: `${LONG}: ${LONG}`, received: hoursAgo(1), need: `Answer: ${LONG}` },
        { from: 'Career Services', subject: 'Internship fair', received: hoursAgo(80), need: 'RSVP for the fair', due_date: day(20) },
      ],
    }
    const saved = await call('save_items', batch)
    ok(saved.startsWith('3 added, 3 saved'), `the agent is told: ${saved}`)
    await p.reload(); await ready(p)
    const home = p.locator('.email-panel')
    ok((await p.locator('.pn-c.assignments').innerText()).includes('Essay 2') && (await p.locator('.pn-c.exams').innerText()).includes('Midterm'), 'on the page')
    const rows = await home.locator('.em').evaluateAll(l => l.map(e => ['.em-from', '.em-subj', '.em-chip', '.em-when'].map(s => e.querySelector(s)?.textContent)))
    ok(rows.length === 3 && rows[0][0] === LONG && rows[1].join('|') === 'Priya Nair|Can you send the lab data?|Send Priya the lab data|2h' && rows[2][0] === 'Career Services' && /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)$/.test(rows[2][3]), `real emails, newest first: ${JSON.stringify(rows)}`)
    ok(await home.locator('.em-chip.acc').allInnerTexts().then(t => t.join()) === 'Send Priya the lab data', 'the one due soon stands out')
    ok(await home.evaluate(e => [...e.querySelectorAll('.em, .em > *')].every(x => x.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1)), 'long texts are cut, not pushed out')
    await shot('highlights', p)
    // The same three on the Emails page and in Today's plan.
    await home.locator('.ri', { hasText: 'Priya' }).click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Add its reply to today’s plan' }).click(); await wait(p)
    ok((await p.locator('.agenda-panel').innerText()).includes('Send Priya the lab data'), 'in today’s plan')
    await home.locator('.ri', { hasText: 'Career' }).click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Mark done' }).click(); await wait(p, 900)
    await p.locator('.bp-nav').getByRole('button', { name: 'Emails', exact: true }).click(); await wait(p, 700)
    const needs = await p.locator('.pg-main .list-scroll > ul > li .t1').allInnerTexts()
    ok(needs.length === 2 && needs.includes('Send Priya the lab data') && await p.locator('.pg-main .done-head').innerText().then(t => t.includes('1')), `the Emails page agrees: ${needs}`)
    await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click(); await ready(p)

    await menu(p, 'History'); await p.locator('.hy-run').first().waitFor()
    const runs = () => p.locator('.hy-run .hy-open').allInnerTexts().then(t => t.map(s => s.replace(/\s+/g, ' ').trim()))
    ok((await runs()).some(r => /^\S? ?Hermes .*6 added/.test(r)), `History names it: ${(await runs()).join(' / ')}`)
    const back = await call('undo_mine', { what: 'last' })
    ok(back.startsWith('4 undone, 2 left alone') && back.includes('it was changed since') && back.includes('it is in your plan'), `the agent takes back what you haven’t touched: ${back}`)
    await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click(); await ready(p); await menu(p, 'History'); await p.locator('.hy-run').first().waitFor()
    ok((await runs())[0].includes('Undo, Hermes'), `its undo: ${(await runs())[0]}`)
    await call('save_items', { todos: [{ title: 'Print the essay' }, { title: 'Book a room' }] })
    await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click(); await ready(p); await menu(p, 'History'); await p.locator('.hy-run').first().waitFor()
    ok((await runs())[0].includes('2 added'), `the new run: ${(await runs())[0]}`)
    await shot('history', p)
    await p.getByRole('button', { name: /^Undo: Hermes, .*2 added$/ }).click()
    await p.locator('.sig-act.danger').click(); await wait(p, 900) // several at once ask a second time
    ok((await snapshot(p)).todos.length === 0, `undone on the page: ${await p.locator('.hy-said').innerText()} ${JSON.stringify((await snapshot(p)).todos.map(t => t.text))}`)
  },

  async messages({ w, ok, shot, hook }) {
    const p = await w.page(); await join(p, w)
    const mine = (id, text) => ({ mid: `check-${id}`, at: new Date().toISOString(), type: 'todo.add', todo: { id, text, status: 'todo', completedAt: null, sortOrder: 0, createdAt: new Date().toISOString(), source: 'manual' } })
    await api(p, 'POST', '/mutations', [mine('t1', 'Book lab slot'), mine('t2', 'Pay phone bill')])
    await security(p, 'Agents'); await newKey(p, 'Hermes'); await p.locator('.sig-key').waitFor(); const call = await connect(p)
    await tab(p, 'Messages')
    ok((await panel(p).innerText()).includes('nothing is sent'), 'off at first')
    await shot('messages-empty', p)
    await button(p, 'Add address').click()
    const form = p.getByRole('form', { name: 'Address' }), address = field(form, 'Address'), pass = field(form, 'Current password'), save = form.getByRole('button', { name: 'Save' })
    ok((await form.innerText()).includes(`Messages can go to ${hook.host}.`), 'the allowed hosts are named')
    await address.fill('http://elsewhere.invalid/x'); await pass.fill(PASS); await save.click()
    await form.getByRole('alert').filter({ hasText: `not an address on the list; messages can go to ${hook.host}` }).waitFor()
    ok(!(await form.innerText()).includes('Messages can go to'), 'and it is said once')
    await shot('address-refused', p)
    await address.fill(`http://${hook.host}/webhooks/dashboard`); await pass.fill('not the password at all'); await save.click()
    await p.getByText('That is not your current password.').waitFor()
    await pass.fill(PASS); await save.click(); await form.waitFor({ state: 'detached' })
    const secret = await field(p, 'Your new secret').inputValue()
    ok(secret.startsWith('whsec_') && (await lines(p, 0)).includes(`secret: "${secret}"`) && (await lines(p, 0)).includes('prompt: "{data.text}"'), 'the secret, and the lines for Hermes')
    await button(p, 'Copy secret').click(); await wait(p, 200); ok(await clip(p) === secret, 'copied')
    await shot('secret', p)
    await button(p, 'Done').click(); ok(await field(p, 'Your new secret').count() === 0 && await at(p) !== 'BODY', 'gone after Done')
    const signed = m => `v1,${createHmac('sha256', Buffer.from(secret.slice(6), 'base64')).update(`${m.headers['webhook-id']}.${m.headers['webhook-timestamp']}.${m.body}`).digest('base64')}`
    const tested = Date.now()
    await button(p, 'Send a test').click(); await p.getByText('Arrived just now').waitFor()
    ok(hook.got.length === 1 && hook.got[0].headers['webhook-signature'] === signed(hook.got[0]) && JSON.parse(hook.got[0].body).type === 'dashboard.test', `a signed test: ${hook.got.length}`)
    await button(p, 'Send a test').click(); await p.getByText('Too many tries.', { exact: false }).waitFor()
    ok(hook.got.length === 1, 'not twice at once')
    // An agent takes something of yours: a message says so.
    await call('delete_items', { items: [{ item: 'Book lab slot' }] })
    for (let i = 0; i < 50 && hook.got.length < 2; i++) await wait(p, 100)
    const told = JSON.parse(hook.got[1]?.body ?? '{"data":{}}')
    ok(told.type === 'dashboard.changed' && told.data.text === 'Hermes changed your dashboard.\n“Book lab slot”: deleted', `the message: ${JSON.stringify(told)}`)
    await p.getByRole('group', { name: 'Your things changed' }).getByRole('button', { name: 'Off', exact: true }).click(); await wait(p)
    ok((await api(p, 'GET', '/webhook')).changed === false && (await api(p, 'GET', '/webhook')).unclear === true, 'one switch, not the other')
    await call('delete_items', { items: [{ item: 'Pay phone bill' }] }); await wait(p, 1200)
    ok(hook.got.length === 2, 'nothing sent with it off')
    hook.answer = 500
    await wait(p, Math.max(0, 5200 - (Date.now() - tested)))
    await button(p, 'Send a test').click()
    await p.getByText('Didn’t arrive just now: it answered 500.').waitFor()
    await shot('failed', p)
    await button(p, 'Change address').click()
    await field(form, 'Current password').fill(PASS); await form.getByRole('button', { name: 'Remove address' }).click(); await form.waitFor({ state: 'detached' })
    ok((await api(p, 'GET', '/webhook')).url === null && (await panel(p).innerText()).includes('nothing is sent'), 'removed')
  },

  async 'no hosts, no tab'({ w, ok }) {
    const p = await w.page(); await join(p, w); await security(p)
    ok(await tabs(p) === 'sign-in,agents', `tabs: ${await tabs(p)}`)
    await p.getByRole('tab', { name: 'Agents', exact: true }).click(); await p.keyboard.press('ArrowRight')
    ok(await at(p) === 'Sign-in', 'the arrows go round the two')
  },

  async phone({ w, ok, shot, hook }) {
    const p = await w.page({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2 }); await join(p, w)
    await security(p, 'Agents')
    const fits = async what => ok(await p.locator('.pop-body').evaluate(e => e.scrollWidth <= e.clientWidth && [...e.querySelectorAll('button, input, pre, .sig-title, .sig-sub')].every(x => !x.offsetParent || x.getBoundingClientRect().right <= e.getBoundingClientRect().right + 1)), `${what} fits a phone`)
    await newKey(p, 'A very long name for an agent that goes on and onXXXXXXXXXXXX'); await p.locator('.sig-key').waitFor(); await fits('a new key')
    await shot('phone-key', p)
    await button(p, 'Done').click(); await fits('the agents')
    await tab(p, 'Messages'); await button(p, 'Add address').click()
    const form = p.getByRole('form', { name: 'Address' })
    await field(form, 'Address').fill(`http://${hook.host}/webhooks/${'long'.repeat(60)}`); await field(form, 'Current password').fill(PASS); await form.getByRole('button', { name: 'Save' }).click(); await form.waitFor({ state: 'detached' })
    await fits('a long address')
    await shot('phone-messages', p)
  },
}

const only = process.argv.slice(2)
let failed = 0
async function go(name) {
  const bad = [], began = Date.now()
  let w, hook
  try {
    hook = name === 'no hosts, no tab' ? null : await receiver()
    w = await world(name, hook?.host)
    const shot = (n, p) => p.screenshot({ path: path.join(out, `agents-${n}.png`) })
    await PARTS[name]({ w, shot, hook, ok: (is, what) => { if (!is) bad.push(what) } })
  } catch (e) {
    bad.push(`${e.message.split('\n').slice(0, 6).join(' ')} at line ${e.stack.match(/agents-check\.mjs:\d+/g)?.map(x => x.split(':')[1])}`)
  }
  if (w) { bad.push(...w.errors); await w.close() }
  hook?.close()
  if (bad.length) failed++
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name} (${Math.round((Date.now() - began) / 1000)} s)${bad.map(b => `\n     ${b}`).join('')}`)
}
const queue = Object.keys(PARTS).filter(n => !only.length || only.some(o => n.includes(o)))
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await go(queue.shift()) }))
await browser.close()
await new Promise(r => setTimeout(r, 1500)) // Windows lets go of the folder a moment after the API has gone
try { rmSync(tmp, { recursive: true, force: true }) } catch { /* left for the system to clear */ }
process.exit(failed ? 1 : 0)
