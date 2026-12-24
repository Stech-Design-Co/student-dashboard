// Blueprint's agenda, renaming, the calendars list and the profile, with a real mouse and keyboard.
// npm run agenda:check [built folder]   (default: builds the app first)
import { chromium } from 'playwright-core'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = process.argv[2]
if (!dist) await build({ root: web, logLevel: 'error' })
const server = await preview({ root: web, build: { outDir: path.resolve(web, dist ?? 'dist') }, preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'msedge' })

const CHECKS = {
  async drag(p, ok) {
    const before = await names(p), exams = await p.locator('.exams .t1').allTextContents()
    await p.locator('.exams .ri').nth(1).dragTo(p.locator('.agenda-panel .ag').nth(1), { targetPosition: { x: 80, y: 4 } }); await p.waitForTimeout(500)
    ok((await names(p)).join() === [before[0], `Study for ${exams[1]}`, ...before.slice(1)].join(), `exam in second place: ${await names(p)}`)
    ok((await p.locator('.exams .t1').allTextContents()).join() === exams.join(), 'the exam stays in its own list')
    await p.locator('.assignments .ri').nth(3).dragTo(p.locator('.ag-zone'), { targetPosition: { x: 80, y: (await p.locator('.ag-zone').boundingBox()).height - 3 } }); await p.waitForTimeout(500)
    ok((await names(p)).length === before.length + 2, 'assignment added')
    await p.locator('.todo .ri').nth(2).dragTo(p.locator('.agenda-panel .ag').first(), { targetPosition: { x: 80, y: 3 } }); await p.waitForTimeout(500)
    ok((await names(p))[0] === await p.locator('.todo .tx').nth(2).textContent(), `to-do first: ${await names(p)}`)
    const was = await names(p); await p.locator('.ag .ri').first().dragTo(p.locator('.ag').nth(2), { targetPosition: { x: 80, y: 25 } }); await p.waitForTimeout(500)
    ok((await names(p)).join() === [was[1], was[2], was[0], ...was.slice(3)].join(), `moved inside: ${await names(p)}`)
    ok(await p.evaluate(() => document.documentElement.dataset.plan === undefined), 'the drop hint is gone')
    const now = await names(p); await p.reload({ waitUntil: 'networkidle' }); await p.waitForTimeout(500); ok((await names(p)).join() === now.join(), 'same after a reload')
  },
  async tick(p, ok) {
    const row = p.locator('.ag', { hasText: 'Lab report' }), n = (await names(p)).length
    await row.locator('.tx').click(); await p.waitForTimeout(1200)
    ok((await names(p)).length === n - 1, 'one click on the name ticks it off')
    ok(await p.locator('.assignments .row', { hasText: 'Lab report' }).count() === 1, 'the assignment stays open')
    await p.locator('.agenda-panel .donebtn, .agenda-panel [aria-expanded]').first().click(); await p.waitForTimeout(400)
    await p.locator('.agenda-panel li:not(.ag)', { hasText: 'Lab report' }).locator('.cb-box').click(); await p.waitForTimeout(1200)
    ok((await names(p)).includes('Lab report'), 'unticking brings it back')
  },
  async rename(p, ok) {
    const todo = p.locator('.todo .tx').nth(1), was = await todo.textContent(), edit = p.locator('.tx-edit')
    await todo.dblclick(); await edit.fill('Renamed'); await p.keyboard.press('Enter'); await p.waitForTimeout(900)
    ok(await p.locator('.todo .tx').nth(1).textContent() === 'Renamed', 'to-do renamed, not ticked')
    await todo.dblclick(); await edit.fill('Nope'); await p.keyboard.press('Escape'); await p.waitForTimeout(900)
    ok(await p.locator('.todo .tx').nth(1).textContent() === 'Renamed', 'Esc keeps the name'); ok(was !== 'Renamed', 'had another name')
    const ag = p.locator('.ag', { hasText: 'Lab report' }); await ag.locator('.tx').dblclick(); await edit.fill('Plots'); await p.locator('.cal-title').first().click(); await p.waitForTimeout(500)
    ok((await names(p)).includes('Plots') && await p.locator('.assignments .t1', { hasText: 'Lab report' }).count() === 1, 'the agenda has its own name')
    await p.locator('.ag', { hasText: 'Plots' }).locator('input').focus(); await p.keyboard.press('F2'); await edit.fill('Lab report'); await p.keyboard.press('Enter'); await p.waitForTimeout(300)
    ok((await names(p)).includes('Lab report'), 'F2 renames too')
    // A slow double-click: the first click has ticked it, the second takes that back.
    await p.evaluate(() => { const e = [...document.querySelectorAll('.todo .tx')].find(x => x.textContent === 'Renamed'); e.click(); setTimeout(() => e.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), 320) }); await p.waitForTimeout(400); ok(await edit.count() === 1, 'and starts renaming'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.waitForTimeout(1200)
    ok(await p.locator('.todo .tx', { hasText: 'Renamed' }).count() === 1 && await p.locator('.todo .cb.is-done', { hasText: 'Renamed' }).count() === 0, 'a slow double-click leaves it open')
  },
  async add(p, ok) {
    await p.fill('#add-agenda', 'Water plants'); await p.keyboard.press('Enter'); await p.waitForTimeout(500)
    ok((await names(p)).at(-1) === 'Water plants' && (await p.locator('.todo .tx').allTextContents()).includes('Water plants'), 'in the agenda and the to-dos')
    ok(await p.evaluate(() => document.activeElement.id === 'add-agenda'), 'ready for the next')
    for (const id of ['add-agenda', 'add-task']) { const [f, b] = await Promise.all([p.locator('#' + id).boundingBox(), p.locator(`.add:has(#${id}) .gb`).boundingBox()]); ok(Math.abs(b.width - b.height) < 0.6 && Math.abs(b.height - f.height) < 0.6, `square button ${b.width}x${b.height}, field ${f.height}`) }
    await p.locator('.ag', { hasText: 'Water plants' }).hover(); await p.locator('.ag', { hasText: 'Water plants' }).locator('.ag-out').click(); await p.waitForTimeout(500)
    ok(!(await names(p)).includes('Water plants') && (await p.locator('.todo .tx').allTextContents()).includes('Water plants'), 'taken out, still a to-do')
  },
  async menus(p, ok) {
    const b = p.locator('.cm-btn'), at = await b.boundingBox(); await b.click(); await p.waitForTimeout(400)
    const m = await p.locator('#bp-calendars').boundingBox(), now = await b.boundingBox()
    ok(now.x === at.x && now.width === at.width && m.y >= at.y + at.height && m.x >= 0 && Math.abs(m.x + m.width - at.x - at.width) < 2, `drops down under the button: ${JSON.stringify([at, m])}`)
    const evts = () => p.locator('.wev.evt').count(), n = await evts(); await p.locator('#bp-calendars .cm-row').first().click(); await p.waitForTimeout(400); ok(await evts() < n, 'hides a calendar')
    await p.keyboard.press('Escape'); await p.locator('#bp-calendars').waitFor({ state: 'hidden', timeout: 2000 }).catch(() => ok(false, 'Esc closes it'))
    await p.click('.bp-me'); await p.waitForTimeout(400); await p.fill('.bp-profile .gi', 'Alex'); await p.keyboard.press('Enter'); ok((await p.locator('.bp-me').textContent()).includes('Alex'), 'name changed')
    await p.click('.bp-profile >> text=Light'); ok(await p.evaluate(() => document.documentElement.dataset.mode === 'light'), 'light')
    await p.click('.bp-profile >> text=All settings'); await p.waitForTimeout(400); ok(await p.locator('.bp-dialog').isVisible() && !await p.locator('.bp-profile').isVisible(), 'opens settings, closes itself')
    ok(await p.locator('.bp-dialog .theme-chip').count() === 0, 'no themes to choose')
    await p.reload({ waitUntil: 'networkidle' }); ok((await p.locator('.bp-me').textContent()).includes('Alex'), 'name kept')
    await p.evaluate(() => localStorage.setItem('sd.ui.v2', JSON.stringify({ theme: 'atrium' }))); await p.reload({ waitUntil: 'networkidle' }); ok(await p.locator('.bp').count() === 1, 'whoever was on Atrium gets Blueprint')
  },
  async backdrop(p, ok) {
    await p.click('.bp-nav >> text=Emails'); await p.waitForTimeout(700)
    const pic = () => p.locator('.drift').evaluateAll(l => l.map(c => c.toDataURL()).join()), set = async (label, v) => { await p.click('.bp-side >> text=Settings'); await p.getByLabel(`${label} of the moving characters percent`).fill(v); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); await p.waitForTimeout(500) }
    ok(await p.locator('.drift').count() === 3 && await p.locator('.drift').evaluateAll(l => l.every(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean))), 'three windows with something in them')
    const a = await pic(); await p.waitForTimeout(400); ok(await pic() !== a, 'moves')
    await set('Speed', '0'); const b = await pic(); await p.waitForTimeout(400); ok(await pic() === b, 'speed 0 stands still')
    await p.click('.bp-side >> text=Settings'); await p.click('.bp-dialog >> text=Clouds'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); ok(await pic() !== b, 'clouds are drawn, also while it stands still')
    await set('Speed', '300'); await set('Strength', '150')
    await p.reload({ waitUntil: 'networkidle' }); const s = await p.evaluate(() => JSON.parse(localStorage.getItem('sd.ui.v2')).themes.blueprint); ok(s.art === 'clouds' && s.speed === 300 && s.texture === 150, `remembered: ${JSON.stringify(s)}`)
    await p.emulateMedia({ reducedMotion: 'reduce' }); await p.waitForTimeout(300); const c = await pic(); await p.waitForTimeout(400); ok(await pic() === c, 'less motion asked for: stands still')
  },
  async sidebar(p, ok) {
    const edge = p.getByRole('separator', { name: 'Resize sidebar' }), wide = async () => (await p.locator('.bp-side').boundingBox()).width / rem
    const rem = await p.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)), saved = () => p.evaluate(() => { const { navOpen, navWidth } = JSON.parse(localStorage.getItem('sd.ui.v2')).themes.blueprint; return `${navOpen} ${navWidth}` })
    const at = () => p.evaluate(() => ({ icons: [...document.querySelectorAll('.bp-side .bp-ic svg')].map(e => { const r = e.getBoundingClientRect(); return Math.round(r.left + r.width / 2) }), nav: document.querySelector('.bp-nav').getBoundingClientRect().top, seen: +getComputedStyle(document.querySelector('.bp-name')).opacity }))
    const near = (a, b) => Math.abs(a - b) < 0.15, sized = async w => { await p.waitForTimeout(350); const got = await wide(); ok(near(got, w), `is ${got.toFixed(2)}rem, should be ${w}`) }
    const hold = async () => { const b = await edge.boundingBox(); await p.mouse.move(b.x + b.width / 2, 400); await p.mouse.down(); return b.x + b.width / 2 }
    await sized(20); const first = await at()
    // All the way in, step by step: icons stay, and neither the pages nor the names jump.
    let x = await hold(), last = first
    for (let w = 20; w >= 6; w -= 0.25) {
      await p.mouse.move(x + (w - 20) * rem, 400); const now = await at()
      ok(now.icons.every((v, i) => Math.abs(v - first.icons[i]) <= 1), `icons moved at ${w}rem: ${now.icons}`); ok(Math.abs(now.nav - last.nav) < 0.8 * rem, `pages jump ${now.nav - last.nav}px at ${w}rem`); ok(Math.abs(now.seen - last.seen) < 0.12, `names jump at ${w}rem`)
      last = now
    }
    ok(last.seen === 0, 'no names left'); await p.mouse.up(); await sized(6.2); ok(await saved() === 'false 20', `folds, and keeps its width: ${await saved()}`)
    await p.getByRole('button', { name: 'Planner', exact: true }).hover(); await p.waitForTimeout(600); ok(await p.locator('.bp-tip').textContent() === 'Planner', 'name on hover')
    x = await hold(); await p.mouse.move(x + 9 * rem, 400, { steps: 6 }); ok((await at()).seen === 1 && await p.locator('.bp-name').first().isVisible(), 'names come back while pulling it out'); await p.mouse.up(); await sized(15.2)
    x = await hold(); await p.mouse.move(x - 3 * rem, 400, { steps: 4 }); await p.mouse.up(); await sized(14)
    const fit = await p.evaluate(() => [...document.querySelectorAll('.bp-name')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)); ok(fit.every(n => n === 'Assignments'), `cut at the slimmest: ${fit}`)
    await p.reload({ waitUntil: 'networkidle' }); await sized(14); ok(await saved() === 'true 14', 'remembered')
    const fade = await p.evaluate(async () => { document.querySelector('.bp-fold').click(); const n = document.querySelector('.bp-name'), seen = []; for (let t = 0; t < 8; t++) { await new Promise(requestAnimationFrame); const s = getComputedStyle(n); if (s.visibility === 'visible') seen.push(+s.opacity) } return seen })
    ok(fade.some(o => o > 0 && o < 1), `names fade as it folds: ${fade}`); await sized(6.2); ok(!await p.locator('.bp-name').first().isVisible(), 'and are gone after'); await p.getByRole('button', { name: 'Expand sidebar' }).click(); await sized(14)
    await edge.focus(); await p.keyboard.press('ArrowRight'); await sized(15); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await sized(6.2); ok(await edge.getAttribute('aria-valuetext') === 'Icons only', 'says icons only')
    await p.keyboard.press('ArrowRight'); await sized(14); const b = await edge.boundingBox(); await p.mouse.dblclick(b.x + 4, 400); await sized(20)
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sideways')
    await p.setViewportSize({ width: 900, height: 1100 }); ok(!await edge.isVisible(), 'no edge on a tablet'); await p.setViewportSize({ width: 390, height: 844 }); ok(!await edge.isVisible() && await p.locator('.bp-name:visible').count() === 5, 'nor on a phone')
    for (const bad of ['"x"', '3', '900', 'null']) { await p.evaluate(v => localStorage.setItem('sd.ui.v2', `{"theme":"blueprint","themes":{"blueprint":{"navWidth":${v}}}}`), bad); await p.setViewportSize({ width: 1707, height: 903 }); await p.reload({ waitUntil: 'networkidle' }); await sized(20) }
  },
  async accent(p, ok) {
    const root = () => p.evaluate(() => { const r = document.documentElement, s = getComputedStyle(r); return { accent: s.getPropertyValue('--accent').trim(), id: r.dataset.accent } }), saved = () => p.evaluate(() => { const b = JSON.parse(localStorage.getItem('sd.ui.v2')).themes.blueprint; return `${b.accent} ${b.recentAccents}` })
    const open = async () => { await p.click('.bp-side >> text=Settings'); await p.waitForTimeout(300) }, own = p.locator('.bp-dialog input[type=color]')
    // What the browser's picker does: `input` for every colour on the way, `change` when it closes.
    const pick = (...list) => own.evaluate((el, list) => { el.click(); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; for (const c of list) { set.call(el, c); el.dispatchEvent(new Event('input', { bubbles: true })) } }, list), close = () => own.evaluate(el => el.dispatchEvent(new Event('change', { bubbles: true })))
    await open(); await pick('#112233', '#22c55e'); await p.waitForTimeout(100); ok((await root()).accent === '#22c55e' && await saved() === '#22c55e ', `the page follows, nothing remembered yet: ${await saved()}`)
    await close(); await p.waitForTimeout(100); ok(await saved() === '#22c55e #22c55e', `remembered once: ${await saved()}`)
    for (const c of ['#7dd3fc', '#e11d48', '#22c55e', '#fde047', '#a855f7', '#334155']) { await pick(c); await p.waitForTimeout(60); await close(); await p.waitForTimeout(60) }
    ok(await saved() === '#334155 #334155,#a855f7,#fde047,#22c55e,#e11d48', `newest first, five, no repeats: ${await saved()}`)
    const recent = p.locator('.bp-dialog .bp-recent button'); await recent.nth(2).click(); ok(await saved() === '#fde047 #334155,#a855f7,#fde047,#22c55e,#e11d48' && await recent.nth(2).getAttribute('aria-pressed') === 'true', 'one click brings one back, and the row stays as it is')
    await p.locator('.bp-dialog').getByRole('button', { name: 'Blue', exact: true }).click(); ok((await root()).id === 'blue' && (await root()).accent.includes('display-p3'), 'the four are as they were')
    const first = await own.inputValue(); await pick('#00ff00', first); await p.waitForTimeout(80); await close(); await p.waitForTimeout(80); ok((await root()).id === 'blue' && await recent.count() === 5, `Esc in the picker gives the old one back: ${JSON.stringify(await root())}`)
    await pick('#0f766e'); await p.waitForTimeout(80); await p.keyboard.press('Escape'); /* the picker's own */ await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.waitForTimeout(500); ok((await saved()).startsWith('#0f766e #0f766e,'), 'closing Settings first remembers it too')
    await p.reload({ waitUntil: 'networkidle' }); ok((await root()).id === 'custom' && await p.locator('.bp-profile .bp-recent button').count() === 5, 'there after a reload, in the profile too')
    await p.click('.bp-me'); await p.waitForTimeout(400); ok(await p.locator('.bp-profile').evaluate(m => { const b = m.getBoundingClientRect(), d = [...m.querySelectorAll('.dotbtn')]; return d.length === 10 && d.every(e => { const r = e.getBoundingClientRect(); return r.left >= b.left + 8 && r.right <= b.right - 8 }) }), 'all ten dots fit the profile'); await p.keyboard.press('Escape')
    for (const bad of ['"accent":"#12"', '"accent":7,"recentAccents":"x"', '"accent":"url(x)","recentAccents":[1,null,"#zzzzzz"]']) { await p.evaluate(v => localStorage.setItem('sd.ui.v2', `{"theme":"blueprint","themes":{"blueprint":{${v}}}}`), bad); await p.reload({ waitUntil: 'networkidle' }); ok((await root()).id === 'orange' && await p.locator('.bp-recent').count() === 0, `damaged: ${bad}`) }
  },
  async hover(p, ok) {
    for (const s of ['.todo .tr', '.ag', '.assignments .row', '.exams .row', '.em']) {
      await p.locator(s).nth(1).hover(); await p.waitForTimeout(350)
      const r = await p.locator(s).nth(1).boundingBox(), h = await p.locator('.bp-hl.in').boundingBox(); ok(await p.locator('.bp-hl.in').count() === 1 && Math.abs(h.y - r.y) < 2 && Math.abs(h.height - r.height) < 3, `${s}: ${JSON.stringify([r, h])}`)
    }
    // The list changes under a mouse that lies still.
    const at = await p.locator('.todo .tr').first().boundingBox(); await p.mouse.move(at.x + 60, at.y + 12); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(1500)
    const r = await p.locator('.todo .tr').first().boundingBox(), h = await p.locator('.bp-hl.in').boundingBox(); ok(Math.abs(h.y - r.y) < 2, `after a tick: ${JSON.stringify([r, h])}`)
  },
}
const names = p => p.locator('.ag .tx').allTextContents()
let failed = 0
await Promise.all(Object.entries(CHECKS).map(async ([name, run]) => {
  const p = await (await browser.newContext({ viewport: { width: 1707, height: 903 } })).newPage(), wrong = []; p.setDefaultTimeout(8000)
  p.on('pageerror', e => wrong.push(e.message)); await p.clock.install({ time: new Date('2026-11-04T10:30:00') })
  await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await p.waitForTimeout(600)
  try { await run(p, (is, what) => { if (!is) wrong.push(what) }) } catch (e) { wrong.push(e.message.split('\n').slice(0, 3).join(' ')) }
  console.log(wrong.length ? `FAIL ${name}: ${wrong.join(' | ')}` : `ok   ${name}`); if (wrong.length) failed++
}))
await browser.close(); await server.close()
process.exit(failed ? 1 : 0)
