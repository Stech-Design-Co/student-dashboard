import { useEffect, useMemo, useState } from 'react'
import type { CalendarItem } from '../../data/derive.ts'
import { IconButton } from '../Segmented.tsx'
import { ChevronLeft, ChevronRight } from '../icons.tsx'
import { useUi } from '../../data/DataProvider.tsx'
import { addMonths, dayLabel, miniGrid, monthTitle, sameDay, weekdays } from './dates.ts'

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const ymd = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Small month beside the Day view: browse months, click a date to move the anchor. */
export function MiniMonth({ anchor, now, items, onPick }: { anchor: Date; now: Date; items: CalendarItem[]; onPick: (d: Date) => void }) {
  const [shown, setShown] = useState(() => new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  const anchorMonth = anchor.getFullYear() * 12 + anchor.getMonth()
  useEffect(() => { setShown(new Date(Math.floor(anchorMonth / 12), anchorMonth % 12, 1)) }, [anchorMonth])
  const busy = useMemo(() => {
    const s = new Set<string>()
    for (const i of items) {
      // Timed items crossing midnight mark both days.
      for (let d = new Date(i.startsAt.getFullYear(), i.startsAt.getMonth(), i.startsAt.getDate()); d < i.endsAt || sameDay(d, i.startsAt); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
        s.add(ymd(d))
        if (i.allDay) break
      }
    }
    return s
  }, [items])
  const ws = useUi().ui.weekStart
  const cells = miniGrid(shown, ws)
  return (
    <section className="mini" aria-label="Month">
      <div className="mini-head">
        <h3 className="mini-title">{monthTitle(shown)}</h3>
        <div className="mini-nav">
          <IconButton label="Previous month" onClick={() => setShown(s => addMonths(s, -1))}><ChevronLeft size={14} /></IconButton>
          <IconButton label="Next month" onClick={() => setShown(s => addMonths(s, 1))}><ChevronRight size={14} /></IconButton>
        </div>
      </div>
      <div className="mini-grid">
        {weekdays(DOW, ws).map((d, i) => <div key={i} className="mini-dow" aria-hidden="true">{d}</div>)}
        {cells.map(d => {
          const out = d.getMonth() !== shown.getMonth()
          const today = sameDay(d, now)
          const sel = sameDay(d, anchor)
          const cls = ['mini-d', out ? 'out' : '', today ? 'today' : '', sel ? 'sel' : ''].filter(Boolean).join(' ')
          return (
            <button key={d.getTime()} type="button" className={cls} aria-label={dayLabel(d)} aria-pressed={sel}
              aria-current={today ? 'date' : undefined} onClick={() => onPick(d)}>
              <span className="mini-n">{d.getDate()}</span>
              <span className={busy.has(ymd(d)) ? 'mini-dot on' : 'mini-dot'} aria-hidden="true" />
            </button>
          )
        })}
      </div>
    </section>
  )
}
