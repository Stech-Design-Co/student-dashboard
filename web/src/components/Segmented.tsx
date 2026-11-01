import type { ReactNode } from 'react'

export interface SegOption<T extends string> { id: T; label?: string; icon?: ReactNode; ariaLabel: string }
interface Props<T extends string> { options: SegOption<T>[]; value: T; onChange: (id: T) => void; small?: boolean; ariaLabel: string }

/** The wireframe's .seg/.sg control; text or icon-only buttons with aria-pressed. */
export function Segmented<T extends string>({ options, value, onChange, small, ariaLabel }: Props<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className={small ? 'seg sm' : 'seg'}>
      {options.map(o => (
        <button key={o.id} type="button" className={['sg', o.icon && !o.label ? 'ico' : '', o.id === value ? 'on' : ''].filter(Boolean).join(' ')}
          aria-pressed={o.id === value} aria-label={o.ariaLabel} title={o.label ? undefined : o.ariaLabel} onClick={() => onChange(o.id)}>
          {o.icon}{o.label}
        </button>
      ))}
    </div>
  )
}

export function IconButton({ label, onClick, children }: { label: string; onClick?: () => void; children: ReactNode }) {
  return <button type="button" className="gb ic" aria-label={label} onClick={onClick}>{children}</button>
}
