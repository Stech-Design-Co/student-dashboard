import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'

const SHOW_MS = 20_000

/** did: "Deleted", or what else happened. undo puts it back as it was. */
export interface Undoable { did: string; id: string; title: string; /** After the title. */ more?: string; undo: () => void }

/** What just happened to an event, assignment or exam + Undo, bottom-left. A newer one restarts the timer and replaces it. The live region stays mounted so screen readers hear it. */
export function UndoToast({ what, onUndo, onDone }: { what: Undoable | null; onUndo: () => void; onDone: () => void }) {
  const [held, setHeld] = useState(false) // hover or focus inside pauses the timer; leaving restarts it
  // Clicking Undo unmounts the toast under the pointer, so pointerleave/blur never fire: reset per toast.
  useEffect(() => setHeld(false), [what])
  useEffect(() => {
    if (!what || held) return
    const t = setTimeout(onDone, SHOW_MS)
    return () => clearTimeout(t)
  }, [what, held]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="cal-toast-live" role="status" aria-live="polite">
      <AnimatePresence mode="wait">
        {what && (
          <motion.div key={`${what.did}${what.id}`} className="gl cal-toast" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
            <span className={what.more ? 'cal-toast-msg long' : 'cal-toast-msg'}>{what.did} “{what.title}”{what.more}</span>
            <button type="button" onClick={onUndo}>Undo</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
