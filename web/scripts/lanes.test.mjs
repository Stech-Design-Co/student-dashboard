// Events side by side in the calendar's columns: npm test
import test from 'node:test'
import assert from 'node:assert/strict'
import { place } from '../src/components/Calendar/lanes.ts'

const day = new Date(2026, 10, 4), at = (h, m = 0) => new Date(2026, 10, 4, h, m)
const ev = (id, a, b) => ({ id, eventId: id, title: id, startsAt: a, endsAt: b, allDay: false })
const many = n => Array.from({ length: n }, (_, i) => ev(`e${i}`, at(13, i * 5), at(15)))
const ids = l => l.map(p => p.item.id)

test('five at once stay side by side', () => {
  const { placed, rest } = place(many(5), day, 1)
  assert.equal(placed.length, 5); assert.equal(rest.length, 0); assert.ok(placed.every(p => p.lanes === 5 && !p.crowd))
})
test('six at once: the first shows, the rest are counted, none is lost', () => {
  const { placed, rest } = place(many(6), day, 1)
  assert.deepEqual(ids(placed), ['e0']); assert.deepEqual(rest.map(r => r.items.length), [5])
  assert.equal(Math.round(rest[0].top * 14.4), 785); assert.equal(Math.round((rest[0].top + rest[0].height) * 14.4), 900)
  assert.equal(place(many(6), day, 2).placed.length, 2)
})
test('day view leaves nothing out', () => assert.equal(place(many(9), day).placed.length, 9))
test('the open event always shows', () => {
  const { placed, rest } = place(many(7), day, 1, i => i.id === 'e4')
  assert.deepEqual(ids(placed), ['e4']); assert.equal(rest[0].items.length, 6)
})
test('a crowd is counted per stretch, and other events that day are left alone', () => {
  const list = [ev('long', at(9), at(18)), ...Array.from({ length: 5 }, (_, i) => ev(`am${i}`, at(10), at(11))), ev('pm', at(16), at(17)), ev('night', at(20), at(21))]
  const { placed, rest } = place(list, day, 1)
  assert.deepEqual(ids(placed), ['long', 'night']); assert.deepEqual(rest.map(r => r.items.length), [5, 1]); assert.equal(placed[1].crowd, false)
})
