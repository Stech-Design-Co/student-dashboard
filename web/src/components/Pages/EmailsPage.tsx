import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays, fmtClock, fmtShortDate } from '../../data/derive.ts'
import { mailView } from '../../data/plan.ts'
import type { Email } from '../../data/types.ts'
import { Panel } from '../Panel.tsx'
import { DoneSection } from '../Lists/DoneSection.tsx'
import { DueTag } from '../Lists/DueTag.tsx'
import { useListMotion } from '../Lists/listMotion.ts'
import { useHold } from '../Lists/useHold.ts'
import { Act, fmtDay } from './parts.tsx'

/** When a snoozed mail can come back: never offers a time after the deadline. */
function wakeTimes(e: Email, now: Date): [string, Date][] {
  const at = (days: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 8)
  const all: [string, Date][] = [['In 3 hours', new Date(now.getTime() + 3 * 3_600_000)], ['Tomorrow', at(1)], ['Next week', at(((8 - now.getDay()) % 7) || 7)]]
  return all.filter(([, t], i) => i === 0 || !e.dueAt || t.getTime() < Date.parse(e.dueAt))
}
/** One to-do per mail, however often you press it. */
const todoId = (e: Email) => `mail-${e.id}`

export function EmailsPage() {
  const { row: rowMotion } = useListMotion()
  const { emails, todos } = useSnapshot(), dispatch = useDispatch(), now = useNow()
  const { ui, setDoneOpen } = useUi()
  const { needs, news, snoozed, done } = mailView(emails, now)
  const [asking, setAsking] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const hold = useHold(emails, (id, status) => dispatch({ type: 'email.setStatus', targetId: id, status }))
  const name = (e: Email) => e.need ?? e.subject

  const snooze = (e: Email, until: Date | null) => {
    dispatch({ type: 'email.snooze', targetId: e.id, until: until && until.toISOString() }); setAsking(null)
    setSaid(until ? `${name(e)}: back ${fmtDay(until.toISOString(), now)} at ${fmtClock(until)}` : `${name(e)}: back in the list`)
  }
  const toTodo = (e: Email) => {
    const text = `${name(e)}${e.dueAt ? ` (by ${fmtShortDate(e.dueAt)})` : ''}`
    dispatch({ type: 'todo.add', todo: { id: todoId(e), text, status: 'todo', completedAt: null, sortOrder: 0, createdAt: new Date().toISOString(), source: 'manual' } })
    dispatch({ type: 'email.setStatus', targetId: e.id, status: 'completed' })
    setSaid(`${name(e)}: added to your to-dos`)
  }

  const row = (e: Email) => {
    const isTodo = todos.some(t => t.id === todoId(e)), open = e.status === 'todo', asleep = open && snoozed.includes(e)
    return (
      <motion.li key={e.id} className="row" {...rowMotion} onKeyDown={k => { if (k.key === 'Escape' && asking === e.id) setAsking(null) }}>
        <DueTag days={e.need && e.dueAt ? dueDays(e.dueAt, now) : null} done={hold.shown(e.id, e.status) === 'completed'} onToggle={() => hold.toggle(e.id)} name={name(e)}>
          <span className="tx">
            <span className="t1">{name(e)}</span>
            <span className="t2">
              {asleep ? `Back ${fmtDay(e.snoozedUntil!, now)}, ${fmtClock(new Date(e.snoozedUntil!))} · ` : e.need && e.dueAt && open ? `By ${fmtDay(e.dueAt, now)} · ` : ''}{e.from}{e.need && ` · ${e.subject}`}{!open && isTodo && ' · in your to-dos'}
            </span>
          </span>
        </DueTag>
        {open && e.need !== null && (
          <span className="acts">
            {asking === e.id ? <>
              {wakeTimes(e, now).map(([label, t], i) => <button key={label} type="button" className="act" autoFocus={i === 0} onClick={() => snooze(e, t)}>{label}</button>)}
              <button type="button" className="act none" onClick={() => setAsking(null)}>Cancel</button>
            </> : <>
              {asleep ? <Act act="wake" label={`Bring back ${name(e)}`} onClick={() => snooze(e, null)}>Bring back</Act>
                : <Act act="snooze" stays label={`Snooze ${name(e)}`} onClick={() => setAsking(e.id)}>Snooze</Act>}
              {isTodo ? <span className="t2">In your to-dos</span> : <Act act="todo" label={`Make ${name(e)} a to-do`} onClick={() => toTodo(e)}>Make a to-do</Act>}
            </>}
          </span>
        )}
      </motion.li>
    )
  }
  const list = (items: Email[]) => <ul><AnimatePresence initial={false}>{items.map(row)}</AnimatePresence></ul>

  return (
    <>
      <Panel title="Needs something from you" grow className="pg-main">
        <div className="list-scroll">
          {list(needs)}
          {!needs.length && <p className="pg-none">{emails.length ? 'Nobody is waiting for you.' : 'No emails yet.'}</p>}
          <DoneSection count={done.length} open={ui.doneOpen.emails} onToggle={() => setDoneOpen('emails', !ui.doneOpen.emails)}>{done.map(row)}</DoneSection>
        </div>
      </Panel>
      <Panel title="Just so you know" grow className="pg-side">
        <div className="list-scroll">
          {list(news)}
          {!news.length && <p className="pg-none">No news.</p>}
          {snoozed.length > 0 && <section className="pg-group"><h3 className="h">Snoozed <span className="pg-n">{snoozed.length}</span></h3>{list(snoozed)}</section>}
        </div>
      </Panel>
      <p className="sr-only" role="status">{said}</p>
    </>
  )
}
