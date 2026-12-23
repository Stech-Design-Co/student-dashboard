import type { Mutation, Snapshot } from './types.ts'

/** The backend can't be reached. since: when the data shown was loaded; null when nothing was ever saved, so it's sample data. */
export interface Offline { since: string | null }
/** A change the backend won't take, with its reasons. */
export type Refused = Mutation & { why: string[] }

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
}
