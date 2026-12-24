import { Fragment, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { Pipette } from '../icons.tsx'
import { fromHsv, isHex, readHex, toHsv, type Hex, type Hsv } from './accent.ts'

/** Chrome and Edge only. */
declare global { interface Window { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } } }

/** The accent on the page now. The four that come with Blueprint are display-P3, so a canvas turns them into plain hex. */
function onPage(): Hex {
  const g = document.createElement('canvas').getContext('2d')!
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--accent'); g.fillRect(0, 0, 1, 1)
  return `#${[...g.getImageData(0, 0, 1, 1).data].slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join('')}`
}
const unit = (n: number) => Math.min(1, Math.max(0, n))

/** A square for saturation and brightness, a slider for hue, and the hex. The page follows at once; closing is the parent's. */
function AccentPicker({ accent, onPick, onDone }: { accent: string; onPick: (h: Hex) => void; onDone: () => void }) {
  const [hsv, setHsv] = useState<Hsv>(() => toHsv(isHex(accent) ? accent : onPage())), [h, s, v] = hsv, now = fromHsv(hsv)
  const [typed, setTyped] = useState<string | null>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  useEffect(() => { thumb.current!.focus({ preventScroll: true }) }, [])
  const pick = (next: Hsv) => { setHsv(next); setTyped(null); const c = fromHsv(next); if (c !== now) onPick(c) }
  const drag = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); pick([h, unit((e.clientX - r.left) / r.width), 1 - unit((e.clientY - r.top) / r.height)]) }
  return (
    <div className="ap" style={{ '--hue': `hsl(${h} 100% 50%)`, '--now': now } as CSSProperties}>
      <div className="ap-sq" onPointerDown={e => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); thumb.current!.focus(); drag(e) }}
        onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e) }}>
        <span ref={thumb} className="ap-thumb" role="slider" tabIndex={0} style={{ left: `${s * 100}%`, top: `${(1 - v) * 100}%` }}
          aria-label="Saturation and brightness" aria-description="Left and right change saturation, up and down change brightness" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(s * 100)} aria-valuetext={`Saturation ${Math.round(s * 100)}%, brightness ${Math.round(v * 100)}%`}
          onKeyDown={e => {
            const by = e.shiftKey ? 0.1 : 0.01, [x, y] = ({ ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] } as Record<string, number[]>)[e.key] ?? []
            if (x === undefined) return
            e.preventDefault(); pick([h, unit(s + x), unit(v + y)])
          }} />
      </div>
      <input className="ap-hue" type="range" min={0} max={360} step={1} value={Math.round(h)} aria-label="Hue" onChange={e => pick([Number(e.target.value), s, v])} />
      <div className="ap-row">
        <span className="dot" />
        <label className="ap-hex"><input value={typed ?? now} aria-label="Hex color" maxLength={9} spellCheck={false} autoComplete="off" onFocus={e => e.target.select()}
          onChange={e => { const c = readHex(e.target.value); if (c && e.target.value.replace('#', '').trim().length === 6) pick(toHsv(c)); setTyped(e.target.value) }}
          onBlur={e => { const c = typed === null ? null : readHex(e.target.value); if (c) pick(toHsv(c)); setTyped(null) }}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault() /* or the dot that gets the focus is pressed too */; const c = readHex(e.currentTarget.value); if (c) { onPick(c); onDone() } } }} /></label>
        {window.EyeDropper && <button type="button" className="gb ic" aria-label="Pick from the screen" title="Pick from the screen" onClick={() => { void new window.EyeDropper!().open().then(r => { const c = readHex(r.sRGBHex); if (c) pick(toHsv(c)) }, () => {}) }}><Pipette size={15} /></button>}
        <button type="button" className="gb ap-done" onClick={onDone}>Done</button>
      </div>
    </div>
  )
}

/** The picker as a native popover beside the button that opens it: the browser puts it on top and closes it on a click elsewhere, which keeps the colour. Esc is onCancel. */
export function PickerPop({ id, label, accent, onPick, onOpen, onClose, onCancel, children }: { id: string; label: string; accent: string; onPick: (h: Hex) => void; onOpen: () => void; onClose?: () => void; onCancel: () => void; children?: ReactNode }) {
  const pop = useRef<HTMLDivElement>(null), [nth, setNth] = useState(0) // a fresh picker each time it opens; the old one stays while it fades
  const hide = () => pop.current!.hidePopover()
  const [open, setOpen] = useState(false), cancel = useRef(onCancel)
  useEffect(() => { cancel.current = onCancel })
  // Esc is this one's while it is open, wherever the focus is, and before Settings or the menu under it hears of it.
  useEffect(() => {
    if (!open) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel.current(); pop.current!.hidePopover() } }
    document.addEventListener('keydown', esc, true); return () => document.removeEventListener('keydown', esc, true)
  }, [open])
  return (
    <div ref={pop} id={id} popover="auto" className="bp-menu bp-pick" role="dialog" aria-label={label}
      // Inside another popover the browser doesn't hand the focus back.
      onBeforeToggle={e => { if (e.newState === 'closed' && pop.current!.contains(document.activeElement)) document.querySelector<HTMLElement>(`[popovertarget="${id}"]`)?.focus({ preventScroll: true }) }}
      onToggle={e => { setOpen(e.newState === 'open'); if (e.newState === 'open') { onOpen(); setNth(n => n + 1) } else onClose?.() }}>
      {nth > 0 && <Fragment key={nth}>{children}<AccentPicker accent={accent} onPick={onPick} onDone={hide} /></Fragment>}
    </div>
  )
}
