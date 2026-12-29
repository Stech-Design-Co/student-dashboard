// Uses Planner, Assignments and Emails like a person would, in all three themes, and takes pictures of every state.
// npm run pages:check [outDir] [name pattern]   (default outDir: web/.shots, not committed; REPEAT=10 to catch what fails now and then)
import { chromium } from 'playwright-core'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.resolve(process.argv[2] ?? path.join(web, '.shots')), only = process.argv[3] ?? ''
mkdirSync(out, { recursive: true })
const dist = mkdtempSync(path.join(tmpdir(), 'pages-'))
process.env.VITE_DATA_SOURCE = 'mock'
await build({ root: web, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } })
const server = await preview({ root: web, build: { outDir: dist }, preview: { port: 0, host: '127.0.0.1' } })
const base = server.resolvedUrls.local[0], browser = await chromium.launch({ channel: 'msedge' })
const NOW = new Date('2026-11-04T10:30:00')
const NAMES = { assignments: /assignments$/i, emails: /email/i, planner: /planner/i }
const SIZES = { laptop: [1440, 810], full: [1920, 1080], big: [2560, 1440], phone: [390, 844], narrow: [1000, 810] /* the Emails page's lists alone; the wide one is in mail-check */ }

async function open(theme, page, state = '', size = 'laptop') {
  const [width, height] = SIZES[size], light = theme === 'light'
  const ctx = await browser.newContext({ viewport: { width, height } }), p = await ctx.newPage(), errors = []
  p.on('pageerror', e => errors.push(e.message)); p.on('console', m => m.type() === 'error' && errors.push(m.text()))
  p.setDefaultTimeout(6000)
  await p.clock.install({ time: NOW })
  await p.addInitScript(t => { localStorage.setItem('sd.themes', '1'); if (!localStorage.getItem('sd.ui.v2')) localStorage.setItem('sd.ui.v2', JSON.stringify(t)) }, light ? { theme: 'blueprint', themes: { blueprint: { mode: 'light' } } } : { theme })
  const go = async name => { await p.locator('nav[aria-label="Pages"] button, [aria-label="Page"] button').filter({ hasNot: p.locator('nope') }).and(p.getByRole('button', { name: NAMES[name] })).click(); await p.locator(`.${name}-pg`).waitFor() }
  await p.goto(`${base}${state && `?state=${state}`}`)
  if (page) await go(page)
  await p.waitForTimeout(500)
  const text = sel => p.locator(sel).allInnerTexts()
  return { ctx, p, errors, go, text, shot: name => p.screenshot({ path: path.join(out, `${name}.png`) }) }
}
const lists = p => p.evaluate(() => { const f = s => [...document.querySelectorAll(`${s} li[data-ref]`)].map(x => x.dataset.ref); return { today: f('.pl-zone:not(.later)'), later: f('.pl-zone.later'), pick: f('.pg-side') } })
/** Real mouse drag onto the top or bottom half of a row, or the middle of anything else. */
async function drag(p, from, to, part = 0.5) {
  const a = await p.locator(from).boundingBox(), b = await p.locator(to).boundingBox()
  await p.mouse.move(a.x + a.width * 0.4, a.y + 8); await p.mouse.down()
  await p.mouse.move(b.x + b.width * 0.4, b.y + b.height * part - 3, { steps: 4 }); await p.mouse.move(b.x + b.width * 0.4, b.y + b.height * part)
  await p.mouse.up()
  // A row that moved to another list fades out of the old one: wait until each is there once, and fail if one stays.
  await p.waitForFunction(() => { const l = [...document.querySelectorAll('.pg li[data-ref]')].map(e => e.dataset.ref); return !document.querySelector('.pg .dragging') && new Set(l).size === l.length }, null, { timeout: 3000 }).catch(() => { throw new Error(`a row stayed behind after dragging ${from} to ${to}`) })
  await p.waitForTimeout(300)
}
const li = ref => `li[data-ref="${ref}"]`

const CHECKS = {
  async planner(theme, ok) {
    const { ctx, p, errors, text, shot } = await open(theme, 'planner')
    ok(String((await lists(p)).today) === 'todo:td-1,assignment:as-1,exam:ex-1,assignment:as-2', `today: ${(await lists(p)).today}`)
    await drag(p, li('todo:td-1'), li('todo:td-1'), 0.9)
    ok(/rolled over from yesterday/i.test((await text(li('todo:td-1')))[0]), 'yesterday’s unfinished is there and says so')
    ok(/4 things, at least 2 h 30/.test((await text('.pg-main .panel-head'))[0]), 'count and rough length')
    await drag(p, li('assignment:as-3'), li('assignment:as-1'), 0.2)
    ok((await lists(p)).today[1] === 'assignment:as-3', `dragged in above: ${(await lists(p)).today}`)
    await drag(p, li('assignment:as-3'), li('assignment:as-2'), 0.8)
    ok((await lists(p)).today.at(-1) === 'assignment:as-3', `dragged to the end: ${(await lists(p)).today}`)
    await drag(p, li('assignment:as-2'), '.pl-zone.later .h'); ok((await lists(p)).later.includes('assignment:as-2'), 'dragged to tomorrow')
    await drag(p, li('assignment:as-2'), '.pg-side .list-scroll'); ok((await lists(p)).pick.includes('assignment:as-2') && !(await lists(p)).later.includes('assignment:as-2'), 'dragged out of the plan')
    await p.getByRole('combobox', { name: 'Rough length of Midterm' }).click(); await p.getByRole('option', { name: '1 h', exact: true }).click(); ok(/2 h 45/.test((await text('.pg-main .panel-head'))[0]), 'length counts')
    await p.locator(`${li('exam:ex-1')} .tk`).click(); await p.waitForTimeout(700)
    ok(!(await lists(p)).today.includes('exam:ex-1') && !(await lists(p)).pick.includes('exam:ex-1'), 'studied: gone from today'); await shot(`planner-used-${theme}`)
    await p.reload(); await p.locator('.greeting').waitFor()
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem('sd.mutations.v1')).length) === 6, 'six changes saved')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async keyboard(theme, ok) {
    const { ctx, p, errors } = await open(theme, 'planner'), active = () => p.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName)
    await p.getByLabel(/^Move Lab report, use/).focus(); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(300)
    ok((await lists(p)).today[0] === 'assignment:as-1' && /^Move Lab report/.test(await active()), `up, focus stays: ${await active()}`)
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.keyboard.press('ArrowDown'); await p.waitForTimeout(300)
    ok((await lists(p)).today.at(-1) === 'assignment:as-1', `down to the end: ${(await lists(p)).today}`)
    await p.getByLabel('Move Reply to advisor email to tomorrow').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(500)
    ok((await lists(p)).later.at(-1) === 'todo:td-1' && /to tomorrow$/.test(await active()), `tomorrow, focus moves on: ${await active()}`)
    await p.getByLabel('Plan Essay draft for today').focus(); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.waitForTimeout(500)
    ok((await lists(p)).today.slice(-2).join() === 'assignment:as-3,assignment:as-4', `two picked in a row: ${(await lists(p)).today}`)
    await p.getByLabel('Resolve Lab report').focus(); await p.keyboard.press('Space'); await p.waitForTimeout(700); ok(!(await lists(p)).today.includes('assignment:as-1'), 'ticked'); ok(/^Resolve /.test(await active()), `focus on the next box: ${await active()}`)
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async clicks(theme, ok) {
    const { ctx, p, errors, go, text } = await open(theme, 'planner'), wait = () => p.waitForTimeout(700)
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('sd.mutations.v1') ?? '[]').map(m => m.type)), twice = async (l, delay) => { const n = (await saved()).length; const b = await l.boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { clickCount: 1 }); await p.waitForTimeout(delay); await p.mouse.down({ clickCount: 2 }); await p.mouse.up({ clickCount: 2 }); await wait(); return (await saved()).length - n }
    ok(await twice(p.locator('.pg-side [data-act="plan"]').first(), 120) === 1, 'a double-click plans one')
    ok(await twice(p.locator('.pl-zone [data-act="tomorrow"]').first(), 200) === 1, 'moves one')
    ok(await twice(p.locator('.pl-zone .tk .tg').first(), 250) === 1, 'ticks one')
    await p.locator('.pl-zone .tk').first().click(); await wait(); const k = (await saved()).length
    await p.keyboard.press('Space'); await wait(); ok((await saved()).length === k, 'Space after a mouse tick ticks nothing')
    const n = (await saved()).length; for (let i = 0; i < 2; i++) { await p.locator('.pl-zone [data-act="tomorrow"]').first().click(); await p.waitForTimeout(550) } ok((await saved()).length === n + 2, 'two clicks in a row all count')
    await p.setViewportSize({ width: 1000, height: 810 }); await go('emails'); await p.waitForTimeout(500); ok(await twice(p.getByLabel('Snooze Send Priya the lab data'), 150) === 0 && await p.getByText('Cancel').count() === 1, 'a double-click on Snooze only opens the choices')
    void text; ok(!errors.length, errors.join()); await ctx.close()
  },
  async agenda(theme, ok) {
    const { ctx, p, errors, go, text } = await open(theme, 'planner'), home = async () => { await p.locator('nav[aria-label="Pages"] button, [aria-label="Page"] button').first().click(); await p.locator('.agenda-panel').waitFor(); await p.waitForTimeout(500) }
    const same = async when => { const plan = await text('.pl-zone:not(.later) .t1'); await home(); const agenda = await text('.agenda-panel .ag .tx'); ok(plan.length > 0 && String(plan) === String(agenda), `${when}: planner ${plan}, agenda ${agenda}`) }
    await same('as it opens'); await go('planner')
    await p.getByLabel('Plan Laundry for today').click(); await p.getByLabel(/^Move Lab report, use/).focus(); await p.keyboard.press('ArrowUp'); await p.waitForTimeout(500); await same('added and moved')
    const n = await p.locator('.ag').count(); await p.locator('.todo .cb-box', { has: p.getByLabel('Laundry', { exact: true }) }).click(); await p.waitForTimeout(900); ok(await p.locator('.ag').count() === n - 1, 'ticked on Home, gone from the agenda')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async type(theme, ok) {
    const { ctx, p, errors, text, shot } = await open(theme, 'planner'), field = p.locator('#plan-task'), n = (await lists(p)).today.length
    const titles = () => text('.pl-zone:not(.later) li .t1'), saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('sd.mutations.v1') ?? '[]').length)
    await field.fill('   '); await field.press('Enter'); ok(await saved() === 0, 'nothing typed, nothing added')
    await field.fill('  Buy graph paper '); await field.press('Enter'); await p.waitForTimeout(400)
    ok((await titles()).at(-1) === 'Buy graph paper' && await field.inputValue() === '' && await field.evaluate(e => e === document.activeElement), `added at the end, ready for the next: ${await titles()}`)
    await field.fill('Call the lab'); await p.locator('.add:has(#plan-task) .gb').click(); await p.waitForTimeout(400)
    ok((await lists(p)).today.length === n + 2 && (await titles()).at(-1) === 'Call the lab', 'the button adds too'); await shot(`planner-typed-${theme}`)
    await p.reload(); await p.locator('.greeting').waitFor(); await p.waitForTimeout(500)
    ok(await p.locator('.todo .cb', { hasText: 'Buy graph paper' }).count() === 1 && /Buy graph paper/.test(String(await text('.agenda-panel'))), 'kept, and in Home’s to-dos and agenda')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async crowd(theme, ok) {
    const { ctx, p, errors, text, shot } = await open(theme, '', 'busy', 'full'), rest = p.locator('.wev.rest'), crowd = p.locator('.wev.crowd')
    ok(await rest.count() === 1 && await crowd.count() >= 1, `one count: ${await rest.count()}, ${await crowd.count()} shown`)
    const all = await crowd.count() + Number((await text('.wev.rest'))[0]); const w = (await crowd.first().boundingBox()).width; ok(w > 45, `readable: ${w}px`); await shot(`crowd-${theme}`)
    // A new event inside the crowd opens its pop-up, so it has to be one that shows.
    const col = await p.locator('.col.today').boundingBox(), r = await rest.boundingBox(), n = Number((await text('.wev.rest'))[0])
    await p.mouse.dblclick(col.x + col.width - 2, r.y + r.height / 2); await p.waitForTimeout(700)
    ok(await p.locator('.cp').count() === 1 && await p.locator('.wev.crowd[data-sel]').count() === 1, 'a new event in the crowd shows and opens')
    await p.keyboard.press('Escape'); await p.waitForTimeout(400); await p.mouse.click(700, 4); await p.waitForTimeout(400)
    ok(Number((await text('.wev.rest'))[0]) === n + 1, 'and is counted afterwards')
    await p.locator('.wev.rest').focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(700)
    ok(await p.locator('.mini').count() === 1 && !await rest.count() && await p.locator('.wev[title*="Overlap"]').count() === 3 && await p.locator('.wev').count() >= all + 1, 'the count opens that day, with every event'); ok(await p.evaluate(() => document.activeElement.ariaLabel) === 'Day', 'keyboard focus goes to the Day button'); await shot(`crowd-day-${theme}`)
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async nextday(theme, ok) {
    const { ctx, p, go, text } = await open(theme, 'planner')
    await p.getByLabel('Plan Laundry for today').click(); await p.waitForTimeout(300)
    // The sample plan is made fresh each day, so only what I did myself can be left over.
    await p.clock.setSystemTime(new Date('2026-11-06T09:00:00')); await p.reload(); await go('planner')
    ok(/rolled over from wednesday/i.test((await text(li('todo:td-3')))[0]), 'two days later it is still there'); ok(!/late|overdue|missed/i.test((await text('.pg-main'))[0]), 'without scolding')
    await ctx.close()
  },
  async assignments(theme, ok) {
    const { ctx, p, errors, go, text } = await open(theme, 'assignments', 'heavy'), rows = () => p.locator('.pg li.row').count()
    const openCount = await rows(); ok(openCount > 25, `${openCount} open`)
    await p.getByRole('button', { name: 'All', exact: true }).click(); await p.waitForTimeout(500); ok(await rows() === 80, `all: ${await rows()}`)
    await p.getByRole('button', { name: 'By class' }).click(); await p.waitForTimeout(500); ok((await text('.pg-group > .h')).length === 5, 'five classes')
    await p.locator('.pg-chips .act').first().click(); await p.waitForTimeout(500); ok(await rows() === 16, `one class: ${await rows()}`)
    await p.getByLabel('Search assignments').fill('review 3'); await p.waitForTimeout(500); ok(await rows() === 1, `search: ${await rows()}`)
    await p.getByLabel('Search assignments').fill('zzz'); await p.waitForTimeout(500); await p.getByText('Show all').click(); await p.waitForTimeout(500); ok(await rows() === 80, 'Show all')
    await p.getByRole('button', { name: 'Open', exact: true }).click(); await p.waitForTimeout(500)
    const plan = p.locator('.act[data-act="plan"][aria-pressed="false"]').first(), name = (await plan.getAttribute('aria-label')).match(/^Plan (.*) for today/)[1]
    await plan.click(); await p.locator('.pg li.row').filter({ hasNotText: name }).first().locator('.tk').click(); // another one: ticked, the planned one would leave today await p.waitForTimeout(1000); ok(await rows() === openCount - 1, 'ticked one off')
    await go('planner'); ok((await text('.pl-zone:not(.later)'))[0].includes(name), `${name} is in today`)
    await p.reload(); await go('assignments'); ok(await p.getByRole('button', { name: 'By class' }).getAttribute('aria-pressed') === 'true', 'remembers by class')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  /** Asking for drafts, which only sample data answers. Your own words are never lost to one, wherever you are when it comes. */
  async drafts(theme, ok) {
    const { ctx, p, errors, shot } = await open(theme, 'emails'), field = p.locator('.ds-reply textarea'), pick = async t => { await p.locator('.em-open', { hasText: t }).click(); await p.waitForTimeout(400) }, press = n => p.getByRole('button', { name: n, exact: true }).click(), said = () => p.locator('.ds-reply').innerText()
    const comes = () => p.locator('.ds-reply .mc-writing').waitFor({ state: 'detached', timeout: 9000 })
    await field.fill('My own words. And more of them.'); await press('Shorter'); await p.locator('.ds-reply .mc-writing').waitFor(); await pick('RSVP'); await pick('Send Priya'); await p.waitForTimeout(300)
    ok(await field.count() === 0 && /is writing/.test(await said()), 'back while it is written: it says so, and there is nothing to type over'); await shot(`emails-writing-${theme}`)
    await comes(); ok(await field.inputValue() !== 'My own words. And more of them.' && /back to the one before/i.test(await said()), 'the new one, and the way back')
    await press('back to the one before'); ok(await field.inputValue() === 'My own words. And more of them.', 'your words are back')
    await press('More formal'); await pick('RSVP'); await p.waitForTimeout(5200); await pick('Send Priya'); await p.waitForTimeout(400)
    ok(/back to the one before/i.test(await said()), 'came while you were elsewhere: the way back is still offered'); await press('back to the one before'); ok(await field.inputValue() === 'My own words. And more of them.', 'and works')
    await pick('RSVP'); await p.getByLabel('What should it say?').fill('Yes, please'); await p.keyboard.press('Enter'); await comes(); await p.waitForTimeout(200); ok(/internship fair/.test(await field.inputValue()), 'a first draft'); ok(await p.evaluate(() => document.activeElement.matches('textarea')), 'with the focus in it')
    ok(!errors.length, errors.join()); await ctx.close()
  },
  async emails(theme, ok) {
    const { ctx, p, errors, go, text, shot } = await open(theme, 'emails', '', 'narrow'), needs = () => p.locator('.pg-main .list-scroll > ul > li').evaluateAll(l => l.filter(e => e.offsetHeight > 2).map(e => e.querySelector('.t1').innerText)) /* not a row that has closed but isn't cleared away yet */
    ok((await needs())[0] === 'Send Priya the lab data' && (await needs()).length === 4, `needs: ${await needs()}`)
    await p.getByLabel('Snooze Send Priya the lab data').click(); await p.waitForTimeout(200); await shot(`emails-snooze-${theme}`)
    ok(!(await p.getByText('Next week', { exact: true }).count()), 'no snooze past the deadline')
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await p.evaluate(() => document.activeElement.getAttribute('aria-label')) === 'Snooze Send Priya the lab data', 'Esc backs out, focus returns')
    await p.getByLabel('Snooze Send Priya the lab data').click(); await p.getByText('Tomorrow', { exact: true }).click(); await p.waitForTimeout(500)
    ok((await needs()).length === 3 && /Back tomorrow, 8 AM/.test((await text('.pg-side'))[0]), `snoozed until tomorrow at 8: ${await needs()} / ${await text('.pg-side')}`)
    await p.getByLabel('Make RSVP for the internship fair a to-do').click(); await p.waitForTimeout(500); ok((await needs()).length === 2, 'became a to-do')
    await p.locator('.pg-main .tk input').first().click(); await p.waitForTimeout(700); ok((await needs()).length === 1, 'done') /* the box ticks; the words open the email */
    await p.locator('.pg-main .done-head').click(); await p.waitForTimeout(500); ok(/in your to-dos/.test((await text('.pg-main .done-body'))[0]), 'Resolved says where it went'); await shot(`emails-used-${theme}`)
    await p.locator('nav[aria-label="Pages"] button, [aria-label="Page"] button').first().click(); await p.locator('.email-panel').waitFor(); await p.waitForTimeout(500)
    ok(await p.locator('.em-list li').count() === 3, `Home drops them too: ${await p.locator('.em-list li').count()}`)
    ok(await p.locator('.cb', { hasText: 'RSVP for the internship fair (by Nov 7)' }).count() === 1, 'and has the to-do')
    void go; ok(!errors.length, errors.join()); await ctx.close()
  },
}
/** Nothing may stick out sideways, whatever is in it. */
async function look(theme, page, state, size, ok) {
  const { ctx, p, errors, shot } = await open(theme, page, state, size)
  const wide = await p.evaluate(() => { const out = []; if (document.documentElement.scrollWidth > innerWidth) out.push('the page'); for (const e of document.querySelectorAll('.pg *')) { const b = e.getBoundingClientRect(); if (b.width && !e.closest('.sr-only') && getComputedStyle(e).clipPath !== 'inset(50%)' && (b.right > innerWidth + 1 || (/auto|hidden/.test(getComputedStyle(e).overflowY) && e.scrollWidth > e.clientWidth + 1 && !e.matches('span,input')))) out.push(`${e.tagName}.${e.className}`) } return [...new Set(out)].slice(0, 4) })
  ok(!wide.length, `sticks out: ${wide}`)
  await shot(`${page}-${state || 'sample'}-${size}-${theme}`)
  ok(!errors.length, errors.join()); await ctx.close()
}
const jobs = []
for (const theme of ['blueprint']) for (const n of Object.keys(CHECKS)) jobs.push([`${n}-${theme}`, ok => CHECKS[n](theme, ok)])
for (const page of Object.keys(NAMES)) for (const theme of ['blueprint', 'light'])
  for (const [state, size] of [['', 'laptop'], ['', 'full'], ['', 'big'], ['', 'phone'], ['busy', 'laptop'], ['busy', 'phone'], ['empty', 'laptop'], ['heavy', 'laptop']])
    if (theme !== 'light' || (!state && size === 'laptop')) jobs.push([`look-${page}-${state || 'sample'}-${size}-${theme}`, ok => look(theme, page, state, size, ok)])

const todo = Array.from({ length: Number(process.env.REPEAT ?? 1) }, () => jobs.filter(([n]) => new RegExp(only).test(n))).flat(); let failed = 0, passed = 0
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let j = todo.shift(); j; j = todo.shift()) {
    const bad = []
    try { await j[1]((v, what) => { if (!v) bad.push(what) }) } catch (e) { bad.push(e.message.split('\n').slice(0, 3).join(' ')) }
    if (bad.length) { failed++; console.log(`FAIL ${j[0]}${bad.map(b => `\n     ${b}`).join('')}`) } else passed++
  }
}))
console.log(`${passed} ok, ${failed} failed`)
await browser.close(); await server.close(); rmSync(dist, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
