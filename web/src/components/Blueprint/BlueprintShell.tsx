import { motion } from 'motion/react'
import { usePillMotion } from '../../motion.ts'
import { useState, type ReactNode } from 'react'
import type { Page } from '../../App.tsx'
import { useNow, useSource, useUi } from '../../data/DataProvider.tsx'
import { DataNote } from '../DataNote.tsx'
import { Greeting } from '../Greeting.tsx'
import { PageBody } from '../Pages/PageBody.tsx'
import { ChecklistIcon, CollapseIcon, Gear, HomeIcon, MailIcon, PlannerIcon } from '../icons.tsx'
import { BlueprintFrame } from './BlueprintBoot.tsx'
import { Panes } from '../Panes/Panes.tsx'
import { CELLS } from '../Panes/cells.tsx'
import { DEFAULT_LAYOUT } from '../Panes/layout.ts'
import { BlueprintSettings } from './BlueprintSettings.tsx'
import { BlueprintNavEdge, navStyle } from './BlueprintNavEdge.tsx'
import { BlueprintProfile } from './BlueprintProfile.tsx'
import { BlueprintHover } from './BlueprintHover.tsx'
import { Drift } from './Drift.tsx'
import { BlueprintTip } from './BlueprintTip.tsx'

const PAGES: { id: Page; name: string; icon: ReactNode }[] = [
  { id: 'home', name: 'Home', icon: <HomeIcon size={18} /> },
  { id: 'assignments', name: 'Assignments', icon: <ChecklistIcon size={18} /> },
  { id: 'emails', name: 'Emails', icon: <MailIcon size={18} /> },
  { id: 'planner', name: 'Planner', icon: <PlannerIcon size={18} /> },
]

/** Blueprint's layout (design/wireframes/blueprint.html): one ruled frame, text nav on the left, panels as cells of a single grid. */
export function BlueprintShell({ page, go }: { page: Page; go: (p: Page) => void }) {
  const now = useNow()
  const { ui, setBlueprint } = useUi()
  const source = useSource()
  const open = ui.themes.blueprint.navOpen, slim = !open || ui.themes.blueprint.navWidth < 16 /* names may not fit */, fold = `${open ? 'Collapse' : 'Expand'} sidebar`
  const [settings, setSettings] = useState(false)
  const tile = usePillMotion('glide', 'y')
  return (
    <main className={open ? 'bp' : 'bp shut'} style={navStyle(ui.themes.blueprint)}>
      <BlueprintFrame />
      <aside className="bp-side" aria-label="Sidebar">
        <div className="bp-top">
          <div className="bp-hello">
            <Greeting />
            <p className="bp-date">{now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</p>
          </div>
          <button type="button" className="bp-fold" aria-label={fold} title={fold} aria-expanded={open} onClick={() => setBlueprint({ navOpen: !open })}><CollapseIcon size={16} /></button>
        </div>
        <nav className="bp-nav" aria-label="Pages">
          {PAGES.map(p => (
            <button key={p.id} type="button" className={p.id === page ? 'bp-item on' : 'bp-item'} aria-current={p.id === page ? 'page' : undefined} aria-label={p.name} title={slim ? p.name : undefined} onClick={() => go(p.id)}>
              {p.id === page && <motion.span className="bp-cur" layoutId="bp-cur" {...tile} aria-hidden="true" />}
              <span className="bp-ic">{p.icon}</span><span className="bp-name">{p.name}</span>
            </button>
          ))}
        </nav>
        <Drift />
        {/* The note about offline or refused changes needs the full width: collapsed, this says there is one. */}
        {!open && (source.offline || source.refused().length > 0) && (
          <button type="button" className="bp-alert" aria-label="Data notice, expand sidebar" title={source.offline ? 'Offline' : 'Changes not accepted'} onClick={() => setBlueprint({ navOpen: true })}>!</button>
        )}
        <div className="bp-foot">
          <DataNote />
          <button type="button" className="bp-item" aria-haspopup="dialog" aria-expanded={settings} aria-label="Settings" title={slim ? 'Settings' : undefined} onClick={() => setSettings(true)}><span className="bp-ic"><Gear size={18} /></span><span className="bp-name">Settings</span></button>
          <BlueprintProfile open={open} onSettings={() => setSettings(true)} />
        </div>
      </aside>
      <BlueprintNavEdge />
      {page === 'home' ? (
        <Panes className="bp-grid" layout={ui.themes.blueprint.layout ?? DEFAULT_LAYOUT} cell={c => CELLS[c]} onLayout={layout => setBlueprint({ layout })} />
      ) : <PageBody page={page} className="bp-grid" />}
      <BlueprintSettings open={settings} onClose={() => setSettings(false)} />
      <BlueprintTip />
      <BlueprintHover />
    </main>
  )
}
