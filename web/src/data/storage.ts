/** Values the browser refused to store (blocked, or full). While one is here it is newer than what's on disk. */
const mem = new Map<string, string>()

const readRaw = (key: string): string | null => {
  if (mem.has(key)) return mem.get(key)!
  try { return localStorage.getItem(key) } catch { return null }
}

/* Each person's copy. With accounts a page is started for one person and stays theirs: a change of person starts it over. */
const WHO = 'sd.who'
/** What is kept per person, under the names it had before there were accounts. */
const KEPT = ['last.v1', 'outbox.v1', 'refused.v1', 'profile.v1', 'prefs.v1', 'ui.v2', 'ui.v1']
/** Changes that haven't reached the server: these outlast a session that ends. */
const UNSENT = /\.(outbox|refused)\.v\d+(\.damaged)?$/
let person: string | null = null

/** null with sample data, and on the sign-in page. */
export const me = (): string | null => person
export const startFor = (id: string): void => { person = id }
/** Whose this browser is now; another tab may have changed it. */
export const knownPerson = (): string | null => { const v = readJson<unknown>(WHO, null); return typeof v === 'string' && /^[\w-]+$/.test(v) ? v : null }
/** The one place a key becomes a person's: sd.outbox.v1 is sd.<id>.outbox.v1. Without accounts it stays as it is. */
export const mine = (key: string, who = person): string => (who ? `sd.${who}.${key.slice(3)}` : key)

const remove = (key: string): void => { mem.delete(key); try { localStorage.removeItem(key) } catch { /* blocked: nothing was stored */ } }
const allKeys = (): string[] => { try { return [...new Set([...Object.keys(localStorage), ...mem.keys()])] } catch { return [...mem.keys()] } }

/** Takes a person's copies out of this browser. Unless all, changes still to be sent stay for when they're back. */
export function forget(who: string, all = false): void {
  if (knownPerson() === who) remove(WHO) // first, so a tab still open as them writes nothing back
  for (const k of allKeys()) if (k.startsWith(`sd.${who}.`) && (all || !UNSENT.test(k))) remove(k)
}

/** This browser is now this person's. Whoever was here keeps only what wasn't sent; copies from before accounts go to the first account. */
export function adopt({ id, first }: { id: string; first: boolean }): void {
  writeJson(WHO, id)
  for (const k of allKeys()) { const m = /^sd\.([^.]+)\.(last|profile|prefs|ui)\.v/.exec(k); if (m && m[1] !== id) remove(k) }
  if (!first) return
  for (const old of KEPT.flatMap(n => [`sd.${n}`, `sd.${n}.damaged`])) {
    const raw = readRaw(old), now = mine(old, id)
    if (raw === null || readRaw(now) !== null) continue
    remove(old) // first: a full store has no room for both
    try { localStorage.setItem(now, raw) } catch { try { localStorage.setItem(old, raw) } catch { mem.set(now, raw) } }
  }
}

/** Unreadable data is set aside under `<key>.damaged` before anything writes over it. */
export function keepDamaged(key: string): void {
  const raw = readRaw(key)
  console.warn(`[storage] ${key} is damaged; the original is kept in ${key}.damaged`)
  if (raw) try { localStorage.setItem(`${key}.damaged`, raw) } catch { /* nowhere to keep it */ }
}

export function readJson<T>(key: string, fallback: T): T {
  const raw = readRaw(key)
  if (!raw) return fallback
  try { return (JSON.parse(raw) as T) ?? fallback } catch { keepDamaged(key); return fallback }
}

/** What's on disk while this tab holds a newer, unstored value; otherwise null. Another tab may have added to it. */
export function heldBack(key: string): string | null {
  if (!mem.has(key)) return null
  try { return localStorage.getItem(key) } catch { return null }
}

/** False when the browser refused: the value then only lasts until the page closes. */
export function writeJson(key: string, value: unknown): boolean {
  if (person && key.startsWith(`sd.${person}.`)) {
    // Once they have signed out, or someone else is here, nothing of theirs is written back: only changes still to be sent.
    if (!UNSENT.test(key)) { if (knownPerson() !== person) return true }
    else if (Array.isArray(value) && !value.length) { remove(key); return true }
  }
  const raw = JSON.stringify(value)
  try { localStorage.setItem(key, raw); mem.delete(key); return true } catch { mem.set(key, raw); return false }
}

/** randomUUID is undefined on plain-http LAN origins; fall back to getRandomValues. */
export function uid(): string {
  const c: Crypto = globalThis.crypto
  if (typeof c.randomUUID === 'function') return c.randomUUID()
  const b = new Uint8Array(16); c.getRandomValues(b)
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
