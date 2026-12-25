import { type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { fmtClock } from '../../data/derive.ts'
import { ClockIcon } from '../icons.tsx'
import { Drop, useDrop } from './Drop.tsx'
import { parseTime, unread } from './parse.ts'
import { useTyped, type FieldProps } from './useTyped.ts'

const p2 = (n: number) => String(n).padStart(2, '0')
const written = (v: string) => fmtClock(new Date(2000, 0, 1, +v.slice(0, 2), +v.slice(3)))
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], FIVES = Array.from({ length: 12 }, (_, i) => i * 5)
/** The chosen ones into view, without moving anything around the list. */
const reveal = (box: HTMLElement) => box.querySelectorAll<HTMLElement>('.fd-col [aria-selected="true"]').forEach(o => {
  const c = o.parentElement!; if (o.offsetTop < c.scrollTop || o.offsetTop + o.offsetHeight > c.scrollTop + c.clientHeight) c.scrollTop = o.offsetTop - (c.clientHeight - o.offsetHeight) / 2
})

/** A time you can type, or pick from hours, minutes and AM or PM. value: 'HH:MM', '' or what couldn't be read (parse.ts). */
export function TimeField({ value, onChange, ...rest }: FieldProps) {
  const { open, setOpen, wrap, main, close, wrapProps } = useDrop()
  const typed = useTyped(value, onChange, parseTime, written)
  const set = value !== '' && !unread(value)
  const h = set ? +value.slice(0, 2) : null, m = set ? +value.slice(3) : null
  const h12 = h === null ? null : ((h + 11) % 12) + 1, pm = h === null ? null : h >= 12
  const choose = (hour: number, min: number, after: boolean) => { typed.settle(); onChange(`${p2((hour % 12) + (after ? 12 : 0))}:${p2(min)}`) }
  const minutes = m === null || m % 5 === 0 ? FIVES : [...FIVES, m].sort((a, b) => a - b)
  const toList = () => wrap.current!.querySelector<HTMLElement>('.fd-col [tabindex="0"]')?.focus({ preventScroll: true })
  const keys = (e: KeyboardEvent) => {
    const at = e.target as HTMLElement, col = at.parentElement!, cols = [...col.parentElement!.children] as HTMLElement[]
    const list = [...col.children] as HTMLElement[], i = list.indexOf(at), n = list.length
    const next = e.key === 'ArrowDown' ? list[(i + 1) % n] : e.key === 'ArrowUp' ? list[(i + n - 1) % n] : e.key === 'Home' ? list[0] : e.key === 'End' ? list[n - 1] : null
    const side = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    const half = col.dataset.col === 'ap'
    if (next) { e.preventDefault(); if (half) choose(h12 ?? 12, m ?? 0, next === list[1]); else next.click(); next.focus(); reveal(wrap.current!) }
    else if (side) { e.preventDefault(); cols[cols.indexOf(col) + side]?.querySelector<HTMLElement>('[tabindex="0"]')?.focus() }
    else if (e.key === 'Enter') { e.preventDefault(); at.click(); if (!half) close() }
  }
  const column = <T extends number | boolean>(id: string, label: string, list: T[], on: T | null, name: (x: T) => string, pickIt: (x: T) => void) => (
    <div className="fd-col" role="listbox" aria-label={label} data-col={id}>
      {list.map((x, i) => <button key={String(x)} type="button" role="option" className="fd-n" aria-selected={x === on} tabIndex={x === on || (on === null && !i) ? 0 : -1} onClick={() => pickIt(x)}>{name(x)}</button>)}
    </div>
  )
  return (
    <div className="fd fd-time" {...wrapProps}>
      <input className="gi" type="text" data-main role="combobox" aria-haspopup="dialog" aria-expanded={open} {...rest} {...typed.input} onClick={() => setOpen(true)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); flushSync(() => setOpen(true)); toList() }
          else if (e.key === 'Enter') setOpen(false) // and the form takes the Enter
        }} />
      <button type="button" className="fd-ic" tabIndex={-1} aria-label="Open time list" onMouseDown={e => e.preventDefault()}
        onClick={() => { main().focus(); setOpen(o => !o) }}><ClockIcon /></button>
      <Drop open={open} onClose={() => setOpen(false)} onShown={reveal} className="fd-clock" role="dialog" aria-label="Choose a time">{() => (
        <div className="fd-cols" onKeyDown={keys}>
          {column('h', 'Hour', HOURS, h12, String, x => choose(x, m ?? 0, pm ?? !(x >= 7 && x <= 11)))}
          {column('m', 'Minute', minutes, m, p2, x => choose(h12 ?? 12, x, pm ?? true))}
          {column('ap', 'AM or PM', [false, true], pm, x => (x ? 'PM' : 'AM'), x => { choose(h12 ?? 12, m ?? 0, x); close() })}
        </div>
      )}</Drop>
    </div>
  )
}
