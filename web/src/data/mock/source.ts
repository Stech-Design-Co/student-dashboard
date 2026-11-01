import type { DataSource } from '../source.ts'
import type { Mutation, Snapshot } from '../types.ts'
import { makeSnapshot } from './fixtures.ts'
import { readJson, writeJson } from '../storage.ts'

const LOG_KEY = 'sd.mutations.v1'

/** Mock fixtures + a localStorage mutation log. `?session=NN&weekly=NN` overrides usage for threshold checks. */
export class MockSource implements DataSource {
  readonly name = 'mock'
  private log: Mutation[] = readJson<Mutation[]>(LOG_KEY, [])

  async load(): Promise<Snapshot> {
    const s = makeSnapshot(new Date())
    const q = new URLSearchParams(location.search)
    const override = (kind: 'five_hour' | 'seven_day', key: string) => {
      const v = Number(q.get(key)); if (!q.has(key) || Number.isNaN(v)) return
      const w = s.usage.windows.find(x => x.kind === kind); if (w) w.percentUsed = Math.max(0, Math.min(100, v))
    }
    override('five_hour', 'session'); override('seven_day', 'weekly')
    return s
  }
  async commit(m: Mutation): Promise<void> { this.log = [...this.log, m]; writeJson(LOG_KEY, this.log) }
  pending(): Mutation[] { return this.log }
  clear(): void { this.log = []; writeJson(LOG_KEY, []) }
}
