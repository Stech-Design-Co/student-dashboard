import { useEffect } from 'react'

/** What lights up under the mouse, and the menu it is in. */
const ITEM = '.si-alt button, .bp-item, .pop-nav .nav, .cm-item, .cm-row, .cp-calopt, .row, .tr, .em-list > li', MENU = '.bp-side, .pop-nav, .cmenu, .cm-inner, .bp-profile, .cp-callist, .fd-list, .list-scroll, .si-alt'

/** Where a row belongs in its list, also while it is still sliding there. */
const topIn = (e: HTMLElement | null, list: HTMLElement): number => (!e || e === list ? 0 : e.offsetTop + topIn(e.offsetParent as HTMLElement | null, list))

/** One highlight per menu, that slides from item to item instead of each lighting up by itself. It comes and goes with a short fade,
 *  and appears in place when the mouse comes in from outside. Mouse only; the look and the timing are in blueprint.css. */
export function BlueprintHover() {
  useEffect(() => {
    let lit: HTMLElement | null = null, on: Element | null = null
    // Rows come, go and shrink under a mouse that lies still: stay on the row, or leave with it.
    const follow = new ResizeObserver(() => { if (on && lit?.classList.contains('in')) put(on.isConnected ? on : null) })
    const put = (item: Element | null) => {
      const menu = item?.closest<HTMLElement>(MENU) ?? null
      if (lit && lit.parentElement !== menu) { lit.classList.remove('in'); lit = null }
      if (item !== on) { follow.disconnect(); on = item; if (item?.parentElement && menu?.classList.contains('list-scroll')) follow.observe(item.parentElement) }
      if (!item || !menu) return
      const hl = menu.querySelector<HTMLElement>(':scope > .bp-hl') ?? menu.appendChild(Object.assign(document.createElement('span'), { className: 'bp-hl' }))
      const a = item.getBoundingClientRect(), b = menu.getBoundingClientRect(), jump = !hl.classList.contains('in')
      if (jump) hl.style.transition = 'opacity 0.11s'
      // In a list it runs from edge to edge and stops at the row's own line.
      const list = menu.classList.contains('list-scroll')
      Object.assign(hl.style, list ? { left: '0', top: `${topIn(item as HTMLElement, menu)}px`, width: '100%', height: `${item.clientHeight}px`, borderRadius: 'var(--radius-control)' } : { left: `${a.left - b.left - menu.clientLeft + menu.scrollLeft}px`, top: `${a.top - b.top - menu.clientTop + menu.scrollTop}px`, width: `${a.width}px`, height: `${a.height}px`, borderRadius: getComputedStyle(item).borderRadius })
      if (jump) { void hl.offsetWidth; hl.style.transition = '' }
      hl.classList.add('in'); lit = hl
    }
    // Between two items, on a divider or in a gap, it stays where it is: it only goes when the mouse leaves the menu.
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const t = e.target as Element, item = t.closest(ITEM)
      if (item || !lit || !lit.parentElement?.isConnected || t.closest(MENU) !== lit.parentElement || t.closest('.drift, .bp-top, .bp-brand')) put(item)
    }
    const out = () => put(null)
    // A new size of the window, a zoom too, moves everything. Left where it was, even unseen, it would give the sidebar room to scroll.
    const gone = () => { follow.disconnect(); lit = on = null; document.querySelectorAll('.bp-hl').forEach(e => e.remove()) }
    document.addEventListener('pointerover', over); document.documentElement.addEventListener('pointerleave', out); addEventListener('resize', gone)
    return () => { gone(); document.removeEventListener('pointerover', over); document.documentElement.removeEventListener('pointerleave', out); removeEventListener('resize', gone) }
  }, [])
  return null
}
