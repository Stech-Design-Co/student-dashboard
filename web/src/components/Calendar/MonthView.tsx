import type { CalendarItem } from '../../data/derive.ts'
import { monthGrid, sameDay } from './dates.ts'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MAX_CHIPS = 3

export function MonthView({ anchor, items, now }: { anchor: Date; items: CalendarItem[]; now: Date }) {
  const cells = monthGrid(anchor)
  const rows = cells.length / 7
  return (
    <div className="mo-grid" style={{ gridTemplateRows: `auto repeat(${rows}, minmax(0, 1fr))` }}>
      {DOW.map(d => <div key={d} className="dow">{d}</div>)}
      {cells.map((d, idx) => {
        if (!d) return <div key={`b${idx}`} />
        const today = sameDay(d, now)
        const dayItems = items.filter(i => sameDay(i.startsAt, d))
        const extra = dayItems.length - MAX_CHIPS
        return (
          <div key={d.getTime()} className={today ? 'day today' : 'day'}>
            <div className="dn"><span>{d.getDate()}</span>{today && <span className="tl">Today</span>}</div>
            {dayItems.slice(0, MAX_CHIPS).map(i => (
              <div key={i.id} className={`ev ${i.cls}`} style={i.done ? { opacity: 0.45 } : undefined}>{i.title}</div>
            ))}
            {extra > 0 && <div className="mo-more">+{extra} more</div>}
          </div>
        )
      })}
    </div>
  )
}
