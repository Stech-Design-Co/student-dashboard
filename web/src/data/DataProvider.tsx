import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { DataSource } from './source.ts'
import type { Mutation, MutationInput, Snapshot } from './types.ts'
import { applyMutation } from './reduce.ts'
import { readJson, uid, writeJson } from './storage.ts'

export type UsageStyle = 'bars' | 'gauge' | 'rings'
export type CalendarView = 'week' | 'month'
export type DoneList = 'assignments' | 'exams' | 'todos'
export interface UiPrefs { usageStyle: UsageStyle; calendarView: CalendarView; doneOpen: Record<DoneList, boolean> }
const UI_KEY = 'sd.ui.v1'
const UI_DEFAULT: UiPrefs = { usageStyle: 'bars', calendarView: 'week', doneOpen: { assignments: false, exams: false, todos: false } }

interface Ctx {
  snapshot: Snapshot
  dispatch: (m: MutationInput) => void
  now: Date
  ui: UiPrefs
  setUsageStyle: (s: UsageStyle) => void
  setCalendarView: (v: CalendarView) => void
  setDoneOpen: (list: DoneList, open: boolean) => void
}
const DataCtx = createContext<Ctx | null>(null)

export function DataProvider({ source, children }: { source: DataSource; children: ReactNode }) {
  const [base, setBase] = useState<Snapshot | null>(null)
  const [log, setLog] = useState<Mutation[]>(() => source.pending())
  const [now, setNow] = useState(() => new Date())
  const [ui, setUi] = useState<UiPrefs>(() => ({ ...UI_DEFAULT, ...readJson<Partial<UiPrefs>>(UI_KEY, {}), doneOpen: { ...UI_DEFAULT.doneOpen, ...readJson<Partial<UiPrefs>>(UI_KEY, {}).doneOpen } }))

  useEffect(() => { source.load().then(setBase) }, [source])
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t) }, [])
  useEffect(() => { writeJson(UI_KEY, ui) }, [ui])

  const snapshot = useMemo(() => (base ? log.reduce(applyMutation, base) : null), [base, log])

  const dispatch = useCallback((input: MutationInput) => {
    const m = { ...input, mid: uid(), at: new Date().toISOString() } as Mutation
    setLog(l => [...l, m]); void source.commit(m)
  }, [source])

  const value = useMemo<Ctx | null>(() => snapshot && ({
    snapshot, dispatch, now, ui,
    setUsageStyle: s => setUi(u => ({ ...u, usageStyle: s })),
    setCalendarView: v => setUi(u => ({ ...u, calendarView: v })),
    setDoneOpen: (list, open) => setUi(u => ({ ...u, doneOpen: { ...u.doneOpen, [list]: open } })),
  }), [snapshot, dispatch, now, ui])

  if (!value) return null
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

const use = (): Ctx => { const c = useContext(DataCtx); if (!c) throw new Error('DataProvider missing'); return c }
export const useSnapshot = (): Snapshot => use().snapshot
export const useDispatch = (): Ctx['dispatch'] => use().dispatch
export const useNow = (): Date => use().now
export const useUi = () => { const { ui, setUsageStyle, setCalendarView, setDoneOpen } = use(); return { ui, setUsageStyle, setCalendarView, setDoneOpen } }
