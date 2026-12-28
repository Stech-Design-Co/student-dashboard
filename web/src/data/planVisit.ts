// Which visit is the first one of a plan day, for this person, on whatever device (preference planSeen).
import { useEffect, useState } from 'react'
import { useNow, useSource, useUi } from './DataProvider.tsx'
import { planDay, visitOf, type Visit } from './plan.ts'
import { mine } from './storage.ts'

/** Per person, for as long as the page is open: what this visit found, however often planSeen has been written since. */
const visits = new Map<string, Visit>()

/** Call it where the plan is shown. true: this visit is the first to see today's plan, so what rolled over says so in words.
 *  false: it has been seen, so only the small mark. null: not known yet. */
export function useFirstVisit(): boolean | null {
  const source = useSource(), now = useNow(), { ui, setPlanPrefs } = useUi(), [, draw] = useState(0)
  const who = mine('plan'), today = planDay(now, ui.planDayStart)
  useEffect(() => {
    let off = false
    const known = () => (visits.get(who)?.day ?? '') >= today
    const look = async () => {
      if (document.visibilityState !== 'visible') return // nobody has seen a page behind another tab
      if (!known()) {
        // Asked afresh: another device may have been here a minute ago. Out of reach, this browser's own copy has to do.
        const theirs = await source.peekPrefs?.().then(p => (typeof p.planSeen === 'string' ? p.planSeen : null), () => null)
        if (off) return
        if (!known()) {
          const seen = [ui.planSeen, theirs ?? null].reduce((a, b) => (b && (!a || b > a) ? b : a))
          visits.set(who, visitOf(null, seen, today))
          if (!seen || seen < today) setPlanPrefs({ planSeen: today })
        }
      }
      draw(n => n + 1)
    }
    void look()
    document.addEventListener('visibilitychange', look)
    return () => { off = true; document.removeEventListener('visibilitychange', look) }
  }, [who, today, source]) // eslint-disable-line react-hooks/exhaustive-deps
  const visit = visits.get(who)
  return visit && visit.day >= today ? visit.first : null
}
