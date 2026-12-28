/* Who is signed in, and every request. The routes are listed in api/README.md, "Signing in". */
import { adopt, forget, knownPerson, me } from './storage.ts'

export const BASE = (import.meta.env?.VITE_API_BASE as string | undefined) || '/api'
/** Checking a password takes the server a moment. */
const TIMEOUT_MS = 15_000

export interface User { id: string; username: string; first: boolean }
export interface Session { user: User | null; accounts: boolean; url: string; email: boolean }

export async function getSession(): Promise<Session> {
  const res = await fetch(`${BASE}/session`, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const s = (await res.json()) as Session
  if (typeof s?.accounts !== 'boolean' || (s.user && !/^[\w-]+$/.test(s.user.id))) throw new Error('not a session')
  return s
}

const never = new Promise<never>(() => {})
let over = false
/** Another person, or nobody, has this browser now: start the page over, and send nothing more from this one. */
export function restart(): Promise<never> {
  if (!over) { over = true; location.reload() }
  return never
}

/** Every request made for the person on screen goes through here, the ones that outlive the page too. It says who that is, and the
 *  server refuses a mismatch. 401 and 409 are never "offline": the page starts over, and the caller hears nothing back. */
export async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const who = me()
  if (!who) return fetch(BASE + path, init)
  if (over || knownPerson() !== who) return restart()
  const res = await fetch(BASE + path, { ...init, headers: { ...(init.headers as Record<string, string>), 'X-Dashboard-User': who } })
  if (res.status === 401) { if (knownPerson() === who) forget(who); return restart() }
  if (res.status === 409) {
    // Someone else signed in here, in this browser. (A 409 that is about something else leaves us who we were.)
    const s = await getSession().catch(() => null)
    if (s?.user?.id === who) return res
    if (s?.user) adopt(s.user)
    else if (s && knownPerson() === who) forget(who)
    return restart()
  }
  return res
}

/** Ends this device's session, then takes everything of this person out of the browser. False: the server didn't hear it. */
export async function signOut(): Promise<boolean> {
  const who = me()!
  const res = await call('/session', { method: 'DELETE', signal: AbortSignal.timeout(TIMEOUT_MS) }).catch(() => null)
  if (!res?.ok) return false
  forget(who, true)
  void restart()
  return true
}

/** field: the one the server's reason is about, when it names one. wait: seconds until another try counts. */
export interface Failed { ok: false; status: number; text: string; field?: string; wait?: number }
export type Answer<T> = { ok: true; data: T } | Failed

const sentence = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}${/[.?!]$/.test(s) ? '' : '.'}`

/** One request with its answer read. For the person on screen unless open: then nobody is named. A Blob is sent as it is. */
export async function request<T = unknown>(method: string, path: string, body?: unknown, open = false, ms = TIMEOUT_MS): Promise<Answer<T>> {
  const init: RequestInit = { method, cache: 'no-store', signal: AbortSignal.timeout(ms), ...(body instanceof Blob ? { body } : body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) }
  let res: Response
  try { res = await (open ? fetch(BASE + path, init) : call(path, init)) } catch { return { ok: false, status: 0, text: 'Can’t reach the server. Try again.' } }
  const got = (await res.json().catch(() => null)) as { detail?: unknown; wait?: unknown } | null
  if (res.ok) return { ok: true, data: got as T }
  const wait = res.status === 429 && typeof got?.wait === 'number' ? got.wait : undefined
  const first: unknown = Array.isArray(got?.detail) ? got.detail[0] : got?.detail
  const [, field, why] = /^(?:(\w+): )?([\s\S]*)$/.exec(typeof first === 'string' && res.status < 500 ? first : '')!
  return { ok: false, status: res.status, field, wait, text: wait ? `Too many tries. Try again in ${span(wait)}.` : why ? sentence(why) : 'Something went wrong on the server. Try again.' }
}

const span = (s: number) => (s < 90 ? `${s} second${s === 1 ? '' : 's'}` : `${Math.ceil(s / 60)} minutes`)

export interface Link { kind: 'invite' | 'reset' | 'email'; token: string }
/** A link's token stands after the #, which reaches no server. Read once and taken out of the address bar; never stored or logged. */
export function takeLink(): Link | null {
  const m = /^#(invite|reset|email)=(.*)$/.exec(location.hash)
  if (!m) return null
  history.replaceState(history.state, '', location.pathname + location.search)
  return { kind: m[1] as Link['kind'], token: m[2] }
}

/* Passkeys. The server speaks bytes as base64url; the browser wants them as bytes. */
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const text = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const ids = (list?: { id: string }[]) => (list ?? []).map(c => ({ ...c, type: 'public-key' as const, id: bytes(c.id) }))
/** A passkey belongs to one address: the server's. */
export const passkeysWork = (url: string): boolean => !!window.PublicKeyCredential && !!navigator.credentials && URL.canParse(url) && new URL(url).origin === location.origin
/** You closed the system's dialog: not an error. */
export const cancelled = (e: unknown): boolean => e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'AbortError')

type Options = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
const answer = (c: PublicKeyCredential, response: object) => ({ id: c.id, rawId: text(c.rawId), type: c.type, response, clientExtensionResults: c.getClientExtensionResults() })

export async function getPasskey(o: Options) {
  const c = (await navigator.credentials.get({ publicKey: { ...o, challenge: bytes(o.challenge), allowCredentials: ids(o.allowCredentials) } })) as PublicKeyCredential
  const r = c.response as AuthenticatorAssertionResponse
  return answer(c, { clientDataJSON: text(r.clientDataJSON), authenticatorData: text(r.authenticatorData), signature: text(r.signature), userHandle: r.userHandle && text(r.userHandle) })
}

/** A passkey's answer for one change the server takes it for instead of the password. Nothing back: you closed the system's dialog. */
export async function confirmWithPasskey(): Promise<Answer<{ id: string; credential: object }> | undefined> {
  const ask = await request<{ id: string; options: object }>('POST', '/passkeys/confirm')
  if (!ask.ok) return ask
  try { return { ok: true, data: { id: ask.data.id, credential: await getPasskey(ask.data.options) } } }
  catch (e) { return cancelled(e) ? undefined : { ok: false, status: 0, text: 'The passkey didn’t work. Try your password.' } }
}

export async function makePasskey(o: Options) {
  const c = (await navigator.credentials.create({ publicKey: { ...(o as PublicKeyCredentialCreationOptions), challenge: bytes(o.challenge), user: { ...o.user, id: bytes(o.user.id) }, excludeCredentials: ids(o.excludeCredentials) } })) as PublicKeyCredential
  const r = c.response as AuthenticatorAttestationResponse
  return answer(c, { clientDataJSON: text(r.clientDataJSON), attestationObject: text(r.attestationObject), transports: r.getTransports?.() })
}
