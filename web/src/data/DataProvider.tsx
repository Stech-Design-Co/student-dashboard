import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { DataSource } from './source.ts'
import type { Mutation, MutationInput, Snapshot } from './types.ts'
import { applyMutation } from './reduce.ts'
import { readJson, uid, writeJson } from './storage.ts'

export type UsageStyle = 'bars' | 'gauge' | 'rings'
export type CalendarView = 'day' | 'week' | 'month'
export type UsageMode = 'used' | 'left'
export type DoneList = 'assignments' | 'exams' | 'todos'
export type ThemeId = 'midnight' | 'graphite' | 'aurora' | 'ember' | 'ocean' | 'dusk' | 'mono' | 'pine' | 'wine' | 'steel'
export type PaneId = 'clear' | 'frost' | 'smoke' | 'slate' | 'tint'
export type AccentId = 'steel' | 'silver' | 'teal' | 'amber' | 'brass' | 'ice' | 'copper' | 'sage' | 'lavender' | 'coral'
export interface UiPrefs { usageStyle: UsageStyle; calendarView: CalendarView; doneOpen: Record<DoneList, boolean>; theme: ThemeId; accent: AccentId; pane: PaneId; usageMode: UsageMode; backdropIntensity: number }
const UI_KEY = 'sd.ui.v1'
const UI_DEFAULT: UiPrefs = { usageStyle: 'bars', calendarView: 'week', doneOpen: { assignments: false, exams: false, todos: false }, theme: 'midnight', accent: 'steel', pane: 'clear', usageMode: 'used', backdropIntensity: 100 }

interface Ctx {
  snapshot: Snapshot
  dispatch: (m: MutationInput) => void
  now: Date
  ui: UiPrefs
  setUsageStyle: (s: UsageStyle) => void
  setCalendarView: (v: CalendarView) => void
  setDoneOpen: (list: DoneList, open: boolean) => void
  setTheme: (t: ThemeId) => void
  setAccent: (a: AccentId) => void
  setUsageMode: (m: UsageMode) => void
  setPane: (p: PaneId) => void
  setBackdropIntensity: (n: number) => void
}
const DataCtx = createContext<Ctx | null>(null)

export function DataProvider({ source, children }: { source: DataSource; children: ReactNode }) {
  const [base, setBase] = useState<Snapshot | null>(null)
  const [log, setLog] = useState<Mutation[]>(() => source.pending())
  const [now, setNow] = useState(() => new Date())
  // doneOpen is deliberately not restored: Done sections start folded on every load.
  const [ui, setUi] = useState<UiPrefs>(() => ({ ...UI_DEFAULT, ...readJson<Partial<UiPrefs>>(UI_KEY, {}), doneOpen: { ...UI_DEFAULT.doneOpen } }))

  useEffect(() => { source.load().then(setBase) }, [source])
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t) }, [])
  useEffect(() => { const { doneOpen: _d, ...persisted } = ui; void _d; writeJson(UI_KEY, persisted) }, [ui])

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
    setTheme: theme => setUi(u => ({ ...u, theme })),
    setAccent: accent => setUi(u => ({ ...u, accent })),
    setUsageMode: usageMode => setUi(u => ({ ...u, usageMode })),
    setPane: pane => setUi(u => ({ ...u, pane })),
    setBackdropIntensity: backdropIntensity => setUi(u => ({ ...u, backdropIntensity })),
  }), [snapshot, dispatch, now, ui])

  if (!value) return null
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

const use = (): Ctx => { const c = useContext(DataCtx); if (!c) throw new Error('DataProvider missing'); return c }
export const useSnapshot = (): Snapshot => use().snapshot
export const useDispatch = (): Ctx['dispatch'] => use().dispatch
export const useNow = (): Date => use().now
export const useUi = () => { const { ui, setUsageStyle, setCalendarView, setDoneOpen, setTheme, setAccent, setUsageMode, setPane, setBackdropIntensity } = use(); return { ui, setUsageStyle, setCalendarView, setDoneOpen, setTheme, setAccent, setUsageMode, setPane, setBackdropIntensity } }
