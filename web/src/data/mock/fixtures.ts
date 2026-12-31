import { inList } from './mail.ts'
import { planDay } from '../plan.ts'
import type { Assignment, Calendar, CalendarEvent, Email, Exam, PlanItem, Snapshot, Todo } from '../types.ts'

export const iso = (d: Date): string => {
  // ISO 8601 with the local offset, as the contract requires.
  const off = -d.getTimezoneOffset(); const sign = off >= 0 ? '+' : '-'
  const p = (n: number) => String(Math.abs(n)).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sign}${p(Math.trunc(off / 60))}:${p(off % 60)}`
}

/** Deterministic mock snapshot for a given `now`. Dates are relative to today, local time. */
export function makeSnapshot(now: Date): Snapshot {
  const D = (n: number, h: number, m = 0): Date => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, h, m)
  const base = { status: 'todo' as const, completedAt: null, source: 'mock' as const }

  const assignments: Assignment[] = [
    { id: 'as-1', title: 'Lab report', course: 'Physics', dueAt: iso(D(1, 23, 59)), sortOrder: 0, ...base },
    { id: 'as-2', title: 'Problem set 7', course: 'Calculus', dueAt: iso(D(2, 17)), sortOrder: 0, ...base },
    { id: 'as-3', title: 'Essay draft', course: 'Writing', dueAt: iso(D(4, 23, 59)), sortOrder: 0, ...base },
    { id: 'as-4', title: 'Project milestone', course: 'Design', dueAt: iso(D(7, 12)), sortOrder: 0, ...base },
    { id: 'as-5', title: 'Reading response', course: 'Writing', dueAt: iso(D(9, 23, 59)), sortOrder: 0, ...base },
  ]
  const exams: Exam[] = [
    { id: 'ex-1', title: 'Midterm', course: 'Calculus', startsAt: iso(D(3, 10)), endsAt: iso(D(3, 11, 30)), location: null, ...base },
    { id: 'ex-2', title: 'Quiz 4', course: 'Physics', startsAt: iso(D(5, 10)), endsAt: iso(D(5, 11)), location: null, ...base },
    { id: 'ex-3', title: 'Final exam', course: 'Physics', startsAt: iso(D(15, 14)), endsAt: iso(D(15, 16)), location: null, ...base },
  ]

  const calendars: Calendar[] = [
    { id: 'cal-classes', name: 'Classes', color: '#5b8def', source: 'mock' },
    { id: 'cal-personal', name: 'Personal', color: '#c084fc', source: 'mock' },
    { id: 'cal-fitness', name: 'Fitness', color: '#34d399', source: 'mock' },
    { id: 'cal-clubs', name: 'Clubs', color: '#f59e0b', source: 'mock' },
  ]

  const events: CalendarEvent[] = []
  // `endDay` = days after the start day the event ends on (1 for a session that crosses midnight).
  const slots: { title: string; days: number[]; from: [number, number]; to: [number, number]; endDay?: number; kind: CalendarEvent['kind']; slug: string; cal: string }[] = [
    { title: 'Physics lecture', days: [1, 3, 5], from: [9, 5], to: [9, 55], kind: 'class', slug: 'phys', cal: 'cal-classes' },
    { title: 'Calculus', days: [2, 4], from: [11, 0], to: [12, 15], kind: 'class', slug: 'calc', cal: 'cal-classes' },
    { title: 'Design studio', days: [3], from: [14, 0], to: [16, 0], kind: 'class', slug: 'design', cal: 'cal-classes' },
    { title: 'Gym', days: [1, 4], from: [18, 0], to: [19, 0], kind: 'personal', slug: 'gym', cal: 'cal-fitness' },
    { title: 'Morning run', days: [2, 6], from: [6, 0], to: [6, 45], kind: 'personal', slug: 'run', cal: 'cal-fitness' },
    { title: 'Robotics club', days: [4], from: [19, 30], to: [21, 0], kind: 'other', slug: 'robotics', cal: 'cal-clubs' },
    { title: 'Late study session', days: [3], from: [23, 0], to: [0, 30], endDay: 1, kind: 'personal', slug: 'latestudy', cal: 'cal-personal' },
  ]
  for (let n = -7; n <= 21; n++) {
    const day = D(n, 0); const dow = day.getDay()
    for (const s of slots) {
      if (!s.days.includes(dow)) continue
      const ymd = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
      events.push({ id: `ev-${s.slug}-${ymd}`, title: s.title, startsAt: iso(D(n, s.from[0], s.from[1])), endsAt: iso(D(n + (s.endDay ?? 0), s.to[0], s.to[1])), allDay: false, calendarId: s.cal, notes: null, kind: s.kind, source: 'mock' })
    }
  }
  // All-day events: startsAt = local midnight of the first day, endsAt = local midnight AFTER the last day (exclusive).
  const ymdOf = (n: number): string => { const d = D(n, 0); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
  events.push(
    { id: `ev-fair-${ymdOf(2)}`, title: 'Club fair', startsAt: iso(D(2, 0)), endsAt: iso(D(3, 0)), allDay: true, calendarId: 'cal-clubs', notes: null, kind: 'other', source: 'mock' },
    { id: `ev-fallbreak-${ymdOf(8)}`, title: 'Fall break', startsAt: iso(D(8, 0)), endsAt: iso(D(10, 0)), allDay: true, calendarId: 'cal-personal', notes: null, kind: 'personal', source: 'mock' },
  )

  const created = iso(D(-3, 9))
  const todos: Todo[] = [
    { id: 'td-1', text: 'Reply to advisor email', sortOrder: 0, createdAt: created, ...base },
    { id: 'td-2', text: 'Book lab slot', sortOrder: 1, createdAt: created, ...base },
    { id: 'td-3', text: 'Laundry', sortOrder: 2, createdAt: created, ...base },
    { id: 'td-4', text: 'Renew library books', sortOrder: 3, createdAt: created, ...base },
    { id: 'td-5', text: 'Pay phone bill', sortOrder: 4, createdAt: created, status: 'completed', completedAt: iso(D(-1, now.getHours(), now.getMinutes())), source: 'mock' },
  ]

  // The same six mails as Home's Email Highlights (EmailPanel.tsx).
  const mail = (id: string, from: string, subject: string, received: Date, need: string | null, due: Date | null): Email =>
    ({ id, from, subject, receivedAt: iso(received), need, dueAt: due && iso(due), snoozedUntil: null, ...inList(id), ...base })
  const ago = (h: number) => new Date(now.getTime() - h * 3_600_000)
  const emails: Email[] = [
    mail('m1', 'Dr. Okafor', 'Re: Thermo midterm review session moved to Thursday', ago(2), null, null),
    mail('m2', 'Canvas', 'Grade posted: Statics Homework 7', ago(5), null, null),
    mail('m3', 'Priya Nair', 'Can you send the lab data before Friday?', D(-1, 16, 20), 'Send Priya the lab data', D(2, 17)),
    mail('m4', 'University Registrar', 'Spring course registration closes November 15', D(-1, 9), 'Register for spring courses', D(11, 23, 59)),
    mail('m5', 'Prof. Lindqvist', 'Fluid Mechanics project groups assigned', D(-2, 11), 'Find your project group and say hello', null),
    mail('m6', 'Career Services', 'Reminder: internship fair RSVP due this week', D(-3, 10), 'RSVP for the internship fair', D(3, 23, 59)),
  ]
  const plan: PlanItem[] = [
    { ref: 'todo:td-1', day: planDay(now, 3, -1), minutes: 15, doneAt: null },
    { ref: 'assignment:as-1', day: planDay(now, 3), minutes: 90, doneAt: null },
    { ref: 'exam:ex-1', day: planDay(now, 3), minutes: 45, doneAt: null },
    { ref: 'assignment:as-2', day: planDay(now, 3), minutes: null, doneAt: null },
    { ref: 'todo:td-2', day: planDay(now, 3, 1), minutes: null, doneAt: null },
  ]

  const nextHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1)
  const sessionReset = new Date(nextHour.getTime() + 2 * 3_600_000)
  const daysToFri = ((5 - now.getDay()) + 7) % 7 || 7
  const weeklyReset = D(daysToFri, 9)

  return {
    generatedAt: iso(now), assignments, exams, calendars, events, todos, emails, plan, classes: [],
    usage: {
      windows: [
        { kind: 'five_hour', percentUsed: 42, resetsAt: iso(sessionReset) },
        { kind: 'seven_day', percentUsed: 82, resetsAt: iso(weeklyReset) },
      ],
      updatedAt: iso(now), source: 'mock',
    },
  }
}
