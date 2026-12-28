import type { ReactNode } from 'react'
import { dayWords } from '../../data/plan.ts'
import './rolled.css'

const Turn = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5v7a4 4 0 0 0 4 4h11M14.5 11.5 19 16l-4.5 4.5" /></svg>

/** What marks a thing that rolled over from an earlier day: on the first visit of a day the words, on a line of their own (under);
 *  afterwards a small turning arrow right after the name (after), with the same words on hover and for screen readers.
 *  first: useFirstVisit; nothing is shown while it isn't known. today: the date the plan is on. */
export function rolled(t: { daysLeft: number }, first: boolean | null, today: Date): { after?: ReactNode; under?: ReactNode } {
  if (!t.daysLeft || first === null) return {}
  const words = `Rolled over from ${dayWords(t.daysLeft, today)}`
  return first ? { under: <span className="ro-flag"><span><Turn />{words}</span></span> }
    : { after: <span className="ro-mark" role="img" aria-label={words} title={words}><Turn /></span> }
}
