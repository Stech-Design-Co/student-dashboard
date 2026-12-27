import type { Mutation, Snapshot } from './types.ts'

/** What a change was meant to do, in a few words. */
export function describe(m: Mutation, s: Snapshot): string {
  const named = (list: { id: string; title?: string; text?: string }[], id: string, kind: string) => {
    const x = list.find(i => i.id === id)
    return x ? `“${x.title ?? x.text}”` : `${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} that is gone`
  }
  const planned = (ref: string) => {
    const [kind, id] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)]
    if (kind === 'email') return `your reply to ${s.emails.find(e => e.id === id)?.from ?? 'an email that is gone'}`
    return kind === 'todo' ? named(s.todos, id, 'task') : named(kind === 'exam' ? s.exams : s.assignments, id, kind)
  }
  const mail = (id: string) => { const e = s.emails.find(x => x.id === id); return e ? `“${e.need ?? e.subject}”` : 'an email that is gone' }
  switch (m.type) {
    case 'plan.put': return `Plan ${planned(m.ref)} for ${new Date(`${m.day}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}`
    case 'plan.remove': return `Take ${planned(m.ref)} out of your plan`
    case 'plan.length': return `Change how long ${planned(m.ref)} takes`
    case 'plan.rename': return `Rename ${planned(m.ref)} in your plan`
    case 'todo.rename': return `Rename ${named(s.todos, m.targetId, 'task')} to “${m.text}”`
    case 'plan.setDone': return `Mark today’s work on ${planned(m.ref)} as ${m.done ? 'done' : 'not done'}`
    case 'email.setStatus': return `Mark ${mail(m.targetId)} as ${m.status === 'completed' ? 'done' : 'not done'}`
    case 'email.snooze': return m.until ? `Snooze ${mail(m.targetId)}` : `Bring back ${mail(m.targetId)}`
    case 'assignment.setStatus': return `Mark ${named(s.assignments, m.targetId, 'assignment')} as ${m.status === 'completed' ? 'done' : 'not done'}`
    case 'exam.setStatus': return `Mark ${named(s.exams, m.targetId, 'exam')} as ${m.status === 'completed' ? 'done' : 'not done'}`
    case 'todo.setStatus': return `Mark ${named(s.todos, m.targetId, 'task')} as ${m.status === 'completed' ? 'done' : 'not done'}`
    case 'assignment.reorder': return 'Change the order of your assignments'
    case 'todo.reorder': return 'Change the order of your tasks'
    case 'assignment.add': return `Add the assignment “${m.assignment.title}”`
    case 'exam.add': return `Add the exam “${m.exam.title}”`
    case 'assignment.update': return `Change ${named(s.assignments, m.targetId, 'assignment')}`
    case 'exam.update': return `Change ${named(s.exams, m.targetId, 'exam')}`
    case 'assignment.delete': return `Delete ${named(s.assignments, m.targetId, 'assignment')}`
    case 'exam.delete': return `Delete ${named(s.exams, m.targetId, 'exam')}`
    case 'todo.add': return `Add the task “${m.todo.text}”`
    case 'todo.delete': return `Delete ${named(s.todos, m.targetId, 'task')}`
    case 'class.add': return `Add the class “${m.name}”`
    case 'class.rename': return `Rename the class “${m.from}” to “${m.to}”`
    case 'class.remove': return `Take the class “${m.name}” out of your list`
    case 'event.add': return `Add the event “${m.event.title}”`
    case 'event.addMany': return `Add “${m.events[0].title}”, ${m.events.length} times`
    case 'event.updateMany': return `Change ${m.changes.length} meetings of ${named(s.events, m.changes[0].targetId, 'event')}`
    case 'event.deleteMany': return `Delete ${m.ids.length} meetings of ${named(s.events, m.ids[0], 'event')}`
    case 'calendar.add': return `Add the calendar “${m.calendar.name}”`
    case 'calendar.update': return `Change the calendar “${s.calendars.find(c => c.id === m.targetId)?.name ?? 'that is gone'}”`
    case 'calendar.delete': return `Delete the calendar “${s.calendars.find(c => c.id === m.targetId)?.name ?? 'that is gone'}”`
    case 'event.delete': return `Delete ${named(s.events, m.targetId, 'event')}`
    case 'event.update': {
      const e = named(s.events, m.targetId, 'event'), p = m.patch
      if (p.title !== undefined) return `Rename ${e} to “${p.title}”`
      if (p.startsAt !== undefined || p.endsAt !== undefined || p.allDay !== undefined) return `Change the time of ${e}`
      return p.calendarId !== undefined ? `Move ${e} to another calendar` : `Change the notes of ${e}`
    }
  }
}

/** The API's validation messages ("0/event/startsAt: ...") as one plain sentence. */
export function plainWhy(why: string[]): string {
  const all = why.join(' ')
  if (/date-time|(At|Date)\b[^']*: /.test(all)) return 'A date or time in it isn’t valid.'
  if (/required property/.test(all)) return 'A part of it is missing.'
  if (/unexpected|too long|too short|non-empty/.test(all)) return 'Something in it is too long, empty or not expected.'
  return 'The server didn’t accept what’s in it.'
}
