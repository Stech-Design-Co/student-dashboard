import type { Ref, Snapshot, Status, Email } from './types.ts'
import { dayDiff } from './derive.ts'

export type Kind = 'assignment' | 'exam' | 'todo' | 'email'
/** One thing you can plan, whichever list it comes from. course: for an email, its subject. */
export interface Task { ref: Ref; kind: Kind; id: string; title: string; course: string | null; date: string | null; status: Status; completedAt: string | null }
/** name: your own title for it in the plan. daysLeft: how many days ago it was planned for; 0 for today. */
export interface Planned extends Task { name: string | null; minutes: number | null; daysLeft: number }

export const dayKey = (d: Date, plus = 0): string => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus), p = (n: number) => String(n).padStart(2, '0')
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`
}
export const noon = (day: string) => new Date(`${day}T12:00`)

/** A day `ago` days before the plan's `today`, in words: "yesterday", "Friday", and from a week back "Dec 12". */
export const dayWords = (ago: number, today: Date): string => ago === 1 ? 'yesterday'
  : new Date(today.getFullYear(), today.getMonth(), today.getDate() - ago).toLocaleDateString('en-US', ago < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' })

/** When a day begins (midnight, 2 or 3 AM) and what moves on to the next one: Settings > Daily plan. */
export interface PlanRules { planDayStart: number; planUnfinished: 'roll' | 'clear'; planPastDue: 'roll' | 'clear' }

/** The date the plan is on at `now`: until the hour a day begins, it is still the day before's. Read off the clock on the wall,
 *  never counted in hours, so a clock change neither skips a day nor repeats one. Due dates and the calendar keep the real date. */
export const planDate = (now: Date, start: number): Date => new Date(now.getFullYear(), now.getMonth(), now.getDate() - (now.getHours() < start ? 1 : 0))
export const planDay = (now: Date, start: number, plus = 0): string => dayKey(planDate(now, start), plus)
/** The last moment of a plan day: what a past day shows is what stood then. */
export const planEnd = (day: string, start: number): Date => {
  const d = noon(day)
  return new Date(new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, start).getTime() - 1)
}

/** Whether something unfinished goes back to its list, not on to the day that begins at `began`. date: when it is due or taking place. */
export const clears = (date: string | null, began: number, rules: PlanRules): boolean =>
  (date && Date.parse(date) < began ? rules.planPastDue : rules.planUnfinished) === 'clear'

/** A visit's look at a plan day. */
export interface Visit { day: string; first: boolean }
/** Whether this visit is the first to see the plan of `today`: it then says in words what rolled over. seen: planSeen as it stood before
 *  this visit wrote to it. visit: what was already decided, which holds for the whole visit, also after a flight west. */
export const visitOf = (visit: Visit | null, seen: string | null, today: string): Visit =>
  visit && visit.day >= today ? visit : { day: today, first: seen === null || seen < today }

/** Everything that can be planned: assignments and to-dos in your own order (assignments by due date until you have one), exams by date, and each email by what it needs, a reply unless it says. */
export function tasks(s: Snapshot): Task[] {
  const mine = <T extends { sortOrder: number }>(l: T[]) => [...l].sort((a, b) => a.sortOrder - b.sortOrder)
  return [
    ...mine([...s.assignments].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))).map((a): Task => ({ ref: `assignment:${a.id}`, kind: 'assignment', id: a.id, title: a.title, course: a.course, date: a.dueAt, status: a.status, completedAt: a.completedAt })),
    ...[...s.exams].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).map((e): Task => ({ ref: `exam:${e.id}`, kind: 'exam', id: e.id, title: e.title, course: e.course, date: e.startsAt, status: e.status, completedAt: e.completedAt })),
    ...mine(s.todos).map((t): Task => ({ ref: `todo:${t.id}`, kind: 'todo', id: t.id, title: t.text, course: null, date: null, status: t.status, completedAt: t.completedAt })),
    ...s.emails.map((e): Task => ({ ref: `email:${e.id}`, kind: 'email', id: e.id, title: e.need || `Reply to ${e.from}`, course: e.subject, date: e.dueAt, status: e.status, completedAt: e.completedAt })),
  ]
}

/**
 * today: everything unfinished planned for today or earlier, in your order. done: finished today.
 * later: planned for tomorrow. pick: what's open and in none of them, but no emails: most need no reply, and they have a page of their own.
 * "Today" is the plan's day (planDay). What was planned for an earlier day moves on only if the rules say so; what is past due, its date
 * before today's plan began, follows its own rule. What is cleared stays in the stored plan, so a changed setting works backwards too:
 * it is in pick, with how many days ago it was planned for (was), an email too. Put on today's plan by hand, anything stays.
 * Ticking an assignment or exam here means today's work on it is done: it leaves today, stays open in its own list, and can be planned again. A to-do is simply done, and so is an email you have replied to.
 * An exam that's over leaves by itself.
 */
export function planView(s: Snapshot, now: Date, rules: PlanRules): { today: Planned[]; later: Planned[]; done: Planned[]; pick: (Task & { was?: number })[] } {
  const all = new Map(tasks(s).map(t => [t.ref, t])), start = rules.planDayStart, today = planDay(now, start)
  const began = planEnd(planDay(now, start, -1), start).getTime() + 1, cleared = new Map<Ref, number>()
  const over = new Set(s.exams.filter(e => Date.parse(e.endsAt) < now.getTime()).map((e): Ref => `exam:${e.id}`))
  const out = { today: [] as Planned[], later: [] as Planned[], done: [] as Planned[], pick: [] as (Task & { was?: number })[] }, placed = new Set<Ref>()
  for (const p of s.plan) {
    const t = all.get(p.ref); if (!t) continue
    const at = t.status === 'completed' ? t.completedAt : p.doneAt
    const item: Planned = { ...t, status: at ? 'completed' : 'todo', completedAt: at, name: p.title || null, minutes: p.minutes, daysLeft: Math.max(0, dayDiff(noon(p.day), noon(today))) }
    if (at) { if (planDay(new Date(at), start) === today) { out.done.push(item); placed.add(p.ref) } continue }
    if (over.has(p.ref)) continue
    if (p.day < today && clears(t.date, began, rules)) { cleared.set(p.ref, item.daysLeft); continue }
    out[p.day > today ? 'later' : 'today'].push(item); placed.add(p.ref)
  }
  out.done.sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))
  out.pick = [...all.values()].filter(t => t.status === 'todo' && (t.kind !== 'email' || cleared.has(t.ref)) && !placed.has(t.ref) && !over.has(t.ref))
    .map(t => (cleared.has(t.ref) ? { ...t, was: cleared.get(t.ref) } : t))
  return out
}

/** Which day an unfinished thing is planned for, for the button on Assignments. */
export function plannedFor(s: Snapshot, now: Date, rules: PlanRules): Map<Ref, 'today' | 'tomorrow'> {
  const v = planView(s, now, rules)
  return new Map([...[...v.today, ...v.done].map(t => [t.ref, 'today'] as const), ...v.later.map(t => [t.ref, 'tomorrow'] as const)])
}

/** "45 min", "1 h", "1 h 30" */
export const fmtMinutes = (n: number): string => (n < 60 ? `${n} min` : n % 60 ? `${Math.floor(n / 60)} h ${n % 60}` : `${n / 60} h`)

/** The mails to act on (soonest first, then newest), the ones that are only news, the snoozed and the done. */
export function mailView(emails: Email[], now: Date): { needs: Email[]; news: Email[]; snoozed: Email[]; done: Email[] } {
  const t = (x: string | null, none: number) => (x ? Date.parse(x) : none)
  const open = emails.filter(e => e.status === 'todo'), asleep = (e: Email) => t(e.snoozedUntil, 0) > now.getTime()
  const newest = (a: Email, b: Email) => t(b.receivedAt, 0) - t(a.receivedAt, 0)
  return {
    needs: open.filter(e => e.need !== null && !asleep(e)).sort((a, b) => (t(a.dueAt, 9e15) - t(b.dueAt, 9e15)) || newest(a, b)),
    news: open.filter(e => e.need === null && !asleep(e)).sort(newest),
    snoozed: open.filter(asleep).sort((a, b) => t(a.snoozedUntil, 0) - t(b.snoozedUntil, 0)),
    done: emails.filter(e => e.status === 'completed').sort((a, b) => t(b.completedAt, 0) - t(a.completedAt, 0)),
  }
}

/** Groups by calendar week, starting on Sunday (0) or Monday (1). Anything unfinished from before today comes first. */
export function byWeek<T extends { dueAt: string; status: Status }>(list: T[], now: Date, weekStart: 0 | 1): { key: string; name: string; items: T[] }[] {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() - weekStart + 7) % 7))
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), here = start(now), groups = new Map<string, { key: string; name: string; items: T[] }>()
  for (const x of [...list].sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))) {
    const due = new Date(x.dueAt), late = x.status === 'todo' && dayDiff(now, due) < 0, w = start(due), n = Math.round(dayDiff(here, w) / 7)
    const key = late ? 'late' : dayKey(w), end = new Date(w.getFullYear(), w.getMonth(), w.getDate() + 6)
    const name = late ? 'Past due' : n === 0 ? 'This week' : n === 1 ? 'Next week' : n === -1 ? 'Last week' : `${fmt(w)} – ${fmt(end)}`
    if (!groups.has(key)) groups.set(key, { key, name, items: [] })
    groups.get(key)!.items.push(x)
  }
  const late = groups.get('late'); groups.delete('late')
  return [...(late ? [late] : []), ...groups.values()]
}

/** When a snoozed mail can come back. Never after a deadline that's still ahead, so close to one there may be no choice left. */
export function wakeTimes(e: Pick<Email, 'dueAt'>, now: Date): [string, Date][] {
  const at = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 8), monday = ((8 - now.getDay()) % 7) || 7
  const all: [string, Date][] = [['In 3 hours', new Date(now.getTime() + 3 * 3_600_000)], ['Tomorrow', at(1)], ...(monday > 1 ? [['Next week', at(monday)] as [string, Date]] : [])]
  const due = e.dueAt ? Date.parse(e.dueAt) : 0
  return due > now.getTime() ? all.filter(([, t]) => t.getTime() < due) : all
}
