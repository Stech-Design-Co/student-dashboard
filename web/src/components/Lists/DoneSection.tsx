import { useEffect, useRef, type ReactNode } from 'react'
import { useUi } from '../../data/DataProvider.tsx'
import { ChevronDown } from '../icons.tsx'
import { Collapse } from './Collapse.tsx'
import { useListMotion } from './listMotion.ts'

/** What an empty list says, instead of an empty space. Blueprint says it in its own style (blueprint.css), Atrium leaves the space. */
export const None = ({ when, children }: { when: boolean; children: string }) => (useUi().ui.theme === 'liquid' && when ? <p className="t2 none-yet">{children}</p> : null)

interface Props { /** What dealt with is called here: an email is resolved, everything else done. */ word?: string; count: number; open: boolean; onToggle: () => void; children: ReactNode }

/**
 * Collapsed-by-default "Done · N" section at the bottom of a list. Hidden when empty; it folds in
 * and out on the list's reflow spring so the panel edge never jumps by the header's height.
 * The count pulses when a row lands in it, so a completion shows where it went.
 */
export function DoneSection({ word = 'Done', count, open, onToggle, children }: Props) {
  const { reflow } = useListMotion()
  const scope = useRef<HTMLSpanElement>(null)
  const prev = useRef(count)
  // Keep showing the last non-zero count while the section folds away.
  const shownCount = useRef(count)
  if (count > 0) shownCount.current = count

  useEffect(() => {
    const grew = count > prev.current; prev.current = count
    const el = scope.current
    if (!grew || !el) return
    // The browser's own animation: Motion can't blend a display-P3 accent.
    const a = el.animate([{}, { scale: '1.08', color: 'var(--accent)', offset: 0.35 }, {}], { duration: 300, easing: 'ease-out' })
    return () => a.cancel()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pulse only on a count change
  }, [count])

  return (
    // closeDelay: when the last row leaves, let it mostly close first. Folding the header at the
    // same time multiplies the two shrinks (fold height x shrinking content): ~14px frame steps.
    <Collapse open={count > 0} closeDelay={200} transition={reflow}>
      <button type="button" className="done-head" aria-expanded={open} onClick={onToggle}>
        <ChevronDown /><span className="h">{word} · <span className="dn" ref={scope}>{shownCount.current}</span></span>
      </button>
      <Collapse open={open && count > 0} className="done-body" transition={reflow}>
        <ul>{children}</ul>
      </Collapse>
    </Collapse>
  )
}
