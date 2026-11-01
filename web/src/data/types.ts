// TypeScript mirror of ../../contracts/*.schema.json. Keep both in sync.
export type Id = string
export type DateTime = string // ISO 8601 with offset
export type Status = 'todo' | 'completed'
export type Source = 'mock' | 'canvas' | 'manual' | 'icloud' | 'hermes' | 'ribbon'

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
  calendarId: Id; notes?: string | null
  kind: 'class' | 'personal' | 'other'; source: Source
}
export interface EventPatch {
  title?: string; startsAt?: DateTime; endsAt?: DateTime; allDay?: boolean; calendarId?: Id; notes?: string | null
}
export interface Todo {
  id: Id; text: string; status: Status; completedAt: DateTime | null
  sortOrder: number; createdAt: DateTime; source: Source
}
export interface UsageWindow { kind: 'five_hour' | 'seven_day'; percentUsed: number; resetsAt: DateTime }
export interface Usage { windows: UsageWindow[]; updatedAt: DateTime; source: Source }
export interface Snapshot {
  generatedAt: DateTime; assignments: Assignment[]; exams: Exam[]
  calendars: Calendar[]; events: CalendarEvent[]; todos: Todo[]; usage: Usage
}

interface MutationBase { mid: string; at: DateTime }
export type Mutation = MutationBase & (
  | { type: 'assignment.setStatus'; targetId: Id; status: Status }
  | { type: 'assignment.reorder'; ids: Id[] }
  | { type: 'exam.setStatus'; targetId: Id; status: Status }
  | { type: 'todo.add'; todo: Todo }
  | { type: 'todo.setStatus'; targetId: Id; status: Status }
  | { type: 'todo.reorder'; ids: Id[] }
  | { type: 'event.add'; event: CalendarEvent }
  | { type: 'event.update'; targetId: Id; patch: EventPatch }
  | { type: 'event.delete'; targetId: Id }
)
export type MutationInput = Mutation extends infer M ? (M extends MutationBase ? Omit<M, 'mid' | 'at'> : never) : never
