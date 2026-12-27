import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useSource } from '../../data/DataProvider.tsx'
import { signOut } from '../../data/session.ts'
import './signin.css'

/** Signing out: what is waiting goes first. What can't be sent would be lost, so that is asked about. */
export function useSignOut() {
  const source = useSource()
  const [left, setLeft] = useState(0), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false)
  /** What asked to sign out: the focus goes back there when the question closes. */
  const from = useRef<HTMLElement | null>(null)
  const stay = () => { flushSync(() => setLeft(0)); from.current?.focus() }
  const go = async (anyway = false) => {
    if (busy) return
    setBusy(true); setFailed(false)
    const unsent = anyway ? 0 : await source.send!()
    if (unsent) setLeft(unsent)
    else if (!await signOut()) { setFailed(true); setLeft(0) }
    setBusy(false)
  }
  const note = left > 0 ? (
    <div className="so-ask" role="alertdialog" aria-label="Unsent changes"
      // Esc is Stay, and closes the question only: not the menu or Settings.
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); stay() } }}>
      <p>{left === 1 ? '1 change can’t be sent. Signing out loses it.' : `${left} changes can’t be sent. Signing out loses them.`}</p>
      <button type="button" className="gb sbtn" autoFocus onClick={stay}>Stay</button>
      <button type="button" className="gb sbtn danger" onClick={() => { stay(); void go(true) }}>Sign out anyway</button>
    </div>
  ) : failed ? <p className="si-err so-err" role="alert">Can’t reach the server, so you’re still signed in.</p> : null
  return { go: () => { from.current = document.activeElement as HTMLElement; void go() }, busy, note }
}
