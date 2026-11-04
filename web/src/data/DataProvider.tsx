import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { DataSource } from './source.ts'
import type { Mutation, MutationInput, Snapshot } from './types.ts'
import { applyMutation } from './reduce.ts'
import { calendarItems, type CalendarItem } from './derive.ts'
import { readJson, uid, writeJson } from './storage.ts'

export type UsageStyle = 'bars' | 'gauge' | 'rings'
/** Saved share (15–85) of the panel above each column's drag handle; null = layout default. */
export type SplitKey = 'leftSplit' | 'centerSplit' | 'rightSplit'
export type CalendarView = 'day' | '5day' | 'week' | 'month'
export type UsageMode = 'used' | 'left'
export type DoneList = 'assignments' | 'exams' | 'todos'
export type BackdropId = 'midnight' | 'graphite' | 'aurora' | 'ember' | 'ocean' | 'dusk' | 'mono' | 'pine' | 'wine' | 'steel'
export type PaneId = 'clear' | 'frost' | 'smoke' | 'slate' | 'tint'
export type AccentId = 'steel' | 'silver' | 'teal' | 'amber' | 'brass' | 'ice' | 'copper' | 'sage' | 'lavender' | 'coral'
export type ThemeId = 'atrium' | 'liquid'
export interface AtriumSettings { backdrop: BackdropId; pane: PaneId; intensity: number; paneOpacity: Partial<Record<PaneId, number>> }
export interface UiPrefs { usageStyle: UsageStyle; calendarView: CalendarView; doneOpen: Record<DoneList, boolean>; theme: ThemeId; themes: { atrium: AtriumSettings }; accent: AccentId; usageMode: UsageMode; hiddenCalendars: string[]; hideAssignments: boolean; hideExams: boolean
  weekStart: 0 | 1; dayStartHour: number; dayEndHour: number; nowLine: boolean; usageWarn: number; usageCrit: number; leftSplit: number | null; centerSplit: number | null; rightSplit: number | null }
const UI_KEY = 'sd.ui.v2'
const UI_KEY_V1 = 'sd.ui.v1'
const ATRIUM_DEFAULT: AtriumSettings = { backdrop: 'midnight', pane: 'clear', intensity: 100, paneOpacity: {} }
const UI_DEFAULT: UiPrefs = { usageStyle: 'bars', calendarView: 'week', doneOpen: { assignments: false, exams: false, todos: false }, theme: 'atrium', themes: { atrium: ATRIUM_DEFAULT }, accent: 'steel', usageMode: 'used', hiddenCalendars: [], hideAssignments: false, hideExams: false, weekStart: 0, dayStartHour: 7, dayEndHour: 24, nowLine: true, usageWarn: 60, usageCrit: 80, leftSplit: null, centerSplit: null, rightSplit: null }
/** Which stored settings a theme reads and writes. Atrium Liquid shares Atrium's so the two compare like for like. */
const SETTINGS_OF: Record<ThemeId, keyof UiPrefs['themes']> = { atrium: 'atrium', liquid: 'atrium' }
export const settingsKey = (t: ThemeId): keyof UiPrefs['themes'] => SETTINGS_OF[t] ?? 'atrium'
const validTheme = (t: unknown): ThemeId => (typeof t === 'string' && Object.hasOwn(SETTINGS_OF, t) ? (t as ThemeId) : 'atrium')
const BACKDROP_IDS: readonly string[] = ['midnight', 'graphite', 'aurora', 'ember', 'ocean', 'dusk', 'mono', 'pine', 'wine', 'steel']
const PANE_IDS: readonly string[] = ['clear', 'frost', 'smoke', 'slate', 'tint']

interface UiV1 { usageStyle?: UsageStyle; calendarView?: CalendarView; accent?: AccentId; usageMode?: UsageMode; theme?: string; pane?: string; backdropIntensity?: number }

const isInt = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi
/** Out-of-range or wrong-type values fall back to defaults; the pairs are validated together (end - start >= 6, warn < crit). */
function validExtras(v: Partial<UiPrefs>): Pick<UiPrefs, 'weekStart' | 'dayStartHour' | 'dayEndHour' | 'nowLine' | 'usageWarn' | 'usageCrit' | SplitKey> {
  const d = UI_DEFAULT
  const hoursOk = isInt(v.dayStartHour, 0, 18) && isInt(v.dayEndHour, 6, 24) && v.dayEndHour - v.dayStartHour >= 6
  const thrOk = isInt(v.usageWarn, 1, 99) && isInt(v.usageCrit, 1, 99) && v.usageWarn < v.usageCrit
  return {
    weekStart: v.weekStart === 1 ? 1 : 0, nowLine: typeof v.nowLine === 'boolean' ? v.nowLine : d.nowLine,
    dayStartHour: hoursOk ? v.dayStartHour! : d.dayStartHour, dayEndHour: hoursOk ? v.dayEndHour! : d.dayEndHour,
    usageWarn: thrOk ? v.usageWarn! : d.usageWarn, usageCrit: thrOk ? v.usageCrit! : d.usageCrit,
    leftSplit: isInt(v.leftSplit, 15, 85) ? v.leftSplit : null,
    centerSplit: isInt(v.centerSplit, 15, 85) ? v.centerSplit : null,
    rightSplit: isInt(v.rightSplit, 15, 85) ? v.rightSplit : null,
  }
}

/** v2 wins if present; otherwise migrate v1 (left untouched); otherwise defaults. doneOpen is never restored. */
function loadUi(): UiPrefs {
  const v2 = readJson<Partial<UiPrefs> | null>(UI_KEY, null)
  if (v2) {
    return { ...UI_DEFAULT, ...v2, calendarView: (['day', '5day', 'week', 'month'] as unknown[]).includes(v2.calendarView) ? v2.calendarView! : 'week', theme: validTheme(v2.theme), themes: { atrium: { ...ATRIUM_DEFAULT, ...v2.themes?.atrium } },
      hiddenCalendars: Array.isArray(v2.hiddenCalendars) ? v2.hiddenCalendars.filter((x): x is string => typeof x === 'string') : [],
      hideAssignments: v2.hideAssignments === true, hideExams: v2.hideExams === true, ...validExtras(v2), doneOpen: { ...UI_DEFAULT.doneOpen } }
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
        paneOpacity: {},
      } },
    }
  }
  return { ...UI_DEFAULT, doneOpen: { ...UI_DEFAULT.doneOpen } }
}

interface Ctx {
  snapshot: Snapshot
  source: DataSource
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
  setPaneOpacity: (n: number) => void
  toggleCalendar: (id: string) => void
  setHideAssignments: (b: boolean) => void
  setHideExams: (b: boolean) => void
  setWeekStart: (w: 0 | 1) => void
  setDayHours: (start: number, end: number) => void
  setNowLine: (b: boolean) => void
  setSplit: (k: SplitKey, n: number | null) => void
  setUsageThresholds: (warn: number, crit: number) => void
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
    snapshot, source, dispatch, now, ui,
    setUsageStyle: s => setUi(u => ({ ...u, usageStyle: s })),
    setCalendarView: v => setUi(u => ({ ...u, calendarView: v })),
    setDoneOpen: (list, open) => setUi(u => ({ ...u, doneOpen: { ...u.doneOpen, [list]: open } })),
    setTheme: theme => setUi(u => ({ ...u, theme })),
    setAccent: accent => setUi(u => ({ ...u, accent })),
    setUsageMode: usageMode => setUi(u => ({ ...u, usageMode })),
    setBackdrop: backdrop => setUi(u => withTheme(u, { backdrop })),
    setPane: pane => setUi(u => withTheme(u, { pane })),
    setBackdropIntensity: intensity => setUi(u => withTheme(u, { intensity })),
    setPaneOpacity: n => setUi(u => { const s = u.themes[settingsKey(u.theme)]; return withTheme(u, { paneOpacity: { ...s.paneOpacity, [s.pane]: n } }) }),
    toggleCalendar: id => setUi(u => ({ ...u, hiddenCalendars: u.hiddenCalendars.includes(id) ? u.hiddenCalendars.filter(x => x !== id) : [...u.hiddenCalendars, id] })),
    setHideAssignments: hideAssignments => setUi(u => ({ ...u, hideAssignments })),
    setHideExams: hideExams => setUi(u => ({ ...u, hideExams })),
    setWeekStart: weekStart => setUi(u => ({ ...u, weekStart })),
    setDayHours: (dayStartHour, dayEndHour) => setUi(u => ({ ...u, dayStartHour, dayEndHour })),
    setNowLine: nowLine => setUi(u => ({ ...u, nowLine })),
    setSplit: (k, n) => setUi(u => ({ ...u, [k]: n })),
    setUsageThresholds: (usageWarn, usageCrit) => setUi(u => ({ ...u, usageWarn, usageCrit })),
  }), [snapshot, source, dispatch, now, ui])

  if (!value) return null
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

const use = (): Ctx => { const c = useContext(DataCtx); if (!c) throw new Error('DataProvider missing'); return c }
export const useSnapshot = (): Snapshot => use().snapshot
export const useDispatch = (): Ctx['dispatch'] => use().dispatch
export const useNow = (): Date => use().now
export const useUi = () => { const { snapshot: _s, source: _o, dispatch: _d, now: _n, ...rest } = use(); void _s; void _o; void _d; void _n; return rest }
/** The active DataSource (name, pending, clear). Re-renders with the snapshot, so counts refresh after commits. */
export const useSource = (): DataSource => use().source

/** calendarItems(snapshot, now, hidden-from-prefs), memoized. Components should use this instead of calling calendarItems. */
export const useCalendarItems = (): CalendarItem[] => {
  const { snapshot, now, ui } = use()
  const { hiddenCalendars, hideAssignments, hideExams } = ui
  return useMemo(() => calendarItems(snapshot, now, { calendars: hiddenCalendars, assignments: hideAssignments, exams: hideExams }), [snapshot, now, hiddenCalendars, hideAssignments, hideExams])
}
