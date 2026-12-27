import type { Mutation, Snapshot, Status, DateTime } from './types.ts'

const setStatus = <T extends { id: string; status: Status; completedAt: DateTime | null }>(
  list: T[], id: string, status: Status, at: DateTime,
): T[] => list.map(x => (x.id === id ? { ...x, status, completedAt: status === 'completed' ? at : null } : x))

const reorder = <T extends { id: string; sortOrder: number }>(list: T[], ids: string[]): T[] => {
  const pos = new Map(ids.map((id, i) => [id, i]))
  return list.map(x => (pos.has(x.id) ? { ...x, sortOrder: pos.get(x.id)! } : x))
}

const add = <T extends { id: string }>(list: T[], x: T): T[] => (list.some(o => o.id === x.id) ? list : [...list, x])
/** Undefined keys are dropped, so { notes: undefined } cannot erase a value; null is a real value. */
const update = <T extends { id: string }>(list: T[], id: string, patch: Partial<NoInfer<T>>): T[] => {
  const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined))
  return list.map(x => (x.id === id ? { ...x, ...set } : x))
}
const drop = <T extends { id: string }>(list: T[], id: string): T[] => list.filter(x => x.id !== id)

/** Everyone's first calendar. It can't be deleted. */
export const OWN_CALENDAR = 'cal-personal'

/** Pure: fold one mutation into a snapshot. Unknown targets are ignored. */
export function applyMutation(s: Snapshot, m: Mutation): Snapshot {
  switch (m.type) {
    case 'assignment.setStatus': return { ...s, assignments: setStatus(s.assignments, m.targetId, m.status, m.at) }
    case 'assignment.reorder': return { ...s, assignments: reorder(s.assignments, m.ids) }
    case 'exam.setStatus': return { ...s, exams: setStatus(s.exams, m.targetId, m.status, m.at) }
    case 'assignment.add': return { ...s, assignments: add(s.assignments, m.assignment) }
    case 'assignment.update': return { ...s, assignments: update(s.assignments, m.targetId, m.patch) }
    case 'assignment.delete': return { ...s, assignments: drop(s.assignments, m.targetId) }
    case 'exam.add': return { ...s, exams: add(s.exams, m.exam) }
    case 'exam.update': return { ...s, exams: update(s.exams, m.targetId, m.patch) }
    case 'exam.delete': return { ...s, exams: drop(s.exams, m.targetId) }
    case 'todo.add': {
      if (s.todos.some(t => t.id === m.todo.id)) return s
      const max = s.todos.reduce((a, t) => Math.max(a, t.sortOrder), -1)
      return { ...s, todos: [...s.todos, { ...m.todo, sortOrder: max + 1 }] }
    }
    case 'todo.setStatus': return { ...s, todos: setStatus(s.todos, m.targetId, m.status, m.at) }
    case 'todo.reorder': return { ...s, todos: reorder(s.todos, m.ids) }
    case 'event.add': return { ...s, events: add(s.events, m.event) }
    case 'event.update': return { ...s, events: update(s.events, m.targetId, m.patch) }
    case 'plan.put': {
      const old = s.plan.find(p => p.ref === m.ref), rest = s.plan.filter(p => p.ref !== m.ref), at = rest.findIndex(p => p.ref === m.before)
      const item = { ...old, ref: m.ref, day: m.day, minutes: old?.minutes ?? null, doneAt: null }
      return { ...s, plan: at < 0 ? [...rest, item] : [...rest.slice(0, at), item, ...rest.slice(at)] }
    }
    case 'plan.remove': return { ...s, plan: s.plan.filter(p => p.ref !== m.ref) }
    case 'plan.length': return { ...s, plan: s.plan.map(p => (p.ref === m.ref ? { ...p, minutes: m.minutes } : p)) }
    case 'plan.rename': return { ...s, plan: s.plan.map(p => (p.ref === m.ref ? { ...p, title: m.title } : p)) }
    case 'todo.delete': return { ...s, todos: drop(s.todos, m.targetId) }
    case 'class.add': return s.classes.includes(m.name) ? s : { ...s, classes: [...s.classes, m.name] }
    case 'class.rename': { // onto a name you already have: the two become one
      const to = <T extends { course: string }>(list: T[]): T[] => list.map(x => (x.course === m.from ? { ...x, course: m.to } : x))
      return { ...s, assignments: to(s.assignments), exams: to(s.exams), classes: [...new Set(s.classes.map(c => (c === m.from ? m.to : c)))] }
    }
    case 'class.remove': return { ...s, classes: s.classes.filter(c => c !== m.name) } // work keeps its class
    case 'todo.rename': return { ...s, todos: s.todos.map(t => (t.id === m.targetId ? { ...t, text: m.text } : t)) }
    case 'plan.setDone': return { ...s, plan: s.plan.map(p => (p.ref === m.ref ? { ...p, doneAt: m.done ? m.at : null } : p)) }
    case 'email.setStatus': return { ...s, emails: setStatus(s.emails, m.targetId, m.status, m.at) }
    case 'email.snooze': return { ...s, emails: s.emails.map(e => (e.id === m.targetId ? { ...e, snoozedUntil: m.until } : e)) }
    case 'event.delete': return { ...s, events: drop(s.events, m.targetId) }
    case 'event.addMany': return { ...s, events: m.events.reduce(add, s.events) }
    case 'event.updateMany': {
      const patches = new Map(m.changes.map(c => [c.targetId, c.patch]))
      return { ...s, events: s.events.map(e => (patches.has(e.id) ? update([e], e.id, patches.get(e.id)!)[0] : e)) }
    }
    case 'event.deleteMany': return { ...s, events: s.events.filter(e => !m.ids.includes(e.id)) }
    case 'calendar.add': return { ...s, calendars: add(s.calendars, m.calendar) }
    case 'calendar.update': return { ...s, calendars: update(s.calendars, m.targetId, m.patch) }
    case 'calendar.delete': {
      if (m.targetId === OWN_CALENDAR || !s.calendars.some(c => c.id === m.targetId)) return s
      const on = (e: { calendarId: string }) => e.calendarId === m.targetId
      return { ...s, calendars: drop(s.calendars, m.targetId), events: m.events === 'delete' ? s.events.filter(e => !on(e)) : s.events.map(e => (on(e) ? { ...e, calendarId: OWN_CALENDAR } : e)) }
    }
  }
}
