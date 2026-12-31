// Repeating events and calendars of your own, against the real API and a real browser. Everyone is made up and everything runs in a temporary folder.
// npm run series:check [outDir]   Pictures land in web/.shots/series-*.png. Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
import { chromium } from 'playwright-core'
import { execFile, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), root = path.resolve(web, '..')
const python = process.env.PYTHON ?? ['.venv/Scripts/python.exe', '.venv/bin/python'].map(p => path.join(root, 'api', p)).find(existsSync) ?? 'python'
const out = path.resolve(process.argv[2] ?? path.join(web, '.shots')), tmp = mkdtempSync(path.join(tmpdir(), 'series-')), app = path.join(tmp, 'app')
mkdirSync(out, { recursive: true })
process.env.VITE_DATA_SOURCE = 'http'
await build({ root: web, logLevel: 'error', build: { outDir: path.join(app, 'web', 'dist'), emptyOutDir: true } })
mkdirSync(path.join(app, 'api'))
for (const f of readdirSync(path.join(root, 'api')).filter(f => f.endsWith('.py'))) cpSync(path.join(root, 'api', f), path.join(app, 'api', f))
cpSync(path.join(root, 'contracts'), path.join(app, 'contracts'), { recursive: true })

const port = await new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
const origin = `http://localhost:${port}`, cwd = path.join(app, 'api')
const env = { ...process.env, DATA_DIR: path.join(tmp, 'data'), DASHBOARD_URL: origin, SMTP_HOST: '', SMTP_FROM: '' }
const server = spawn(python, ['-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', port, '--log-level', 'warning'], { cwd, env, stdio: 'inherit' })
const browser = await chromium.launch({ channel: 'msedge' })
const failures = [], errors = []
const ok = (yes, what) => { if (!yes) { failures.push(what); console.log(`FAIL ${what}`) } }

try {
  for (let i = 0; !await fetch(`${origin}/api/health`).then(r => r.ok, () => false); i++) {
    if (i > 200) throw new Error(`the API did not start (${python})`)
    await new Promise(r => setTimeout(r, 150))
  }
  const ctx = await browser.newContext({ viewport: { width: 1536, height: 864 }, locale: 'en-US' })
  ctx.setDefaultTimeout(8000)
  const p = await ctx.newPage()
  p.on('pageerror', e => errors.push(e.message))
  const wait = (ms = 450) => p.waitForTimeout(ms)
  const button = name => p.getByRole('button', { name, exact: true })
  const field = name => p.getByLabel(name, { exact: true })
  const api = (method, url, body) => p.evaluate(async ([method, url, body]) => {
    const res = await fetch(`/api${url}`, { method, headers: { 'X-Dashboard-User': JSON.parse(localStorage.getItem('sd.who')), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) })
    return res.json()
  }, [method, url, body])
  const snap = async () => { await wait(); return api('GET', '/snapshot') }
  const events = async () => (await snap()).events.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))

  const invite = /\n(http\S+#\S+)/.exec((await promisify(execFile)(python, ['-m', 'login', 'invite'], { cwd, env })).stdout)[1]
  await p.goto(invite)
  await field('Username').fill('alex'); await field('Password').fill('made up for tests only')
  await button('Create account').click(); await p.locator('.cal-title').waitFor(); await wait(800)

  // Monday of the week on screen, and dates from it.
  const now = new Date(), monday = n => new Date(now.getFullYear(), now.getMonth(), now.getDate() - now.getDay() + 1 + n)
  const iso = (d, h, m = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).toISOString()
  const usDate = d => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  const lecture = { id: 'lec', title: 'Physics lecture', startsAt: iso(monday(0), 9, 5), endsAt: iso(monday(0), 9, 55), allDay: false, calendarId: 'cal-personal', notes: null, kind: 'class', source: 'manual' }
  await api('POST', '/mutations', [{ mid: 'seed-1', at: now.toISOString(), type: 'event.add', event: lecture }])
  await p.reload(); await p.locator('.wev.evt').first().waitFor(); await wait()

  const block = n => p.locator('.wev.evt').nth(n)
  const openBlock = async n => { await block(n).click(); await p.locator('.cp').waitFor(); await wait() }
  const close = async () => { await p.keyboard.press('Escape'); await p.locator('.cp').waitFor({ state: 'detached' }); await wait() }
  const undo = async () => { await p.locator('.cal-toast button').click(); await wait(700) }
  const toast = () => p.locator('.cal-toast-msg').innerText()
  const which = name => p.getByRole('group', { name: 'Which meetings to change or delete' }).getByRole('button', { name, exact: true }).click()
  const TOTAL = 19 // Mon, Wed, Fri for six weeks, and the Monday after

  // Make it repeat.
  await openBlock(0)
  await button('Change time').click(); await field('Repeats').check()
  ok(await button('Monday').getAttribute('aria-pressed') === 'true', 'the event’s own day is pressed')
  await button('Monday').click(); await button('Save').click()
  ok((await p.locator('#cp-time-err').innerText()) === 'Choose at least one day.', `no day chosen: ${await p.locator('#cp-time-err').innerText()}`)
  await button('Monday').click()
  await button('Wednesday').click(); await button('Friday').click()
  await button('Save').click()
  ok((await p.locator('#cp-time-err').innerText()).includes('Choose the last day'), 'Until missing is said')
  await field('Until').fill(usDate(monday(42))); await p.keyboard.press('Tab'); await wait()
  ok((await p.locator('.cp-sum').innerText()).startsWith(`${TOTAL} meetings, the last on `), `what will happen: ${await p.locator('.cp-sum').innerText()}`)
  await button('Save').click(); await wait(700)
  let all = await events()
  ok(all.length === TOTAL && all.every(e => e.series && e.series === all[0].series && e.title === 'Physics lecture'), `made: ${all.length}`)
  ok(await toast() === `Added ${TOTAL - 1} meetings of “Physics lecture”`, await toast())
  await close(); await undo()
  all = await events()
  ok(all.length === 1 && !all[0].series, `undo of making: ${all.length}, ${all[0]?.series}`)
  await openBlock(0); await button('Change time').click(); await field('Repeats').check(); await button('Wednesday').click(); await button('Friday').click()
  await field('Until').fill(usDate(monday(42))); await button('Save').click(); await wait(700); await close()
  ok((await events()).length === TOTAL, 'made again')
  const before = JSON.stringify((await events()).map(e => [e.id, e.title, e.startsAt, e.endsAt, e.calendarId]))
  const same = async what => ok(JSON.stringify((await events()).map(e => [e.id, e.title, e.startsAt, e.endsAt, e.calendarId])) === before, what)

  // All: a new name, typed before the choice is made.
  await openBlock(1)
  ok((await p.locator('.cp-series').innerText()).includes(`One of ${TOTAL}`), 'says one of how many')
  await field('Title').fill('Physics'); await which('All')
  ok((await events()).every(e => e.title === 'Physics lecture'), 'nothing is saved before the pop-up closes')
  await close()
  ok((await events()).every(e => e.title === 'Physics'), 'all renamed')
  ok(await toast() === `Changed ${TOTAL} meetings of “Physics lecture”`, await toast())
  await undo(); await same('undo of rename')

  // From a meeting with a time of its own, All and This and later still reach the usual ones.
  const retime = async (e, h) => { const d = new Date(e.startsAt); await api('POST', '/mutations', [{ mid: `t-${e.id}-${h}-${Math.random()}`, at: new Date().toISOString(), type: 'event.update', targetId: e.id, patch: { startsAt: iso(d, h), endsAt: iso(d, h + 1) } }]) }
  const hours = async () => (await events()).map(e => new Date(e.startsAt).getHours())
  const reload = async () => { await p.reload(); await p.locator('.wev.evt').first().waitFor(); await wait() }
  const edit = async (n, scope, start, end) => { await openBlock(n); await which(scope); await button('Change time').click(); await field('Start time').fill(start); await field('End time').fill(end); await button('Save time').click(); await close() }
  const usual = await events()
  await retime(usual[1], 15); await reload()
  await edit(1, 'All', '11:00 AM', '12:00 PM')
  ok((await hours()).every(h => h === 11), `from the odd one, all: ${await hours()}`)
  ok(await toast() === `Changed ${TOTAL} meetings of “Physics lecture”`, await toast())
  await undo()
  await edit(1, 'This and later', '11:00 AM', '12:00 PM')
  ok((await hours()).filter(h => h === 11).length === TOTAL - 1, `from the odd one, later: ${await hours()}`)
  await undo()
  await retime(usual[2], 17); await reload()
  await edit(1, 'All', '11:00 AM', '12:00 PM')
  ok((await hours()).filter(h => h === 11).length === TOTAL - 1 && (await hours())[2] === 17, `a third time stays: ${await hours()}`)
  ok(await toast() === `Changed ${TOTAL - 1} meetings of “Physics lecture”; 1 has its own time and stays`, await toast())
  ok(await p.locator('.cal-toast-msg').evaluate(e => e.scrollWidth <= e.clientWidth), 'all of the toast shows')
  await p.screenshot({ path: path.join(out, 'series-stays.png') })
  await undo()
  for (const e of [usual[1], usual[2]]) await retime(e, 9)
  await api('POST', '/mutations', [1, 2].map(i => ({ mid: `back-${i}`, at: new Date().toISOString(), type: 'event.update', targetId: usual[i].id, patch: { startsAt: usual[i].startsAt, endsAt: usual[i].endsAt } })))
  await reload(); await same('as before')

  // The calendar list hands the focus back.
  const focus = () => p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.className)
  await openBlock(1)
  await p.locator('.cp-calbtn').click(); await p.keyboard.press('Escape'); await wait()
  ok((await focus()).startsWith('Calendar: ') && await p.locator('.cp').count() === 1, `focus after Esc: ${await focus()}`)
  await p.locator('.cp-calbtn').click(); await p.locator('.cp-calopt').first().click(); await wait()
  ok((await focus()).startsWith('Calendar: '), `focus after choosing: ${await focus()}`)
  await close()

  // After a delete the focus goes on to the next block, or else to the calendar.
  const landed = () => p.evaluate(() => { const a = document.activeElement; return a.matches('[data-ek]') ? 'block' : a.matches('.wk-scroll, .mo-grid') ? 'calendar' : a.tagName + ' ' + (a.getAttribute('aria-label') ?? a.textContent) })
  const gone = async (what, want) => { await wait(900); ok(want.includes(await landed()), `${what}: focus on ${await landed()}`); await undo() }
  await openBlock(1); await close(); await p.keyboard.press('Delete'); await p.locator('.cmenu').waitFor(); await p.keyboard.press('Enter'); await gone('key menu, this one', ['block'])
  await openBlock(1); await close(); await p.keyboard.press('Delete'); await p.locator('.cmenu').waitFor(); await p.keyboard.press('End'); await p.keyboard.press('Enter'); await gone('key menu, all', ['calendar'])
  await block(1).click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Delete only this one' }).click(); await gone('right-click menu', ['block'])
  await openBlock(1); await button('Delete').click(); await gone('the pop-up’s button', ['block'])
  await openBlock(1); await p.keyboard.press('Delete'); await gone('key with the pop-up open', ['block'])
  await same('all undone')

  // This and later: a new time.
  await openBlock(1); await which('This and later'); await button('Change time').click()
  await field('Start time').fill('11:00 AM'); await field('End time').fill('12:00 PM'); await button('Save time').click()
  ok((await p.locator('.cp-when').innerText()).includes('11'), 'the pop-up shows the new time')
  await close()
  all = await events()
  ok(all.filter(e => new Date(e.startsAt).getHours() === 11).length === TOTAL - 1 && new Date(all[0].startsAt).getHours() === 9, 'later ones moved, the first stayed')
  await undo(); await same('undo of the time')

  // This one: the calendar, by the pop-up.
  await openBlock(1); await p.locator('.cp-calbtn').click(); await p.locator('.cp-calopt').first().click(); await close()
  await same('choosing the calendar it has changes nothing')
  await openBlock(1); await field('Notes').fill('Bring the lab book'); await close()
  ok((await events()).filter(e => e.notes).length === 1, 'this one only')
  await undo()
  ok((await events()).every(e => !e.notes), 'undo of notes')

  // Delete this and later.
  await openBlock(1); await which('This and later'); await button('Delete').click(); await wait(700)
  ok((await events()).length === 1, 'deleted from the second on')
  ok(await toast() === `Deleted ${TOTAL - 1} meetings of “Physics lecture”`, await toast())
  await undo(); await same('undo of delete')

  // The Delete key asks which; the right-click menu offers the same.
  await openBlock(1); await close()
  await p.keyboard.press('Delete'); await p.locator('.cmenu').waitFor()
  ok((await p.locator('.cmenu .cm-item').allInnerTexts()).join() === `Delete only this one,Delete this and later,Delete all ${TOTAL}`, 'the question')
  ok(await p.evaluate(() => document.activeElement.textContent) === 'Delete only this one', 'the safe one has the focus')
  await p.keyboard.press('End'); await p.keyboard.press('Enter'); await wait(700)
  ok((await events()).length === 0, 'all deleted')
  await undo(); await same('undo of delete all')
  await block(1).click({ button: 'right' }); await p.locator('.cmenu').waitFor()
  ok((await p.locator('.cmenu .cm-item').count()) === 4, 'duplicate and three deletes')
  await p.getByRole('menuitem', { name: 'Duplicate' }).click(); await wait(700)
  all = await events()
  ok(all.length === TOTAL + 1 && all.filter(e => !e.series).length === 1, 'a duplicate stands alone')
  await api('POST', '/mutations', [{ mid: 'x1', at: now.toISOString(), type: 'event.delete', targetId: all.find(e => !e.series).id }])
  await p.reload(); await p.locator('.wev.evt').first().waitFor(); await wait()

  // A single event: the same, with the key and with the menu.
  await api('POST', '/mutations', [{ mid: 'seed-one', at: now.toISOString(), type: 'event.add', event: { ...lecture, id: 'solo', title: 'Solo', startsAt: iso(monday(1), 13), endsAt: iso(monday(1), 14) } }])
  await p.reload(); await p.locator('.wev.evt', { hasText: 'Solo' }).waitFor(); await wait()
  const onBlock = () => p.evaluate(() => { const a = document.activeElement; return a.matches('[data-ek], .wk-scroll') ? 'ok' : a.tagName + ' ' + (a.getAttribute('aria-label') ?? a.textContent) })
  const solo = p.locator('.wev.evt', { hasText: 'Solo' })
  await solo.click(); await p.locator('.cp').waitFor(); await close(); await p.keyboard.press('Delete'); await wait(900)
  ok(await onBlock() === 'ok', `single, key: ${await onBlock()}`)
  await undo()
  await solo.click({ button: 'right' }); await p.getByRole('menuitem', { name: 'Delete' }).click(); await wait(900)
  ok(await onBlock() === 'ok', `single, menu: ${await onBlock()}`)
  await undo()
  await api('POST', '/mutations', [{ mid: 'solo-off', at: now.toISOString(), type: 'event.delete', targetId: 'solo' }])
  await p.reload(); await p.locator('.wev.evt').first().waitFor(); await wait()

  // By keyboard alone, once through: open, repeat, save.
  await api('POST', '/mutations', [{ mid: 'seed-2', at: now.toISOString(), type: 'event.add', event: { ...lecture, id: 'gym', title: 'Gym', startsAt: iso(monday(1), 17), endsAt: iso(monday(1), 18) } }])
  await p.reload(); await p.locator('.wev.evt', { hasText: 'Gym' }).waitFor(); await wait()
  const tabTo = async name => {
    for (let i = 0; i < 40; i++) {
      if (await p.evaluate(() => { const a = document.activeElement; return a.getAttribute('aria-label') || a.closest('label')?.textContent.trim() || a.textContent.trim() }) === name) return true
      await p.keyboard.press('Tab')
    }
    return false
  }
  await p.locator('.wev.evt', { hasText: 'Gym' }).focus(); await p.keyboard.press('Enter'); await p.locator('.cp').waitFor(); await wait()
  ok(await tabTo('Change time'), 'Tab reaches Change'); await p.keyboard.press('Enter')
  ok(await tabTo('Repeats'), 'Tab reaches Repeats'); await p.keyboard.press('Space')
  ok(await tabTo('Thursday'), 'Tab reaches the days'); await p.keyboard.press('Space')
  ok(await tabTo('Until'), 'Tab reaches Until'); await p.keyboard.type(usDate(monday(15))); await p.keyboard.press('Enter'); await wait(700)
  ok((await events()).filter(e => e.title === 'Gym').length === 5, `by keyboard: ${(await events()).filter(e => e.title === 'Gym').length}`)
  ok(await p.evaluate(() => document.activeElement !== document.body), 'focus is not lost')
  await close()

  // Calendars, in the drop-down and in Settings.
  await p.locator('.cm-btn').click(); await field('New calendar').fill('Lab'); await p.keyboard.press('Enter'); await wait()
  ok((await snap()).calendars.some(c => c.name === 'Lab' && c.source === 'manual'), 'added from the list')
  await field('New calendar').fill(' lab '); await p.keyboard.press('Enter')
  ok((await p.locator('.cm-said').innerText()).includes('already have'), 'no two of one name')
  await p.keyboard.press('Escape'); await wait()
  const long = 'Society of Women Engineers, spring outreach committee'
  await api('POST', '/mutations', [1, 2].map(i => ({ mid: `long-${i}`, at: now.toISOString(), type: 'calendar.add', calendar: { id: `long-${i}`, name: `${long} ${i}`, color: '#a78bfa', source: 'manual' } })))
  await p.reload(); await p.locator('.cal-title').waitFor(); await wait(800); await p.locator('.cm-btn').click(); await wait()
  const name = p.locator('#bp-calendars .cm-name', { hasText: `${long} 2` })
  ok(await name.getAttribute('title') === `${long} 2`, 'the full name on hover')
  ok(await name.evaluate(e => { const lines = e.clientHeight / parseFloat(getComputedStyle(e).lineHeight); return lines > 1.5 && lines < 2.8 }), 'two lines')
  ok(await name.evaluate(e => e.scrollHeight <= e.clientHeight + 1), 'the whole name fits in them')
  await p.screenshot({ path: path.join(out, 'series-names.png') })
  await p.keyboard.press('Escape'); await wait()
  for (const i of [1, 2]) await api('POST', '/mutations', [{ mid: `long-off-${i}`, at: now.toISOString(), type: 'calendar.delete', targetId: `long-${i}`, events: 'move' }])
  await p.reload(); await p.locator('.cal-title').waitFor(); await wait(800)
  const settings = async () => { await p.locator('.bp-me').click(); await wait(250); await p.locator('.bp-profile').getByRole('button', { name: 'All settings', exact: true }).click(); await p.locator('.bp-dialog').getByRole('button', { name: 'Calendar', exact: true }).click(); await p.locator('.cals').waitFor(); await wait() }
  const row = name => p.locator('.cals-row', { hasText: name })
  const cals = async () => (await snap()).calendars.map(c => c.name).sort().join()
  await settings()
  const add = p.locator('.cals').getByLabel('New calendar', { exact: true })
  await add.fill('Clubs'); await add.press('Enter'); await add.fill('Choir'); await add.press('Enter'); await wait()
  ok(await cals() === 'Choir,Clubs,Lab,Personal', `added: ${await cals()}`)
  ok(await row('Personal').locator('.cal-del, button', { hasText: 'delete' }).count() === 0, 'Personal has no delete')
  await button('Color and name of Lab').click(); const pop = p.locator('.bp-pick:popover-open')
  await pop.getByLabel('Calendar name').fill('Personal')
  ok((await pop.locator('.cm-err').innerText()).includes('already'), 'the name is refused in words')
  await pop.getByLabel('Calendar name').fill('Physics lab'); await pop.getByLabel('Hex color').fill('#ff00aa'); await pop.getByLabel('Calendar name').press('Enter'); await wait(700)
  const labCal = (await snap()).calendars.find(c => c.name === 'Physics lab')
  ok(labCal?.color === '#ff00aa', `renamed and recolored: ${JSON.stringify(labCal)}`)
  ok(await p.evaluate(() => document.activeElement.getAttribute('aria-label')) === 'Color and name of Physics lab', 'focus back on its button')
  // Empty: a second press. With events: move or delete.
  await button('Delete Choir').click(); await p.getByRole('button', { name: 'Click again to delete Choir' }).click(); await wait()
  ok(await cals() === 'Clubs,Personal,Physics lab', `empty one deleted: ${await cals()}`)
  const clubs = (await snap()).calendars.find(c => c.name === 'Clubs').id
  const put = (id, calendarId) => ({ mid: `seed-${id}`, at: now.toISOString(), type: 'event.add', event: { ...lecture, id, title: id, calendarId, startsAt: iso(monday(3), 13), endsAt: iso(monday(3), 14) } })
  await api('POST', '/mutations', [put('Robotics', clubs), put('Titration', labCal.id), put('Dissection', labCal.id)])
  await p.reload(); await p.locator('.wev.evt').first().waitFor(); await settings()
  await button('Delete Clubs').click(); await p.keyboard.press('Escape'); await wait()
  ok(await p.locator('.bp-dialog[open]').count() === 1 && await p.evaluate(() => document.activeElement.getAttribute('aria-label')) === 'Delete Clubs', 'Esc closes only the question, focus returns')
  await button('Delete Clubs').click(); await button('move it to Personal').click(); await wait()
  ok((await events()).find(e => e.id === 'Robotics').calendarId === 'cal-personal', 'moved')
  await button('Delete Physics lab').click(); await button('delete its 2 events too').click(); await wait()
  ok(await cals() === 'Personal' && !(await events()).some(e => e.id === 'Titration'), 'deleted with its events')
  await p.locator('.bp-close').click(); await wait()

  // History: one row for a series.
  const history = async () => {
    if (await p.locator('.hy').count()) { await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click(); await p.locator('.cal-title').waitFor() }
    await p.locator('.bp-me').click(); await wait(250); await p.locator('.bp-profile').getByRole('button', { name: 'History', exact: true }).click(); await p.locator('.hy-keep').waitFor(); await wait()
  }
  // One delete of its own, then read it back.
  await p.locator('.wev.evt', { hasText: 'Physics lecture' }).first().click(); await which('All'); await button('Delete').click(); await wait(900)
  await history()
  await p.locator('.hy-open').first().click(); await p.locator('.hy-entry').first().waitFor(); await wait()
  const folded = p.locator('.hy-fold', { hasText: `Physics lecture, ${TOTAL} meetings` })
  ok(await folded.count() >= 1, `folded in Changes: ${await p.locator('.hy-fold').allInnerTexts()}`)
  await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Deleted' }).click(); await p.locator('.hy-gone').first().waitFor(); await wait()
  ok(await folded.count() === 1, `folded in Deleted: ${await p.locator('.hy-fold').allInnerTexts()}`)
  await folded.click(); ok(await p.locator('.hy-meetings .hy-gone').count() === TOTAL, 'opens to the single ones'); await folded.click()

  // Pictures, dark and light, at three sizes.
  const home = async () => { await p.reload(); await p.locator('.cal-title').waitFor(); await wait(800) }
  const shot = async name => { await wait(700); await p.screenshot({ path: path.join(out, `series-${name}.png`) }) }
  const restored = async () => {
    await history(); await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Deleted' }).click(); await p.locator('.hy-gone').first().waitFor()
    await button(`Restore: Physics lecture, ${TOTAL} meetings`).click(); await wait(900)
  }
  await restored()
  ok((await events()).filter(e => e.title === 'Physics lecture').length === TOTAL, 'one Restore brings them all back')
  await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click()
  await api('POST', '/mutations', [{ mid: 'seed-cal', at: now.toISOString(), type: 'calendar.add', calendar: { id: 'cal-rob', name: 'Robotics club and design team', color: '#2dd4bf', source: 'manual' } }, put('Meeting', 'cal-rob')])
  for (const mode of ['dark', 'light']) for (const [w, h] of [[1536, 864], [1920, 1080], [390, 844]]) {
    const tag = `${mode}-${w}`
    await p.setViewportSize({ width: w, height: h })
    await p.evaluate(mode => { const k = Object.keys(localStorage).find(k => k.endsWith('ui.v2')), ui = JSON.parse(localStorage.getItem(k)); ui.themes.blueprint.mode = mode; localStorage.setItem(k, JSON.stringify(ui)) }, mode)
    await api('PATCH', '/prefs', { themes: { blueprint: { mode } } }).catch(() => {})
    await home()
    const first = p.locator('.wev.evt', { hasText: 'Physics lecture' }).first()
    await first.click(); await p.locator('.cp').waitFor(); await shot(`popup-${tag}`)
    const fits = async what => { const b = await p.locator('.cp').boundingBox(); ok(b.x >= 0 && b.y >= 0 && b.x + b.width <= w && b.y + b.height <= h, `${what} fits ${tag}: ${JSON.stringify(b)}`) }
    await fits('the pop-up'); await close()
    await first.click({ button: 'right' }); await p.locator('.cmenu').waitFor(); await shot(`delete-${tag}`); await p.keyboard.press('Escape')
    await p.locator('.wev.evt', { hasText: 'Meeting' }).first().click(); await p.locator('.cp').waitFor()
    await button('Change time').click(); await field('Repeats').check(); await field('Until').fill(usDate(monday(45))); await field('Title').focus()
    await shot(`form-${tag}`); await fits('the form')
    await button('Cancel').click(); await close()
    await settings(); await p.locator('.cals-add').scrollIntoViewIfNeeded(); await shot(`settings-${tag}`)
    await button('Delete Robotics club and design team').click(); await shot(`settings-ask-${tag}`); await button('cancel').click(); await p.locator('.bp-close').click(); await wait()
  }
  // The smallest window it has to fit.
  await p.setViewportSize({ width: 1280, height: 720 }); await home()
  await p.locator('.wev.evt', { hasText: 'Meeting' }).first().click(); await button('Change time').click(); await field('Repeats').check(); await field('Until').fill(usDate(monday(45))); await field('Title').focus(); await shot('form-720')
  const box = await p.locator('.cp').boundingBox()
  ok(box.y >= 0 && box.y + box.height <= 720, `the form fits 1280x720: ${JSON.stringify(box)}`)
  await button('Cancel').click(); await close()
  // The folded row, in each look: delete the series once, picture both lists.
  await p.setViewportSize({ width: 1536, height: 864 }); await home()
  await p.locator('.wev.evt', { hasText: 'Physics lecture' }).first().click(); await which('All'); await button('Delete').click(); await wait(900)
  for (const mode of ['dark', 'light']) for (const [w, h] of [[1536, 864], [1920, 1080], [390, 844]]) {
    await p.setViewportSize({ width: w, height: h })
    await p.evaluate(mode => { const k = Object.keys(localStorage).find(k => k.endsWith('ui.v2')), ui = JSON.parse(localStorage.getItem(k)); ui.themes.blueprint.mode = mode; localStorage.setItem(k, JSON.stringify(ui)) }, mode)
    await api('PATCH', '/prefs', { themes: { blueprint: { mode } } }).catch(() => {})
    await home(); await history()
    await p.locator('.hy-open').first().click(); await p.locator('.hy-entry').first().waitFor(); await shot(`history-${mode}-${w}`)
    await p.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Deleted' }).click(); await p.locator('.hy-gone').first().waitFor(); await shot(`history-deleted-${mode}-${w}`)
    await p.locator('.bp-nav').getByRole('button', { name: 'Home', exact: true }).click()
  }
  ok(!errors.length, `page errors: ${errors.join()}`)
  await ctx.close()
} catch (e) {
  failures.push(String(e)); console.log(e)
} finally {
  await browser.close()
  const gone = new Promise(r => server.once('exit', r)); server.kill(); await gone
  try { rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) } catch (e) { console.warn(`left behind: ${tmp} (${e.code})`) }
}
console.log(failures.length ? `${failures.length} failed` : 'series: all ok')
process.exit(failures.length ? 1 : 0)
