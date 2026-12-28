// The app's own date, time, class and list fields, with a real mouse and keyboard: typing, picking, keys, Esc, and where the drop-downs stand.
// npm run fields:check [built folder]   (default: builds the app first). Screenshots go to web/.shots, not committed.
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = process.argv[2], out = path.join(web, '.shots')
mkdirSync(out, { recursive: true })
if (!dist) await build({ root: web, logLevel: 'error' })
const server = await preview({ root: web, build: { outDir: path.resolve(web, dist ?? 'dist') }, preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'msedge' })
const SIZES = [{ width: 1707, height: 903, scale: 1.5 }, { width: 2560, height: 1277, scale: 1 }]

async function run({ width, height, scale }, theme, mode, ok) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, locale: 'en-US', timezoneId: 'America/New_York' })
  const p = await ctx.newPage(); p.setDefaultTimeout(8000)
  p.on('pageerror', e => ok(false, e.message))
  await p.addInitScript(t => { const Real = Date, off = t - Real.now(); globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + off])) } static now() { return Real.now() + off } } }, Date.parse('2026-11-04T10:30:00-05:00'))
  await p.addInitScript(([theme, m]) => { localStorage.setItem('sd.themes', '1'); if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme, themes: { blueprint: { mode: m } } })) }, [theme, mode])
  await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await p.waitForTimeout(600)
  const box = p.locator('dialog.wf'), drop = p.locator('.fd-pop:popover-open'), wait = (ms = 320) => p.waitForTimeout(ms), key = k => p.keyboard.press(k)
  const field = n => box.getByLabel(n, { exact: true }), value = n => field(n).inputValue()
  const tag = `${theme === 'blueprint' ? mode : theme}-${width}`
  const shot = async (name, ...els) => {
    await wait()
    let clip
    if (els.length) { const r = (await Promise.all(els.map(e => e.boundingBox()))).filter(Boolean), x = Math.max(0, Math.min(...r.map(b => b.x)) - 14), y = Math.max(0, Math.min(...r.map(b => b.y)) - 14); clip = { x, y, width: Math.min(width - x, Math.max(...r.map(b => b.x + b.width)) - x + 14), height: Math.min(height - y, Math.max(...r.map(b => b.y + b.height)) - y + 14) } }
    await p.screenshot({ path: path.join(out, `fields-${name}-${tag}.png`), clip })
  }
  /** The open drop-down: one edge in line with its field, a small gap under or over it, all of it on screen. */
  const lined = async (name, anchor) => {
    await wait()
    ok(await drop.count() === 1, `${name}: one drop-down open, not ${await drop.count()}`)
    const [a, d] = [await anchor.evaluate(e => e.closest('.fd').getBoundingClientRect().toJSON()), await drop.evaluate(e => e.getBoundingClientRect().toJSON())]
    ok(Math.abs(a.left - d.left) < 0.6 || Math.abs(a.right - d.right) < 0.6, `${name}: no edge in line with the field ${a.left},${a.right} / ${d.left},${d.right}`)
    ok(d.width >= a.width - 0.6, `${name}: narrower than the field`)
    const gap = d.top >= a.bottom ? d.top - a.bottom : a.top - d.bottom
    ok(gap > 2 && gap < 9, `${name}: gap ${gap}`)
    ok(d.left >= 0 && d.top >= 0 && d.right <= width && d.bottom <= height, `${name}: off screen ${JSON.stringify(d)}`)
  }

  if (theme === 'liquid') { await p.locator('.cal-panel [data-ek]', { hasText: 'Midterm' }).first().click(); await p.locator('.cp').getByRole('button', { name: 'Edit' }).click() } // no add button for exams there
  else await p.locator('[data-add="exam"]').first().click()
  await box.waitFor()
  const native = await p.locator('input[type=date], input[type=time], select, datalist').count()
  ok(native === 0, `${native} controls drawn by the browser`)
  await shot('form', box)

  // Class: a click shows them all, typing narrows, a new name gets its own row.
  await field('Class').click(); await lined('class', field('Class'))
  ok((await drop.getByRole('option').allTextContents()).join() === 'Calculus,Design,Physics,Writing', 'all the classes')
  await shot('class', box, drop)
  await drop.getByRole('option', { name: 'Physics' }).click()
  ok(await value('Class') === 'Physics' && await drop.count() === 0, 'picked with the mouse')
  await field('Class').click(); ok(await drop.getByRole('option').count() === 4, 'filled, a click still shows them all')
  await field('Class').fill('Thermo'); ok((await drop.getByRole('option').allTextContents()).join() === 'Add “Thermo”', 'a new name')
  await shot('class-add', box, drop)
  await field('Class').fill('W'.repeat(80)); await lined('a long class', field('Class'))
  ok(Math.abs((await drop.boundingBox()).width - (await field('Class').boundingBox()).width) < 1, 'a long class: the list keeps the field’s width'); await shot('class-long', box, drop)
  await field('Class').fill('wri'); await key('Enter'); ok(await value('Class') === 'Writing' && await box.count() === 1, `Enter takes the row: ${await value('Class')}`)
  await field('Class').click(); await key('Escape'); ok(await drop.count() === 0 && await box.count() === 1, 'Esc closes the list, not the form')

  // Date: typed, then picked, then by keys.
  for (const [typed, shown] of [['12/28', /Dec 28/], ['dec 30', /Dec 30/], ['tomorrow', /Nov 5/], ['2026-12-28', /Dec 28/], ['1/5', /Jan 5, 2027|1\/5\/27/]]) {
    await field('Date').fill(typed); await field('Name').focus(); ok(shown.test(await value('Date')), `typed ${typed}: ${await value('Date')}`)
  }
  await field('Date').fill('12/28'); await field('Date').click(); await lined('date', field('Date'))
  ok(await drop.locator('.mini-d.sel').textContent() === '28' && /December 2026/.test(await drop.locator('.mini-title').textContent()), 'opens on the day typed')
  await shot('date', box, drop)
  await drop.getByRole('button', { name: 'Previous month' }).click(); ok(/November/.test(await drop.locator('.mini-title').textContent()), 'previous month')
  ok(await drop.locator('.mini-d.today').textContent() === '4', 'today is marked')
  await shot('date-today', drop)
  await drop.getByRole('gridcell', { name: 'Thursday, November 12' }).click(); ok(/Nov 12/.test(await value('Date')) && await drop.count() === 0, `picked: ${await value('Date')}`)
  await field('Date').focus(); await key('ArrowDown'); await key('ArrowRight'); await key('ArrowDown'); await shot('date-keys', drop); await key('Enter'); ok(/Nov 20/.test(await value('Date')), `by keys: ${await value('Date')}`)
  await key('ArrowDown'); await key('PageDown'); await key('Home'); await key('Enter'); ok(/Dec 20/.test(await value('Date')), `PageDown, Home: ${await value('Date')}`)
  await key('ArrowDown'); await key('Escape'); ok(await drop.count() === 0 && await box.count() === 1, 'Esc closes the month only')
  await key('ArrowDown'); const round = []
  for (let i = 0; i < 4; i++) { await key('Tab'); round.push(await p.evaluate(() => document.activeElement.ariaLabel ?? document.activeElement.textContent)) }
  ok(/^Today,Previous month,Next month,\w+day, /.test(round.join()), `Tab goes round in the month: ${round}`); await key('Escape')
  await field('Date').click(); await key('Tab'); ok(await drop.count() === 0 && await p.evaluate(() => document.activeElement.name) === 'start', 'Tab moves on')

  // Time.
  for (const [typed, shown] of [['7:45', '7:45 AM'], ['745', '7:45 AM'], ['7:45p', '7:45 PM'], ['19:45', '7:45 PM'], ['noon', '12 PM']]) {
    await field('Starts').fill(typed); await field('Name').focus(); ok(await value('Starts') === shown, `typed ${typed}: ${await value('Starts')}`)
  }
  await field('Starts').click(); await lined('time', field('Starts'))
  await drop.getByRole('listbox', { name: 'Hour' }).getByRole('option', { name: '2', exact: true }).click(); await drop.getByRole('option', { name: '30', exact: true }).click()
  ok(await drop.count() === 1 && await value('Starts') === '2:30 PM', `picking keeps it open: ${await value('Starts')}`)
  await shot('time', box, drop)
  await drop.getByRole('option', { name: 'PM' }).click(); ok(await drop.count() === 0, 'AM or PM closes it')
  await field('Starts').fill('2:07p'); await field('Starts').click(); ok(await drop.getByRole('option', { name: '07', exact: true }).getAttribute('aria-selected') === 'true', 'an odd minute shows too')
  await key('ArrowDown'); await key('ArrowDown'); await key('ArrowRight'); await key('ArrowDown'); await key('Enter'); ok(await value('Starts') === '3:10 PM' && await drop.count() === 0 && await box.count() === 1, `by keys: ${await value('Starts')}`)
  await field('Ends').fill('4:10p'); await field('Starts').fill(''); await field('Starts').pressSequentially('745p'); await field('Name').focus()
  ok(await value('Ends') === '8:45 PM', `moving the start moves the end, typed key by key: ${await value('Ends')}`)

  // Outside clicks close the drop-down only; what can't be read is said; a past exam is said without moving the buttons.
  await field('Name').fill('Quiz'); await field('Class').click(); await p.mouse.click(8, 8); await wait()
  ok(await drop.count() === 0 && await box.count() === 1, 'a click outside closes the list only')
  await field('Starts').fill('soonish'); await box.getByRole('button', { name: /^(Add|Save)$/ }).click()
  ok(/read that time/.test(await box.locator('.wf-err').textContent()) && await value('Starts') === 'soonish', `said, and kept: ${await box.locator('.wf-err').textContent()}`)
  await shot('error', box)
  await field('Date').fill('31/31'); await field('Starts').fill('2p'); await box.getByRole('button', { name: /^(Add|Save)$/ }).click(); ok(/read that date/.test(await box.locator('.wf-err').textContent()), 'an unreadable date too')
  const add = box.getByRole('button', { name: /^(Add|Save)$/ }), before = await add.boundingBox()
  await field('Date').fill('11/2'); await field('Name').focus()
  ok(await box.locator('.wf-past').textContent() === 'This date has passed.' && Math.abs((await add.boundingBox()).y - before.y) < 0.5, 'past: said, buttons stay')
  await shot('past', box)
  // Low on the screen: above the field instead.
  await p.setViewportSize({ width, height: 520 }); await wait(); await field('Date').click(); await wait()
  const d = await drop.evaluate(e => e.getBoundingClientRect().toJSON()); ok(d.top >= 0 && d.bottom <= 520, `short window: on screen ${JSON.stringify(d)}`)
  await shot('short'); await key('Escape'); await p.setViewportSize({ width, height })
  await add.click(); await wait(500); ok(await box.count() === 0, 'and it saves')

  // The event pop-up's time form.
  await p.locator('.wev.evt:visible', { hasText: 'Design studio' }).first().click(); const pop = p.locator('.cp'); await pop.getByLabel('Change time').click()
  await pop.getByLabel('Start time').click(); await lined('pop-up time', pop.getByLabel('Start time')); await shot('popup-time', pop, drop)
  await drop.getByRole('option', { name: '15', exact: true }).click(); ok(await pop.count() === 1, 'a pick in the drop-down is not a click outside')
  await p.mouse.click(8, 8); await wait(); ok(await drop.count() === 0 && await pop.getByLabel('Start time').count() === 1, 'a click outside closes the drop-down only')
  await pop.getByLabel('Start date').click(); await lined('pop-up date', pop.getByLabel('Start date')); await shot('popup-date', pop, drop); await key('Escape')
  ok(await pop.getByLabel('Start date').count() === 1, 'Esc closes the month, not the time form')
  await pop.getByLabel('All day').check(); await shot('popup-allday', pop); await key('Escape'); await key('Escape'); await wait(400)

  // Settings: hours and the time zone.
  if (theme === 'blueprint') {
    await p.locator('.bp-me').click(); await p.locator('.bp-profile >> text=All settings').click()
  } else await p.getByRole('button', { name: 'Settings', exact: true }).click()
  await wait(600)
  const set = p.locator(theme === 'blueprint' ? '.bp-dialog' : '.pop.open')
  await set.getByRole('button', { name: 'Calendar', exact: true }).click(); await wait(500)
  const first = set.getByRole('combobox', { name: 'First hour shown' }), was = await first.textContent()
  await first.click(); await lined('hour', first); await shot('hour', set, drop)
  await key('ArrowUp'); await key('Enter'); ok(await first.textContent() !== was && await drop.count() === 0, `hour by keys: ${await first.textContent()}`)
  await first.click(); await key('Escape'); ok(await set.count() === 1 && await drop.count() === 0, 'Esc keeps Settings open')
  await set.getByRole('button', { name: 'Profile', exact: true }).click(); await wait(500)
  const zone = set.getByRole('combobox', { name: 'Time zone' })
  if (await zone.count()) {
    await zone.click(); await lined('zone', zone); await p.keyboard.type('new york'); await wait()
    ok((await drop.getByRole('option').allTextContents()).join() === 'America/New York', `search: ${await drop.getByRole('option').allTextContents()}`)
    await shot('zone', set, drop); await key('Escape'); ok(await set.count() === 1, 'Esc in the search keeps Settings open')
  }
  await key('Escape'); await wait(500)

  // Planner: a rough length.
  await p.getByRole('button', { name: /planner/i }).first().click(); await wait(700)
  const len = p.getByRole('combobox', { name: /^Rough length of/ }).first()
  await len.click(); await lined('length', len); await shot('length', p.locator('.pg-main'), drop)
  await drop.getByRole('option', { name: /^2 h$/ }).click(); ok(/2 h/.test(await len.textContent()), `length: ${await len.textContent()}`)
  await ctx.close()
}

let failed = 0
for (const [theme, mode] of [['blueprint', 'dark'], ['blueprint', 'light'], ['liquid', 'dark'], ['atrium', 'dark']]) {
  await Promise.all(SIZES.map(async size => {
    const wrong = []
    try { await run(size, theme, mode, (is, what) => { if (!is) wrong.push(what) }) } catch (e) { wrong.push(`${e.message.split('\n').slice(0, 4).join(' ')} at line ${e.stack.match(/fields-check\.mjs:\d+/g)?.map(x => x.split(':')[1])}`) }
    console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${size.width}x${size.height} ${theme} ${mode}${wrong.length ? `: ${wrong.join(' | ')}` : ''}`); if (wrong.length) failed++
  }))
}
await browser.close(); await server.close()
process.exit(failed ? 1 : 0)
