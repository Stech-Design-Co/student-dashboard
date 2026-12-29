// A past day on the Planner: what was done and what was left over, as the plan stood when that day ended. Nothing here changes anything.
import { useEffect, useState } from 'react'
import { useSnapshot, useSource, useUi } from '../../data/DataProvider.tsx'
import { fmtClock } from '../../data/derive.ts'
import { clears, fmtMinutes, planEnd, planView, type Planned } from '../../data/plan.ts'
import type { PastPlan } from '../../data/types.ts'
import { Check } from '../icons.tsx'
import { taskName, taskOf } from './parts.tsx'

/** Asked for each time a day is opened, and kept nowhere. since: when History begins, undefined until an answer has said so.
 *  yesterday: asked about when the page opens, so the arrow back knows whether there is a past at all.
 *  note: what to say in place of the lists. */
export function usePastDay(day: string | null, yesterday: string): { since: string | null | undefined; done: Planned[]; left: Planned[]; note: string } {
  const source = useSource(), snapshot = useSnapshot(), { ui } = useUi(), offline = !!source.offline
  const [got, setGot] = useState<{ day: string; answer: PastPlan | null } | null>(null)
  const [since, setSince] = useState<string | null>()
  useEffect(() => {
    if (!day) return
    let late = false // another day was asked for since: this answer is nobody's
    setGot(null)
    source.pastPlan(planEnd(day, ui.planDayStart)).then(
      answer => { if (!late) { setGot({ day, answer }); setSince(answer.since) } },
      () => { if (!late) setGot({ day, answer: null }) })
    return () => { late = true }
  }, [day, ui.planDayStart, offline, source])

  useEffect(() => {
    let late = false
    source.pastPlan(planEnd(yesterday, ui.planDayStart)).then(a => { if (!late) setSince(a.plan ? a.since : null) }, () => {})
    return () => { late = true }
  }, [yesterday, ui.planDayStart, source])

  if (!day) return { since, done: [], left: [], note: '' }
  const here = got?.day === day ? got : null, plan = here?.answer?.plan
  const view = plan ? planView({ ...snapshot, ...plan }, planEnd(day, ui.planDayStart), ui) : null
  const done = view ? [...view.done].reverse() : [], left = view?.today ?? []
  const note = !here ? 'Loading…' : !here.answer ? 'Can’t reach the server, so this day can’t be shown.'
    : !view ? 'History doesn’t go back to this day.' : done.length + left.length ? '' : 'Nothing was planned this day.'
  return { since, done, left, note }
}

/** The rows stand where today's do: the same space for the handle, the same box, the same start of the name. */
export function PastLists({ day, done, left }: { day: string; done: Planned[]; left: Planned[] }) {
  const { ui } = useUi(), next = planEnd(day, ui.planDayStart).getTime() + 1
  const row = (t: Planned, when: string) => {
    const info = [taskOf(t), t.minutes && `${fmtMinutes(t.minutes)} planned`].filter(Boolean).join(' · ')
    return (
      <li key={t.ref} data-ref={t.ref} className="row pl-past">
        <span className="gs" aria-hidden="true" />
        <span className="tk">
          <span className={t.status === 'completed' ? 'tg done' : 'tg none'} aria-hidden="true"><Check /></span>
          <span className="tx"><span className="t1">{taskName(t)}</span>{info && <span className="t2">{info}</span>}</span>
        </span>
        <span className="pl-when">{when}</span>
      </li>
    )
  }
  return (
    <>
      {done.length > 0 && <><h2 className="h pl-h">Resolved</h2><ul aria-label="Resolved">{done.map(t => row(t, fmtClock(new Date(t.completedAt!))))}</ul></>}
      {left.length > 0 && <><h2 className="h pl-h">Left over</h2><ul aria-label="Left over">{left.map(t => row(t, clears(t.date, next, ui) ? 'Back in the list' : 'Rolled over'))}</ul></>}
    </>
  )
}
