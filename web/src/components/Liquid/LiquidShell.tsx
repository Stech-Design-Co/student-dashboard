import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react'
import { useNow, useUi } from '../../data/DataProvider.tsx'
import { DataNote } from '../DataNote.tsx'
import { Greeting } from '../Greeting.tsx'
import { CELLS } from '../Panes/cells.tsx'
import { LIQUID, LIQUID_LAYOUT } from '../Panes/layout.ts'
import { Panes } from '../Panes/Panes.tsx'
import type { Page as AppPage } from '../../App.tsx'
import { PageBody } from '../Pages/PageBody.tsx'
import { SettingsMenu } from '../Settings/SettingsMenu.tsx'
import { LiquidGlass } from './LiquidGlass.tsx'
import { LiquidSidebar } from './LiquidSidebar.tsx'

export interface LiquidPage<T extends string> { id: T; name: string; icon: ReactNode; iconOn: ReactNode }

/** One column, with the sidebar as a bar at the bottom. Same width as the media query in liquid.css. */
const NARROW = '(max-width: 1100px)'
const onNarrow = (f: () => void) => { const q = matchMedia(NARROW); q.addEventListener('change', f); return () => q.removeEventListener('change', f) }

/** Folding the sidebar lays the page out once, at its final width; then the content is stretched back to where it was and let go.
 *  Changing the width step by step would lay the whole calendar out again on every frame. */
function useFold(open: boolean) {
  const main = useRef<HTMLDivElement>(null), was = useRef<{ open: boolean; at: number }>({ open, at: 0 })
  useLayoutEffect(() => {
    const el = main.current!, at = el.offsetLeft, by = was.current.at - at, folded = was.current.open !== open
    was.current = { open, at }
    if (!folded || !by || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const go = (e: Element | null, transform: string) => e?.animate([{ transform, transformOrigin: '100% 50%' }, { transform: 'none', transformOrigin: '100% 50%' }], { duration: 320, easing: 'cubic-bezier(.2, .8, .2, 1)' })
    go(el.querySelector('.lq-hello'), `translateX(${by}px)`)
    for (const e of el.querySelectorAll<HTMLElement>('.lq-panes, .pg-main')) go(e, `scaleX(${(e.offsetWidth - by) / e.offsetWidth})`)
  }, [open])
  return main
}

/** Liquid's layout: glass for what floats (sidebar, lists, Settings), quiet sheets for what you read (calendar, email). */
export function LiquidShell<T extends string>({ pages, page, shown, leaving, go, home }: { pages: LiquidPage<T>[]; page: T; shown: T; leaving: boolean; go: (p: T) => void; home: T }) {
  const { ui, setLiquid } = useUi()
  const now = useNow()
  const narrow = useSyncExternalStore(onNarrow, () => matchMedia(NARROW).matches)
  const open = ui.themes.liquid.sidebarOpen && !narrow
  const main = useFold(open)
  return (
    <main className={open ? 'lq' : 'lq closed'}>
      <LiquidGlass surface={ui.themes.liquid.surface} glass={ui.themes.liquid.glass} />
      <LiquidSidebar pages={pages} page={page} go={go} open={open} />
      <div className="lq-main" ref={main}>
        <header className="hd">
          <div className="lq-hello">
            <Greeting />
            <span className="lq-date">{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</span>
          </div>
          <DataNote />
          <div className="hd-r"><SettingsMenu /></div>
        </header>
        {shown === home ? (
          <div className={leaving ? 'page home lq-page leaving' : 'page home lq-page'}>
            <Panes className="lq-panes" layout={ui.themes.liquid.layout ?? LIQUID_LAYOUT} sizes={LIQUID} cell={c => CELLS[c]} onLayout={layout => setLiquid({ layout })} />
          </div>
        ) : <PageBody page={shown} className="page" go={go as (p: AppPage) => void} />}
      </div>
    </main>
  )
}
