import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { cancelled, getSession, makePasskey, passkeysWork, request, type Answer, type Failed, type Session } from '../../data/session.ts'
import { SelectField } from '../Fields/SelectField.tsx'
import { Pencil } from '../icons.tsx'
import { Segmented } from '../Segmented.tsx'
import { Field, useForm } from '../SignIn/Field.tsx'
import { useSignOut } from '../SignIn/SignOut.tsx'

/* What the server says about your account (api/README.md, "Signing in"). Every change answers with all of it again. */
interface Used { name: string; made: string; used: string | null }
interface Device extends Used { id: number | string; days: number | null; current: boolean }
interface Passkey extends Used { id: string }
interface Key extends Used { id: number | string; may: 'usage' | 'import' }
interface Account { username: string; email: string | null; emailWaiting: string | null; days: number | null; devices: Device[]; passkeys: Passkey[]; keys: Key[] }
type Keep = (a: Account) => void

const DAYS = [7, 30, 90, null]
const daysText = (d: number | null) => (d ? `${d} days` : 'No limit')
const CAN = { usage: 'Can only send Claude usage.', import: 'Can send your data in. It can’t read anything.' }

/** "just now", "5 min ago", "yesterday", then the date. */
function ago(iso: string | null): string {
  if (!iso) return 'not used yet'
  const d = new Date(iso), min = Math.round((Date.now() - d.getTime()) / 60_000), day = (x: Date) => x.toDateString()
  if (min < 2) return 'used just now'
  if (min < 60) return `used ${min} min ago`
  if (day(d) === day(new Date())) return `used ${Math.round(min / 60)} h ago`
  if (day(d) === day(new Date(Date.now() - 86_400_000))) return 'used yesterday'
  return `used ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function SignInSection() {
  const [account, setAccount] = useState<Account | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    setFailed('')
    const [a, s] = await Promise.all([request<Account>('GET', '/account'), getSession().catch(() => null)])
    if (a.ok && s) { setAccount(a.data); setSession(s) }
    else setFailed(a.ok ? 'Can’t reach the server.' : a.text)
  }, [])
  useEffect(() => { void load() }, [load])
  if (failed) return (
    <div className="pop-section sig">
      <p className="si-err" role="alert">{failed}</p>
      <button type="button" className="gb sbtn" onClick={() => void load()}>Try again</button>
    </div>
  )
  if (!account || !session) return <p className="set-note sig" role="status">Loading</p>
  return (
    <div className="sig">
      <SigningIn account={account} session={session} keep={setAccount} />
      <Devices account={account} keep={setAccount} />
      <Keys account={account} keep={setAccount} />
    </div>
  )
}

/** A row: what it is, and what you can do with it. */
function Row({ title, sub, children }: { title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="sig-row">
      <div className="sig-text"><div className="sig-title">{title}</div>{sub && <div className="sig-sub">{sub}</div>}</div>
      {children && <div className="sig-do">{children}</div>}
    </div>
  )
}
const Act = ({ label, name, onClick, expanded }: { label: string; name?: string; onClick: () => void; expanded?: boolean }) => (
  <button type="button" className="sig-act" aria-label={name} aria-expanded={expanded} onClick={onClick}>{label}</button>
)

/** For a button that may take its own row away: afterwards the focus is on the next row, or on the section's heading. */
function landing(from: HTMLElement) {
  const section = from.closest('.pop-section')!, rows = [...section.querySelectorAll('.sig-row')], row = from.closest('.sig-row')
  const next = row ? rows.slice(rows.indexOf(row) + 1) : []
  return () => {
    if (from.isConnected || document.activeElement !== document.body) return
    (next.find(r => r.isConnected)?.querySelector('button') ?? section.querySelector('h3'))?.focus()
  }
}

/** Takes something away, so it asks once, by a second press. */
function Twice({ label, name, onGo }: { label: string; name?: string; onGo: () => unknown }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 4000); return () => clearTimeout(t) }, [armed])
  const full = name ?? label, again = `Click again to ${full.charAt(0).toLowerCase()}${full.slice(1)}`
  const press = async (button: HTMLElement) => {
    if (!armed) return setArmed(true)
    setArmed(false)
    const land = landing(button)
    await onGo()
    land()
  }
  return (<>
    <button type="button" className={armed ? 'sig-act danger' : 'sig-act'} aria-label={armed ? again : name} onClick={e => void press(e.currentTarget)}>
      {armed ? 'click again' : label}
    </button>
    <span className="sig-said" role="status">{armed && again}</span>
  </>)
}

/** A change with no form of its own: says what went wrong, under the thing it was about. */
function useAct(keep: Keep) {
  const [error, setError] = useState('')
  const act = async (method: string, path: string, body?: unknown) => {
    setError('')
    const got = await request<Account>(method, path, body)
    if (got.ok) flushSync(() => keep(got.data)) // drawn before the caller looks for where the focus goes
    else setError(got.text)
    return got.ok
  }
  return { act, error: error && <p className="si-err" role="alert">{error}</p> }
}

/** A form that opens under its row. */
function Form({ name, submit, onSend, onDone, extra, children }: {
  name: string; submit: string; onSend: (v: Record<string, string>) => Promise<Failed | void | 'stay'>; onDone: () => void; extra?: ReactNode; children: (error: (field: string) => string | undefined) => ReactNode
}) {
  const f = useForm(async v => { const bad = await onSend(v); if (bad === 'stay') return; if (bad) return bad; onDone() })
  return (
    <form ref={f.form} className="sig-form" aria-label={name} onSubmit={f.onSubmit} noValidate
      // Esc closes this form, not Settings.
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); onDone() } }}>
      {children(f.error)}
      {f.failed && !f.failed.field && <p className="si-err" role="alert">{f.failed.text}</p>}
      <div className="sig-foot">
        {extra}
        <button type="button" className="gb sbtn" onClick={onDone}>Cancel</button>
        <button type="submit" className="gb sbtn accent" aria-disabled={f.busy}>{submit}</button>
      </div>
    </form>
  )
}

const need = (field: string, text: string): Failed => ({ ok: false, status: 422, field, text })
/** The server's answer to a form: keeps the account, or names the field it was about. */
function took(got: Answer<Account>, keep: Keep): Failed | void {
  if (got.ok) return keep(got.data)
  return got.status === 403 ? { ...got, field: 'password', text: 'That is not your current password.' } : got
}
const Current = ({ error, autoFocus }: { error: (f: string) => string | undefined; autoFocus?: boolean }) =>
  <Field label="Current password" name="password" password autoComplete="current-password" autoFocus={autoFocus} error={error('password')} />

function SigningIn({ account, session, keep }: { account: Account; session: Session; keep: Keep }) {
  const [open, setOpen] = useState<'password' | 'passkey' | 'email' | null>(null)
  const [said, setSaid] = useState('')
  const show = (what: typeof open) => { setSaid(''); setOpen(o => (o === what ? null : what)) }
  const section = useRef<HTMLDivElement>(null)
  /** Closes the form and goes back to the button that opened it. */
  const done = () => {
    const opener = section.current?.querySelector<HTMLElement>('.sig-act[aria-expanded="true"]')
    setOpen(null)
    opener?.focus()
  }
  const passkeys = useAct(keep)
  const can = passkeysWork(session.url)
  const here = account.devices.find(d => d.current)?.name ?? ''

  const password = async (v: Record<string, string>) => {
    if (!v.password) return need('password', 'Enter your current password.')
    if (v.newPassword.length < 12 || v.newPassword.length > 256) return need('newPassword', 'Use 12 to 256 characters.')
    const bad = took(await request<Account>('PUT', '/account/password', { password: v.password, newPassword: v.newPassword }), keep)
    // The server's reason about a password that can't be used is about the new one.
    if (bad) return bad.status === 422 ? { ...bad, field: 'newPassword' } : bad
    setSaid('Password changed. Other devices are signed out.')
  }
  const addPasskey = async (v: Record<string, string>) => {
    if (!v.password) return need('password', 'Enter your current password.')
    if (!v.name.trim()) return need('name', 'Give it a name.')
    const ask = await request<{ id: string; options: object }>('POST', '/passkeys/new', { password: v.password })
    if (!ask.ok) return ask.status === 403 ? { ...ask, field: 'password', text: 'That is not your current password.' } : ask
    let credential
    try { credential = await makePasskey(ask.data.options) } catch (e) {
      if (cancelled(e)) return 'stay' as const
      return { ok: false as const, status: 0, text: e instanceof DOMException && e.name === 'InvalidStateError' ? 'This device already has a passkey here.' : 'The passkey couldn’t be made.' }
    }
    return took(await request<Account>('POST', '/passkeys', { id: ask.data.id, credential, name: v.name.trim() }), keep)
  }
  const email = async (v: Record<string, string>, address: string | null) => {
    if (!v.password) return need('password', 'Enter your current password.')
    if (address === '') return need('email', 'Enter an address.')
    return took(await request<Account>('PUT', '/account/email', { password: v.password, email: address }), keep)
  }
  const user = <input type="text" name="username" autoComplete="username" value={account.username} readOnly hidden />

  return (
    <div className="pop-section" ref={section}>
      <h3 className="h" tabIndex={-1}>Signing in</h3>
      <Row title="Password" sub="Changing it signs out every other device">
        <Act label="change" name="Change password" expanded={open === 'password'} onClick={() => show('password')} />
      </Row>
      {open === 'password' && (
        <Form name="Change password" submit="Save" onSend={password} onDone={done}>{error => <>
          {user}
          <Current error={error} autoFocus />
          <Field label="New password" name="newPassword" password autoComplete="new-password" hint="At least 12 characters." error={error('newPassword')} />
        </>}</Form>
      )}
      {said && <p className="set-note" role="status">{said}</p>}
      <Row title="Passkeys" sub={!account.passkeys.length && (can ? 'Sign in with your face, finger or PIN' : new URL(session.url).origin === location.origin ? 'This browser has no passkeys' : `Passkeys only work at ${session.url}`)}>
        {can && <Act label="add" name="Add a passkey" expanded={open === 'passkey'} onClick={() => show('passkey')} />}
      </Row>
      {account.passkeys.map(k => (
        <Row key={k.id} title={k.name} sub={cap(ago(k.used))}>
          <Twice label="remove" name={`Remove passkey ${k.name}`} onGo={() => passkeys.act('DELETE', `/passkeys/${encodeURIComponent(k.id)}`)} />
        </Row>
      ))}
      {passkeys.error}
      {open === 'passkey' && (
        <Form name="Add a passkey" submit="Add passkey" onSend={addPasskey} onDone={done}>{error => <>
          {user}
          <Field label="Name for this passkey" name="name" autoCapitalize="sentences" maxLength={60} defaultValue={here} error={error('name')} />
          <Current error={error} autoFocus />
        </>}</Form>
      )}
      {session.email && <>
        <Row title="Email" sub={account.emailWaiting ? `Open the link sent to ${account.emailWaiting}` : account.email ?? 'For reset links'}>
          <Act label={account.email || account.emailWaiting ? 'change' : 'add'} name={account.email || account.emailWaiting ? 'Change email' : 'Add email'} expanded={open === 'email'} onClick={() => show('email')} />
        </Row>
        {open === 'email' && (
          <Form name="Email" submit="Save" onSend={v => email(v, v.email.trim())} onDone={done}
            extra={(account.email || account.emailWaiting) && <RemoveEmail send={v => email(v, null)} done={done} />}>{error => <>
            {user}
            <Field label="Email" name="email" autoComplete="email" inputMode="email" autoFocus defaultValue={account.emailWaiting ?? account.email ?? ''} error={error('email')} />
            <Current error={error} />
          </>}</Form>
        )}
      </>}
    </div>
  )
}

/** Takes the address away, with the password typed in the form it stands in. */
function RemoveEmail({ send, done }: { send: (v: Record<string, string>) => Promise<Failed | void>; done: () => void }) {
  const [error, setError] = useState('')
  return (
    <span className="sig-remove">
      {error && <span className="si-err" role="alert">{error}</span>}
      <button type="button" className="gb sbtn danger" onClick={async e => {
        const bad = await send(Object.fromEntries(new FormData(e.currentTarget.form!)) as Record<string, string>)
        if (bad) setError(bad.text); else done()
      }}>Remove email</button>
    </span>
  )
}

function Devices({ account, keep }: { account: Account; keep: Keep }) {
  const { act, error } = useAct(keep), out = useSignOut()
  const [naming, setNaming] = useState<Device['id'] | null>(null)
  const change = (d: Device, patch: Partial<Pick<Device, 'name' | 'days'>>) => void act('PATCH', `/devices/${d.id}`, patch)
  const rename = (d: Device, value: string) => {
    setNaming(null)
    const name = value.trim()
    if (name && name !== d.name) change(d, { name })
  }
  /** Enter or Esc on the name: back to its pencil. Leaving it any other way has already put the focus somewhere. */
  const leave = (input: HTMLInputElement) => {
    const title = input.parentElement!
    flushSync(() => input.blur())
    title.querySelector<HTMLElement>('.sig-pen')?.focus()
  }
  // This one first, then the one used last.
  const devices = [...account.devices].sort((a, b) => Number(b.current) - Number(a.current) || (b.used ?? '').localeCompare(a.used ?? ''))
  return (
    <div className="pop-section">
      <h3 className="h" tabIndex={-1}>Devices</h3>
      <div className="sig-row">
        <div className="sig-text"><div className="sig-title">Sign new devices out when unused for</div></div>
        <Segmented small ariaLabel="Sign new devices out when unused for" value={String(account.days)} onChange={v => void act('PATCH', '/account', { days: v === 'null' ? null : Number(v) })}
          options={DAYS.map(d => ({ id: String(d), label: d === 7 || d === 30 ? String(d) : daysText(d), ariaLabel: daysText(d) }))} />
      </div>
      <p className="set-note">The days count from the last use. With no limit, a lost device stays signed in until you remove it.</p>
      {devices.map(d => (
        <Row key={d.id}
          title={naming === d.id
            ? <input className="gi sig-name" aria-label={`New name for ${d.name}`} defaultValue={d.name} maxLength={60} autoComplete="off" spellCheck={false} autoFocus onFocus={e => e.currentTarget.select()}
                onBlur={e => rename(d, e.currentTarget.value)}
                onKeyDown={e => {
                  // preventDefault: the Enter must not go on to press the pencil.
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); leave(e.currentTarget) }
                  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); e.currentTarget.value = d.name; leave(e.currentTarget) }
                }} />
            : <><span>{d.name}</span><button type="button" className="sig-pen" aria-label={`Rename ${d.name}`} title="Rename" onClick={() => setNaming(d.id)}><Pencil /></button>{d.current && <span className="sig-this">this one</span>}</>}
          sub={d.current ? 'Active now' : cap(ago(d.used))}>
          <SelectField label={`Sign ${d.name} out when unused for`} value={String(d.days)} onChange={v => change(d, { days: v === 'null' ? null : Number(v) })}
            options={[...(DAYS.includes(d.days) ? DAYS : [d.days, ...DAYS])].map(n => ({ value: String(n), label: daysText(n) }))} />
          <Twice label="sign out" name={`Sign out ${d.name}`} onGo={() => (d.current ? out.go() : act('DELETE', `/devices/${d.id}`))} />
        </Row>
      ))}
      {out.note}
      {error}
      {devices.length > 1 && <div className="sig-end"><Twice label="sign out all others" onGo={() => act('DELETE', '/devices')} /></div>}
    </div>
  )
}

function Keys({ account, keep }: { account: Account; keep: Keep }) {
  const { act, error } = useAct(keep)
  const [open, setOpen] = useState(false)
  const [may, setMay] = useState<Key['may']>('usage')
  /** The key just made: the only time it can be seen. */
  const [made, setMade] = useState<string | null>(null)
  const [copied, setCopied] = useState('')
  const section = useRef<HTMLDivElement>(null)
  /** Draws the change, then puts the focus on the first of these. */
  const then = (change: () => void, find: string) => { flushSync(change); section.current?.querySelector<HTMLElement>(find)?.focus() }
  const create = async (v: Record<string, string>) => {
    if (!v.name.trim()) return need('name', 'Give it a name.')
    if (!v.password) return need('password', 'Enter your current password.')
    const got = await request<Account & { key: string }>('POST', '/keys', { password: v.password, name: v.name.trim(), may })
    if (got.ok) { setMade(got.data.key); setCopied('') }
    return took(got, keep)
  }
  const copy = () => navigator.clipboard.writeText(made!).then(() => setCopied('Copied.'), () => setCopied('Couldn’t copy. Select it and copy it yourself.'))
  return (
    <div className="pop-section" ref={section}>
      <h3 className="h" tabIndex={-1}>Keys for scripts and agents</h3>
      {!account.keys.length && <p className="set-note">No keys yet.</p>}
      {account.keys.map(k => (
        <Row key={k.id} title={k.name} sub={`${CAN[k.may]} ${cap(ago(k.used))}`}>
          <Twice label="remove" name={`Remove key ${k.name}`} onGo={() => act('DELETE', `/keys/${k.id}`)} />
        </Row>
      ))}
      {error}
      {made && (
        <div className="sig-made" role="status">
          <p>Copy your new key now. It won’t be shown again.</p>
          <input className="gi sig-key" aria-label="Your new key" readOnly value={made} onFocus={e => e.currentTarget.select()} />
          <div className="sig-foot">
            {copied && <span className="sig-sub">{copied}</span>}
            <button type="button" className="gb sbtn" onClick={() => then(() => setMade(null), '.sig-end .sig-act')}>Done</button>
            <button type="button" className="gb sbtn accent" onClick={() => void copy()}>Copy</button>
          </div>
        </div>
      )}
      {open ? (
        <Form name="New key" submit="Make key" onSend={create} onDone={() => then(() => setOpen(false), '.sig-key, .sig-end .sig-act')}>{error => <>
          <Field label="Name" name="name" autoCapitalize="sentences" maxLength={60} autoFocus error={error('name')} />
          <div className="sig-may">
            <Segmented small ariaLabel="What the key may do" value={may} onChange={setMay} options={[{ id: 'usage', label: 'Claude usage', ariaLabel: 'Claude usage' }, { id: 'import', label: 'Import', ariaLabel: 'Import' }]} />
            <p className="set-note">{CAN[may]}</p>
          </div>
          <input type="text" name="username" autoComplete="username" value={account.username} readOnly hidden />
          <Current error={error} />
        </>}</Form>
      ) : <div className="sig-end"><Act label="new key" onClick={() => { setMade(null); setOpen(true) }} /></div>}
    </div>
  )
}
