import type { MailText, Mutation, PastPlan, Snapshot } from './types.ts'
import type { Prefs } from './prefs.ts'

/** The backend can't be reached. since: when the data shown was loaded; null when no copy of it could be kept. */
export interface Offline { since: string | null }
/** A change the backend won't take, with its reasons. */
export type Refused = Mutation & { why: string[] }

/** Who you are, as the backend keeps it. null: not given. */
export interface Profile { name: string | null; school: string | null; timeZone: string | null }

/** The only seam between the UI and wherever data lives. */
export interface DataSource {
  readonly name: string
  /** Set while the backend does not answer; otherwise null. */
  readonly offline: Offline | null
  /** Base snapshot with no local mutations applied. */
  load(): Promise<Snapshot>
  /** Persist or forward one mutation. */
  commit(m: Mutation): Promise<void>
  /** Calls back with mutations made in another tab. Returns the unsubscribe. */
  watch(onChange: (log: Mutation[]) => void): () => void
  /** Mutations a backend has not acknowledged yet. */
  pending(): Mutation[]
  refused(): Refused[]
  /** Sends a refused change again. It stays in refused() if the answer is the same. */
  retry(mid: string): Promise<void>
  discard(mid: string): void
  /** Calls back when offline or refused() changes. Returns the unsubscribe. */
  subscribe(onChange: () => void): () => void
  /** Forget the local mutation log (mock: the stored log; http: the unsent outbox). */
  clear(): void
  /** Sends what is waiting; how many changes are still not with the backend. */
  send?(): Promise<number>
  /** The last profile the backend gave; null before the first. A source without one leaves your name in this browser. */
  readonly profile?: Profile | null
  /** null when saved, otherwise why not, in plain words. */
  saveProfile?(patch: Partial<Profile>): Promise<string | null>
  /** Keeps the display settings in step with the backend; a source without it leaves them in this browser.
   *  clean: a saved copy as the app reads it. changed: the local copy (UI_KEY) now holds something else. Returns the unsubscribe. */
  syncPrefs?(clean: (v: Prefs) => Prefs, changed: () => void): () => void
  /** An email in full; null if it has none, or is gone. Throws when the backend can't be reached. */
  mail(id: string): Promise<MailText | null>
  /** Your wording of its draft. null when saved, otherwise why not. */
  saveDraft(id: string, draft: string): Promise<string | null>
  /** Asks your agent for a draft of a reply, or for another one; null if none came. wish: what it should say, or what to change, in your words. A source without it has nobody to ask yet. */
  askDraft?(id: string, wish?: string): Promise<string | null>
  /** The plan as it stood at that moment. Throws when the backend can't be reached. */
  pastPlan(until: Date): Promise<PastPlan>
  /** The local copy has just been written. */
  savePrefs?(): void
  /** The display settings as the backend has them this moment; nothing here changes. Throws when it can't be reached. */
  peekPrefs?(): Promise<Prefs>
}
