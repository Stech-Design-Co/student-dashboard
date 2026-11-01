import type { CalendarItem } from '../../data/derive.ts'
import { useUi } from '../../data/DataProvider.tsx'
import { dayLabel, monthGrid, sameDay, weekdays } from './dates.ts'
import { hitProps, useInteract } from './interact.ts'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MAX_CHIPS = 3

/** A day's chips: all-day parts first, then timed items by start (an overnight item shows on its start day only). */
const onDay = (items: CalendarItem[], d: Date): CalendarItem[] =>
  items.filter(i => sameDay(i.startsAt, d))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAt.getTime() - b.startsAt.getTime())

export function MonthView({ anchor, items, now, onOpenDay }: { anchor: Date; items: CalendarItem[]; now: Date; onOpenDay: (d: Date) => void }) {
  const ix = useInteract()
  const ws = useUi().ui.weekStart
  const cells = monthGrid(anchor, ws)
  const rows = cells.length / 7
  return (
    <div className="mo-grid" style={{ gridTemplateRows: `auto repeat(${rows}, minmax(0, 1fr))` }}>
      {weekdays(DOW, ws).map(d => <div key={d} className="dow">{d}</div>)}
      {cells.map((d, idx) => {
        if (!d) return <div key={`b${idx}`} />
        const today = sameDay(d, now)
        const dayItems = onDay(items, d)
        const extra = dayItems.length - MAX_CHIPS
        return (
          <div key={d.getTime()} className={today ? 'day today' : 'day'} aria-current={today ? 'date' : undefined}
            onDoubleClick={() => ix.create(d, true)}>
            <div className="dn"><span>{d.getDate()}</span>{today && <span className="tl">Today</span>}</div>
            {dayItems.length > 0 && (
              <ul className="evs" aria-label={dayLabel(d)}>
                {dayItems.slice(0, MAX_CHIPS).map(i => (
                  <li key={i.id}>
                    <button type="button" className={`ev ${i.cls}${i.done ? ' done' : ''}`} title={`${i.title} ${i.subtitle}`.trim()} {...hitProps(ix, i)}>{i.title}</button>
                  </li>
                ))}
              </ul>
            )}
            {extra > 0 && (
              <button type="button" className="mo-more" aria-label={`Show ${extra} more events on ${MON[d.getMonth()]} ${d.getDate()}`} onClick={() => onOpenDay(d)}>+{extra} more</button>
            )}
          </div>
        )
      })}
    </div>
  )
}
