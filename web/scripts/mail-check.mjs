// Emails in full, against the real API and a real browser: an agent saves them over /mcp, and the page shows rows, the card and its
// draft, and Settings > Emails. Everyone is made up (Alex, an agent called Hermes) and everything runs in a temporary folder.
// npm run mail:check [part ...]   Pictures land in .shots/mail-*.png. Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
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
const out = path.join(web, '.shots'), tmp = mkdtempSync(path.join(tmpdir(), 'mail-')), app = path.join(tmp, 'app')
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

/** A server of its own, with an empty database, and the browsers that visit it. */
async function world(name) {
  const port = await freePort(), origin = `http://localhost:${port}`, data = path.join(tmp, name.replace(/\W+/g, '-'))
  const env = { ...process.env, DATA_DIR: data, DASHBOARD_URL: origin, SMTP_HOST: '', SMTP_FROM: '', WEBHOOK_HOSTS: '' }, cwd = path.join(app, 'api')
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
      const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 }, deviceScaleFactor: 1.5, locale: 'en-US', timezoneId: ZONE, ...options }); contexts.push(ctx)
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
const ready = async p => { await p.locator('.cal-title').waitFor(); await wait(p, 700) }
const button = (p, name) => p.getByRole('button', { name, exact: true })
const field = (p, name) => p.getByLabel(name, { exact: true })
const home = p => p.locator('.email-panel')
const row = (p, who) => home(p).locator('.em-list .em', { hasText: who })
const card = p => p.locator('.cp.mc')
const draft = p => card(p).locator('textarea')
/** Where the keyboard is; after an action it must never be nowhere (BODY). */
const at = p => p.evaluate(() => { const a = document.activeElement; return a === document.body ? 'BODY' : a.getAttribute('aria-label') || a.textContent })
const api = (p, method, url, body) => p.evaluate(async ([method, url, body]) => {
  const res = await fetch(`/api${url}`, { method, headers: { 'X-Dashboard-User': JSON.parse(localStorage.getItem('sd.who')), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) })
  return res.json()
}, [method, url, body])
const idOf = async (p, who) => (await api(p, 'GET', '/snapshot')).emails.find(e => e.from === who).id
const stored = async (p, who) => api(p, 'GET', `/emails/${await idOf(p, who)}`)
/** The open card against its row and the pane's line. */
const beside = (p, who) => p.evaluate(who => {
  const c = document.querySelector('.cp.mc').getBoundingClientRect(), b = [...document.querySelectorAll('[data-mail]')].find(x => x.textContent.includes(who)), r = b.closest('li').getBoundingClientRect()
  const pane = b.closest('.pn-c, .pn-pane, .panel').getBoundingClientRect(), rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  return { off: (c.top + c.bottom) / 2 - (r.top + r.bottom) / 2, gap: (pane.left - 1 - c.right) / rem, top: c.top, bottom: innerHeight - c.bottom, left: c.left, right: innerWidth - c.right, width: c.width, vw: innerWidth }
}, who)
const inside = p => p.evaluate(() => {
  const c = document.querySelector('.cp.mc'), box = c.getBoundingClientRect()
  return [...c.querySelectorAll('*')].filter(x => x.offsetParent && !x.closest('.mc-body > *, textarea, svg') && x.getBoundingClientRect().right > box.right + 1).map(x => x.className)
})

const two = n => String(n).padStart(2, '0')
const local = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return local(d) }
const hoursAgo = n => new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE, dateStyle: 'short', timeStyle: 'short' }).format(new Date(BEGAN - n * 3_600_000)).replace(' ', 'T')

const LAB = 'Hi Alex,\n\nI’m making the plots for our lab report tonight. Could you send me the raw data from Tuesday’s run? The CSV is fine. I’d like to have it before Friday, so Dr. Okafor can still look at our draft.\n\nDid you write down the room temperature? I can’t find it in my notes.\n\nThanks,\nPriya'
const REPLY = 'Hi Priya,\n\nI’ll send you the CSV from Tuesday’s run before Friday. I’ll look for the room temperature in my notes and add it.\n\nAlex'
const EMAILS = [
  { from: 'Dr. Okafor', subject: 'Re: Thermo midterm review session moved to Thursday', received: 2, text: 'Hi all, because of the holiday we’re moving our midterm review to Thursday at 5 PM in Engineering 204.', summary: 'Review session moved to Thursday. Say if you can come.' },
  { from: 'Canvas', subject: 'Grade posted: Statics Homework 7', received: 5, text: 'Your grade for Homework 7 has been posted. You can see it in the gradebook.' },
  { from: 'Priya Nair', subject: 'Can you send the lab data before Friday?', received: 20, need: 'Send Priya the lab data', due: 4, text: LAB, draft: REPLY, summary: 'Priya needs Tuesday’s lab data and the room temperature by Friday.', attachments: ['lab3.pdf', 'rubric.docx'] },
  { from: 'University Registrar', subject: 'Spring course registration closes November 15', received: 26, need: 'Register for spring courses', due: 12, text: 'Dear student,\n\n' + 'Registration for the spring term closes on November 15 at 5 PM. Check your holds before you register.\n\n'.repeat(30) },
  { from: 'Odd One', subject: `${'Donaudampfschifffahrtsgesellschaft'.repeat(3)} <b>not bold</b>`, received: 60, need: 'x'.repeat(200), text: `<img src=https://example.com/x onerror=alert(1)><script>alert(1)</script>\n${'Einwortohneende'.repeat(200)}\nمرحبا بكم في الجامعة\n‮reversed 🧑‍🎓`, draft: 'y'.repeat(300), attachments: [`${'long-name-'.repeat(15)}.pdf`] },
  { from: 'Career Services', subject: 'Reminder: internship fair RSVP due this week', received: 80, need: 'RSVP for the internship fair', due: 20 },
]

/** As an agent sends one. The times are worked out once: saved again with the same time, it is the same email. */
const BEGAN = Date.now(), sent = ({ received, due, ...e }) => ({ ...e, received: hoursAgo(received), ...(due && { due_date: day(due) }) })

/** From an invite link to the dashboard, with the emails above in it, saved by an agent as one would. */
async function join(p, w, emails = EMAILS) {
  await p.goto(await w.invite())
  await field(p, 'Username').fill('alex'); await field(p, 'Password').fill(PASS)
  await button(p, 'Create account').click()
  await ready(p)
  const got = await api(p, 'POST', '/keys', { password: PASS, name: 'Hermes', may: 'agent', zone: ZONE })
  const call = async (tool, given) => {
    const res = await fetch(`${w.origin}/mcp`, { method: 'POST', headers: { Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json', Authorization: `Bearer ${got.key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: tool, arguments: given } }) })
    const answer = (await res.json()).result
    if (answer.isError) throw new Error(`${tool}: ${answer.content[0].text}`)
    return answer.content[0].text
  }
  await call('save_items', { emails: emails.map(sent) })
  await p.reload(); await ready(p)
  return call
}
const open = async (p, who) => { await row(p, who).click(); await card(p).waitFor(); await wait(p, 500) }
const shut = async p => { await p.keyboard.press('Escape'); await card(p).waitFor({ state: 'detached' }) }

const PARTS = {
  async 'rows and card'({ w, ok, shot }) {
    const p = await w.page(); await join(p, w)
    const rows = () => home(p).locator('.em-list .em').evaluateAll(l => l.map(e => [...e.children].filter(c => c.offsetParent).map(c => c.className.replace('t1 ', '').replace('t2 ', '')).join(' ')))
    let got = await rows()
    ok(got[0] === 'em-from em-sum em-when' && got[2] === 'em-from em-sum tg em-due y em-when' && got[1] === 'em-from em-subj em-pre em-when' && got[5] === 'em-from em-subj em-chip em-when', `summary, else the text, else as before: ${got.join(' | ')}`)
    const tags = await home(p).locator('.em-due').evaluateAll(l => l.map(e => `${e.closest('.em').querySelector('.em-from').textContent}: ${e.textContent}, ${e.title}`))
    ok(tags.length === 1 && /^Priya Nair: 4d, Due \w{3} \d+$/.test(tags[0]), `how long is left, only on what is due within six days: ${tags}`)
    await shot('rows-summary', p)
    await open(p, 'Priya')
    let c = await beside(p, 'Priya')
    ok(Math.abs(c.off) <= 1 && Math.abs(c.gap - 1.6) < 0.2, `middle on the row's middle, clear of the line: ${JSON.stringify(c)}`)
    const said = (await card(p).innerText()).replace(/\s+/g, ' ')
    ok(/email · yesterday|email · today/i.test(said) && said.includes('From: Priya Nair') && said.includes('Did you write down') && said.includes('2 attachments, not kept here: lab3.pdf, rubric.docx') && said.includes('Draft from Hermes') && /due (mon|tue|wed|thu|fri|sat|sun),/i.test(said), `the card says: ${said}`)
    ok((await draft(p).inputValue()) === REPLY, 'the draft is there to edit')
    ok((await card(p).locator('.mc-actions button').allInnerTexts()).join('|') === 'Resolve|Add to today’s plan|Snooze', 'what to do with it')
    ok(await card(p).evaluate(e => e === document.activeElement) && (await inside(p)).length === 0, `the card has the focus, nothing sticks out: ${await inside(p)}`)
    await shot('card', p)
    await button(p, 'Copy the draft').click(); await wait(p, 200)
    ok(await p.evaluate(() => navigator.clipboard.readText()) === REPLY && await button(p, 'Copied').count() === 1, 'copied')
    const x = await card(p).evaluate(c => { const m = r => [r.left + r.width / 2, r.top + r.height / 2], one = b => { const [a, d] = [m(b.getBoundingClientRect()), m(b.querySelector('svg').getBoundingClientRect())]; return Math.hypot(a[0] - d[0], a[1] - d[1]) }; return [...c.querySelectorAll('.mc-x, .mc-copy')].map(one) })
    ok(x.length === 2 && x.every(d => d < 0.05), `the icons stand in the middle of their buttons: ${x}`)
    await shut(p)
    ok((await at(p)).includes('Priya'), `Esc closes, the focus is back on the row: ${await at(p)}`)

    // The keyboard: Enter opens, Tab goes through the card, Esc comes back.
    await p.keyboard.press('Enter'); await card(p).waitFor(); await wait(p, 500)
    const stops = []
    for (let i = 0; i < 7; i++) { await p.keyboard.press('Tab'); stops.push(await at(p)) }
    ok(stops.includes('Copy the draft') && stops.some(s => s.startsWith('Draft of your reply')) && stops.includes('Resolve') && stops.includes('Close') && stops.includes('Snooze') && !stops.includes('BODY'), `Tab: ${stops.join(' / ').slice(0, 300)}`)
    await button(p, 'Snooze').click()
    ok((await card(p).locator('.mc-actions button').allInnerTexts()).at(-1) === 'Cancel' && await at(p) !== 'BODY', 'the choices stand where the buttons were')
    await shot('snooze', p)
    await p.keyboard.press('Escape'); await wait(p, 200)
    ok(await card(p).count() === 1 && await at(p) === 'Snooze', `Esc takes back the choices first: ${await at(p)}`)
    await shut(p)

    // Elsewhere closes it, another row takes its place, the same row closes it.
    await open(p, 'Priya'); await p.mouse.click(5, 5); await card(p).waitFor({ state: 'detached' })
    ok((await at(p)).includes('Priya'), `a click elsewhere: ${await at(p)}`)
    await open(p, 'Priya'); await row(p, 'Canvas').click(); await wait(p, 600)
    ok(await card(p).count() === 1 && (await card(p).innerText()).includes('Grade posted'), 'another row')
    ok((await card(p).locator('.mc-actions button').allInnerTexts()).join('|') === 'Resolve|Snooze' && await draft(p).count() === 0 && !(await card(p).innerText()).includes('Due '), 'news has Resolve and Snooze')
    await row(p, 'Canvas').click(); await card(p).waitFor({ state: 'detached' })

    // Long and odd: the text scrolls inside, stays plain text, and the card stays on screen with its middle where it can.
    await open(p, 'Registrar')
    ok(await card(p).locator('.mc-body').evaluate(e => e.scrollHeight > e.clientHeight + 100), 'a long text scrolls inside the card')
    ok(await card(p).evaluate(e => e.offsetHeight <= innerHeight * 0.7 + 1), 'a long email leaves the page in sight')
    c = await beside(p, 'Registrar')
    ok(c.top >= 11 && c.bottom >= 11, `on screen: ${JSON.stringify(c)}`)
    await card(p).locator('.mc-body').evaluate(e => { e.scrollTop = 500 }); await wait(p, 200)
    ok(Math.abs((await beside(p, 'Registrar')).top - c.top) < 0.5, 'scrolling the text leaves the card where it is')
    await shot('card-long', p)
    await shut(p)
    await open(p, 'Odd One')
    ok(await card(p).locator('img, script, b b, a').count() === 0 && (await card(p).locator('.mc-text').textContent()).startsWith('<img src='), 'shown as text, never as a page')
    ok(!(await card(p).locator('.mc-text').textContent()).includes('‮'), 'no sign that turns the text around')
    ok((await inside(p)).length === 0 && await card(p).locator('.mc-body').evaluate(e => e.scrollWidth <= e.clientWidth), `nothing sticks out: ${await inside(p)}`)
    await shot('card-odd', p)
    await shut(p)

    // Near the top and the bottom edge it shifts to stay on screen.
    for (const height of [903, 560]) {
      await p.setViewportSize({ width: 1707, height }); await wait(p, 500)
      for (const who of ['Dr. Okafor', 'Career']) {
        await row(p, who).scrollIntoViewIfNeeded(); await open(p, who)
        const x = await beside(p, who)
        ok(x.top >= 11 && x.bottom >= 11 && (Math.abs(x.off) <= 1 || Math.abs(x.top - 12) <= 1 || Math.abs(x.bottom - 12) <= 1), `${who} at ${height}: ${JSON.stringify(x)}`)
        if (who === 'Career') { ok((await card(p).innerText()).includes('No text is kept'), 'no text'); await shot(`card-bottom-${height}`, p) }
        await shut(p)
      }
    }
  },

  async draft({ w, ok, shot }) {
    const p = await w.page({ viewport: { width: 2560, height: 1277 }, deviceScaleFactor: 1 }); const call = await join(p, w)
    await open(p, 'Priya')
    await shot('card-wide', p)
    const before = await beside(p, 'Priya')
    await draft(p).fill('My own words'); await wait(p, 1500)
    ok((await stored(p, 'Priya Nair')).draft === 'My own words', 'saved after a pause')
    // The list is fetched again while the card is open: it stays, where it is, with what is being typed.
    await draft(p).fill('My own words, still typing')
    await call('save_items', { emails: [{ from: 'Dean', subject: 'A newer one', received: hoursAgo(0), text: 'Hello.' }] })
    const asked = p.waitForResponse(r => r.url().endsWith('/api/snapshot'))
    await p.evaluate(() => { const real = Date.now; Date.now = () => real() + 120_000; dispatchEvent(new Event('focus')); Date.now = real })
    await asked; await wait(p, 900)
    ok(await row(p, 'Dean').count() === 1 && await card(p).count() === 1 && (await draft(p).inputValue()) === 'My own words, still typing' && Math.abs((await beside(p, 'Priya')).top - before.top) < 0.5, 'a refetch leaves the card alone')
    // Closed at once after typing: the last letters are not lost.
    await draft(p).press('End'); await p.keyboard.type(' to the end'); await shut(p); await wait(p, 600)
    ok((await stored(p, 'Priya Nair')).draft === 'My own words, still typing to the end', `saved as it closes: ${(await stored(p, 'Priya Nair')).draft}`)
    const said = await call('save_items', { emails: [{ ...sent(EMAILS[2]), draft: 'The agent’s words' }] })
    ok((await stored(p, 'Priya Nair')).draft === 'My own words, still typing to the end', `the agent leaves it: ${said}`)
    // And as the page closes.
    await open(p, 'Priya'); await draft(p).fill('Typed just before leaving'); await p.reload(); await ready(p)
    ok((await stored(p, 'Priya Nair')).draft === 'Typed just before leaving', 'saved as the page closes')
    // The server can't be reached: it says so, keeps the words, and saves them on the next opening.
    await p.route('**/draft', r => r.abort())
    await open(p, 'Priya'); await draft(p).fill('Words nobody has yet'); await wait(p, 1500)
    ok((await card(p).innerText()).includes('Not saved: the server can’t be reached.'), 'it says so')
    await shot('not-saved', p)
    await shut(p); await wait(p, 300)
    ok((await row(p, 'Priya').innerText()).includes('Draft not saved'), 'the row says so too')
    await shot('not-saved-row', p)
    await p.unroute('**/draft')
    await open(p, 'Priya'); await wait(p, 800)
    ok((await draft(p).inputValue()) === 'Words nobody has yet' && (await stored(p, 'Priya Nair')).draft === 'Words nobody has yet' && !(await row(p, 'Priya').innerText()).includes('not saved'), 'opened again, it is saved')
    // Rewritten on another device in the meantime: the newer words stay, yours are offered.
    const id = await idOf(p, 'Priya Nair'), hide = v => p.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')) }, v)
    await p.route('**/draft', r => r.abort()); await draft(p).fill('Old words'); await wait(p, 1500); await shut(p); await p.unroute('**/draft')
    await api(p, 'PUT', `/emails/${id}/draft`, { draft: 'Newer, from the phone' })
    await open(p, 'Priya'); await wait(p, 900)
    ok((await draft(p).inputValue()) === 'Newer, from the phone' && (await stored(p, 'Priya Nair')).draft === 'Newer, from the phone', `an old save doesn't overwrite a newer draft: ${await draft(p).inputValue()}`)
    await shot('use-yours', p); await button(p, 'use yours').click(); await wait(p, 600)
    ok((await draft(p).inputValue()) === 'Old words' && (await stored(p, 'Priya Nair')).draft === 'Old words', 'unless you say so')
    // Hidden right after typing, with the server away: said, kept, and saved later. And a good save on hiding settles an earlier failure.
    await p.route('**/draft', r => r.abort()); await draft(p).fill('Typed on the bus'); await hide('hidden'); await wait(p, 500); await hide('visible')
    ok((await card(p).innerText()).includes('Not saved'), 'hidden: it says so')
    await shut(p); await p.unroute('**/draft'); await open(p, 'Priya'); await wait(p, 900)
    ok((await stored(p, 'Priya Nair')).draft === 'Typed on the bus', `hidden: saved on the next opening, ${(await stored(p, 'Priya Nair')).draft}`)
    await p.route('**/draft', r => r.abort()); await draft(p).fill('First'); await wait(p, 1400); await p.unroute('**/draft')
    await draft(p).fill('First and second'); await hide('hidden'); await wait(p, 600); await hide('visible'); await shut(p); await open(p, 'Priya'); await wait(p, 900)
    ok((await draft(p).inputValue()) === 'First and second' && (await stored(p, 'Priya Nair')).draft === 'First and second', `the older words don't come back: ${await draft(p).inputValue()}`)
    ok(await draft(p).evaluate(f => f.scrollHeight <= f.clientHeight + 1), 'a short draft is all in sight')
    await draft(p).fill(''); await shut(p); await wait(p, 600)
    const none = await stored(p, 'Priya Nair')
    ok(none.draft === '' && !(await api(p, 'GET', '/snapshot')).emails.find(e => e.id === id).draft, 'emptied, it is gone')
    await open(p, 'Priya'); ok(await draft(p).count() === 1 && await draft(p).inputValue() === '', 'with a place to write another'); await shut(p)
    // Nothing an email says stays in the browser.
    const kept = await p.evaluate(() => Object.entries(localStorage).map(([k, v]) => `${k}=${v}`).join('\n'))
    ok(kept.includes('Can you send the lab data') && !['room temperature', 'Priya needs', 'Words nobody', 'midterm review to Thursday'].some(s => kept.includes(s)), 'no text, summary or draft in the browser’s copy')
  },

  async actions({ w, ok, shot }) {
    const p = await w.page(); const call = await join(p, w)
    // Its row moves to the other pane while the card is open: Done still does it.
    await p.locator('.bp-nav').getByRole('button', { name: 'Emails', exact: true }).click(); await wait(p, 900)
    await p.locator('.em-open', { hasText: 'Canvas' }).click(); await card(p).waitFor(); await wait(p, 500)
    await call('save_items', { emails: [{ ...sent(EMAILS[1]), need: 'Look at the comments' }] })
    await p.evaluate(() => { const real = Date.now; Date.now = () => real() + 120_000; dispatchEvent(new Event('focus')); Date.now = real }); await wait(p, 1500)
    await button(p, 'Resolve').click(); await card(p).waitFor({ state: 'detached' }); await wait(p, 900)
    ok((await api(p, 'GET', '/snapshot')).emails.find(e => e.from === 'Canvas').status === 'completed', 'Done on a card whose row has moved')
    await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click(); await wait(p, 900)
    await open(p, 'Priya'); await card(p).getByRole('button', { name: 'Add to today’s plan' }).focus(); await p.keyboard.press('Enter'); await wait(p)
    ok(await at(p) === 'Take out of plan', `the focus stays on the button: ${await at(p)}`)
    for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); ok(await p.evaluate(() => !!document.activeElement.closest('.cp.mc')), `Tab ${i} stays in the card`) }
    ok(await card(p).count() === 1 && await button(p, 'Take out of plan').count() === 1 && (await p.locator('.agenda-panel').innerText()).includes('Send Priya the lab data'), 'in today’s plan, named by what it needs')
    await shot('planned', p)
    await button(p, 'Take out of plan').click(); await wait(p)
    ok(!(await p.locator('.agenda-panel').innerText()).includes('Send Priya'), 'and out again')
    await button(p, 'Resolve').click(); await card(p).waitFor({ state: 'detached' }); await wait(p, 900)
    ok((await api(p, 'GET', '/snapshot')).emails.find(e => e.from === 'Priya Nair').status === 'completed' && (await at(p)).includes('Registrar'), `Done, and on to the next row: ${await at(p)}`)
    // Done, opened again from the fold.
    await home(p).locator('.done-head').click(); await wait(p, 500)
    await home(p).locator('.em-open', { hasText: 'Priya' }).click(); await card(p).waitFor(); await wait(p, 500)
    ok((await card(p).locator('.mc-actions button').allInnerTexts()).join('|') === 'Reopen', 'a done email')
    await button(p, 'Reopen').click(); await wait(p, 900)
    await open(p, 'Priya'); await button(p, 'Snooze').click(); await card(p).getByRole('button', { name: 'Tomorrow', exact: true }).click(); await card(p).waitFor({ state: 'detached' }); await wait(p, 900)
    ok(await row(p, 'Priya').count() === 0 && await at(p) !== 'BODY', `snoozed: ${await at(p)}`)

    // The Emails page opens the same card; ticking still ticks.
    await p.locator('.bp-nav').getByRole('button', { name: 'Emails', exact: true }).click(); await wait(p, 900)
    await p.locator('.em-open', { hasText: 'Registrar' }).click(); await card(p).waitFor(); await wait(p, 500)
    ok((await card(p).innerText()).includes('Registration for the spring term') && await p.locator('.pg-main li', { hasText: 'Registrar' }).locator('input:checked').count() === 0, 'opens, and ticks nothing')
    let c = await beside(p, 'Registrar')
    ok(c.left >= 11 && c.right >= 11 && c.top >= 11 && c.bottom >= 11, `on screen: ${JSON.stringify(c)}`)
    await shot('emails-page', p)
    await shut(p)
    await p.locator('.em-open', { hasText: 'Priya' }).click(); await card(p).waitFor(); await wait(p, 500)
    c = await beside(p, 'Priya')
    ok((await card(p).locator('.mc-actions button').allInnerTexts()).includes('Bring back') && c.left >= 11 && c.right >= 11, 'a snoozed one, from the other pane')
    await shot('emails-page-side', p)
    await button(p, 'Bring back').click(); await card(p).waitFor({ state: 'detached' })
  },

  async settings({ w, ok, shot }) {
    const p = await w.page(); const call = await join(p, w)
    const settings = async () => { await p.locator('.bp-me').click(); await wait(p, 250); await p.locator('.bp-profile').getByRole('button', { name: 'All settings' }).click(); await wait(p, 500); await p.locator('.pop-nav').getByText('Emails').click(); await wait(p, 600) }
    const choice = name => p.getByRole('group', { name, exact: true })
    await settings()
    ok((await choice('Rows show').innerText()).toLowerCase().includes('summary') && (await p.locator('.pop-section', { hasText: 'Automatic drafts' }).innerText()).includes('14 more days'), 'the section')
    await shot('settings', p)
    await choice('Rows show').getByRole('button', { name: 'Plain' }).click(); await choice('Automatic drafts').getByRole('button', { name: 'Off' }).click(); await wait(p, 1500)
    ok((await api(p, 'GET', '/prefs')).prefs.draftsAuto === false, 'the server knows about drafts')
    await p.reload(); await ready(p)
    const kinds = await home(p).locator('.em-list .em').first().evaluate(e => [...e.children].filter(c => c.offsetParent).map(c => c.className).join(' '))
    ok(kinds.includes('em-subj') && kinds.includes('em-pre') && !kinds.includes('em-sum'), `plain rows: ${kinds}`)
    await shot('rows-plain', p)
    // The draft button: there when there is no draft, and does nothing.
    await open(p, 'Career')
    const ask = card(p).getByRole('button', { name: 'Draft a reply' })
    ok(await ask.getAttribute('title') === 'Let your agent draft a reply', `the button: ${await ask.getAttribute('title')}`)
    await ask.click(); await wait(p, 900)
    ok(await card(p).locator('.mc-writing').count() === 1 && await ask.getAttribute('aria-disabled') === 'true', 'pressed: it looks for an agent')
    await wait(p, 2600); ok((await card(p).innerText()).includes('No agent is connected to this button yet.') && await card(p).locator('.mc-writing').count() === 0, 'and says that none is connected')
    await ask.click({ force: true }); await wait(p, 300)
    ok(await card(p).count() === 1 && await draft(p).count() === 0, 'it does nothing yet')
    await shot('draft-button', p)
    await p.locator('.cp.mc .mc-due').screenshot({ path: path.join(out, 'mail-draft-button-close.png') })
    await shut(p)
    await open(p, 'Priya'); ok(await card(p).getByRole('button', { name: 'Draft a reply' }).count() === 0, 'none beside a draft'); await shut(p)
    await call('save_items', { emails: [{ from: 'Dean', subject: 'No draft', received: hoursAgo(1) }] })
    // The two later states, which only sample data names so far.
    for (const [asked, words] of [['writing', 'Hermes is writing…'], ['failed', 'No draft came, try again']]) {
      await p.route('**/api/emails/*', r => r.fulfill({ json: { text: 'Hi.', summary: null, draft: null, draftBy: 'Hermes', attachments: [], asked } }))
      await open(p, 'Career')
      ok((await card(p).innerText()).includes(words) && await card(p).getByRole('button', { name: 'Draft a reply' }).count() === (asked === 'failed' ? 1 : 0), words)
      await shot(`draft-${asked}`, p)
      await shut(p); await p.unroute('**/api/emails/*')
    }
    // How long texts are kept: a shorter time asks first.
    await call('change_items', { items: [{ item: 'Priya', done: true }] }).catch(() => {})
    const id = await idOf(p, 'Priya Nair')
    await settings()
    await p.getByRole('combobox', { name: 'Keep email texts for' }).click(); await p.getByRole('option', { name: '1 year' }).click(); await wait(p, 600)
    ok((await api(p, 'GET', '/emails/settings')).days === 365, 'longer is set at once')
    await p.getByRole('combobox', { name: 'Keep email texts for' }).click(); await p.getByRole('option', { name: 'Forever' }).click(); await wait(p, 600)
    ok((await api(p, 'GET', '/emails/settings')).days === null && id, 'forever')
    await p.route('**/api/emails/settings', async r => (r.request().method() === 'GET' ? r.fulfill({ json: { days: null, removes: { 30: 2, 90: 0, 365: 0 } } }) : r.continue()))
    await p.getByRole('combobox', { name: 'Keep email texts for' }).click(); await p.getByRole('option', { name: '30 days' }).click(); await wait(p, 500)
    ok((await p.locator('.pop-section').innerText()).includes('This removes the text of 2 emails for good.') && (await at(p)).toLowerCase().includes('keep'), `asks first: ${await at(p)}`)
    await shot('settings-ask', p)
    await p.keyboard.press('Escape'); await wait(p, 300)
    ok((await p.locator('.pop-section').innerText()).includes('Automatic drafts') && !(await p.locator('.pop-section').innerText()).includes('This removes'), 'Esc takes back the question, not Settings')
    ok((await api(p, 'GET', '/emails/settings')).days === null, 'nothing changed')
  },

  async 'phone and light'({ w, ok, shot }) {
    const p = await w.page({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true }); await join(p, w)
    await row(p, 'Priya').scrollIntoViewIfNeeded(); await open(p, 'Priya')
    const c = await beside(p, 'Priya')
    ok(c.width >= c.vw - 26 && c.left >= 11 && c.right >= 11 && c.top >= 11 && c.bottom >= 11 && (await inside(p)).length === 0, `the width of the screen: ${JSON.stringify(c)} ${await inside(p)}`)
    await shot('phone-card', p)
    ok((await card(p).locator('.mc-actions button').evaluateAll(l => l.every(b => b.getBoundingClientRect().height >= 40))), 'buttons a finger can hit')
    await button(p, 'Snooze').click(); await shot('phone-snooze', p); ok((await inside(p)).length === 0, `the choices fit: ${await inside(p)}`)
    const q = await w.page({ colorScheme: 'light' })
    await q.addInitScript(() => localStorage.setItem('sd.light', '1'))
    await q.goto(w.origin); await field(q, 'Username').fill('alex'); await field(q, 'Password').fill(PASS); await button(q, 'Sign in').click(); await ready(q)
    await q.locator('.bp-me').click(); await wait(q, 250); await q.locator('.bp-profile').getByRole('button', { name: 'Light' }).click(); await wait(q, 600)
    await q.keyboard.press('Escape'); await wait(q, 300)
    await open(q, 'Priya'); await shot('card-light', q)
    ok(await q.evaluate(() => document.documentElement.dataset.mode) === 'light', 'light')
  },
}

const only = process.argv.slice(2)
let failed = 0
async function go(name) {
  const bad = [], began = Date.now()
  let w
  try {
    w = await world(name)
    const shot = (n, p) => p.screenshot({ path: path.join(out, `mail-${n}.png`) })
    await PARTS[name]({ w, shot, ok: (is, what) => { if (!is) bad.push(what) } })
  } catch (e) {
    bad.push(`${e.message.split('\n').slice(0, 6).join(' ')} at line ${e.stack.match(/mail-check\.mjs:\d+/g)?.map(x => x.split(':')[1])}`)
  }
  if (w) { bad.push(...w.errors); await w.close() }
  if (bad.length) failed++
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name} (${Math.round((Date.now() - began) / 1000)} s)${bad.map(b => `\n     ${b}`).join('')}`)
}
const queue = Object.keys(PARTS).filter(n => !only.length || only.some(o => n.includes(o)))
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await go(queue.shift()) }))
await browser.close()
await new Promise(r => setTimeout(r, 1500)) // Windows lets go of the folder a moment after the API has gone
try { rmSync(tmp, { recursive: true, force: true }) } catch { /* left for the system to clear */ }
process.exit(failed ? 1 : 0)
