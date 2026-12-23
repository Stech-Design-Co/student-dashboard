import type { CalendarItem } from '../../data/derive.ts'
import { addDays } from './dates.ts'

/** From this many events at once, a week column shows only the first ones and counts the rest. */
const CROWD = 6

export interface Placed { item: CalendarItem; top: number; height: number; lane: number; lanes: number; crowd: boolean }
/** The events a crowd leaves out, one block per stretch of time. */
export interface Rest { items: CalendarItem[]; top: number; height: number }

/** A day's timed items, clipped to [day, day + 24h) (an event crossing midnight shows on both days);
 *  overlapping groups split the width into equal lanes. top/height are % of the 24-hour column.
 *  show: how many lanes a crowd keeps; Infinity to never leave any out. keep: this one always shows (the open or new event). */
export function place(items: CalendarItem[], day: Date, show = Infinity, keep: (i: CalendarItem) => boolean = () => false): { placed: Placed[]; rest: Rest[] } {
  const d0 = day.getTime(), d1 = addDays(day, 1).getTime()
  const rows = items
    .filter(i => !i.allDay && i.startsAt.getTime() < d1 && i.endsAt.getTime() > d0)
    .map(item => {
      const s = (Math.max(item.startsAt.getTime(), d0) - d0) / 60_000
      const e = (Math.min(item.endsAt.getTime(), d1) - d0) / 60_000
      return { item, s, e: Math.min(1440, Math.max(e, s + 30)) }
    })
    .sort((a, b) => a.s - b.s || b.e - a.e)

  type Row = typeof rows[number]
  const placed: Placed[] = [], rest: Rest[] = []
  let group: { row: Row; lane: number }[] = []
  let groupEnd = -1
  const laneEnds: number[] = []
  const box = (s: number, e: number) => ({ top: s / 1440 * 100, height: (e - s) / 1440 * 100 })
  const flush = () => {
    const all = group.reduce((m, g) => Math.max(m, g.lane + 1), 1), crowd = all >= CROWD && show < all, lanes = crowd ? show : all
    // The one to keep trades lanes with the last one shown.
    const kept = crowd ? group.find(g => keep(g.row.item))?.lane ?? 0 : 0
    if (kept >= lanes) for (const g of group) g.lane = g.lane === kept ? lanes - 1 : g.lane === lanes - 1 ? kept : g.lane
    let out: { items: CalendarItem[]; s: number; e: number } | null = null
    const close = () => { if (out) rest.push({ items: out.items, ...box(out.s, out.e) }); out = null }
    for (const { row, lane } of group) {
      if (lane < lanes) { placed.push({ item: row.item, ...box(row.s, row.e), lane, lanes, crowd }); continue }
      if (out && row.s >= out.e) close()
      out = out ? { items: [...out.items, row.item], s: out.s, e: Math.max(out.e, row.e) } : { items: [row.item], s: row.s, e: row.e }
    }
    close()
    group = []; laneEnds.length = 0
  }
  for (const row of rows) {
    if (group.length && row.s >= groupEnd) flush()
    let lane = laneEnds.findIndex(end => end <= row.s)
    if (lane < 0) lane = laneEnds.length
    laneEnds[lane] = row.e
    group.push({ row, lane })
    groupEnd = Math.max(groupEnd, row.e)
  }
  if (group.length) flush()
  return { placed, rest }
}
