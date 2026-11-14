import { motion } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays } from '../../data/derive.ts'
import { useMotion, usePillMotion } from '../../motion.ts'
import { CalendarToggles } from '../Calendar/CalendarsMenu.tsx'
import { CalendarIcon, CapIcon, ChevronDown, CollapseIcon } from '../icons.tsx'
import { Collapse } from '../Lists/Collapse.tsx'
import { ExamsList } from '../Lists/ExamsPanel.tsx'
import { UsageBars } from '../Usage/UsageBars.tsx'
import { UsageGauges } from '../Usage/UsageGauges.tsx'
import { UsageMini } from '../Usage/UsageMini.tsx'
import { useUsageViews } from '../Usage/UsagePanel.tsx'
import type { LiquidPage } from './LiquidShell.tsx'

/** Pill header in the lighter gray; opening reveals the contents framed in the tray's darker gray. */
function Dropdown({ title, meta, open, onToggle, children }: { title: string; meta: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const m = useMotion()
  return (
    <div className={open ? 'lq-dd open' : 'lq-dd'}>
      <button type="button" className="lq-dd-head" aria-expanded={open} onClick={onToggle}>
        <span className="lq-dd-title">{title}</span>
        {!open && <span className="lq-dd-meta">{meta}</span>}
        <ChevronDown size={14} />
      </button>
      <Collapse open={open} transition={m.expand}><div className="lq-dd-in">{children}</div></Collapse>
    </div>
  )
}

/** A rail icon whose popover opens on hover, click or keyboard focus. */
function RailFly({ label, title, icon, children }: { label: string; title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="lq-ri">
      <button type="button" className="lq-ri-btn" aria-label={label} aria-haspopup="true">{icon}</button>
      <div className="lq-fly" role="group" aria-label={title}>
        <h2 className="h">{title}</h2>
        {children}
      </div>
    </div>
  )
}

export function LiquidSidebar<T extends string>({ pages, page, go }: { pages: LiquidPage<T>[]; page: T; go: (p: T) => void }) {
  const m = useMotion()
  const { ui, setLiquid } = useUi()
  const { exams, calendars } = useSnapshot()
  const now = useNow()
  const { session, weekly } = useUsageViews()
  const pill = usePillMotion('glide', 'y')
  const lq = ui.themes.liquid
  const open = lq.sidebarOpen
  const nextExam = exams.filter(e => e.status === 'todo').sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  const examMeta = nextExam ? `${dueDays(nextExam.startsAt, now)}d` : ''
  const shownCals = calendars.filter(c => !ui.hiddenCalendars.includes(c.id)).length

  // The button is rebuilt in a different parent when the sidebar toggles; put focus back on the new one.
  const collapseRef = useRef<HTMLButtonElement>(null)
  const refocus = useRef(false)
  useEffect(() => { if (refocus.current) { refocus.current = false; collapseRef.current?.focus({ preventScroll: true }) } }, [open])
  const collapse = (
    <motion.button ref={collapseRef} type="button" className="gb ic lq-collapse" {...m.press} aria-expanded={open}
      aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'} title={open ? 'Collapse sidebar' : 'Expand sidebar'}
      onClick={e => { refocus.current = e.detail === 0; setLiquid({ sidebarOpen: !open }) }}>
      <CollapseIcon size={17} />
    </motion.button>
  )
  const nav = (
    <nav className="lq-nav" aria-label="Pages">
      {pages.map(p => (
        <button key={p.id} type="button" className={p.id === page ? 'on' : ''} aria-current={p.id === page ? 'page' : undefined}
          aria-label={p.name} title={open ? undefined : p.name} onClick={() => go(p.id)}>
          {p.id === page && <motion.span className="lq-nav-pill" layoutId="lq-nav" {...pill} aria-hidden="true" />}
          <span className="lq-nav-ic">{p.id === page ? p.iconOn : p.icon}</span>
          {open && <span className="lq-nav-name">{p.name}</span>}
        </button>
      ))}
    </nav>
  )

  return (
    <aside className={open ? 'lq-side open' : 'lq-side'} aria-label="Sidebar">
      {open ? (
        <div className="lq-side-in">
          <section className="lq-usage">
            <div className="panel-head"><h2 className="h">Claude usage</h2>{collapse}</div>
            {ui.usageStyle === 'gauge' ? <UsageGauges session={session} weekly={weekly} /> : <UsageBars session={session} weekly={weekly} />}
          </section>
          {nav}
          <Dropdown title="Upcoming exams" meta={examMeta} open={lq.examsOpen} onToggle={() => setLiquid({ examsOpen: !lq.examsOpen })}><ExamsList /></Dropdown>
          <Dropdown title="Calendars" meta={`${shownCals} of ${calendars.length}`} open={lq.calendarsOpen} onToggle={() => setLiquid({ calendarsOpen: !lq.calendarsOpen })}><CalendarToggles /></Dropdown>
        </div>
      ) : (
        <div className="lq-rail">
          {collapse}
          <RailFly label={`Claude usage: session ${session.pct}% ${session.word}, weekly ${weekly.pct}% ${weekly.word}`} title="Claude usage"
            icon={<UsageMini form={lq.railUsage} session={session} weekly={weekly} />}>
            {ui.usageStyle === 'gauge' ? <UsageGauges session={session} weekly={weekly} /> : <UsageBars session={session} weekly={weekly} />}
          </RailFly>
          <hr className="lq-rule" />
          {nav}
          <hr className="lq-rule" />
          <RailFly label={`Upcoming exams${examMeta ? `, next in ${examMeta}` : ''}`} title="Upcoming exams"
            icon={<><span className="lq-ri-ic"><CapIcon size={21} /></span>{examMeta && <small>{examMeta}</small>}</>}><ExamsList /></RailFly>
          <RailFly label="Calendars" title="Calendars" icon={<span className="lq-ri-ic"><CalendarIcon size={21} day={now.getDate()} /></span>}><CalendarToggles /></RailFly>
        </div>
      )}
    </aside>
  )
}
