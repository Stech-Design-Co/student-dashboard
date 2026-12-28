// The daily plan's days. weeks: 60 random weeks of planning, made with the real reducer and sent to the real server, and every past
// day it tells of is what planView showed that evening (no browser). The others use the app on sample data, in a real browser.
// Everything is made up and runs in a temporary folder; no data of yours is touched.
// npm run plan:check [weeks settings day moves]   Pictures land in .shots/plan-*.png.
// Needs Python with api/requirements.txt (api/.venv, or PYTHON=...).
import { chromium } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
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
  const zone = process.env.TZ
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
  if (zone === undefined) delete process.env.TZ
  else process.env.TZ = zone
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
/** Whether Today's plan shows a Done section: folded away it stays in the page, but says nothing. */
const done = async p => /done · \d/i.test(await p.locator('.agenda-panel').innerText())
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
}

const browserParts = Object.keys(CHECKS).filter(name => !asked.length || asked.includes(name))
if (!asked.length || asked.includes('weeks')) await weeks().catch(e => report('weeks', [e.message]))
if (browserParts.length) {
  delete process.env.VITE_DATA_SOURCE
  const dist = path.join(tmp, 'dist')
  await build({ root: web, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } })
  const server = await preview({ root: web, build: { outDir: dist }, preview: { port: 0, host: '127.0.0.1' } })
  const browser = await chromium.launch({ channel: 'msedge' })
  const WHEN = { day: '2026-11-04T01:30:00' }
  for (const name of browserParts) {
    const p = await (await browser.newContext({ viewport: { width: 1707, height: 903 }, locale: 'en-US' })).newPage(), wrong = []
    p.setDefaultTimeout(8000); p.on('pageerror', e => wrong.push(e.message))
    try {
      // Only for the hours around 3: with a set clock, Playwright leaves some fades running for ever.
      if (WHEN[name]) await p.clock.setFixedTime(new Date(WHEN[name]))
      await p.goto(server.resolvedUrls.local[0], { waitUntil: 'networkidle' }); await wait(p, 600)
      await CHECKS[name](p, (is, what) => { if (!is) wrong.push(what) })
    } catch (e) { wrong.push(`${e.message.split('\n').slice(0, 3).join(' ')} at line ${e.stack.match(/plan-check\.mjs:(\d+)/g)?.map(x => x.split(':')[1])}`) }
    report(name, wrong)
    if (wrong.length) await p.screenshot({ path: path.join(out, `plan-fail-${name}.png`) }).catch(() => {})
    await p.context().close()
  }
  await browser.close(); await server.close()
}
rmSync(tmp, { recursive: true, force: true })
process.exit(failed ? 1 : 0)
