import { useLayoutEffect, useRef, useState, type FocusEvent, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import './fields.css'

/** One field and its drop-down. The wrapper holds both, so focus and clicks inside either stay with the field. */
export function useDrop() {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  /** The input or button that is the field. */
  const main = () => wrap.current!.querySelector<HTMLElement>('[data-main]')!
  const close = () => { main().focus({ preventScroll: true }); flushSync(() => setOpen(false)) }
  const wrapProps = {
    ref: wrap,
    onBlur: (e: FocusEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false) },
    onKeyDown: (e: KeyboardEvent) => {
      if (!open) return
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); close() } // only the drop-down, not the form
      else if (e.key === 'Tab') close() // gone before the browser moves on from the field
      else if (e.key === 'Delete' || e.key === 'Backspace') e.stopPropagation() // not for the calendar behind
    },
  }
  return { open, setOpen, wrap, main, close, wrapProps }
}

const EDGE = 8

/** The drop-down: a popover in the top layer, so no dialog clips it. Under its field with edges in line, above when there is no room. */
export function Drop({ open, onClose, onShown, className = '', children, ...rest }: Omit<HTMLAttributes<HTMLDivElement>, 'children'> & { open: boolean; onClose: () => void; onShown?: (box: HTMLDivElement) => void; children: () => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), seen = useRef(false), shown = useRef(false)
  if (open) seen.current = true // kept while it fades out
  useLayoutEffect(() => {
    const el = ref.current!, field = el.parentElement!
    if (!open) { shown.current = false; if (el.matches(':popover-open')) el.hidePopover(); return }
    if (!el.matches(':popover-open')) el.showPopover()
    const place = () => {
      const r = field.getBoundingClientRect(), gap = parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.5
      Object.assign(el.style, { maxHeight: '', left: '0px', top: '0px', minWidth: `${r.width}px` })
      const { width: w, height: h } = el.getBoundingClientRect()
      // Inside the dialog or pop-up it belongs to, where that can be.
      const host = field.closest('dialog, .cal-float, .pop')?.getBoundingClientRect(), right = Math.min(innerWidth - EDGE, host ? host.right : Infinity)
      const x = Math.max(EDGE, Math.min(r.left + w <= right ? r.left : r.right - w, innerWidth - EDGE - w))
      const below = innerHeight - r.bottom - gap - EDGE, above = r.top - gap - EDGE, up = h > below && above > below, room = up ? above : below
      if (h > room) el.style.maxHeight = `${room}px`
      el.style.left = `${x}px`; el.style.top = `${up ? r.top - gap - Math.min(h, room) : r.bottom + gap}px`
      el.toggleAttribute('data-up', up)
    }
    place()
    if (!shown.current) { shown.current = true; onShown?.(el) }
    // A click elsewhere closes the drop-down, and only that: the dialog or pop-up around the field never hears of it.
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (field.contains(t)) return
      onClose()
      const host = field.closest('dialog, .cal-float, .pop')
      if (host && (t === host || !host.contains(t))) { e.stopPropagation(); e.preventDefault() }
    }
    const watch = new ResizeObserver(place); watch.observe(el); watch.observe(field)
    addEventListener('mousedown', down, true); addEventListener('scroll', place, true); addEventListener('resize', place)
    return () => { watch.disconnect(); removeEventListener('mousedown', down, true); removeEventListener('scroll', place, true); removeEventListener('resize', place) }
  })
  return (
    <div ref={ref} popover="manual" inert={!open} tabIndex={-1} className={`gl cal-float fd-pop ${className}`} {...rest}
      // A press on a choice leaves the focus where it was.
      onMouseDown={e => { if ((e.target as Element).closest('button')) e.preventDefault() }} onClick={e => e.stopPropagation()}>
      {seen.current && children()}
    </div>
  )
}
