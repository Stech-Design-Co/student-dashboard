import { useEffect, useRef, useState } from 'react'
import { usePillMotion } from '../../motion.ts'
import { Close } from '../icons.tsx'
import { GoImport, SettingsPages, type SectionId } from '../Settings/SettingsMenu.tsx'
import { GoConnect } from '../Settings/parts.tsx'

const FADE_MS = 160 // .bp-dialog's fade in blueprint.css: the contents stay until it ends

/** Settings as a frosted native dialog: the browser traps focus, returns it, and blocks the page behind. */
export function BlueprintSettings({ open, section, setSection, onClose, onImport, onConnect }: { open: boolean; section: SectionId; setSection: (s: SectionId) => void; onClose: () => void; onImport: () => void; onConnect: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [shown, setShown] = useState(open)
  const pill = usePillMotion('expand', 'y')
  if (open && !shown) setShown(true)
  useEffect(() => {
    if (open) { ref.current?.showModal(); return }
    ref.current?.close()
    const t = setTimeout(() => setShown(false), FADE_MS)
    return () => clearTimeout(t)
  }, [open])
  return (
    <dialog ref={ref} className="bp-dialog" aria-label="Settings" onClose={onClose}
      // Esc: a field with a draft reverts and stops the event; otherwise it closes. The native cancel would do both.
      onKeyDownCapture={e => { if (e.key === 'Escape') e.preventDefault() }}
      onKeyDown={e => { if (e.key === 'Escape') onClose() }}
      onMouseDown={e => { if (e.target === e.currentTarget && !e.currentTarget.querySelector(':popover-open')) onClose() /* that click only closes the colour picker */ }}>
      {shown && (
        <div className="bp-dialog-in">
          <div className="bp-dialog-head"><h2 className="h">Settings</h2><button type="button" className="gb bp-close" aria-label="Close" onClick={onClose}><Close /></button></div>
          <GoImport.Provider value={onImport}><GoConnect.Provider value={onConnect}><SettingsPages section={section} setSection={setSection} pill={pill} /></GoConnect.Provider></GoImport.Provider>
        </div>
      )}
    </dialog>
  )
}
