// npm test: changing an event's time, and how old usage numbers are. New York, where the clocks change on Mar 8 and Nov 1, 2026.
process.env.TZ = 'America/New_York'
import { test } from 'node:test'
import assert from 'node:assert/strict'
const { editDraft, readDraft, toDraft } = await import('../src/components/Calendar/eventTime.ts')

const { fmtReceived, oldText } = await import('../src/data/derive.ts')

const ev = (startsAt, endsAt, allDay = false) => ({ id: 'e', title: 'x', startsAt, endsAt, allDay, calendarId: 'c', kind: 'class', source: 'mock' })
const change = (e, ...patches) => readDraft(patches.reduce(editDraft, toDraft(e)), e)
const lab = ev('2026-11-04T14:00:00-05:00', '2026-11-04T16:00:00-05:00')

test('nothing changed saves nothing', () => {
  for (const e of [lab, ev('2026-11-04T00:00:00-05:00', '2026-11-06T00:00:00-05:00', true), ev('2026-11-04T23:00:00-05:00', '2026-11-05T00:00:00-05:00')]) assert.deepEqual(change(e), { patch: null })
})
test('moving the start keeps the length', () => {
  assert.deepEqual(change(lab, { startTime: '15:30' }).patch, { startsAt: '2026-11-04T15:30:00-05:00', endsAt: '2026-11-04T17:30:00-05:00', allDay: false })
  assert.equal(change(lab, { startTime: '23:00' }).patch.endsAt, '2026-11-05T01:00:00-05:00')
  assert.equal(change(lab, { startDate: '2026-12-31' }).patch.endsAt, '2026-12-31T16:00:00-05:00')
})
test('an end before or at the start is refused', () => {
  for (const endTime of ['13:00', '14:00']) assert.match(change(lab, { endTime }).error, /after the start/)
  assert.match(change(lab, { endDate: '2026-11-03' }).error, /after the start/)
})
test('midnight', () => {
  assert.equal(change(lab, { endTime: '00:00' }).patch.endsAt, '2026-11-05T00:00:00-05:00')
  assert.equal(change(lab, { endDate: '2026-11-05', endTime: '00:30' }).patch.endsAt, '2026-11-05T00:30:00-05:00')
  assert.match(change(lab, { startTime: '00:00', }, { endTime: '00:00' }).patch.endsAt, /^2026-11-05T00:00/)
})
test('all-day, there and back', () => {
  assert.deepEqual(change(lab, { allDay: true }).patch, { startsAt: '2026-11-04T00:00:00-05:00', endsAt: '2026-11-05T00:00:00-05:00', allDay: true })
  assert.equal(change(ev('2026-11-04T20:00:00-05:00', '2026-11-05T00:00:00-05:00'), { allDay: true }).patch.endsAt, '2026-11-05T00:00:00-05:00')
  const day = ev('2026-11-04T00:00:00-05:00', '2026-11-05T00:00:00-05:00', true)
  assert.deepEqual(change(day, { allDay: false }).patch, { startsAt: '2026-11-04T09:00:00-05:00', endsAt: '2026-11-04T10:00:00-05:00', allDay: false })
  assert.equal(change(day, { endDate: '2026-11-06' }).patch.endsAt, '2026-11-07T00:00:00-05:00')
  assert.match(change(day, { endDate: '2026-11-03' }).error, /last day/)
  assert.equal(change(day, { startDate: '2026-11-10' }).patch.endsAt, '2026-11-11T00:00:00-05:00')
})
test('the days the clocks change', () => {
  assert.match(change(lab, { startDate: '2026-03-08', startTime: '02:30' }).error, /doesn’t exist/)
  assert.deepEqual(change(lab, { startDate: '2026-03-08' }).patch, { startsAt: '2026-03-08T14:00:00-04:00', endsAt: '2026-03-08T16:00:00-04:00', allDay: false })
  // All-day on the 23-hour and the 25-hour day: midnight to midnight, each with its own offset.
  assert.deepEqual(change(lab, { allDay: true }, { startDate: '2026-03-08' }).patch, { startsAt: '2026-03-08T00:00:00-05:00', endsAt: '2026-03-09T00:00:00-04:00', allDay: true })
  assert.deepEqual(change(lab, { allDay: true }, { startDate: '2026-11-01' }).patch, { startsAt: '2026-11-01T00:00:00-04:00', endsAt: '2026-11-02T00:00:00-05:00', allDay: true })
  // The second 1:30 stays the second when only the end changes.
  assert.equal(change(ev('2026-11-01T01:30:00-05:00', '2026-11-01T03:00:00-05:00'), { endTime: '04:00' }).patch.startsAt, '2026-11-01T01:30:00-05:00')
})
test('empty or nonsense fields are refused, not saved', () => {
  assert.match(change(lab, { startDate: '' }).error, /every date/); assert.match(change(lab, { endTime: '' }).error, /every date/)
  assert.match(change(lab, { startDate: '0202-11-04' }).error, /year/)
})
test('a form nobody touched saves nothing, whatever the event looks like', () => {
  for (const e of [ev('2026-12-01T00:00:00-08:00', '2026-12-02T00:00:00-08:00', true), ev('2026-12-01T00:00:00-05:00', '2026-12-01T23:59:00-05:00', true), ev('2026-12-01T10:00:20-05:00', '2026-12-01T11:00:00-05:00')]) assert.deepEqual(change(e), { patch: null })
})
test('clearing the start and typing it again still moves the end along', () => {
  const day = ev('2026-12-10T00:00:00-05:00', '2026-12-11T00:00:00-05:00', true)
  assert.equal(change(day, { startDate: '' }, { startDate: '2026-12-05' }).patch.endsAt, '2026-12-06T00:00:00-05:00')
  assert.equal(change(lab, { startTime: '' }, { startDate: '' }, { startDate: '2026-12-20' }, { startTime: '20:00' }).patch.endsAt, '2026-12-20T22:00:00-05:00')
  assert.deepEqual(change(lab, { startDate: '' }, { startDate: '2026-11-04' }), { patch: null })
})
test('usage numbers say their age from half an hour on', () => {
  const at = '2026-11-04T10:00:00-05:00', after = min => oldText(at, new Date(Date.parse(at) + min * 60_000))
  assert.deepEqual([-5, 0, 29.9, 30, 59, 60, 179, 47 * 60, 48 * 60].map(after), [null, null, null, 'Updated 30m ago', 'Updated 59m ago', 'Updated 1h ago', 'Updated 2h ago', 'Updated 47h ago', 'Updated 2d ago'])
  assert.equal(oldText('nonsense', new Date()), null)
})
test('all-day on and off again is no change', () => {
  assert.deepEqual(change(ev('2026-12-01T10:00:00-05:00', '2026-12-03T00:00:00-05:00'), { allDay: true }, { allDay: false }), { patch: null })
})
test('when an email came, in a row’s words', () => {
  const now = new Date('2027-01-22T15:00:00-05:00'), at = iso => fmtReceived(iso, now)
  assert.deepEqual(['2027-01-22T15:00:00-05:00', '2027-01-22T14:48:00-05:00', '2027-01-22T13:00:00-05:00', '2027-01-21T16:00:00-05:00', '2027-01-21T02:00:00-05:00', '2027-01-18T09:00:00-05:00', '2027-01-12T09:00:00-05:00'].map(at), ['now', '12m', '2h', 'Yesterday', 'Yesterday', 'Mon', 'Jan 12'])
  assert.equal(fmtReceived('2027-01-21T23:00:00-05:00', new Date('2027-01-22T01:00:00-05:00')), '2h') // a little after midnight it is still hours
})
