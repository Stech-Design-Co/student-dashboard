// What the app does when things go wrong, against a made-up API inside the browser, in all three themes.
// npm run daily:check [outDir] [name filter]   (default outDir: web/.shots, not committed)
import { chromium } from 'playwright-core'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'
import { makeSnapshot } from '../src/data/mock/fixtures.ts'
import { applyMutation } from '../src/data/reduce.ts'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.resolve(process.argv[2] ?? path.join(web, '.shots')), only = process.argv[3]
mkdirSync(out, { recursive: true })
const dist = mkdtempSync(path.join(tmpdir(), 'daily-'))
process.env.VITE_DATA_SOURCE = 'http'
await build({ root: web, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } })
const server = await preview({ root: web, build: { outDir: dist }, preview: { port: 0, host: '127.0.0.1' } })
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch({ channel: 'msedge' })
const NOW = new Date('2026-11-04T10:30:00')
const failures = []

/** One page with its own API: `api.down`, `api.refuse(m)` and `api.snapshot` steer it. */
async function open(theme, size = { width: 1440, height: 810 }) {
  const ctx = await browser.newContext({ viewport: size })
  const p = await ctx.newPage(), api = { down: false, refuse: () => false, snapshot: makeSnapshot(NOW) }, errors = []
  p.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
  await p.clock.install({ time: NOW })
  await p.addInitScript(t => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: t })) }, theme)
  await p.route('**/api/**', async r => {
    if (api.down) return r.abort()
    const body = r.request().postDataJSON()
    if (!body) return r.fulfill({ json: api.snapshot })
    if (body.some(api.refuse)) return r.fulfill({ status: 422, json: { detail: ["0/todo/createdAt: 'soon' is not a 'date-time'"] } })
    api.snapshot = body.reduce(applyMutation, api.snapshot)
    return r.fulfill({ json: { acknowledged: body.map(m => m.mid) } })
  })
  const add = async text => { const f = p.locator('.add input').first(); await f.fill(text); await f.press('Enter') }
  const shot = name => p.screenshot({ path: path.join(out, `daily-${name}-${theme}.png`) })
  return { ctx, p, api, errors, add, shot }
}

const CHECKS = {
  async offline(theme, ok) {
    const { ctx, p, api, errors, add, shot } = await open(theme)
    const today = api.snapshot.events.find(e => new Date(e.startsAt).toDateString() === NOW.toDateString()).id // one that's on screen
    const rename = title => { api.snapshot = { ...api.snapshot, events: api.snapshot.events.map(e => (e.id === today ? { ...e, title } : e)) } }
    rename('Only on the server')
    await p.goto(base); await p.locator('.cal-title').waitFor()
    ok(!await p.locator('.data-note').count(), 'no note while all is well')
    await add('Sent before'); await p.waitForTimeout(300)
    ok(api.snapshot.todos.some(t => t.text === 'Sent before'), 'a change reaches the API')
    api.down = true
    await p.clock.fastForward('03:00:00'); await p.reload(); await p.locator('.data-note').waitFor()
    const note = await p.locator('.data-note').innerText()
    ok(/3 hours ago/.test(note) && !/sample/.test(note), `says how old: ${note}`)
    ok(await p.getByText('Only on the server').count() && await p.getByText('Sent before').count(), 'last real data, with the change sent since')
    await add('Made offline'); await shot('offline')
    rename('Newer on the server')
    api.down = false
    await p.clock.fastForward(35_000); await p.getByText('Newer on the server').first().waitFor({ timeout: 5000 })
    ok(!await p.locator('.data-note').count(), 'the note goes by itself')
    ok(await p.getByText('Made offline').count(), 'the change made offline is still shown')
    await p.waitForTimeout(300)
    ok(api.snapshot.todos.some(t => t.text === 'Made offline'), 'and was sent')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async sample(theme, ok) {
    const { ctx, p, api, shot } = await open(theme)
    api.down = true
    await p.goto(base); await p.locator('.data-note').waitFor()
    ok(/sample data/.test(await p.locator('.data-note').innerText()), 'says it is sample data')
    await shot('sample'); await ctx.close()
  },
  async refused(theme, ok) {
    const { ctx, p, api, errors, add, shot } = await open(theme)
    api.refuse = m => m.type === 'todo.add' && /bad/.test(m.todo.text)
    await p.goto(base); await p.locator('.cal-title').waitFor()
    await add('bad one'); await add('bad two'); await add('Fine')
    await p.getByText('2 changes not accepted').waitFor()
    await p.locator('.cb', { hasText: 'bad' }).last().waitFor({ state: 'detached', timeout: 3000 }) // rows fade out before they go
    ok(!await p.locator('.cb', { hasText: 'bad one' }).count() && await p.getByText('Fine', { exact: true }).count(), 'refused ones leave the lists, the rest stay')
    await shot('refused-note')
    await p.click('.data-note-link'); await p.locator('.rf[open]').waitFor(); await p.waitForTimeout(200)
    ok(/Add the task “bad one”[\s\S]*date or time/.test(await p.locator('.rf').innerText()), 'what and why')
    await shot('refused')
    const row = t => p.locator('.rf li', { hasText: t })
    await row('bad one').getByText('Try again').click(); await p.getByText('Still not accepted').waitFor()
    ok(await row('bad one').count() === 1, 'still refused, still there')
    await row('bad two').getByText('Discard').click()
    ok(await row('bad two').getByText('for good?').count() === 1, 'Discard asks first')
    await shot('refused-discard')
    await row('bad two').getByText('Keep').click(); ok(await row('bad two').count() === 1, 'Keep keeps it')
    await row('bad two').getByText('Discard').click(); await row('bad two').getByRole('button', { name: 'Discard' }).click()
    ok(!await row('bad two').count(), 'discarded')
    api.refuse = () => false
    await row('bad one').getByText('Try again').click(); await p.getByText('Accepted:').waitFor()
    await p.keyboard.press('Escape'); await p.waitForTimeout(200)
    ok(!await p.locator('.data-note').count(), 'the note goes')
    ok(await p.locator('.cb', { hasText: 'bad one' }).count(), 'the accepted change is back on screen')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async phone(theme, ok) {
    const { ctx, p, api, shot } = await open(theme, { width: 390, height: 844 })
    api.refuse = () => true
    await p.goto(base); await p.locator('.cal-title').waitFor()
    await p.locator('.add input').first().scrollIntoViewIfNeeded()
    const f = p.locator('.add input').first(); await f.fill('x'); await f.press('Enter')
    await p.locator('.data-note').waitFor(); api.down = true; await p.reload(); await p.getByText('Offline.').waitFor()
    await p.evaluate(() => scrollTo(0, 0)); await shot('phone-note')
    await p.click('.data-note-link'); await p.waitForTimeout(300); await shot('phone-refused')
    const b = await p.locator('.rf').boundingBox(); ok(b.x >= 0 && b.x + b.width <= 390, 'the dialog fits a phone')
    await ctx.close()
  },
  async error(theme, ok) {
    // The http source never fails to load by itself, so break what it falls back on.
    const { ctx, p, api, shot } = await open(theme)
    api.down = true
    await p.goto(`${base}?state=error`)
    await p.getByRole('alert').waitFor()
    ok(/Couldn’t load your data/i.test(await p.getByRole('alert').innerText()), 'message'); await shot('load-error')
    api.down = false; await p.click('text=Try again'); await p.locator('.cal-title').waitFor({ timeout: 5000 })
    ok(await p.locator('.cal-title').count(), 'Try again loads it'); await ctx.close()
  },
}

await Promise.all(['atrium', 'liquid', 'blueprint'].flatMap(theme => Object.keys(CHECKS).map(async name => {
  const id = `${name}-${theme}`, bad = []
  if (only && !id.includes(only)) return
  try { await CHECKS[name](theme, (v, what) => { if (!v) bad.push(what) }) } catch (e) { bad.push(e.message.split('\n').slice(0, 3).join(' ')) }
  if (bad.length) failures.push(id)
  console.log(`${bad.length ? 'FAIL' : 'ok  '} ${id}${bad.map(b => `\n     ${b}`).join('')}`)
})))
await browser.close(); await server.close(); rmSync(dist, { recursive: true, force: true })
process.exit(failures.length ? 1 : 0)
