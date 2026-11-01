import type { CalendarItem } from '../../data/derive.ts'
import { addDays, sameDay, startOfWeek } from './dates.ts'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const START = 420      // 7 AM in minutes
const SPAN = 1020      // 7 AM to 12 AM
const hourLabel = (h: number): string => `${h % 12 === 0 ? 12 : h % 12} ${h % 24 < 12 ? 'AM' : 'PM'}`
const HOURS = Array.from({ length: 18 }, (_, i) => i + 7)

interface Placed { item: CalendarItem; top: number; height: number; lane: number; lanes: number }

const minutes = (d: Date): number => d.getHours() * 60 + d.getMinutes()

/** Place a day's timed items; overlapping groups split the width into equal lanes. */
function place(items: CalendarItem[]): Placed[] {
  const rows = items.map(item => {
    const s = Math.max(minutes(item.startsAt), START)
    const e = Math.min(sameDay(item.startsAt, item.endsAt) ? minutes(item.endsAt) : 1440, 1440)
    return { item, s, e: Math.max(e, s + 30) }
  }).filter(r => r.s < 1440 && (r.e > START)).sort((a, b) => a.s - b.s)

  const out: Placed[] = []
  let group: { row: typeof rows[number]; lane: number }[] = []
  let groupEnd = -1
  const flush = () => {
    const lanes = group.reduce((m, g) => Math.max(m, g.lane + 1), 1)
    for (const g of group) out.push({ item: g.row.item, top: (g.row.s - START) / SPAN * 100, height: (g.row.e - g.row.s) / SPAN * 100, lane: g.lane, lanes })
    group = []
  }
  const laneEnds: number[] = []
  for (const row of rows) {
    if (group.length && row.s >= groupEnd) { flush(); laneEnds.length = 0 }
    let lane = laneEnds.findIndex(end => end <= row.s)
    if (lane < 0) lane = laneEnds.length
    laneEnds[lane] = row.e
    group.push({ row, lane })
    groupEnd = Math.max(groupEnd, row.e)
  }
  if (group.length) flush()
  return out
}

/** Hour grid for one or seven days. `mode: 'day'` shows only the anchor's day. */
export function WeekView({ anchor, items, now, mode = 'week' }: { anchor: Date; items: CalendarItem[]; now: Date; mode?: 'day' | 'week' }) {
  const days = mode === 'day' ? [new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate())] : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i))
  return (
    <div className="wk-scroll">
      <div className={mode === 'day' ? 'wk-grid one' : 'wk-grid'}>
        <div />
        {days.map(d => (
          <div key={d.getTime()} className={sameDay(d, now) ? 'wh today' : 'wh'}>
            <div className="dow">{DOW[d.getDay()]}</div>
            <div className="wd">{d.getDate()}</div>
          </div>
        ))}
        <div className="wk-axis">
          {HOURS.map(h => <div key={h} className="hl" style={{ top: `${(h - 7) / 17 * 100}%` }}>{hourLabel(h)}</div>)}
        </div>
        {days.map(d => {
          const dayItems = items.filter(i => sameDay(i.startsAt, d))
          const allDay = dayItems.filter(i => i.allDay)
          const timed = place(dayItems.filter(i => !i.allDay))
          return (
            <div key={d.getTime()} className={sameDay(d, now) ? 'col today' : 'col'}>
              {allDay.length > 0 && (
                <div className="wk-allday">
                  {allDay.map(i => <div key={i.id} className={`ev ${i.cls}`} style={i.done ? { opacity: 0.45 } : undefined}>{i.title}</div>)}
                </div>
              )}
              {timed.map(p => (
                <div key={p.item.id} className={`wev ${p.item.cls}`}
                  style={{
                    top: `${p.top}%`, height: `${p.height}%`,
                    left: `calc(${p.lane / p.lanes * 100}% + .3rem)`, right: 'auto',
                    width: `calc(${100 / p.lanes}% - .6rem)`,
                    opacity: p.item.done ? 0.45 : undefined,
                  }}>
                  <div className="wt">{p.item.title}</div>
                  <div className="ws">{p.item.subtitle}</div>
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
