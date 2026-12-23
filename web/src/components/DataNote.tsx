import { useEffect, useRef, useState } from 'react'
import { useNow, useSnapshot, useSource } from '../data/DataProvider.tsx'
import { describe, plainWhy } from '../data/refused.ts'
import type { Refused } from '../data/source.ts'
import './notices.css'

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
/** "5 minutes ago (9:14 PM)", "3 days ago (Sat, Dec 19, 9:14 PM)" */
function age(iso: string, now: Date): string {
  const d = new Date(iso), min = Math.max(0, Math.round((now.getTime() - d.getTime()) / 60_000))
  const ago = min < 1 ? 'just now' : min < 60 ? `${plural(min, 'minute')} ago` : min < 1440 ? `${plural(Math.round(min / 60), 'hour')} ago` : `${plural(Math.round(min / 1440), 'day')} ago`
  const time: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit' }
  const at = d.toDateString() === now.toDateString() ? d.toLocaleTimeString(undefined, time) : d.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...time })
  return `${ago} (${at})`
}

/** Says when the data isn't current, and where refused changes went. Shows nothing when all is well. */
export function DataNote() {
  const source = useSource(), now = useNow()
  const [open, setOpen] = useState(false)
  const { offline } = source, refused = source.refused()
  if (!offline && !refused.length && !open) return null
  return (
    <div className="data-note">
      {offline && (
        <p role="status">
          {offline.since
            ? <><b>Offline.</b> This is your data from {age(offline.since, now)}.</>
            : <><b>Offline.</b> This is sample data: yours was never loaded on this device.</>}
          {' '}Changes are saved here and sent later.
        </p>
      )}
      {refused.length > 0 && (
        <p role="status">{plural(refused.length, 'change')} not accepted. <button type="button" className="data-note-link" aria-haspopup="dialog" onClick={() => setOpen(true)}>Review</button></p>
      )}
      {open && <RefusedDialog list={refused} onClose={() => setOpen(false)} />}
    </div>
  )
}

function RefusedDialog({ list, onClose }: { list: Refused[]; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [said, setSaid] = useState('')
  useEffect(() => { ref.current?.showModal() }, [])
  return (
    <dialog ref={ref} className="gl cal-float rf" aria-label="Changes not accepted" onClose={onClose}
      onMouseDown={e => { if (e.target === e.currentTarget) ref.current?.close() }}>
      <div className="rf-in">
        <div className="rf-head"><h2>Changes not accepted</h2><button type="button" className="gb cp-btn" onClick={() => ref.current?.close()}>Close</button></div>
        <p className="rf-lead">{list.length ? 'The server refused these, so they aren’t on your dashboard. They’re kept here until you decide.' : 'Nothing left to review.'}</p>
        <ul>{list.map(m => <RefusedRow key={m.mid} m={m} say={setSaid} />)}</ul>
        <p className="rf-said" role="status">{said}</p>
      </div>
    </dialog>
  )
}

function RefusedRow({ m, say }: { m: Refused; say: (s: string) => void }) {
  const source = useSource(), snapshot = useSnapshot()
  const [asking, setAsking] = useState(false)
  const what = describe(m, snapshot)
  const again = async () => {
    say('Sending…')
    await source.retry(m.mid)
    say(source.refused().some(r => r.mid === m.mid) ? `Still not accepted: ${what}` : source.pending().some(p => p.mid === m.mid) ? 'The server can’t be reached. It will be sent later.' : `Accepted: ${what}`)
  }
  return (
    <li>
      <p className="rf-what">{what}</p>
      <p className="rf-why" title={m.why.join('\n') || undefined}>{plainWhy(m.why)} <span>{new Date(m.at).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></p>
      <div className="rf-do">
        {asking ? (
          <>
            <span>Discard this change for good?</span>
            <button type="button" className="gb cp-btn" autoFocus onClick={() => setAsking(false)}>Keep</button>
            <button type="button" className="gb cp-btn danger" onClick={() => { source.discard(m.mid); say('Discarded.') }}>Discard</button>
          </>
        ) : (
          <>
            <button type="button" className="gb cp-btn" onClick={() => void again()}>Try again</button>
            <button type="button" className="gb cp-btn" onClick={() => setAsking(true)}>Discard</button>
          </>
        )}
      </div>
    </li>
  )
}
