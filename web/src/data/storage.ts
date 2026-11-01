const mem = new Map<string, string>()

export function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key) ?? mem.get(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch { return fallback }
}

export function writeJson(key: string, value: unknown): void {
  const raw = JSON.stringify(value)
  mem.set(key, raw)
  try { localStorage.setItem(key, raw) } catch { /* storage blocked: memory copy stands */ }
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
