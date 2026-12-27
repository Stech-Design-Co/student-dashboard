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
  if (!days.length) return { error: 'Choose at least one day.' }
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

/** Each detail a meeting can have on its own, as text to compare. */
const DETAILS = {
  time: (e: CalendarEvent) => JSON.stringify(shape(e)),
  title: (e: CalendarEvent) => e.title,
  calendar: (e: CalendarEvent) => e.calendarId,
  notes: (e: CalendarEvent) => e.notes ?? '',
}
export type Detail = keyof typeof DETAILS

/** What most of the meetings in scope have. Between equals, what more of the whole series has, then the edited one's. */
function usual(list: CalendarEvent[], series: CalendarEvent[], of: (e: CalendarEvent) => string, edited: CalendarEvent): string {
  const tally = (l: CalendarEvent[]) => { const n = new Map<string, number>(); for (const e of l) n.set(of(e), (n.get(of(e)) ?? 0) + 1); return n }
  const here = tally(list), whole = tally(series)
  return [...here.keys()].reduce((best, v) => ((here.get(v)! - here.get(best)! || whole.get(v)! - whole.get(best)!) > 0 ? v : best), of(edited))
}

/** An edit of one meeting, spread over the chosen ones. before: the edited meeting before the edit.
 *  Each detail goes to the meetings that have its usual value or the edited one's old value; the others were changed on their own.
 *  stays: how many of those keep theirs, and own: in which details. */
export function seriesChanges(events: CalendarEvent[], before: CalendarEvent, patch: EventPatch, scope: Scope) {
  const after = { ...before, ...patch }, list = inScope(events, before, scope)
  const timed = Date.parse(after.startsAt) !== Date.parse(before.startsAt) || Date.parse(after.endsAt) !== Date.parse(before.endsAt) || after.allDay !== before.allDay
  const moved = dayDiff(new Date(before.startsAt), new Date(after.startsAt))
  const edited = (Object.keys(DETAILS) as Detail[]).filter(d => (d === 'time' ? timed : DETAILS[d](after) !== DETAILS[d](before)))
  const common = new Map(edited.map(d => [d, usual(list, inScope(events, before, 'all'), DETAILS[d], before)]))
  const stays = new Set<string>(), own = new Set<Detail>()
  const changes = list.flatMap(e => {
    const self = e.id === before.id, set: EventPatch = {}
    for (const d of edited) {
      const of = DETAILS[d]
      if (!self && of(e) !== common.get(d) && of(e) !== of(before)) {
        if (of(e) !== of(after)) { stays.add(e.id); own.add(d) }
      } else if (d === 'time') {
        const t = self ? after : on(addDays(new Date(e.startsAt), moved), after)
        if (self || Date.parse(t.startsAt) !== Date.parse(e.startsAt) || Date.parse(t.endsAt) !== Date.parse(e.endsAt) || t.allDay !== e.allDay) Object.assign(set, { startsAt: t.startsAt, endsAt: t.endsAt, allDay: t.allDay })
      } else if (of(e) !== of(after)) {
        if (d === 'title') set.title = patch.title
        else if (d === 'calendar') set.calendarId = patch.calendarId
        else set.notes = patch.notes
      }
    }
    return Object.keys(set).length ? [{ targetId: e.id, patch: set }] : []
  })
  return { changes, stays: stays.size, own: [...own] }
}

/** The values a change writes over, so it can be undone. */
export const oldValues = (e: CalendarEvent, patch: EventPatch): EventPatch =>
  Object.fromEntries(Object.keys(patch).map(k => [k, e[k as keyof EventPatch] ?? null]))
