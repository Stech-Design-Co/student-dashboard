import { motion } from 'motion/react'
import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { useMotion, usePillMotion } from '../motion.ts'

export interface SegOption<T extends string> { id: T; label?: string; icon?: ReactNode; ariaLabel: string }
interface Props<T extends string> { options: SegOption<T>[]; value: T; onChange: (id: T) => void; small?: boolean; ariaLabel: string; /** Given, these are tabs, not a choice: tab x has the id `<tabs>-x` and shows `<tabs>-x-panel`. */ tabs?: string }

/** Segmented control: one glass pill slides to the selected option (liquid-glass style). */
export function Segmented<T extends string>({ options, value, onChange, small, ariaLabel, tabs }: Props<T>) {
  const layoutId = useId()
  const pill = usePillMotion('glide', 'x')
  /** As tabs are used: one stop for Tab, the arrows and Home and End go to another and show it. */
  const keys = (e: KeyboardEvent<HTMLDivElement>) => {
    const at = options.findIndex(o => o.id === value), n = options.length
    const to = e.key === 'ArrowRight' ? at + 1 : e.key === 'ArrowLeft' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : null
    if (to === null) return
    e.preventDefault()
    onChange(options[(to + n) % n].id)
    e.currentTarget.querySelectorAll('button')[(to + n) % n].focus()
  }
  return (
    <div role={tabs ? 'tablist' : 'group'} aria-label={ariaLabel} className={small ? 'seg sm' : 'seg'} onKeyDown={tabs ? keys : undefined}>
      {options.map(o => {
        const on = o.id === value
        return (
          <button key={o.id} type="button" className={['sg', o.icon && !o.label ? 'ico' : '', on ? 'on' : ''].filter(Boolean).join(' ')}
            {...(tabs ? { role: 'tab', id: `${tabs}-${o.id}`, 'aria-selected': on, 'aria-controls': `${tabs}-${o.id}-panel`, tabIndex: on ? 0 : -1 } : { 'aria-pressed': on })}
            data-label={o.label} aria-label={o.ariaLabel} title={o.label ? undefined : o.ariaLabel} onClick={() => onChange(o.id)}>
            {on && <motion.span className="sg-pill" layoutId={layoutId} {...pill} aria-hidden="true" />}
            <span className="sg-label">{o.icon}{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}

export function IconButton({ label, onClick, accent, children }: { label: string; onClick?: () => void; accent?: boolean; children: ReactNode }) {
  const m = useMotion()
  return <motion.button type="button" className={accent ? 'gb ic accent' : 'gb ic'} {...m.press} aria-label={label} onClick={onClick}>{children}</motion.button>
}
