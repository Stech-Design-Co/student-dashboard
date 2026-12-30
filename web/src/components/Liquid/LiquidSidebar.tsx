import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import { useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays } from '../../data/derive.ts'
import { useMotion, usePillMotion } from '../../motion.ts'
import { CalendarToggles } from '../Calendar/CalendarsMenu.tsx'
import { CapIcon, ChevronDown, CollapseIcon } from '../icons.tsx'
import { CalendarIcon } from '../hiddenIcons.tsx'
import { Collapse } from '../Lists/Collapse.tsx'
import { ExamsList } from '../Lists/ExamsPanel.tsx'
import { UsageBars } from '../Usage/UsageBars.tsx'
import { UsageGauges } from '../Usage/UsageGauges.tsx'
import { UsageMini } from '../Usage/UsageMini.tsx'
import { useUsageViews } from '../Usage/UsagePanel.tsx'
import type { LiquidPage } from './LiquidShell.tsx'

/** A section of the open sidebar: its title folds it. */
function Section({ title, meta, open, onToggle, children }: { title: string; meta: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const m = useMotion()
  return (
    <div className={open ? 'lq-sec open' : 'lq-sec'}>
      <button type="button" className="lq-sec-head" aria-expanded={open} onClick={onToggle}>
        <span className="lq-sec-title">{title}</span>
        {!open && <span className="lq-sec-meta">{meta}</span>}
        <ChevronDown size={13} />
      </button>
      <Collapse open={open} transition={m.expand}><div className="lq-sec-in">{children}</div></Collapse>
    </div>
  )
}

/** A rail icon whose popover opens on hover, click or keyboard focus. */
function RailFly({ label, title, icon, className = '', children }: { label: string; title: string; icon: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={`lq-ri ${className}`}>
      <button type="button" className="lq-ri-btn" aria-label={label} aria-haspopup="true">{icon}</button>
      <div className="lq-fly" role="group" aria-label={title}>
        <h2 className="h">{title}</h2>
        {children}
      </div>
    </div>
  )
}

/** Open: names, exams, calendars and usage. Folded: the same icons in the same places, the rest in popovers. On small screens the folded one lies at the bottom. */
export function LiquidSidebar<T extends string>({ pages, page, go, open }: { pages: LiquidPage<T>[]; page: T; go: (p: T) => void; open: boolean }) {
  const m = useMotion()
  const { ui, setLiquid } = useUi()
  const { exams, calendars } = useSnapshot()
  const now = useNow()
  const { session, weekly, connected } = useUsageViews()
  const pill = usePillMotion('glide', 'y')
  const lq = ui.themes.liquid
  const nextExam = exams.filter(e => e.status === 'todo' && Date.parse(e.endsAt) > now.getTime()).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0]
  const examMeta = nextExam ? `${dueDays(nextExam.startsAt, now)}d` : ''
  const shownCals = calendars.filter(c => !ui.hiddenCalendars.includes(c.id)).length
  const usage = !connected ? <p className="uz-off">Not connected</p> : ui.usageStyle === 'gauge' ? <UsageGauges session={session} weekly={weekly} /> : <UsageBars session={session} weekly={weekly} />
  const fold = open ? 'Collapse sidebar' : 'Expand sidebar'

  return (
    <aside className={open ? 'lq-side open' : 'lq-side'} aria-label="Sidebar">
      <div className="lq-side-in">
        <motion.button type="button" className="gb ic lq-collapse" {...m.press} aria-expanded={open} aria-label={fold} title={fold} onClick={() => setLiquid({ sidebarOpen: !open })}>
          <CollapseIcon size={21} />
        </motion.button>
        <nav className="lq-nav" aria-label="Pages">
          {pages.map(p => (
            <button key={p.id} type="button" className={p.id === page ? 'on' : ''} aria-current={p.id === page ? 'page' : undefined}
              aria-label={p.name} title={open ? undefined : p.name} onClick={() => go(p.id)}>
              {p.id === page && <motion.span className="lq-nav-pill" layoutId={open ? 'lq-nav' : 'lq-nav-rail'} {...pill} aria-hidden="true" />}
              <span className="lq-nav-ic">{p.id === page ? p.iconOn : p.icon}</span>
              {open && <span className="lq-nav-name">{p.name}</span>}
            </button>
          ))}
        </nav>
        {open ? (
          <div className="lq-more" key="open">
            <Section title="Upcoming exams" meta={examMeta} open={lq.examsOpen} onToggle={() => setLiquid({ examsOpen: !lq.examsOpen })}><ExamsList /></Section>
            <Section title="Calendars" meta={`${shownCals} of ${calendars.length}`} open={lq.calendarsOpen} onToggle={() => setLiquid({ calendarsOpen: !lq.calendarsOpen })}><CalendarToggles /></Section>
            <section className="lq-usage"><h2 className="h">Claude usage</h2>{usage}</section>
          </div>
        ) : (
          <div className="lq-more" key="rail">
            <RailFly label={`Upcoming exams${examMeta ? `, next in ${examMeta}` : ''}`} title="Upcoming exams"
              icon={<><CapIcon size={21} />{examMeta && <small>{examMeta}</small>}</>}><ExamsList /></RailFly>
            <RailFly label="Calendars" title="Calendars" icon={<CalendarIcon size={21} weight="regular" day={now.getDate()} />}><CalendarToggles /></RailFly>
            <RailFly className="lq-ri-usage" label={connected ? `Claude usage: session ${session.pct}% ${session.word}, weekly ${weekly.pct}% ${weekly.word}` : 'Claude usage: not connected'} title="Claude usage"
              icon={<UsageMini form={lq.railUsage} session={session} weekly={weekly} connected={connected} />}>{usage}</RailFly>
          </div>
        )}
      </div>
    </aside>
  )
}
