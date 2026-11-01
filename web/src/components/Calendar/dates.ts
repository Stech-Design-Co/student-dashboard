const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Local midnight of the week start (0 = Sunday, 1 = Monday) on or before d. */
export const startOfWeek = (d: Date, ws: 0 | 1 = 0): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() - ws + 7) % 7))

/** Column headers starting at the week start. */
export const weekdays = (names: readonly string[], ws: 0 | 1): string[] => [...names.slice(ws), ...names.slice(0, ws)]

/** Hour-of-day label for the axis and the hour pickers: "12 AM", "7 AM", "Noon", "10 PM". */
export const hourLabel = (h: number): string => (h % 24 === 0 ? '12 AM' : h === 12 ? 'Noon' : `${h % 12} ${h < 12 ? 'AM' : 'PM'}`)

export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** Same day-of-month shifted by n months, clamped to the target month's last day. */
export const addMonths = (d: Date, n: number): Date => {
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last))
}

export const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** Cells for the anchor's month: leading/trailing nulls pad to whole weeks (length is 35 or 42). */
export const monthGrid = (anchor: Date, ws: 0 | 1 = 0): (Date | null)[] => {
  const y = anchor.getFullYear(), m = anchor.getMonth()
  const lead = (new Date(y, m, 1).getDay() - ws + 7) % 7
  const days = new Date(y, m + 1, 0).getDate()
  const cells: (Date | null)[] = []
  for (let i = 0; i < lead; i++) cells.push(null)
  for (let d = 1; d <= days; d++) cells.push(new Date(y, m, d))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

/** "Nov 1 – 7, 2026", or "Oct 26 – Nov 1, 2026" when the range crosses months (en dash, year once unless it crosses years). */
export const rangeTitle = (start: Date, days: number): string => {
  const s = start, e = addDays(s, days - 1)
  const left = `${MON[s.getMonth()]} ${s.getDate()}`
  const right = s.getMonth() === e.getMonth() ? `${e.getDate()}` : `${MON[e.getMonth()]} ${e.getDate()}`
  return s.getFullYear() === e.getFullYear() ? `${left} – ${right}, ${e.getFullYear()}` : `${left}, ${s.getFullYear()} – ${right}, ${e.getFullYear()}`
}

export const weekTitle = (anchor: Date, ws: 0 | 1 = 0): string => rangeTitle(startOfWeek(anchor, ws), 7)

export const monthTitle = (anchor: Date): string => `${MONTH[anchor.getMonth()]} ${anchor.getFullYear()}`

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** "Sunday, Nov 1, 2026" */
export const dayTitle = (d: Date): string => `${DAY[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`

const MONTH_FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** "Monday, November 2" (screen-reader label for a day's events) */
export const dayLabel = (d: Date): string => `${DAY[d.getDay()]}, ${MONTH_FULL[d.getMonth()]} ${d.getDate()}`

/** ISO 8601 with the local offset (the contract's timestamp shape). */
export const isoLocal = (d: Date): string => {
  const off = -d.getTimezoneOffset(); const sign = off >= 0 ? '+' : '-'
  const p = (n: number) => String(Math.abs(n)).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${sign}${p(Math.trunc(off / 60))}:${p(off % 60)}`
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** "Mon, Nov 9" */
export const shortDay = (d: Date): string => `${DAY_SHORT[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}`
/** "Monday, Nov 9" */
export const longDay = (d: Date): string => `${DAY[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}`

/** Six weeks around the anchor's month, adjacent-month days included (42 dates). */
export const miniGrid = (anchor: Date, ws: 0 | 1 = 0): Date[] => {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1)
  const start = startOfWeek(first, ws)
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}
