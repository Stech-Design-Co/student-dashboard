// npm test: saving, damaged data, undo, two tabs, and the outbox against a fake API.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

const disk = new Map(), listeners = new Set()
let full = false, room = Infinity // room: the most characters all keys together may hold
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: k => disk.get(k) ?? null,
  setItem(k, v) { if (full || [...disk].reduce((n, [key, x]) => n + (key === k ? 0 : x.length), String(v).length) > room) throw new Error('QuotaExceededError'); disk.set(k, String(v)); for (const f of listeners) f({ key: k, newValue: String(v) }) },
} })
const hidden = [] // what the newest sources do when the page closes
globalThis.addEventListener = (type, f) => { if (type === 'storage') listeners.add(f); if (type === 'pagehide') hidden.push(f) }
globalThis.removeEventListener = (_t, f) => listeners.delete(f)
globalThis.location = { search: '' }
globalThis.setInterval = () => 0 // HttpSource's retry timer would keep the test running
console.warn = () => {}

const { MockSource } = await import('../src/data/mock/source.ts')
const { HttpSource } = await import('../src/data/http/source.ts')
const { applyMutation } = await import('../src/data/reduce.ts')
const { readJson, writeJson } = await import('../src/data/storage.ts')

const LOG = 'sd.mutations.v1', OUT = 'sd.outbox.v1'
const at = '2026-12-22T10:00:00Z'
const todo = n => ({ mid: `m${n}`, at, type: 'todo.add', todo: { id: `t${n}`, text: `Task ${n}`, status: 'todo', completedAt: null, sortOrder: 0, createdAt: at, source: 'manual' } })
const mids = s => s.pending().map(m => m.mid)
const settle = () => new Promise(r => setTimeout(r, 10))
beforeEach(() => { disk.clear(); listeners.clear(); hidden.length = 0; full = false; room = Infinity })

test('two tabs: neither loses the other’s changes, and each hears about them', async () => {
  const a = new MockSource(), b = new MockSource(), heard = []
  b.watch(l => heard.push(l.map(m => m.mid)))
  await a.commit(todo(1)); await b.commit(todo(2)); await a.commit(todo(3))
  assert.deepEqual(mids(new MockSource()), ['m1', 'm2', 'm3'])
  assert.deepEqual(heard[0], ['m1'])
})

test('the same change made twice counts once', async () => {
  const base = await new MockSource().load(), once = applyMutation(base, todo(1))
  assert.deepEqual(applyMutation(once, todo(1)), once)
  const done = { mid: 'x', at, type: 'todo.setStatus', targetId: 't1', status: 'completed' }
  assert.deepEqual(applyMutation(applyMutation(once, done), done), applyMutation(once, done))
})

test('undoing a delete brings the event back as it was, also when two tabs both undo', async () => {
  const base = await new MockSource().load(), event = base.events[0]
  const gone = applyMutation(base, { mid: 'd', at, type: 'event.delete', targetId: event.id })
  assert.ok(!gone.events.some(e => e.id === event.id))
  const back = [1, 2].reduce((s, n) => applyMutation(s, { mid: `u${n}`, at, type: 'event.add', event }), gone)
  assert.deepEqual(back.events.filter(e => e.id === event.id), [event])
})

test('classes: renamed with their work, joined, and removed without touching it', async () => {
  const base = await new MockSource().load()
  const run = (s, ...list) => list.reduce((x, m, i) => applyMutation(x, { mid: `c${i}`, at, ...m }), s)
  const kept = run(base, { type: 'class.add', name: 'Art' }, { type: 'class.add', name: 'Art' }, { type: 'class.add', name: 'Physics' })
  assert.deepEqual(kept.classes, ['Art', 'Physics'])
  const joined = run(kept, { type: 'class.rename', from: 'Physics', to: 'Art' })
  assert.deepEqual(joined.classes, ['Art'])
  assert.ok([...joined.assignments, ...joined.exams].every(x => x.course !== 'Physics'))
  assert.equal(joined.exams.find(e => e.id === 'ex-2').course, 'Art')
  assert.deepEqual(run(joined, { type: 'class.rename', from: 'Nothing', to: 'Else' }), joined)
  const removed = run(joined, { type: 'class.remove', name: 'Art' })
  assert.deepEqual([removed.classes, removed.exams], [[], joined.exams])
})

test('a planned to-do deleted and brought back is still in the plan', async () => {
  const base = applyMutation(await new MockSource().load(), todo(1))
  const planned = applyMutation(base, { mid: 'p', at, type: 'plan.put', ref: 'todo:t1', day: '2026-12-22', before: null })
  const gone = applyMutation(planned, { mid: 'd', at, type: 'todo.delete', targetId: 't1' })
  assert.ok(!gone.todos.some(t => t.id === 't1'))
  const back = applyMutation(gone, { ...todo(1), mid: 'u' })
  assert.ok(back.todos.some(t => t.id === 't1') && back.plan.some(x => x.ref === 'todo:t1'))
})

test('damaged log: keeps what is readable, sets the original aside, never throws', async () => {
  for (const raw of ['{oops', '"text"', '{"a":1}', 'null', '5']) {
    disk.clear(); disk.set(LOG, raw)
    const s = new MockSource(); assert.deepEqual(s.pending(), [])
    if (raw !== 'null') assert.equal(disk.get(`${LOG}.damaged`), raw)
    await s.commit(todo(1)); assert.deepEqual(mids(s), ['m1'])
  }
  const bad = [null, 7, {}, { mid: 'q', at, type: 'todo.add' }, { mid: 'q', at, type: 'assignment.reorder' }, { mid: 'q', at, type: 'nope' },
    { mid: 'q', at, type: 'event.add', event: { id: 'e', title: 'x', startsAt: 'soon', endsAt: 'later' } }, { mid: 'q', at, type: 'event.update', targetId: 'e', patch: { startsAt: 'x' } }]
  const raw = JSON.stringify([...bad, todo(1)]); disk.clear(); disk.set(LOG, raw)
  assert.deepEqual(mids(new MockSource()), ['m1'])
  assert.equal(disk.get(`${LOG}.damaged`), raw)
})

test('full or blocked storage: changes last until the page closes, and are stored once there is room', async () => {
  writeJson(LOG, []); full = true
  const s = new MockSource(); await s.commit(todo(1)); await s.commit(todo(2))
  assert.deepEqual(mids(s), ['m1', 'm2'])
  full = false; await s.commit(todo(3))
  assert.equal(JSON.parse(disk.get(LOG)).length, 3)
  assert.deepEqual(readJson('missing', 'fallback'), 'fallback')
})

test('storage full for a while in one tab: another tab’s change made meanwhile survives', async () => {
  const s = new MockSource(); await s.commit(todo(1)); full = true; await s.commit(todo(2)); full = false
  disk.set(LOG, JSON.stringify([...JSON.parse(disk.get(LOG)), todo(3)])) // the other tab
  await s.commit(todo(4))
  assert.deepEqual(JSON.parse(disk.get(LOG)).map(m => m.mid).sort(), ['m1', 'm2', 'm3', 'm4'])
})

const reply = (status, body) => ({ status, ok: status === 200, json: async () => body })
test('outbox: a refused change is set aside and the rest still save', async () => {
  const saved = []
  globalThis.fetch = async (_u, o) => {
    const list = JSON.parse(o.body)
    if (list.some(m => m.mid === 'm2')) return reply(422, { detail: ['no'] })
    saved.push(...list.map(m => m.mid)); return reply(200, { acknowledged: list.map(m => m.mid) })
  }
  disk.set(OUT, JSON.stringify([todo(1), todo(2), todo(3)]))
  const s = new HttpSource(); await settle()
  assert.deepEqual(saved, ['m1', 'm3']); assert.deepEqual(mids(s), [])
  assert.deepEqual(JSON.parse(disk.get('sd.refused.v1')).map(m => m.mid), ['m2'])
})

test('outbox: kept while the API is down; changes made during a send go out right after', async () => {
  globalThis.fetch = async () => { throw new Error('down') }
  const s = new HttpSource(); await s.commit(todo(1)); assert.deepEqual(mids(s), ['m1'])
  globalThis.fetch = async () => reply(500, {}); await s.commit(todo(2)); assert.deepEqual(mids(s), ['m1', 'm2'])
  const sent = []
  globalThis.fetch = async (_u, o) => { const l = JSON.parse(o.body).map(m => m.mid); sent.push(l); await settle(); return reply(200, { acknowledged: l }) }
  const slow = s.commit(todo(3)); await s.commit(todo(4)); await slow
  assert.deepEqual(sent, [['m1', 'm2', 'm3'], ['m4']]); assert.deepEqual(mids(s), [])
})

test('outbox: a long one goes in parts, waits while the server says so, and nothing is lost or refused', async () => {
  let ticks; const every = globalThis.setInterval; Object.defineProperty(navigator, 'onLine', { configurable: true, value: true }); globalThis.setInterval = f => { ticks = f; return 0 }
  const saved = []; let busy = false
  globalThis.fetch = async (_u, o) => {
    if (!o?.body) return reply(404, {}) // only the changes are looked at here
    if (busy) return reply(429, { detail: ['try again in 20 seconds'] })
    const l = JSON.parse(o.body).map(m => m.mid).slice(0, 2) // it takes two at a time, and after four it has had enough
    saved.push(...l); busy = saved.length % 4 === 0
    return reply(200, { acknowledged: l })
  }
  const all = Array.from({ length: 11 }, (_, n) => `m${n + 1}`)
  disk.set(OUT, JSON.stringify(all.map((_, n) => todo(n + 1))))
  const s = new HttpSource(); globalThis.setInterval = every; await settle()
  assert.deepEqual([saved.length, mids(s)], [4, all.slice(4)])
  await s.commit(todo(12)); assert.deepEqual([saved.length, mids(s)], [4, [...all.slice(4), 'm12']]) // still busy: a new one waits with the rest
  for (let n = 0; n < 2; n++) { busy = false; ticks(); await settle() } // what the page does every half minute
  assert.deepEqual([saved, mids(s), s.refused()], [[...all, 'm12'], [], []])
})

const LAST = 'sd.last.v1'
const real = async (title = 'Real class') => { const s = await new MockSource().load(); return { ...s, events: [{ ...s.events[0], id: 'real', title }], todos: [] } }
/** A fake API: holds a snapshot, applies what it's sent, refuses the mids in `no`. */
const api = (snapshot, no = {}) => {
  const st = { snapshot, down: false }
  globalThis.fetch = async (url, o) => {
    if (st.down) throw new Error('down')
    if (!o?.body) return reply(200, structuredClone(st.snapshot))
    const list = JSON.parse(o.body), bad = list.find(m => no[m.mid])
    if (bad) return reply(422, { detail: no[bad.mid] })
    st.snapshot = list.reduce(applyMutation, st.snapshot)
    return reply(200, { acknowledged: list.map(m => m.mid) })
  }
  return st
}

test('load: an answer that is not a snapshot, with nothing saved: fails, and says it is offline', async () => {
  for (const body of [{}, null, { assignments: [] }]) {
    globalThis.fetch = async () => reply(200, body)
    const s = new HttpSource()
    await assert.rejects(s.load()); assert.deepEqual(s.offline, { since: null })
  }
})

test('API down at load: the last real data, with its age, including changes sent since', async () => {
  const server = api(await real())
  const first = new HttpSource(); await first.load(); assert.equal(first.offline, null)
  await first.commit(todo(1)); assert.deepEqual(mids(first), [])
  server.down = true
  const s = new HttpSource(), snap = await s.load()
  assert.deepEqual(snap.events.map(e => e.title), ['Real class'])
  assert.deepEqual(snap.todos.map(t => t.id), ['t1'])
  assert.ok(Math.abs(Date.now() - Date.parse(s.offline.since)) < 5000)
})

test('API back: newest data, nothing made in between is lost', async () => {
  const server = api(await real()); await new HttpSource().load(); server.down = true
  const s = new HttpSource(); await s.load(); await s.commit(todo(1)); assert.deepEqual(mids(s), ['m1'])
  server.down = false; server.snapshot = await real('Changed meanwhile')
  let told = 0; s.subscribe(() => told++)
  const snap = await s.load(); await settle()
  assert.equal(snap.events[0].title, 'Changed meanwhile'); assert.equal(s.offline, null); assert.ok(told)
  assert.deepEqual(server.snapshot.todos.map(t => t.id), ['t1']); assert.deepEqual(mids(s), [])
})

test('a change the API took while the page was loading is in the saved copy', async () => {
  const server = api(await real()), fast = globalThis.fetch
  globalThis.fetch = async (u, o) => { const r = await fast(u, o); if (!o?.body) await new Promise(f => setTimeout(f, 20)); return r }
  const s = new HttpSource(), loading = s.load(); await s.commit(todo(1)); await loading
  server.down = true
  assert.deepEqual((await new HttpSource().load()).todos.map(t => t.id), ['t1'])
})

test('a damaged saved copy is not shown', async () => {
  for (const raw of ['{oops', '5', '{"at":"x","snapshot":{}}', JSON.stringify({ at, snapshot: { ...(await real()), events: [null] } })]) {
    disk.clear(); disk.set(LAST, raw); globalThis.fetch = async () => { throw new Error('down') }
    const s = new HttpSource(); await assert.rejects(s.load()); assert.deepEqual(s.offline, { since: null })
  }
})

test('the API stops answering after the page loaded: says so', async () => {
  const server = api(await real()), s = new HttpSource(); await s.load(); server.down = true
  await s.commit(todo(1)); assert.ok(s.offline?.since)
})

test('refused changes: kept with the reason, tried again, discarded', async () => {
  const no = { m1: ['0/todo/text: too long'], m2: ['x'] }
  api(await real(), no)
  const s = new HttpSource(); await s.load(); let told = 0; s.subscribe(() => told++)
  await s.commit(todo(1)); await s.commit(todo(2)); assert.ok(told)
  assert.deepEqual(s.refused().map(r => [r.mid, r.why]), [['m1', ['0/todo/text: too long']], ['m2', ['x']]])
  await s.retry('m1'); assert.deepEqual(s.refused().map(r => r.mid).sort(), ['m1', 'm2']) // still refused, still there
  delete no.m1
  await s.retry('m1'); assert.deepEqual(s.refused().map(r => r.mid), ['m2']); assert.deepEqual(mids(s), [])
  s.discard('m2'); assert.deepEqual(s.refused(), [])
  disk.set('sd.refused.v1', JSON.stringify([todo(3)])) // from before reasons were kept
  assert.deepEqual(s.refused().map(r => [r.mid, r.why]), [['m3', []]])
})

test('trying a refused change again while the API is down keeps it', async () => {
  const no = { m1: ['x'] }, server = api(await real(), no), s = new HttpSource()
  await s.commit(todo(1)); server.down = true; await s.retry('m1')
  assert.deepEqual([...mids(s), ...s.refused().map(r => r.mid)], ['m1'])
})

test('no room to keep a refused change: it stays in the outbox, and is not lost when the page closes', async () => {
  const no = { m1: ['x'.repeat(400)] }; api(await real(), no)
  const s = new HttpSource(); disk.set(OUT, JSON.stringify([todo(1)])); room = [...disk.values()].join('').length + 50
  await s.commit(todo(2)); await settle()
  assert.ok(`${disk.get(OUT)}${disk.get('sd.refused.v1')}`.includes('"m1"'))
  room = Infinity; delete no.m1
  const next = new HttpSource(); await settle(); assert.deepEqual([...mids(next), ...next.refused().map(r => r.mid)], [])
})

test('no room to try a refused change again: it stays in the refused list until the API has it', async () => {
  const no = { m1: ['x'] }, server = api(await real(), no), s = new HttpSource()
  await s.commit(todo(1)); server.down = true; full = true; await s.retry('m1')
  assert.ok(disk.get('sd.refused.v1').includes('"m1"'))
  full = false; server.down = false; delete no.m1; await s.retry('m1')
  assert.deepEqual([...mids(s), ...s.refused().map(r => r.mid)], []); assert.equal(server.snapshot.todos.length, 1)
})

test('two tabs: a slow load does not push another tab’s change out of the saved copy', async () => {
  const server = api(await real()), fast = globalThis.fetch
  await new HttpSource().load()
  globalThis.fetch = async (u, o) => { const r = await fast(u, o); if (!o?.body) await new Promise(f => setTimeout(f, 30)); return r }
  const a = new HttpSource(), b = new HttpSource(), loading = a.load()
  await new Promise(f => setTimeout(f, 5)); await b.commit(todo(1)); await loading
  server.down = true
  assert.deepEqual((await new HttpSource().load()).todos.map(t => t.id), ['t1'])
})

test('a change sent while the page loads: the newest data is still saved for offline', async () => {
  const server = api(await real('Before')); await new HttpSource().load(); server.snapshot = await real('After')
  const fast = globalThis.fetch
  globalThis.fetch = async (u, o) => { const r = await fast(u, o); if (!o?.body) await new Promise(f => setTimeout(f, 20)); return r }
  const s = new HttpSource(), loading = s.load(); await new Promise(f => setTimeout(f, 5)); await s.commit(todo(1)); await loading; server.down = true
  const snap = await new HttpSource().load()
  assert.deepEqual([snap.events[0].title, snap.todos.map(t => t.id)], ['After', ['t1']])
})

test('no room, then discarded: it is gone for good, also from the outbox', async () => {
  const no = { m1: ['x'] }, server = api(await real(), no), s = new HttpSource()
  await s.commit(todo(1)); server.down = true; full = true; await s.retry('m1'); s.discard('m1')
  assert.deepEqual([...mids(s), ...s.refused().map(r => r.mid)], [])
})

/** A fake /profile beside a fake /snapshot; `st.sent` is every PATCH. */
const profileApi = async profile => {
  const snapshot = await real(), st = { profile: { name: null, school: null, timeZone: null, ...profile }, sent: [], status: 200 }
  globalThis.fetch = async (url, o) => {
    if (!url.endsWith('/profile')) return reply(200, structuredClone(snapshot))
    if (o?.method === 'PATCH') { if (st.status !== 200) return reply(st.status, { detail: ['no'] }); const p = JSON.parse(o.body); st.sent.push(p); Object.assign(st.profile, p) }
    return reply(200, { ...st.profile })
  }
  return st
}
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone

test('profile, first visit: the server gets the name and time zone it lacks, once', async () => {
  disk.set('sd.ui.v2', JSON.stringify({ name: 'Ada' }))
  const server = await profileApi(), s = new HttpSource(); await s.load(); await settle()
  assert.deepEqual(server.sent, [{ name: 'Ada', timeZone: zone }]); assert.equal(s.profile.name, 'Ada')
  server.profile.name = null // cleared elsewhere: it stays cleared
  await s.load(); await settle(); assert.equal(server.sent.length, 1); assert.equal(s.profile.name, null)
})

test('profile: no name of your own sends none, and the server’s own is left alone', async () => {
  disk.set('sd.ui.v2', JSON.stringify({ name: '' }))
  let server = await profileApi(); await new HttpSource().load(); await settle()
  assert.deepEqual(server.sent, [{ timeZone: zone }])
  disk.clear(); disk.set('sd.ui.v2', JSON.stringify({ name: 'Old' }))
  server = await profileApi({ name: 'Theirs', timeZone: 'UTC' }); const s = new HttpSource(); await s.load(); await settle()
  assert.deepEqual(server.sent, []); assert.equal(s.profile.name, 'Theirs')
})

test('profile: a change in one tab reaches the other', async () => {
  await profileApi({ name: 'Ada', timeZone: 'UTC' }); const a = new HttpSource(), b = new HttpSource(); await a.load(); await settle()
  let told = 0; b.subscribe(() => told++)
  await a.saveProfile({ name: 'Bo' })
  assert.equal(b.profile.name, 'Bo'); assert.ok(told)
})

test('profile: kept for offline, and a save that fails says why and changes nothing', async () => {
  const server = await profileApi({ name: 'Ada', timeZone: 'UTC' }), s = new HttpSource(); await s.load(); await settle()
  assert.equal(await s.saveProfile({ school: 'Night school' }), null)
  server.status = 422; assert.match(await s.saveProfile({ school: 'x' }), /didn’t accept/)
  globalThis.fetch = async () => { throw new Error('down') }
  assert.match(await s.saveProfile({ name: 'Bo' }), /can’t be reached/)
  assert.deepEqual(new HttpSource().profile, { name: 'Ada', school: 'Night school', timeZone: 'UTC' })
})

test('refused changes in plain words', async () => {
  const { describe, plainWhy } = await import('../src/data/refused.ts')
  const snap = await real(), up = patch => ({ mid: 'x', at, type: 'event.update', targetId: 'real', patch })
  assert.equal(describe(todo(1), snap), 'Add the task “Task 1”')
  assert.equal(describe(up({ title: 'Gym' }), snap), 'Rename “Real class” to “Gym”')
  assert.equal(describe(up({ startsAt: at }), snap), 'Change the time of “Real class”')
  assert.equal(describe({ mid: 'x', at, type: 'event.delete', targetId: 'gone' }, snap), 'Delete an event that is gone')
  assert.equal(plainWhy(["0/event/startsAt: 'soon' is not a 'date-time'"]), 'A date or time in it isn’t valid.')
  assert.equal(plainWhy(["0/todo: 'createdAt' is a required property"]), 'A part of it is missing.')
  assert.equal(plainWhy([]), 'The server didn’t accept what’s in it.')
})

/** A fake /prefs that merges as the API does; `st.sent` is every PATCH. */
const prefsApi = (prefs = {}, snapshot = null) => {
  const st = { prefs, sent: [], asked: 0, down: false, status: 200, wait: 0 }
  globalThis.fetch = async (url, o) => {
    if (st.down) throw new Error('down')
    if (url.endsWith('/snapshot')) return reply(200, structuredClone(snapshot))
    if (url.endsWith('/profile')) return reply(200, { name: null, school: null, timeZone: null })
    st.asked++
    if (o?.method === 'PATCH') {
      if (st.status !== 200) return reply(st.status, { detail: ['no'] })
      const p = JSON.parse(o.body); st.sent.push(p); st.prefs = overlay(st.prefs, p)
    }
    const answer = structuredClone({ prefs: st.prefs })
    await new Promise(r => setTimeout(r, st.wait))
    return reply(200, answer)
  }
  return st
}
const { diff, overlay } = await import('../src/data/prefs.ts')
const DEFAULT = { accent: 'steel', order: { exams: [], emails: [] }, hiddenCalendars: [], themes: { blueprint: { mode: 'dark', layout: null }, liquid: { glass: 50 } }, usageWarn: 60, usageCrit: 80 }
/** As DataProvider reads a saved copy, in short. */
const clean = v => overlay(DEFAULT, Object.fromEntries(Object.entries(v).filter(([k]) => k in DEFAULT)))
const UI = 'sd.ui.v2'
const saved = () => JSON.parse(disk.get(UI))
/** The source with its page: writes the local copy as DataProvider does, `later` sends without waiting for the pause. */
const page = () => {
  const s = new HttpSource(), p = { s, told: 0 }
  if (!disk.has(UI)) disk.set(UI, JSON.stringify({ name: 'Ada', ...DEFAULT }))
  s.syncPrefs(clean, () => p.told++)
  p.change = patch => { disk.set(UI, JSON.stringify(overlay(saved(), patch))); s.savePrefs() }
  return p
}
const pause = () => new Promise(r => setTimeout(r, 850))

test('prefs: what changed, pairs together, and laid over another copy', () => {
  assert.equal(diff(DEFAULT, structuredClone(DEFAULT)), null)
  const mine = overlay(DEFAULT, { usageWarn: 70, hiddenCalendars: ['a'], themes: { blueprint: { mode: 'light' } } })
  assert.deepEqual(diff(DEFAULT, mine), { usageWarn: 70, usageCrit: 80, hiddenCalendars: ['a'], themes: { blueprint: { mode: 'light' } } })
  assert.equal(overlay(mine, { themes: { liquid: { glass: 1 } } }).themes.blueprint.mode, 'light')
})

test('prefs, first visit: an empty server gets this browser’s, without the name; then nothing more to say', async () => {
  disk.set(UI, JSON.stringify({ name: 'Ada', ...DEFAULT, accent: 'teal' }))
  const server = prefsApi(); page(); await pause(); await settle()
  assert.deepEqual(server.sent, [{ accent: 'teal' }])
  const again = page(); await pause(); assert.equal(server.sent.length, 1); assert.equal(again.told, 0)
})

test('prefs, first visit: the server’s win, and what it was never told stays and is sent', async () => {
  disk.set(UI, JSON.stringify({ name: 'Ada', ...DEFAULT, accent: 'teal', usageWarn: 10 }))
  const server = prefsApi({ accent: 'amber' }), p = page(); await settle()
  assert.equal(p.told, 1); assert.deepEqual(saved(), { name: 'Ada', ...DEFAULT, accent: 'amber', usageWarn: 10 })
  await pause(); assert.deepEqual(server.sent, [{ usageWarn: 10, usageCrit: 80 }])
})

test('prefs: your arrangement outlives a server that was reset and told something else first', async () => {
  const mine = { themes: { blueprint: { layout: [{ w: 1 }] } } }
  const server = prefsApi({ accent: 'amber' }), a = page(); await settle(); a.change(mine); await pause()
  server.prefs = { themes: { blueprint: { mode: 'light' } } }; page(); await settle(); await pause()
  assert.deepEqual(saved().themes.blueprint, { mode: 'light', layout: [{ w: 1 }] })
  assert.deepEqual(server.prefs, { accent: 'amber', themes: { blueprint: { mode: 'light', layout: [{ w: 1 }] } } })
})

test('prefs: a lost or unreadable copy here takes the server’s, and sends no defaults', async () => {
  for (const broken of [null, '{"themes":', '[]']) {
    disk.clear(); const server = prefsApi({ accent: 'amber', usageWarn: 30 }); page(); await settle()
    if (broken === null) disk.delete(UI); else disk.set(UI, broken)
    for (const f of hidden) f() // closing the page tells the server nothing either
    await settle()
    page(); await settle(); await pause()
    assert.deepEqual([saved().accent, saved().usageWarn, server.sent], ['amber', 30, []])
  }
})

test('prefs: a change made while the answer was under way wins, the rest is taken', async () => {
  const server = prefsApi({ accent: 'amber', usageWarn: 30 }); server.wait = 30
  const p = page(); p.change({ accent: 'coral' }); await new Promise(r => setTimeout(r, 60))
  assert.equal(saved().accent, 'coral'); assert.equal(saved().usageWarn, 30)
  await pause(); assert.deepEqual(server.sent, [{ accent: 'coral' }])
})

test('prefs: changes wait for a pause and go as one', async () => {
  const server = prefsApi({ accent: 'amber' }), p = page(); await settle()
  for (let w = 61; w < 70; w++) p.change({ usageWarn: w })
  assert.equal(server.sent.length, 0); await pause()
  assert.deepEqual(server.sent, [{ usageWarn: 69, usageCrit: 80 }])
})

test('prefs: two browsers changing different things keep both', async () => {
  const server = prefsApi({ accent: 'amber' }, await real()), a = page(); await settle()
  server.prefs = overlay(server.prefs, { themes: { liquid: { glass: 5 } } }) // the other device
  a.change({ themes: { blueprint: { mode: 'light' } } }); await pause()
  assert.deepEqual(server.sent, [{ themes: { blueprint: { mode: 'light' } } }])
  assert.deepEqual(saved().themes, { blueprint: { mode: 'light', layout: null }, liquid: { glass: 5 } })
  server.prefs.accent = 'sage'; await a.s.load(); await settle()
  assert.equal(saved().accent, 'sage'); assert.equal(server.sent.length, 1)
})

test('prefs: made offline, sent after a reload; closing the page sends at once', async () => {
  const server = prefsApi({ accent: 'amber' }), a = page(); await settle()
  server.down = true; a.change({ accent: 'coral' }); await pause()
  server.down = false; page(); await settle()
  assert.deepEqual(server.sent, [{ accent: 'coral' }])
  const c = page(); await settle(); c.change({ usageWarn: 20 })
  for (const f of hidden) f()
  await settle(); assert.deepEqual(server.sent.at(-1), { usageWarn: 20, usageCrit: 80 })
})

test('prefs: offline from the very first start, then the server has some', async () => {
  const server = prefsApi({ accent: 'amber', usageWarn: 30 }); server.down = true
  const a = page(); a.change({ accent: 'coral' }); await pause()
  server.down = false; page(); await settle(); await pause()
  assert.deepEqual([saved().accent, saved().usageWarn, server.prefs.accent], ['coral', 30, 'coral'])
})

test('prefs: what the server refuses is not sent again and again', async () => {
  const server = prefsApi({ accent: 'amber' }), a = page(); await settle()
  server.status = 413; a.change({ accent: 'coral' }); await pause()
  const n = server.asked; await pause(); assert.equal(server.asked, n)
  server.status = 200; page(); await settle(); assert.equal(saved().accent, 'amber') // the server's, on the next visit
})
