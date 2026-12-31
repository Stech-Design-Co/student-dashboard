import type { PointerEvent } from 'react'

/** onPointerEnter={fullOnHover}: what is cut off in it is said in full by the tooltip (BlueprintTip, which reads the title). Mark such a text with data-cut={text}. */
export function fullOnHover(e: PointerEvent<HTMLElement>) {
  const el = e.currentTarget, all = [el, ...el.querySelectorAll<HTMLElement>('[data-cut]')]
  const cut = all.filter(x => x.dataset.cut && (x.scrollWidth > x.clientWidth + 1 || x.scrollHeight > x.clientHeight + 2))
  if (cut.length) el.title = cut.map(x => x.dataset.cut).join('\n'); else el.removeAttribute('title')
}
