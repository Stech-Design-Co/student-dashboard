import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { DataSource } from './source.ts'
import type { Mutation, MutationInput, Snapshot } from './types.ts'
import { applyMutation } from './reduce.ts'
import { calendarItems, type CalendarItem } from './derive.ts'
import { readJson, uid, writeJson } from './storage.ts'

export type UsageStyle = 'bars' | 'gauge' | 'rings'
export type CalendarView = 'day' | '5day' | 'week' | 'month'
export type UsageMode = 'used' | 'left'
export type DoneList = 'assignments' | 'exams' | 'todos'
export type BackdropId = 'midnight' | 'graphite' | 'aurora' | 'ember' | 'ocean' | 'dusk' | 'mono' | 'pine' | 'wine' | 'steel'
export type PaneId = 'clear' | 'frost' | 'smoke' | 'slate' | 'tint'
export type AccentId = 'steel' | 'silver' | 'teal' | 'amber' | 'brass' | 'ice' | 'copper' | 'sage' | 'lavender' | 'coral'
export type ThemeId = 'atrium' | 'liquid'
export interface AtriumSettings { backdrop: BackdropId; pane: PaneId; intensity: number }
export interface UiPrefs { usageStyle: UsageStyle; calendarView: CalendarView; doneOpen: Record<DoneList, boolean>; theme: ThemeId; themes: { atrium: AtriumSettings }; accent: AccentId; usageMode: UsageMode; hiddenCalendars: string[]; hideAssignments: boolean; hideExams: boolean }
const UI_KEY = 'sd.ui.v2'
const UI_KEY_V1 = 'sd.ui.v1'
const ATRIUM_DEFAULT: AtriumSettings = { backdrop: 'midnight', pane: 'clear', intensity: 100 }
const UI_DEFAULT: UiPrefs = { usageStyle: 'bars', calendarView: 'week', doneOpen: { assignments: false, exams: false, todos: false }, theme: 'atrium', themes: { atrium: ATRIUM_DEFAULT }, accent: 'steel', usageMode: 'used', hiddenCalendars: [], hideAssignments: false, hideExams: false }
/** Which stored settings a theme reads and writes. Atrium Liquid shares Atrium's so the two compare like for like. */
const SETTINGS_OF: Record<ThemeId, keyof UiPrefs['themes']> = { atrium: 'atrium', liquid: 'atrium' }
export const settingsKey = (t: ThemeId): keyof UiPrefs['themes'] => SETTINGS_OF[t] ?? 'atrium'
const validTheme = (t: unknown): ThemeId => (typeof t === 'string' && Object.hasOwn(SETTINGS_OF, t) ? (t as ThemeId) : 'atrium')
const BACKDROP_IDS: readonly string[] = ['midnight', 'graphite', 'aurora', 'ember', 'ocean', 'dusk', 'mono', 'pine', 'wine', 'steel']
const PANE_IDS: readonly string[] = ['clear', 'frost', 'smoke', 'slate', 'tint']

interface UiV1 { usageStyle?: UsageStyle; calendarView?: CalendarView; accent?: AccentId; usageMode?: UsageMode; theme?: string; pane?: string; backdropIntensity?: number }

/** v2 wins if present; otherwise migrate v1 (left untouched); otherwise defaults. doneOpen is never restored. */
function loadUi(): UiPrefs {
  const v2 = readJson<Partial<UiPrefs> | null>(UI_KEY, null)
  if (v2) {
    return { ...UI_DEFAULT, ...v2, calendarView: (['day', '5day', 'week', 'month'] as unknown[]).includes(v2.calendarView) ? v2.calendarView! : 'week', theme: validTheme(v2.theme), themes: { atrium: { ...ATRIUM_DEFAULT, ...v2.themes?.atrium } },
      hiddenCalendars: Array.isArray(v2.hiddenCalendars) ? v2.hiddenCalendars.filter((x): x is string => typeof x === 'string') : [],
      hideAssignments: v2.hideAssignments === true, hideExams: v2.hideExams === true, doneOpen: { ...UI_DEFAULT.doneOpen } }
  }
  const v1 = readJson<UiV1 | null>(UI_KEY_V1, null)
  if (v1) {
    const { usageStyle, calendarView, accent, usageMode } = v1
    const defined = { usageStyle, calendarView, accent, usageMode }
    const prefs = Object.fromEntries(Object.entries(defined).filter(([, v]) => v !== undefined))
    return {
      ...UI_DEFAULT, ...prefs, theme: 'atrium', hiddenCalendars: [], doneOpen: { ...UI_DEFAULT.doneOpen },
      themes: { atrium: {
        backdrop: v1.theme && BACKDROP_IDS.includes(v1.theme) ? (v1.theme as BackdropId) : ATRIUM_DEFAULT.backdrop,
        pane: v1.pane && PANE_IDS.includes(v1.pane) ? (v1.pane as PaneId) : ATRIUM_DEFAULT.pane,
        intensity: typeof v1.backdropIntensity === 'number' ? v1.backdropIntensity : ATRIUM_DEFAULT.intensity,
      } },
    }
  }
  return { ...UI_DEFAULT, doneOpen: { ...UI_DEFAULT.doneOpen } }
}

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
  setBackdrop: (b: BackdropId) => void
  setPane: (p: PaneId) => void
  setBackdropIntensity: (n: number) => void
  toggleCalendar: (id: string) => void
  setHideAssignments: (b: boolean) => void
  setHideExams: (b: boolean) => void
}
const DataCtx = createContext<Ctx | null>(null)

/** Write into the active theme's own settings. */
const withTheme = (u: UiPrefs, patch: Partial<AtriumSettings>): UiPrefs => ({ ...u, themes: { ...u.themes, [settingsKey(u.theme)]: { ...u.themes[settingsKey(u.theme)], ...patch } } })

export function DataProvider({ source, children }: { source: DataSource; children: ReactNode }) {
  const [base, setBase] = useState<Snapshot | null>(null)
  const [log, setLog] = useState<Mutation[]>(() => source.pending())
  const [now, setNow] = useState(() => new Date())
  // doneOpen is deliberately not restored: Done sections start folded on every load.
  const [ui, setUi] = useState<UiPrefs>(loadUi)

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
    setBackdrop: backdrop => setUi(u => withTheme(u, { backdrop })),
    setPane: pane => setUi(u => withTheme(u, { pane })),
    setBackdropIntensity: intensity => setUi(u => withTheme(u, { intensity })),
    toggleCalendar: id => setUi(u => ({ ...u, hiddenCalendars: u.hiddenCalendars.includes(id) ? u.hiddenCalendars.filter(x => x !== id) : [...u.hiddenCalendars, id] })),
    setHideAssignments: hideAssignments => setUi(u => ({ ...u, hideAssignments })),
    setHideExams: hideExams => setUi(u => ({ ...u, hideExams })),
  }), [snapshot, dispatch, now, ui])

  if (!value) return null
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

const use = (): Ctx => { const c = useContext(DataCtx); if (!c) throw new Error('DataProvider missing'); return c }
export const useSnapshot = (): Snapshot => use().snapshot
export const useDispatch = (): Ctx['dispatch'] => use().dispatch
export const useNow = (): Date => use().now
export const useUi = () => { const { ui, setUsageStyle, setCalendarView, setDoneOpen, setTheme, setBackdrop, setAccent, setUsageMode, setPane, setBackdropIntensity, toggleCalendar, setHideAssignments, setHideExams } = use(); return { ui, setUsageStyle, setCalendarView, setDoneOpen, setTheme, setBackdrop, setAccent, setUsageMode, setPane, setBackdropIntensity, toggleCalendar, setHideAssignments, setHideExams } }

/** calendarItems(snapshot, now, hidden-from-prefs), memoized. Components should use this instead of calling calendarItems. */
export const useCalendarItems = (): CalendarItem[] => {
  const { snapshot, now, ui } = use()
  const { hiddenCalendars, hideAssignments, hideExams } = ui
  return useMemo(() => calendarItems(snapshot, now, { calendars: hiddenCalendars, assignments: hideAssignments, exams: hideExams }), [snapshot, now, hiddenCalendars, hideAssignments, hideExams])
}
