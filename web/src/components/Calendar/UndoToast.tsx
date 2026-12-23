import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import type { CalendarEvent } from '../../data/types.ts'

const SHOW_MS = 20_000

/** `event` is as it was before. */
export interface Undoable { did: 'deleted' | 'moved'; event: CalendarEvent }

/** What just happened to an event + Undo, bottom-left. A newer one restarts the timer and replaces it. The live region stays mounted so screen readers hear it. */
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
          <motion.div key={`${what.did}${what.event.id}`} className="gl cal-toast" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
            onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
            <span className="cal-toast-msg">{what.did === 'deleted' ? 'Deleted' : 'Changed the time of'} “{what.event.title}”</span>
            <button type="button" onClick={onUndo}>Undo</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
