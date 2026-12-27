// What the app does when things go wrong, against a made-up API inside the browser, in all three themes.
// npm run daily:check [outDir] [name filter]   (default outDir: web/.shots, not committed; SIZE=1920x1080 for another window)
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
const [W, H] = (process.env.SIZE ?? '1440x810').split('x').map(Number)
async function open(theme, size = { width: W, height: H }) {
  const ctx = await browser.newContext({ viewport: size })
  const p = await ctx.newPage(), api = { down: false, refuse: () => false, snapshot: makeSnapshot(NOW), profile: { name: null, school: null, timeZone: null } }, errors = []
  p.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
  p.setDefaultTimeout(6000)
  await p.clock.install({ time: NOW })
  await p.addInitScript(t => { localStorage.setItem('sd.themes', '1'); localStorage.setItem('sd.who', '"alex"'); if (!localStorage.getItem('sd.alex.ui.v2')) localStorage.setItem('sd.alex.ui.v2', JSON.stringify({ theme: t })) }, theme)
  await p.route('**/api/**', async r => {
    if (api.down) return r.abort()
    const body = r.request().postDataJSON()
    if (r.request().url().endsWith('/session')) return r.fulfill({ json: { user: { id: 'alex', username: 'alex', first: true }, accounts: true, url: base, email: false } })
    if (r.request().url().endsWith('/profile')) return r.fulfill({ json: Object.assign(api.profile, body) })
    if (!body) return r.fulfill({ json: api.snapshot })
    if (body.some(api.refuse)) return r.fulfill({ status: 422, json: { detail: ["0/todo/createdAt: 'soon' is not a 'date-time'"] } })
    api.snapshot = body.reduce(applyMutation, api.snapshot)
    return r.fulfill({ json: { acknowledged: body.map(m => m.mid) } })
  })
  const add = async text => { const f = p.locator('.add input').first(); await f.fill(text); await f.press('Enter') }
  const shot = async name => { await p.waitForTimeout(450); await p.screenshot({ path: path.join(out, `daily-${name}-${theme}.png`) }) }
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
  async fresh(theme, ok) {
    const { ctx, p, api, errors, add } = await open(theme); let asked = 0; p.on('request', r => { if (r.url().endsWith('/snapshot')) asked++ })
    const ev = api.snapshot.events.find(e => e.title === 'Design studio' && new Date(e.startsAt).toDateString() === NOW.toDateString()).id, title = () => api.snapshot.events.find(e => e.id === ev).title
    const rename = t => { api.snapshot = { ...api.snapshot, events: api.snapshot.events.map(e => (e.id === ev ? { ...e, title: t } : e)) } }, seen = t => p.locator('.wev', { hasText: t }).first().waitFor({ timeout: 4000 }).then(() => true, () => false)
    const hide = v => p.evaluate(v => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')) }, v)
    await p.goto(base); await p.locator('.cal-title').waitFor(); await add('Typed before'); await p.waitForTimeout(300)
    const field = p.locator('.add input').first(); await field.fill('half a tho'); const n = asked
    rename('Moved to room 12'); await p.clock.fastForward('02:00'); await p.waitForTimeout(300); ok(asked === n, 'not every minute')
    await p.clock.fastForward('04:30'); ok(await seen('Moved to room 12'), 'newer data comes by itself')
    ok(await field.inputValue() === 'half a tho' && await field.evaluate(e => e === document.activeElement), 'what I was typing stays'); ok(await p.locator('.todo .cb', { hasText: 'Typed before' }).count() === 1, 'my own change is there once')
    // A pop-up that was open during the refresh must not write its old title back.
    await p.locator('.wev', { hasText: 'Moved to room 12' }).first().click(); await p.locator('.cp').waitFor(); rename('Cancelled'); await p.clock.fastForward('06:00'); ok(await seen('Cancelled'), 'also behind an open pop-up')
    await p.keyboard.press('Escape'); await p.waitForTimeout(500); ok(title() === 'Cancelled', `closing it writes nothing back: ${title()}`)
    await hide(true); const h = asked; rename('While away'); await p.clock.fastForward('30:00'); await p.waitForTimeout(300); ok(asked === h, 'a hidden tab does not ask')
    await hide(false); ok(await seen('While away'), 'back to the tab: newest data at once')
    api.down = true; await p.clock.fastForward('06:00'); await p.locator('.data-note').waitFor({ timeout: 4000 }); ok(await seen('While away'), 'if the API goes away, it says so and what is on screen stays')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async nothing(theme, ok) {
    const { ctx, p, api, errors, shot } = await open(theme)
    api.down = true
    await p.goto(base); await p.getByRole('alert').waitFor()
    ok(!await p.locator('.cal-title').count(), 'nothing saved and no API: the error, no sample data'); await shot('nothing')
    api.down = false; await p.clock.fastForward(16_000); await p.locator('.cal-title').waitFor({ timeout: 5000 })
    ok(!await p.locator('.data-note').count() && !await p.getByRole('alert').count(), 'it loads by itself once the API is back')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async usage(theme, ok) {
    const { ctx, p, api, errors, shot } = await open(theme)
    api.snapshot = { ...api.snapshot, usage: { ...api.snapshot.usage, windows: [] } }
    await p.goto(base); await p.locator('.cal-title').waitFor()
    const none = async (where, what) => { await p.waitForTimeout(300); const t = await p.locator(where).first().innerText(); ok(/not\s+connected/i.test(t) && !/%/.test(t), `${what}: ${t}`) }
    if (theme === 'liquid') { // its usage lives in the sidebar, without the style buttons
      await none('.lq-usage', 'sidebar'); await shot('usage')
      await p.getByRole('button', { name: 'Collapse sidebar' }).click(); await p.waitForTimeout(500)
      await none('.lq-ri-usage .lq-ri-btn', 'the rail'); await shot('usage-rail')
    } else {
      for (const style of ['Bars', 'Gauges', 'Rings']) { await p.getByRole('button', { name: style, exact: true }).click(); await none('.uz', style) }
      await p.getByRole('button', { name: 'Show remaining instead of used' }).click(); await none('.uz', 'left'); await shot('usage')
    }
    ok(!errors.length, errors.join()); await ctx.close()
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
  async time(theme, ok) {
    const { ctx, p, api, errors, shot } = await open(theme)
    const lab = () => api.snapshot.events.find(e => e.title === 'Design studio' && new Date(e.startsAt).toDateString() === NOW.toDateString())
    const hours = e => [e.startsAt, e.endsAt].map(x => new Date(x).toTimeString().slice(0, 5)).join('-')
    const block = p.locator('.wev', { hasText: 'Design studio' }).first(), field = n => p.getByLabel(n, { exact: true }), pop = p.locator('.cp')
    const edit = async () => { await block.click(); await pop.waitFor(); await p.getByLabel('Change time').click() }
    await p.goto(base); await block.waitFor(); await p.waitForTimeout(500)
    ok(hours(lab()) === '14:00-16:00', 'starts at 14 to 16')
    await edit(); await field('Start time').fill('15:30')
    ok(await field('End time').inputValue() === '5:30 PM', 'the end moves along'); await shot('time')
    await p.getByText('Save time').click(); await p.waitForTimeout(400)
    ok(hours(lab()) === '15:30-17:30', `saved: ${hours(lab())}`)
    ok(/3:30–5:30 PM/.test(await pop.innerText()), 'the pop-up shows the new time'); await shot('time-saved')
    await p.locator('.cal-toast button').click(); await p.waitForTimeout(400); ok(hours(lab()) === '14:00-16:00', 'Undo')
    await p.keyboard.press('Escape'); await p.waitForTimeout(300)
    await edit(); await field('End time').fill('13:00'); await p.getByText('Save time').click()
    ok(/must be after the start/.test(await pop.innerText()), 'an end before the start is explained'); await shot('time-error')
    await p.keyboard.press('Escape'); ok(await pop.count() === 1 && !await field('End time').count(), 'Esc leaves the form, not the pop-up')
    await p.keyboard.press('Escape'); await p.waitForTimeout(400); ok(hours(lab()) === '14:00-16:00' && !await p.locator('.cal-toast').count(), 'nothing saved')
    await edit(); await field('Start time').fill('19:00'); await field('Title').click(); await p.keyboard.press('Escape')
    ok(await pop.count() === 1 && !await field('End time').count(), 'Esc from the title also only leaves the form'); await p.keyboard.press('Escape'); await p.waitForTimeout(400); ok(hours(lab()) === '14:00-16:00', 'and drops the draft')
    await edit(); await p.getByLabel('All day').check(); await shot('time-allday'); await p.mouse.click(700, 4); await p.waitForTimeout(600)
    ok(lab().allDay && hours(lab()) === '00:00-00:00', 'a click outside saves, like the title')
    await p.keyboard.press('Control+z'); await p.waitForTimeout(500); ok(!lab().allDay && hours(lab()) === '14:00-16:00', 'Ctrl+Z')
    await edit(); await field('Start time').fill('18:00'); await pop.getByText('Delete').click(); await p.waitForTimeout(600)
    ok(!lab() && /Deleted/.test(await p.locator('.cal-toast').innerText()), 'Delete with an open form deletes, and Undo is for the delete')
    await p.locator('.cal-toast button').click(); await p.waitForTimeout(400); ok(lab() && hours(lab()) === '14:00-16:00', 'and brings it back')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async zone(theme, ok) {
    const { ctx, p, api, errors, shot } = await open(theme)
    await p.goto(base); await p.locator('.cal-title').waitFor()
    if (theme === 'blueprint') { await p.locator('.bp-me').click(); await p.locator('.bp-profile .cm-item:has-text("All settings")').click() } else await p.getByRole('button', { name: 'Settings', exact: true }).click()
    const set = p.locator(theme === 'blueprint' ? '.bp-dialog' : '.pop.open')
    await set.getByRole('button', { name: 'Profile', exact: true }).click()
    const zone = set.getByRole('combobox', { name: 'Time zone' }), drop = p.locator('.fd-pop:popover-open')
    await zone.click(); await p.keyboard.type('new york'); await shot('zone')
    ok((await drop.getByRole('option').allTextContents()).join() === 'America/New York', `search: ${await drop.getByRole('option').allTextContents()}`)
    const [a, b] = [await zone.boundingBox(), await drop.boundingBox()]
    ok((Math.abs(a.x - b.x) < 0.6 || Math.abs(a.x + a.width - b.x - b.width) < 0.6) && b.x >= 0 && b.y >= 0 && b.x + b.width <= p.viewportSize().width && b.y + b.height <= p.viewportSize().height, `in line with the field, on screen: ${JSON.stringify([a, b])}`)
    await p.keyboard.press('Enter'); await p.waitForTimeout(400)
    ok(api.profile.timeZone === 'America/New_York' && await zone.textContent() === 'America/New York', `picked: ${api.profile.timeZone}`)
    await zone.click(); await p.keyboard.press('Escape'); ok(await zone.count() === 1 && !await drop.count(), 'Esc closes the list, not Settings')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async today(theme, ok) {
    const { ctx, p, shot } = await open(theme, { width: 390, height: 844 })
    await p.goto(base); await p.locator('.cal-title').waitFor()
    await p.locator('.cal-panel').evaluate(e => e.scrollIntoView())
    const seen = () => p.evaluate(() => { const b = document.querySelector('.wh.today').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth })
    ok(await seen(), 'the week opens with today on screen'); await shot('phone-today')
    await p.getByLabel('Next week').click(); await p.getByLabel('Previous week').click(); ok(await seen(), 'and again when coming back to this week')
    await ctx.close()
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
    const { ctx, p, api, shot } = await open(theme)
    api.down = true
    await p.goto(base)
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
