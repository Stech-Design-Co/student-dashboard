/* What the server keeps of every change (api/README.md, "History"), and how it reads in words. */
import { fmtClock, fmtShortDate, fmtTimeRange } from './derive.ts'
import { fmtMinutes } from './plan.ts'
import type { Snapshot } from './types.ts'

export type Kind = 'assignments' | 'exams' | 'events' | 'calendars' | 'todos' | 'emails' | 'plan' | 'classes'
type Item = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
/** One item before and after one change. No before: added. No after: deleted. */
export interface Entry { id: number; at: string; kind: Kind; item: string; before: Item | null; after: Item | null; /** Of a planned thing: the name of what is planned. */ title?: string | null }
export interface Hand { via: 'device' | 'key' | 'import' | 'agent' | 'undo' | 'server'; name: string }
export interface Run extends Hand { run: number; to: string; count: number; added: number; changed: number; deleted: number; done: number; planned: number; unplanned: number; last: number; entry: Entry | null }
export type Deleted = Entry & Hand
export interface Keep { days: number | null; removes: Record<string, number> }
export interface Undone { undone: number; left: { title: string; why: string }[] }

export const who = ({ via, name }: Hand): string => (via === 'device' ? `You, ${name}` : via === 'undo' ? `Undo, ${name}` : via === 'server' ? 'The dashboard' : name)

const COUNTED = { added: 'added', changed: 'changed', done: 'done', deleted: 'deleted', planned: 'planned', unplanned: 'taken off the plan' }
/** An undo is told by what it did: "added" would read as what was undone. */
const UNDID: typeof COUNTED = { ...COUNTED, added: 'put back', changed: 'changed back', done: 'ticked again', deleted: 'removed' }
/** "20 added, 1 changed"; of an undo "20 put back". */
export const counts = (r: Run): string => (Object.keys(COUNTED) as (keyof typeof COUNTED)[]).filter(k => r[k]).map(k => `${r[k]} ${(r.via === 'undo' ? UNDID : COUNTED)[k]}`).join(', ')

const ticked = ({ kind, before: a, after: b }: Entry) => !!a && !!b && (kind === 'plan' ? !a.doneAt && !!b.doneAt : a.status === 'todo' && b.status === 'completed')
/** The mark before an entry, and the word a screen reader hears for it. */
export const sign = (e: Entry, undo = false): [string, string] => (!e.before ? ['+', undo ? 'put back' : 'added'] : !e.after ? ['−', undo || e.kind === 'plan' || e.kind === 'classes' ? 'removed' : 'deleted'] : ticked(e) ? ['✓', 'done'] : ['~', undo ? 'changed back' : 'changed'])

const own = (x: Item): string | undefined => x.title || x.text || x.subject || x.name
const GONE = 'something since deleted'
/** An entry's name. */
export const nameOf = (e: Entry): string => (e.kind === 'plan' ? e.title : own((e.after ?? e.before)!)) || GONE

/** "Jan 5", with the year when it isn't this one: for dates read out of a file. History says the day alone. */
export const shortDate = (iso: string): string => {
  const year = new Date(iso).getFullYear()
  return year === new Date().getFullYear() ? fmtShortDate(iso) : `${fmtShortDate(iso)}, ${year}`
}
type Day = (iso: string) => string
const planDay = (day: string) => fmtShortDate(`${day}T12:00`)
const stamp = (iso: string) => `${fmtShortDate(iso)}, ${fmtClock(new Date(iso))}`
const range = (x: Item) => fmtTimeRange(new Date(x.startsAt), new Date(x.endsAt))
function time(x: Item, day: Day): string {
  if (!x.allDay) return `${day(x.startsAt)}, ${range(x)}`
  const first = day(x.startsAt), last = day(new Date(Date.parse(x.endsAt) - 1).toISOString()) // the end is the midnight after
  return first === last ? first : `${first}–${last}`
}

/** What was changed on an event, whatever its day: two meetings that share this can be told in one line. */
const change = (a: Item, b: Item): string => {
  const say = (x: Item, f: string) => (f.endsWith('At') ? fmtClock(new Date(x[f])) : x[f] ?? null)
  return JSON.stringify([...new Set([...Object.keys(a), ...Object.keys(b)])].filter(f => f !== 'id' && (f.endsWith('At') ? Date.parse(a[f]) !== Date.parse(b[f]) : (a[f] ?? null) !== (b[f] ?? null))).sort().map(f => [f, say(a, f), say(b, f)]))
}

/** The meetings of one repeating event that had the same done to them are told as one. more: what else must match.
 *  Each group is in the order of the list, earliest meeting first within it; anything else is a group of one. */
export function bySeries<E extends Entry>(list: E[], more: (e: E) => string = () => ''): E[][] {
  const groups = new Map<string | number, E[]>()
  for (const e of list) {
    const series = e.kind === 'events' && (e.after?.series ?? e.before?.series)
    const key = series ? `${series}|${!e.before ? '+' : !e.after ? '-' : change(e.before, e.after)}|${more(e)}` : e.id
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  const at = (e: Entry) => Date.parse((e.after ?? e.before)!.startsAt)
  return [...groups.values()].flatMap(g => (new Set(g.map(e => e.item)).size > 1 ? [g.sort((a, b) => at(a) - at(b))] : g.map(e => [e])))
}
/** "Physics lecture, 42 meetings" */
export const groupName = (g: Entry[]): string => `${nameOf(g[0])}, ${new Set(g.map(e => e.item)).size} meetings`

const PLACE = ['sortOrder', 'next', 'place', 'ref', 'id']

/** What a change did, in words. */
export function words(e: Entry, s: Snapshot, day: Day = fmtShortDate): string {
  const { kind, before: a, after: b } = e
  if (!a || !b) {
    const x = (b ?? a)!
    if (kind === 'plan') return b ? `planned for ${planDay(x.day)}` : 'taken off the plan'
    if (kind === 'assignments') return `due ${day(x.dueAt)}`
    if (kind === 'exams' || kind === 'events') return time(x, day)
    return { todos: 'to-do', emails: `email from ${x.from}`, calendars: 'calendar', classes: b ? 'class' : 'class taken off the list' }[kind]
  }
  const differs = (f: string) => (f.endsWith('At') && a[f] && b[f] ? Date.parse(a[f]) !== Date.parse(b[f]) : (a[f] ?? null) !== (b[f] ?? null))
  const fields = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(f => !PLACE.includes(f) && differs(f))
  const from = <T,>(f: string, say: (v: T) => string, none: string) => `${a[f] == null ? none : say(a[f])} → ${b[f] == null ? none : say(b[f])}`
  const calendar = (id: string) => s.calendars.find(c => c.id === id)?.name ?? 'a deleted one'
  const said = fields.map(f => {
    switch (f) {
      case 'status': return kind === 'emails' ? (b.status === 'completed' ? 'resolved' : 'reopened') : b.status === 'completed' ? 'ticked' : 'unticked'
      case 'completedAt': return fields.includes('status') ? '' : 'changed'
      case 'doneAt': return b.doneAt ? (a.doneAt ? 'changed' : 'ticked') : 'unticked'
      case 'dueAt': {
        if (a.dueAt && b.dueAt && day(a.dueAt) === day(b.dueAt)) return `due ${from('dueAt', (v: string) => fmtClock(new Date(v)), '')}`
        return `due ${from('dueAt', day, 'no date')}`
      }
      case 'startsAt': case 'endsAt': case 'allDay':
        return !a.allDay && !b.allDay && day(a.startsAt) === day(b.startsAt) ? `time ${range(a)} → ${range(b)}` : `time ${time(a, day)} → ${time(b, day)}`
      case 'title': case 'text': case 'subject': case 'name': {
        return a[f] ? `renamed from “${a[f]}”` : 'renamed in the plan'
      }
      case 'course': return `class ${from('course', String, 'none')}`
      case 'location': return `room ${from('location', String, 'none')}`
      case 'notes': return 'notes'
      case 'color': return 'color'
      case 'url': return 'link'
      case 'series': return fields.length > 1 ? '' : b.series ? 'now repeats' : 'no longer repeats'
      case 'calendarId': return `calendar ${from('calendarId', calendar, 'none')}`
      case 'snoozedUntil': return b.snoozedUntil ? `snoozed until ${stamp(b.snoozedUntil)}` : 'no longer snoozed'
      case 'day': return `planned for ${planDay(b.day)}`
      case 'minutes': return b.minutes ? `length ${fmtMinutes(b.minutes)}` : 'no length'
      default: return 'changed'
    }
  })
  return [...new Set(said.filter(Boolean))].join(', ') || 'changed'
}
