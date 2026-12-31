import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { cancelled, getSession, makePasskey, passkeysWork, request, type Session } from '../../data/session.ts'
import { Act, Twice } from '../Actions.tsx'
import { SelectField } from '../Fields/SelectField.tsx'
import { Pencil } from '../icons.tsx'
import { Segmented } from '../Segmented.tsx'
import { Field } from '../SignIn/Field.tsx'
import { useSignOut } from '../SignIn/SignOut.tsx'
import { Keys } from './Keys.tsx'
import { Messages, type Webhook } from './Messages.tsx'
import { cap, Current, Form, need, RemoveHere, Row, took, useAct, used, type Account, type Device, type Keep } from './parts.tsx'

const DAYS = [7, 30, 90, null]
const daysText = (d: number | null) => (d ? `${d} days` : 'No limit')

/* Security's tabs; the section is stored as `signin`. Messages is there only if the server allows hosts for it. */
type Tab = 'signin' | 'agents' | 'messages'
const TABS: { id: Tab; label: string }[] = [{ id: 'signin', label: 'Sign-in' }, { id: 'agents', label: 'Agents' }, { id: 'messages', label: 'Messages' }]

export function SignInSection() {
  const [tab, setTab] = useState<Tab>('signin')
  const [hook, setHook] = useState<Webhook | null>(null)
  const [account, setAccount] = useState<Account | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    setFailed('')
    const [a, s, h] = await Promise.all([request<Account>('GET', '/account'), getSession().catch(() => null), request<Webhook>('GET', '/webhook')])
    if (a.ok && s && h.ok) { setAccount(a.data); setSession(s); setHook(h.data) }
    else setFailed(!a.ok ? a.text : !h.ok ? h.text : 'Can’t reach the server.')
  }, [])
  useEffect(() => { void load() }, [load])
  if (failed) return (
    <div className="pop-section sig">
      <p className="si-err" role="alert">{failed}</p>
      <button type="button" className="gb sbtn" onClick={() => void load()}>Try again</button>
    </div>
  )
  if (!account || !session || !hook) return <p className="set-note sig" role="status">Loading</p>
  const messages = hook.hosts.length > 0
  // A passkey stands in for the password where the server takes one (Keys, Messages): you have one, and it works at this address.
  const passkey = account.passkeys.length > 0 && passkeysWork(session.url)
  return (
    <div className="sig">
      <div className="sig-tabs">
        <Segmented small tabs="sec" ariaLabel="Security" value={tab} onChange={setTab} options={TABS.filter(t => messages || t.id !== 'messages').map(t => ({ ...t, ariaLabel: t.label }))} />
      </div>
      {/* All stay: a key or secret just made is shown only once, and must still be there on coming back. */}
      <div role="tabpanel" id="sec-signin-panel" aria-labelledby="sec-signin" hidden={tab !== 'signin'}>
        <SigningIn account={account} session={session} keep={setAccount} />
        <Devices account={account} keep={setAccount} />
      </div>
      <div role="tabpanel" id="sec-agents-panel" aria-labelledby="sec-agents" hidden={tab !== 'agents'}>
        <Keys account={account} passkey={passkey} keep={setAccount} />
      </div>
      {messages && (
        <div role="tabpanel" id="sec-messages-panel" aria-labelledby="sec-messages" hidden={tab !== 'messages'}>
          <Messages hook={hook} username={account.username} passkey={passkey} shown={tab === 'messages'} keep={setHook} />
        </div>
      )}
    </div>
  )
}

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
        <Row key={k.id} title={k.name} sub={cap(used(k.used))}>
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
            extra={(account.email || account.emailWaiting) && <RemoveHere label="Remove email" send={v => email(v, null)} done={done} />}>{error => <>
            {user}
            <Field label="Email" name="email" autoComplete="email" inputMode="email" autoFocus defaultValue={account.emailWaiting ?? account.email ?? ''} error={error('email')} />
            <Current error={error} />
          </>}</Form>
        )}
      </>}
    </div>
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
      <p className="set-note">The days count from the last use. With no limit, a lost device stays signed in until you remove it, or until 400 days without use.</p>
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
          sub={d.current ? 'Active now' : cap(used(d.used))}>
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
