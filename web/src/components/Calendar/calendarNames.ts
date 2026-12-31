import { OWN_CALENDAR } from '../../data/reduce.ts'
import type { Calendar } from '../../data/types.ts'

export const NAME_MAX = 80 // as contracts/mutation.schema.json
/** Yours to rename, recolor and (all but Personal) delete. The others come from a feed. */
export const isOwn = (c: Calendar): boolean => c.source === 'manual' || c.id === OWN_CALENDAR

/** What's wrong with a name in plain words, or ''. self: the calendar being renamed. */
export function nameProblem(name: string, calendars: Calendar[], self?: string): string {
  const v = name.trim().toLowerCase()
  if (!v) return 'Give the calendar a name.'
  if (v.length > NAME_MAX) return `A name can be ${NAME_MAX} characters at most.`
  const had = calendars.find(c => c.id !== self && c.name.trim().toLowerCase() === v)
  return had ? `You already have a calendar called “${had.name}”.` : ''
}

const COLORS = ['#38bdf8', '#f472b6', '#a3e635', '#fb7185', '#2dd4bf', '#facc15', '#a78bfa', '#fb923c']
/** A color no calendar has yet, to start a new one with. */
export const freshColor = (calendars: Calendar[]): string => COLORS.find(c => !calendars.some(x => x.color.toLowerCase() === c)) ?? COLORS[calendars.length % COLORS.length]
