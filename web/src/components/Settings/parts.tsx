/* What Security's tabs are built from: its rows and forms, and what the server says about your account. */
import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { confirmWithPasskey, request, type Answer, type Failed } from '../../data/session.ts'
import { Act } from '../Actions.tsx'
import { Field, useForm } from '../SignIn/Field.tsx'
import './parts.css'

/* api/README.md, "Signing in". Every change answers with all of it again. */
export interface Used { name: string; made: string; used: string | null }
export interface Device extends Used { id: number | string; days: number | null; current: boolean }
export interface Passkey extends Used { id: string }
/** read, emails: what an agent may see. */
export interface Key extends Used { id: number | string; may: 'agent' | 'usage' | 'import'; read?: boolean; emails?: boolean }
export interface Account { username: string; email: string | null; emailWaiting: string | null; days: number | null; devices: Device[]; passkeys: Passkey[]; keys: Key[] }
export type Keep = (a: Account) => void

/** "just now", "5 min ago", "yesterday", then the date. */
export function when(iso: string): string {
  const d = new Date(iso), min = Math.round((Date.now() - d.getTime()) / 60_000), day = (x: Date) => x.toDateString()
  if (min < 2) return 'just now'
  if (min < 60) return `${min} min ago`
  if (day(d) === day(new Date())) return `${Math.round(min / 60)} h ago`
  if (day(d) === day(new Date(Date.now() - 86_400_000))) return 'yesterday'
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
export const used = (iso: string | null) => (iso ? `used ${when(iso)}` : 'not used yet')
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const REPO = 'https://github.com/Stech-Design-Co/student-dashboard'
/** The docs website, made from docs/. */
export const DOCS = 'https://stech-design-co.github.io/student-dashboard/'
/** The guide for connecting an agent. This dashboard's address goes along, after the #, which browsers send to no server; a key never does. */
export const connectGuide = () => `${DOCS}connect.html#address=${encodeURIComponent(location.origin)}`
/** Opens in a new tab. */
export const Out = ({ href, className = 'gb sbtn', children }: { href: string; className?: string; children: ReactNode }) => <a className={className} href={href} target="_blank" rel="noreferrer">{children}</a>

/** A row: what it is, and what you can do with it. */
export function Row({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="sig-row">
      <div className="sig-text"><div className="sig-title">{title}</div>{sub && <div className="sig-sub">{sub}</div>}</div>
      {children && <div className="sig-do">{children}</div>}
    </div>
  )
}
/** A change with no form of its own: says what went wrong, under the thing it was about. */
export function useAct<T = Account>(keep: (a: T) => void) {
  const [error, setError] = useState('')
  const act = async (method: string, path: string, body?: unknown) => {
    setError('')
    const got = await request<T>(method, path, body)
    if (got.ok) flushSync(() => keep(got.data)) // drawn before the caller looks for where the focus goes
    else setError(got.text)
    return got.ok
  }
  return { act, error: error && <p className="si-err" role="alert">{error}</p> }
}

/** A form that opens under its row. proof: it is a change that takes your password, or a passkey you have; then it asks for that itself, last. */
export function Form({ name, submit, onSend, onDone, extra, proof, children }: {
  name: string; submit: string; onSend: (v: Record<string, string>) => Promise<Failed | void | 'stay'>; onDone: () => void; extra?: ReactNode; proof?: { passkey: boolean; username: string }; children: (error: (field: string) => string | undefined) => ReactNode
}) {
  const f = useForm(async v => { const bad = await onSend(v); if (bad === 'stay') return; if (bad) return bad; onDone() })
  const [typed, setTyped] = useState(false), byPasskey = !!proof?.passkey && !typed
  return (
    <form ref={f.form} className="sig-form" aria-label={name} onSubmit={f.onSubmit} noValidate
      // Esc closes this form, not Settings.
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); onDone() } }}>
      {children(f.error)}
      {proof && !byPasskey && <><input type="text" name="username" autoComplete="username" value={proof.username} readOnly hidden /><Current error={f.error} autoFocus={typed} /></>}
      {f.failed && !f.failed.field && <p className="si-err" role="alert">{f.failed.text}</p>}
      <div className="sig-foot">
        {(extra || proof?.passkey) && <div className="sig-extra">{proof?.passkey && <Act label={typed ? 'use passkey' : 'use password'} onClick={() => { f.setFailed(null); setTyped(t => !t) }} />}{extra}</div>}
        <button type="button" className="gb sbtn" onClick={onDone}>Cancel</button>
        <button type="submit" className="gb sbtn accent" aria-disabled={f.busy}>{byPasskey ? `${submit} with passkey` : submit}</button>
      </div>
    </form>
  )
}

export const need = (field: string, text: string): Failed => ({ ok: false, status: 422, field, text })
/** What a change the server takes either for is sent with. */
export type Proof = { password: string } | { passkey: object }
/** The password typed, or your passkey's answer: a form that has one shows no password field until you ask for it.
 *  'stay': you closed the system's dialog, and nothing is wrong. */
export async function prove(v: Record<string, string>, passkey: boolean): Promise<Answer<Proof> | 'stay'> {
  if (!passkey || v.password !== undefined) return v.password ? { ok: true, data: { password: v.password } } : need('password', 'Enter your current password.')
  const got = await confirmWithPasskey()
  return !got ? 'stay' : got.ok ? { ok: true, data: { passkey: got.data } } : got
}
/** The server's answer to a form: keeps it, or names the field it was about. A refused passkey is about none. */
export function took<T = Account>(got: Answer<T>, keep: (a: T) => void, by?: Proof): Failed | void {
  if (got.ok) return keep(got.data)
  return got.status === 403 && !(by && 'passkey' in by) ? { ...got, field: 'password', text: 'That is not your current password.' } : got
}
/** The password again. */
export const Current = ({ error, autoFocus }: { error: (f: string) => string | undefined; autoFocus?: boolean }) =>
  <Field label="Current password" name="password" password autoComplete="current-password" autoFocus={autoFocus} error={error('password')} />

/** Takes something away with the password typed in the form it stands in. */
export function RemoveHere({ label, send, done }: { label: string; send: (v: Record<string, string>) => Promise<Failed | void | 'stay'>; done: () => void }) {
  const [error, setError] = useState('')
  const sending = useRef(false)
  return (
    <span className="sig-remove">
      {error && <span className="si-err" role="alert">{error}</span>}
      <button type="button" className="gb sbtn danger" onClick={async e => {
        if (sending.current) return
        sending.current = true; setError('')
        const bad = await send(Object.fromEntries(new FormData(e.currentTarget.form!)) as Record<string, string>)
        sending.current = false
        if (bad === 'stay') return
        if (bad) setError(bad.text); else done()
      }}>{label}</button>
    </span>
  )
}

/** Puts text on the clipboard, and says how that went. */
export function useCopy() {
  const [said, setSaid] = useState('')
  const copy = async (text: string) => {
    // A page over plain http, other than this computer's, has no clipboard.
    try { await navigator.clipboard.writeText(text); setSaid('Copied.') } catch { setSaid('Couldn’t copy. Select it and copy it yourself.') }
  }
  return { said, copy }
}
