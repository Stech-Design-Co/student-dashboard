import type { DataSource, Offline, Profile, Refused } from '../source.ts'
import type { MailText, Mutation, PastPlan, Snapshot } from '../types.ts'
import { appendLog, readLog, watchLog } from '../log.ts'
import { applyMutation } from '../reduce.ts'
import { mine, readJson, writeJson } from '../storage.ts'
import { BASE, call } from '../session.ts'
import { diff, isObject, overlay, same, UI_KEY, type Prefs } from '../prefs.ts'

const OUTBOX_KEY = 'sd.outbox.v1'
/** Changes the API answered 422 to, each with its reasons in `why`. Only sent again when asked. */
const REFUSED_KEY = 'sd.refused.v1'
/** The last snapshot the API gave, plus every change it took since. Shown while it can't be reached. */
const LAST_KEY = 'sd.last.v1'
const PROFILE_KEY = 'sd.profile.v1'
/** { base, synced }: the display settings the server is known to have. Where this browser's copy differs, that still has to be sent. */
const PREFS_KEY = 'sd.prefs.v1'
/** A dragged slider sends once it rests, not once per step. */
const PAUSE_MS = 800
const RETRY_MS = 30_000
const TIMEOUT_MS = 8_000

/** touched: when a change was last added to it, by any tab. */
interface Last { at: string; snapshot: Snapshot; touched?: number }
/** A saved copy of the display settings as the app reads it (DataProvider). */
type Clean = (v: Prefs) => Prefs

const isSnapshot = (v: unknown): v is Snapshot => {
  const s = v as Snapshot | null
  const lists: unknown[] = [s?.assignments, s?.exams, s?.events, s?.todos, s?.calendars]
  return lists.every(l => Array.isArray(l) && l.every(x => x && typeof x.id === 'string')) && Array.isArray(s?.usage?.windows)
}

const isProfile = (v: unknown): v is Profile => !!v && (['name', 'school', 'timeZone'] as const).every(k => { const x = (v as Profile)[k]; return x === null || typeof x === 'string' })

/** What an email says stays on the server: the saved copy goes without the start of its text and its summary. */
const bare = (s: Snapshot): Snapshot => ({ ...s, emails: s.emails.map(({ preview: _p, summary: _s, ...e }) => e) })

/** An API or a saved copy from before these lists existed. */
const filled = (s: Snapshot): Snapshot => ({ ...s, emails: Array.isArray(s.emails) ? s.emails : [], plan: Array.isArray(s.plan) ? s.plan : [], classes: Array.isArray(s.classes) ? s.classes : [] })

/**
 * Talks to api/app.py. The server applies mutations itself, so:
 *  - load() returns the server's state, which already includes every acknowledged mutation;
 *  - pending() returns only the outbox (un-acknowledged mutations). DataProvider folds that
 *    over load(), so an acknowledged mutation is never applied twice. Re-applying one that
 *    was delivered but whose ack was lost is harmless: the reducer is idempotent and the
 *    server dedupes by `mid` on retry.
 * If the API is down, load() gives the last snapshot it had; with none, it throws and the page says
 * it can't load. Either way `offline` is set, which makes DataProvider look again until it's back.
 */
export class HttpSource implements DataSource {
  readonly name = 'http'
  offline: Offline | null = null
  /** This person's keys: the page is theirs for as long as it lasts. */
  private keys = { outbox: mine(OUTBOX_KEY), refused: mine(REFUSED_KEY), last: mine(LAST_KEY), profile: mine(PROFILE_KEY), prefs: mine(PREFS_KEY), ui: mine(UI_KEY) }
  private sending: Promise<void> | null = null
  private listeners = new Set<() => void>()
  /** Every change acknowledged since the page opened: a load that was already under way may miss the newest. */
  private acked: Mutation[] = []

  /** The `touched` this tab wrote last. */
  private stamp = 0

  profile: Profile | null = (p => (isProfile(p) ? p : null))(readJson<unknown>(this.keys.profile, null))
  /** Counts your saves, so a slower read can't put back what you just changed. */
  private saves = 0

  /** Set while the app wants its display settings kept in step. */
  private clean: Clean | null = null
  private changed: () => void = () => {}
  private syncing = false
  private again = false
  private pause: ReturnType<typeof setTimeout> | undefined
  private held = false

  constructor() {
    const kept = this.local()
    if (kept && !isObject(readJson<unknown>(this.keys.ui, null))) writeJson(this.keys.ui, kept) // before the app starts from its defaults
    setInterval(() => { if (navigator.onLine) { void this.flush(); void this.sync() } }, RETRY_MS)
    addEventListener('online', () => { void this.flush(); void this.sync() })
    addEventListener('pointerdown', () => { this.held = true }, true)
    for (const up of ['pointerup', 'pointercancel']) addEventListener(up, () => { this.held = false }, true)
    addEventListener('pagehide', () => this.leave())
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.leave() })
    addEventListener('storage', e => {
      if (e.key === this.keys.refused) this.tell()
      const p = e.key === this.keys.profile ? readJson<unknown>(this.keys.profile, null) : null // changed in another tab
      if (isProfile(p)) { this.profile = p; this.tell() }
    })
    void this.flush()
  }

  async load(): Promise<Snapshot> {
    const seen = this.acked.length, began = Date.now()
    try {
      const res = await call('/snapshot', { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body: unknown = await res.json()
      if (!isSnapshot(body)) throw new Error('not a snapshot')
      const snapshot = this.acked.slice(seen).reduce(applyMutation, filled(body))
      // Another tab may have added a change this answer is too old to know: then its copy stays.
      const touched = this.last()?.touched ?? 0
      if (touched < began || touched === this.stamp) writeJson(this.keys.last, { at: new Date().toISOString(), snapshot: bare(snapshot) } satisfies Last)
      this.setOffline(null)
      if (this.pending().length) void this.flush()
      void this.loadProfile()
      void this.sync(true)
      return snapshot
    } catch (e) {
      const last = this.last()
      console.warn(`[http source] GET ${BASE}/snapshot failed (${String(e)}); ${last ? `showing data from ${last.at}` : 'nothing saved to show'}`)
      this.setOffline({ since: last?.at ?? null })
      if (!last) throw e
      return last.snapshot
    }
  }

  private async askProfile(patch?: Partial<Profile>): Promise<Profile> {
    const res = await call('/profile', {
      ...(patch && { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }), signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const body: unknown = await res.json()
    if (!isProfile(body)) throw new Error('not a profile')
    return body
  }
  private keepProfile(p: Profile): void { this.profile = p; writeJson(this.keys.profile, p); this.tell() }
  private async loadProfile(): Promise<void> {
    const seen = this.saves
    try {
      let got = await this.askProfile()
      // First visit from this browser: give the server what it lacks and we have. Not later, or a cleared name would come back.
      if (!this.profile) {
        const here = readJson<{ name?: unknown } | null>(this.keys.ui, null)?.name, name = typeof here === 'string' ? here.trim() : ''
        const patch: Partial<Profile> = { ...(got.name === null && name && { name }), ...(got.timeZone === null && { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) }
        if (Object.keys(patch).length) got = await this.askProfile(patch)
      }
      if (this.saves === seen) this.keepProfile(got)
    } catch (e) { console.warn(`[http source] ${BASE}/profile failed (${String(e)})`) }
  }
  async saveProfile(patch: Partial<Profile>): Promise<string | null> {
    this.saves++
    try { this.keepProfile(await this.askProfile(patch)); return null } catch (e) {
      return String(e).includes('HTTP 422') ? 'Not saved: the server didn’t accept that.' : 'Not saved: the server can’t be reached. Try again later.'
    }
  }

  async mail(id: string): Promise<MailText | null> {
    const res = await call(`/emails/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json() as MailText
  }
  async saveDraft(id: string, draft: string): Promise<string | null> {
    try {
      const res = await call(`/emails/${encodeURIComponent(id)}/draft`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft }), keepalive: true, signal: AbortSignal.timeout(TIMEOUT_MS) }) // the last words outlive a page that closes
      return res.ok ? null : res.status === 422 ? 'Not saved: it is too long.' : res.status === 413 ? 'Not saved: there is no room left for email texts.' : res.status === 404 ? 'Not saved: the email is gone.' : 'Not saved: the server didn’t take it.'
    } catch { return 'Not saved: the server can’t be reached.' }
  }
  async pastPlan(until: Date): Promise<PastPlan> {
    const res = await call(`/plan?until=${encodeURIComponent(until.toISOString())}`, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json() as PastPlan
  }

  syncPrefs(clean: Clean, changed: () => void): () => void {
    this.clean = clean
    this.changed = changed
    if (!this.kept(clean)) writeJson(this.keys.prefs, { base: this.mine(clean), synced: false }) // what's changed from here on wins over the server's first answer
    void this.sync(true)
    return () => { this.clean = null }
  }
  peekPrefs(): Promise<Prefs> { return this.askPrefs(null, false) }
  savePrefs(): void {
    clearTimeout(this.pause)
    this.pause = setTimeout(() => void this.sync(), PAUSE_MS)
  }
  /** This browser's copy. Lost or unreadable: the server's last known one, not the defaults, or those would be sent as your choice. */
  private local(): Prefs | null {
    const v = readJson<unknown>(this.keys.ui, null), last = isObject(v) ? v : readJson<{ base?: unknown } | null>(this.keys.prefs, null)?.base
    return isObject(last) ? last : null
  }
  private mine(clean: Clean): Prefs { return clean(this.local() ?? {}) }
  private kept(clean: Clean): { base: Prefs; synced: boolean } | null {
    const v = readJson<{ base?: unknown; synced?: unknown } | null>(this.keys.prefs, null)
    return v && isObject(v.base) ? { base: clean(v.base), synced: v.synced === true } : null
  }
  private async askPrefs(patch: Prefs | null, leaving: boolean): Promise<Prefs> {
    const res = await call('/prefs', {
      ...(patch && { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }),
      keepalive: leaving, signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const got = ((await res.json()) as { prefs?: unknown } | null)?.prefs
    if (!isObject(got)) throw new Error('not preferences')
    return got
  }

  /** Sends what has changed here; pull: also asks when nothing has. Either answer holds everything the server has. */
  private async sync(pull = false, leaving = false): Promise<void> {
    const clean = this.clean
    if (!clean) return
    if (this.syncing) { this.again = true; return }
    const sent = this.mine(clean), kept = this.kept(clean) ?? { base: sent, synced: false }
    const patch = kept.synced ? diff(kept.base, sent) : null // the first time, ask before sending anything
    if (kept.synced && !patch && !pull) return
    this.syncing = true
    try {
      const got = await this.askPrefs(patch, leaving)
      // Not in the middle of a click or a drag: the screen would move under the pointer.
      while (this.held) await new Promise<void>(done => addEventListener('pointerup', () => setTimeout(done), { once: true, capture: true }))
      // The server's, plus what was changed here while it answered. What the server was never told stays as it is here, and is sent.
      const theirs = clean(got), now = this.mine(clean), since = patch ? sent : kept.base
      const mine = clean(overlay(overlay(now, got), diff(since, now) ?? {}))
      writeJson(this.keys.prefs, { base: theirs, synced: true })
      if (!same(mine, now)) { writeJson(this.keys.ui, { ...readJson<Prefs>(this.keys.ui, {}), ...mine }); this.changed() }
      if (diff(theirs, mine)) this.savePrefs()
    } catch (e) {
      console.warn(`[http source] ${BASE}/prefs failed (${String(e)})`)
      // Refused for what's in it: sending it again can't help, so it stays in this browser.
      if (/HTTP (413|422)/.test(String(e))) writeJson(this.keys.prefs, { base: sent, synced: true })
      this.again = false
    } finally { this.syncing = false }
    if (this.again) { this.again = false; void this.sync() }
  }
  /** The page is being hidden or closed: what's left goes now, in a request that outlives it. */
  private leave(): void {
    const clean = this.clean, kept = clean && this.kept(clean), patch = clean && kept?.synced && diff(kept.base, this.mine(clean))
    if (!patch) return
    clearTimeout(this.pause)
    if (!this.syncing) void this.sync(false, true)
    else this.askPrefs(patch, true).catch(() => {}) // still marked as unsent: the next visit sees to it
  }

  async commit(m: Mutation): Promise<void> {
    appendLog(this.keys.outbox, m)
    await this.flush()
  }

  pending(): Mutation[] { return readLog(this.keys.outbox) }
  clear(): void { writeJson(this.keys.outbox, []) }
  watch(onChange: (log: Mutation[]) => void): () => void { return watchLog(this.keys.outbox, onChange) }
  /** Before signing out: sends what is waiting, and says how many changes couldn't be. */
  async send(): Promise<number> {
    clearTimeout(this.pause)
    await this.sync()
    await this.flush()
    return this.pending().length + this.refused().length
  }
  subscribe(onChange: () => void): () => void { this.listeners.add(onChange); return () => { this.listeners.delete(onChange) } }

  refused(): Refused[] { return (readLog(this.keys.refused) as Refused[]).map(m => ({ ...m, why: Array.isArray(m.why) ? m.why.map(String) : [] })) }
  async retry(mid: string): Promise<void> {
    const found = this.refused().find(m => m.mid === mid)
    if (!found) return
    const { why: _why, ...m } = found; void _why
    // First in, then out, and only out once it's really stored: closing the page in between must not lose it.
    if (appendLog(this.keys.outbox, m as Mutation)) this.unrefuse([mid])
    else this.tell()
    await this.flush()
  }
  discard(mid: string): void { this.drop([mid]); this.unrefuse([mid]) }

  private unrefuse(mids: string[]): void { writeJson(this.keys.refused, readLog(this.keys.refused).filter(m => !mids.includes(m.mid))); this.tell() }

  private tell(): void { for (const f of this.listeners) f() }
  private setOffline(o: Offline | null): void {
    if (this.offline?.since === o?.since && !this.offline === !o) return
    this.offline = o
    this.tell()
  }
  private last(): Last | null {
    const v = readJson<Last | null>(this.keys.last, null)
    return v && !Number.isNaN(Date.parse(v.at)) && isSnapshot(v.snapshot) ? { ...v, snapshot: filled(v.snapshot) } : null
  }

  /** The acknowledged mids, or why the API refuses the content (a retry can't help). Throws on anything else. */
  private async post(list: Mutation[]): Promise<{ acked: string[] } | { why: string[] }> {
    const body = JSON.stringify(list)
    const res = await call('/mutations', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: AbortSignal.timeout(TIMEOUT_MS),
      keepalive: body.length < 15_000, // outlives a page that closes; browsers allow 64 kB of that at a time
    })
    if (res.status === 422) {
      const detail = ((await res.json().catch(() => null)) as { detail?: unknown } | null)?.detail
      return { why: Array.isArray(detail) ? detail.map(String) : [] }
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return { acked: ((await res.json()) as { acknowledged: string[] }).acknowledged }
  }

  /** Reads the outbox again first: this tab or another may have added to it while the request was out. */
  private drop(mids: string[]): void {
    const gone = new Set(mids)
    writeJson(this.keys.outbox, readLog(this.keys.outbox).filter(m => !gone.has(m.mid)))
  }

  /** The API has these now: they leave the outbox and join the saved copy. */
  private accept(sent: Mutation[], mids: string[]): void {
    const done = sent.filter(m => mids.includes(m.mid)), last = this.last()
    this.acked.push(...done)
    if (last) this.stamp = Date.now()
    if (last) writeJson(this.keys.last, { ...last, touched: this.stamp, snapshot: done.reduce(applyMutation, last.snapshot) } satisfies Last)
    this.drop(mids)
    if (this.refused().some(m => mids.includes(m.mid))) this.unrefuse(mids) // see retry()
  }

  /** One at a time; asking while one runs waits for that one. */
  private flush(): Promise<void> {
    if (this.sending) return this.sending
    return this.pending().length ? (this.sending = this.postAll()) : Promise.resolve()
  }
  private async postAll(): Promise<void> {
    try {
      const next = () => this.pending().slice(0, 500) // the API takes 2,000 at a time
      for (let sent = next(); sent.length; sent = next()) {
        const all = await this.post(sent)
        if ('acked' in all) {
          this.accept(sent, all.acked)
          if (!all.acked.length) return // nothing taken: wait for the next retry
          continue
        }
        // One bad change must not hold up the rest: send them one by one and set aside the refused.
        let stuck = false
        for (const m of sent) {
          const one = await this.post([m])
          if ('acked' in one) { this.accept([m], [m.mid]); continue }
          // No room to set it aside: it stays in the outbox too, or closing the page would lose it.
          if (appendLog(this.keys.refused, { ...m, why: one.why } as Refused)) this.drop([m.mid])
          else stuck = true
          console.warn(`[http source] the API refused a ${m.type}; kept in ${this.keys.refused}`)
          this.tell()
        }
        if (stuck) return // wait for the next retry
      }
    } catch (e) {
      console.warn(`[http source] POST ${BASE}/mutations failed (${String(e)}); ${this.pending().length} queued, retrying`)
      this.setOffline({ since: this.last()?.at ?? null })
    } finally { this.sending = null } // at once, not a tick later: a change made right after starts a send of its own
  }
}
