import { useCallback, useEffect, useRef, useState } from 'react'
import type { Status } from '../../data/types.ts'

/** How long a click on a name or a block waits for a second one. A box or tag ticks at once. */
export const TWICE_MS = 250
/** Set while such a click ticks: that row stays a little longer, so a slow second click (Windows allows 500 ms) still finds it. */
let byName = false

/** What still waits, clicks before the ticks they cause. A page that is hidden or closed can't wait: it does it all at once, or it would be lost.
 *  Hidden counts too: a phone often closes a page without saying so. */
const clicks = new Set<() => void>(), ticks = new Set<() => void>()
const now = () => { for (const go of [...clicks]) go(); for (const go of [...ticks]) go() }
addEventListener('pagehide', now)
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') now() })

/** One click and two on the same thing: the first waits, so a double click never does what one click does. Give click the event's detail. */
export function useTwice(once: () => void, twice: () => void) {
  const wait = useRef<{ t: number; go: () => void } | null>(null)
  const stop = () => { if (wait.current) { clearTimeout(wait.current.t); clicks.delete(wait.current.go); wait.current = null } }
  useEffect(() => stop, []) // eslint-disable-line react-hooks/exhaustive-deps
  return {
    click: (n: number) => {
      if (n > 1) return
      stop()
      const go = () => { stop(); byName = true; once(); byName = false }
      wait.current = { t: window.setTimeout(go, TWICE_MS), go }; clicks.add(go)
    },
    dblclick: () => {
      if (wait.current) stop(); else once() // a slow second click: take the first one back
      twice()
    },
  }
}

/** How long a toggled row shows its new state in place before it moves lists (ms). */
export const HOLD_MS = 160
const NAME_HOLD_MS = 270

/**
 * Completion confirmation. A click flips the row's visual status at once and holds it there
 * for HOLD_MS; only then is the mutation dispatched, so the row leaves its list already showing
 * the new state. A second click during the hold cancels it (nothing is dispatched). Each row
 * holds independently, so rapid clicks across rows each dispatch exactly once. Pending holds
 * are flushed on unmount, and when the page is hidden or closed, so no click is lost. The current status is read from `items` as of the
 * latest render, never from the caller's closure: a row that is animating out still holds the
 * handlers of the render it left in, and a stale status there would dispatch the same change twice.
 */
export function useHold(items: readonly { id: string; status: Status }[], commit: (id: string, status: Status) => void) {
  const [pending, setPending] = useState<Record<string, Status>>({})
  const timers = useRef(new Map<string, { t: ReturnType<typeof setTimeout>; status: Status }>())
  const commitRef = useRef(commit)
  commitRef.current = commit
  const statusRef = useRef(new Map<string, Status>())
  statusRef.current = new Map(items.map(x => [x.id, x.status]))

  useEffect(() => {
    const map = timers.current
    const flush = () => { const held = [...map]; map.clear(); for (const [id, h] of held) { clearTimeout(h.t); commitRef.current(id, h.status) } }
    const go = () => { if (map.size) { flush(); setPending({}) } }
    ticks.add(go)
    return () => { ticks.delete(go); flush() }
  }, [])

  const toggle = useCallback((id: string) => {
    const current = statusRef.current.get(id); if (!current) return
    const map = timers.current
    const held = map.get(id)
    if (held) {
      clearTimeout(held.t); map.delete(id)
      setPending(p => { const { [id]: _x, ...rest } = p; void _x; return rest })
      return
    }
    const status: Status = current === 'todo' ? 'completed' : 'todo'
    const t = setTimeout(() => {
      map.delete(id)
      // Dispatch and clear in one batch: the list change and the end of the hold land in the same render.
      commitRef.current(id, status)
      setPending(p => { const { [id]: _x, ...rest } = p; void _x; return rest })
    }, byName ? NAME_HOLD_MS : HOLD_MS)
    map.set(id, { t, status })
    setPending(p => ({ ...p, [id]: status }))
  }, [])

  /** The status a row should look like right now. */
  const shown = (id: string, status: Status): Status => pending[id] ?? status
  return { toggle, shown }
}
