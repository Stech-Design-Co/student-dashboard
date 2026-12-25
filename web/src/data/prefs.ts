/** The display settings as they are kept in step with the server: what changed, and how a change is laid over them.
 *  `merged` in api/app.py does the same, so keep the two alike. */
export type Prefs = Record<string, unknown>
/** The browser's own copy. index.html reads it before the first paint, so it stays the local one. */
export const UI_KEY = 'sd.ui.v2'
/** Merged key by key this many levels down (each theme's each setting, each list's order). Everything else is replaced whole. */
const DEEPER: Record<string, number> = { themes: 2, order: 1 }
/** Checked together when read (DataProvider), so they are sent together. */
const PAIRS = [['dayStartHour', 'dayEndHour'], ['usageWarn', 'usageCrit']]

export const isObject = (v: unknown): v is Prefs => !!v && typeof v === 'object' && !Array.isArray(v)

export const same = (a: unknown, b: unknown): boolean => a === b || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)
  && Object.keys({ ...a, ...b }).every(k => same((a as Prefs)[k], (b as Prefs)[k])))

const changes = (a: unknown, b: unknown, depth: number): unknown => (depth && isObject(a) && isObject(b)
  ? Object.fromEntries(Object.entries(b).filter(([k, v]) => !same(a[k], v)).map(([k, v]) => [k, changes(a[k], v, depth - 1)]))
  : b)

/** What to send so that `a` becomes `b`; null when they're alike. */
export function diff(a: Prefs, b: Prefs): Prefs | null {
  const out: Prefs = Object.fromEntries(Object.entries(b).filter(([k, v]) => !same(a[k], v)).map(([k, v]) => [k, changes(a[k], v, DEEPER[k] ?? 0)]))
  for (const pair of PAIRS) if (pair.some(k => k in out)) for (const k of pair) out[k] = b[k]
  return Object.keys(out).length ? out : null
}

const fold = (a: unknown, b: unknown, depth: number): unknown => (depth && isObject(a) && isObject(b)
  ? { ...a, ...Object.fromEntries(Object.entries(b).map(([k, v]) => [k, fold(a[k], v, depth - 1)])) }
  : b)

export const overlay = (a: Prefs, patch: Prefs): Prefs => ({ ...a, ...Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, fold(a[k], v, DEEPER[k] ?? 0)])) })
