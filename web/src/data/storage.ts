/** Values the browser refused to store (blocked, or full). While one is here it is newer than what's on disk. */
const mem = new Map<string, string>()

const readRaw = (key: string): string | null => {
  if (mem.has(key)) return mem.get(key)!
  try { return localStorage.getItem(key) } catch { return null }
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
