import type { DataSource } from '../source.ts'
import type { Mutation, Snapshot } from '../types.ts'
import { MockSource } from '../mock/source.ts'
import { readJson, writeJson } from '../storage.ts'

const OUTBOX_KEY = 'sd.outbox.v1'
const RETRY_MS = 30_000
const TIMEOUT_MS = 8_000

/**
 * Talks to api/app.py. The server applies mutations itself, so:
 *  - load() returns the server's state, which already includes every acknowledged mutation;
 *  - pending() returns only the outbox (un-acknowledged mutations). DataProvider folds that
 *    over load(), so an acknowledged mutation is never applied twice. Re-applying one that
 *    was delivered but whose ack was lost is harmless: the reducer is idempotent and the
 *    server dedupes by `mid` on retry.
 * Nothing here throws into the UI. If the API is down, load() falls back to the mock snapshot.
 */
export class HttpSource implements DataSource {
  readonly name = 'http'
  offline = false
  private base = (import.meta.env.VITE_API_BASE as string | undefined) || '/api'
  private outbox: Mutation[] = readJson<Mutation[]>(OUTBOX_KEY, [])
  private flushing = false

  constructor() {
    setInterval(() => { if (navigator.onLine) void this.flush() }, RETRY_MS)
    addEventListener('online', () => void this.flush())
    void this.flush()
  }

  async load(): Promise<Snapshot> {
    try {
      const res = await fetch(`${this.base}/snapshot`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const snapshot = (await res.json()) as Snapshot
      this.offline = false
      return snapshot
    } catch (e) {
      console.warn(`[http source] GET ${this.base}/snapshot failed (${String(e)}); showing mock data instead`)
      this.offline = true
      return new MockSource().load()
    }
  }

  async commit(m: Mutation): Promise<void> {
    this.outbox = [...this.outbox, m]
    writeJson(OUTBOX_KEY, this.outbox)
    await this.flush()
  }

  pending(): Mutation[] { return this.outbox }
  clear(): void { this.outbox = []; writeJson(OUTBOX_KEY, []) }

  private async flush(): Promise<void> {
    if (this.flushing || this.outbox.length === 0) return
    this.flushing = true
    try {
      const res = await fetch(`${this.base}/mutations`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.outbox), signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const { acknowledged } = (await res.json()) as { acknowledged: string[] }
      const acked = new Set(acknowledged)
      // Re-read this.outbox: commits made while the request was in flight stay queued.
      this.outbox = this.outbox.filter(m => !acked.has(m.mid))
      writeJson(OUTBOX_KEY, this.outbox)
    } catch (e) {
      console.warn(`[http source] POST ${this.base}/mutations failed (${String(e)}); ${this.outbox.length} queued, retrying`)
    } finally { this.flushing = false }
  }
}
