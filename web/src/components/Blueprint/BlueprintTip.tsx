import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

interface Tip { text: string; x: number; y: number; below: boolean }

const showTip = (el: HTMLElement | null) => { el?.showPopover() }

/** Frosted tooltips from the title attributes the app already has. While one is hovered its title is set aside,
 *  so the browser's own tooltip doesn't show too. Mouse only: touch has no hover, and names come from aria-label or text. */
export function BlueprintTip() {
  const [tip, setTip] = useState<Tip | null>(null)
  useEffect(() => {
    let el: Element | null = null, title = '', timer = 0
    const drop = () => {
      clearTimeout(timer); setTip(null)
      if (el && !el.hasAttribute('title')) el.setAttribute('title', title) // React may have set a newer one
      el = null
    }
    const over = (e: PointerEvent) => {
      if (el && el.contains(e.target as Node)) return
      drop()
      const next = e.pointerType === 'mouse' ? (e.target as Element).closest('[title]') : null
      if (!next || !next.getAttribute('title')) return
      el = next; title = next.getAttribute('title')!; next.removeAttribute('title')
      timer = window.setTimeout(() => {
        const r = next.getBoundingClientRect(), below = r.top < 60
        setTip({ text: title, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below })
      }, 450)
    }
    document.addEventListener('pointerover', over); document.addEventListener('pointerdown', drop, true)
    document.addEventListener('scroll', drop, true); document.documentElement.addEventListener('pointerleave', drop)
    return () => {
      drop()
      document.removeEventListener('pointerover', over); document.removeEventListener('pointerdown', drop, true)
      document.removeEventListener('scroll', drop, true); document.documentElement.removeEventListener('pointerleave', drop)
    }
  }, [])
  if (!tip) return null
  // Keep the box on screen: its centre stays at least half its widest size (12rem) from either edge.
  // A popover, so it lies over Settings and the menus too, which the browser keeps above everything else.
  return createPortal(<div popover="manual" ref={showTip} className={tip.below ? 'bp-tip below' : 'bp-tip'} aria-hidden="true" style={{ left: `clamp(13rem, ${tip.x}px, calc(100vw - 13rem))`, top: tip.y }}>{tip.text}</div>, document.body)
}
