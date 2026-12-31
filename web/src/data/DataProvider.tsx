import { ARTS, type Art } from '../components/Blueprint/drift.ts'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { DataSource, Profile } from './source.ts'
import type { Calendar, Mutation, MutationInput, Snapshot } from './types.ts'
import { applyMutation } from './reduce.ts'
import { calendarItems, type CalendarItem } from './derive.ts'
import { me, mine, readJson, uid, writeJson } from './storage.ts'
import { same, UI_KEY, type Prefs } from './prefs.ts'
import { isHex, validRecent, type Hex } from '../components/Blueprint/accent.ts'
import { NAV_DEFAULT, validNavWidth } from '../components/Blueprint/nav.ts'
import { ATRIUM_LAYOUT, EMAILS_LAYOUT, LIQUID_LAYOUT, validLayout, withSplits, type Layout } from '../components/Panes/layout.ts'
import { BlueprintBoot } from '../components/Blueprint/BlueprintBoot.tsx'
import { LoadError } from '../components/LoadError.tsx'

export type UsageStyle = 'bars' | 'gauge' | 'rings'
/** Where Atrium's and Liquid's drag handles stood (15–85) before their panes could move: read once, into the layout. */
export type SplitKey = 'leftSplit' | 'centerSplit' | 'rightSplit' | 'trayTopSplit'
export type CalendarView = 'day' | '5day' | 'week' | 'month'
export type UsageMode = 'used' | 'left'
export type GroupBy = 'week' | 'class'
export type DoneList = 'assignments' | 'exams' | 'todos' | 'planner' | 'emails' | 'agenda' | 'highlights'
export type BackdropId = 'midnight' | 'graphite' | 'aurora' | 'ember' | 'ocean' | 'dusk' | 'mono' | 'pine' | 'wine' | 'steel'
export type PaneId = 'clear' | 'frost' | 'smoke' | 'slate' | 'tint'
export type AccentId = 'steel' | 'silver' | 'teal' | 'amber' | 'brass' | 'ice' | 'copper' | 'sage' | 'lavender' | 'coral'
export type ThemeId = 'atrium' | 'liquid' | 'blueprint'
export type LiquidSurfaceId = 'graphite' | 'charcoal' | 'slate' | 'stone'
export type LiquidAccentId = 'blue' | 'green' | 'indigo' | 'teal' | 'orange' | 'pink' | 'purple' | 'red' | 'yellow' | 'silver'
/** Claude usage in the collapsed sidebar. */
export type RailUsage = 'both' | 'rings' | 'bars' | 'nums'
export interface AtriumSettings { backdrop: BackdropId; pane: PaneId; intensity: number; paneLevel: Partial<Record<PaneId, number>>; /** Where the panes stand and how big they are; null = the default. */ layout: Layout | null }
export interface LiquidSettings { surface: LiquidSurfaceId; glass: number; accent: LiquidAccentId; sidebarOpen: boolean; examsOpen: boolean; calendarsOpen: boolean; railUsage: RailUsage; layout: Layout | null }
export type BlueprintAccentId = 'blue' | 'orange' | 'crimson' | 'gray'
export interface BlueprintSettings {
  mode: 'dark' | 'light'
  accent: BlueprintAccentId | Hex
  /** Colours you picked yourself, newest first. */
  recentAccents: Hex[]
  navOpen: boolean
  /** In rem, while it is open (Blueprint/nav.ts). */
  navWidth: number
  /** The moving characters: which, how strong (0 to 200%) and how fast (0 to 300%, 0 stands still). */
  art: Art; texture: number; speed: number
  /** How frosted the pop-ups are, 0 to 100. */
  glass: number
  /** Where the panes stand and how big they are, on Home and on the Emails page; null = the default. */
  layout: Layout | null; emailsLayout: Layout | null
}
/** Lists that sort themselves until you move something. */
export type OwnOrder = 'exams' | 'emails'
/** Emails: what a row shows, whether an agent may send a draft along, and which one by name; '' is the first (the server reads both too). */
export interface MailPrefs { mailRows: 'summary' | 'plain'; draftsAuto: boolean; draftsBy: string }
/** The daily plan: the hour a day begins (the server reads it too), what moves on to the next day, and the last day whose plan you have seen, YYYY-MM-DD. */
export interface PlanPrefs { planDayStart: 0 | 2 | 3; planUnfinished: 'roll' | 'clear'; planPastDue: 'roll' | 'clear'; planSeen: string | null }
export interface CalendarLook { name?: string; color?: string }
export interface UiPrefs extends MailPrefs, PlanPrefs { /** Yours, at the foot of Blueprint's sidebar. */ name: string; order: Record<OwnOrder, string[]>; usageStyle: UsageStyle; calendarView: CalendarView; doneOpen: Record<DoneList, boolean>; theme: ThemeId; themes: { atrium: AtriumSettings; liquid: LiquidSettings; blueprint: BlueprintSettings }; accent: AccentId; usageMode: UsageMode; hiddenCalendars: string[]; /** By calendar id: how you show it here. The calendar itself keeps its name and colour. */ calendarLooks: Record<string, CalendarLook>; hideAssignments: boolean; hideExams: boolean; assignmentsBy: GroupBy
  weekStart: 0 | 1; dayStartHour: number; dayEndHour: number; nowLine: boolean; usageWarn: number; usageCrit: number; leftSplit: number | null; centerSplit: number | null; rightSplit: number | null; trayTopSplit: number | null }
/** While the API can't be reached: how often to look whether it's back. */
const BACK_MS = 15_000
/** How old the data may get while the tab is on screen: an agent may be filling it. And when you come back to it. */
const FRESH_MS = 60_000, RETURN_MS = 10_000
const UI_KEY_V1 = 'sd.ui.v1'
/** How it looked last on this device, for the sign-in page. Nothing personal in it. */
export const LOOK_KEY = 'sd.look'
const ATRIUM_DEFAULT: AtriumSettings = { backdrop: 'midnight', pane: 'clear', intensity: 100, paneLevel: {}, layout: null }
const LIQUID_DEFAULT: LiquidSettings = { surface: 'graphite', glass: 50, accent: 'blue', sidebarOpen: true, examsOpen: false, calendarsOpen: false, railUsage: 'both', layout: null }
const BLUEPRINT_DEFAULT: BlueprintSettings = { mode: 'dark', accent: 'blue', recentAccents: [], navOpen: true, navWidth: NAV_DEFAULT, art: 'dunes', texture: 100, speed: 100, glass: 50, layout: null, emailsLayout: null }
export const validBlueprint = (v: Partial<BlueprintSettings> | undefined): BlueprintSettings => ({
  mode: v?.mode === 'light' ? 'light' : 'dark',
  accent: v?.accent && (isHex(v.accent) || ['orange', 'crimson', 'gray'].includes(v.accent)) ? v.accent : 'blue', recentAccents: validRecent(v?.recentAccents),
  navOpen: v?.navOpen !== false, navWidth: validNavWidth(v?.navWidth),
  art: v?.art && ARTS.includes(v.art) ? v.art : 'dunes', texture: isInt(v?.texture, 0, 200) ? v.texture : 100, speed: isInt(v?.speed, 0, 300) ? v.speed : 100, glass: isInt(v?.glass, 0, 100) ? v.glass : 50,
  layout: validLayout(v?.layout), emailsLayout: validLayout(v?.emailsLayout, EMAILS_LAYOUT),
})
const UI_DEFAULT: UiPrefs = { order: { exams: [], emails: [] }, usageStyle: 'bars', calendarView: 'week', doneOpen: { assignments: false, exams: false, todos: false, planner: false, emails: false, agenda: false, highlights: false }, theme: 'blueprint', name: '', themes: { atrium: ATRIUM_DEFAULT, liquid: LIQUID_DEFAULT, blueprint: BLUEPRINT_DEFAULT }, accent: 'steel', usageMode: 'used', hiddenCalendars: [], calendarLooks: {}, hideAssignments: false, hideExams: false, assignmentsBy: 'week', weekStart: 0, dayStartHour: 7, dayEndHour: 24, nowLine: true, usageWarn: 60, usageCrit: 80, mailRows: 'summary', draftsAuto: true, draftsBy: '', planDayStart: 3, planUnfinished: 'roll', planPastDue: 'clear', planSeen: null, leftSplit: null, centerSplit: null, rightSplit: null, trayTopSplit: null }
/** Atrium and Liquid are put away; their code stays. Only a build made with VITE_ALL_THEMES=1 has them and the theme picker (docs/dev.md): in any
 *  other this is `false` as it is written, and the build leaves out whatever stands behind it. Whoever saved one of them gets Blueprint. */
export const ALL_THEMES = import.meta.env.VITE_ALL_THEMES === '1'
const validTheme = (t: unknown): ThemeId => (ALL_THEMES && (t === 'liquid' || t === 'atrium') ? t : 'blueprint')
const validName = (v: unknown): string => (typeof v === 'string' ? v.trim().slice(0, 24) : '')
const BACKDROP_IDS: readonly string[] = ['midnight', 'graphite', 'aurora', 'ember', 'ocean', 'dusk', 'mono', 'pine', 'wine', 'steel']
const PANE_IDS: readonly string[] = ['clear', 'frost', 'smoke', 'slate', 'tint']

interface UiV1 { usageStyle?: UsageStyle; calendarView?: CalendarView; accent?: AccentId; usageMode?: UsageMode; theme?: string; pane?: string; backdropIntensity?: number }

const isInt = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi
const validLooks = (v: unknown): Record<string, CalendarLook> => Object.fromEntries(Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {}).flatMap(([id, l]: [string, Partial<CalendarLook> | null]) => {
  const look = { ...(typeof l?.name === 'string' && l.name.trim() && { name: l.name.trim().slice(0, 40) }), ...(isHex(l?.color) && { color: l.color }) }
  return Object.keys(look).length ? [[id, look]] : []
}))
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
const isShare = (n: unknown): n is number => typeof n === 'number' && n >= 15 && n <= 85
/** Out-of-range or wrong-type values fall back to defaults; the pairs are validated together (end - start >= 6, warn < crit). */
function validExtras(v: Partial<UiPrefs>): Pick<UiPrefs, 'weekStart' | 'dayStartHour' | 'dayEndHour' | 'nowLine' | 'usageWarn' | 'usageCrit' | SplitKey | keyof MailPrefs | keyof PlanPrefs> {
  const d = UI_DEFAULT
  const hoursOk = isInt(v.dayStartHour, 0, 18) && isInt(v.dayEndHour, 6, 24) && v.dayEndHour - v.dayStartHour >= 6
  const thrOk = isInt(v.usageWarn, 1, 99) && isInt(v.usageCrit, 1, 99) && v.usageWarn < v.usageCrit
  return {
    weekStart: v.weekStart === 1 ? 1 : 0, nowLine: typeof v.nowLine === 'boolean' ? v.nowLine : d.nowLine,
    dayStartHour: hoursOk ? v.dayStartHour! : d.dayStartHour, dayEndHour: hoursOk ? v.dayEndHour! : d.dayEndHour,
    usageWarn: thrOk ? v.usageWarn! : d.usageWarn, usageCrit: thrOk ? v.usageCrit! : d.usageCrit,
    mailRows: v.mailRows === 'plain' ? 'plain' : 'summary', draftsAuto: v.draftsAuto !== false, draftsBy: typeof v.draftsBy === 'string' ? v.draftsBy : '',
    planDayStart: v.planDayStart === 0 || v.planDayStart === 2 ? v.planDayStart : 3, planUnfinished: v.planUnfinished === 'clear' ? 'clear' : 'roll', planPastDue: v.planPastDue === 'roll' ? 'roll' : 'clear',
    planSeen: typeof v.planSeen === 'string' && /^\d{4}-\d\d-\d\d$/.test(v.planSeen) ? v.planSeen : null,
    leftSplit: isShare(v.leftSplit) ? v.leftSplit : null,
    centerSplit: isShare(v.centerSplit) ? v.centerSplit : null,
    rightSplit: isShare(v.rightSplit) ? v.rightSplit : null,
    trayTopSplit: isShare(v.trayTopSplit) ? v.trayTopSplit : null,
  }
}

/** Liquid's old handles: the calendar's, the one under the assignments, and the one between agenda and to-dos. */
function liquidSplits({ centerSplit, rightSplit, trayTopSplit: t }: Pick<UiPrefs, SplitKey>): Layout | null {
  const l = t === null ? LIQUID_LAYOUT : LIQUID_LAYOUT.map(c => (c.cells[0].id === 'assignments' ? { ...c, cells: c.cells.map((x, i) => ({ ...x, h: i ? (100 - t) / 2 : t })) } : c))
  return withSplits(l, [['calendar', 'emails', centerSplit], ['agenda', 'todo', rightSplit]]) ?? (t === null ? null : l)
}

/** A saved copy with anything missing or unreadable at its default. */
function readUi(v2: Partial<UiPrefs>): UiPrefs {
  const extras = validExtras(v2)
  return { ...UI_DEFAULT, ...v2, calendarView: (['day', '5day', 'week', 'month'] as unknown[]).includes(v2.calendarView) ? v2.calendarView! : 'week', theme: validTheme(v2.theme), name: validName(v2.name), themes: { atrium: { ...ATRIUM_DEFAULT, ...v2.themes?.atrium, paneLevel: v2.themes?.atrium?.paneLevel ?? {}, layout: validLayout(v2.themes?.atrium?.layout) ?? withSplits(ATRIUM_LAYOUT, [['assignments', 'exams', extras.leftSplit], ['calendar', 'emails', extras.centerSplit], ['agenda', 'todo', extras.rightSplit]]) }, liquid: { ...LIQUID_DEFAULT, ...v2.themes?.liquid, layout: validLayout(v2.themes?.liquid?.layout, LIQUID_LAYOUT) ?? liquidSplits(extras) }, blueprint: validBlueprint(v2.themes?.blueprint) },
    hiddenCalendars: strings(v2.hiddenCalendars), calendarLooks: validLooks(v2.calendarLooks), order: { exams: strings(v2.order?.exams), emails: strings(v2.order?.emails) },
    hideAssignments: v2.hideAssignments === true, hideExams: v2.hideExams === true, assignmentsBy: v2.assignmentsBy === 'class' ? 'class' : 'week', ...extras, doneOpen: { ...UI_DEFAULT.doneOpen } }
}

/** What follows you to other browsers: all but the name (it is in the profile) and which Done sections are open. */
const shared = (v: Prefs): Prefs => { const { name: _n, doneOpen: _d, ...rest } = readUi(v); void _n; void _d; return rest }

/** v2 wins if present; otherwise migrate v1 (left untouched); otherwise defaults. doneOpen is never restored. */
function loadUi(): UiPrefs {
  const v2 = readJson<Partial<UiPrefs> | null>(mine(UI_KEY), null)
  if (v2) return readUi(v2)
  const v1 = readJson<UiV1 | null>(mine(UI_KEY_V1), null)
  if (v1) {
    const { usageStyle, calendarView, accent, usageMode } = v1
    const defined = { usageStyle, calendarView, accent, usageMode }
    const prefs = Object.fromEntries(Object.entries(defined).filter(([, v]) => v !== undefined))
    return {
      ...UI_DEFAULT, ...prefs, theme: validTheme('atrium'), hiddenCalendars: [], doneOpen: { ...UI_DEFAULT.doneOpen },
      themes: { atrium: {
        backdrop: v1.theme && BACKDROP_IDS.includes(v1.theme) ? (v1.theme as BackdropId) : ATRIUM_DEFAULT.backdrop,
        pane: v1.pane && PANE_IDS.includes(v1.pane) ? (v1.pane as PaneId) : ATRIUM_DEFAULT.pane,
        intensity: typeof v1.backdropIntensity === 'number' ? v1.backdropIntensity : ATRIUM_DEFAULT.intensity,
        paneLevel: {}, layout: null,
      }, liquid: LIQUID_DEFAULT, blueprint: BLUEPRINT_DEFAULT },
    }
  }
  return { ...UI_DEFAULT, doneOpen: { ...UI_DEFAULT.doneOpen } }
}

interface Ctx {
  snapshot: Snapshot
  source: DataSource
  dispatch: (m: MutationInput) => void
  now: Date
  /** The source's data again, at once: for a change made past dispatch, as an undo on History is. */
  reload: () => void
  ui: UiPrefs
  setUsageStyle: (s: UsageStyle) => void
  setCalendarView: (v: CalendarView) => void
  setDoneOpen: (list: DoneList, open: boolean) => void
  setOrder: (list: OwnOrder, ids: string[]) => void
  setTheme: (t: ThemeId) => void
  /** null: this source keeps no profile, so only the name, in this browser. */
  profile: Profile | null
  /** null when saved, otherwise why not. */
  saveProfile: (patch: Partial<Profile>) => Promise<string | null>
  setAccent: (a: AccentId) => void
  setUsageMode: (m: UsageMode) => void
  setBackdrop: (b: BackdropId) => void
  setPane: (p: PaneId) => void
  setBackdropIntensity: (n: number) => void
  setPaneLevel: (n: number) => void
  setAtriumLayout: (l: Layout) => void
  setLiquid: (patch: Partial<LiquidSettings>) => void
  setBlueprint: (patch: Partial<BlueprintSettings>) => void
  toggleCalendar: (id: string) => void
  /** The calendars as they came, before your own names and colours. */
  realCalendars: Calendar[]
  setCalendarLook: (id: string, look: CalendarLook | null) => void
  setHideAssignments: (b: boolean) => void
  setHideExams: (b: boolean) => void
  setAssignmentsBy: (b: GroupBy) => void
  setWeekStart: (w: 0 | 1) => void
  setDayHours: (start: number, end: number) => void
  setNowLine: (b: boolean) => void
  setUsageThresholds: (warn: number, crit: number) => void
  setMailPrefs: (patch: Partial<MailPrefs>) => void
  setPlanPrefs: (patch: Partial<PlanPrefs>) => void
}
const DataCtx = createContext<Ctx | null>(null)

const withAtrium = (u: UiPrefs, patch: Partial<AtriumSettings>): UiPrefs => ({ ...u, themes: { ...u.themes, atrium: { ...u.themes.atrium, ...patch } } })

export function DataProvider({ source, children }: { source: DataSource; children: ReactNode }) {
  const [base, setBase] = useState<Snapshot | null>(null)
  const [log, setLog] = useState<Mutation[]>(() => source.pending())
  const [now, setNow] = useState(() => new Date())
  // doneOpen is deliberately not restored: Done sections start folded on every load.
  const [ui, setUi] = useState<UiPrefs>(loadUi)

  const [failed, setFailed] = useState(false)
  const [changed, bump] = useState(0) // the source's offline or refused() changed
  const logNow = useRef(log); logNow.current = log
  const asked = useRef(0)
  /** quiet: only look whether the API is back; until it is, what's on screen stays. */
  const load = useCallback((quiet = false) => {
    if (!quiet) setFailed(false)
    asked.current = Date.now()
    // The new base includes every change sent before now. Fold only the ones still waiting, and any made from here on.
    const waiting = new Set(source.pending().map(m => m.mid)), sent = new Set(logNow.current.map(m => m.mid).filter(id => !waiting.has(id)))
    source.load().then(s => {
      if (quiet && source.offline) return
      setBase(s); setLog(l => l.filter(m => !sent.has(m.mid)))
    }, () => { if (!quiet) setFailed(true) })
  }, [source])
  useEffect(() => load(), [load])
  useEffect(() => source.subscribe(() => {
    bump(n => n + 1)
    // A refused change leaves the screen; one that's tried again comes back.
    const back = source.pending(), out = new Set(source.refused().map(m => m.mid))
    for (const m of back) out.delete(m.mid) // being tried again
    setLog(l => { const have = new Set(l.map(m => m.mid)); return [...l.filter(m => !out.has(m.mid)), ...back.filter(m => !have.has(m.mid))] })
  }), [source])
  const offline = source.offline
  useEffect(() => {
    if (!offline) return
    const look = () => load(true), t = setInterval(look, BACK_MS)
    addEventListener('online', look)
    return () => { clearInterval(t); removeEventListener('online', look) }
  }, [offline, load])
  // A tab left open: fetch again every minute, and at once when you come back to it. A hidden tab doesn't ask.
  useEffect(() => {
    if (offline) return // looked after above
    const look = (age: number) => { if (document.visibilityState === 'visible' && Date.now() - asked.current >= age) load(true) }
    const t = setInterval(() => look(FRESH_MS), 15_000), back = () => look(RETURN_MS)
    document.addEventListener('visibilitychange', back); addEventListener('focus', back)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', back); removeEventListener('focus', back) }
  }, [offline, load])
  // Changes made in another tab: add the ones this tab doesn't have.
  useEffect(() => source.watch(more => setLog(l => {
    const have = new Set(l.map(m => m.mid)), fresh = more.filter(m => !have.has(m.mid))
    return fresh.length ? [...l, ...fresh] : l
  })), [source])
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 30_000); return () => clearInterval(t) }, [])
  useEffect(() => {
    const { doneOpen: _d, ...persisted } = ui; void _d
    writeJson(mine(UI_KEY), persisted)
    source.savePrefs?.()
    const { mode, accent, art, texture, speed } = ui.themes.blueprint
    if (me()) writeJson(LOOK_KEY, { mode, accent, art, texture, speed })
  }, [ui, source])
  // The saved copy was changed, by another tab or by the server's answer: take it, or the next change here would undo it.
  useEffect(() => {
    const adopt = () => setUi(u => { const next = { ...loadUi(), doneOpen: u.doneOpen }; return same(next, u) ? u : next })
    const other = (e: StorageEvent) => { if (e.key === mine(UI_KEY)) adopt() }
    addEventListener('storage', other)
    const stop = source.syncPrefs?.(shared, adopt)
    return () => { removeEventListener('storage', other); stop?.() }
  }, [source])

  const real = useMemo(() => (base ? log.reduce(applyMutation, base) : null), [base, log]), looks = ui.calendarLooks
  const snapshot = useMemo(() => real && { ...real, calendars: real.calendars.map(c => ({ ...c, name: looks[c.id]?.name || c.name, color: looks[c.id]?.color ?? c.color })) }, [real, looks])

  const dispatch = useCallback((input: MutationInput) => {
    const m = { ...input, mid: uid(), at: new Date().toISOString() } as Mutation
    setLog(l => [...l, m]); void source.commit(m)
  }, [source])

  const value = useMemo<Ctx | null>(() => snapshot && ({
    snapshot, source, dispatch, now,
    reload: () => load(true),
    ui: source.profile ? { ...ui, name: source.profile.name ?? '' } : ui,
    profile: source.saveProfile ? source.profile ?? { name: ui.name || null, school: null, timeZone: null } : null,
    saveProfile: async patch => {
      if (source.saveProfile) return source.saveProfile(patch)
      setUi(u => ({ ...u, name: validName(patch.name) }))
      return null
    },
    setUsageStyle: s => setUi(u => ({ ...u, usageStyle: s })),
    setCalendarView: v => setUi(u => ({ ...u, calendarView: v })),
    setDoneOpen: (list, open) => setUi(u => ({ ...u, doneOpen: { ...u.doneOpen, [list]: open } })),
    setOrder: (list, ids) => setUi(u => ({ ...u, order: { ...u.order, [list]: ids } })),
    setTheme: theme => setUi(u => ({ ...u, theme })),
    setAccent: accent => setUi(u => ({ ...u, accent })),
    setUsageMode: usageMode => setUi(u => ({ ...u, usageMode })),
    setBackdrop: backdrop => setUi(u => withAtrium(u, { backdrop })),
    setPane: pane => setUi(u => withAtrium(u, { pane })),
    setBackdropIntensity: intensity => setUi(u => withAtrium(u, { intensity })),
    setPaneLevel: n => setUi(u => withAtrium(u, { paneLevel: { ...u.themes.atrium.paneLevel, [u.themes.atrium.pane]: n } })),
    setAtriumLayout: layout => setUi(u => withAtrium(u, { layout })),
    setLiquid: patch => setUi(u => ({ ...u, themes: { ...u.themes, liquid: { ...u.themes.liquid, ...patch } } })),
    setBlueprint: patch => setUi(u => ({ ...u, themes: { ...u.themes, blueprint: { ...u.themes.blueprint, ...patch } } })),
    realCalendars: real!.calendars,
    setCalendarLook: (id, look) => setUi(u => { const { [id]: _was, ...rest } = u.calendarLooks; void _was; return { ...u, calendarLooks: look ? { ...rest, [id]: look } : rest } }),
    toggleCalendar: id => setUi(u => ({ ...u, hiddenCalendars: u.hiddenCalendars.includes(id) ? u.hiddenCalendars.filter(x => x !== id) : [...u.hiddenCalendars, id] })),
    setHideAssignments: hideAssignments => setUi(u => ({ ...u, hideAssignments })),
    setHideExams: hideExams => setUi(u => ({ ...u, hideExams })),
    setAssignmentsBy: assignmentsBy => setUi(u => ({ ...u, assignmentsBy })),
    setWeekStart: weekStart => setUi(u => ({ ...u, weekStart })),
    setDayHours: (dayStartHour, dayEndHour) => setUi(u => ({ ...u, dayStartHour, dayEndHour })),
    setNowLine: nowLine => setUi(u => ({ ...u, nowLine })),
    setUsageThresholds: (usageWarn, usageCrit) => setUi(u => ({ ...u, usageWarn, usageCrit })),
    setMailPrefs: patch => setUi(u => ({ ...u, ...patch })),
    setPlanPrefs: patch => setUi(u => ({ ...u, ...patch })),
  }), [snapshot, source, dispatch, now, load, ui, changed]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!value) return ui.theme === 'blueprint' ? <BlueprintBoot bp={ui.themes.blueprint} failed={failed} onRetry={() => load()} /> : failed ? <LoadError ui={ui} onRetry={() => load()} /> : null
  return <DataCtx.Provider value={value}>{children}</DataCtx.Provider>
}

const use = (): Ctx => { const c = useContext(DataCtx); if (!c) throw new Error('DataProvider missing'); return c }
export const useSnapshot = (): Snapshot => use().snapshot
export const useDispatch = (): Ctx['dispatch'] => use().dispatch
export const useNow = (): Date => use().now
export const useReload = (): Ctx['reload'] => use().reload
export const useUi = () => { const { snapshot: _s, source: _o, dispatch: _d, now: _n, ...rest } = use(); void _s; void _o; void _d; void _n; return rest }
/** The active DataSource (name, pending, clear). Re-renders with the snapshot, so counts refresh after commits. */
export const useSource = (): DataSource => use().source

/** calendarItems(snapshot, now, hidden-from-prefs, month), memoized. Components should use this instead of calling calendarItems.
 *  around: a day in the month on screen. */
export const useCalendarItems = (around: Date): CalendarItem[] => {
  const { snapshot, now, ui } = use()
  const { hiddenCalendars, hideAssignments, hideExams } = ui
  const month = new Date(around.getFullYear(), around.getMonth(), 15).getTime()
  return useMemo(() => calendarItems(snapshot, now, { calendars: hiddenCalendars, assignments: hideAssignments, exams: hideExams }, new Date(month)), [snapshot, now, hiddenCalendars, hideAssignments, hideExams, month])
}
