import { animate, AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { settingsKey, useUi } from '../../data/DataProvider.tsx'
import { Gear } from '../icons.tsx'
import { useMotion, usePillMotion } from '../../motion.ts'
import { ACCENTS, BACKDROPS, PANES, THEMES } from './themes.ts'
import './settings.css'

type SectionId = 'appearance' | 'calendar' | 'usage' | 'data' | 'about'
const SECTIONS: { id: SectionId; name: string }[] = [
  { id: 'appearance', name: 'Appearance' },
  { id: 'calendar', name: 'Calendar' },
  { id: 'usage', name: 'Claude usage' },
  { id: 'data', name: 'Data sources' },
  { id: 'about', name: 'About' },
]

/** The NN% readout, editable: Enter/blur commits an integer 0-200, Esc reverts, anything else shakes and flashes red. */
function IntensityField({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const box = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()
  const reject = () => {
    const el = box.current
    if (!el) return setDraft(null)
    // The rejected entry stays visible while it pulses red, then the field reverts.
    animate(el, { '--bad': [1, 1, 0] } as never, { duration: 0.7, times: [0, 0.35, 1], ease: 'easeOut' }).then(() => setDraft(null))
    if (!reduce) animate(el, { x: [0, -5, 5, -4, 3, -1, 0] }, { duration: 0.3, ease: 'easeOut' })
  }
  const commit = () => {
    if (draft === null) return
    const t = draft.trim()
    const n = Number(t)
    if (!/^\d+$/.test(t) || n > 200) return reject()
    setDraft(null)
    if (n !== value) onCommit(n)
  }
  return (
    <span className="pct" ref={box}>
      <input className="pct-in" type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={4}
        aria-label="Backdrop intensity percent" value={draft ?? String(value)}
        onFocus={e => e.currentTarget.select()}
        onChange={e => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); commit(); e.currentTarget.select() }
          else if (e.key === 'Escape') { if (draft !== null) { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setDraft(null); e.currentTarget.select() } }
        }} />
      <span className="pct-sign" aria-hidden="true">%</span>
    </span>
  )
}

function Appearance() {
  const { ui, setTheme, setBackdrop, setAccent, setPane, setBackdropIntensity } = useUi()
  const cur = ui.themes[settingsKey(ui.theme)]
  const accentName = ACCENTS.find(a => a.id === ui.accent)?.name ?? ''
  const themeName = THEMES.find(t => t.id === ui.theme)?.name ?? ''
  const swatch = BACKDROPS.find(b => b.id === cur.backdrop)?.swatch ?? BACKDROPS[0].swatch
  const snap = (v: number) => (Math.abs(v - 100) <= 6 ? 100 : v)
  return (
    <>
      <div className="pop-section">
        <h3 className="h">Theme · <span className="h-val">{themeName}</span></h3>
        <div className="swatches" role="group" aria-label="Theme">
          {THEMES.map(t => (
            <button key={t.id} type="button" className="sw" aria-pressed={ui.theme === t.id} onClick={() => setTheme(t.id)}>
              <span className={t.chip ? `chip theme-chip ${t.chip}` : 'chip theme-chip'} style={{ background: swatch }} />{t.name}
            </button>
          ))}
        </div>
      </div>
      <div className="pop-section">
        <div className="h-row">
          <h3 className="h">Backdrop</h3>
          <div className="intensity">
            <span className="slider-track" style={{ '--p': cur.intensity / 200 } as React.CSSProperties}>
              <span className="slider-tick" aria-hidden="true" />
              <input type="range" min={0} max={200} step={1} value={cur.intensity} aria-label="Backdrop intensity"
                onChange={e => setBackdropIntensity(Number(e.target.value))}
                onPointerUp={e => setBackdropIntensity(snap(Number((e.target as HTMLInputElement).value)))}
                onKeyUp={e => setBackdropIntensity(snap(Number((e.target as HTMLInputElement).value)))} />
            </span>
            <IntensityField value={cur.intensity} onCommit={setBackdropIntensity} />
          </div>
        </div>
        <div className="swatches" role="group" aria-label="Backdrop">
          {BACKDROPS.map(b => (
            <button key={b.id} type="button" className="sw" aria-pressed={cur.backdrop === b.id} onClick={() => setBackdrop(b.id)}>
              <span className="chip" style={{ background: b.swatch }} />{b.name}
            </button>
          ))}
        </div>
      </div>
      <div className="pop-section">
        <h3 className="h">Panes</h3>
        <div className="swatches" role="group" aria-label="Pane surface">
          {PANES.map(p => (
            <button key={p.id} type="button" className="sw" aria-pressed={cur.pane === p.id} onClick={() => setPane(p.id)}>
              <span className="chip pane-chip" style={{ background: p.css }} />{p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="pop-section">
        <h3 className="h">Accent · <span className="h-val">{accentName}</span></h3>
        <div className="dots" role="group" aria-label="Accent color">
          {ACCENTS.map(a => (
            <button key={a.id} type="button" className="dotbtn" aria-pressed={ui.accent === a.id} aria-label={a.name} title={a.name} onClick={() => setAccent(a.id)}>
              <span className="dot" style={{ background: a.hex }} />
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
  const gearRef = useRef<HTMLButtonElement>(null)
  const wasOpen = useRef(false)
  const reduce = useReducedMotion()
  const m = useMotion()
  const pill = usePillMotion('expand', 'y')

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  // Non-modal focus management: in to the active nav item on open, back to the gear on close.
  useEffect(() => {
    if (open) {
      wasOpen.current = true
      root.current?.querySelector<HTMLElement>('.nav.on')?.focus({ preventScroll: true })
    } else if (wasOpen.current) {
      wasOpen.current = false
      // After the click that closed us has finished moving focus. If it landed on another
      // control (e.g. an input outside), leave it there; otherwise the gear gets it back.
      const id = requestAnimationFrame(() => {
        const a = document.activeElement
        if (!a || a === document.body || root.current?.contains(a)) gearRef.current?.focus({ preventScroll: true })
      })
      return () => cancelAnimationFrame(id)
    }
  }, [open])

  const Body = BODY[section]
  const size = { width: open ? 'var(--pop-w)' : 'var(--pop-s)', height: open ? 'var(--pop-h)' : 'var(--pop-s)', borderRadius: open ? 'var(--radius-panel)' : 'var(--radius-control)' }
  // The drop shadow lives on its own layer that tracks the pane's size, so it can fade
  // instead of snapping: quick in on open; on close it holds until the pane is nearly gear-sized.
  const shadowFade = open ? { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] as const } : { duration: 0.12, ease: 'easeOut' as const, delay: reduce ? 0 : 0.24 }
  // Width and height animate directly (no transform), so the glass blur and the
  // border-radius stay intact through the whole morph. Sizes are in rem via CSS vars.
  return (
    <div className="settings" ref={root}>
      <motion.div className="pop-shadow" aria-hidden="true" initial={false}
        animate={{ ...size, opacity: open ? 1 : 0 }} transition={{ ...m.expand, opacity: shadowFade }} />
      <motion.div className={open ? 'gl pop open' : 'gl pop shut'} initial={false}
        animate={size}
        transition={m.expand} role={open ? 'dialog' : undefined} aria-label={open ? 'Settings' : undefined}
        onClick={open ? undefined : () => setOpen(true)}>
        <motion.button ref={gearRef} type="button" className="gb ic gear" {...m.press} aria-label={open ? 'Close settings' : 'Settings'} aria-expanded={open}
          onClick={e => { e.stopPropagation(); setOpen(o => !o) }}>
          <Gear />
        </motion.button>
        <AnimatePresence>
          {open && (
            <motion.div key="inner" className="pop-inner"
              initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12, duration: 0.22 } }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
              <p className="pop-title">Settings</p>
              <div className="pop-cols">
                <nav className="pop-nav" aria-label="Settings sections">
                  {SECTIONS.map(s => (
                    <button key={s.id} type="button" className={section === s.id ? 'nav on' : 'nav'} aria-current={section === s.id} onClick={() => setSection(s.id)}>
                      {section === s.id && <motion.span className="nav-pill" layoutId="settings-nav" {...pill} aria-hidden="true" />}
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
