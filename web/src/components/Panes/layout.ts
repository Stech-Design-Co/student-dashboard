// Where the panes stand, on Home and on the Emails page: columns of cells, each with its share. Pure, so scripts/layout.test.mjs can check it.
export const CELL_IDS = ['assignments', 'exams', 'todo', 'calendar', 'emails', 'usage', 'agenda'] as const
/** The Emails page's own: two lists, the open email, and your reply to it. */
export const MAIL_IDS = ['news', 'needs', 'mail', 'reply'] as const
export type CellId = (typeof CELL_IDS)[number] | (typeof MAIL_IDS)[number]
export interface Column { w: number; cells: { id: CellId; h: number }[] }
export type Layout = Column[]
export type Side = 'top' | 'bottom' | 'left' | 'right'
export type Dir = 'up' | 'down' | 'left' | 'right'

/** More would not fit a laptop. The Emails page's lists are narrow, so its four panes can stand side by side. */
const most = (l: Layout): number => (l.some(c => c.cells.some(x => x.id === 'mail')) ? 4 : 3)
/** Default shares: of a column (the calendar's, the first, any other; or by the widest pane in it) and of a pane in its column (1 unless said). */
export interface Sizes { cols: [calendar: number, first: number, other: number] | Partial<Record<CellId, number>>; cells: Partial<Record<CellId, number>> }
const BLUEPRINT: Sizes = { cols: [2, 1.2, 1.1], cells: { calendar: 2, agenda: 1.15, assignments: 1.25, exams: 0.88, todo: 0.95, emails: 1.62, usage: 0.72 } }
/** Measured from Atrium before its panes could move, so the default looks as it did. */
export const ATRIUM: Sizes = { cols: [5.6, 1, 1], cells: { assignments: 1.92, calendar: 2.78, usage: 1.1, agenda: 2, todo: 2 } }

/** Liquid keeps exams and usage in its sidebar, so Home has five panes. Sizes as before they could move. */
export const LIQUID: Sizes = { cols: [4.8, 1, 1], cells: { calendar: 3, assignments: 4, agenda: 3, todo: 3 } }

/** The same places, with the default sizes. */
export const sized = (l: { cells: { id: CellId }[] }[], { cols, cells }: Sizes = BLUEPRINT): Layout =>
  l.map((c, i) => ({ w: Array.isArray(cols) ? cols[c.cells.some(x => x.id === 'calendar') ? 0 : i ? 2 : 1] : Math.max(...c.cells.map(x => cols[x.id] ?? 1)), cells: c.cells.map(({ id }) => ({ id, h: cells[id] ?? 1 })) }))
const stand = (ids: CellId[][], sizes?: Sizes) => sized(ids.map(c => ({ cells: c.map(id => ({ id })) })), sizes)
/** School on the left, in the order you need it: today, what's due, exams. The rest on the right (the owner's own arrangement). */
export const DEFAULT_LAYOUT = stand([['agenda', 'assignments', 'exams'], ['calendar'], ['todo', 'emails', 'usage']])
export const ATRIUM_LAYOUT = stand([['assignments', 'exams'], ['calendar', 'emails'], ['usage', 'agenda', 'todo']], ATRIUM)

export const LIQUID_LAYOUT = stand([['calendar', 'emails'], ['assignments', 'agenda', 'todo']], LIQUID)

/** The Emails page. The owner's arrangement: what is only news at the far left, what needs you beside it, then the open email and the reply. */
export const EMAILS: Sizes = { cols: { news: 29, needs: 38, mail: 90, reply: 74 }, cells: { needs: 1.4, mail: 1.2 } }
export const EMAILS_LAYOUT = stand([['news'], ['needs'], ['mail'], ['reply']], EMAILS)

export const places = (l: Layout): string => l.map(c => c.cells.map(x => x.id).join()).join('|')
export const spot = (l: Layout, id: CellId): [col: number, row: number] => { const c = l.findIndex(x => x.cells.some(y => y.id === id)); return [c, l[c].cells.findIndex(y => y.id === id)] }

/** What was saved, if it still makes sense: every pane of `like` exactly once. */
export function validLayout(v: unknown, like: Layout = DEFAULT_LAYOUT): Layout | null {
  const ids = (l: Layout) => l.flatMap(c => c.cells.map(x => x.id)).sort().join()
  const share = (n: unknown) => typeof n === 'number' && n > 0 && n <= 100
  if (!Array.isArray(v) || !v.length || v.length > most(like) || !v.every(c => share(c?.w) && Array.isArray(c.cells) && c.cells.length && c.cells.every((x: { h?: unknown } | null) => share(x?.h)))) return null
  return ids(v as Layout) === ids(like) ? (v as Layout) : null
}

/** Atrium's old handles saved three splits: they carry over the first time its panes load. */
export const withSplits = (l: Layout, pairs: [CellId, CellId, number | null][]): Layout | null => (pairs.every(p => p[2] === null) ? null
  : l.map(c => ({ ...c, cells: c.cells.map(x => {
    const p = pairs.find(q => q[2] !== null && (q[0] === x.id || q[1] === x.id))
    if (!p) return x
    const both = c.cells.reduce((n, y) => (y.id === p[0] || y.id === p[1] ? n + y.h : n), 0)
    return { ...x, h: both * (x.id === p[0] ? p[2]! : 100 - p[2]!) / 100 }
  }) })))

const without = (l: Layout, id: CellId): Layout => l.map(c => ({ ...c, cells: c.cells.filter(x => x.id !== id) })).filter(c => c.cells.length)

/** Beside a column only while there is room for one more. */
export const canSplit = (l: Layout, id: CellId): boolean => without(l, id).length < most(l)

/** Drops a pane on one half of another: it takes that half. Left and right halve the whole column. Unchanged when it would end up where it was. */
export function move(l: Layout, id: CellId, at: CellId, side: Side): Layout {
  if (id === at) return l
  const next = without(l, id), [c, r] = spot(next, at), col = next[c]
  if (side === 'left' || side === 'right') {
    if (next.length >= most(l)) return l
    const w = col.w / 2
    next.splice(c, 1, { ...col, w }); next.splice(side === 'left' ? c : c + 1, 0, { w, cells: [{ id, h: 1 }] })
  } else {
    const h = col.cells[r].h / 2, cells = [...col.cells]
    cells[r] = { id: at, h }; cells.splice(side === 'top' ? r : r + 1, 0, { id, h })
    next[c] = { ...col, cells }
  }
  return places(next) === places(l) ? l : next
}

/** One step from the keyboard: past the neighbour above or below, or into the column beside it (a new one at the edge). */
export function step(l: Layout, id: CellId, dir: Dir): Layout {
  const [c, r] = spot(l, id), { cells } = l[c]
  if (dir === 'up' || dir === 'down') {
    const to = r + (dir === 'up' ? -1 : 1)
    if (!cells[to]) return l
    const swapped = [...cells]; [swapped[r], swapped[to]] = [cells[to], cells[r]]
    return l.map((x, i) => (i === c ? { ...x, cells: swapped } : x))
  }
  const beside = l[c + (dir === 'left' ? -1 : 1)]
  if (beside) return beside.cells[r] ? move(l, id, beside.cells[r].id, 'top') : move(l, id, beside.cells.at(-1)!.id, 'bottom')
  return cells.length > 1 ? move(l, id, cells[r ? 0 : 1].id, dir) : l
}
