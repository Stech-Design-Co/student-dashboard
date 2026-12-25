// The rows in the lists: one click and two, the right-click menu with mouse and keyboard, Undo, and exams that are over. Blueprint, both screen sizes, dark and light.
// npm run rows:check [built folder]   (default: builds the app first). Screenshots go to web/.shots, not committed.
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
  await p.addInitScript(t => { const Real = Date, off = t - Real.now(); globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [Real.now() + off])) } static now() { return Real.now() + off } } }, Date.parse('2026-11-04T10:30:00-05:00'))
  await p.addInitScript(m => { if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'blueprint', themes: { blueprint: { mode: m } } })) }, mode)
  await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await p.waitForTimeout(600)

  const wait = (ms = 500) => p.waitForTimeout(ms), form = p.locator('dialog.wf'), menu = p.locator('.cmenu'), toast = p.locator('.cal-toast')
  const names = sel => p.locator(sel).allTextContents(), work = () => names('.assignments .ri .t1'), todos = () => names('.todo .ri .tx'), agenda = () => names('.agenda-panel .ag .tx')
  const items = async () => (await menu.getByRole('menuitem').allTextContents()).join()
  const row = (sel, name) => p.locator(`${sel} :is(.row, .tr)`, { hasText: name }).first()
  const right = async (loc, at) => { await loc.scrollIntoViewIfNeeded(); await wait(150); await loc.click({ button: 'right', position: at }); await wait(300) }
  const pick = async name => { await menu.getByRole('menuitem', { name, exact: true }).click(); await wait() }
  const focused = () => p.evaluate(() => { const e = document.activeElement; return e.getAttribute('aria-label') ?? e.textContent.slice(0, 40) })
  const shot = async (name, el) => { await wait(250); const r = el && await el.first().boundingBox(); const x = r && Math.max(0, r.x - 24), y = r && Math.max(0, r.y - 24); await p.screenshot({ path: path.join(out, `rows-${name}-${width}-${mode}.png`), clip: r ? { x, y, width: Math.min(width - x, r.width + 48), height: Math.min(height - y, r.height + 48) } : undefined }) }
  const onScreen = async () => { const r = await menu.boundingBox(); return r.x >= 0 && r.y >= 0 && r.x + r.width <= width && r.y + r.height <= height }

  // One click waits and ticks; two open the form and nothing moves.
  const lab = row('.assignments', 'Lab report'), before = await work(), dones = () => p.locator('.assignments .done-head').allTextContents(), had = (await dones()).join()
  await lab.locator('.t1').dblclick(); await wait(600)
  ok(await form.count() === 1 && await form.locator('[name=title]').inputValue() === 'Lab report', 'double click opens the form')
  await p.keyboard.press('Escape'); await wait()
  ok((await work()).join() === before.join() && (await dones()).join() === had, `and ticks nothing: ${await work()}`)
  ok(await p.evaluate(() => String(getSelection())) === '' && await focused() === 'Mark Lab report done', `no text selected, focus back on the row: ${await focused()}`)
  // As slow as Windows lets a double click be, and three clicks, the third beside the form.
  const at = await lab.locator('.t1').boundingBox(), hit = n => p.mouse.click(at.x + 10, at.y + at.height / 2, { clickCount: n })
  await p.mouse.click(at.x + 10, at.y + at.height / 2); await wait(400); await p.mouse.down({ clickCount: 2 }); await p.mouse.up({ clickCount: 2 }); await wait(500)
  ok(await form.count() === 1 && (await work()).includes('Lab report'), 'a slow double click opens the form too'); await p.keyboard.press('Escape'); await wait()
  ok((await work()).join() === before.join(), `and ticks nothing: ${await work()}`)
  await hit(1); await p.mouse.down({ clickCount: 2 }); await p.mouse.up({ clickCount: 2 }); await wait(120); await p.mouse.down({ clickCount: 3 }); await p.mouse.up({ clickCount: 3 }); await wait()
  ok(await form.count() === 1, 'three clicks leave the form open'); await p.keyboard.press('Escape'); await wait()
  await right(lab.locator('.t1')); await menu.getByText('Delete', { exact: true }).click(); await wait(400); await p.keyboard.press('Control+z'); await wait()
  ok((await work()).join() === before.join(), `Ctrl+Z after a delete from the menu: ${await work()}`)
  await lab.locator('.t1').click(); ok(!(await lab.locator('input').isChecked()), 'a single click waits'); await wait(900)
  ok(!(await work()).includes('Lab report'), 'then ticks')
  if (await p.locator('.assignments .done-head').getAttribute('aria-expanded') === 'false') await p.locator('.assignments .done-head').click()
  await wait()
  await row('.assignments .done-body', 'Lab report').locator('.t1').dblclick(); await wait(); ok(await form.count() === 1, 'a done one opens too'); await p.keyboard.press('Escape'); await wait()
  await row('.assignments .done-body', 'Lab report')
  .locator('input').click(); await wait(350); ok((await work()).includes('Lab report'), 'the tag ticks at once')
  await row('.exams', 'Midterm').locator('.t1').dblclick(); await wait(); ok(await form.locator('h2').textContent() === 'Edit exam', 'an exam too'); await p.keyboard.press('Escape'); await wait()

  // Calendar blocks: a click still shows the pop-up, two go straight to the form.
  const block = p.locator('.cal-panel [data-ek]', { hasText: 'Lab report' }).first()
  let popped = false
  await p.exposeFunction('popped', () => { popped = true }); await p.evaluate(() => new MutationObserver(() => { if (document.querySelector('.cp')) window.popped() }).observe(document.body, { childList: true }))
  await block.dblclick(); await wait(600)
  ok(await form.count() === 1 && !popped && await p.locator('.cp').count() === 0, `block: form, no pop-up (${popped})`); await p.keyboard.press('Escape'); await wait()
  await block.click(); await wait(); ok(await p.locator('.cp').count() === 1, 'one click: the pop-up'); await p.keyboard.press('Escape'); await wait()

  // Menus.
  await right(block); ok(/^Edit,Mark done,(Add to today’s agenda|Take out of the agenda),Duplicate,Delete$/.test(await items()) && await onScreen(), `block: ${await items()}`); await shot('menu-block'); await p.keyboard.press('Escape'); await wait(300)
  ok(await p.evaluate(() => !!document.activeElement.closest('[data-ek]')), `Esc: back on the block, ${await focused()}`)
  await right(p.locator('.cal-panel .wev.evt').first()); ok(await items() === 'Duplicate,Delete', `event: ${await items()}`); await p.keyboard.press('Escape'); await wait(300)
  await right(lab.locator('.t1'))
  ok(await items() === 'Edit,Mark done,Add to today’s agenda,Duplicate,Delete' || await items() === 'Edit,Mark done,Take out of the agenda,Duplicate,Delete', `assignment: ${await items()}`)
  ok(await onScreen() && await lab.getAttribute('data-lit') === '', 'on screen, its row lit'); ok(await menu.locator(':focus-visible').count() === 0, 'no focus ring after a right click'); await shot('menu-work', p.locator('.assignments')); await shot('full')
  await right(row('.todo', 'Laundry').locator('.tx')); ok(await menu.count() === 1 && /^Rename,Mark done,(Add to today’s agenda|Take out of the agenda),Delete$/.test(await items()), `one menu, the to-do's: ${await items()}`)
  await shot('menu-todo', p.locator('.todo'))
  ok(await lab.getAttribute('data-lit') === null, 'the other row is no longer lit')
  await p.mouse.wheel(0, 0); await row('.todo', 'Laundry').evaluate(e => e.closest('.list-scroll').dispatchEvent(new Event('scroll'))); await wait(300); ok(await menu.count() === 0, 'closes on scroll')
  await right(row('.todo', 'Laundry').locator('.tx')); await p.locator('.cal-title').click(); await wait(300); ok(await menu.count() === 0, 'closes on a click elsewhere')
  ok(await p.evaluate(() => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }); return document.querySelector('#add-task').dispatchEvent(e) && document.querySelector('.cal-title').dispatchEvent(e) }), 'fields and empty space keep the browser’s menu')

  // Keyboard alone.
  const box = lab.locator('input[type=checkbox]')
  await box.focus(); await p.keyboard.press('Shift+F10'); await wait(300)
  ok(await menu.count() === 1 && await focused() === 'Edit' && await menu.locator(':focus-visible').count() === 1 && await onScreen(), `Shift+F10: ${await focused()}`); await shot('menu-keys', p.locator('.assignments'))
  await p.keyboard.press('ArrowUp'); ok(await focused() === 'Delete', 'arrows wrap'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); ok(await focused() === 'Mark done', 'and move')
  await p.keyboard.press('Escape'); await wait(300); ok(await menu.count() === 0 && await focused() === 'Mark Lab report done', `Esc: focus back, ${await focused()}`)
  await p.keyboard.press('ContextMenu'); await wait(300); ok(await menu.count() === 1, 'the menu key too'); await p.keyboard.press('Enter'); await wait()
  ok(await form.count() === 1, 'Enter picks Edit'); await p.keyboard.press('Escape'); await wait()

  // Duplicate, delete, undo.
  await right(lab.locator('.t1')); await pick('Duplicate'); ok(await form.locator('[name=title]').inputValue() === 'Lab report', 'the copy’s form opens'); await p.keyboard.press('Escape'); await wait()
  ok((await work()).filter(x => x === 'Lab report').length === 2, `two of them: ${await work()}`)
  const two = await work(); await right(lab.locator('.t1')); await pick('Delete'); ok((await work()).length === two.length - 1 && /Deleted “Lab report”/.test(await toast.textContent()), 'deleted with Undo')
  await p.keyboard.press('Control+z'); await wait(); ok((await work()).join() === two.join(), `back in place: ${await work()}`)
  const list = await todos(); await right(row('.todo', list[1]).locator('.tx')); await pick('Delete'); ok((await todos()).length === list.length - 1, 'to-do deleted')
  await toast.getByRole('button', { name: 'Undo' }).click(); await wait(); ok((await todos()).join() === list.join(), `to-do back in its old place: ${await todos()}`)
  await right(row('.todo', list[1]).locator('.tx')); await pick('Mark done'); await p.locator('.todo .done-head').click(); await wait()
  await right(row('.todo .done-body', list[1]).locator('.tx')); ok((await items()).startsWith('Rename,Mark not done') && !(await items()).includes('Add to'), `done to-do: ${await items()}`)
  await pick('Delete'); await toast.getByRole('button', { name: 'Undo' }).click(); await wait(); ok(await row('.todo .done-body', list[1]).locator('input').isChecked(), 'a done one stays done')

  // The agenda.
  await right(row('.todo', list[0]).locator('.tx')); if ((await items()).includes('Add to')) await pick('Add to today’s agenda'); else await p.keyboard.press('Escape')
  await right(row('.exams', 'Midterm').locator('.t1')); if ((await items()).includes('Add to')) await pick('Add to today’s agenda'); else await p.keyboard.press('Escape'); await wait()
  const mid = row('.agenda-panel', 'Midterm')
  ok((await agenda()).includes('Midterm') && await mid.locator('.tx-of').textContent() === 'Calculus', `an exam by its name, then its course: ${await agenda()}`)
  await right(mid.locator('.tx')); ok(await items() === 'Rename,Mark done,Move to tomorrow,Edit,Take out of the agenda', `agenda exam: ${await items()}`); await shot('menu-agenda', p.locator('.agenda-panel'))
  await pick('Rename'); ok(await focused() === 'New name for Midterm', `renaming: ${await focused()}`); await p.keyboard.type('Revise limits'); await p.keyboard.press('Enter'); await wait()
  ok((await agenda()).includes('Revise limits'), 'renamed in the agenda')
  await right(row('.agenda-panel', 'Revise limits').locator('.tx')); await pick('Move to tomorrow'); ok(!(await agenda()).includes('Revise limits'), 'moved to tomorrow')

  // Emails on Home.
  await right(p.locator('.email-panel .ri').first()); ok(/^Mark done(,Add its reply to today’s agenda|,Take out of the agenda)?$/.test(await items()), `email: ${await items()}`); await shot('menu-email', p.locator('.email-panel')); await p.keyboard.press('Escape'); await wait()

  // The last row of the lowest pane, at its far corner: the menu flips and stays on screen.
  const last = p.locator('.todo .ri').last(), b = await last.boundingBox(); await right(last, { x: b.width - 3, y: b.height - 3 }); ok(await onScreen(), 'stays on screen'); await p.keyboard.press('Escape')

  // An exam that's over.
  await p.locator('.bp-grid [data-add="exam"]').click()
  for (const [n, v] of [['title', 'Old quiz'], ['course', 'Physics'], ['date', '2026-11-02'], ['start', '09:00'], ['end', '10:00']]) await form.locator(`[name=${n}]`).fill(v)
  await form.getByRole('button', { name: 'Add', exact: true }).click(); await wait(); await p.locator('.exams .done-head').click(); await wait()
  const old = row('.exams .done-body', 'Old quiz')
  ok(await old.locator('.tg.over').textContent() === 'Over' && !(await old.locator('input').isChecked()), 'over: in Done, not ticked')
  await shot('over', p.locator('.exams'))
  await right(old.locator('.t1')); ok(await items() === 'Edit,Mark done,Duplicate,Delete', `over exam: ${await items()}`); await p.keyboard.press('Escape')
  await old.locator('.t1').dblclick(); await wait(); ok(await form.locator('[name=title]').inputValue() === 'Old quiz', 'edited by double click'); await p.keyboard.press('Escape'); await wait()
  await old.locator('input').click(); await wait(); ok(await old.locator('input').isChecked() && await old.locator('.tg.done').count() === 1, 'and can be ticked')

  // The pages.
  await p.getByRole('button', { name: 'Assignments', exact: true }).click(); await wait(700)
  const pg = p.locator('.assignments-pg .row', { hasText: 'Problem set 7' }).first()
  await pg.locator('.t1').dblclick(); await wait(); ok(await form.count() === 1, 'Assignments page: double click'); await p.keyboard.press('Escape'); await wait()
  await right(pg.locator('.t1')); ok((await items()).startsWith('Edit,Mark done'), `page menu: ${await items()}`); await shot('menu-page', p.locator('.assignments-pg')); await p.keyboard.press('Escape')
  await p.getByRole('button', { name: 'Planner', exact: true }).click(); await wait(700)
  const planned = p.locator('.pl-zone.later li', { hasText: 'Revise limits' })
  await right(planned.locator('.t1')); ok(await items() === 'Rename,Mark done,Move to today,Edit,Take out of the agenda', `planner: ${await items()}`); await pick('Move to today')
  const today = p.locator('.pl-zone li', { hasText: 'Revise limits' }).first()
  await right(today.locator('.t1')); await pick('Rename'); ok(await focused() === 'New name for Revise limits', `planner renames: ${await focused()}`); ok(await p.locator('.pg-main .tx-edit').evaluate(e => getComputedStyle(e).opacity === '1' && e.getBoundingClientRect().height > 14), 'the field is there to see'); await shot('planner-rename', p.locator('.pg-main'))
  await p.keyboard.type('Midterm'); await p.keyboard.press('Enter'); await wait()
  await shot('planner', p.locator('.pg-main'))
  await right(p.locator('.pg-side li .t1').first()); ok(await menu.count() === 1 && await onScreen(), 'pick rows have one too'); await p.keyboard.press('Escape')
  await p.getByRole('button', { name: 'Emails', exact: true }).click(); await wait(700)
  await right(p.locator('.emails-pg .row .t1').first()); ok((await items()).startsWith('Mark done'), `emails page: ${await items()}`); await shot('menu-emails-page', p.locator('.emails-pg .pg-main'))
  await ctx.close()
}

let failed = 0
for (const size of SIZES) await Promise.all(['dark', 'light'].map(async mode => {
  const wrong = []
  try { await run(size, mode, (is, what) => { if (!is) wrong.push(what) }) } catch (e) { wrong.push(`${e.message.split('\n').slice(0, 4).join(' ')} at line ${e.stack.match(/rows-check\.mjs:\d+/g)?.map(x => x.split(':')[1])}`) }
  console.log(`${wrong.length ? 'FAIL' : 'ok  '} ${size.width}x${size.height} ${mode}${wrong.length ? `: ${wrong.join(' | ')}` : ''}`); if (wrong.length) failed++
}))
await browser.close(); await server.close()
process.exit(failed ? 1 : 0)
