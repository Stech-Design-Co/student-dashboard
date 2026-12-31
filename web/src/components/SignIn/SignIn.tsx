import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { LOOK_KEY, validBlueprint, type BlueprintSettings } from '../../data/DataProvider.tsx'
import { BASE, cancelled, getPasskey, getSession, passkeysWork, request, restart, type Answer, type Failed, type Link, type Session, type User } from '../../data/session.ts'
import { UI_KEY } from '../../data/prefs.ts'
import { adopt, readJson } from '../../data/storage.ts'
import { applyBlueprint, BlueprintFrame } from '../Blueprint/BlueprintBoot.tsx'
import { BlueprintHover } from '../Blueprint/BlueprintHover.tsx'
import { BlueprintTip } from '../Blueprint/BlueprintTip.tsx'
import { DriftLook } from '../Blueprint/Drift.tsx'
import { Field, useForm } from './Field.tsx'
import '../../styles/blueprint.css'
import './signin.css'

/** The ruled frame over the moving backdrop, looking as this device last did. */
export function Frame({ children }: { children?: ReactNode }) {
  // Before accounts the look was part of the only settings there were.
  const [look] = useState(() => validBlueprint(readJson<Partial<BlueprintSettings> | undefined>(LOOK_KEY, undefined) ?? readJson<{ themes?: { blueprint?: BlueprintSettings } } | null>(UI_KEY, null)?.themes?.blueprint))
  useLayoutEffect(() => applyBlueprint(look), [look])
  return (
    <main className="si">
      <DriftLook {...look} />
      <BlueprintFrame />
      {children}
      <BlueprintTip />
      <BlueprintHover />
    </main>
  )
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => { document.title = `${title} · Student Dashboard`; return () => { document.title = 'Student Dashboard' } }, [title])
  return (
    <section className="si-card" aria-labelledby="si-title">
      <h1 id="si-title">{title}</h1>
      {children}
    </section>
  )
}

type Screen = 'sign-in' | 'forgot' | 'https'

export function SignIn({ session, link }: { session: Session; link: Link | null }) {
  const [screen, setScreen] = useState<Screen>(isSecureContext ? 'sign-in' : 'https')
  const [name, setName] = useState('')
  /** The server has signed us in. If the browser didn't keep the cookie, this address can't be used. */
  const enter = async (user: User): Promise<Failed | void> => {
    const now = await getSession().catch(() => null)
    if (!now) return { ok: false, status: 0, text: 'Can’t reach the server. Try again.' }
    if (now.user?.id !== user.id) return setScreen('https')
    adopt(now.user)
    return restart()
  }
  return (
    <Frame>
      {screen === 'https' ? <Https />
        : link?.kind === 'email' ? <Confirm token={link.token} />
        : link ? <FromLink link={link as Link & { kind: 'invite' | 'reset' }} email={session.email} enter={enter} />
        : !session.accounts ? <NoAccount />
        : screen === 'forgot' ? <Forgot email={session.email} name={name} back={() => setScreen('sign-in')} />
        : <Password passkeys={passkeysWork(session.url)} name={name} setName={setName} enter={enter} forgot={() => setScreen('forgot')} />}
    </Frame>
  )
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

function Password({ passkeys, name, setName, enter, forgot }: { passkeys: boolean; name: string; setName: (n: string) => void; enter: (u: User) => Promise<Failed | void>; forgot: () => void }) {
  /** Too many tries: for this name, until then. */
  const [held, setHeld] = useState<{ name: string; until: number } | null>(null)
  const [now, setNow] = useState(Date.now)
  const left = held && held.name === name.trim().toLowerCase() ? Math.max(0, Math.ceil((held.until - now) / 1000)) : 0
  useEffect(() => { if (!held) return; const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t) }, [held])
  const f = useForm(async v => {
    if (left) return f.failed ?? undefined
    if (!v.username.trim()) return { ok: false, status: 422, field: 'username', text: 'Enter your username.' }
    if (!v.password) return { ok: false, status: 422, field: 'password', text: 'Enter your password.' }
    const got = await request<{ user: User }>('POST', '/session', { username: v.username.trim(), password: v.password }, true)
    if (got.ok) return enter(got.data.user)
    if (got.wait) { setNow(Date.now()); setHeld({ name: v.username.trim().toLowerCase(), until: Date.now() + got.wait * 1000 }) }
    // Wrong: the password is typed again, so the field starts empty.
    if (got.status === 401 || got.wait) (f.form.current!.elements.namedItem('password') as HTMLInputElement).value = ''
    // The button counts the wait down, so the line names no number that would stand still.
    if (got.wait) return { ...got, field: 'password', text: 'Too many tries. Wait a moment.' }
    return got.status === 401 ? { ...got, field: 'password' } : got
  })
  // Once the wait is over its line goes.
  useEffect(() => { if (held && now >= held.until) { setHeld(null); f.setFailed(null) } }, [held, now]) // eslint-disable-line react-hooks/exhaustive-deps
  const passkey = useForm(async () => {
    f.setFailed(null)
    const ask = await request<{ id: string; options: object }>('POST', '/passkeys/ask', {}, true)
    if (!ask.ok) return ask
    let credential
    try { credential = await getPasskey(ask.data.options) } catch (e) { return cancelled(e) ? undefined : { ok: false, status: 0, text: 'The passkey didn’t work. Try your password.' } }
    const got = await request<{ user: User }>('POST', '/passkeys/sign-in', { id: ask.data.id, credential }, true)
    return got.ok ? enter(got.data.user) : got.status === 401 ? { ...got, text: 'That passkey isn’t known here.' } : got
  })
  return (
    <Card title="Sign in">
      <form ref={f.form} onSubmit={f.onSubmit} noValidate>
        <Field label="Username" name="username" autoComplete={passkeys ? 'username webauthn' : 'username'} autoFocus defaultValue={name} error={f.error('username')}
          onChange={e => { setName(e.target.value); if (f.failed?.wait) f.setFailed(null) }} />
        <Field label="Password" name="password" password autoComplete="current-password" error={f.error('password')} />
        {f.failed && !f.failed.field && <p className="si-err" role="alert">{f.failed.text}</p>}
        {left
          ? <button type="submit" className="gb si-go" aria-disabled="true">Sign in <span className="si-br" role="timer">{clock(left)}</span></button>
          : <button type="submit" className="gb accent si-go" aria-disabled={f.busy}>Sign in</button>}
      </form>
      <div className="si-alt">
        {passkeys && (
          <form onSubmit={passkey.onSubmit}>
            <p className="si-or" aria-hidden="true">or</p>
            <button type="submit" className="gb si-go" aria-disabled={passkey.busy}>Use a passkey</button>
            {passkey.failed && <p className="si-err" role="alert">{passkey.failed.text}</p>}
          </form>
        )}
        <button type="button" className="si-link" onClick={forgot}>Forgot your password?</button>
      </div>
    </Card>
  )
}

function Forgot({ email, name, back }: { email: boolean; name: string; back: () => void }) {
  const [state, setState] = useState<'ask' | 'sent' | 'no-email'>(email ? 'ask' : 'no-email')
  const f = useForm(async v => {
    if (!v.username.trim()) return { ok: false, status: 422, field: 'username', text: 'Enter your username.' }
    const got = await request('POST', '/forgot', { username: v.username.trim() }, true)
    if (got.ok) return setState('sent')
    if (got.status === 404) return setState('no-email')
    return got
  })
  const backButton = <button type="button" className="gb si-go" autoFocus={state !== 'ask'} onClick={back}>Back to sign in</button>
  return (
    <Card title="Reset your password">
      {state === 'ask' ? (
        <form ref={f.form} onSubmit={f.onSubmit} noValidate>
          <Field label="Username" name="username" autoComplete="username" autoFocus defaultValue={name} error={f.error('username')} />
          {f.failed && !f.failed.field && <p className="si-err" role="alert">{f.failed.text}</p>}
          <button type="submit" className="gb accent si-go" aria-disabled={f.busy}>Email me a link</button>
        </form>
      ) : state === 'sent' ? <p role="status">If that account has an email, a link is on its way. It works once, for an hour.</p>
        : <p>Ask the person who runs this dashboard for a reset link.</p>}
      {backButton}
    </Card>
  )
}

/** Each link is read, or used, once: React runs effects twice while developing, and a used link answers "gone". */
const asked = new Map<string, Promise<Answer<unknown>>>()
const once = <T,>(path: string, token: string) => {
  const key = `${path} ${token}`
  if (!asked.has(key)) asked.set(key, request('POST', path, { token }, true))
  return asked.get(key) as Promise<Answer<T>>
}
function useOnce<T>(path: string, token: string) {
  const [got, setGot] = useState<Answer<T> | null>(null), [again, setAgain] = useState(0)
  useEffect(() => { let on = true; void once<T>(path, token).then(a => { if (on) setGot(a) }); return () => { on = false } }, [path, token, again])
  const retry = () => { asked.delete(`${path} ${token}`); setGot(null); setAgain(n => n + 1) }
  return [got, retry] as const
}

/** Used, too old or altered; or the server couldn't say. */
function NoLink({ failed, retry }: { failed: Failed; retry: () => void }) {
  if (failed.status === 410 || failed.status === 422) return <Gone />
  return (
    <Card title="Couldn’t open the link">
      <p role="alert">{failed.text}</p>
      <button type="button" className="gb accent si-go" autoFocus onClick={retry}>Try again</button>
    </Card>
  )
}
const Gone = () => (
  <Card title="This link doesn’t work">
    <p>It has been used or is too old. Ask for a new one.</p>
    <button type="button" className="gb si-go" autoFocus onClick={() => void restart()}>Go to sign in</button>
  </Card>
)

/** A new account starts with its username as the name, and this browser's time zone. What is there already stays: the first account
 *  takes over what was kept before, on the server or in this browser. Should this fail, the account is made all the same. */
async function firstProfile(user: User): Promise<void> {
  const ask = async (patch?: object) => {
    const res = await fetch(`${BASE}/profile`, { method: patch ? 'PATCH' : 'GET', cache: 'no-store', headers: { 'X-Dashboard-User': user.id, 'Content-Type': 'application/json' }, body: patch && JSON.stringify(patch), signal: AbortSignal.timeout(15_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return (await res.json()) as { name: string | null; timeZone: string | null }
  }
  try {
    const has = await ask()
    // A name kept only in this browser is left for the dashboard to send (data/http/source.ts).
    const here = user.first && readJson<{ name?: unknown } | null>(UI_KEY, null)?.name
    const patch = { ...(has.name === null && !here && { name: user.username.slice(0, 24) }), ...(has.timeZone === null && { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) }
    if (Object.keys(patch).length) await ask(patch)
  } catch (e) { console.warn(`[sign in] the profile wasn’t filled in (${String(e)})`) }
}

function FromLink({ link, email, enter }: { link: Link & { kind: 'invite' | 'reset' }; email: boolean; enter: (u: User) => Promise<Failed | void> }) {
  const [got, retry] = useOnce<{ kind: string; username: string | null }>('/links/look', link.token)
  const [gone, setGone] = useState(false)
  const invite = link.kind === 'invite'
  const f = useForm(async v => {
    if (invite && !v.username.trim()) return { ok: false, status: 422, field: 'username', text: 'Choose a username.' }
    if (v.password.length < 12) return { ok: false, status: 422, field: 'password', text: 'Use at least 12 characters.' }
    const body = { token: link.token, password: v.password, ...(invite && { username: v.username.trim(), ...(v.email?.trim() && { email: v.email.trim() }) }) }
    const sent = await request<{ user: User }>('POST', '/links/use', body, true)
    if (sent.ok) {
      if (invite) await firstProfile(sent.data.user)
      return enter(sent.data.user)
    }
    if (sent.status === 410) return setGone(true)
    return sent.status === 409 ? { ...sent, field: 'username', text: 'That username is taken.' } : sent
  })
  if (gone) return <Gone />
  if (!got) return null
  if (!got.ok) return <NoLink failed={got} retry={retry} />
  return (
    <Card title={invite ? 'Create your account' : 'Choose a new password'}>
      <form ref={f.form} onSubmit={f.onSubmit} noValidate>
        {invite
          ? <Field label="Username" name="username" autoComplete="username" autoFocus error={f.error('username')} />
          : <><p>For <b>{got.data.username}</b></p><input type="text" name="username" autoComplete="username" value={got.data.username ?? ''} readOnly hidden /></>}
        <Field label={invite ? 'Password' : 'New password'} name="password" password autoComplete="new-password" autoFocus={!invite} error={f.error('password')}
          hint={invite ? 'At least 12 characters. Anything goes, spaces too.' : 'At least 12 characters.'} />
        {invite && email && <Field label="Email (optional)" name="email" autoComplete="email" inputMode="email" error={f.error('email')} hint="For reset links." />}
        {f.failed && !f.failed.field && <p className="si-err" role="alert">{f.failed.text}</p>}
        <button type="submit" className="gb accent si-go" aria-disabled={f.busy}>{invite ? 'Create account' : 'Save and sign in'}</button>
      </form>
    </Card>
  )
}

function Confirm({ token }: { token: string }) {
  const [got, retry] = useOnce('/links/use', token)
  if (!got) return null
  if (!got.ok) return <NoLink failed={got} retry={retry} />
  return (
    <Card title="Email confirmed">
      <p role="status">Reset links can go to that address now.</p>
      <button type="button" className="gb accent si-go" autoFocus onClick={() => void restart()}>Continue</button>
    </Card>
  )
}

/** Never a button to make one: then the first visitor could take the dashboard. */
const NoAccount = () => (
  <Card title="No account yet">
    <p>The link for the first account is in the app’s log. You can also run this on the server, then open the link it prints.</p>
    <code className="si-cmd">docker compose exec dashboard python -m login invite</code>
  </Card>
)

const Https = () => (
  <Card title="This address needs HTTPS">
    <p>Signing in only works over HTTPS, or at localhost. Open the dashboard’s HTTPS address.</p>
  </Card>
)
