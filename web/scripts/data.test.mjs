// npm test: saving, damaged data, undo, two tabs, and the outbox against a fake API.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'

const disk = new Map(), listeners = new Set()
let full = false
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: k => disk.get(k) ?? null,
  setItem(k, v) { if (full) throw new Error('QuotaExceededError'); disk.set(k, String(v)); for (const f of listeners) f({ key: k, newValue: String(v) }) },
} })
globalThis.addEventListener = (type, f) => { if (type === 'storage') listeners.add(f) }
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
beforeEach(() => { disk.clear(); listeners.clear(); full = false })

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

test('load: anything that is not a snapshot falls back to sample data and says so', async () => {
  for (const body of [{}, null, { assignments: [] }]) {
    globalThis.fetch = async () => reply(200, body)
    const s = new HttpSource(); const snap = await s.load()
    assert.ok(snap.assignments.length && s.offline)
  }
})
