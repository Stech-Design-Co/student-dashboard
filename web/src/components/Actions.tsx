/* Actions in brackets, as on Settings > Security and on History (look: `.sig-act`, settings.css). */
import { useEffect, useState, type MouseEvent } from 'react'

export const Act = ({ label, name, onClick, expanded, autoFocus }: { label: string; name?: string; onClick: (e: MouseEvent<HTMLButtonElement>) => void; expanded?: boolean; autoFocus?: boolean }) => (
  <button type="button" className="sig-act" aria-label={name} aria-expanded={expanded} autoFocus={autoFocus} onClick={onClick}>{label}</button>
)

/** For a button that may take its own row away: afterwards the focus is on the next row, or on the section's heading. */
export function landing(from: HTMLElement) {
  const section = from.closest('.pop-section, .hy-area')!, rows = [...section.querySelectorAll('.sig-row, .hy-row')], row = from.closest('.sig-row, .hy-row')
  const next = row ? rows.slice(rows.indexOf(row) + 1) : []
  return () => {
    if (from.isConnected || document.activeElement !== document.body) return
    (next.find(r => r.isConnected)?.querySelector('button') ?? section.querySelector<HTMLElement>('[tabindex="-1"]'))?.focus()
  }
}

/** Takes something away, so it asks once, by a second press. onArm: told while it asks, for a page that says what the second press will do. */
export function Twice({ label, name, onGo, onArm }: { label: string; name?: string; onGo: () => unknown; onArm?: (armed: boolean) => void }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (!armed) return; const t = setTimeout(() => { setArmed(false); onArm?.(false) }, 4000); return () => clearTimeout(t) }, [armed]) // eslint-disable-line react-hooks/exhaustive-deps
  const full = name ?? label, again = `Click again to ${full.charAt(0).toLowerCase()}${full.slice(1)}`
  const press = async (button: HTMLElement) => {
    if (!armed) { onArm?.(true); return setArmed(true) }
    setArmed(false)
    const land = landing(button)
    await onGo()
    land()
  }
  return (<>
    <button type="button" className={armed ? 'sig-act danger' : 'sig-act'} aria-label={armed ? again : name} onClick={e => void press(e.currentTarget)}
      onKeyDown={e => { if (armed && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setArmed(false); onArm?.(false) } }}>
      {armed ? 'click again' : label}
    </button>
    <span className="sig-said" role="status">{armed && again}</span>
  </>)
}
