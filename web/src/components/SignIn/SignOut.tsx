import { useState } from 'react'
import { useSource } from '../../data/DataProvider.tsx'
import { signOut } from '../../data/session.ts'
import './signin.css'

/** Signing out: what is waiting goes first. What can't be sent would be lost, so that is asked about. */
export function useSignOut() {
  const source = useSource()
  const [left, setLeft] = useState(0), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false)
  const go = async (anyway = false) => {
    if (busy) return
    setBusy(true); setFailed(false)
    const unsent = anyway ? 0 : await source.send!()
    if (unsent) setLeft(unsent)
    else if (!await signOut()) { setFailed(true); setLeft(0) }
    setBusy(false)
  }
  const note = left > 0 ? (
    <div className="so-ask" role="alertdialog" aria-label="Unsent changes">
      <p>{left === 1 ? '1 change can’t be sent. Signing out loses it.' : `${left} changes can’t be sent. Signing out loses them.`}</p>
      <button type="button" className="gb sbtn" autoFocus onClick={() => setLeft(0)}>Stay</button>
      <button type="button" className="gb sbtn danger" onClick={() => { setLeft(0); void go(true) }}>Sign out anyway</button>
    </div>
  ) : failed ? <p className="si-err so-err" role="alert">Can’t reach the server, so you’re still signed in.</p> : null
  return { go: () => void go(), busy, note }
}
