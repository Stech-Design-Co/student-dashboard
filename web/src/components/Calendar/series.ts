/* Repeating events: each meeting is a real event, and the meetings of one repetition share a `series` id. */
import { dayDiff } from '../../data/derive.ts'
import type { CalendarEvent, EventPatch } from '../../data/types.ts'
import { unread } from '../Fields/parse.ts'
import { addDays, isoLocal, startOfWeek } from './dates.ts'
import { dateStr, local, timeStr } from './eventTime.ts'

export const MAX_MEETINGS = 400 // as contracts/mutation.schema.json takes in one change
export type Scope = 'one' | 'later' | 'all'
/** days: 0 is Sunday. until: 'YYYY-MM-DD', included. */
export interface Rule { days: number[]; every: 1 | 2; until: string; weekStart: 0 | 1 }
type Times = Pick<CalendarEvent, 'startsAt' | 'endsAt' | 'allDay'>

/** What a meeting looks like on any date: clock times and how many days later it ends. */
const shape = (e: Times) => {
  const a = new Date(e.startsAt), b = new Date(e.endsAt)
  return { allDay: e.allDay, start: timeStr(a), end: timeStr(b), len: dayDiff(a, b) }
}
/** `like`, on another day. Built from clock times, so they stay the same across daylight saving changes. */
function on(day: Date, like: Times): Times {
  const s = shape(like), a = local(dateStr(day), s.start)
  let b = local(dateStr(addDays(day, s.len)), s.end)
  // The start was skipped that night and moved past the end.
  if (b <= a) b = new Date(a.getTime() + Date.parse(like.endsAt) - Date.parse(like.startsAt))
  return { startsAt: isoLocal(a), endsAt: isoLocal(b), allDay: like.allDay }
}

/** The meetings after the first one. */
export function meetings(first: Times, { days, every, until, weekStart }: Rule): { times: Times[] } | { error: string } {
  if (unread(until)) return { error: 'Can’t read the Until date. Try a date like Dec 28.' }
  if (!until) return { error: 'Choose the last day in Until.' }
  const from = new Date(first.startsAt), week = startOfWeek(from, weekStart), times: Times[] = []
  if (until < dateStr(from)) return { error: 'Until is before the first meeting.' }
  if (until >= '2100') return { error: 'Check the year.' }
  for (let d = addDays(from, 1); dateStr(d) <= until; d = addDays(d, 1)) {
    if (!days.includes(d.getDay()) || (dayDiff(week, startOfWeek(d, weekStart)) / 7) % every) continue
    if (times.push(on(d, first)) >= MAX_MEETINGS) return { error: `That is more than ${MAX_MEETINGS} meetings. Choose an earlier day in Until.` }
  }
  return times.length ? { times } : { error: 'That makes only one meeting. Choose a later day in Until.' }
}

/** The meetings a choice covers, the edited one among them. */
export function inScope(events: CalendarEvent[], ev: CalendarEvent, scope: Scope): CalendarEvent[] {
  if (scope === 'one' || !ev.series) return [ev]
  return events.filter(e => e.series === ev.series && (scope === 'all' || Date.parse(e.startsAt) >= Date.parse(ev.startsAt)))
}

/** An edit of one meeting, spread over the chosen ones. before: the edited meeting before the edit.
 *  A meeting whose detail already differed was changed on its own, and keeps that detail. */
export function seriesChanges(events: CalendarEvent[], before: CalendarEvent, patch: EventPatch, scope: Scope): { targetId: string; patch: EventPatch }[] {
  const after = { ...before, ...patch }, was = JSON.stringify(shape(before))
  const timed = Date.parse(after.startsAt) !== Date.parse(before.startsAt) || Date.parse(after.endsAt) !== Date.parse(before.endsAt) || after.allDay !== before.allDay
  const moved = dayDiff(new Date(before.startsAt), new Date(after.startsAt))
  return inScope(events, before, scope).flatMap(e => {
    const self = e.id === before.id, set: EventPatch = {}
    const same = (k: 'title' | 'calendarId' | 'notes') => self || (e[k] ?? null) === (before[k] ?? null)
    const differs = (k: 'title' | 'calendarId' | 'notes') => patch[k] !== undefined && (e[k] ?? null) !== patch[k] && same(k)
    if (differs('title')) set.title = patch.title
    if (differs('calendarId')) set.calendarId = patch.calendarId
    if (differs('notes')) set.notes = patch.notes
    if (timed && (self || JSON.stringify(shape(e)) === was)) {
      const t = self ? after : on(addDays(new Date(e.startsAt), moved), after)
      Object.assign(set, { startsAt: t.startsAt, endsAt: t.endsAt, allDay: t.allDay })
    }
    return Object.keys(set).length ? [{ targetId: e.id, patch: set }] : []
  })
}

/** The values a change writes over, so it can be undone. */
export const oldValues = (e: CalendarEvent, patch: EventPatch): EventPatch =>
  Object.fromEntries(Object.keys(patch).map(k => [k, e[k as keyof EventPatch] ?? null]))
