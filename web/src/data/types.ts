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
export interface CalendarEvent {
  id: Id; title: string; startsAt: DateTime; endsAt: DateTime; allDay: boolean
  kind: 'class' | 'personal' | 'other'; source: Source
}
export interface Todo {
  id: Id; text: string; status: Status; completedAt: DateTime | null
  sortOrder: number; createdAt: DateTime; source: Source
}
export interface UsageWindow { kind: 'five_hour' | 'seven_day'; percentUsed: number; resetsAt: DateTime }
export interface Usage { windows: UsageWindow[]; updatedAt: DateTime; source: Source }
export interface Snapshot {
  generatedAt: DateTime; assignments: Assignment[]; exams: Exam[]
  events: CalendarEvent[]; todos: Todo[]; usage: Usage
}

interface MutationBase { mid: string; at: DateTime }
export type Mutation = MutationBase & (
  | { type: 'assignment.setStatus'; targetId: Id; status: Status }
  | { type: 'assignment.reorder'; ids: Id[] }
  | { type: 'exam.setStatus'; targetId: Id; status: Status }
  | { type: 'todo.add'; todo: Todo }
  | { type: 'todo.setStatus'; targetId: Id; status: Status }
  | { type: 'todo.reorder'; ids: Id[] }
)
export type MutationInput = Mutation extends infer M ? (M extends MutationBase ? Omit<M, 'mid' | 'at'> : never) : never
