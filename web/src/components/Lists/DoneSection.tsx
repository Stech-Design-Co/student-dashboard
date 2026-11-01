import { AnimatePresence, motion } from 'motion/react'
import type { ReactNode } from 'react'
import { ChevronDown } from '../icons.tsx'
import { useMotion } from '../../motion.ts'

interface Props { count: number; open: boolean; onToggle: () => void; children: ReactNode }

/** Collapsed-by-default "Done · N" section at the bottom of a list. Hidden when empty. */
export function DoneSection({ count, open, onToggle, children }: Props) {
  const m = useMotion()
  if (count === 0) return null
  return (
    <>
      <button type="button" className="done-head" aria-expanded={open} onClick={onToggle}>
        <ChevronDown /><span className="h">Done · {count}</span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div className="done-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={m.expand}>
            <ul>{children}</ul>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
