import type { DataSource } from '../source.ts'
import type { Mutation, Snapshot } from '../types.ts'
import { MockSource } from '../mock/source.ts'
import { appendLog, readLog, watchLog } from '../log.ts'
import { writeJson } from '../storage.ts'

const OUTBOX_KEY = 'sd.outbox.v1'
/** Changes the API answered 422 to: kept for a look, never sent again. */
const REFUSED_KEY = 'sd.refused.v1'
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
  private base = (import.meta.env?.VITE_API_BASE as string | undefined) || '/api'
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
      const lists = [snapshot?.assignments, snapshot?.exams, snapshot?.events, snapshot?.todos, snapshot?.calendars, snapshot?.usage?.windows]
      if (!lists.every(Array.isArray)) throw new Error('not a snapshot')
      this.offline = false
      return snapshot
    } catch (e) {
      console.warn(`[http source] GET ${this.base}/snapshot failed (${String(e)}); showing mock data instead`)
      this.offline = true
      return new MockSource().load()
    }
  }

  async commit(m: Mutation): Promise<void> {
    appendLog(OUTBOX_KEY, m)
    await this.flush()
  }

  pending(): Mutation[] { return readLog(OUTBOX_KEY) }
  clear(): void { writeJson(OUTBOX_KEY, []) }
  watch(onChange: (log: Mutation[]) => void): () => void { return watchLog(OUTBOX_KEY, onChange) }

  /** The acknowledged mids, or null if the API refuses the content (a retry can't help). Throws on anything else. */
  private async post(list: Mutation[]): Promise<string[] | null> {
    const res = await fetch(`${this.base}/mutations`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(list), signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status === 422) return null
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return ((await res.json()) as { acknowledged: string[] }).acknowledged
  }

  /** Reads the outbox again first: this tab or another may have added to it while the request was out. */
  private drop(mids: string[]): void {
    const gone = new Set(mids)
    writeJson(OUTBOX_KEY, readLog(OUTBOX_KEY).filter(m => !gone.has(m.mid)))
  }

  private async flush(): Promise<void> {
    if (this.flushing) return
    this.flushing = true
    try {
      for (let sent = this.pending(); sent.length; sent = this.pending()) {
        const acked = await this.post(sent)
        if (acked) {
          this.drop(acked)
          if (!acked.length) return // nothing taken: wait for the next retry
          continue
        }
        // One bad change must not hold up the rest: send them one by one and set aside the refused.
        for (const m of sent) {
          const one = await this.post([m])
          if (!one) { appendLog(REFUSED_KEY, m); console.warn(`[http source] the API refused a ${m.type}; kept in ${REFUSED_KEY}`) }
          this.drop([m.mid])
        }
      }
    } catch (e) {
      console.warn(`[http source] POST ${this.base}/mutations failed (${String(e)}); ${this.pending().length} queued, retrying`)
    } finally { this.flushing = false }
  }
}
