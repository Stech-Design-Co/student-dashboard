import { useEffect } from 'react'

/** What lights up under the mouse, and the menu it is in. */
const ITEM = '.bp-item, .pop-nav .nav, .cm-item, .cm-row, .cp-calopt', MENU = '.bp-side, .pop-nav, .cmenu, .cm-inner, .cp-callist'

/** One highlight per menu, that slides from item to item instead of each lighting up by itself. It comes and goes with a short fade,
 *  and appears in place when the mouse comes in from outside. Mouse only; the look and the timing are in blueprint.css. */
export function BlueprintHover() {
  useEffect(() => {
    let lit: HTMLElement | null = null
    const put = (item: Element | null) => {
      const menu = item?.closest<HTMLElement>(MENU) ?? null
      if (lit && lit.parentElement !== menu) { lit.classList.remove('in'); lit = null }
      if (!item || !menu) return
      const hl = menu.querySelector<HTMLElement>(':scope > .bp-hl') ?? menu.appendChild(Object.assign(document.createElement('span'), { className: 'bp-hl' }))
      const a = item.getBoundingClientRect(), b = menu.getBoundingClientRect(), jump = !hl.classList.contains('in')
      if (jump) hl.style.transition = 'opacity 0.11s'
      Object.assign(hl.style, { left: `${a.left - b.left - menu.clientLeft + menu.scrollLeft}px`, top: `${a.top - b.top - menu.clientTop + menu.scrollTop}px`, width: `${a.width}px`, height: `${a.height}px`, borderRadius: getComputedStyle(item).borderRadius })
      if (jump) { void hl.offsetWidth; hl.style.transition = '' }
      hl.classList.add('in'); lit = hl
    }
    // Between two items, on a divider or in a gap, it stays where it is: it only goes when the mouse leaves the menu.
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const t = e.target as Element, item = t.closest(ITEM)
      if (item || !lit || !lit.parentElement?.isConnected || t.closest(MENU) !== lit.parentElement || t.closest('.drift, .bp-hello, .bp-brand')) put(item)
    }
    const out = () => put(null)
    document.addEventListener('pointerover', over); document.documentElement.addEventListener('pointerleave', out)
    return () => { document.removeEventListener('pointerover', over); document.documentElement.removeEventListener('pointerleave', out); document.querySelectorAll('.bp-hl').forEach(e => e.remove()) }
  }, [])
  return null
}
