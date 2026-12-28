import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useNow, useReload, useSnapshot, useSource } from '../../data/DataProvider.tsx'
import { dayDiff, fmtClock, fmtShortDate } from '../../data/derive.ts'
import { bySeries, counts, groupName, nameOf, sign, who, words, type Deleted, type Entry, type Keep, type Run, type Undone } from '../../data/history.ts'
import { request } from '../../data/session.ts'
import { Act, landing, Twice } from '../Actions.tsx'
import { Drift } from '../Blueprint/Drift.tsx'
import { Panel } from '../Panel.tsx'
import { Segmented } from '../Segmented.tsx'

/* The History page (only with the server): what changed and who changed it, taking it back, and what was deleted. */

export function HistoryPage() {
  const [view, setView] = useState<'changes' | 'deleted'>('changes')
  return (
    <Panel title="History" grow className="pg-main hy" right={<Segmented small ariaLabel="Show" value={view} onChange={setView} options={[{ id: 'changes', label: 'Changes', ariaLabel: 'Changes' }, { id: 'deleted', label: 'Deleted', ariaLabel: 'Deleted' }]} />}>
      {view === 'changes' ? <Changes /> : <DeletedItems />}
    </Panel>
  )
}

/** "Today", "Yesterday", "Mon, Dec 21" */
function dayName(iso: string, now: Date): string {
  const d = new Date(iso), n = dayDiff(d, now)
  return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) })
}
const clock = (iso: string) => fmtClock(new Date(iso))
/** A single meeting inside a folded series is told apart by its day. */
const meeting = (e: Entry) => `${nameOf(e)}, ${fmtShortDate((e.after ?? e.before)!.startsAt)}`
/** Which folded series are open. */
function useFolds() {
  const [open, setOpen] = useState<number[]>([])
  return { isOpen: (g: Entry[]) => open.includes(g[0].id), flip: (g: Entry[]) => setOpen(o => (o.includes(g[0].id) ? o.filter(x => x !== g[0].id) : [...o, g[0].id])) }
}
const Fold = ({ name, open, onClick }: { name: string; open: boolean; onClick: () => void }) => <button type="button" className="hy-fold" aria-expanded={open} onClick={onClick}>{name}</button>
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`

interface Said { text: string; left?: Undone['left'] }
const report = ({ undone, left }: Undone): Said =>
  ({ text: left.length ? `${undone} undone, ${left.length} left alone` : undone ? `${undone} undone` : 'Nothing to undo: it is that way already.', left })

/** The list from the server: asked for as the page opens, after what is still waiting here has gone, so it holds that too.
 *  The dashboard's own data with it: names in the list are looked up there. */
function useList(load: () => Promise<void>) {
  const source = useSource(), reload = useReload()
  const fresh = useRef(reload); fresh.current = reload
  useEffect(() => { void (async () => { await source.send?.(); fresh.current(); await load() })() }, [source, load])
}

/** A change made here. What is waiting goes first, or it would land on top; afterwards the dashboard and the list are asked for again. */
function useChange(load: () => Promise<void>) {
  const source = useSource(), reload = useReload()
  const [said, setSaid] = useState<Said>({ text: '' })
  const busy = useRef(false)
  /** not: what didn't happen, when the change can't be made. */
  const change = async <T,>(not: string, method: string, path: string, body: unknown, done: (data: T) => Said) => {
    if (busy.current) return
    busy.current = true
    setSaid({ text: 'Working…' })
    try {
      const waiting = (await source.send?.()) ?? 0
      if (waiting) return setSaid({ text: `${many(waiting, 'change hasn’t', 'changes haven’t')} reached the server yet, so ${not}.` })
      const got = await request<T>(method, path, body)
      if (got.ok) reload()
      if (got.ok || got.status) await load() // not heard at all: what is on screen stays
      setSaid(got.ok ? done(got.data) : { text: got.text }) // once the list shows it
    } finally { busy.current = false }
  }
  return { change, say: setSaid, said }
}

const Result = ({ said }: { said: Said }) => (<>
  {said.text && <p>{said.text}</p>}
  {!!said.left?.length && <ul>{said.left.map((l, i) => <li key={i}>{l.title}, {l.why}</li>)}</ul>}
</>)
/** The one line that says what happened, under the list. Always there, or a screen reader wouldn't hear it change. heard: it stands beside what was pressed, so here it is only heard. */
const Status = ({ said, heard }: { said: Said; heard?: boolean }) => <div className={heard ? 'sr-only' : 'hy-said'} role="status"><Result said={said} /></div>

/** Couldn't be loaded. What was loaded before stays under it. */
function Failure({ text, retry }: { text: string; retry: () => Promise<void> }) {
  const again = async (button: HTMLElement) => {
    const area = button.closest('.hy-area')!
    await retry()
    if (!button.isConnected && document.activeElement === document.body) area.querySelector<HTMLElement>('[tabindex="-1"]')?.focus()
  }
  return <div className="hy-failed"><p role="alert">{text}</p><Act label="try again" onClick={e => void again(e.currentTarget)} /></div>
}

const Sign = ({ of, undo }: { of: Entry; undo?: boolean }) => { const [mark, word] = sign(of, undo); return <><span className="hy-sign" aria-hidden="true">{mark}</span><span className="sr-only">{word} </span></> }

const KEEP = [{ id: 'null', label: 'Forever' }, { id: '365', label: '1 year' }, { id: '90', label: '90 days' }].map(o => ({ ...o, ariaLabel: o.label }))

type Runs = { runs: Run[]; next: number | null }

function Changes() {
  const snapshot = useSnapshot(), now = useNow()
  const [list, setList] = useState<Runs | null>(null)
  const [keep, setKeep] = useState<Keep | null>(null)
  /** The runs that are open, with their entries; null while those are on the way. */
  const [open, setOpen] = useState<Record<number, Entry[] | null>>({})
  const [failed, setFailed] = useState('')
  /** A shorter time that would remove something waits for a yes. */
  const [ask, setAsk] = useState<{ days: number; n: number } | null>(null)
  const folds = useFolds()
  const on = useRef({ list, open }); on.current = { list, open }
  const foot = useRef<HTMLDivElement>(null), area = useRef<HTMLDivElement>(null)

  /** From the newest, as far down as was on screen. */
  const load = useCallback(async () => {
    const want = on.current.list?.runs.length ?? 0
    let runs: Run[] = [], next: number | null = null
    do {
      const got: Awaited<ReturnType<typeof request<Runs>>> = await request<Runs>('GET', next === null ? '/history' : `/history?before=${next}`)
      if (!got.ok) return setFailed(got.text)
      runs = [...runs, ...got.data.runs]
      next = got.data.next
    } while (next !== null && runs.length < want)
    const kept = await request<Keep>('GET', '/history/settings')
    if (!kept.ok) return setFailed(kept.text)
    const ids = Object.keys(on.current.open).map(Number).filter(id => runs.some(r => r.run === id))
    const answers = await Promise.all(ids.map(id => request<{ entries: Entry[] }>('GET', `/history/${id}`)))
    // Drawn before the caller looks for where the focus goes.
    flushSync(() => {
      setFailed(''); setList({ runs, next }); setKeep(kept.data)
      setOpen(Object.fromEntries(answers.flatMap((a, i) => (a.ok ? [[ids[i], a.data.entries]] : []))))
    })
  }, [])
  useList(load)
  const { change, say, said } = useChange(load)
  /** The run something was pressed in last: what came of it is said there. */
  const [at, setAt] = useState<number | null>(null), here = !!list?.runs.some(r => r.run === at)
  const undo = (body: object) => change<Undone>('nothing was undone', 'POST', '/history/undo', body, report)

  const toggle = async (run: number) => {
    const shut = (o: typeof open) => { const { [run]: _was, ...rest } = o; void _was; return rest }
    if (run in open) return setOpen(shut)
    setOpen(o => ({ ...o, [run]: null }))
    const got = await request<{ entries: Entry[] }>('GET', `/history/${run}`)
    if (!got.ok) say({ text: got.text })
    setOpen(o => (!(run in o) ? o : got.ok ? { ...o, [run]: got.data.entries } : shut(o)))
  }
  const older = async () => {
    const got = await request<Runs>('GET', `/history?before=${list!.next}`)
    if (!got.ok) return say({ text: got.text })
    const fresh = got.data.runs.filter(r => !list!.runs.some(x => x.run === r.run))
    flushSync(() => setList({ runs: [...list!.runs, ...fresh], next: got.data.next }))
    // The button may be gone now, and the first of the older ones is what was asked for.
    if (fresh[0]) area.current?.querySelector<HTMLElement>(`[data-run="${fresh[0].run}"]`)?.focus()
  }

  const toChoice = () => foot.current?.querySelector<HTMLElement>('.sg.on')?.focus()
  const setDays = async (days: number | null) => {
    await change<Keep>('nothing was removed', 'PATCH', '/history/settings', { days }, () => ({ text: days === null ? 'History is kept forever.' : `History is kept for ${days === 365 ? '1 year' : `${days} days`}.` }))
    flushSync(() => setAsk(null)); toChoice()
  }
  const choose = async (id: string) => {
    const days = id === 'null' ? null : Number(id)
    if (days === keep!.days) return setAsk(null)
    // Asked again, for a count that is true now.
    const got = await request<Keep>('GET', '/history/settings')
    if (!got.ok) return say({ text: got.text })
    const n = days === null ? 0 : got.data.removes[days]
    if (n) setAsk({ days: days!, n })
    else await setDays(days)
  }
  const stay = () => { flushSync(() => setAsk(null)); toChoice() }

  const byDay: [string, Run[]][] = []
  for (const r of list?.runs ?? []) {
    const day = dayName(r.to, now)
    if (byDay.at(-1)?.[0] === day) byDay.at(-1)![1].push(r); else byDay.push([day, [r]])
  }

  const entryRow = (e: Entry, undoing: boolean, name = nameOf(e)) => (
    <li key={e.id} className="row hy-row hy-entry">
      <span className="hy-title"><Sign of={e} undo={undoing} /><span>{name}</span></span>
      <span className="hy-words">{words(e, snapshot)}</span>
      <span className="hy-do"><Act label="undo" name={`Undo: ${name}, ${words(e, snapshot)}`} onClick={() => void undo({ ids: [e.id] })} /></span>
    </li>
  )
  const groupRow = (g: Entry[], undoing: boolean) => {
    if (g.length < 2) return entryRow(g[0], undoing)
    const name = groupName(g), said = words(g[0], snapshot), shown = folds.isOpen(g)
    return (
      <li key={g[0].id}>
        <div className="row hy-row hy-entry">
          <span className="hy-title"><Sign of={g[0]} undo={undoing} /><Fold name={name} open={shown} onClick={() => folds.flip(g)} /></span>
          <span className="hy-words">{said}</span>
          <span className="hy-do"><Act label="undo" name={`Undo: ${name}, ${said}`} onClick={() => void undo({ ids: g.map(e => e.id) })} /></span>
        </div>
        {shown && <ul className="hy-entries hy-meetings">{g.map(e => entryRow(e, undoing, meeting(e)))}</ul>}
      </li>
    )
  }
  const runRow = (r: Run) => {
    const entries = open[r.run], name = r.entry && nameOf(r.entry)
    const what: ReactNode = r.entry ? <><Sign of={r.entry} undo={r.via === 'undo'} />{name}, {words(r.entry, snapshot)}</> : counts(r)
    const label = `Undo: ${name ? `${name}, ${words(r.entry!, snapshot)}` : `${who(r)}, ${clock(r.to)}, ${counts(r)}`}`
    return (
      <li key={r.run} className="hy-run" onClickCapture={() => setAt(r.run)}>
        <div className="row hy-row">
          <button type="button" className="hy-open" data-run={r.run} aria-expanded={r.run in open} onClick={() => void toggle(r.run)}>
            <span className="hy-who">{who(r)}</span><span className="hy-time">{clock(r.to)}</span><span className="hy-what">{what}</span>
          </button>
          <span className="hy-do">
            {r.count > 1 ? <Twice label="undo" name={label} onGo={() => undo({ run: r.run, last: r.last })}
              onArm={on => say({ text: on ? `Takes back these ${r.count} changes. What was changed again since stays.` : '' })} /> : <Act label="undo" name={label} onClick={() => void undo({ run: r.run, last: r.last })} />}
          </span>
        </div>
        {r.run === at && said.text && <div className="hy-said hy-here" aria-hidden="true"><Result said={said} /></div>}
        {r.run in open && (entries ? <ul className="hy-entries">{bySeries(entries).map(g => groupRow(g, r.via === 'undo'))}</ul> : <p className="pg-none" role="status">Loading</p>)}
      </li>
    )
  }

  return (
    <>
      <div className="list-scroll hy-area" ref={area}>
        {failed && <Failure text={failed} retry={load} />}
        {!list && !failed && <p className="pg-none" role="status">Loading</p>}
        {byDay.map(([day, runs], n) => (
          // A day can come twice, when changes made offline arrive late.
          <section key={`${day} ${byDay.slice(0, n).filter(([d]) => d === day).length}`} className="pg-group">
            <h3 className="h" tabIndex={-1}>{day}</h3>
            <ul>{runs.map(runRow)}</ul>
          </section>
        ))}
        {list && !list.runs.length && <p className="pg-none" tabIndex={-1}>Nothing has changed yet.</p>}
        {list?.next != null && <div className="hy-end" onClickCapture={() => setAt(null)}><Act label="show older" name="Show older changes" onClick={() => void older()} /></div>}
        <Drift />
        {keep && (
          <div className="hy-keep" ref={foot} onClickCapture={() => setAt(null)}>
            <div className="hy-keeprow">
              <span aria-hidden="true">Keep history for</span>
              <Segmented small ariaLabel="Keep history for" value={String(keep.days)} onChange={id => void choose(id)} options={KEEP} />
            </div>
            {ask && (
              <div className="hy-ask" role="group" aria-label={`This removes ${many(ask.n, 'older entry', 'older entries')} for good.`} onKeyDown={e => { if (e.key === 'Escape') stay() }}>
                <p>This removes {many(ask.n, 'older entry', 'older entries')} for good.</p>
                <Act label="remove" name="Remove the older entries" onClick={() => void setDays(ask.days)} />
                <Act label="keep them" autoFocus onClick={stay} />
              </div>
            )}
            <p className="set-note">Only text is stored, so keeping everything takes very little space.</p>
          </div>
        )}
      </div>
      <Status said={said} heard={here} />
    </>
  )
}

const KINDS = { assignments: 'Assignment', exams: 'Exam', events: 'Event', todos: 'To-do', emails: 'Email' } as Record<string, string>
const ERASED = 'Erased for good. Daily copies keep it for up to 14 days.'

function DeletedItems() {
  const now = useNow()
  const [items, setItems] = useState<Deleted[] | null>(null)
  const [failed, setFailed] = useState('')
  const load = useCallback(async () => {
    const got = await request<{ items: Deleted[] }>('GET', '/deleted')
    flushSync(() => { if (got.ok) { setFailed(''); setItems(got.data.items) } else setFailed(got.text) })
  }, [])
  useList(load)
  const { change, say, said } = useChange(load)
  const restore = async (e: Deleted, button: HTMLElement) => {
    const land = landing(button)
    await change<Undone>('nothing was restored', 'POST', '/history/undo', { ids: [e.id] }, got => (got.undone ? { text: `Restored: ${nameOf(e)}` } : report(got)))
    land()
  }
  const erase = (path: string) => change('nothing was erased', 'DELETE', path, undefined, () => ({ text: ERASED }))
  const restoreAll = async (g: Deleted[], button: HTMLElement) => {
    const land = landing(button)
    await change<Undone>('nothing was restored', 'POST', '/history/undo', { ids: g.map(e => e.id) }, got => (got.undone === g.length ? { text: `Restored: ${groupName(g)}` } : report(got)))
    land()
  }
  const folds = useFolds()
  const gone = (e: Deleted, name = nameOf(e)) => (
    <li key={e.id} className="row hy-row hy-gone">
      <span className="hy-title">{name}</span>
      {meta(e)}
      <span className="hy-do">
        <Act label="restore" name={`Restore: ${name}`} onClick={b => void restore(e, b.currentTarget)} />
        <Twice label="erase" name={`Erase: ${name}`} onGo={() => erase(`/deleted/${e.id}`)} onArm={on => say({ text: on ? `Erases “${name}” and its history. This can’t be undone.` : '' })} />
      </span>
    </li>
  )
  const meta = (e: Deleted) => (
    <span className="hy-meta">
      <span className="hy-kind">{KINDS[e.kind]}</span>
      <span className="hy-when">{dayName(e.at, now)}, {clock(e.at)}</span>
      <span className="hy-who">{who(e)}</span>
    </span>
  )
  // Meetings deleted in one go: the same moment, by the same hand.
  const gonesRow = (g: Deleted[]) => {
    if (g.length < 2) return gone(g[0])
    const name = groupName(g), shown = folds.isOpen(g)
    return (
      <li key={g[0].id}>
        <div className="row hy-row hy-gone">
          <span className="hy-title"><Fold name={name} open={shown} onClick={() => folds.flip(g)} /></span>
          {meta(g[0])}
          <span className="hy-do"><Act label="restore" name={`Restore: ${name}`} onClick={b => void restoreAll(g, b.currentTarget)} /></span>
        </div>
        {shown && <ul className="hy-meetings">{g.map(e => gone(e, meeting(e)))}</ul>}
      </li>
    )
  }

  return (
    <>
      <div className="list-scroll hy-area">
        {failed && <Failure text={failed} retry={load} />}
        {!items && !failed && <p className="pg-none" role="status">Loading</p>}
        {items && (
          <section className="pg-group">
            <h3 className="h" tabIndex={-1}>Deleted items</h3>
            <ul>
              {bySeries(items, e => `${e.at}|${who(e)}`).map(gonesRow)}
            </ul>
            {!items.length && <p className="pg-none">Nothing deleted.</p>}
          </section>
        )}
        {!!items?.length && <div className="hy-end"><Twice label="erase all" name="Erase all deleted items" onGo={() => erase('/deleted')} onArm={on => say({ text: on ? `Erases ${many(items.length, 'item', 'items')} and all their history. This can’t be undone.` : '' })} /></div>}
        <Drift />
      </div>
      <Status said={said} />
    </>
  )
}
