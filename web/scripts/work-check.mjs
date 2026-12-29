// Adding, changing, deleting and undoing assignments and exams in Blueprint, with a real mouse and keyboard, at both of the screen sizes.
// npm run work:check [built folder]   (default: builds the app first). Screenshots go to web/.shots, not committed.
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

async function run({ width, height, scale }, mode, ok) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, locale: 'en-US', timezoneId: 'America/New_York' })
  const p = await ctx.newPage(); p.setDefaultTimeout(8000)
  p.on('pageerror', e => ok(false, e.message))
  // Only the date is made up. Playwright's clock also takes over animation frames, and a row or pop-up that's leaving then never does.
  await p.addInitScript(t => { const Real = Date, off = t - Real.now(); globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + off])) } static now() { return Real.now() + off } } }, Date.parse('2026-11-04T10:30:00-05:00'))
  await p.addInitScript(m => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', themes: { blueprint: { mode: m } } })) }, mode)
  await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await p.waitForTimeout(600)

  const box = p.locator('dialog.wf'), toast = p.locator('.cal-toast'), wait = (ms = 450) => p.waitForTimeout(ms)
  const work = () => p.locator('.assignments .ri .t1').allTextContents(), exams = () => p.locator('.exams .ri .t1').allTextContents()
  const details = (sel, name) => p.locator(`${sel} .row`, { hasText: name }).first().locator('.t2').textContent()
  const focused = () => p.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.getAttribute('name') ?? document.activeElement.className)
  const field = name => box.getByLabel(name, { exact: name !== 'Room' }), fill = async values => { for (const [name, v] of Object.entries(values)) { await field(name).fill(v); if (name === 'Class') await p.keyboard.press('Tab') } } // Tab: its list closes, as when you go on
  const press = name => box.getByRole('button', { name, exact: true }).click(), error = () => box.locator('.wf-err').textContent()
  const add = kind => p.locator(`.bp-grid [data-add="${kind}"]`).click(), edit = async (sel, name) => { const row = p.locator(`${sel} .row`, { hasText: name }).first(); await row.hover(); await row.locator('.wf-edit').click() }
  const shot = async (name, clip) => { await wait(); await p.screenshot({ path: path.join(out, `work-${name}-${width}-${mode}.png`), clip }) }
  const around = async (name, ...els) => { const r = await Promise.all(els.map(e => e.boundingBox())), x = Math.max(0, Math.min(...r.map(b => b.x)) - 16), y = Math.max(0, Math.min(...r.map(b => b.y)) - 16); await shot(name, { x, y, width: Math.min(width - x, Math.max(...r.map(b => b.x + b.width)) - x + 16), height: Math.min(height - y, Math.max(...r.map(b => b.y + b.height)) - y + 16) }) }
  const shows = async loc => +(await loc.evaluate(e => getComputedStyle(e).opacity))

  // Where the buttons are.
  const head = p.locator('.assignments .panel-head'), row = p.locator('.assignments .row').nth(1), pencil = row.locator('.wf-edit')
  ok(await shows(pencil) === 0, 'no pencil on a row at rest'); await row.hover(); await wait()
  ok(await shows(pencil) === 1, 'and one on the row under the mouse')
  const [a, b] = [await head.locator('.wf-new').boundingBox(), await pencil.boundingBox()]
  ok(Math.abs(a.x + a.width / 2 - b.x - b.width / 2) < 1 && Math.abs(a.width - a.height) < 0.5, `the add button stands over the pencils: ${JSON.stringify([a, b])}`)
  await around('heads', head, p.locator('.exams'))
  await around('row', head, p.locator('.assignments .row').nth(3))
  ok(await p.locator('.assignments .done-body .wf-edit, .exams .done-body .wf-edit').count() === 0, 'no pencils on done rows at Home')

  // Add an assignment: errors first.
  await add('assignment'); await wait()
  ok(await focused() === 'title' && await field('Due time').inputValue() === '11:59 PM', `opens on Name, due 11:59 PM: ${await focused()}`)
  await field('Class').click(); ok((await box.getByRole('option').allTextContents()).join() === 'Calculus,Design,Physics,Writing', 'shows the classes there are'); await p.keyboard.press('Escape')
  await shot('new')
  await press('Add'); ok(await error() === 'Give it a name.' && await focused() === 'title', `no name: ${await error()}`)
  await fill({ Name: '  ', Class: 'Physics' }); await press('Add'); ok(await error() === 'Give it a name.', 'spaces are no name')
  await fill({ Name: 'Optics worksheet', Class: '' }); await press('Add'); ok(await error() === 'Which class is it for?', `no class: ${await error()}`)
  await fill({ Class: 'Physics' }); await press('Add'); ok(await error() === 'Fill in the date and time.', `no date: ${await error()}`)
  await fill({ 'Due date': '2027-03-14', 'Due time': '02:30' }); await press('Add'); ok((await error()).includes('clocks skip'), `a time that isn't there: ${await error()}`)
  await shot('error')
  await fill({ 'Due date': '2026-11-06', 'Due time': '17:00' }); await press('Add'); await wait()
  ok(await box.count() === 0 && (await work()).join() === 'Lab report,Problem set 7,Optics worksheet,Essay draft,Project milestone,Reading response', `added, where its due date puts it: ${await work()}`)
  ok(await details('.assignments', 'Optics') === 'Physics · Nov 6' && await focused() === 'Add assignment', `with its class and date: ${await details('.assignments', 'Optics')}, focus on ${await focused()}`)

  // Change it. Nothing changed saves nothing.
  const sent = () => p.evaluate(() => Object.entries(localStorage).filter(([k]) => k !== 'sd.ui.v2').map(([, v]) => v).join().match(/assignment\.update/g)?.length ?? 0)
  await edit('.assignments', 'Optics'); await wait()
  ok(await field('Name').inputValue() === 'Optics worksheet' && await field('Due date').inputValue() === 'Fri, Nov 6, 2026', 'the form holds what it is')
  await press('Save'); await wait(); ok(await sent() === 0, 'nothing changed, nothing sent')
  await edit('.assignments', 'Optics'); await fill({ Name: 'Optics problems', 'Due date': '2026-11-10' }); await shot('edit'); await press('Save'); await wait()
  ok(await sent() === 1 && await details('.assignments', 'Optics problems') === 'Physics · Nov 10' && await focused() === 'Edit Optics problems', `changed: ${await details('.assignments', 'Optics')}, focus on ${await focused()}`)
  await p.reload({ waitUntil: 'networkidle' }); await wait(600); ok((await work()).includes('Optics problems'), 'there after a reload')

  // Delete and undo, by button and by keys.
  const before = await work()
  await edit('.assignments', 'Optics'); await press('Delete'); await wait()
  ok(await box.count() === 0 && !(await work()).includes('Optics problems') && /Deleted “Optics problems”/.test(await toast.textContent()), `deleted, with Undo: ${await work()}`)
  ok((await focused()).startsWith('Edit '), `focus on the next row's pencil: ${await focused()}`)
  await shot('toast'); await toast.getByRole('button', { name: 'Undo' }).click(); await wait()
  ok((await work()).join() === before.join() && await toast.count() === 0, `back in its place: ${await work()}`)
  await edit('.assignments', 'Lab report'); await press('Delete'); await wait(); await p.keyboard.press('Control+z'); await wait()
  ok((await work()).join() === before.join(), `Ctrl+Z puts it back where it was: ${await work()}`)

  // Exams.
  await add('exam'); await wait(); await press('Add'); ok(await error() === 'Give it a name.', 'exam: no name')
  await fill({ Name: 'Lab practical', Class: 'Physics', Date: '2026-11-12', Starts: '14:00' }); await press('Add'); ok((await error()).includes('both times') && await focused() === 'end', `no end: ${await error()}`)
  await fill({ Ends: '13:00' }); await press('Add'); ok(await error() === 'The end must be after the start.', `end before start: ${await error()}`)
  await shot('new-exam')
  await fill({ Ends: '15:30', Room: 'Hall B' }); await press('Add'); await wait()
  ok(await details('.exams', 'Lab practical') === 'Physics · Nov 12', `exam added: ${await exams()}`)
  await edit('.exams', 'Lab practical'); await fill({ Starts: '16:00' }); ok(await field('Ends').inputValue() === '5:30 PM', 'moving the start moves the end')
  ok(await field('Room').inputValue() === 'Hall B', 'the room was kept'); await shot('edit-exam'); await fill({ Name: 'Practical' }); await press('Save'); await wait()
  await edit('.exams', 'Practical'); ok(await field('Starts').inputValue() === '4 PM' && await field('Ends').inputValue() === '5:30 PM', 'exam changed')
  await press('Delete'); await wait(); ok(!(await exams()).includes('Practical'), 'exam deleted')
  await toast.getByRole('button', { name: 'Undo' }).click(); await wait(); ok((await exams()).includes('Practical'), 'and undone')

  // Exams past midnight, and back: the day of the end follows the times, and says so.
  const ends = name => p.evaluate(n => { const all = Object.entries(localStorage).filter(([k]) => k !== 'sd.ui.v2').flatMap(([, v]) => { try { return JSON.parse(v) } catch { return [] } }).filter(m => m?.type?.startsWith('exam.')); let id, at; for (const m of all) { if (m.exam?.title === n) { id = m.exam.id; at = m.exam } else if (m.targetId === id) at = { ...at, ...m.patch } } return `${at?.startsAt} ${at?.endsAt}` }, name)
  const span = async name => { const [a, b] = (await ends(name)).split(' ').map(Date.parse); return (b - a) / 3600000 }
  await add('exam'); await fill({ Name: 'Night exam', Class: 'Physics', Date: '2026-11-12', Starts: '22:00', Ends: '00:30' })
  ok((await box.locator('.wf-end > label').textContent()).includes('next day'), 'says the end is on the next day'); await shot('next-day'); await press('Add'); await wait()
  ok(await span('Night exam') === 2.5, `past midnight: ${await ends('Night exam')}`)
  await edit('.exams', 'Night exam'); await fill({ Starts: 'bad' }); ok(await box.locator('.wf-end > label').textContent() === 'Ends', 'no "next day" while the start can’t be read')
  await p.keyboard.press('Escape'); await wait()
  await edit('.exams', 'Night exam'); await fill({ Starts: '18:00' }); ok(await box.locator('.wf-end > label').textContent() === 'Ends' && await box.locator('[name=end]').inputValue() === '8:30 PM', 'back on the same day')
  await press('Save'); await wait(); ok(await span('Night exam') === 2.5, `not a day too long: ${await ends('Night exam')}`)
  await edit('.exams', 'Night exam'); await press('Delete'); await wait()
  await add('exam'); await fill({ Name: 'Old exam', Class: 'Physics', Date: '2026-11-02', Starts: '09:00', Ends: '10:00' }); await press('Add'); await wait()
  ok(!(await exams()).includes('Old exam'), `an exam that's over isn't upcoming: ${await exams()}`)
  await p.locator('.exams .done-head').click(); await wait()
  const old = p.locator('.exams .done-body .row', { hasText: 'Old exam' })
  ok(await old.locator('.tg.over').textContent() === 'Over' && !(await old.locator('input').isChecked()), 'it is in Resolved, marked Over and not ticked')
  await shot('over'); await p.locator('.exams .done-head').click(); await wait()

  // From the calendar's pop-up, also a done one.
  await p.locator('.cal-panel [data-ek]', { hasText: 'Lab report' }).first().click(); await wait(); await shot('popup')
  await p.locator('.cp').getByRole('button', { name: 'Edit' }).click(); await wait()
  await p.locator('.cp').waitFor({ state: 'detached' }); ok(await field('Name').inputValue() === 'Lab report', 'the pop-up gives way to the form')
  await p.keyboard.press('Escape'); await wait(); ok(await box.count() === 0 && await p.evaluate(() => !!document.activeElement.closest('.cal-panel [data-ek]')), `Esc: back on the block, ${await focused()}`)
  await p.locator('.cal-panel [data-ek]', { hasText: 'Midterm' }).first().click(); await p.locator('.cp').getByRole('button', { name: 'Edit' }).click(); await wait()
  ok(await field('Name').inputValue() === 'Midterm' && await box.locator('h2').textContent() === 'Edit exam', 'an exam too'); await press('Cancel'); await wait()

  // Keyboard alone.
  await p.locator('.bp-grid [data-add="assignment"]').focus(); await p.keyboard.press('Enter'); await wait()
  await p.keyboard.type('Field notes'); await p.keyboard.press('Tab'); await p.keyboard.type('Design'); await p.keyboard.press('Tab'); await p.keyboard.type('11/13'); await p.keyboard.press('Enter'); await wait()
  ok(await box.count() === 0 && await details('.assignments', 'Field notes') === 'Design · Nov 13' && await focused() === 'Add assignment', `added by keys: ${await work()}, focus on ${await focused()}`)
  await p.locator('.assignments .row', { hasText: 'Field notes' }).locator('input[type=checkbox]').focus(); await p.keyboard.press('Tab'); await wait()
  ok(await focused() === 'Edit Field notes' && await shows(p.locator('.assignments .row', { hasText: 'Field notes' }).locator('.wf-edit')) === 1, `the pencil shows on focus: ${await focused()}`)
  await p.keyboard.press('Enter'); await wait(); await p.keyboard.type('!'); await p.keyboard.press('Escape'); await wait()
  ok((await work()).includes('Field notes') && await focused() === 'Edit Field notes', `Esc cancels, focus back: ${await focused()}`)

  // The Assignments page: its own button, pencils on open and done rows, and a done one stays done through delete and undo.
  await p.getByRole('button', { name: 'Assignments', exact: true }).click(); await wait(700)
  const page = p.locator('.assignments-pg')
  await page.locator('.row', { hasText: 'Field notes' }).locator('input[type=checkbox]').click(); await wait(700)
  await page.getByRole('button', { name: 'All', exact: true }).click(); await wait(700)
  await page.locator('.row').nth(1).hover(); await shot('page')
  const xs = await page.locator('.row .wf-edit').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().x)))
  ok(xs.length > 5 && new Set(xs).size === 1, `the pencils stand in one column: ${xs}`)
  await edit('.assignments-pg', 'Field notes'); await press('Delete'); await wait(); ok(await page.locator('.row', { hasText: 'Field notes' }).locator('.wf-edit[data-edit]').count() === 0, 'deleted from the page')
  await p.keyboard.press('Control+z'); await wait(); ok(await page.locator('.row', { hasText: 'Field notes' }).locator('.tk.is-done').count() === 1, 'undone, still done')
  await page.locator('[data-add="assignment"]').click(); await fill({ Name: 'From the page', Class: 'Writing', 'Due date': '2026-11-05' }); await press('Add'); await wait()
  ok(await page.locator('.row', { hasText: 'From the page' }).count() === 1, 'added from the page')
  await page.locator('[data-add="assignment"]').click(); await wait(200); await p.mouse.click(10, 10); await wait(); ok(await box.count() === 0, 'a click beside an untouched form closes it')
  await ctx.close()
}

let failed = 0
await Promise.all(SIZES.flatMap(size => ['dark', 'light'].map(async mode => {
  const wrong = []
  try { await run(size, mode, (is, what) => { if (!is) wrong.push(what) }) } catch (e) { wrong.push(`${e.message.split('\n').slice(0, 3).join(' ')} at line ${e.stack.match(/work-check\.mjs:\d+/g)?.map(x => x.split(':')[1])}`) }
  console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${size.width}x${size.height} ${mode}${wrong.length ? `: ${wrong.join(' | ')}` : ''}`); if (wrong.length) failed++
})))
await browser.close(); await server.close()
process.exit(failed ? 1 : 0)
