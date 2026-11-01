import type { Mutation, Snapshot } from './types.ts'

/** The only seam between the UI and wherever data lives. */
export interface DataSource {
  readonly name: string
  /** Base snapshot with no local mutations applied. */
  load(): Promise<Snapshot>
  /** Persist or forward one mutation. */
  commit(m: Mutation): Promise<void>
  /** Mutations a backend has not acknowledged yet. */
  pending(): Mutation[]
  /** Forget the local mutation log (mock: the stored log; http: the unsent outbox). */
  clear(): void
}
