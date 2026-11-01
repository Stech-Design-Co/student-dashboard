import type { Assignment, CalendarEvent, Exam, Snapshot, Todo } from '../types.ts'

const iso = (d: Date): string => {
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
    { id: 'as-2', title: 'Problem set 7', course: 'Calculus', dueAt: iso(D(2, 17)), sortOrder: 1, ...base },
    { id: 'as-3', title: 'Essay draft', course: 'Writing', dueAt: iso(D(4, 23, 59)), sortOrder: 2, ...base },
    { id: 'as-4', title: 'Project milestone', course: 'Design', dueAt: iso(D(7, 12)), sortOrder: 3, ...base },
    { id: 'as-5', title: 'Reading response', course: 'Writing', dueAt: iso(D(9, 23, 59)), sortOrder: 4, ...base },
  ]
  const exams: Exam[] = [
    { id: 'ex-1', title: 'Midterm', course: 'Calculus', startsAt: iso(D(3, 10)), endsAt: iso(D(3, 11, 30)), location: null, ...base },
    { id: 'ex-2', title: 'Quiz 4', course: 'Physics', startsAt: iso(D(5, 10)), endsAt: iso(D(5, 11)), location: null, ...base },
    { id: 'ex-3', title: 'Final exam', course: 'Physics', startsAt: iso(D(15, 14)), endsAt: iso(D(15, 16)), location: null, ...base },
  ]

  const events: CalendarEvent[] = []
  const slots: { title: string; days: number[]; from: [number, number]; to: [number, number]; kind: CalendarEvent['kind']; slug: string }[] = [
    { title: 'Physics lecture', days: [1, 3, 5], from: [9, 5], to: [9, 55], kind: 'class', slug: 'phys' },
    { title: 'Calculus', days: [2, 4], from: [11, 0], to: [12, 15], kind: 'class', slug: 'calc' },
    { title: 'Design studio', days: [3], from: [14, 0], to: [16, 0], kind: 'class', slug: 'design' },
    { title: 'Gym', days: [1, 4], from: [18, 0], to: [19, 0], kind: 'personal', slug: 'gym' },
  ]
  for (let n = -7; n <= 21; n++) {
    const day = D(n, 0); const dow = day.getDay()
    for (const s of slots) {
      if (!s.days.includes(dow)) continue
      const ymd = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
      events.push({ id: `ev-${s.slug}-${ymd}`, title: s.title, startsAt: iso(D(n, s.from[0], s.from[1])), endsAt: iso(D(n, s.to[0], s.to[1])), allDay: false, kind: s.kind, source: 'mock' })
    }
  }

  const created = iso(D(-3, 9))
  const todos: Todo[] = [
    { id: 'td-1', text: 'Reply to advisor email', sortOrder: 0, createdAt: created, ...base },
    { id: 'td-2', text: 'Book lab slot', sortOrder: 1, createdAt: created, ...base },
    { id: 'td-3', text: 'Laundry', sortOrder: 2, createdAt: created, ...base },
    { id: 'td-4', text: 'Renew library books', sortOrder: 3, createdAt: created, ...base },
    { id: 'td-5', text: 'Pay phone bill', sortOrder: 4, createdAt: created, status: 'completed', completedAt: iso(D(-1, now.getHours(), now.getMinutes())), source: 'mock' },
  ]

  const nextHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1)
  const sessionReset = new Date(nextHour.getTime() + 2 * 3_600_000)
  const daysToFri = ((5 - now.getDay()) + 7) % 7 || 7
  const weeklyReset = D(daysToFri, 9)

  return {
    generatedAt: iso(now), assignments, exams, events, todos,
    usage: {
      windows: [
        { kind: 'five_hour', percentUsed: 42, resetsAt: iso(sessionReset) },
        { kind: 'seven_day', percentUsed: 82, resetsAt: iso(weeklyReset) },
      ],
      updatedAt: iso(now), source: 'mock',
    },
  }
}
