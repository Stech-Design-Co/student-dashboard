import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { useUi } from '../../data/DataProvider.tsx'
import { addDays, addMonths, dayLabel, miniGrid, monthTitle, sameDay, shortDay, startOfWeek, weekdays } from '../Calendar/dates.ts'
import { dateStr, local } from '../Calendar/eventTime.ts'
import { ChevronLeft, ChevronRight, DateIcon } from '../icons.tsx'
import { Drop, useDrop } from './Drop.tsx'
import { parseDate, unread } from './parse.ts'
import { useTyped, type FieldProps } from './useTyped.ts'

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
let pen: CanvasRenderingContext2D | null = null

/** "Mon, Dec 28, 2026" where it fits, else shorter. The year goes only when it is this one. */
function fit(input: HTMLInputElement | null, iso: string): string {
  const d = local(iso), short = shortDay(d).slice(5), full = `${shortDay(d)}, ${d.getFullYear()}`
  if (!input?.clientWidth) return full
  const s = getComputedStyle(input), room = input.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 1
  pen ??= document.createElement('canvas').getContext('2d')!
  pen.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
  const ways = d.getFullYear() === new Date().getFullYear() ? [full, shortDay(d), `${short}, ${d.getFullYear()}`, short] : [full, `${short}, ${d.getFullYear()}`, `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear() % 100}`]
  return ways.find(w => pen!.measureText(w).width <= room) ?? ways.at(-1)!
}

/** A date you can type, or pick from a month. value: 'YYYY-MM-DD', '' or what couldn't be read (parse.ts). */
export function DateField({ value, onChange, ...rest }: FieldProps) {
  const { open, setOpen, wrap, close, wrapProps } = useDrop()
  const ws = useUi().ui.weekStart
  const input = useRef<HTMLInputElement>(null)
  const valid = value !== '' && !unread(value)
  const typed = useTyped(value, onChange, parseDate, v => fit(input.current, v))
  const [, redraw] = useState(0)
  useLayoutEffect(() => { // the field's width decides how long the date is written
    const watch = new ResizeObserver(() => redraw(n => n + 1)); watch.observe(input.current!)
    document.fonts.ready.then(() => redraw(n => n + 1))
    return () => watch.disconnect()
  }, [])
  /** The day the keys are on; its month is the one shown. */
  const [cur, setCur] = useState(() => new Date())
  useEffect(() => { if (valid) setCur(local(value)) }, [value, valid])
  const show = () => { if (!open) { setCur(valid ? local(value) : new Date()); setOpen(true) } }
  const toGrid = () => wrap.current!.querySelector<HTMLElement>('.mini-d[tabindex="0"]')?.focus({ preventScroll: true })
  const move = (d: Date) => { flushSync(() => setCur(d)); toGrid() }
  const pick = (d: Date) => { typed.settle(); onChange(dateStr(d)); close() }
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    const to = step ? addDays(cur, step)
      : e.key === 'PageUp' || e.key === 'PageDown' ? addMonths(cur, (e.key === 'PageUp' ? -1 : 1) * (e.shiftKey ? 12 : 1))
      : e.key === 'Home' ? startOfWeek(cur, ws) : e.key === 'End' ? addDays(startOfWeek(cur, ws), 6) : null
    if (to) { e.preventDefault(); move(to) }
  }
  /** Tab goes round inside the calendar; Esc or a day leaves it. */
  const round = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Tab') return
    e.preventDefault(); e.stopPropagation()
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not([tabindex="-1"])')], i = all.indexOf(document.activeElement as HTMLElement)
    all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length]?.focus({ preventScroll: true })
  }
  const now = new Date(), cells = miniGrid(cur, ws)
  return (
    <div className="fd fd-date" {...wrapProps}>
      <input ref={input} className="gi" type="text" data-main role="combobox" aria-haspopup="dialog" aria-expanded={open} {...rest} {...typed.input} onClick={show}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); flushSync(show); toGrid() }
          else if (e.key === 'Enter') setOpen(false) // and the form takes the Enter
        }} />
      <button type="button" className="fd-ic" tabIndex={-1} aria-label="Open calendar" onMouseDown={e => e.preventDefault()}
        onClick={() => { input.current!.focus(); if (open) setOpen(false); else show() }}><DateIcon /></button>
      <Drop open={open} onClose={() => setOpen(false)} className="fd-cal" onKeyDown={round} role="dialog" aria-label="Choose a date">{() => (<>
        <div className="mini-head">
          <h3 className="mini-title" aria-live="polite">{monthTitle(cur)}</h3>
          <div className="mini-nav">
            <button type="button" className="gb ic" aria-label="Previous month" onClick={() => setCur(addMonths(cur, -1))}><ChevronLeft size={14} /></button>
            <button type="button" className="gb ic" aria-label="Next month" onClick={() => setCur(addMonths(cur, 1))}><ChevronRight size={14} /></button>
          </div>
        </div>
        <div className="mini-grid" role="grid" aria-label={monthTitle(cur)} onKeyDown={keys}>
          {weekdays(DOW, ws).map((d, i) => <div key={i} className="mini-dow" aria-hidden="true">{d}</div>)}
          {[0, 1, 2, 3, 4, 5].map(week => <div key={week} className="fd-week" role="row">{cells.slice(week * 7, week * 7 + 7).map(d => {
            const today = sameDay(d, now), sel = value === dateStr(d)
            const cls = ['mini-d', d.getMonth() !== cur.getMonth() && 'out', today && 'today', sel && 'sel'].filter(Boolean).join(' ')
            return (
              <button key={d.getTime()} type="button" role="gridcell" className={cls} tabIndex={sameDay(d, cur) ? 0 : -1} aria-label={dayLabel(d)} aria-selected={sel}
                aria-current={today ? 'date' : undefined} onClick={() => pick(d)}><span className="mini-n">{d.getDate()}</span></button>
            )
          })}</div>)}
        </div>
        <button type="button" className="fd-today" onClick={() => pick(now)}>Today</button>
      </>)}</Drop>
    </div>
  )
}
