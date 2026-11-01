const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** Local midnight of the Sunday on or before d. */
export const startOfWeek = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay())

export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

/** Same day-of-month shifted by n months, clamped to the target month's last day. */
export const addMonths = (d: Date, n: number): Date => {
  const first = new Date(d.getFullYear(), d.getMonth() + n, 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last))
}

export const sameDay = (a: Date, b: Date): boolean =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

/** Cells for the anchor's month: leading/trailing nulls pad to whole Sunday-based weeks (length is 35 or 42). */
export const monthGrid = (anchor: Date): (Date | null)[] => {
  const y = anchor.getFullYear(), m = anchor.getMonth()
  const lead = new Date(y, m, 1).getDay()
  const days = new Date(y, m + 1, 0).getDate()
  const cells: (Date | null)[] = []
  for (let i = 0; i < lead; i++) cells.push(null)
  for (let d = 1; d <= days; d++) cells.push(new Date(y, m, d))
  while (cells.length % 7 !== 0) cells.push(null)
  return cells
}

/** "Nov 1 – 7, 2026", or "Oct 26 – Nov 1, 2026" when the week crosses months (en dash, year once). */
export const weekTitle = (anchor: Date): string => {
  const s = startOfWeek(anchor), e = addDays(s, 6)
  const left = `${MON[s.getMonth()]} ${s.getDate()}`
  const right = s.getMonth() === e.getMonth() ? `${e.getDate()}` : `${MON[e.getMonth()]} ${e.getDate()}`
  const yr = s.getFullYear() === e.getFullYear() ? `${e.getFullYear()}` : `${e.getFullYear()}`
  return s.getFullYear() === e.getFullYear() ? `${left} – ${right}, ${yr}` : `${left}, ${s.getFullYear()} – ${right}, ${yr}`
}

export const monthTitle = (anchor: Date): string => `${MONTH[anchor.getMonth()]} ${anchor.getFullYear()}`

const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
/** "Sunday, Nov 1, 2026" */
export const dayTitle = (d: Date): string => `${DAY[d.getDay()]}, ${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`
