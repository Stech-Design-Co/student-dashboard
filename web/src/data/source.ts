import type { Mutation, Snapshot } from './types.ts'

/** The only seam between the UI and wherever data lives. */
export interface DataSource {
  readonly name: string
  /** True when the last load fell back to sample data because the backend did not answer. */
  readonly offline?: boolean
  /** Base snapshot with no local mutations applied. */
  load(): Promise<Snapshot>
  /** Persist or forward one mutation. */
  commit(m: Mutation): Promise<void>
  /** Calls back with mutations made in another tab. Returns the unsubscribe. */
  watch(onChange: (log: Mutation[]) => void): () => void
  /** Mutations a backend has not acknowledged yet. */
  pending(): Mutation[]
  /** Forget the local mutation log (mock: the stored log; http: the unsent outbox). */
  clear(): void
}
