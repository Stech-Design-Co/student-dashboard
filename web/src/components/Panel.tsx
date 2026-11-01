import type { ReactNode } from 'react'

interface Props { title?: string; right?: ReactNode; grow?: boolean; className?: string; children: ReactNode }

/** Glass panel: section.gl.panel with an optional small uppercase heading and a right-hand slot. */
export function Panel({ title, right, grow, className, children }: Props) {
  const cls = ['gl', 'panel', grow ? 'grow' : '', className ?? ''].filter(Boolean).join(' ')
  return (
    <section className={cls}>
      {(title || right) && (
        <div className="panel-head">
          {title ? <h2 className="h">{title}</h2> : <span />}
          {right}
        </div>
      )}
      {children}
    </section>
  )
}
