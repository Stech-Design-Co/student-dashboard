// Blueprint's agenda, renaming, the calendars list and the profile, with a real mouse and keyboard.
// npm run agenda:check [built folder] [one part]   (default: builds the app first, and runs them all)
import { chromium } from 'playwright-core'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dist = process.argv[2], only = process.argv[3]
if (!dist) await build({ root: web, logLevel: 'error' })
const server = await preview({ root: web, build: { outDir: path.resolve(web, dist ?? 'dist') }, preview: { port: 0, host: '127.0.0.1' } })
const browser = await chromium.launch({ channel: 'msedge' })

const CHECKS = {
  async drag(p, ok) {
    const before = await names(p), exams = await p.locator('.exams .t1').allTextContents()
    await p.locator('.exams .ri').nth(1).dragTo(p.locator('.agenda-panel .ag').nth(1), { targetPosition: { x: 80, y: 4 } }); await p.waitForTimeout(500)
    ok((await names(p)).join() === [before[0], exams[1], ...before.slice(1)].join(), `exam in second place: ${await names(p)}`)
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
    ok((await p.locator('.bp-profile .cm-item').allInnerTexts()).map(t => t.trim()).join() === 'Profile,Appearance,All settings' && await p.locator('.bp-profile .dotbtn').count() === 0, 'the ways into Settings, no colours here'); await p.click('.bp-profile >> text=Light'); ok(await p.evaluate(() => document.documentElement.dataset.mode === 'light'), 'light')
    await p.click('.bp-profile >> text=All settings'); await p.locator('.bp-profile').waitFor({ state: 'hidden', timeout: 2000 }).catch(() => {}); ok(await p.locator('.bp-dialog').isVisible() && !await p.locator('.bp-profile').isVisible(), 'opens settings, closes itself')
    await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.click('.bp-me'); await p.waitForTimeout(400); await p.click('.bp-profile >> text=Appearance'); await p.waitForTimeout(400)
    ok(await p.locator('.pop-nav [aria-current="true"]').innerText() === 'Appearance', 'a row for a section opens at it')
    await p.click('.pop-nav >> text=Profile'); await p.waitForTimeout(400); await p.locator('.bp-dialog').getByLabel('Name').fill('Sam'); await p.keyboard.press('Enter'); ok((await p.locator('.bp-me').textContent()).includes('Sam'), 'name changed in Settings'); await p.locator('.bp-dialog').getByLabel('Name').fill('Alex'); await p.keyboard.press('Enter')
    await p.click('.pop-nav >> text=Connected services'); await p.locator('.pop-body >> text=Pending changes').waitFor(); ok((await p.locator('.pop-body').innerText()).match(/Sample data/g)?.length === 4, `services: ${await p.locator('.pop-body').innerText()}`)
    ok(await p.locator('.bp-dialog .theme-chip').count() === 0, 'no themes to choose')
    await p.reload({ waitUntil: 'networkidle' }); ok((await p.locator('.bp-me').textContent()).includes('Alex'), 'name kept')
    for (const theme of ['atrium', 'liquid']) {
      const kept = { theme, calendarView: 'month', weekStart: 1, themes: { blueprint: { mode: 'light', accent: 'orange' }, liquid: { glass: 7 }, atrium: { backdrop: 'pine' } } }
      await p.evaluate(v => { localStorage.setItem('sd.themes', '1'); localStorage.setItem('sd.ui.v2', JSON.stringify(v)) }, kept); await p.reload({ waitUntil: 'networkidle' })
      const [root, ui] = await p.evaluate(() => [{ ...document.documentElement.dataset }, JSON.parse(localStorage.getItem('sd.ui.v2'))])
      ok(await p.locator('.bp').count() === 1 && root.theme === 'blueprint' && root.mode === 'light' && root.accent === 'orange' && await p.locator('.mo-grid').count() === 1, `whoever was on ${theme} gets Blueprint, their own: ${JSON.stringify(root)}`)
      ok(ui.theme === 'blueprint' && ui.weekStart === 1 && ui.themes.liquid.glass === 7 && ui.themes.atrium.backdrop === 'pine', `and nothing else is lost: ${JSON.stringify(ui)}`)
    }
  },
  async backdrop(p, ok) {
    await p.click('.bp-nav >> text=Emails'); await p.waitForTimeout(700)
    const pic = () => p.locator('.drift').evaluateAll(l => l.map(c => c.toDataURL()).join()), set = async (label, v) => { await settings(p); await p.getByLabel(`${label} of the moving characters percent`).fill(v); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); await p.waitForTimeout(500) }
    ok(await p.locator('.drift').count() === 4 && await p.locator('.drift').evaluateAll(l => l.every(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(Boolean))), 'four windows with something in them')
    const a = await pic(); await p.waitForTimeout(400); ok(await pic() !== a, 'moves')
    await set('Speed', '0'); const b = await pic(); await p.waitForTimeout(400); ok(await pic() === b, 'speed 0 stands still')
    await settings(p); await p.click('.bp-dialog >> text=Clouds'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); ok(await pic() !== b, 'clouds are drawn, also while it stands still')
    const k = await pic(); await settings(p); await p.click('.bp-dialog >> text=K curves'); await p.keyboard.press('Escape'); await p.waitForTimeout(500); ok(![b, k].includes(await pic()), 'so are the K curves')
    await set('Speed', '300'); await set('Strength', '150')
    await p.reload({ waitUntil: 'networkidle' }); const s = await p.evaluate(() => JSON.parse(localStorage.getItem('sd.ui.v2')).themes.blueprint); ok(s.art === 'curves' && s.speed === 300 && s.texture === 150, `remembered: ${JSON.stringify(s)}`)
    await p.emulateMedia({ reducedMotion: 'reduce' }); await p.waitForTimeout(300); const c = await pic(); await p.waitForTimeout(400); ok(await pic() === c, 'less motion asked for: stands still')
  },
  async sidebar(p, ok) {
    const edge = p.getByRole('separator', { name: 'Resize sidebar' }), wide = async () => (await p.locator('.bp-side').boundingBox()).width / rem
    const rem = await p.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)), saved = () => p.evaluate(() => { const { navOpen, navWidth } = JSON.parse(localStorage.getItem('sd.ui.v2')).themes.blueprint; return `${navOpen} ${navWidth}` })
    const at = () => p.evaluate(() => ({ icons: [...document.querySelectorAll('.bp-side .bp-ic svg')].map(e => { const r = e.getBoundingClientRect(); return Math.round(r.left + r.width / 2) }), nav: document.querySelector('.bp-nav').getBoundingClientRect().top, seen: +getComputedStyle(document.querySelector('.bp-name')).opacity }))
    const near = (a, b) => Math.abs(a - b) < 0.15, sized = async w => { await p.waitForTimeout(500); const got = await wide(); ok(near(got, w), `is ${got.toFixed(2)}rem, should be ${w}`) }
    const hold = async () => { const b = await edge.boundingBox(); await p.mouse.move(b.x + b.width / 2, 400); await p.mouse.down(); return b.x + b.width / 2 }
    await sized(17); await edge.focus(); for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowRight'); await sized(19.5); const first = await at()
    // All the way in, step by step: icons stay, and neither the pages nor the names jump.
    let x = await hold(), last = first
    for (let w = 19.5; w >= 6; w -= 0.25) {
      await p.mouse.move(x + (w - 19.5) * rem, 400); const now = await at()
      ok(now.icons.every((v, i) => Math.abs(v - first.icons[i]) <= 1), `icons moved at ${w}rem: ${now.icons}`); ok(Math.abs(now.nav - first.nav) < 0.5, `pages move ${now.nav - first.nav}px at ${w}rem`); ok(Math.abs(now.seen - last.seen) < 0.12, `names jump at ${w}rem`)
      last = now
    }
    ok(last.seen === 0, 'no names left'); await p.mouse.up(); await sized(6.2); ok(await saved() === 'false 19.5', `folds, and keeps its width: ${await saved()}`)
    await p.getByRole('button', { name: 'Planner', exact: true }).hover(); await p.waitForTimeout(600); ok(await p.locator('.bp-tip').textContent() === 'Planner', 'name on hover')
    x = await hold(); await p.mouse.move(x + 9 * rem, 400, { steps: 6 }); ok((await at()).seen === 1 && await p.locator('.bp-name').first().isVisible(), 'names come back while pulling it out'); await p.mouse.up(); await sized(15.2)
    x = await hold(); await p.mouse.move(x - 3 * rem, 400, { steps: 4 }); await p.mouse.up(); await sized(14)
    const fit = await p.evaluate(() => [...document.querySelectorAll('.bp-name')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.textContent)); ok(fit.every(n => n === 'Assignments'), `cut at the slimmest: ${fit}`)
    await p.reload({ waitUntil: 'networkidle' }); await sized(14); ok(await saved() === 'true 14', 'remembered')
    const late = await p.evaluate(() => { document.querySelector('.bp-fold').click(); return new Promise(r => requestAnimationFrame(() => { const s = getComputedStyle(document.querySelector('.shut .bp-name')); r(`${s.transitionProperty} ${s.transitionDelay}`) })) }); ok(late === 'visibility 0.32s', `names are hidden only once they have faded: ${late}`); await sized(6.2); ok(!await p.locator('.bp-name').first().isVisible(), 'and are gone after'); await p.getByRole('button', { name: 'Expand sidebar' }).click(); await sized(14)
    const turn = () => p.locator('.bp-fold svg').evaluate(e => getComputedStyle(e).rotate); ok(await turn() === 'none', 'the arrow points left while it is open'); await p.click('.bp-fold'); await sized(6.2); ok(await turn() === '180deg', 'and right once it is folded'); await p.click('.bp-fold'); await sized(14)
    await edge.focus(); await p.keyboard.press('ArrowRight'); await sized(15); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await sized(6.2); ok(await edge.getAttribute('aria-valuetext') === 'Icons only', 'says icons only')
    await p.keyboard.press('ArrowRight'); await sized(14); const b = await edge.boundingBox(); await p.mouse.dblclick(b.x + 4, 400); await sized(17)
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sideways')
    await p.setViewportSize({ width: 900, height: 1100 }); ok(!await edge.isVisible(), 'no edge on a tablet'); await p.setViewportSize({ width: 390, height: 844 }); ok(!await edge.isVisible() && await p.locator('.bp-name:visible').count() === 4, 'nor on a phone')
    for (const bad of ['"x"', '3', '900', '20', 'null']) { await p.evaluate(v => localStorage.setItem('sd.ui.v2', `{"theme":"blueprint","themes":{"blueprint":{"navWidth":${v}}}}`), bad); await p.setViewportSize({ width: 1707, height: 903 }); await p.reload({ waitUntil: 'networkidle' }); await sized(17) }
  },
  async accent(p, ok) {
    const root = () => p.evaluate(() => { const r = document.documentElement, s = getComputedStyle(r); return { accent: s.getPropertyValue('--accent').trim(), id: r.dataset.accent } }), saved = () => p.evaluate(() => { const b = JSON.parse(localStorage.getItem('sd.ui.v2') ?? '{}').themes?.blueprint; return `${b?.accent} ${b?.recentAccents}` })
    const box = p.locator('.bp-dialog'), dot = box.getByRole('button', { name: 'Your own color' }), ap = box.locator('.ap'), hex = ap.getByLabel('Hex color'), sq = ap.locator('.ap-sq'), recent = box.locator('.bp-recent button')
    const pick = async () => { await dot.click(); await p.locator('.bp-pick:popover-open .ap').waitFor(); await p.waitForTimeout(60) }, shown = () => p.locator('.bp-pick:popover-open').isVisible(), focus = () => p.evaluate(() => document.activeElement.ariaLabel), type = async c => { await hex.fill(c); await p.waitForTimeout(40) }, own = async c => { await pick(); await type(c); await hex.press('Enter'); await p.waitForTimeout(60) }
    await settings(p); await p.waitForTimeout(300)
    await pick(); ok(await shown() && await focus() === 'Saturation and brightness' && (await root()).id === 'blue' && /^#4/.test(await hex.inputValue()), `opens on the accent there is, and changes nothing: ${await hex.inputValue()} ${await focus()}`)
    // By mouse: the page follows, and letting go outside is fine.
    let b = await sq.boundingBox(); await p.mouse.move(b.x + 10, b.y + 10); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 5 }); const mid = await root(); await p.mouse.move(b.x + b.width + 200, b.y - 200, { steps: 5 }); await p.mouse.up()
    ok(mid.id === 'custom' && await ap.locator('.ap-thumb').getAttribute('aria-valuetext') === 'Saturation 100%, brightness 100%' && (await saved()).endsWith(' ') && await shown(), `square: ${JSON.stringify(mid)} ${await saved()}`)
    b = await ap.getByLabel('Hue').boundingBox(); await p.mouse.click(b.x + b.width / 3, b.y + b.height / 2); const [r, g] = (await hex.inputValue()).match(/[0-9a-f]{2}/g).map(x => parseInt(x, 16)); ok(g === 255 && r < 40, `hue: ${await hex.inputValue()}`)
    await p.keyboard.press('Escape'); await p.waitForTimeout(80); ok((await root()).id === 'blue' && !await shown() && await box.isVisible() && await focus() === 'Your own color' && await saved() === 'blue ', `Esc: the old accent, nothing remembered, Settings still open: ${await saved()}`)
    // Esc is the picker's wherever the focus is: after a click on its edge, and on the dot itself.
    for (const away of [async () => { const e = await p.locator('#bp-pick').boundingBox(); await p.mouse.click(e.x + 3, e.y + e.height / 2) }, () => dot.focus()]) { await pick(); await type('#0f766e'); await away(); await p.keyboard.press('Escape'); await p.waitForTimeout(80); ok(await box.isVisible() && !await shown() && await saved() === 'blue ', `Esc from outside its controls: ${await saved()}`) }
    await dot.focus()
    // By keyboard alone.
    await p.keyboard.press('Enter'); await p.waitForTimeout(250); const was = await hex.inputValue(); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('Shift+ArrowDown'); const now = await hex.inputValue(); ok(now !== was && (await root()).id === 'custom', 'arrow keys on the square')
    await p.keyboard.press('Tab'); await p.keyboard.press('ArrowRight'); ok(await focus() === 'Hue' && await hex.inputValue() !== now, 'arrow keys on the hue')
    await p.keyboard.press('Tab'); await p.keyboard.type('22C55E'); await p.waitForTimeout(40); ok((await root()).accent === '#22c55e' && await saved() === '#22c55e ', `typed: ${await saved()}`)
    await p.keyboard.press('Enter'); await p.waitForTimeout(80); ok(!await shown() && await saved() === '#22c55e #22c55e' && await focus() === 'Your own color', `Enter keeps it: ${await saved()}`)
    await pick(); await type('nope'); await hex.press('Enter'); ok(await shown() && (await root()).accent === '#22c55e', 'nonsense changes nothing'); await ap.getByRole('button', { name: 'Done' }).click(); await p.waitForTimeout(80); ok(!await shown() && await saved() === '#22c55e #22c55e', 'Done without a change')
    for (const c of ['#7dd3fc', '#e11d48', '#22c55e', '#fde047', '#a5f', '#334155']) await own(c)
    ok(await saved() === '#334155 #334155,#aa55ff,#fde047,#22c55e,#e11d48', `newest first, five, no repeats: ${await saved()}`)
    await recent.nth(2).click(); ok(await saved() === '#fde047 #334155,#aa55ff,#fde047,#22c55e,#e11d48' && await recent.nth(2).getAttribute('aria-pressed') === 'true', 'one click brings one back, and the row stays as it is')
    await pick(); await type('#010203'); await box.getByRole('button', { name: 'Orange', exact: true }).click(); ok((await root()).id === 'orange' && (await root()).accent.includes('display-p3') && !await shown() && !(await saved()).includes('#010203'), 'one of the four: picker shut, the try forgotten')
    // It pops out beside the dot, over Settings, whole on the screen; a click elsewhere keeps the colour and leaves Settings open.
    await pick(); await type('#0f766e'); await p.waitForTimeout(300); const at = await p.evaluate(() => { const r = e => { const b = document.querySelector(e).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom } }; return { pop: r('#bp-pick'), dot: r('.dotpick'), scroll: document.querySelector('.pop-body').scrollTop, w: innerWidth, h: innerHeight } })
    ok(at.pop.l >= 0 && at.pop.t >= 0 && at.pop.r <= at.w && at.pop.b <= at.h && at.pop.t - at.dot.b >= 0 && at.pop.t - at.dot.b < 12 && at.scroll === 0, `pops out under the dot: ${JSON.stringify(at)}`)
    await p.mouse.click(20, 500); await p.waitForTimeout(400); ok(!await shown() && await box.isVisible() && (await saved()).startsWith('#0f766e #0f766e,'), `a click outside: ${await saved()}`)
    await pick(); await dot.click(); await p.waitForTimeout(200); ok(!await shown(), 'the dot closes it again'); await pick(); await type('#123456'); await box.getByRole('button', { name: 'Close' }).click(); await p.waitForTimeout(500); ok(!await box.isVisible() && (await saved()).startsWith('#123456 #123456,#0f766e,'), `Settings closed first: ${await saved()}`)
    await p.reload({ waitUntil: 'networkidle' }); ok((await root()).id === 'custom' && (await saved()).split(',').length === 5, 'there after a reload')
    for (const bad of ['"accent":"#12"', '"accent":7,"recentAccents":"x"', '"accent":"url(x)","recentAccents":[1,null,"#zzzzzz"]']) { await p.evaluate(v => localStorage.setItem('sd.ui.v2', `{"theme":"blueprint","themes":{"blueprint":{${v}}}}`), bad); await p.reload({ waitUntil: 'networkidle' }); ok((await root()).id === 'blue' && await p.locator('.bp-recent').count() === 0, `damaged: ${bad}`) }
  },
  /** An email dragged in is named by what it needs. Ticked, the email is dealt with; its own list keeps its order. Also: what a name in the agenda says about its course. */
  async mail(p, ok) {
    const left = sel => p.locator(sel).evaluateAll(l => l.filter(e => e.offsetHeight > 2).length) /* the checks' clock is slow to clear away a row that has closed */, gone = () => p.waitForFunction(() => ![...document.querySelectorAll('.agenda-panel .ag')].some(e => e.offsetHeight > 2 && e.textContent.includes('Send Priya')))
    const wait = () => p.waitForTimeout(600), mails = () => p.locator('.em-list li').evaluateAll(l => l.filter(e => e.offsetHeight > 2).map(e => e.querySelector('.em-from')?.textContent).filter(Boolean)), was = await mails(), rows = p.locator('.agenda-panel .ag'), called = 'Send Priya the lab data'
    ok((await rows.filter({ hasText: 'Lab report' }).locator('.tx-of').textContent()) === 'Physics', 'an assignment names its course'); ok((await rows.filter({ hasText: 'Midterm' }).locator('.tx-of').textContent()) === 'Calculus', 'so does an exam')
    await p.locator('.em-list .ri').nth(2).dragTo(rows.first(), { targetPosition: { x: 80, y: 3 } }); await wait()
    ok(was[2] === 'Priya Nair' && (await names(p))[0] === called && (await mails()).join() === was.join(), `named by what it needs, on top, the email stays: ${await names(p)}`)
    const reply = rows.first(); ok((await reply.locator('.tx-of').textContent()).startsWith('Can you send') && /^Email \d+d$/.test(await reply.locator('.ag-from').textContent()), 'with its subject, and by when')
    ok(await p.evaluate(() => document.documentElement.dataset.plan === undefined), 'the drop hint is gone')
    await p.locator('.em-list .ri').nth(0).dragTo(p.locator('.em-list .ri').nth(1), { targetPosition: { x: 80, y: 40 } }); await wait(); ok((await mails())[1] === was[0] && !(await names(p)).includes(`Reply to ${was[0]}`), 'moving one in its own list still works')
    await p.reload({ waitUntil: 'networkidle' }); ok((await names(p))[0] === called, 'there after a reload')
    await p.getByRole('button', { name: 'Planner', exact: true }).click(); await wait(); ok((await p.locator('.pl-zone:not(.later) .t1').allTextContents()).includes(called), 'in the Planner too'); await p.getByRole('button', { name: 'Home', exact: true }).click(); await wait()
    await rows.first().locator('.cb-box').click(); await gone(); await wait(); ok(!(await mails()).includes(was[2]) && await left('.agenda-panel .ag') === 4, `ticked: the email is dealt with: ${await mails()} | ${await names(p)}`)
    // Folded into Done in both places, and restored from either one it is back in both.
    const back = called
    for (const panel of ['.email-panel', '.agenda-panel']) {
      const head = p.locator(`${panel} .done-head`); ok(/1/.test(await head.textContent()) && await head.getAttribute('aria-expanded') === 'false', `${panel}: one done, folded`)
      await head.click(); await wait(); await p.locator(`${panel} .done-body label`).first().click({ position: { x: 10, y: 10 } }) /* its box: the words open an email */; await p.waitForFunction(b => [...document.querySelectorAll('.agenda-panel .ag .tx')].some(e => e.textContent === b), back); await wait()
      ok((await mails()).includes(was[2]) && (await names(p)).filter(n => n === back).length === 1 && await left('.email-panel .done-body li') === 0, `restored from ${panel}: ${await mails()} | ${await names(p)}`)
      await rows.filter({ hasText: back }).locator('.cb-box').click(); await gone(); await wait()
    }
  },
  /** Settings opens on Profile; its close button is centred to the pixel, and a tooltip lies over what it explains. */
  async close(p, ok) {
    await p.click('.bp-me'); await p.waitForTimeout(250); await p.click('.bp-profile >> text=All settings'); await p.waitForTimeout(400)
    ok(await p.locator('.pop-nav .on').textContent() === 'Profile' && (await p.locator('.pop-nav .nav-label').allTextContents()).slice(-2).join() === 'Appearance,About', 'Profile first, Appearance before About')
    const g = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), d = r('.bp-dialog'), c = r('.bp-close'), i = r('.bp-close svg'); return [c.top - d.top, d.right - c.right, c.width, c.height, i.left - c.left, c.right - i.right, i.top - c.top, c.bottom - i.bottom, d.top, d.right].map(n => Math.round(n * 100) / 100) })
    ok(g[0] === g[1] && g[2] === g[3] && g[4] === g[5] && g[4] === g[6] && g[6] === g[7] && g.every(Number.isInteger), `even, on whole pixels: ${g}`)
    await p.click('.bp-close'); await p.waitForTimeout(300); await p.click('.cm-btn'); await p.waitForTimeout(250); await p.locator('.cm-line').first().hover(); await p.waitForTimeout(700)
    ok(await p.locator('.bp-tip').evaluate(t => { t.style.pointerEvents = 'auto'; const r = t.getBoundingClientRect(); return t.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }), 'the tooltip is on top of the menu')
  },
  /** Your own colour and name for a calendar: on its events, in the list, and never on the calendar itself. */
  async looks(p, ok) {
    const list = p.locator('#bp-calendars'), pop = p.locator('.bp-pick:popover-open'), saved = () => p.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('sd.ui.v2')).calendarLooks)), row = n => list.locator('.cm-row', { hasText: n })
    const corner = () => p.locator('.wev.evt', { hasText: 'Gym' }).first().evaluate(e => getComputedStyle(e).getPropertyValue('--cc').trim()), wait = () => p.waitForTimeout(250)
    await p.click('.cm-btn'); await wait(); const shown = await p.locator('.wev.evt').count(); ok(await corner() === '#34d399' && await list.locator('.cdot').count() === 0 && await list.locator('.cm-line').count() === 4, 'lines instead of dots')
    await row('Fitness').click({ button: 'right' }); await wait(); ok(await pop.count() === 1 && await list.isVisible() && await p.locator('.wev.evt').count() === shown, 'right-click opens it, the list stays, nothing is hidden')
    const at = await pop.boundingBox(); ok(at.x >= 0 && at.y >= 0 && at.x + at.width <= 1707 && at.y + at.height <= 903, `on the screen: ${JSON.stringify(at)}`)
    await pop.getByLabel('Hex color').fill('#ff00aa'); await pop.getByLabel('Calendar name').fill('Gym time'); await wait(); ok(await corner() === '#ff00aa' && await row('Gym time').count() === 1, 'follows while you pick and type')
    await p.keyboard.press('Escape'); await wait(); ok(await p.evaluate(() => document.activeElement.ariaLabel) === 'Color and name of Fitness', 'the focus goes back to its line'); ok(await corner() === '#34d399' && await row('Fitness').count() === 1 && await list.isVisible() && await pop.count() === 0 && await saved() === '{}', `Esc undoes it, the list stays: ${await saved()}`)
    await list.getByRole('button', { name: 'Color and name of Fitness' }).click(); await wait(); await pop.getByLabel('Hex color').fill('#ff00aa'); await pop.getByLabel('Calendar name').fill('Gym time'); await p.keyboard.press('Enter'); await wait()
    ok(await pop.count() === 0 && await saved() === '{"cal-fitness":{"color":"#ff00aa","name":"Gym time"}}', `kept: ${await saved()}`)
    await p.reload({ waitUntil: 'networkidle' }); ok(await corner() === '#ff00aa' && !(await p.evaluate(() => localStorage.getItem('sd.mutations.v1') ?? '')).includes('Gym time'), 'there after a reload, and not a change to the calendar')
    await p.locator('.wev.evt', { hasText: 'Gym' }).first().click(); await wait(); ok((await p.locator('.cp-calbtn').textContent()).includes('Gym time'), 'the event names it too'); await p.keyboard.press('Escape'); await wait()
    await p.click('.cm-btn'); await wait(); await row('Gym time').click({ button: 'right' }); await wait(); await pop.getByText('Back to Fitness').click(); await wait(); ok(await corner() === '#34d399' && await row('Fitness').count() === 1 && await saved() === '{}', 'and back')
    await row('Fitness').click(); await wait(); ok(await p.locator('.wev.evt', { hasText: 'Gym' }).count() === 0, 'a plain click still hides it')
    for (const bad of ['7', '[]', '{"cal-fitness":7,"cal-clubs":{"name":" ","color":"red"},"x":null}']) { await p.evaluate(v => localStorage.setItem('sd.ui.v2', `{"theme":"blueprint","calendarLooks":${v}}`), bad); await p.reload({ waitUntil: 'networkidle' }); ok(await corner() === '#34d399' && await saved() === '{}', `damaged: ${bad}`) }
  },
  /** What a reload paints before the app has run: the saved theme's plain ground, never Atrium's backdrop. */
  async first(p, ok) {
    await p.route('**/*.js', r => r.abort())
    for (const [saved, ground] of [[null, 'rgb(10, 10, 10)'], ['{"theme":"blueprint","themes":{"blueprint":{"mode":"dark"}}}', 'rgb(10, 10, 10)'], ['{"theme":"blueprint","themes":{"blueprint":{"mode":"light"}}}', 'rgb(249, 249, 249)'], ['{"theme":"atrium"}', 'rgb(10, 10, 10)'], ['{damaged', 'rgb(10, 10, 10)']]) {
      await p.evaluate(v => (v ? localStorage.setItem('sd.ui.v2', v) : localStorage.removeItem('sd.ui.v2')), saved); await p.reload({ waitUntil: 'load' })
      const got = await p.evaluate(() => [getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body, '::before').display, document.querySelector('#root').childElementCount].join()); ok(got === `${ground},none,0`, `${saved}: ${got}`)
    }
  },
  /** Settings, Classes: added, renamed, joined and removed, by mouse and keyboard, with the focus kept. */
  async classes(p, ok) {
    await p.click('.bp-me'); await p.waitForTimeout(250); await p.click('.bp-profile >> text=All settings'); await p.click('.pop-nav >> text=Classes')
    const cls = p.locator('.cls'), list = () => cls.locator('.cls-name').allTextContents(), field = cls.getByLabel('New class'), said = () => cls.locator('.cls-said').textContent()
    const focused = () => p.evaluate(() => document.activeElement.getAttribute('aria-label')), rename = n => cls.getByRole('button', { name: `Rename ${n}`, exact: true }), wait = () => p.waitForTimeout(350)
    await cls.waitFor(); await wait(); ok((await list()).join() === 'Calculus,Design,Physics,Writing', `the classes of your work: ${await list()}`)
    ok((await cls.locator('.cls-row', { hasText: 'Physics' }).locator('.t2').textContent()) === '1 assignment, 2 exams' && await cls.getByRole('button', { name: /^Remove / }).count() === 0, 'counted, and none of them removable')
    await field.fill('  Art history '); await p.keyboard.press('Enter'); await wait()
    ok((await list())[0] === 'Art history' && await focused() === 'New class' && await field.inputValue() === '', `added: ${await list()}, ${await focused()}`)
    await field.fill('art History'); await cls.getByRole('button', { name: 'Add class' }).click(); await wait(); ok((await list()).length === 5 && (await said()).includes('already have “Art history”'), `not twice: ${await said()}`)
    await rename('Art history').click(); await p.keyboard.type('Zoology'); await p.keyboard.press('Enter'); await wait(); ok((await list()).at(-1) === 'Zoology' && await focused() === 'Rename Zoology', `renamed: ${await list()}, ${await focused()}`)
    await cls.locator('.cls-name', { hasText: 'Zoology' }).click(); await p.keyboard.type('Nope'); await p.keyboard.press('Escape'); await wait(); ok((await list()).at(-1) === 'Zoology' && await focused() === 'Rename Zoology' && await p.locator('.bp-dialog[open]').count() === 1, 'Esc keeps the name and Settings')
    await rename('Writing').click(); await p.keyboard.type('physics'); await p.keyboard.press('Enter'); await wait(); ok((await cls.locator('.cls-ask').textContent()).includes('“Physics” is already a class') && await p.evaluate(() => document.activeElement.textContent) === 'Cancel', 'joining asks first')
    await p.keyboard.press('Escape'); await wait(); ok((await list()).includes('Writing') && await focused() === 'Rename Writing' && await p.locator('.bp-dialog[open]').count() === 1, 'and can be called off')
    await rename('Writing').click(); await p.keyboard.type('Physics'); await p.keyboard.press('Enter'); await cls.getByRole('button', { name: 'Make one' }).click(); await wait()
    ok(!(await list()).includes('Writing') && (await cls.locator('.cls-row', { hasText: 'Physics' }).locator('.t2').textContent()) === '3 assignments, 2 exams' && await focused() === 'Rename Physics', `joined: ${await list()}, ${await focused()}`)
    await cls.getByRole('button', { name: 'Remove Zoology' }).click(); await wait(); ok(!(await list()).includes('Zoology') && (await focused()).startsWith('Rename '), `removed: ${await list()}, ${await focused()}`)
    for (let i = 0; i < 26; i++) { await field.fill(`Seminar ${String(i).padStart(2, '0')} in a subject with a very long name that has to wrap somewhere`); await p.keyboard.press('Enter') }
    await wait(); const [d, body] = await Promise.all([p.locator('.bp-dialog').boundingBox(), p.locator('.bp-dialog .pop-body').evaluate(e => [e.scrollHeight > e.clientHeight + 100, e.scrollWidth <= e.clientWidth])])
    ok(d.height <= 903 && body[0] && body[1], `thirty classes scroll in the dialog: ${d.height}, ${body}`)
    await p.keyboard.press('Escape'); await p.reload({ waitUntil: 'networkidle' }); ok(await p.locator('.assignments .t2', { hasText: 'Writing' }).count() === 0 && await p.locator('.assignments .t2', { hasText: 'Physics' }).count() === 3, 'the lists follow, also after a reload')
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
const settings = async p => { await p.click('.bp-me'); await p.waitForTimeout(250) /* it moves while it fades in */; await p.click('.bp-profile >> text=All settings'); await p.click('.pop-nav >> text=Appearance'); await p.locator('.pop-body >> text=Pane places').waitFor(); await p.waitForTimeout(250) }
const names = p => p.locator('.ag .tx').allTextContents()
let failed = 0
await Promise.all(Object.entries(CHECKS).filter(([name]) => !only || name === only).map(async ([name, run]) => {
  const p = await (await browser.newContext({ viewport: { width: 1707, height: 903 } })).newPage(), wrong = []; p.setDefaultTimeout(8000)
  p.on('pageerror', e => wrong.push(e.message)); await p.clock.install({ time: new Date('2026-11-04T10:30:00') })
  await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await p.waitForTimeout(600)
  try { await run(p, (is, what) => { if (!is) wrong.push(what) }) } catch (e) { wrong.push(`${e.message.split('\n').slice(0, 3).join(' ')} at line ${e.stack.match(/agenda-check\.mjs:(\d+)/g)?.map(x => x.split(':')[1])}`) }
  console.log(wrong.length ? `FAIL ${name}: ${wrong.join(' | ')}` : `ok   ${name}`); if (wrong.length) failed++
}))
await browser.close(); await server.close()
process.exit(failed ? 1 : 0)
