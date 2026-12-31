import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Handle } from '../Splitter.tsx'
import { CELL_IDS, MAIL_IDS, places, sized, spot, step, type CellId, type Column, type Dir, type Layout, type Sizes } from './layout.ts'
import { useLift } from './useLift.ts'
import './panes.css'

const NAME: Record<CellId, string> = { assignments: 'assignments', exams: 'exams', todo: 'to-do', calendar: 'calendar', emails: 'email highlights', usage: 'Claude usage', agenda: 'today’s plan', news: 'Just so you know', needs: 'Needs something from you', mail: 'open email', reply: 'reply' }
const PROPER: CellId[] = ['agenda', 'news', 'needs'] // named without "the"
const ARROWS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }

/** A page's cells, in columns: Home's, or the Emails page's. With onLayout, every line between them can be dragged, and every pane picked up by its top edge.
 *  A pane's contents live in a box of their own that is handed from cell to cell, so a move never rebuilds them:
 *  the week on screen and a half-typed to-do survive. */
export function Panes({ layout, sizes, className = '', cell, onLayout }: { layout: Layout; sizes?: Sizes; className?: string; cell: (id: CellId) => ReactNode; onLayout?: (l: Layout) => void }) {
  const grid = useRef<HTMLDivElement>(null)
  const boxes = useRef<Partial<Record<CellId, HTMLDivElement>>>({})
  const box = (id: CellId) => (boxes.current[id] ??= Object.assign(document.createElement('div'), { className: 'pn-pane' }))
  const ids = [...CELL_IDS, ...MAIL_IDS].filter(id => layout.some(c => c.cells.some(x => x.id === id)))
  const [said, say] = useState('')
  const after = useRef<(() => void)[]>([])

  /** Puts panes elsewhere. Moving a box in the page resets what was scrolled in it, so that is put back. */
  const arrange = (next: Layout, then?: () => void) => {
    if (next === layout) { then?.(); return }
    grid.current!.dataset.moved = '' // Atrium's panes fade in with the page; a pane that lands doesn't
    for (const id of ids) for (const el of box(id).querySelectorAll('*')) if (el.scrollTop || el.scrollLeft) {
      const [top, left] = [el.scrollTop, el.scrollLeft]
      after.current.push(() => el.scrollTo({ top, left, behavior: 'instant' }))
    }
    if (then) after.current.push(then)
    onLayout!(next)
  }
  /** Moving a box takes the cursor out of it; a layout can arrive from another device while you type. */
  const put = (el: HTMLElement, pane: HTMLElement) => {
    const typing = document.activeElement as HTMLElement | null
    el.append(pane)
    if (typing && pane.contains(typing)) typing.focus({ preventScroll: true })
  }
  const where = places(layout)
  useLayoutEffect(() => {
    for (const f of after.current.splice(0)) f()
    dispatchEvent(new Event('resize')) // the calendars button is pinned over its place, and that has moved
  }, [where])

  const { lift, land } = useLift(layout, box, arrange)
  const start = useRef(layout), moving = useRef(false) // start: as it was when the grip got the focus, for Escape
  const onKey = (e: React.KeyboardEvent<HTMLButtonElement>, id: CellId) => {
    const dir = ARROWS[e.key]
    if (!dir && e.key !== 'Escape') return
    e.preventDefault()
    const el = e.currentTarget, next = dir ? step(layout, id, dir) : start.current, [c, r] = spot(next, id)
    arrange(next, () => { moving.current = true; el.focus({ preventScroll: true }); moving.current = false })
    say(`${NAME[id]}: column ${c + 1} of ${next.length}, ${r + 1} of ${next[c].cells.length}`)
  }

  /** One line. `shares` are the group's, `put` writes new ones into the layout. */
  const handle = (i: number, shares: number[], put: (l: Layout, s: number[]) => Layout, defaults: (l: Layout) => number[], label: string, sideways: boolean) => {
    if (!onLayout) return null
    /** The group's shares (%) with this pair divided anew. The other panes get the size they have, so only this line moves.
     *  Shown exactly as saved: React leaves a style alone that it thinks hasn't changed. */
    const show = (el: HTMLElement, pct: number): number[] => {
      const all = [...el.parentElement!.children].filter((c): c is HTMLElement => !c.matches('.splitter'))
      const px = all.map(c => (sideways ? c.getBoundingClientRect().width : c.getBoundingClientRect().height)), both = px[i] + px[i + 1]
      px[i] = both * pct / 100; px[i + 1] = both - px[i]
      const sum = px.reduce((x, y) => x + y), out = px.map(n => Math.round(n / sum * 10_000) / 100)
      all.forEach((c, n) => { c.style.flexGrow = String(out[n]) })
      return out
    }
    return (
      <Handle label={label} sideways={sideways} value={Math.round(shares[i] / (shares[i] + shares[i + 1]) * 100)} show={show}
        save={(el, pct) => onLayout(put(layout, show(el, pct)))} reset={() => onLayout(put(layout, defaults(sized(layout, sizes))))} />
    )
  }
  const column = (i: number) => (layout[i].cells.length === 1 ? `${PROPER.includes(layout[i].cells[0].id) ? '' : 'the '}${NAME[layout[i].cells[0].id]}` : `the ${i === 0 ? 'left' : i === layout.length - 1 ? 'right' : 'middle'} column`)
  const cells = ({ cells: list }: Column, c: number) => list.map(({ id, h }, r) => (
    <Fragment key={id}>
      {r > 0 && handle(r - 1, list.map(x => x.h), (l, s) => l.map((x, n) => (n === c ? { ...x, cells: x.cells.map((y, m) => ({ ...y, h: s[m] })) } : x)), l => l[c].cells.map(x => x.h), `Resize ${NAME[list[r - 1].id]} and ${NAME[id]}`, false)}
      <div className={`pn-c ${id}`} style={{ flexGrow: h }} ref={el => { if (el && box(id).parentElement !== el) put(el, box(id)) }} />
    </Fragment>
  ))
  return (
    <div ref={grid} className={`pn-panes ${className}`}>
      {layout.map((col, c) => (
        <Fragment key={c}>
          {c > 0 && handle(c - 1, layout.map(x => x.w), (l, s) => l.map((x, n) => ({ ...x, w: s[n] })), l => l.map(x => x.w), `Resize ${column(c - 1)} and ${column(c)}`, true)}
          <div className="pn-col" style={{ flexGrow: col.w, ['--n' as string]: col.cells.length }}>{cells(col, c)}</div>
        </Fragment>
      ))}
      {/* After the cells, so each box is in the page before its contents measure themselves. */}
      {ids.map(id => createPortal(<>
        {onLayout && <button type="button" className="pn-grab" aria-label={`Move ${NAME[id]}`} aria-description="Arrow keys move this pane, Escape puts it back"
          onPointerDown={e => lift(e, id)} onFocus={() => { if (!moving.current) start.current = layout }} onKeyDown={e => onKey(e, id)} />}
        {cell(id)}
      </>, box(id), id))}
      {land}
      {onLayout && <p className="pn-said" role="status">{said}</p>}
    </div>
  )
}
