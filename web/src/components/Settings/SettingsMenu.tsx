import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { useUi } from '../../data/DataProvider.tsx'
import { Gear } from '../icons.tsx'
import { ACCENTS, THEMES } from './themes.ts'
import './settings.css'

/** Gear in the header. Opens a glass popover: the dashboard's settings center. First section: Appearance. */
export function SettingsMenu() {
  const { ui, setTheme, setAccent } = useUi()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  return (
    <div className="settings" ref={root}>
      <button type="button" className="gb ic" aria-label="Settings" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(o => !o)}><Gear /></button>
      <AnimatePresence>
        {open && (
          <motion.div role="dialog" aria-label="Settings" className="gl pop"
            initial={{ opacity: 0, y: -4, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: 0.98 }} transition={{ duration: 0.18 }}>
            <p className="pop-title">Settings</p>
            <div className="pop-section">
              <h3 className="h">Appearance · Theme</h3>
              <div className="swatches" role="group" aria-label="Theme">
                {THEMES.map(t => (
                  <button key={t.id} type="button" className="sw" aria-pressed={ui.theme === t.id} onClick={() => setTheme(t.id)}>
                    <span className="chip" style={{ background: t.swatch }} />{t.name}
                  </button>
                ))}
              </div>
            </div>
            <div className="pop-section">
              <h3 className="h">Appearance · Accent</h3>
              <div className="swatches" role="group" aria-label="Accent color">
                {ACCENTS.map(a => (
                  <button key={a.id} type="button" className="sw" aria-pressed={ui.accent === a.id} onClick={() => setAccent(a.id)} title={a.name}>
                    <span className="dot" style={{ background: a.hex }} />{a.name}
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
