import type { Snapshot } from './types.ts'

const DAY = 86_400_000

export const startOfDay = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate())
/** Calendar-day difference b - a in local time. */
export const dayDiff = (a: Date, b: Date): number => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / DAY)
export const dueDays = (iso: string, now: Date): number => dayDiff(now, new Date(iso))

export type DueClass = 'r' | 'y' | 'gn' | 'n'
export const dueClass = (days: number): DueClass => (days <= 2 ? 'r' : days <= 4 ? 'y' : days <= 6 ? 'gn' : 'n')
export const dueTag = (days: number): string => (days < 0 ? `-${Math.min(99, -days)}d` : `${Math.min(99, days)}d`)

/** Usage colors match the Claude desktop app's own bars (blue and yellow picked by the owner; red pending).
 *  Default thresholds are Ribbon's: blue under 60% used, yellow from 60%, red from 85% (user-settable). */
export const USAGE = { blue: '#257DE0', yellow: '#FBB315', red: '#C24944' }
export const usageColor = (pctUsed: number, warn = 60, crit = 80): string => (pctUsed >= crit ? USAGE.red : pctUsed >= warn ? USAGE.yellow : USAGE.blue)

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const fmtShortDate = (iso: string): string => { const d = new Date(iso); return `${MON[d.getMonth()]} ${d.getDate()}` }

/** When an email came, as short as its row needs: "now", "12m", "2h", "Yesterday", "Mon", then the date. */
export function fmtReceived(iso: string, now: Date): string {
  const d = new Date(iso), min = Math.floor((now.getTime() - d.getTime()) / 60_000), days = dayDiff(d, now)
  if (min < 1) return 'now'
  if (min < 60) return `${min}m`
  if (days <= 0 || min < 12 * 60) return `${Math.floor(min / 60)}h`
  return days === 1 ? 'Yesterday' : days < 7 ? WD[d.getDay()] : fmtShortDate(iso)
}

const fmtTime = (d: Date, withSuffix: boolean): string => {
  const h = d.getHours(), m = d.getMinutes()
  const h12 = h % 12 === 0 ? 12 : h % 12
  const mm = m ? `:${String(m).padStart(2, '0')}` : ''
  return `${h12}${mm}${withSuffix ? (h < 12 ? ' AM' : ' PM') : ''}`
}
export const fmtClock = (d: Date): string => fmtTime(d, true)
/** "10–11:30 AM", "11 AM–1 PM" */
export const fmtTimeRange = (a: Date, b: Date): string => {
  const same = a.getHours() < 12 === b.getHours() < 12
  return `${fmtTime(a, !same)}–${fmtTime(b, true)}`
}
export const fmtDue = (iso: string): string => `Due ${fmtClock(new Date(iso))}`

const USAGE_OLD_MS = 30 * 60_000
/** "Updated 3h ago", once usage numbers are too old to pass for current; otherwise null. */
export function oldText(iso: string, now: Date): string | null {
  const ms = now.getTime() - Date.parse(iso)
  if (!(ms >= USAGE_OLD_MS)) return null
  const mins = Math.floor(ms / 60_000), hours = Math.floor(mins / 60)
  return `Updated ${mins < 60 ? `${mins}m` : hours < 48 ? `${hours}h` : `${Math.floor(hours / 24)}d`} ago`
}

export function resetText(iso: string, now: Date): string {
  const t = new Date(iso); const ms = t.getTime() - now.getTime()
  if (ms <= 0) return 'resetting'
  if (dayDiff(now, t) === 0) {
    const mins = Math.round(ms / 60_000)
    return mins < 60 ? `resets in ${mins}m` : `resets in ${Math.round(mins / 60)}h`
  }
  if (ms < 7 * DAY) return `resets ${WD[t.getDay()]}`
  return `resets ${MON[t.getMonth()]} ${t.getDate()}`
}

export interface CalendarItem {
  id: string; title: string; subtitle: string
  startsAt: Date; endsAt: Date; allDay: boolean
  cls: DueClass | 'evt'; done: boolean
  kind: 'assignment' | 'exam' | 'event'
  /** Owning calendar; null for assignments and exams. */
  calendarId: string | null
  /** The owning calendar's `#rrggbb`; null for assignments/exams (and for an event whose calendar is missing). */
  color: string | null
  /** Source event id, for edit/delete/duplicate; null for assignments/exams. Equals `id` except on multi-day all-day parts. */
  eventId: string | null
  notes: string | null
}

export interface HiddenFilter { calendars: string[]; assignments: boolean; exams: boolean }

/** All-day events up to this many days are there whole. Of a longer one, however long, only the days around the view are made: AROUND before and after it. */
const WHOLE = 60, AROUND = 45

const floorHour = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours())

/** Fully resolved calendar items; the calendar does no color or status math.
 *
 *  MULTI-DAY ALL-DAY EVENTS: split into ONE ITEM PER COVERED DAY (the UI never has to span).
 *  Each part has allDay = true, startsAt = local midnight of that day, endsAt = local midnight of the next day,
 *  and id = `${event.id}#${i}` (i = 0-based day index) so React keys stay unique; `eventId` is always the real
 *  event id. A single-day all-day event keeps id = event.id. The event's own endsAt is exclusive, so
 *  midnight-to-midnight over N days yields N parts. Of a very long one (WHOLE) there are only the first and those around `view`. Timed events (even ones crossing midnight) pass through as one item;
 *  the UI clips them to days. */
export function calendarItems(s: Snapshot, now: Date, hidden?: HiddenFilter, view = now): CalendarItem[] {
  const out: CalendarItem[] = []
  const hideCals = new Set(hidden?.calendars ?? [])
  const colors = new Map(s.calendars.map(c => [c.id, c.color]))
  if (!hidden?.assignments) for (const a of s.assignments) {
    const due = new Date(a.dueAt); const st = floorHour(due)
    out.push({ id: a.id, title: a.title, subtitle: fmtDue(a.dueAt), startsAt: st, endsAt: new Date(st.getTime() + 3_600_000),
      allDay: false, cls: dueClass(dueDays(a.dueAt, now)), done: a.status === 'completed', kind: 'assignment',
      calendarId: null, color: null, eventId: null, notes: null })
  }
  if (!hidden?.exams) for (const e of s.exams) {
    const st = new Date(e.startsAt), en = new Date(e.endsAt)
    out.push({ id: e.id, title: e.title, subtitle: fmtTimeRange(st, en), startsAt: st, endsAt: en,
      allDay: false, cls: dueClass(dueDays(e.startsAt, now)), done: e.status === 'completed', kind: 'exam',
      calendarId: null, color: null, eventId: null, notes: null })
  }
  for (const ev of s.events) {
    if (hideCals.has(ev.calendarId)) continue
    const st = new Date(ev.startsAt), en = new Date(ev.endsAt)
    const base = { title: ev.title, cls: 'evt' as const, done: false, kind: 'event' as const,
      calendarId: ev.calendarId, color: colors.get(ev.calendarId) ?? null, eventId: ev.id, notes: ev.notes ?? null }
    if (!ev.allDay) {
      out.push({ ...base, id: ev.id, subtitle: fmtTimeRange(st, en), startsAt: st, endsAt: en, allDay: false })
      continue
    }
    const days = Math.max(1, dayDiff(st, en)) // endsAt exclusive
    const here = days > WHOLE ? dayDiff(st, view) : 0, from = days > WHOLE ? Math.max(0, here - AROUND) : 0, to = days > WHOLE ? Math.min(days, here + AROUND) : days
    const parts = Array.from({ length: Math.max(0, to - from) }, (_, n) => from + n)
    if (from > 0 || to < 1) parts.unshift(0) // the first always, so an open event stays open wherever the calendar goes
    for (const i of parts) {
      const a = new Date(st.getFullYear(), st.getMonth(), st.getDate() + i)
      const b = new Date(st.getFullYear(), st.getMonth(), st.getDate() + i + 1)
      out.push({ ...base, id: days === 1 ? ev.id : `${ev.id}#${i}`, subtitle: '', startsAt: a, endsAt: b, allDay: true })
    }
  }
  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
}

/** A list in the order you gave it. What you haven't placed yet goes where it would stand by itself: right after its neighbour. */
export function arrange<T extends { id: string }>(list: T[], order: readonly string[]): T[] {
  const out = order.map(id => list.find(x => x.id === id)).filter(x => x !== undefined)
  list.forEach((x, i) => { if (!order.includes(x.id)) out.splice(i ? out.indexOf(list[i - 1]) + 1 : 0, 0, x) })
  return out
}
/** What to keep of a new order: nothing if it's the list's own, so it goes on sorting itself. */
export const keepOrder = (own: { id: string }[], ids: string[]): string[] => (own.every((x, i) => x.id === ids[i]) ? [] : ids)

/** Every class there is, by name: the ones you keep and the ones your work names. */
export const classNames = (s: Pick<Snapshot, 'assignments' | 'exams' | 'classes'>): string[] =>
  [...new Set([...s.classes, ...s.assignments.map(a => a.course), ...s.exams.map(e => e.course)])].filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
