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
const openSettings = async p => { await p.click('.bp-me'); await p.waitForTimeout(250) /* it moves while it fades in */; await p.click('.bp-profile >> text=All settings'); await p.click('.pop-nav >> text=Appearance'); await p.locator('.pop-body >> text=Pane places').waitFor(); await p.waitForTimeout(250) }
const settings = section => async p => { await openSettings(p); await p.click(`.pop-nav >> text=${section}`) }
const event = (p, opts) => p.locator('.wev.evt:visible').first().click({ force: true, ...opts })
const STATES = {
  home: null, '5day': view('5 days'), day: view('Day'), month: view('Month'),
  page: p => p.click('.bp-nav >> text=Planner'), profile: p => p.click('.bp-me'),
  event: p => event(p), 'event-calendars': async p => { await event(p); await p.click('.cp-calbtn') }, 'event-menu': p => event(p, { button: 'right' }),
  assignment: p => p.locator('.wev:not(.evt):visible').first().click({ force: true }),
  calendars: async p => { await p.locator('.calsel').scrollIntoViewIfNeeded(); await p.waitForTimeout(200); await p.locator('.cm-btn').click() },
  toast: async p => { await event(p); await p.click('.cp-btn.danger') },
  tip: async p => { await p.locator('.em-subj').first().hover(); await p.waitForTimeout(600) },
  gauges: p => p.click('button[aria-label="Gauges"]'), rings: p => p.click('button[aria-label="Rings"]'),
  done: async p => { await p.locator('.assignments .tk').first().click(); await p.waitForTimeout(500); for (const h of await p.locator('.fold.open > .fold-in > .done-head').all()) await h.click() },
  'settings-appearance': settings('Appearance'), 'settings-calendar': settings('Calendar'), 'settings-usage': settings('Claude usage'), 'settings-data': settings('Connected services'), 'settings-profile': settings('Profile'), 'settings-colour': async p => { await settings('Appearance')(p); await p.waitForTimeout(300); await p.click('.dotpick') }, 'settings-about': settings('About'),
  empty: null, 'empty-day': view('Day'), busy: null, 'busy-day': view('Day'), 'busy-month': view('Month'), loading: null, error: null,
}
// What each state must show, so a pop-up that never opened can't pass.
const SHOWS = { event: '.cal-float .cp-title', 'event-calendars': '.cp-callist', 'event-menu': '.cmenu', assignment: '.cal-float', calendars: '#bp-calendars:popover-open', profile: '.bp-profile:popover-open', 'settings-colour': '.bp-pick:popover-open .ap-sq', toast: '.cal-toast', tip: '.bp-tip', loading: '.bp-loading', error: '.bp-msg button', page: '.planner-pg', day: '.mini', month: '.mo-grid', done: '.tg.done' }
const FROSTED = '.cal-float, .bp-menu:popover-open, .cal-toast, .bp-tip, .bp-dialog[open]'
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
    if (size === 'phone' && ['5day', 'day', 'month', 'empty-day', 'busy-day', 'busy-month'].includes(state)) await page.locator('.pn-c.calendar').evaluate(e => e.scrollIntoView())
    await page.screenshot({ path: path.join(out, `${name}.png`) })
    if (SHOWS[state] && !await page.locator(SHOWS[state]).count()) bad.push(`${SHOWS[state]} is missing`)
    bad.push(...await page.evaluate(FROSTED => {
      const r = [], de = document.documentElement
      if (de.scrollWidth > innerWidth) r.push(`page scrolls sideways (${de.scrollWidth} in ${innerWidth})`)
      if (innerWidth > 1100 && de.scrollHeight > innerHeight) r.push(`page scrolls down (${de.scrollHeight} in ${innerHeight})`)
      const clipped = [...document.querySelectorAll('.tg')].filter(t => t.scrollWidth > t.clientWidth).length
      if (clipped) r.push(`${clipped} clipped tags`)
      for (const el of document.querySelectorAll('.pn-c, .bp-menu:popover-open, .cal-float, .bp-dialog[open], .bp-tip, .cal-toast')) {
        const b = el.getBoundingClientRect()
        if (b.left < -1 || b.right > innerWidth + 1) r.push(`${el.className} leaves the screen`)
        if (el.matches('.pn-c') && el.scrollWidth > el.clientWidth + 1) r.push(`${el.className} overflows its cell`)
      }
      for (const el of document.querySelectorAll(FROSTED)) if (getComputedStyle(el).backdropFilter === 'none') r.push(`${el.className} isn't frosted`)
      // Content past the bottom of its cell, unless something in between scrolls or clips it.
      for (const cell of innerWidth > 1100 ? document.querySelectorAll('.pn-c') : []) for (const el of cell.querySelectorAll('*')) {
        if (el.getBoundingClientRect().bottom <= cell.getBoundingClientRect().bottom + 1) continue
        let up = el; while (up !== cell && getComputedStyle(up.parentElement).overflowY === 'visible') up = up.parentElement
        if (up === cell) { r.push(`${cell.className}: ${el.getAttribute('class')} runs past the bottom`); break }
      }
      const glass = [...document.querySelectorAll('.bp *')].filter(e => !e.closest('.bp-dialog, .cal-toast-live, .bp-menu') && e.checkVisibility() && getComputedStyle(e).backdropFilter !== 'none').length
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
  await p.addInitScript(() => { localStorage.setItem('sd.themes', '1'); if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'atrium' })) }) // the themes that are put away, to see Blueprint leaves them alone
  const root = () => p.evaluate(() => ({ data: Object.fromEntries(Object.entries(document.documentElement.dataset).sort()), style: document.documentElement.style.cssText }))
  const pick = async name => { await p.click('.pop-nav >> text=Appearance'); await p.click(`.sw >> text=${name}`); await p.waitForTimeout(400) }
  const settingsOpen = () => p.locator('.bp-dialog[open]').count()
  try {
    await p.goto(base, { waitUntil: 'networkidle' })
    const before = await root()
    await p.click('button[aria-label="Settings"]'); await pick('Blueprint')
    const bp = await root()
    ok(bp.data.theme === 'blueprint' && bp.data.mode === 'dark' && !/--(accent|pane|gi|lq|g|edge)\b(?!-level)/.test(bp.style), `Blueprint keeps another theme's values: ${JSON.stringify(bp)}`)
    ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(10, 10, 10)', 'dark ground')
    await openSettings(p)
    await p.click('.bp-dialog .seg >> text=Light')
    ok((await root()).data.mode === 'light', 'light mode')
    await p.click('.pop-nav >> text=Claude usage'); await p.waitForTimeout(400) // Appearance's own fields are still fading out
    const pct = p.locator('.bp-dialog input').first(), was = await pct.inputValue()
    await pct.fill('12'); await p.keyboard.press('Escape')
    ok(await settingsOpen() && await pct.inputValue() === was, 'Esc in a field drops the draft and keeps Settings open')
    await p.keyboard.press('Escape'); await p.waitForTimeout(400)
    ok(!await settingsOpen() && !await p.locator('.bp-dialog-in').count(), 'Esc closes Settings')
    ok(await p.evaluate(() => document.activeElement?.className) === 'bp-item bp-me', 'focus returns to your name')
    await p.keyboard.press('Shift+Tab')
    ok(await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle) === 'solid', 'keyboard focus is outlined')
    const mail = p.locator('.em[title], .em [title]').first(), title = await mail.getAttribute('title'), el = await mail.elementHandle()
    await el.hover(); await p.waitForTimeout(700)
    ok(await p.locator('.bp-tip').textContent() === title && await el.getAttribute('title') === null, 'tooltip shows and replaces the native one')
    await p.mouse.move(5, 5); await p.waitForTimeout(100)
    ok(await el.getAttribute('title') === title && !await p.locator('.bp-tip').count(), 'tooltip goes and the title comes back')
    await p.reload({ waitUntil: 'networkidle' })
    ok((await root()).data.mode === 'light', 'mode is remembered')
    await openSettings(p); await pick('Atrium')
    const after = await root()
    ok(JSON.stringify(after) === JSON.stringify(before), `Atrium differs after a visit to Blueprint: ${JSON.stringify([before, after])}`)
    await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint' })))
    await p.evaluate(() => { localStorage.setItem('sd.themes', '1'); localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'liquid' })) }); await p.reload({ waitUntil: 'networkidle' })
    const liquid = await root()
    for (const mode of ['dark', 'light']) {
      await p.evaluate(m => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', themes: { blueprint: { mode: m } } })), mode); await p.reload({ waitUntil: 'networkidle' })
      const token = n => p.evaluate(n => getComputedStyle(document.documentElement).getPropertyValue(n), n)
      await p.emulateMedia({ contrast: 'more' })
      ok(await token('--frost') === await token('--surface') && await token('--text-2') === await token('--text'), `more contrast in ${mode}`)
      await p.emulateMedia({ contrast: null })
    }
    // The sidebar: greeting first, the name last. One highlight slides between its items and stands exactly on the one under the mouse.
    ok(await p.evaluate(() => { const y = s => document.querySelector(`.bp-side ${s}`).getBoundingClientRect().top; return y('.greeting') < y('.bp-nav') && y('.bp-nav') < y('.bp-brand') }), 'greeting, pages, name')
    const at = s => p.locator(s).evaluate(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height] }), off = async s => { const [a, b] = [await at('.bp-side > .bp-hl.in'), await at(s)]; return Math.max(...a.map((n, i) => Math.abs(n - b[i]))) }
    await p.hover('.bp-side [aria-label="Emails"]'); await p.waitForTimeout(300); ok(await off('.bp-side [aria-label="Emails"]') < 1, 'the highlight is on the item')
    await p.hover('.bp-side .bp-me'); await p.waitForTimeout(300); ok(await off('.bp-side .bp-me') < 1 && await p.locator('.bp-side > .bp-hl').count() === 1, 'and slides to the next')
    await p.hover('.cal-title'); await p.waitForTimeout(250); ok(await p.locator('.bp-side > .bp-hl').evaluate(e => getComputedStyle(e).opacity) === '0', 'and goes when the mouse leaves')
    // Handles: the agenda's order is the plan's; exams and mail keep yours.
    for (const [row, text] of [['.agenda-panel li.dr', '.tx'], ['.exams li.dr', '.t1'], ['.em-list li.dr', '.em-from']]) {
      const names = () => p.locator(`${row} ${text}`).allTextContents(), was = await names()
      await p.locator(`${row} .grip`).first().focus(); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(400); const now = await names()
      ok(now[0] === was[1] && now[1] === was[0], `${row}: arrow down moves the first below the second: ${now}`)
      await p.keyboard.press('ArrowUp'); await p.waitForTimeout(400); ok((await names()).join() === was.join(), `${row}: and back`)
    }
    // Delete with Settings open must not reach the event selected behind it.
    const ev = p.locator('.wev.evt:visible').first(), count = () => p.locator('.wev.evt').count(), had = await count()
    await ev.focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Escape')
    await p.locator('.bp-me').focus(); await p.keyboard.press('Enter'); await p.locator('.bp-profile').getByRole('button', { name: 'All settings' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200); await p.keyboard.press('Delete'); await p.waitForTimeout(300)
    ok(await count() === had, 'Delete in Settings leaves events alone')
    await pick('Liquid')
    const back = await root(); ok(JSON.stringify(back) === JSON.stringify(liquid), `Liquid differs after a visit to Blueprint: ${JSON.stringify([liquid, back])}`)
    await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint' })))
    await p.goto(`${base}?state=error`, { waitUntil: 'networkidle' })
    await p.evaluate(() => history.replaceState(null, '', '/')); await p.click('text=Try again')
    await p.locator('.pn-c.calendar .cal-title').waitFor({ timeout: 3000 })
  } catch (e) { bad.push(e.message.split('\n')[0]) }
  if (bad.length) { failures.push('behaviour'); console.log(`FAIL behaviour\n     ${bad.join('\n     ')}`) } else console.log('behaviour ok')
  await ctx.close()
}
// The lines between Home's panes: mouse, keyboard, memory, reset, and how far they can go.
async function panes(only) {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 } }), p = await ctx.newPage(), bad = [], ok = (v, what) => { if (!v) bad.push(what) }
  p.on('pageerror', e => bad.push(e.message)); p.setDefaultTimeout(6000)
  await p.addInitScript(() => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint' })) })
  await p.clock.install({ time: new Date('2026-11-04T10:30:00') }) // before 7 AM the calendar starts at midnight
  const sizes = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.pn-panes .pn-c')].map(c => { const b = c.getBoundingClientRect(); return [c.className.slice(5), [Math.round(b.width), Math.round(b.height)]] })))
  const near = (a, b, d = 2) => Object.keys(a).every(k => a[k].every((n, i) => Math.abs(n - b[k][i]) <= d))
  const drag = async (name, dx, dy) => { const b = await p.getByRole('separator', { name }).boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 3; await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx / 2, y + dy / 2); await p.mouse.move(x + dx, y + dy); await p.mouse.up(); await p.waitForTimeout(150) }
  const fits = async what => {
    const r = await p.evaluate(() => {
      const out = []
      if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push('the page scrolls')
      const frame = document.querySelector('.pn-panes').getBoundingClientRect()
      for (const c of document.querySelectorAll('.pn-panes .pn-c')) {
        const b = c.getBoundingClientRect()
        if (b.right > frame.right + 1 || b.bottom > frame.bottom + 1) out.push(`${c.className} leaves the frame`)
        if (c.scrollWidth > c.clientWidth + 1 || c.scrollHeight > c.clientHeight + 1) out.push(`${c.className} overflows (${c.scrollWidth - c.clientWidth}, ${c.scrollHeight - c.clientHeight})`)
      }
      return out
    })
    ok(!r.length, `${what}: ${r.join('; ')}`)
  }
  const far = async ([w, h]) => {
    await p.setViewportSize({ width: w, height: h }); await p.goto(`${base}?state=busy`, { waitUntil: 'networkidle' })
    const names = await p.getByRole('separator').evaluateAll(l => l.map(e => e.ariaLabel))
    for (const by of [-3000, 3000]) { for (const n of names) { await drag(n, /column/.test(n) ? by : 0, /column/.test(n) ? 0 : by); await fits(`${w}x${h}, ${n} ${by}`) } await p.screenshot({ path: path.join(out, `panes-${w}-${by}.png`) }) }
    await p.setViewportSize({ width: 1101, height: 560 }); await p.waitForTimeout(300); await fits('then shrunk to 1101x560')
  }
  if (only) { try { await far(only) } catch (e) { bad.push(e.message.split('\n')[0]) } await ctx.close(); return bad }
  // As far as they go, in the smallest windows that still show columns, with crowded lists.
  const others = [[1366, 650], [1101, 560], [2560, 1277]].map(s => panes(s))
  try {
    await p.goto(base, { waitUntil: 'networkidle' })
    const first = await sizes(), names = await p.getByRole('separator').evaluateAll(l => l.map(e => e.ariaLabel))
    ok(names.length === 7, `seven lines to drag: ${names}`)
    const pairs = { 'Resize today’s plan and assignments': ['agenda', 'assignments', 0, 60], 'Resize assignments and exams': ['assignments', 'exams', 0, -40], 'Resize to-do and email highlights': ['todo', 'emails', 0, 50], 'Resize email highlights and Claude usage': ['emails', 'usage', 0, -90] }
    for (const [name, [a, b, dx, dy]] of Object.entries(pairs)) {
      const was = await sizes(); await drag(name, dx, dy); const now = await sizes(), want = structuredClone(was)
      want[a][1] += dy; want[b][1] -= dy
      ok(near(now, want), `${name}: only those two change, by what I dragged: ${JSON.stringify([was, now])}`)
    }
    let was = await sizes(); await drag('Resize the left column and the calendar', -80, 0); let now = await sizes()
    ok(Math.abs(now.exams[0] - was.exams[0] + 80) <= 2 && Math.abs(now.calendar[0] - was.calendar[0] - 80) <= 2 && Math.abs(now.emails[0] - was.emails[0]) <= 2, 'left column narrower, calendar wider')
    was = now; await drag('Resize the calendar and the right column', -70, 0); now = await sizes()
    ok(Math.abs(now.emails[0] - was.emails[0] - 70) <= 2 && Math.abs(now.exams[0] - was.exams[0]) <= 2, 'right column wider')
    await fits('after dragging')
    await p.screenshot({ path: path.join(out, 'panes-dragged.png') })
    await p.reload({ waitUntil: 'networkidle' }); ok(near(await sizes(), now), 'remembered after a reload')
    const line = p.getByRole('separator', { name: 'Resize the left column and the calendar' })
    await line.focus(); was = await sizes(); const v = Number(await line.getAttribute('aria-valuenow'))
    for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowRight')
    now = await sizes(); ok(now.exams[0] > was.exams[0] + 20 && Number(await line.getAttribute('aria-valuenow')) > v, 'arrow keys move it and say so')
    await p.screenshot({ path: path.join(out, 'panes-keyboard.png') })
    const mails = p.getByRole('separator', { name: 'Resize email highlights and Claude usage' }), mb = await mails.boundingBox()
    await p.mouse.dblclick(mb.x + 20, mb.y + 4); await p.waitForTimeout(150); now = await sizes()
    ok(['todo', 'emails', 'usage'].every(c => Math.abs(now[c][1] - first[c][1]) <= 2) && Math.abs(now.exams[1] - first.exams[1]) > 10, 'double-click resets that column only')
    await openSettings(p); await p.getByRole('button', { name: 'Reset', exact: true }).click(); await p.keyboard.press('Escape'); await p.waitForTimeout(300)
    ok(near(await sizes(), first), 'Reset in Settings puts everything back')
    await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300)
    ok(!await p.locator('.splitter:visible').count() && await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no lines to drag on a phone, nothing sideways')
    // The nav: folds from the keyboard, the panes take the room, it's remembered, and it says when there is a notice.
    await p.setViewportSize({ width: 1707, height: 903 }); await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint' }))); await p.goto(base, { waitUntil: 'networkidle' })
    const cal = (await sizes()).calendar[0]; await p.getByRole('button', { name: 'Collapse sidebar' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(300)
    ok((await sizes()).calendar[0] > cal + 30 && await p.evaluate(() => document.activeElement.ariaLabel) === 'Expand sidebar', 'nav folds, calendar grows, focus stays'); await fits('nav folded'); await p.screenshot({ path: path.join(out, 'nav-folded.png') })
    await p.reload({ waitUntil: 'networkidle' }); await p.getByRole('button', { name: 'Planner', exact: true }).click(); ok(await p.locator('.planner-pg').count() === 1, 'still folded after a reload, and its icons work'); await p.screenshot({ path: path.join(out, 'nav-folded-planner.png') })
    await p.setViewportSize({ width: 390, height: 844 }); ok(await p.locator('.bp-side .bp-name:visible').count() === 4 && !await p.locator('.bp-fold:visible').count(), 'a phone keeps the names')
    await p.setViewportSize({ width: 900, height: 1100 }); await p.waitForTimeout(200); await p.screenshot({ path: path.join(out, 'nav-folded-tablet.png') }); ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'tablet fits')
    await p.setViewportSize({ width: 1707, height: 903 }); await p.getByRole('button', { name: 'Expand sidebar' }).click(); await p.getByRole('button', { name: 'Home', exact: true }).click(); ok(Math.abs((await sizes()).calendar[0] - cal) <= 2, 'and opens again')
    // After Next and Previous the calendar must measure the columns that are there now.
    const top = () => p.locator('.wk-scroll').evaluate(e => e.scrollTop / e.querySelector('.col').offsetHeight)
    await p.getByLabel('Next week').click(); await p.getByLabel('Previous week').click(); await p.waitForTimeout(300); const t0 = await top()
    await p.setViewportSize({ width: 1707, height: 760 }); await p.waitForTimeout(500); ok(t0 > 0.2 && Math.abs(await top() - t0) < 0.02, `the calendar keeps its hour after Next, Previous and a resize: ${t0}, ${await top()}`)
    // A zoom makes the window fewer pixels high while the highlight under the menus lies where it was: the sidebar, which fits, must not scroll.
    await p.setViewportSize({ width: 1707, height: 903 }); await p.locator('.bp-me').hover(); await p.waitForTimeout(300); await p.mouse.move(100, 600)
    await p.setViewportSize({ width: 1366, height: 660 }); await p.waitForTimeout(300)
    const over = () => p.locator('.bp-side').evaluate(s => s.scrollHeight - s.clientHeight)
    ok(await over() === 0, `the sidebar fits and doesn't scroll after a resize: ${await over()}`)
    // 200% browser zoom on a 2560 screen, where the text is at its largest for the width.
    await p.setViewportSize({ width: 1280, height: 640 }); await p.evaluate(() => document.documentElement.style.setProperty('--zoom', '2')); await p.waitForTimeout(400)
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.pn-panes').getBoundingClientRect().right <= innerWidth), 'fits at 200% zoom')
    // Rubbish in the saved sizes must not break the page.
    await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', themes: { blueprint: { layout: [{ w: 1, cells: [{ id: 'exams', h: 'x' }, null] }, 'no'] } } })))
    await p.setViewportSize({ width: 1707, height: 903 }); await p.goto(base, { waitUntil: 'networkidle' }); ok(near(await sizes(), first), 'damaged sizes fall back to the defaults')
  } catch (e) { bad.push(e.message.split('\n')[0]) }
  bad.push(...(await Promise.all(others)).flat())
  if (bad.length) { failures.push('panes'); console.log(`FAIL panes\n     ${bad.join('\n     ')}`) } else console.log('panes ok')
  await ctx.close()
}
// Every accent in both modes: contrast from the values in use, picked in Settings, remembered.
async function accents() {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 } }), p = await ctx.newPage(), bad = [], ok = (v, what) => { if (!v) bad.push(what) }
  p.setDefaultTimeout(6000)
  try {
    await p.addInitScript(() => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint' })) })
    await p.goto(base, { waitUntil: 'networkidle' })
    for (const mode of ['Dark', 'Light']) for (const name of ['Orange', 'Blue', 'Deep crimson', 'Black or gray']) {
      await openSettings(p); await p.click(`.bp-dialog .seg >> text=${mode}`); await p.getByRole('button', { name, exact: true }).click(); await p.keyboard.press('Escape'); await p.waitForTimeout(350)
      const r = await p.evaluate(() => {
        const s = getComputedStyle(document.documentElement), v = n => s.getPropertyValue(n).trim(), g = new OffscreenCanvas(1, 1).getContext('2d', { colorSpace: 'display-p3' }), rgb = c => { g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) } // colours are display-P3
        const lum = c => c.map(x => x / 255).map(x => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)).reduce((a, x, i) => a + x * [0.229, 0.6917, 0.0793][i], 0)
        const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }
        const [bg, acc, ink, txt, red, redT] = ['--bg', '--accent', '--accent-ink', '--accent-text', '--red', '--red-tint'].map(n => rgb(v(n))), [yel, yelT, grn, grnT] = ['--yellow', '--yellow-tint', '--green', '--green-tint'].map(n => rgb(v(n))), tint = bg.map((x, i) => x * 0.9 + acc[i] * 0.1)
        return { 'text on the ground': [ratio(txt, bg), 4.5], 'text on its tint': [ratio(txt, tint), 4.5], 'ink on the fill': [ratio(ink, acc), 4.5], 'fill on the ground': [ratio(acc, bg), 3], 'late tag': [ratio(red, redT), 4.5], 'late, on the ground': [ratio(red, bg), 4.5], 'soon': [Math.min(ratio(yel, yelT), ratio(yel, bg)), 4.5], 'in time': [Math.min(ratio(grn, grnT), ratio(grn, bg)), 4.5] }
      })
      for (const [what, [got, need]] of Object.entries(r)) ok(got >= need, `${name}, ${mode}: ${what} is ${got.toFixed(2)}, needs ${need}`)
      await p.screenshot({ path: path.join(out, `accent-${name.split(' ').at(-1).toLowerCase()}-${mode.toLowerCase()}.png`) })
    }
    await p.reload({ waitUntil: 'networkidle' }); ok(await p.evaluate(() => document.documentElement.dataset.accent) === 'gray', 'remembered')
  } catch (e) { bad.push(e.message.split('\n')[0]) }
  if (bad.length) { failures.push('accents'); console.log(`FAIL accents\n     ${bad.join('\n     ')}`) } else console.log('accents ok')
  await ctx.close()
}
// Picking panes up: by mouse, cancelled, by keyboard, remembered, reset, and what it costs per frame.
async function lift() {
  const ctx = await browser.newContext({ viewport: { width: 1707, height: 903 }, deviceScaleFactor: 1.5 }), p = await ctx.newPage(), bad = [], ok = (v, what) => { if (!v) bad.push(what) }
  p.on('pageerror', e => bad.push(e.message)); p.setDefaultTimeout(6000)
  await p.addInitScript(() => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint' })) })
  const where = () => p.evaluate(() => [...document.querySelectorAll('.pn-panes > .pn-col')].map(c => [...c.querySelectorAll('.pn-c')].map(x => x.className.slice(5)).join()).join('|'))
  const grip = n => p.getByRole('button', { name: `Move ${n === 'agenda' ? 'today’s plan' : n}`, exact: true })
  const mid = async s => { const b = await p.locator(s).boundingBox(); return [b.x + b.width / 2, b.y, b.width, b.height] }
  const grab = async n => { const b = await grip(n).boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(150); await p.mouse.down() }
  const FIRST = 'agenda,assignments,exams|calendar|todo,emails,usage'
  try {
    await p.goto(`${base}?state=busy`, { waitUntil: 'networkidle' }); await p.waitForTimeout(500)
    const still = await p.evaluate(() => [...document.querySelectorAll('.pn-pane')].every(e => { const c = getComputedStyle(e); return c.boxShadow === 'none' && parseFloat(c.borderRadius) < 14 }) && [...document.querySelectorAll('.pn-grab')].every(e => getComputedStyle(e).opacity === '0'))
    ok(still, 'at rest: no boxes, no shadows, no grips')
    // Things that must survive a move: a draft, the week on screen, what is scrolled.
    await p.locator('.todo input.gi').fill('half a thought'); await p.getByLabel('Next week').click(); await p.waitForTimeout(500)
    const title = await p.locator('.cal-title').textContent(), hour = () => p.locator('.wk-scroll').evaluate(e => e.scrollTop / e.querySelector('.col').offsetHeight), h0 = await hour()
    await grab('to-do'); ok(await grip('to-do').evaluate(e => getComputedStyle(e).opacity) === '1', 'the grip shows under the mouse')
    let [x, y, , h] = await mid('.pn-c.calendar')
    await p.mouse.move(x, y + h * 0.4, { steps: 12 }); await p.waitForTimeout(250)
    const card = await p.locator('.pn-pane.held').evaluate(e => { const c = getComputedStyle(e); return parseFloat(c.borderRadius) > 5 && c.boxShadow !== 'none' })
    ok(card, 'in the hand it is a card')
    await p.mouse.move(x, y + h * 0.8, { steps: 8 }); await p.waitForTimeout(250)
    const land = await p.locator('.pn-land').boundingBox(); ok(Math.abs(land.y - (y + h / 2)) < 2 && Math.abs(land.height - h / 2) < 2, 'shows where it would land')
    await p.screenshot({ path: path.join(out, 'lift-held.png') })
    await p.keyboard.press('Escape'); await p.waitForTimeout(350); ok(await where() === FIRST && !await p.locator('.held, .landing').count() && !await p.locator('.pn-land:visible').count(), 'Escape cancels'); await p.mouse.up()
    await grab('to-do'); await p.mouse.move(x, y + h * 0.8, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(400)
    ok(await where() === 'agenda,assignments,exams|calendar,todo|emails,usage', `lands under the calendar: ${await where()}`)
    const got = await p.locator('.pn-c.todo').boundingBox(); ok(Math.abs(got.y - land.y) < 4 && Math.abs(got.height - land.height) < 4, 'lands where the mark was')
    ok(await p.locator('.todo input.gi').inputValue() === 'half a thought' && await p.locator('.cal-title').textContent() === title && Math.abs(await hour() - h0) < 0.02, `draft, week and hour survive: ${h0}, ${await hour()}`)
    await grab('calendar'); [x, y, , h] = await mid('.pn-c.assignments'); await p.mouse.move(x, y + h * 0.3, { steps: 8 }); await p.waitForTimeout(250); await p.screenshot({ path: path.join(out, 'lift-calendar.png') }); await p.mouse.up(); await p.waitForTimeout(400)
    ok(await where() === 'agenda,calendar,assignments,exams|todo|emails,usage', `calendar above assignments: ${await where()}`)
    await p.waitForFunction(() => !document.querySelector('.landing'), null, { timeout: 2500 }).catch(() => {}) // under load the landing takes longer
    await p.screenshot({ path: path.join(out, 'lift-moved.png') })
    await p.reload({ waitUntil: 'networkidle' }); ok((await where()).startsWith('agenda,calendar,assignments'), 'remembered')
    await openSettings(p); await p.getByRole('button', { name: 'Reset pane places' }).click(); await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok(await where() === FIRST, 'reset in Settings')
    // Keyboard: the focus stays on the grip, Escape puts it back.
    await grip('exams').focus(); await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowDown'); ok(await where() === 'agenda,assignments|calendar,exams|todo,emails,usage', `arrows: ${await where()}`)
    ok(await p.evaluate(() => document.activeElement.ariaLabel) === 'Move exams' && /column 2 of 3, 2 of 2/.test(await p.locator('.pn-said').textContent()), 'focus stays, and it is said'); await p.screenshot({ path: path.join(out, 'lift-keyboard.png') })
    await p.keyboard.press('Escape'); ok(await where() === FIRST, 'Escape puts it back')
    // A click is not a drag, and a drag outside the window's panes changes nothing.
    await grab('agenda'); await p.mouse.up(); await grab('agenda'); await p.mouse.move(40, 500, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(300); ok(await where() === FIRST, 'nothing for a click or a drop on the nav')
    // Every pane in one column in the smallest window with columns: still inside the frame.
    await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', themes: { blueprint: { layout: [{ w: 1, cells: ['calendar', 'assignments', 'exams', 'todo', 'emails', 'usage'].map(id => ({ id, h: 1 })) }, { w: 1, cells: [{ id: 'agenda', h: 1 }] }] } } })))
    await p.setViewportSize({ width: 1101, height: 560 }); await p.reload({ waitUntil: 'networkidle' }); ok(await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight && [...document.querySelectorAll('.pn-c')].every(c => c.getBoundingClientRect().bottom <= document.querySelector('.pn-panes').getBoundingClientRect().bottom + 1)), 'six in a column fit')
  } catch (e) { bad.push(e.message.split('\n')[0]) }
  if (bad.length) { failures.push('lift'); console.log(`FAIL lift\n     ${bad.join('\n     ')}`) } else console.log('lift ok')
  await ctx.close()
}
await Promise.all([(!only || only === 'behaviour') && behaviour(), (!only || only === 'panes') && panes(), (!only || only === 'lift') && lift(), (!only || only === 'accents') && accents()])
await Promise.all(Array.from({ length: 8 }, async () => { for (let j; (j = jobs.shift());) await run(j) }))
await browser.close()
await server.close()
console.log(`${total - failures.filter(f => !['behaviour', 'panes', 'lift', 'accents'].includes(f)).length} of ${total} ok, shots in ${out}`)
process.exit(failures.length ? 1 : 0)
