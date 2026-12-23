// Screenshots Blueprint in every view, state and pop-up, and fails on layout breaks or console errors.
// npm run blueprint:check [outDir] [name filter]   (default outDir: web/.shots, not committed)
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.resolve(process.argv[2] ?? path.join(web, '.shots'))
const only = process.argv[3]
mkdirSync(out, { recursive: true })
await build({ root: web, logLevel: 'error' })
const server = await preview({ root: web, preview: { port: 0, host: '127.0.0.1' } })
const base = server.resolvedUrls.local[0]

const SIZES = { monitor: [2560, 1277, 1], laptop: [1707, 903, 1.5], '2560x1440': [2560, 1440, 1], '1920x1080': [1920, 1080, 1], '1440x810': [1440, 810, 1], short: [1366, 650, 1], tablet: [900, 1100, 1], phone: [390, 844, 2] }
const view = name => p => p.click(`.cal-ctl button[aria-label="${name}"]`)
const settings = section => async p => { await p.click('.bp-nav >> text=Settings'); await p.click(`.pop-nav >> text=${section}`) }
const event = (p, opts) => p.locator('.wev.evt:visible').first().click({ force: true, ...opts })
const STATES = {
  home: null, '5day': view('5 days'), day: view('Day'), month: view('Month'),
  page: p => p.click('.bp-nav >> text=Planner'),
  event: p => event(p), 'event-calendars': async p => { await event(p); await p.click('.cp-calbtn') }, 'event-menu': p => event(p, { button: 'right' }),
  assignment: p => p.locator('.wev:not(.evt):visible').first().click({ force: true }),
  calendars: async p => { await p.locator('.calsel').scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await p.locator('.cm-btn').click() },
  toast: async p => { await event(p); await p.click('.cp-btn.danger') },
  tip: async p => { await p.locator('.em-subj').first().hover(); await p.waitForTimeout(600) },
  gauges: p => p.click('button[aria-label="Gauges"]'), rings: p => p.click('button[aria-label="Rings"]'),
  done: async p => { await p.locator('.assignments .tk').first().click(); await p.waitForTimeout(500); for (const h of await p.locator('.fold.open > .fold-in > .done-head').all()) await h.click() },
  'settings-appearance': settings('Appearance'), 'settings-calendar': settings('Calendar'), 'settings-usage': settings('Claude usage'), 'settings-data': settings('Data sources'), 'settings-about': settings('About'),
  empty: null, 'empty-day': view('Day'), busy: null, 'busy-day': view('Day'), 'busy-month': view('Month'), loading: null, error: null,
}
// What each state must show, so a pop-up that never opened can't pass.
const SHOWS = { event: '.cal-float .cp-title', 'event-calendars': '.cp-callist', 'event-menu': '.cmenu', assignment: '.cal-float', calendars: '.cm-pop.open', toast: '.cal-toast', tip: '.bp-tip', loading: '.bp-loading', error: '.bp-msg button', page: '.planner-pg', day: '.mini', month: '.mo-grid', done: '.tg.done' }
const FROSTED = '.cal-float, .cm-pop.open, .cal-toast, .bp-tip, .bp-dialog[open]'
const jobs = []
for (const size of Object.keys(SIZES)) for (const state of Object.keys(STATES)) for (const mode of ['dark', 'light']) {
  // Every state in both modes at the laptop and phone sizes; the main views everywhere else.
  if (!['laptop', 'phone'].includes(size) && !['home', 'month', 'event', 'settings-appearance', 'busy', 'gauges'].includes(state)) continue
  if (mode === 'light' && !['laptop', 'phone', 'monitor'].includes(size)) continue
  if (state === 'tip' && size === 'phone') continue
  const name = `${size}-${state}-${mode}`
  if (!only || name.includes(only)) jobs.push({ name, size, state, mode })
}

const failures = []
const total = jobs.length
const browser = await chromium.launch({ channel: 'msedge' })
async function run({ name, size, state, mode }) {
  const [width, height, deviceScaleFactor] = SIZES[size]
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor })
  const page = await ctx.newPage()
  const bad = []
  page.on('pageerror', e => bad.push(`pageerror: ${e.message}`))
  page.on('console', m => { if (m.type() === 'error') bad.push(`console: ${m.text()}`) })
  await page.clock.install({ time: new Date('2026-11-04T10:30:00') }) // a Wednesday with classes, an exam and a now line in view; the clock must run, or views stop mid-swap
  await page.addInitScript(m => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', themes: { blueprint: { mode: m } } })) }, mode)
  const query = /^(empty|busy|loading|error)/.exec(state)?.[0]
  try {
    await page.goto(base + (query ? `?state=${query}` : ''), { waitUntil: 'networkidle' })
    await page.evaluate(() => document.fonts.ready)
    await STATES[state]?.(page)
    await page.waitForTimeout(800)
    if (size === 'phone' && ['5day', 'day', 'month', 'empty-day', 'busy-day', 'busy-month'].includes(state)) await page.locator('.bp-c.calendar').evaluate(e => e.scrollIntoView())
    await page.screenshot({ path: path.join(out, `${name}.png`) })
    if (SHOWS[state] && !await page.locator(SHOWS[state]).count()) bad.push(`${SHOWS[state]} is missing`)
    bad.push(...await page.evaluate(FROSTED => {
      const r = [], de = document.documentElement
      if (de.scrollWidth > innerWidth) r.push(`page scrolls sideways (${de.scrollWidth} in ${innerWidth})`)
      if (innerWidth > 1100 && de.scrollHeight > innerHeight) r.push(`page scrolls down (${de.scrollHeight} in ${innerHeight})`)
      const slot = document.querySelector('.calsel')?.getBoundingClientRect(), pin = document.querySelector('.calsel-layer')?.getBoundingClientRect()
      if (slot && pin && Math.abs(slot.top - pin.top) + Math.abs(slot.right - pin.right) > 2) r.push(`calendars button is off its slot by ${slot.right - pin.right}, ${slot.top - pin.top}`)
      const clipped = [...document.querySelectorAll('.tg')].filter(t => t.scrollWidth > t.clientWidth).length
      if (clipped) r.push(`${clipped} clipped tags`)
      for (const el of document.querySelectorAll('.bp-c, .cm-pop.open, .cal-float, .bp-dialog[open], .bp-tip, .cal-toast')) {
        const b = el.getBoundingClientRect()
        if (b.left < -1 || b.right > innerWidth + 1) r.push(`${el.className} leaves the screen`)
        if (el.matches('.bp-c') && el.scrollWidth > el.clientWidth + 1) r.push(`${el.className} overflows its cell`)
      }
      for (const el of document.querySelectorAll(FROSTED)) if (getComputedStyle(el).backdropFilter === 'none') r.push(`${el.className} isn't frosted`)
      // Content past the bottom of its cell, unless something in between scrolls or clips it.
      for (const cell of innerWidth > 1100 ? document.querySelectorAll('.bp-c') : []) for (const el of cell.querySelectorAll('*')) {
        if (el.getBoundingClientRect().bottom <= cell.getBoundingClientRect().bottom + 1) continue
        let up = el; while (up !== cell && getComputedStyle(up.parentElement).overflowY === 'visible') up = up.parentElement
        if (up === cell) { r.push(`${cell.className}: ${el.getAttribute('class')} runs past the bottom`); break }
      }
      const glass = [...document.querySelectorAll('.bp *')].filter(e => !e.closest('.bp-dialog, .cal-toast-live') && getComputedStyle(e).backdropFilter !== 'none').length
      if (glass) r.push(`${glass} blurred elements in the main panels`)
      return r
    }, FROSTED))
  } catch (e) { bad.push(e.message.split('\n')[0]) }
  if (bad.length) { failures.push(name); console.log(`FAIL ${name}\n     ${bad.join('\n     ')}`) }
  await ctx.close()
}
// What the pictures can't show: focus, Esc, tooltips, retry, and leaving no trace in the other themes.
async function behaviour() {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 } })
  const p = await ctx.newPage(), bad = [], ok = (v, what) => { if (!v) bad.push(what) }
  const root = () => p.evaluate(() => ({ data: { ...document.documentElement.dataset }, style: document.documentElement.style.cssText }))
  const pick = async name => { await p.click(`.sw >> text=${name}`); await p.waitForTimeout(400) }
  const settingsOpen = () => p.locator('.bp-dialog[open]').count()
  try {
    await p.goto(base, { waitUntil: 'networkidle' })
    const before = await root()
    await p.click('button[aria-label="Settings"]'); await pick('Blueprint')
    const bp = await root()
    ok(bp.data.theme === 'blueprint' && bp.data.mode === 'dark' && !/--(accent|pane|gi|lq|g|edge)/.test(bp.style), `Blueprint keeps another theme's values: ${JSON.stringify(bp)}`)
    ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(10, 10, 10)', 'dark ground')
    await p.click('.bp-nav >> text=Settings')
    await p.click('.bp-dialog .seg >> text=Light')
    ok((await root()).data.mode === 'light', 'light mode')
    await p.click('.pop-nav >> text=Claude usage')
    const pct = p.locator('.bp-dialog input').first(), was = await pct.inputValue()
    await pct.fill('12'); await p.keyboard.press('Escape')
    ok(await settingsOpen() && await pct.inputValue() === was, 'Esc in a field drops the draft and keeps Settings open')
    await p.keyboard.press('Escape'); await p.waitForTimeout(400)
    ok(!await settingsOpen() && !await p.locator('.bp-dialog-in').count(), 'Esc closes Settings')
    ok(await p.evaluate(() => document.activeElement?.textContent) === 'Settings', 'focus returns to the Settings button')
    await p.keyboard.press('Shift+Tab')
    ok(await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) === 'solid', 'keyboard focus is outlined')
    const mail = p.locator('.em[title], .em [title]').first(), title = await mail.getAttribute('title'), el = await mail.elementHandle()
    await el.hover(); await p.waitForTimeout(700)
    ok(await p.locator('.bp-tip').textContent() === title && await el.getAttribute('title') === null, 'tooltip shows and replaces the native one')
    await p.mouse.move(5, 5); await p.waitForTimeout(100)
    ok(await el.getAttribute('title') === title && !await p.locator('.bp-tip').count(), 'tooltip goes and the title comes back')
    await p.reload({ waitUntil: 'networkidle' })
    ok((await root()).data.mode === 'light', 'mode is remembered')
    await p.click('.bp-nav >> text=Settings'); await pick('Atrium')
    const after = await root()
    ok(JSON.stringify(after) === JSON.stringify(before), `Atrium differs after a visit to Blueprint: ${JSON.stringify([before, after])}`)
    await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint' })))
    await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'liquid' }))); await p.reload({ waitUntil: 'networkidle' })
    const liquid = await root()
    for (const mode of ['dark', 'light']) {
      await p.evaluate(m => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', themes: { blueprint: { mode: m } } })), mode); await p.reload({ waitUntil: 'networkidle' })
      const token = n => p.evaluate(n => getComputedStyle(document.documentElement).getPropertyValue(n), n)
      await p.emulateMedia({ contrast: 'more' })
      ok(await token('--frost') === await token('--surface') && await token('--text-2') === await token('--text'), `more contrast in ${mode}`)
      await p.emulateMedia({ contrast: null })
    }
    // Delete with Settings open must not reach the event selected behind it.
    const ev = p.locator('.wev.evt:visible').first(), count = () => p.locator('.wev.evt').count(), had = await count()
    await ev.focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Escape')
    await p.locator('.bp-nav >> text=Settings').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Delete'); await p.waitForTimeout(300)
    ok(await count() === had, 'Delete in Settings leaves events alone')
    await pick('Liquid')
    ok(JSON.stringify(await root()) === JSON.stringify(liquid), 'Liquid differs after a visit to Blueprint')
    await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint' })))
    await p.goto(`${base}?state=error`, { waitUntil: 'networkidle' })
    await p.evaluate(() => history.replaceState(null, '', '/')); await p.click('text=Try again')
    await p.locator('.bp-c.calendar .cal-title').waitFor({ timeout: 3000 })
  } catch (e) { bad.push(e.message.split('\n')[0]) }
  if (bad.length) { failures.push('behaviour'); console.log(`FAIL behaviour\n     ${bad.join('\n     ')}`) } else console.log('behaviour ok')
  await ctx.close()
}
if (!only || only === 'behaviour') await behaviour()
await Promise.all(Array.from({ length: 8 }, async () => { for (let j; (j = jobs.shift());) await run(j) }))
await browser.close()
await server.close()
console.log(`${total - failures.filter(f => f !== 'behaviour').length} of ${total} ok, shots in ${out}`)
process.exit(failures.length ? 1 : 0)
