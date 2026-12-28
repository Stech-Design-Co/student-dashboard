// TypeScript mirror of ../../contracts/*.schema.json. Keep both in sync.
export type Id = string
export type DateTime = string // ISO 8601 with offset
export type Status = 'todo' | 'completed'
export type Source = 'mock' | 'canvas' | 'manual' | 'icloud' | 'hermes' | 'ribbon' | 'claude'

export interface Assignment {
  id: Id; title: string; course: string; dueAt: DateTime
  status: Status; completedAt: DateTime | null; sortOrder: number; source: Source; url?: string | null
}
export interface Exam {
  id: Id; title: string; course: string; startsAt: DateTime; endsAt: DateTime
  location: string | null; status: Status; completedAt: DateTime | null; source: Source
}
/** A named, colored calendar events belong to. `color` is `#rrggbb`. */
export interface Calendar { id: Id; name: string; color: string; source: Source }
/** All-day convention: startsAt = local midnight of the first day, endsAt = local midnight AFTER the last day (exclusive). */
export interface CalendarEvent {
  id: Id; title: string; startsAt: DateTime; endsAt: DateTime; allDay: boolean
  calendarId: Id; notes?: string | null; /** The meetings of one repeating event share it. */ series?: string | null
  kind: 'class' | 'personal' | 'other'; source: Source
}
export interface EventPatch {
  title?: string; startsAt?: DateTime; endsAt?: DateTime; allDay?: boolean; calendarId?: Id; notes?: string | null; series?: string | null
}
export type AssignmentPatch = Partial<Pick<Assignment, 'title' | 'course' | 'dueAt' | 'url'>>
export type ExamPatch = Partial<Pick<Exam, 'title' | 'course' | 'startsAt' | 'endsAt' | 'location'>>
export interface Todo {
  id: Id; text: string; status: Status; completedAt: DateTime | null
  sortOrder: number; createdAt: DateTime; source: Source
}
/** need: what it asks of you, in plain words; null when it's only news. */
export interface Email {
  id: Id; from: string; subject: string; receivedAt: DateTime; need: string | null; dueAt: DateTime | null
  status: Status; completedAt: DateTime | null; snoozedUntil: DateTime | null; source: Source
  /** Only as the source sends it: the start of the text, what an agent made of it, and whether a draft is there. The rest is a MailText. */
  preview?: string | null; summary?: string | null; draft?: boolean
}
/** An email in full, fetched when it is opened and kept nowhere in the browser. asked: a draft was asked for (only sample data has this so far). */
export interface MailText { text: string | null; summary: string | null; draft: string | null; draftBy: string | null; attachments: string[]; asked?: 'writing' | 'failed' }
/** What a planned thing points at, such as `assignment:as-1`. */
export type Ref = `${'assignment' | 'exam' | 'todo' | 'email'}:${string}`
/** Your order is the order of the list. day is local, YYYY-MM-DD. title: your own name for it here. doneAt: this piece of work is done, the assignment or exam itself is untouched. A to-do or an email is simply done. */
export interface PlanItem { ref: Ref; day: string; title?: string | null; minutes: number | null; doneAt: DateTime | null }
/** resetsAt: null while no window is running. */
export interface UsageWindow { kind: 'five_hour' | 'seven_day'; percentUsed: number; resetsAt: DateTime | null }
export interface Usage { windows: UsageWindow[]; updatedAt: DateTime; source: Source }
export interface Snapshot {
  generatedAt: DateTime; assignments: Assignment[]; exams: Exam[]
  calendars: Calendar[]; events: CalendarEvent[]; todos: Todo[]; emails: Email[]; plan: PlanItem[]; usage: Usage
  /** Classes you keep in the list yourself, with or without work in them. classNames() adds the ones your work names. */
  classes: string[]
}
/** The plan as it stood at some moment, with what it points at. since: when that begins to be known. plan: null before then. */
export interface PastPlan { since: DateTime | null; plan: Pick<Snapshot, 'plan' | 'assignments' | 'exams' | 'todos' | 'emails'> | null }

interface MutationBase { mid: string; at: DateTime }
export type Mutation = MutationBase & (
  | { type: 'assignment.setStatus'; targetId: Id; status: Status }
  | { type: 'assignment.reorder'; ids: Id[] }
  | { type: 'exam.setStatus'; targetId: Id; status: Status }
  | { type: 'assignment.add'; assignment: Assignment }
  | { type: 'assignment.update'; targetId: Id; patch: AssignmentPatch }
  | { type: 'assignment.delete'; targetId: Id }
  | { type: 'exam.add'; exam: Exam }
  | { type: 'exam.update'; targetId: Id; patch: ExamPatch }
  | { type: 'exam.delete'; targetId: Id }
  | { type: 'todo.add'; todo: Todo }
  | { type: 'todo.setStatus'; targetId: Id; status: Status }
  | { type: 'todo.reorder'; ids: Id[] }
  | { type: 'todo.delete'; targetId: Id }
  | { type: 'class.add'; name: string }
  | { type: 'class.rename'; from: string; to: string }
  | { type: 'class.remove'; name: string }
  | { type: 'event.add'; event: CalendarEvent }
  | { type: 'event.update'; targetId: Id; patch: EventPatch }
  | { type: 'event.delete'; targetId: Id }
  | { type: 'event.addMany'; events: CalendarEvent[] }
  | { type: 'event.updateMany'; changes: { targetId: Id; patch: EventPatch }[] }
  | { type: 'event.deleteMany'; ids: Id[] }
  | { type: 'calendar.add'; calendar: Calendar }
  | { type: 'calendar.update'; targetId: Id; patch: { name?: string; color?: string } }
  | { type: 'calendar.delete'; targetId: Id; events: 'delete' | 'move' }
  | { type: 'plan.put'; ref: Ref; day: string; before: Ref | null }
  | { type: 'plan.remove'; ref: Ref }
  | { type: 'plan.length'; ref: Ref; minutes: number | null }
  | { type: 'plan.rename'; ref: Ref; title: string | null }
  | { type: 'todo.rename'; targetId: Id; text: string }
  | { type: 'plan.setDone'; ref: Ref; done: boolean }
  | { type: 'email.setStatus'; targetId: Id; status: Status }
  | { type: 'email.snooze'; targetId: Id; until: DateTime | null }
)
export type MutationInput = Mutation extends infer M ? (M extends MutationBase ? Omit<M, 'mid' | 'at'> : never) : never
