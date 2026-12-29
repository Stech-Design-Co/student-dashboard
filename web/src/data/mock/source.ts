import type { DataSource, Refused } from '../source.ts'
import type { MailText, Mutation, PastPlan, Snapshot } from '../types.ts'
import { makeSnapshot } from './fixtures.ts'
import { MAIL, reply } from './mail.ts'
import { pastPlan } from './past.ts'
import { isState, withState } from './states.ts'
import { appendLog, readLog, watchLog } from '../log.ts'
import { writeJson } from '../storage.ts'

const LOG_KEY = 'sd.mutations.v1'

/** Mock fixtures + a localStorage mutation log. `?session=NN&weekly=NN` overrides usage for threshold checks;
 *  `?state=empty|busy|heavy|loading|error` shows that state. */
export class MockSource implements DataSource {
  readonly name = 'mock'
  readonly offline = null

  async load(): Promise<Snapshot> {
    const q = new URLSearchParams(location.search)
    const state = q.get('state')
    if (state === 'loading') return new Promise(() => {})
    if (state === 'error') throw new Error('mock load error')
    const base = makeSnapshot(new Date())
    const s = isState(state) ? withState(base, state) : base
    const override = (kind: 'five_hour' | 'seven_day', key: string) => {
      const v = Number(q.get(key)); if (!q.has(key) || Number.isNaN(v)) return
      const w = s.usage.windows.find(x => x.kind === kind); if (w) w.percentUsed = Math.max(0, Math.min(100, v))
    }
    override('five_hour', 'session'); override('seven_day', 'weekly')
    return s
  }
  /** Drafts you change last as long as the page. */
  private drafts = new Map<string, string>()
  async mail(id: string): Promise<MailText | null> {
    const mine = this.drafts.get(id)
    return MAIL[id] ? { ...MAIL[id], ...(mine !== undefined && { draft: mine, draftBy: MAIL[id].draftBy ?? 'Hermes', asked: undefined }) } : null
  }
  /** Takes as long as an agent might, in short. */
  async askDraft(id: string, wish?: string): Promise<string | null> {
    await new Promise(r => setTimeout(r, 4200))
    const came = reply(id, this.drafts.get(id) ?? MAIL[id]?.draft ?? null, wish)
    if (came) this.drafts.set(id, came)
    return came
  }
  async saveDraft(id: string, draft: string): Promise<string | null> { this.drafts.set(id, draft); return null }
  async pastPlan(until: Date): Promise<PastPlan> { return pastPlan(new Date(), until) }
  async commit(m: Mutation): Promise<void> { appendLog(LOG_KEY, m) }
  pending(): Mutation[] { return readLog(LOG_KEY) }
  clear(): void { writeJson(LOG_KEY, []) }
  // Nothing to reach, so nothing to refuse.
  refused(): Refused[] { return [] }
  async retry(): Promise<void> {}
  discard(): void {}
  subscribe(): () => void { return () => {} }
  watch(onChange: (log: Mutation[]) => void): () => void { return watchLog(LOG_KEY, onChange) }
}
