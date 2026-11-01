import { useEffect } from 'react'

/**
 * Atrium Liquid only (mounted by App when the theme is 'liquid'; see styles/liquid.css).
 * Pointer-tracked specular: one rAF-throttled pointermove listener sets --mx/--my on the
 * hovered glass pane, relative to it, and clears them when the pointer leaves. The CSS
 * paints the highlight from those vars. Unmounting removes the listener and the vars.
 */
export function LiquidFx() {
  useEffect(() => {
    let cur: HTMLElement | null = null
    let frame = 0
    let last: PointerEvent | null = null
    const clear = () => { if (cur) { cur.style.removeProperty('--mx'); cur.style.removeProperty('--my'); cur = null } }
    const apply = () => {
      frame = 0
      const e = last
      if (!e) return
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>('.gl') : null
      if (el !== cur) clear()
      if (!el) return
      const r = el.getBoundingClientRect()
      el.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`)
      el.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`)
      cur = el
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return
      last = e
      if (!frame) frame = requestAnimationFrame(apply)
    }
    const onOut = (e: PointerEvent) => { if (!e.relatedTarget) { last = null; clear() } }
    document.addEventListener('pointermove', onMove, { passive: true })
    document.addEventListener('pointerout', onOut)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerout', onOut)
      if (frame) cancelAnimationFrame(frame)
      clear()
    }
  }, [])
  return null
}
