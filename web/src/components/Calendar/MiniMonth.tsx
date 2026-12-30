import { useEffect, useMemo, useState } from 'react'
import { startOfDay } from '../../data/derive.ts'
import { IconButton } from '../Segmented.tsx'
import { ChevronLeft, ChevronRight } from '../icons.tsx'
import { useCalendarItems, useUi } from '../../data/DataProvider.tsx'
import { addDays, addMonths, dayLabel, miniGrid, monthTitle, sameDay, weekdays } from './dates.ts'

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const ymd = (d: Date): string => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`

/** Small month beside the Day view: browse months, click a date to move the anchor. */
export function MiniMonth({ anchor, now, onPick }: { anchor: Date; now: Date; onPick: (d: Date) => void }) {
  const [shown, setShown] = useState(() => new Date(anchor.getFullYear(), anchor.getMonth(), 1))
  const anchorMonth = anchor.getFullYear() * 12 + anchor.getMonth()
  useEffect(() => { setShown(new Date(Math.floor(anchorMonth / 12), anchorMonth % 12, 1)) }, [anchorMonth])
  const items = useCalendarItems(shown), ws = useUi().ui.weekStart, cells = useMemo(() => miniGrid(shown, ws), [shown, ws])
  const busy = useMemo(() => {
    const first = cells[0], end = addDays(cells[cells.length - 1], 1) // only the days on screen, however long an event is
    const s = new Set<string>()
    for (const i of items) {
      // Timed items crossing midnight mark both days.
      for (let d = i.startsAt < first ? first : startOfDay(i.startsAt); d < end && (d < i.endsAt || sameDay(d, i.startsAt)); d = addDays(d, 1)) {
        s.add(ymd(d))
        if (i.allDay) break
      }
    }
    return s
  }, [items, cells])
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
