// Repeating events: the dates, both US clock changes, and what an edit of one meeting does to the others.
process.env.TZ = 'America/New_York' // before any Date is made

import assert from 'node:assert/strict'
import { test } from 'node:test'
const { meetings, inScope, seriesChanges, oldValues, MAX_MEETINGS } = await import('../src/components/Calendar/series.ts')
const { isoLocal } = await import('../src/components/Calendar/dates.ts')
const { isMutation } = await import('../src/data/log.ts')
const { bySeries, groupName, words } = await import('../src/data/history.ts')

const at = (s) => isoLocal(new Date(s))
const event = (start, end, more) => ({ id: 'a', title: 'Physics lecture', startsAt: at(start), endsAt: at(end), allDay: false, calendarId: 'cal-personal', notes: null, kind: 'class', source: 'manual', ...more })
const rule = (days, until, more) => ({ days, every: 1, until, weekStart: 0, ...more })
const times = (first, r) => { const got = meetings(first, r); assert.equal(got.error, undefined); return got.times }
const starts = (first, r) => times(first, r).map(t => t.startsAt.slice(0, 16))

test('the chosen days, the last day included, nothing before the first', () => {
  // Wednesday Sep 2, 2026
  const first = event('2026-09-02T09:05', '2026-09-02T09:55')
  assert.deepEqual(starts(first, rule([1, 3, 5], '2026-09-09')), ['2026-09-04T09:05', '2026-09-07T09:05', '2026-09-09T09:05'])
  // The first one's own day not chosen: it stays, and only the chosen days are added.
  assert.deepEqual(starts(first, rule([4], '2026-09-10')), ['2026-09-03T09:05', '2026-09-10T09:05'])
})

test('wall clock times stay the same over both clock changes', () => {
  for (const [from, until] of [['2026-03-02', '2026-03-16'], ['2026-10-26', '2026-11-09']]) {
    const got = times(event(`${from}T09:00`, `${from}T10:30`), rule([1], until))
    assert.equal(got.length, 2)
    for (const t of got) assert.deepEqual([t.startsAt.slice(11, 16), t.endsAt.slice(11, 16)], ['09:00', '10:30'])
    assert.notEqual(got[1].startsAt.slice(-6), at(`${from}T09:00`).slice(-6)) // another offset
  }
})

test('a time that the clocks skip moves forward, and still ends after it starts', () => {
  const [a] = times(event('2026-03-01T02:30', '2026-03-01T03:00'), rule([0], '2026-03-08'))
  assert.equal(a.startsAt, '2026-03-08T03:30:00-04:00')
  assert.equal(a.endsAt, '2026-03-08T04:00:00-04:00')
})

test('every other week counts from the first week, by the week start', () => {
  // Sunday Sep 6 and Monday Sep 7 are one week from Sunday, two from Monday.
  const first = event('2026-09-06T12:00', '2026-09-06T13:00'), r = rule([0, 1], '2026-09-28', { every: 2 })
  assert.deepEqual(starts(first, r).map(s => s.slice(5, 10)), ['09-07', '09-20', '09-21'])
  assert.deepEqual(starts(first, { ...r, weekStart: 1 }).map(s => s.slice(5, 10)), ['09-14', '09-20', '09-28'])
})

test('past midnight and all day keep their length', () => {
  const [late] = times(event('2026-10-31T23:00', '2026-11-01T00:30'), rule([6], '2026-11-07'))
  assert.deepEqual([late.startsAt.slice(0, 16), late.endsAt.slice(0, 16)], ['2026-11-07T23:00', '2026-11-08T00:30'])
  const [day] = times(event('2026-03-01T00:00', '2026-03-03T00:00', { allDay: true }), rule([0], '2026-03-08'))
  assert.deepEqual(day, { startsAt: '2026-03-08T00:00:00-05:00', endsAt: '2026-03-10T00:00:00-04:00', allDay: true })
})

test('at most 400 meetings, and Until has to make sense', () => {
  const first = event('2026-01-01T09:00', '2026-01-01T10:00'), all = [0, 1, 2, 3, 4, 5, 6]
  assert.equal(times(first, rule(all, '2027-02-04')).length, MAX_MEETINGS - 1)
  assert.match(meetings(first, rule(all, '2027-02-05')).error, /more than 400/)
  assert.match(meetings(first, rule(all, '')).error, /Choose the last day/)
  assert.match(meetings(first, rule(all, '\u0001blah')).error ?? meetings(first, rule(all, '')).error, /Until/)
  assert.match(meetings(first, rule(all, '2025-12-31')).error, /before the first/)
  assert.match(meetings(first, rule(all, '2026-01-01')).error, /only one meeting/)
  assert.equal(meetings(first, rule([], '2026-02-01')).error, 'Choose at least one day.')
})

/** Mondays of September 2026 as one series, the third moved to the afternoon and renamed. */
const series = () => {
  const one = (id, day, from = '09:00', to = '10:00', more) => event(`2026-09-${day}T${from}`, `2026-09-${day}T${to}`, { id, series: 's', ...more })
  return [one('a', '07'), one('b', '14'), one('c', '21', '15:00', '16:00', { title: 'Review session' }), one('d', '28'), event('2026-09-14T09:00', '2026-09-14T10:00', { id: 'other' })]
}
const ids = l => l.map(x => x.targetId ?? x.id).join()

test('which meetings a choice covers', () => {
  const all = series()
  assert.equal(ids(inScope(all, all[1], 'one')), 'b')
  assert.equal(ids(inScope(all, all[1], 'later')), 'b,c,d')
  assert.equal(ids(inScope(all, all[1], 'all')), 'a,b,c,d')
})

test('a detail changed on its own is left alone, in that detail only', () => {
  const all = series()
  const named = seriesChanges(all, all[1], { title: 'Physics' }, 'all')
  assert.equal(ids(named.changes), 'a,b,d')
  assert.deepEqual([named.stays, named.own], [1, ['title']])
  const noted = seriesChanges(all, all[1], { notes: 'Room 2' }, 'all')
  assert.deepEqual([ids(noted.changes), noted.stays], ['a,b,c,d', 0])
  const moved = seriesChanges(all, all[1], { startsAt: at('2026-09-15T11:00'), endsAt: at('2026-09-15T12:30'), allDay: false }, 'later')
  assert.deepEqual([ids(moved.changes), moved.stays, moved.own], ['b,d', 1, ['time']])
  assert.deepEqual([moved.changes[1].patch.startsAt, moved.changes[1].patch.endsAt], [at('2026-09-29T11:00'), at('2026-09-29T12:30')])
  assert.equal(moved.changes[1].patch.title, undefined)
  assert.deepEqual(seriesChanges(all, all[1], { title: 'Physics lecture' }, 'all').changes, [])
})

test('an edit made from the odd meeting reaches the usual ones too', () => {
  const all = series()
  const named = seriesChanges(all, all[2], { title: 'Lab' }, 'all')
  assert.deepEqual([ids(named.changes), named.stays], ['a,b,c,d', 0])
  const moved = seriesChanges(all, all[2], { startsAt: at('2026-09-21T11:00'), endsAt: at('2026-09-21T12:00'), allDay: false }, 'later')
  assert.deepEqual([ids(moved.changes), moved.stays], ['c,d', 0])
  assert.equal(moved.changes[1].patch.startsAt, at('2026-09-28T11:00'))
  // A third one with a time of its own is neither: it stays.
  all[3] = { ...all[3], startsAt: at('2026-09-28T18:00'), endsAt: at('2026-09-28T19:00') }
  const got = seriesChanges(all, all[2], { startsAt: at('2026-09-21T11:00'), endsAt: at('2026-09-21T12:00'), allDay: false }, 'all')
  assert.deepEqual([ids(got.changes), got.stays], ['a,b,c', 1])
})

test('a new time over the clock change keeps the clock, and the old values undo it', () => {
  const all = [event('2026-10-26T09:00', '2026-10-26T10:00', { id: 'a', series: 's' }), event('2026-11-02T09:00', '2026-11-02T10:00', { id: 'b', series: 's' })]
  const got = seriesChanges(all, all[0], { startsAt: at('2026-10-26T13:00'), endsAt: at('2026-10-26T14:00'), allDay: false }, 'all').changes
  assert.equal(got[1].patch.startsAt, '2026-11-02T13:00:00-05:00')
  assert.deepEqual(oldValues(all[1], got[1].patch), { startsAt: all[1].startsAt, endsAt: all[1].endsAt, allDay: false })
  assert.deepEqual(oldValues(all[1], { series: 't', notes: 'x' }), { series: 's', notes: null })
})

test('the new changes are kept in the stored outbox', () => {
  const e = event('2026-09-07T09:00', '2026-09-07T10:00'), m = more => isMutation({ mid: 'm', at: e.startsAt, ...more })
  assert.ok(m({ type: 'event.addMany', events: [e] }))
  assert.ok(m({ type: 'event.updateMany', changes: [{ targetId: 'a', patch: { series: null } }] }))
  assert.ok(m({ type: 'event.deleteMany', ids: ['a'] }))
  assert.ok(m({ type: 'calendar.add', calendar: { id: 'c', name: 'Lab', color: '#000000', source: 'manual' } }))
  assert.ok(m({ type: 'calendar.update', targetId: 'c', patch: { name: 'Labs' } }))
  assert.ok(m({ type: 'calendar.delete', targetId: 'c', events: 'move' }))
  assert.ok(!m({ type: 'event.deleteMany', ids: [] }))
  assert.ok(!m({ type: 'event.addMany', events: [{ id: 'a' }] }))
})

test('meetings of a series that had different things changed are told apart', () => {
  const was = ['2026-09-02', '2026-09-04', '2026-09-07'].map((d, i) => event(`${d}T09:05`, `${d}T09:55`, { id: `e${i}`, series: 's' }))
  const later = (e, h) => ({ ...e, startsAt: at(`${e.startsAt.slice(0, 11)}${h}:05`) })
  const told = after => bySeries(was.map((before, i) => ({ id: i, at: '', kind: 'events', item: before.id, before, after: after[i] }))).map(g => g.length)
  assert.deepEqual(told([{ ...was[0], notes: 'Bring a pen' }, { ...was[1], title: 'Quiz' }, { ...was[2], title: 'Quiz' }]), [1, 2])
  assert.deepEqual(told(was.map(e => later(e, '08'))), [3])
  assert.deepEqual(told([later(was[0], '08'), later(was[1], '08'), later(was[2], '07')]), [2, 1])
})
test('history folds a series and words a series change', () => {
  const all = series().slice(0, 2), added = all.map((e, i) => ({ id: 9 - i, at: e.startsAt, kind: 'events', item: e.id, before: null, after: e }))
  const groups = bySeries(added)
  assert.equal(groups.length, 1)
  assert.equal(groupName(groups[0]), 'Physics lecture, 2 meetings')
  const change = (before, after) => words({ id: 1, at: '', kind: 'events', item: 'a', before, after }, { calendars: [] })
  const lone = { ...all[0], series: undefined }
  assert.equal(change(lone, all[0]), 'now repeats')
  assert.equal(change(all[0], { ...all[0], series: null }), 'no longer repeats')
  assert.equal(change(lone, { ...all[0], title: 'Lab' }), 'renamed from “Physics lecture”')
})
