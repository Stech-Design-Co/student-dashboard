// Where Blueprint's panes stand on Home: columns of cells, each with its share. Pure, so scripts/layout.test.mjs can check it.
export const CELL_IDS = ['assignments', 'exams', 'todo', 'calendar', 'emails', 'usage', 'agenda'] as const
export type CellId = (typeof CELL_IDS)[number]
export interface Column { w: number; cells: { id: CellId; h: number }[] }
export type Layout = Column[]
export type Side = 'top' | 'bottom' | 'left' | 'right'
export type Dir = 'up' | 'down' | 'left' | 'right'

/** More would not fit a laptop. */
const MAX_COLS = 3
const HEIGHT: Partial<Record<CellId, number>> = { assignments: 2, emails: 2, calendar: 2 }

/** The same places, with the default sizes. */
export const sized = (l: { cells: { id: CellId }[] }[]): Layout =>
  l.map((c, i) => ({ w: c.cells.some(x => x.id === 'calendar') ? 2 : i ? 1.1 : 1.2, cells: c.cells.map(({ id }) => ({ id, h: HEIGHT[id] ?? 1 })) }))
export const DEFAULT_LAYOUT: Layout = sized([['assignments', 'exams', 'todo'], ['calendar'], ['emails', 'usage', 'agenda']].map(ids => ({ cells: ids.map(id => ({ id: id as CellId })) })))

export const places = (l: Layout): string => l.map(c => c.cells.map(x => x.id).join()).join('|')
export const spot = (l: Layout, id: CellId): [col: number, row: number] => { const c = l.findIndex(x => x.cells.some(y => y.id === id)); return [c, l[c].cells.findIndex(y => y.id === id)] }

/** What was saved, if it still makes sense: every pane exactly once. */
export function validLayout(v: unknown): Layout | null {
  const share = (n: unknown) => typeof n === 'number' && n > 0 && n <= 100
  if (!Array.isArray(v) || !v.length || v.length > MAX_COLS || !v.every(c => share(c?.w) && Array.isArray(c.cells) && c.cells.length && c.cells.every((x: { h?: unknown } | null) => share(x?.h)))) return null
  return (v as Layout).flatMap(c => c.cells.map(x => x.id)).sort().join() === [...CELL_IDS].sort().join() ? (v as Layout) : null
}

const without = (l: Layout, id: CellId): Layout => l.map(c => ({ ...c, cells: c.cells.filter(x => x.id !== id) })).filter(c => c.cells.length)

/** Beside a column only while there is room for one more. */
export const canSplit = (l: Layout, id: CellId): boolean => without(l, id).length < MAX_COLS

/** Drops a pane on one half of another: it takes that half. Left and right halve the whole column. Unchanged when it would end up where it was. */
export function move(l: Layout, id: CellId, at: CellId, side: Side): Layout {
  if (id === at) return l
  const next = without(l, id), [c, r] = spot(next, at), col = next[c]
  if (side === 'left' || side === 'right') {
    if (next.length >= MAX_COLS) return l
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
