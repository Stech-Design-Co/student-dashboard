// The daily plan's days. weeks: 60 random weeks of planning, made with the real reducer and sent to the real server, and every past
// day it tells of is what planView showed that evening (no browser). server: past days and two devices against the real API.
// The others use the app on sample data. Everyone is made up and everything runs in a temporary folder; no data of yours is touched.
// npm run plan:check [weeks settings day moves planner flags server]   Pictures land in .shots/plan-*.png.
// Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
import { chromium } from 'playwright-core'
import { execFile, spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build, preview } from 'vite'

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), api = path.resolve(web, '../api')
const python = process.env.PYTHON ?? ['.venv/Scripts/python.exe', '.venv/bin/python'].map(p => path.join(api, p)).find(existsSync) ?? 'python'
const out = path.join(web, '.shots'), tmp = mkdtempSync(path.join(tmpdir(), 'plan-'))
mkdirSync(out, { recursive: true })
const asked = process.argv.slice(2)
let failed = 0
const report = (name, wrong) => { console.log(wrong.length ? `FAIL ${name}: ${wrong.join(' | ')}` : `ok   ${name}`); if (wrong.length) failed++ }

/* --- weeks ------------------------------------------------------------------------------------------------------------------- */

/** The server's side: each week is a new person, sends its changes, then asks how each evening stood. */
const SERVER = `
import json, sys
from pathlib import Path
from fastapi import Request
from fastapi.testclient import TestClient
import app as api, store

store.DATA_DIR = Path(sys.argv[1])
who = [0]
def let_in(request: Request):
    request.state.user, request.state.who = who[0], ("device", "check")
api.app.dependency_overrides.update({api.login.guard: let_in, api.current_user: lambda: who[0]})
http, out = TestClient(api.app, base_url="http://localhost"), []
for week in json.load(sys.stdin):
    who[0] = store.add_user()
    st = store.load(who[0])
    st["snapshot"]["emails"] += week["emails"]  # no change a page sends can make one
    store.step(st, week["start"])
    store.save(who[0], st, who=("device", "check"))
    r = http.post("/api/mutations", json=week["changes"])
    assert r.status_code == 200, r.text
    out.append([http.get("/api/plan", params={"until": u}).json() for u in week["untils"]])
json.dump(out, sys.stdout)
`

async function weeks() {
  // Put back by name afterwards: with TZ only taken away again, Node stays where it was, and the browser does not.
  const zone = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  process.env.TZ = 'America/New_York'
  const { planDay, planEnd, planView } = await import('../src/data/plan.ts')
  const { applyMutation } = await import('../src/data/reduce.ts')
  let seed = Number(process.env.SEED ?? 1)
  const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const n = k => Math.floor(random() * k), pick = list => list[n(list.length)]
  const empty = () => ({ generatedAt: new Date().toISOString(), assignments: [], exams: [], calendars: [], events: [], todos: [], emails: [], plan: [], usage: { windows: [], updatedAt: new Date().toISOString(), source: 'manual' }, classes: [] })
  const now = new Date(), made = []

  for (let w = 0; w < 60; w++) {
    const rules = { planDayStart: pick([0, 2, 3]), planUnfinished: pick(['roll', 'clear']), planPastDue: pick(['roll', 'clear']) }
    const drags = w % 2 === 1 // things moved around in half of the weeks: History keeps no note of that, so there the order may differ
    const back = 10 + n(17) // the server believes times up to 30 days old
    const date = (d, h, m = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back + d, h, m)
    const start = date(0, rules.planDayStart, 1).toISOString()
    let snap = empty(), mid = 0
    const changes = [], evenings = [], gone = []
    const send = (at, m) => { const full = { mid: `w${w}-${mid++}`, at: at.toISOString(), ...m }; snap = applyMutation(snap, full); changes.push(full) }

    const due = () => date(n(11) - 2, pick([1, 9, 17, 23]), pick([0, 59])).toISOString()
    const work = i => ({ id: `as-${i}`, title: `Assignment ${i}`, course: pick(['Physics', 'Writing']), dueAt: due(), status: 'todo', completedAt: null, sortOrder: i, source: 'manual' })
    const exam = i => { const day = n(10) - 1; return { id: `ex-${i}`, title: `Exam ${i}`, course: 'Calculus', startsAt: date(day, 10).toISOString(), endsAt: date(day, 12).toISOString(), location: null, status: 'todo', completedAt: null, source: 'manual' } }
    const todo = i => ({ id: `td-${i}`, text: `Task ${i}`, status: 'todo', completedAt: null, sortOrder: 0, createdAt: start, source: 'manual' })
    const emails = [0, 1, 2].map(i => ({ id: `m-${i}`, from: `Sender ${i}`, subject: `Subject ${i}`, receivedAt: start, need: `Answer ${i}`, dueAt: i ? due() : null, status: 'todo', completedAt: null, snoozedUntil: null, source: 'manual' }))
    snap.emails = structuredClone(emails)
    const first = date(0, rules.planDayStart, 2)
    for (let i = 0; i < 6; i++) send(first, { type: 'assignment.add', assignment: work(i) })
    for (let i = 0; i < 3; i++) send(first, { type: 'exam.add', exam: exam(i) })
    for (let i = 0; i < 5; i++) send(first, { type: 'todo.add', todo: todo(i) })

    const refs = () => [...snap.assignments.map(x => `assignment:${x.id}`), ...snap.exams.map(x => `exam:${x.id}`), ...snap.todos.map(x => `todo:${x.id}`), ...snap.emails.map(x => `email:${x.id}`)]
    const change = at => {
      const what = pick(['put', 'put', 'put', 'put', 'put', 'status', 'status', 'done', 'done', 'remove', 'length', 'rename', 'edit', 'delete', 'back'])
      const there = refs(), planned = snap.plan.filter(p => there.includes(p.ref)), p = pick(planned)
      if (what === 'put') {
        const ref = pick(there), day = planDay(at, rules.planDayStart, random() < 0.2 ? 1 : 0), old = snap.plan.find(x => x.ref === ref)
        if (!drags && old && old.day === day && !old.doneAt) return // that would only move it
        send(at, { type: 'plan.put', ref, day, before: random() < 0.4 && planned.length ? pick(planned).ref : null })
      } else if (what === 'status') {
        const [kind, id] = pick(there).split(':')
        send(at, { type: `${kind}.setStatus`, targetId: id, status: random() < 0.75 ? 'completed' : 'todo' })
      } else if (what === 'edit') {
        const a = pick(snap.assignments), t = pick(snap.todos)
        if (a && random() < 0.6) send(at, { type: 'assignment.update', targetId: a.id, patch: { dueAt: due() } })
        else if (t) send(at, { type: 'todo.rename', targetId: t.id, text: `Renamed ${mid}` })
      } else if (what === 'delete') {
        const [kind, id] = pick(there.filter(r => !r.startsWith('email:'))).split(':')
        gone.push([kind, snap[`${kind}s`].find(x => x.id === id)])
        send(at, { type: `${kind}.delete`, targetId: id })
      } else if (what === 'back') { // added again, as Undo does
        const found = gone.pop()
        if (found) send(at, { type: `${found[0]}.add`, [found[0]]: found[1] })
      } else if (!p) return
      else if (what === 'done') send(at, { type: 'plan.setDone', ref: p.ref, done: random() < 0.75 })
      else if (what === 'remove') send(at, { type: 'plan.remove', ref: p.ref })
      else if (what === 'length') send(at, { type: 'plan.length', ref: p.ref, minutes: pick([null, 15, 45, 90]) })
      else send(at, { type: 'plan.rename', ref: p.ref, title: random() < 0.8 ? `Called ${mid}` : null })
    }
    /** A day's changes, at random times between its start and the next one's: also the minutes right after and right before. */
    const day = d => {
      const from = date(d, rules.planDayStart).getTime(), to = date(d + 1, rules.planDayStart).getTime()
      const times = Array.from({ length: 3 + n(12) }, () => from + 180_000 + n(to - from - 180_000))
      if (random() < 0.3) times.push(to - 60_000)
      if (random() < 0.3) times.push(from + 180_000)
      for (const t of times.sort((a, b) => a - b)) change(new Date(t))
    }
    for (let d = 0; d < 7; d++) {
      day(d)
      const until = planEnd(planDay(date(d, rules.planDayStart, 30), rules.planDayStart), rules.planDayStart)
      evenings.push({ until: until.toISOString(), view: shape(planView(snap, until, rules), drags) })
    }
    day(7); day(8) // what happens afterwards must not reach into the week
    made.push({ rules, drags, evenings, send: { start, emails, changes, untils: evenings.map(e => e.until) } })
  }

  const got = spawnSync(python, ['-W', 'ignore', '-c', SERVER, path.join(tmp, 'data')], { cwd: api, input: JSON.stringify(made.map(m => m.send)), encoding: 'utf8', maxBuffer: 1 << 28 })
  if (got.status !== 0) throw new Error(`the server side failed (${python}): ${got.stderr?.slice(-2000)}`)
  const past = JSON.parse(got.stdout), wrong = []
  let compared = 0, rows = 0
  made.forEach((m, w) => m.evenings.forEach((e, d) => {
    const answer = past[w][d]
    if (!answer.plan) return wrong.push(`week ${w}, day ${d}: no plan (${JSON.stringify(answer).slice(0, 200)})`)
    const was = shape(planView({ ...empty(), ...answer.plan }, new Date(e.until), m.rules), m.drags)
    compared++; rows += e.view.today.length + e.view.done.length
    for (const list of Object.keys(e.view)) {
      if (JSON.stringify(was[list]) !== JSON.stringify(e.view[list])) wrong.push(`week ${w}${m.drags ? ' (moved around)' : ''}, day ${d}, ${list}: the server ${JSON.stringify(was[list])}, the page ${JSON.stringify(e.view[list])}`)
    }
  }))
  if (compared !== 420 || rows < 1000) wrong.push(`too little was compared: ${compared} days, ${rows} rows`)
  console.log(`     ${made.length} weeks, ${made.reduce((a, m) => a + m.send.changes.length, 0)} changes, ${compared} past days with ${rows} planned or done rows`)
  process.env.TZ = zone
  report('weeks', wrong.slice(0, 5))
}

/** What a day showed, as far as History can tell it. moved: the order is left out of the comparison. */
function shape(v, moved) {
  const row = t => [t.ref, t.title, t.course, t.date, t.status, t.completedAt, t.name, t.minutes, t.daysLeft]
  const list = l => { const rows = l.map(row); return moved ? rows.sort((a, b) => a[0].localeCompare(b[0])) : rows }
  return { today: list(v.today), later: list(v.later), done: list(v.done), cleared: v.pick.filter(t => t.was !== undefined).map(t => [t.ref, t.was]).sort() }
}

/* --- in the browser ----------------------------------------------------------------------------------------------------------- */

const wait = (p, ms = 500) => p.waitForTimeout(ms)
const agenda = p => p.locator('.agenda-panel .ag .tx').allTextContents()
/** Whether Today's plan shows a Resolved section: folded away it stays in the page, but says nothing. */
const done = async p => /resolved · \d/i.test(await p.locator('.agenda-panel').innerText())
const go = async (p, name) => { await p.getByRole('button', { name, exact: true }).click(); await wait(p) }
const section = async p => { await p.click('.bp-me'); await wait(p, 300); await p.click('.bp-profile >> text=All settings'); await p.click('.pop-nav >> text=Daily plan'); await p.locator('.bp-dialog >> text=A day begins').waitFor(); await wait(p, 400) }
const choice = (p, group, name) => p.locator('.bp-dialog').getByRole('group', { name: group }).getByRole('button', { name, exact: true })
const chosen = p => p.locator('.bp-dialog .seg [aria-pressed="true"]').allTextContents()
const set = async (p, group, name) => { await section(p); await choice(p, group, name).click(); await p.keyboard.press('Escape'); await wait(p) }
const log = p => p.evaluate(() => JSON.parse(localStorage.getItem('sd.mutations.v1') ?? '[]'))
const puts = async p => (await log(p)).filter(m => m.type === 'plan.put').map(m => m.day)
const add = async (p, box, text) => { await p.locator(box).fill(text); await p.keyboard.press('Enter'); await wait(p) }

const CHECKS = {
  async settings(p, ok) {
    await section(p)
    ok((await chosen(p)).join() === '3 AM,Roll over,Auto-clear', `as it starts out: ${await chosen(p)}`)
    await p.screenshot({ path: path.join(out, 'plan-settings-dark.png') })
    // By keyboard, and the focus stays where it was.
    for (const [group, name] of [['A day begins', 'Midnight'], ['Unfinished items', 'Auto-clear'], ['Past due items', 'Roll over']]) {
      await choice(p, group, name).focus(); await p.keyboard.press('Enter'); await wait(p, 250)
      ok(await p.evaluate(() => document.activeElement?.textContent) === name, `${group}: the focus stays on ${name}`)
    }
    const saved = await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('sd.ui.v2')); return [v.planDayStart, v.planUnfinished, v.planPastDue] })
    ok(JSON.stringify(saved) === '[0,"clear","roll"]', `saved: ${JSON.stringify(saved)}`)
    await p.reload({ waitUntil: 'networkidle' }); await wait(p); await section(p)
    ok((await chosen(p)).join() === 'Midnight,Auto-clear,Roll over', `there after a reload: ${await chosen(p)}`)
    /** Nothing sticks out of the dialog, and no explanation runs into its control. */
    const fits = () => p.evaluate(() => {
      const box = document.querySelector('.bp-dialog').getBoundingClientRect()
      return [...document.querySelectorAll('.bp-dialog .sig-row')].every(row => {
        const t = row.querySelector('.sig-text').getBoundingClientRect(), c = row.querySelector('.seg').getBoundingClientRect()
        return c.left >= box.left && c.right <= box.right && (t.right <= c.left + 0.5 || t.bottom <= c.top + 0.5)
      })
    })
    ok(await fits(), 'fits on the laptop')
    await p.keyboard.press('Escape'); await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('sd.ui.v2')); v.themes.blueprint.mode = 'light'; localStorage.setItem('sd.ui.v2', JSON.stringify(v)) })
    await p.reload({ waitUntil: 'networkidle' }); await wait(p); await section(p); await p.screenshot({ path: path.join(out, 'plan-settings-light.png') })
    for (const [name, width, height] of [['wide', 2560, 1277], ['phone', 390, 844]]) {
      await p.setViewportSize({ width, height }); await wait(p)
      ok(await fits(), `fits: ${name}`)
      await p.screenshot({ path: path.join(out, `plan-settings-${name}.png`) })
    }
  },
  /** Half past one at night is still yesterday; a minute past three is not. */
  async day(p, ok) {
    await add(p, '#add-agenda', 'Night owl'); await add(p, '#add-agenda', 'Still to do')
    ok((await puts(p)).join() === '2026-11-03,2026-11-03', `added to the day before: ${await puts(p)}`)
    await p.locator('.agenda-panel .ag', { hasText: 'Night owl' }).locator('.cb-box').click(); await wait(p, 1500)
    ok(!(await agenda(p)).includes('Night owl') && await done(p), 'ticked: done, that day')
    await p.clock.setFixedTime(new Date('2026-11-04T03:01:00')); await p.reload({ waitUntil: 'networkidle' }); await wait(p)
    ok((await agenda(p)).includes('Still to do') && !(await done(p)), `a new day: what is left moves on, the ticks stay behind: ${await agenda(p)}`)
    await go(p, 'Planner'); await add(p, '#plan-task', 'Morning')
    ok((await puts(p)).at(-1) === '2026-11-04', `added now, it is the new day’s: ${await puts(p)}`)
  },
  /** Sample data has a to-do planned yesterday. And an assignment planned yesterday whose date has passed. */
  async moves(p, ok) {
    const old = 'Reply to advisor email', essay = 'Lab report'
    ok((await agenda(p)).includes(old), 'rolls over to begin with')
    await set(p, 'Unfinished items', 'Auto-clear')
    ok(!(await agenda(p)).includes(old), 'cleared from Home')
    await go(p, 'Planner')
    ok(await p.locator('.pg-side li', { hasText: old }).count() === 1, 'and back in Pick from')
    await go(p, 'Home'); await set(p, 'Unfinished items', 'Roll over')
    ok((await agenda(p)).includes(old), 'the other setting brings it back: nothing was deleted')
    await set(p, 'Unfinished items', 'Auto-clear'); await go(p, 'Planner')
    await p.locator('.pg-side li', { hasText: old }).hover(); await p.getByRole('button', { name: `Plan ${old} for today` }).click(); await wait(p)
    await go(p, 'Home'); await p.reload({ waitUntil: 'networkidle' }); await wait(p)
    ok((await agenda(p)).includes(old), 'put on by hand, it stays')

    await p.evaluate(() => {
      // The day before the one the plan is on, with days that begin at 3.
      const n = new Date(), y = new Date(n.getFullYear(), n.getMonth(), n.getDate() - (n.getHours() < 3 ? 2 : 1), 12), list = JSON.parse(localStorage.getItem('sd.mutations.v1') ?? '[]')
      const at = y.toISOString(), day = y.toLocaleDateString('sv'), dueAt = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59).toISOString()
      list.push({ mid: 'due', at, type: 'assignment.update', targetId: 'as-1', patch: { dueAt } }, { mid: 'planned', at, type: 'plan.put', ref: 'assignment:as-1', day, before: null })
      localStorage.setItem('sd.mutations.v1', JSON.stringify(list))
    })
    await p.reload({ waitUntil: 'networkidle' }); await wait(p)
    ok(!(await agenda(p)).includes(essay), `past due leaves by itself: ${await agenda(p)}`)
    await go(p, 'Assignments')
    ok(await p.getByRole('button', { name: `Plan ${essay} for today` }).count() === 1, 'and Assignments offers it again')
    await go(p, 'Home'); await set(p, 'Past due items', 'Roll over')
    ok((await agenda(p)).includes(essay), 'or rolls over, if you say so')
  },
  /** The page's head and arrows, a past day, and that nothing on it changes anything. */
  async planner(p, ok) {
    await go(p, 'Planner')
    const title = () => p.locator('.pg-main .panel-head h2').innerText(), prev = p.getByRole('button', { name: 'Previous day' }), next = p.getByRole('button', { name: 'Next day' })
    /** Where the boxes and the names start, across the main list. */
    const starts = () => p.evaluate(() => [...new Set([...document.querySelectorAll('.pg-main li.row')].map(r => `${r.querySelector('.tg').getBoundingClientRect().left.toFixed(1)} ${r.querySelector('.t1').getBoundingClientRect().left.toFixed(1)}`))])
    ok(await title() === 'Today' && await next.getAttribute('aria-disabled') === 'true' && await prev.getAttribute('aria-disabled') === 'false', 'today: nothing after it')
    const today = await starts()
    await p.screenshot({ path: path.join(out, 'plan-today.png') })
    await prev.click(); await wait(p)
    ok(await title() === 'Yesterday', `one back: ${await title()}`)
    ok(await p.locator('.pl-right .t2').innerText() === '3 of 4 resolved', `how it went: ${await p.locator('.pl-right').innerText()}`)
    ok(JSON.stringify(await starts()) === JSON.stringify(today) && today.length === 1, `rows stand where today's do: ${today} and ${await starts()}`)
    ok((await p.getByRole('list', { name: 'Resolved' }).locator('.pl-when').allInnerTexts()).join() === '10:20 AM,4:10 PM,8:35 PM', 'done, with the times, in their order')
    ok(/reply to advisor email.*rolled over/is.test(await p.getByRole('list', { name: 'Left over' }).innerText()), 'left over, with what became of it')
    ok(await p.locator('.pg-main :is(.grip, input, select, .add, .acts)').count() === 0, 'no handles, ticks, actions or field')
    ok((await p.locator('.pg-main button').evaluateAll(all => all.map(b => b.getAttribute('aria-label')))).join() === 'Back to today,Previous day,Next day', 'only the three ways elsewhere')
    await p.locator('.pl-past').first().click({ button: 'right' }); await wait(p, 300)
    ok(await p.getByRole('menu').count() === 0, 'no menu that changes things')
    await p.screenshot({ path: path.join(out, 'plan-past.png') })
    await p.locator('.pg-side li', { hasText: 'Essay draft' }).hover(); await p.getByRole('button', { name: 'Plan Essay draft for today' }).click(); await wait(p)
    ok(await title() === 'Yesterday' && await p.locator('.pg-side li', { hasText: 'Essay draft' }).count() === 0, 'Pick from still adds to today')
    ok((await p.locator('.pl-right').innerText()).includes('Added to today'), 'and the head says so')
    // By keyboard, the focus is never lost.
    await p.getByRole('button', { name: 'Back to today' }).focus(); await p.keyboard.press('Enter'); await wait(p)
    ok(await title() === 'Today' && await focused(p) === 'Previous day', `back to today, focus on ${await focused(p)}`)
    ok((await p.locator('.pg-main .t1').allInnerTexts()).includes('Essay draft'), 'and it is there')
    for (const name of ['Yesterday', new Date(Date.now() - 2 * 864e5).toLocaleDateString('en-US', { weekday: 'long' }), new Date(Date.now() - 3 * 864e5).toLocaleDateString('en-US', { weekday: 'long' })]) {
      await p.keyboard.press('Enter'); await wait(p, 300)
      ok(await title() === name && await focused(p) === 'Previous day', `${await title()} for ${name}, focus on ${await focused(p)}`)
    }
    await p.mouse.move(0, 0); await wait(p, 200) // a tooltip on show holds the title
    ok(await prev.getAttribute('aria-disabled') === 'true' && /^History starts \w{3} \d+, so there.s nothing earlier$/.test(await prev.getAttribute('title')), `where History begins: ${await prev.getAttribute('title')}`)
    await p.keyboard.press('Enter'); await wait(p, 300)
    ok(await focused(p) === 'Previous day' && (await p.locator('.pl-past').count()) === 1, 'and no further')
    await next.focus()
    for (let i = 0; i < 3; i++) { await p.keyboard.press('Enter'); await wait(p, 200) }
    ok(await title() === 'Today' && await focused(p) === 'Next day', `forward to today, focus on ${await focused(p)}`)
    // Two presses as fast as a double click are two days.
    await prev.dblclick(); await wait(p)
    ok(await title() !== 'Yesterday' && await title() !== 'Today', `two quick presses: ${await title()}`)
    await go(p, 'Home'); await set(p, 'Unfinished items', 'Auto-clear'); await go(p, 'Planner'); await prev.click(); await wait(p)
    ok(/back in the list/i.test(await p.getByRole('list', { name: 'Left over' }).innerText()), 'auto-cleared: back in the list')

    // Light, a phone, a wide screen, and much more data: nothing sticks out sideways.
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.pg-main, .pg-side, .agenda-panel')].every(e => e.scrollWidth <= e.clientWidth + 1))
    const base = p.url().split('?')[0]
    for (const [state, mode] of [['', 'light'], ['busy', 'dark'], ['heavy', 'dark']]) {
      await p.evaluate(mode => { const v = JSON.parse(localStorage.getItem('sd.ui.v2')); v.themes.blueprint.mode = mode; localStorage.setItem('sd.ui.v2', JSON.stringify(v)) }, mode)
      for (const [size, width, height] of [['laptop', 1707, 903], ['wide', 2560, 1277], ['narrow', 1101, 800], ['phone', 390, 844]]) {
        await p.setViewportSize({ width, height }); await p.goto(state ? `${base}?state=${state}` : base, { waitUntil: 'networkidle' }); await wait(p, 600)
        ok(await fits(), `Home fits: ${state || 'sample'} ${size}`)
        await go(p, 'Planner')
        ok(await fits(), `today fits: ${state || 'sample'} ${size}`)
        await p.screenshot({ path: path.join(out, `plan-today-${state || mode}-${size}.png`) })
        await p.getByRole('button', { name: 'Previous day' }).click(); await wait(p)
        ok(await fits(), `a past day fits: ${state || 'sample'} ${size}`)
        await p.screenshot({ path: path.join(out, `plan-past-${state || mode}-${size}.png`) })
      }
    }
  },
  /** The words on the first visit of a day, the small arrow afterwards, and what "Pick from" says about the cleared. */
  async flags(p, ok) {
    const old = 'Reply to advisor email', flag = p.locator('.agenda-panel .ro-flag'), mark = p.locator('.agenda-panel .ro-mark')
    const row = p.locator('.agenda-panel .ag', { hasText: old })
    ok(await flag.count() === 1 && /rolled over from yesterday/i.test(await row.innerText()) && await mark.count() === 0, 'first visit: in words, on that row only')
    const name = await row.locator('.tx').boundingBox(), words = await flag.boundingBox()
    ok(words.y >= name.y + name.height - 1 && Math.abs(words.x - name.x) < 1.5, `under the name: ${JSON.stringify([name, words])}`)
    await p.screenshot({ path: path.join(out, 'plan-home-first.png') })
    await go(p, 'Planner')
    ok(await p.locator('.pg-main .ro-flag').count() === 1 && await p.locator('.pg-main .ro-mark').count() === 0, 'the same visit: words on the Planner too')
    await go(p, 'Home')
    ok(await flag.count() === 1, 'and still on Home')
    await p.reload({ waitUntil: 'networkidle' }); await wait(p, 600)
    ok(await flag.count() === 0 && await mark.count() === 1, 'seen: only the arrow')
    ok(await mark.getAttribute('aria-label') === 'Rolled over from yesterday', 'the words for screen readers')
    await mark.hover(); await wait(p, 900)
    ok(await p.locator('.bp-tip').innerText() === 'Rolled over from yesterday', 'and on hover')
    await p.screenshot({ path: path.join(out, 'plan-home-later.png') })
    await go(p, 'Planner')
    const t1 = await p.locator('.pg-main .row.first .t1').boundingBox(), m = await p.locator('.pg-main .ro-mark').boundingBox()
    ok(m.y >= t1.y && m.y + m.height <= t1.y + t1.height + 1, 'after the name, on its line')
    await p.screenshot({ path: path.join(out, 'plan-today-later.png') })

    // Older, long names, and what the plan has cleared.
    await p.evaluate(() => {
      const day = n => { const d = new Date(), x = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getHours() < 3 ? 1 : 0) - n, 12); return [x.toISOString(), x.toLocaleDateString('sv')] }
      const list = []
      for (const [id, n, text] of [['x3', 3, 'Return the calculator that was borrowed from the engineering library before the desk closes for the break'], ['x9', 9, 'Sort notes']]) {
        const [at, on] = day(n)
        list.push({ mid: `a${id}`, at, type: 'todo.add', todo: { id, text, status: 'todo', completedAt: null, sortOrder: 9, createdAt: at, source: 'manual' } }, { mid: `p${id}`, at, type: 'plan.put', ref: `todo:${id}`, day: on, before: null })
      }
      const [at, on] = day(1)
      list.push({ mid: 'mail', at, type: 'plan.put', ref: 'email:m3', day: on, before: null })
      localStorage.setItem('sd.mutations.v1', JSON.stringify(list))
      const v = JSON.parse(localStorage.getItem('sd.ui.v2')); v.planSeen = null; localStorage.setItem('sd.ui.v2', JSON.stringify(v))
    })
    const weekday = new Date(Date.now() - 3 * 864e5).toLocaleDateString('en-US', { weekday: 'long' }), date = new Date(Date.now() - 9 * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    for (const [size, width, height] of [['laptop', 1707, 903], ['narrow', 1101, 800], ['phone', 390, 844]]) {
      await p.evaluate(() => { const v = JSON.parse(localStorage.getItem('sd.ui.v2')); v.planSeen = null; localStorage.setItem('sd.ui.v2', JSON.stringify(v)) })
      await p.setViewportSize({ width, height }); await p.reload({ waitUntil: 'networkidle' }); await wait(p, 600); await go(p, 'Home')
      for (const [seen, how] of [['first', 'in words'], ['later', 'the arrow']]) {
        if (seen === 'later') { await p.reload({ waitUntil: 'networkidle' }); await wait(p, 600) }
        const said = seen === 'first' ? await flag.allInnerTexts() : await mark.evaluateAll(all => all.map(e => e.getAttribute('aria-label')))
        ok(said.join('|').toLowerCase() === ['yesterday', weekday, date, 'yesterday'].map(d => `rolled over from ${d}`).join('|').toLowerCase(), `${size}, ${how}: ${said}`)
        // Nothing is pushed out, and the name keeps the room it has.
        const bad = await p.evaluate(() => [...document.querySelectorAll('.agenda-panel .ag')].filter(r => {
          const box = r.getBoundingClientRect(), due = r.querySelector('.ag-from')?.getBoundingClientRect(), out = r.querySelector('.ag-out').getBoundingClientRect()
          return r.querySelector('.ri').scrollWidth > r.querySelector('.ri').clientWidth + 1 || out.right > box.right + 1 || (due && due.right > out.left + 0.5) || r.querySelector('.cb').getBoundingClientRect().width < r.querySelector('.ri').clientWidth / 2
        }).map(r => r.textContent))
        ok(!bad.length, `${size}, ${how}: squeezed or pushed: ${bad}`)
        await p.screenshot({ path: path.join(out, `plan-home-long-${seen}-${size}.png`), fullPage: size === 'phone' })
      }
    }
    await p.setViewportSize({ width: 1707, height: 903 }); await set(p, 'Unfinished items', 'Auto-clear'); await set(p, 'Past due items', 'Auto-clear'); await go(p, 'Planner')
    const pick = text => p.locator('.pg-side li', { hasText: text }).innerText()
    ok(/Was planned for yesterday/.test(await pick('Reply to advisor email')), `a to-do: ${await pick('Reply to advisor email')}`)
    ok((await pick('Sort notes')).includes(`Was planned for ${date}`), `an old one: ${await pick('Sort notes')}`)
    ok(/due .* · was planned for yesterday/i.test(await pick('Send Priya the lab data')) && await p.locator('.pg-side').getByRole('heading', { name: 'Emails' }).count() === 1, `an email, under Emails: ${await pick('Send Priya the lab data')}`)
    await p.screenshot({ path: path.join(out, 'plan-pick-cleared.png') })
  },
}
/** Where the keyboard is, by its name. */
const focused = p => p.evaluate(() => document.activeElement === document.body ? 'BODY' : document.activeElement.getAttribute('aria-label') || document.activeElement.textContent)

/* --- a real server ------------------------------------------------------------------------------------------------------------ */

async function server_(browser) {
  const app = path.join(tmp, 'app'), PASS = 'made up for tests only', wrong = [], ok = (is, what) => { if (!is) wrong.push(what) }
  process.env.VITE_DATA_SOURCE = 'http'
  await build({ root: web, logLevel: 'error', build: { outDir: path.join(app, 'web', 'dist'), emptyOutDir: true } })
  delete process.env.VITE_DATA_SOURCE
  mkdirSync(path.join(app, 'api'))
  for (const f of readdirSync(api).filter(f => f.endsWith('.py'))) cpSync(path.join(api, f), path.join(app, 'api', f))
  cpSync(path.resolve(web, '../contracts'), path.join(app, 'contracts'), { recursive: true })
  const port = await new Promise(done => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })
  const origin = `http://localhost:${port}`, cwd = path.join(app, 'api'), env = { ...process.env, DATA_DIR: path.join(tmp, 'served'), DASHBOARD_URL: origin, SMTP_HOST: '', SMTP_FROM: '' }
  const running = spawn(python, ['-m', 'uvicorn', 'app:app', '--host', '127.0.0.1', '--port', String(port), '--log-level', 'warning'], { cwd, env, stdio: 'inherit' })
  const contexts = [], device = async () => {
    const c = await browser.newContext({ viewport: { width: 1707, height: 903 }, locale: 'en-US' }); contexts.push(c)
    c.setDefaultTimeout(10_000); c.on('page', p => p.on('pageerror', e => wrong.push(`page error: ${e.message}`)))
    return c.newPage()
  }
  const ready = async p => { await p.locator('.cal-title').waitFor(); await wait(p, 800) }
  try {
    for (let i = 0; !(await fetch(`${origin}/api/health`).then(r => r.ok, () => false)); i++) {
      if (i > 200) throw new Error(`the API did not start (${python})`)
      await new Promise(r => setTimeout(r, 150))
    }
    const link = /\n(http\S+#\S+)/.exec((await promisify(execFile)(python, ['-m', 'login', 'invite'], { cwd, env })).stdout)[1]
    const a = await device()
    await a.goto(link)
    await a.getByLabel('Username', { exact: true }).fill('alex'); await a.getByLabel('Password', { exact: true }).fill(PASS)
    await a.getByRole('button', { name: 'Create account' }).click(); await ready(a)
    const call = (p, method, url, body) => p.evaluate(async ([method, url, body]) => {
      const res = await fetch(`/api${url}`, { method, headers: { 'X-Dashboard-User': JSON.parse(localStorage.getItem('sd.who')), ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) })
      return { status: res.status, body: await res.json() }
    }, [method, url, body])
    const seen = async () => (await call(a, 'GET', '/prefs')).body.prefs?.planSeen
    const settle = async (want, what) => { for (let i = 0; i < 60 && await seen() !== want; i++) await wait(a, 100); ok(await seen() === want, `${what}: planSeen is ${await seen()}, not ${want}`) }

    // Days begin at midnight here, so the dates below mean the same at any hour. A week of made-up plans.
    const at = (n, h = 10) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, h).toISOString() }
    const on = n => new Date(at(n)).toLocaleDateString('sv')
    await call(a, 'PATCH', '/prefs', { planDayStart: 0 })
    let mid = 0
    const list = [], send = (n, h, m) => list.push({ mid: `check-${++mid}`, at: n ? at(n, h) : new Date().toISOString(), ...m })
    const plan = (n, id, text, done) => {
      send(n, 10, { type: 'todo.add', todo: { id, text, status: 'todo', completedAt: null, sortOrder: mid, createdAt: at(n), source: 'manual' } })
      send(n, 10, { type: 'plan.put', ref: `todo:${id}`, day: on(n), before: null })
      if (done) send(n, done, { type: 'todo.setStatus', targetId: id, status: 'completed' })
    }
    send(-5, 9, { type: 'todo.add', todo: { id: 'first', text: 'Unplanned', status: 'todo', completedAt: null, sortOrder: 0, createdAt: at(-5), source: 'manual' } })
    plan(-3, 'water', 'Water the plants', 18); plan(-3, 'gone', 'Thing deleted since', 0)
    send(-3, 20, { type: 'plan.remove', ref: 'todo:water' })
    send(-3, 20, { type: 'plan.put', ref: 'todo:water', day: on(-3), before: null })
    send(-2, 9, { type: 'todo.delete', targetId: 'gone' })
    plan(-1, 'call', 'Call home', 0); plan(-1, 'paper', 'Buy paper', 15)
    const posted = await call(a, 'POST', '/mutations', list)
    ok(posted.status === 200, `changes taken: ${JSON.stringify(posted.body)}`)
    await a.reload(); await ready(a)

    const nav = (p, name) => p.locator('.bp-nav').getByRole('button', { name, exact: true }).click()
    await nav(a, 'Planner'); await wait(a)
    const title = () => a.locator('.pg-main .panel-head h2').innerText(), main = () => a.locator('.pg-main .list-scroll').innerText()
    const prev = a.getByRole('button', { name: 'Previous day' }), next = a.getByRole('button', { name: 'Next day' })
    const weekday = n => new Date(at(n)).toLocaleDateString('en-US', { weekday: 'long' })
    const back = async (name, count, has) => {
      await prev.click(); await wait(a)
      ok(await title() === name, `${await title()}, not ${name}`)
      const said = await a.locator('.pl-right').innerText(), body = await main()
      ok(count ? said.includes(count) : !/resolved/.test(said), `${name}: "${said}", not ${count}`)
      ok(has.every(x => body.toLowerCase().includes(x.toLowerCase())), `${name} shows ${has}: ${body}`)
    }
    await back('Yesterday', '1 of 2 resolved', ['Buy paper', 'Call home', 'Rolled over'])
    await back(weekday(-2), '', ['Nothing was planned this day.'])
    await back(weekday(-3), '1 of 2 resolved', ['Water the plants', 'Thing deleted since'])
    await back(weekday(-4), '', ['Nothing was planned this day.'])
    await back(weekday(-5), '', ['Nothing was planned this day.'])
    ok(await prev.getAttribute('aria-disabled') === 'true' && /^History starts/.test(await prev.getAttribute('title')), 'no further than History')
    await a.mouse.move(0, 0); await prev.hover({ force: true }); await wait(a, 900)
    ok(await a.locator('.bp-tip').count() === 1, 'and says why on hover')
    ok(!await a.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]).includes('Thing deleted since')), 'a past day is kept nowhere in the browser')

    // Slow, fast, and out of reach.
    await a.getByRole('button', { name: 'Back to today' }).click()
    let slow = 1
    await a.route('**/api/plan?**', async route => { if (slow-- > 0) await new Promise(r => setTimeout(r, 1500)); await route.continue() })
    await prev.click(); await wait(a, 250)
    ok((await main()).includes('Loading'), 'says it is loading')
    await prev.click(); await wait(a, 2000)
    ok(await title() === weekday(-2) && (await main()).includes('Nothing was planned'), `the slow answer for yesterday is nobody's: ${await title()}, ${await main()}`)
    await a.unroute('**/api/plan?**'); await a.route('**/api/plan?**', route => route.abort())
    await prev.click(); await wait(a)
    ok((await main()).includes('Can’t reach the server, so this day can’t be shown.'), `out of reach: ${await main()}`)
    await a.screenshot({ path: path.join(out, 'plan-server-offline.png') })
    await a.unroute('**/api/plan?**')
    await next.click(); await wait(a)
    ok(!(await main()).includes('Can’t reach'), 'and shown again once it can be')

    // Two devices: the first to see the day has the words, the next one, a minute later, the arrow.
    await settle(on(0), 'after the first visit')
    await call(a, 'PATCH', '/prefs', { planSeen: on(-1) })
    const signIn = async () => {
      const p = await device()
      await p.goto(origin); await p.getByLabel('Username', { exact: true }).fill('alex'); await p.getByLabel('Password', { exact: true }).fill(PASS)
      await p.getByLabel('Password', { exact: true }).press('Enter'); await ready(p)
      return p
    }
    const b = await signIn()
    ok(await b.locator('.agenda-panel .ro-flag').count() === 1 && /rolled over from yesterday/i.test(await b.locator('.agenda-panel .ro-flag').innerText()), 'the first device to look: in words')
    await settle(on(0), 'seen, for every device')
    const c = await signIn()
    ok(await c.locator('.agenda-panel .ro-flag').count() === 0 && await c.locator('.agenda-panel .ro-mark').count() === 1, 'the next one: the arrow')
    await nav(b, 'Planner'); await wait(b)
    ok(await b.locator('.pg-main .ro-flag').count() === 1, 'the first one keeps its words for the whole visit')
    await b.reload(); await ready(b)
    ok(await b.locator('.agenda-panel .ro-flag').count() === 0 && await b.locator('.agenda-panel .ro-mark').count() === 1, 'and on its next visit the arrow')
  } catch (e) { wrong.push(`${e.message.split('\n').slice(0, 3).join(' ')} at line ${e.stack.match(/plan-check\.mjs:(\d+)/g)?.map(x => x.split(':')[1])}`) }
  for (const c of contexts) await c.close()
  const gone = new Promise(r => running.once('exit', r)); running.kill(); await gone
  report('server', wrong)
}

const browserParts = Object.keys(CHECKS).filter(name => !asked.length || asked.includes(name))
if (!asked.length || asked.includes('weeks')) await weeks().catch(e => report('weeks', [e.message]))
const served = !asked.length || asked.includes('server')
if (browserParts.length || served) {
  delete process.env.VITE_DATA_SOURCE
  const dist = path.join(tmp, 'dist')
  await build({ root: web, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } })
  const sample = await preview({ root: web, build: { outDir: dist }, preview: { port: 0, host: '127.0.0.1' } })
  const browser = await chromium.launch({ channel: 'msedge' })
  const WHEN = { day: '2026-11-04T01:30:00' }
  for (const name of browserParts) {
    const p = await (await browser.newContext({ viewport: { width: 1707, height: 903 }, locale: 'en-US' })).newPage(), wrong = []
    p.setDefaultTimeout(8000); p.on('pageerror', e => wrong.push(e.message))
    try {
      // Only for the hours around 3: with a set clock, Playwright leaves some fades running for ever.
      if (WHEN[name]) await p.clock.setFixedTime(new Date(WHEN[name]))
      await p.goto(sample.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await wait(p, 600)
      await CHECKS[name](p, (is, what) => { if (!is) wrong.push(what) })
    } catch (e) { wrong.push(`${e.message.split('\n').slice(0, 3).join(' ')} at line ${e.stack.match(/plan-check\.mjs:(\d+)/g)?.map(x => x.split(':')[1])}`) }
    report(name, wrong)
    if (wrong.length) await p.screenshot({ path: path.join(out, `plan-fail-${name}.png`) }).catch(() => {})
    await p.context().close()
  }
  if (served) await server_(browser)
  await browser.close(); await sample.close()
}
rmSync(tmp, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
