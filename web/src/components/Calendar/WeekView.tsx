import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CalendarItem } from '../../data/derive.ts'
import { useUi } from '../../data/DataProvider.tsx'
import { addDays, dayLabel, hourLabel, sameDay, startOfWeek } from './dates.ts'
import { hitProps, keyOf, useInteract } from './interact.ts'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const HOURS = Array.from({ length: 25 }, (_, i) => i)
/** All-day rows shown before the rest fold into "+N". */
const AD_ROWS = 3

interface Placed { item: CalendarItem; top: number; height: number; lane: number; lanes: number }

/** A day's timed items, clipped to [day, day + 24h) (an event crossing midnight shows on both days);
 *  overlapping groups split the width into equal lanes. top/height are % of the 24-hour column. */
function place(items: CalendarItem[], day: Date): Placed[] {
  const d0 = day.getTime(), d1 = addDays(day, 1).getTime()
  const rows = items
    .filter(i => !i.allDay && i.startsAt.getTime() < d1 && i.endsAt.getTime() > d0)
    .map(item => {
      const s = (Math.max(item.startsAt.getTime(), d0) - d0) / 60_000
      const e = (Math.min(item.endsAt.getTime(), d1) - d0) / 60_000
      return { item, s, e: Math.min(1440, Math.max(e, s + 30)) }
    })
    .sort((a, b) => a.s - b.s || b.e - a.e)

  const out: Placed[] = []
  let group: { row: typeof rows[number]; lane: number }[] = []
  let groupEnd = -1
  const laneEnds: number[] = []
  const flush = () => {
    const lanes = group.reduce((m, g) => Math.max(m, g.lane + 1), 1)
    for (const g of group) out.push({ item: g.row.item, top: g.row.s / 1440 * 100, height: (g.row.e - g.row.s) / 1440 * 100, lane: g.lane, lanes })
    group = []; laneEnds.length = 0
  }
  for (const row of rows) {
    if (group.length && row.s >= groupEnd) flush()
    let lane = laneEnds.findIndex(end => end <= row.s)
    if (lane < 0) lane = laneEnds.length
    laneEnds[lane] = row.e
    group.push({ row, lane })
    groupEnd = Math.max(groupEnd, row.e)
  }
  if (group.length) flush()
  return out
}

interface Span { key: string; item: CalendarItem; col: number; len: number; row: number }

/** All-day parts sharing an eventId on consecutive visible days become one span; spans stack in rows. */
function spans(items: CalendarItem[], days: Date[]): Span[] {
  const byKey = new Map<string, { item: CalendarItem; cols: number[] }>()
  for (const i of items) {
    if (!i.allDay) continue
    const col = days.findIndex(d => sameDay(d, i.startsAt))
    if (col < 0) continue
    const k = keyOf(i)
    const g = byKey.get(k) ?? { item: i, cols: [] }
    g.cols.push(col); byKey.set(k, g)
  }
  const runs: Omit<Span, 'row'>[] = []
  for (const [key, g] of byKey) {
    const cols = [...new Set(g.cols)].sort((a, b) => a - b)
    let start = cols[0], prev = cols[0]
    for (const c of [...cols.slice(1), Infinity]) {
      if (c === prev + 1) { prev = c; continue }
      runs.push({ key: runs.some(r => r.key === key) ? `${key}@${start}` : key, item: g.item, col: start, len: prev - start + 1 })
      start = prev = c
    }
  }
  runs.sort((a, b) => a.col - b.col || b.len - a.len)
  const rowEnds: number[] = []
  return runs.map(r => {
    let row = rowEnds.findIndex(end => end <= r.col)
    if (row < 0) row = rowEnds.length
    rowEnds[row] = r.col + r.len
    return { ...r, row }
  })
}

export type GridMode = 'day' | '5day' | 'week'
const COUNT: Record<GridMode, number> = { day: 1, '5day': 5, week: 7 }

/** Hour grid for one, five or seven days. Day and 5-day start at the anchor; week starts on the chosen weekday.
 *  Day headers and the all-day row stay put; the 24 hours scroll beneath them. */
export function WeekView({ anchor, items, now, mode = 'week' }: { anchor: Date; items: CalendarItem[]; now: Date; mode?: GridMode }) {
  const ix = useInteract()
  const { ui } = useUi()
  const { weekStart, dayStartHour: winStart, dayEndHour: winEnd, nowLine } = ui
  const n = COUNT[mode]
  const first = mode === 'week' ? startOfWeek(anchor, weekStart) : new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate())
  const firstMs = first.getTime()
  const days = useMemo(() => Array.from({ length: n }, (_, i) => addDays(new Date(firstMs), i)), [firstMs, n])
  const scroller = useRef<HTMLDivElement>(null)
  const [sbw, setSbw] = useState(0)
  const [adOpen, setAdOpen] = useState(false)
  const cols = `5rem repeat(${n}, minmax(0, 1fr))`

  // Initial scroll, instant, before paint: the start hour at the top, unless now is before the start
  // hour, then now sits about a third of the way down. Reruns when the hour range changes. Afterwards programmatic scrolls
  // may be smooth; wheel and trackpad stay native. On resize the hour height changes (it is
  // CSS: 100cqh / visible hours), so the hour at the top is kept by rescaling scrollTop.
  useLayoutEffect(() => {
    const el = scroller.current, col = el?.querySelector<HTMLElement>('.col')
    if (!el || !col) return
    el.classList.remove('smooth')
    const geo = () => ({ pad: col.offsetTop, hh: col.offsetHeight / 24 })
    const { pad, hh } = geo()
    const t = new Date()
    const h = t.getHours() + t.getMinutes() / 60
    // The body pads top and bottom so the edge hour labels are never clipped: at scrollTop = start * hh the
    // start line sits one pad below the top and the end line one pad above the bottom.
    el.scrollTop = h >= winStart ? winStart * hh : pad + h * hh - el.clientHeight / 3
    setSbw(el.offsetWidth - el.clientWidth)
    let last = { pad, hh }
    const ro = new ResizeObserver(() => {
      const g = geo()
      if (g.hh !== last.hh) el.scrollTo({ top: el.scrollTop * g.hh / last.hh, behavior: 'instant' })
      last = g
      setSbw(el.offsetWidth - el.clientWidth)
    })
    ro.observe(el)
    const raf = requestAnimationFrame(() => el.classList.add('smooth'))
    return () => { ro.disconnect(); cancelAnimationFrame(raf) }
  }, [winStart, winEnd])

  // Where the week is wider than the screen (Blueprint on a phone) it opens with today at the left, not at Sunday.
  useLayoutEffect(() => {
    const el = scroller.current, col = el?.querySelector<HTMLElement>('.col.today'), body = el?.closest<HTMLElement>('.cal-body')
    if (col && body) body.scrollLeft += col.getBoundingClientRect().left - body.getBoundingClientRect().left
  }, [firstMs, n])

  const placedByDay = useMemo(() => days.map(d => place(items, d)), [days, items])
  const adSpans = useMemo(() => spans(items, days), [days, items])
  const adRows = adSpans.reduce((m, s) => Math.max(m, s.row + 1), 0)
  const folded = adRows > AD_ROWS && !adOpen
  const shownRows = folded ? AD_ROWS - 1 : adRows
  const hiddenPer = days.map((_, c) => adSpans.filter(s => s.row >= shownRows && c >= s.col && c < s.col + s.len).length)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const allDayCount = items.filter(i => i.allDay && sameDay(i.startsAt, anchor)).length

  const createAt = (e: React.MouseEvent<HTMLElement>, d: Date) => {
    const r = e.currentTarget.getBoundingClientRect()
    const half = Math.max(0, Math.min(47, Math.floor((e.clientY - r.top) / r.height * 48)))
    ix.create(new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, half * 30), false)
  }

  return (
    <div className={mode === 'day' ? 'wk one' : 'wk'}>
      <div className="wk-top" style={{ gridTemplateColumns: cols, paddingRight: sbw }}>
        <div />
        {days.map(d => {
          const today = sameDay(d, now)
          return (
            <div key={d.getTime()} className={today ? 'wh today' : 'wh'} aria-current={today ? 'date' : undefined}>
              <div className="dow">{DOW[d.getDay()]}</div>
              <div className="wd">{d.getDate()}</div>
            </div>
          )
        })}
        <div className="ad-label">all-day</div>
        <div className="ad-row" style={{ gridColumn: '2 / -1', gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.max(1, shownRows + (folded ? 1 : 0))}, var(--chip-h))` }}>
          {days.map((d, c) => (
            <div key={d.getTime()} className={sameDay(d, now) ? 'ad-cell today' : 'ad-cell'} style={{ gridColumn: c + 1, gridRow: '1 / -1' }}
              onDoubleClick={() => ix.create(d, true)} aria-hidden="true" />
          ))}
          {adSpans.filter(s => s.row < shownRows).map(s => {
            const hp = hitProps(ix, s.item)
            return (
              <button key={s.key} type="button" className={`ev ad ${s.item.cls}${s.item.done ? ' done' : ''}`} title={s.item.title}
                {...hp} style={{ ...hp.style, gridColumn: `${s.col + 1} / span ${s.len}`, gridRow: s.row + 1 }}>
                <span className="ad-t">{s.item.title}</span>
              </button>
            )
          })}
          {folded && hiddenPer.map((h, c) => h > 0 && (
            <button key={`more${c}`} type="button" className="ad-more" style={{ gridColumn: c + 1, gridRow: AD_ROWS }}
              aria-label={`Show ${h} more all-day events`} onClick={() => setAdOpen(true)}>+{h}</button>
          ))}
          {adOpen && adRows > AD_ROWS && (
            <button type="button" className="ad-more" style={{ gridColumn: 1, gridRow: adRows + 1 }} onClick={() => setAdOpen(false)}>Show less</button>
          )}
        </div>
      </div>
      <div className="wk-view">
        <div className="wk-scroll" ref={scroller} tabIndex={-1}>
          <div className="wk-body" style={{ gridTemplateColumns: cols, '--span': winEnd - winStart } as React.CSSProperties}>
            <div className="wk-axis" aria-hidden="true">
              {HOURS.map(h => <div key={h} className="hl" style={{ top: `${h / 24 * 100}%` }}>{hourLabel(h)}</div>)}
            </div>
            {days.map((d, c) => {
              const today = sameDay(d, now)
              const timed = placedByDay[c]
              return (
                <div key={d.getTime()} className={today ? 'col today' : 'col'} onDoubleClick={e => createAt(e, d)}>
                  {timed.length > 0 && (
                    <ul className="evs" aria-label={dayLabel(d)}>
                      {timed.map(p => {
                        const hp = hitProps(ix, p.item)
                        return (
                          <li key={`${p.item.id}@${d.getTime()}`} className="wev-li" style={{
                            top: `${p.top}%`, height: `${p.height}%`,
                            left: `calc(${p.lane / p.lanes * 100}% + .3rem)`, width: `calc(${100 / p.lanes}% - .6rem)`,
                          }}>
                            <button type="button" className={`wev ${p.item.cls}${p.item.done ? ' done' : ''}`}
                              title={`${p.item.title} ${p.item.subtitle}`.trim()} {...hp}>
                              <span className="wt">{p.item.title}</span>
                              <span className="ws">{p.item.subtitle}</span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                  {today && nowLine && <div className="now" style={{ top: `${nowMin / 1440 * 100}%` }} aria-hidden="true" />}
                </div>
              )
            })}
          </div>
        </div>
        {mode === 'day' && placedByDay[0].length === 0 && allDayCount === 0 && <p className="t2 wk-empty">Nothing scheduled</p>}
      </div>
    </div>
  )
}

