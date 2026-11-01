import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useUi } from '../../data/DataProvider.tsx'
import { Gear } from '../icons.tsx'
import { expand } from '../../motion.ts'
import { ACCENTS, PANES, THEMES } from './themes.ts'
import './settings.css'

type SectionId = 'appearance' | 'calendar' | 'usage' | 'data' | 'about'
const SECTIONS: { id: SectionId; name: string }[] = [
  { id: 'appearance', name: 'Appearance' },
  { id: 'calendar', name: 'Calendar' },
  { id: 'usage', name: 'Claude usage' },
  { id: 'data', name: 'Data sources' },
  { id: 'about', name: 'About' },
]

function Appearance() {
  const { ui, setTheme, setAccent, setPane } = useUi()
  return (
    <>
      <div className="pop-section">
        <h3 className="h">Panes</h3>
        <div className="swatches" role="group" aria-label="Pane surface">
          {PANES.map(p => (
            <button key={p.id} type="button" className="sw" aria-pressed={ui.pane === p.id} onClick={() => setPane(p.id)}>
              <span className="chip pane-chip" style={{ background: p.css }} />{p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="pop-section">
        <h3 className="h">Theme</h3>
        <div className="swatches" role="group" aria-label="Theme">
          {THEMES.map(t => (
            <button key={t.id} type="button" className="sw" aria-pressed={ui.theme === t.id} onClick={() => setTheme(t.id)}>
              <span className="chip" style={{ background: t.swatch }} />{t.name}
            </button>
          ))}
        </div>
      </div>
      <div className="pop-section">
        <h3 className="h">Accent</h3>
        <div className="swatches" role="group" aria-label="Accent color">
          {ACCENTS.map(a => (
            <button key={a.id} type="button" className="sw" aria-pressed={ui.accent === a.id} onClick={() => setAccent(a.id)} title={a.name}>
              <span className="dot" style={{ background: a.hex }} />{a.name}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

/** Placeholder rows for sections that are framework only for now. */
function Stub({ rows }: { rows: [string, string][] }) {
  return (
    <ul className="stub">
      {rows.map(([k, v]) => <li key={k}><span>{k}</span><span className="t2">{v}</span></li>)}
    </ul>
  )
}

const BODY: Record<SectionId, () => React.JSX.Element> = {
  appearance: Appearance,
  calendar: () => <Stub rows={[['Default view', 'Week'], ['Week starts on', 'Sunday'], ['Hours shown', '7 AM – 12 AM'], ['Current-time line', 'Off']]} />,
  usage: () => <Stub rows={[['Default style', 'Bars'], ['Figure', 'Used'], ['Source', 'Mock'], ['Refresh', '—']]} />,
  data: () => <Stub rows={[['Assignments', 'Mock'], ['Exams', 'Mock'], ['Calendar events', 'Mock'], ['Backend', 'Not connected']]} />,
  about: () => <Stub rows={[['Version', '0.1.0'], ['Branch', 'dashboard'], ['Build', 'mock data']]} />,
}

/** The gear is the settings center: it expands into the pane and collapses back into the corner. */
export function SettingsMenu() {
  const [open, setOpen] = useState(false)
  const [section, setSection] = useState<SectionId>('appearance')
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  const Body = BODY[section]
  // One glass element that changes size. Motion animates the box and corrects
  // border-radius only for px values, so the radius is given in px here.
  const rem = typeof document === 'undefined' ? 10 : parseFloat(getComputedStyle(document.documentElement).fontSize) || 10
  return (
    <div className="settings" ref={root}>
      <motion.div layout className={open ? 'gl pop open' : 'gl pop shut'} transition={expand}
        style={{ borderRadius: open ? rem * 2 : rem }} role={open ? 'dialog' : undefined} aria-label={open ? 'Settings' : undefined}
        onClick={open ? undefined : () => setOpen(true)}>
        <motion.button layout type="button" className="gb ic gear" aria-label={open ? 'Close settings' : 'Settings'} aria-expanded={open}
          transition={expand} style={{ borderRadius: rem }} onClick={e => { e.stopPropagation(); setOpen(o => !o) }}>
          <Gear />
        </motion.button>
        <AnimatePresence>
          {open && (
            <motion.div key="inner" layout className="pop-inner" transition={expand}
              initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.14, duration: 0.2 } }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
              <p className="pop-title">Settings</p>
              <div className="pop-cols">
                <nav className="pop-nav" aria-label="Settings sections">
                  {SECTIONS.map(s => (
                    <button key={s.id} type="button" className={section === s.id ? 'nav on' : 'nav'} aria-current={section === s.id} onClick={() => setSection(s.id)}>
                      {section === s.id && <motion.span className="nav-pill" layoutId="settings-nav" transition={expand} aria-hidden="true" />}
                      <span className="nav-label">{s.name}</span>
                    </button>
                  ))}
                </nav>
                <div className="pop-body">
                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div key={section} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
                      <Body />
                    </motion.div>
                  </AnimatePresence>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  )
}
