import { motion } from 'motion/react'
import { useId, type ReactNode } from 'react'
import { useMotion, usePillMotion } from '../motion.ts'

export interface SegOption<T extends string> { id: T; label?: string; icon?: ReactNode; ariaLabel: string }
interface Props<T extends string> { options: SegOption<T>[]; value: T; onChange: (id: T) => void; small?: boolean; ariaLabel: string }

/** Segmented control: one glass pill slides to the selected option (liquid-glass style). */
export function Segmented<T extends string>({ options, value, onChange, small, ariaLabel }: Props<T>) {
  const layoutId = useId()
  const pill = usePillMotion('glide', 'x')
  return (
    <div role="group" aria-label={ariaLabel} className={small ? 'seg sm' : 'seg'}>
      {options.map(o => {
        const on = o.id === value
        return (
          <button key={o.id} type="button" className={['sg', o.icon && !o.label ? 'ico' : '', on ? 'on' : ''].filter(Boolean).join(' ')}
            data-label={o.label} aria-pressed={on} aria-label={o.ariaLabel} title={o.label ? undefined : o.ariaLabel} onClick={() => onChange(o.id)}>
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
