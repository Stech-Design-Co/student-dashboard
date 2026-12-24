import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { fmtClock, type CalendarItem } from '../../data/derive.ts'
import { useUi } from '../../data/DataProvider.tsx'
import { addDays, dayLabel, hourLabel, sameDay, startOfWeek } from './dates.ts'
import { hitProps, keyOf, useInteract } from './interact.ts'
import { place } from './lanes.ts'

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const HOURS = Array.from({ length: 25 }, (_, i) => i)
/** All-day rows shown before the rest fold into "+N". */
const AD_ROWS = 3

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
export function WeekView({ anchor, items, now, mode = 'week', onOpenDay }: { anchor: Date; items: CalendarItem[]; now: Date; mode?: GridMode; onOpenDay: (d: Date) => void }) {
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
  const [wide, setWide] = useState(false) // a column has room for two events and the count
  const cols = `5rem repeat(${n}, minmax(0, 1fr))`

  // Initial scroll, instant, before paint: the start hour at the top, unless now is before the start
  // hour, then now sits about a third of the way down. Reruns when the hour range changes. Afterwards programmatic scrolls
  // may be smooth; wheel and trackpad stay native. On resize the hour height changes (it is
  // CSS: 100cqh / visible hours), so the hour at the top is kept by rescaling scrollTop.
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    el.classList.remove('smooth')
    // Looked up each time: Previous and Next replace the columns.
    const first = () => el.querySelector<HTMLElement>('.col')!
    const geo = () => { const col = first(); return { pad: col.offsetTop, hh: col.offsetHeight / 24 } }
    const { pad, hh } = geo()
    const t = new Date()
    const h = t.getHours() + t.getMinutes() / 60
    const start = (g: { pad: number; hh: number }) => (h >= winStart ? winStart * g.hh : g.pad + h * g.hh - el.clientHeight / 3)
    // The body pads top and bottom so the edge hour labels are never clipped: at scrollTop = start * hh the
    // start line sits one pad below the top and the end line one pad above the bottom.
    el.scrollTop = start({ pad, hh })
    const measure = () => { setSbw(el.offsetWidth - el.clientWidth); setWide(first().offsetWidth >= 19 * parseFloat(getComputedStyle(document.documentElement).fontSize)) }
    measure()
    let last = { pad, hh }, top = el.scrollTop
    // From before a resize: the browser cuts scrollTop to the new height first, and that must not count as scrolling.
    // The browser rounds scrollTop to whole pixels: only a real move counts, or every step of a drag adds its rounding.
    const scrolled = () => { if (geo().hh === last.hh && Math.abs(el.scrollTop - top) > 1) top = el.scrollTop }
    el.addEventListener('scroll', scrolled, { passive: true })
    const ro = new ResizeObserver(() => {
      const g = geo()
      if (g.hh !== last.hh) { top = last.hh > 1 ? top * g.hh / last.hh : start(g); /* no height yet at first: the theme's styles come after */ el.scrollTo({ top, behavior: 'instant' }) }
      last = g
      measure()
    })
    ro.observe(el)
    const raf = requestAnimationFrame(() => el.classList.add('smooth'))
    return () => { ro.disconnect(); el.removeEventListener('scroll', scrolled); cancelAnimationFrame(raf) }
  }, [winStart, winEnd])

  // Where the week is wider than the screen (Blueprint on a phone) it opens with today at the left, not at Sunday,
  // and the hours stay in view (--sx moves them along; position: sticky can't, they are in a scroller of their own).
  useLayoutEffect(() => {
    const el = scroller.current, col = el?.querySelector<HTMLElement>('.col.today'), body = el?.closest<HTMLElement>('.cal-body')
    if (!body) return
    const along = () => body.style.setProperty('--sx', `${body.scrollLeft}px`)
    if (col) body.scrollLeft += col.getBoundingClientRect().left - body.getBoundingClientRect().left - el!.querySelector<HTMLElement>('.wk-axis')!.offsetWidth
    along(); body.addEventListener('scroll', along, { passive: true })
    return () => body.removeEventListener('scroll', along)
  }, [firstMs, n])

  const placedByDay = useMemo(() => days.map(d => place(items, d, mode === 'day' ? Infinity : wide ? 2 : 1, i => keyOf(i) === ix.selected)), [days, items, mode, wide, ix.selected])
  const adSpans = useMemo(() => spans(items, days), [days, items])
  const adRows = adSpans.reduce((m, s) => Math.max(m, s.row + 1), 0)
  const folded = adRows > AD_ROWS && !adOpen
  const shownRows = folded ? AD_ROWS - 1 : adRows
  const hiddenPer = days.map((_, c) => adSpans.filter(s => s.row >= shownRows && c >= s.col && c < s.col + s.len).length)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const nowHere = nowLine && days.some(d => sameDay(d, now))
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
        <div className="allday-label">all-day</div>
        <div className="allday-row" style={{ gridColumn: '2 / -1', gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${Math.max(1, shownRows + (folded ? 1 : 0))}, var(--chip-h))` }}>
          {days.map((d, c) => (
            <div key={d.getTime()} className={sameDay(d, now) ? 'allday-cell today' : 'allday-cell'} style={{ gridColumn: c + 1, gridRow: '1 / -1' }}
              onDoubleClick={() => ix.create(d, true)} aria-hidden="true" />
          ))}
          {adSpans.filter(s => s.row < shownRows).map(s => {
            const hp = hitProps(ix, s.item)
            return (
              <button key={s.key} type="button" className={`ev allday ${s.item.cls}${s.item.done ? ' done' : ''}`} title={s.item.title}
                {...hp} style={{ ...hp.style, gridColumn: `${s.col + 1} / span ${s.len}`, gridRow: s.row + 1 }}>
                <span className="allday-t">{s.item.title}</span>
              </button>
            )
          })}
          {folded && hiddenPer.map((h, c) => h > 0 && (
            <button key={`more${c}`} type="button" className="allday-more" style={{ gridColumn: c + 1, gridRow: AD_ROWS }}
              aria-label={`Show ${h} more all-day events`} onClick={() => setAdOpen(true)}>+{h}</button>
          ))}
          {adOpen && adRows > AD_ROWS && (
            <button type="button" className="allday-more" style={{ gridColumn: 1, gridRow: adRows + 1 }} onClick={() => setAdOpen(false)}>Show less</button>
          )}
        </div>
      </div>
      <div className="wk-view">
        <div className="wk-scroll" ref={scroller} tabIndex={-1}>
          <div className="wk-body" style={{ gridTemplateColumns: cols, '--span': winEnd - winStart } as React.CSSProperties}>
            <div className="wk-axis" aria-hidden="true">
              {HOURS.map(h => <div key={h} className={`hl${nowHere && Math.abs(h * 60 - nowMin) < 22 ? ' near' : nowHere && Math.abs(h * 60 - nowMin) < 35 ? ' by' : ''}`} style={{ top: `${h / 24 * 100}%` }}>{hourLabel(h)}</div>)}
              {nowHere && <div className="now-t" style={{ top: `${nowMin / 1440 * 100}%` }}>{fmtClock(now).replace(/ .M$/, '')}</div>}
            </div>
            {days.map((d, c) => {
              const today = sameDay(d, now)
              const { placed: timed, rest } = placedByDay[c]
              return (
                <div key={d.getTime()} className={today ? 'col today' : 'col'} onDoubleClick={e => createAt(e, d)}>
                  {timed.length > 0 && (
                    <ul className="evs" aria-label={dayLabel(d)}>
                      {timed.map(p => {
                        const hp = hitProps(ix, p.item)
                        return (
                          <li key={`${p.item.id}@${d.getTime()}`} className="wev-li" style={{
                            top: `${p.top}%`, height: `${p.height}%`,
                            left: `calc(${p.crowd ? `(100% - 3rem) * ${p.lane / p.lanes}` : `${p.lane / p.lanes * 100}%`} + .3rem)`, width: `calc(${p.crowd ? `(100% - 3rem) / ${p.lanes}` : `${100 / p.lanes}%`} - .6rem)`,
                          }}>
                            <button type="button" className={`wev ${p.item.cls}${p.item.done ? ' done' : ''}${p.crowd ? ' crowd' : ''}`}
                              title={`${p.item.title} ${p.item.subtitle}`.trim()} {...hp}>
                              <span className="wt">{p.item.title}</span>
                              <span className="ws">{p.item.subtitle}</span>
                            </button>
                          </li>
                        )
                      })}
                      {rest.map(r => (
                        <li key={`rest${r.top}`} className="wev-li" style={{ top: `${r.top}%`, height: `${r.height}%`, right: '.3rem', width: '2.7rem' }}>
                          <button type="button" className="wev rest" title={r.items.map(i => i.title).join(', ')} aria-label={`${r.items.length} more, open ${dayLabel(d)}`}
                            onClick={() => onOpenDay(d)} onDoubleClick={e => e.stopPropagation()}>+{r.items.length}</button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {today && nowLine && <div className="now" style={{ top: `${nowMin / 1440 * 100}%` }} aria-hidden="true" />}
                </div>
              )
            })}
          </div>
        </div>
        {mode === 'day' && placedByDay[0].placed.length === 0 && allDayCount === 0 && <p className="t2 wk-empty">Nothing scheduled</p>}
      </div>
    </div>
  )
}

