import { AnimatePresence, motion } from 'motion/react'
import { useState, useSyncExternalStore } from 'react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays, fmtClock } from '../../data/derive.ts'
import { mailView, wakeTimes } from '../../data/plan.ts'
import type { Email } from '../../data/types.ts'
import { Drift } from '../Blueprint/Drift.tsx'
import { Panel } from '../Panel.tsx'
import { DoneSection } from '../Lists/DoneSection.tsx'
import { DueTag } from '../Lists/DueTag.tsx'
import { useListMotion } from '../Lists/listMotion.ts'
import { useHold } from '../Lists/useHold.ts'
import { Act, fmtDay, passTick, useMakeTodo } from './parts.tsx'
import { useRowMenu } from '../Lists/RowMenu.tsx'
import { useEmailCard } from '../Email/EmailCard.tsx'
import { useUnsaved } from '../Email/useMail.ts'
import { EmailDesk } from './EmailDesk.tsx'

const WIDE = matchMedia('(min-width: 1101px)'), onWide = (f: () => void) => { WIDE.addEventListener('change', f); return () => WIDE.removeEventListener('change', f) }
/** Room for an email beside its list, in Blueprint; elsewhere the lists alone, and an email opens as a card. */
export function EmailsPage() {
  const wide = useSyncExternalStore(onWide, () => WIDE.matches)
  return useUi().ui.theme === 'blueprint' && wide ? <EmailDesk /> : <EmailLists />
}

function EmailLists() {
  const { row: rowMotion } = useListMotion()
  const { emails } = useSnapshot(), todo = useMakeTodo(), dispatch = useDispatch(), now = useNow()
  const { ui, setDoneOpen } = useUi()
  const { needs, news, snoozed, done } = mailView(emails, now)
  const [asking, setAsking] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const hold = useHold(emails, (id, status) => { passTick(id); dispatch({ type: 'email.setStatus', targetId: id, status }) })
  const name = (e: Email) => e.need ?? e.subject
  const menu = useRowMenu(), { show, card, openId } = useEmailCard(), unsaved = useUnsaved()

  const cancel = (e: Email) => {
    setAsking(null)
    setTimeout(() => document.querySelector<HTMLElement>(`[data-row="${CSS.escape(e.id)}"] [data-act="snooze"]`)?.focus())
  }
  const snooze = (e: Email, until: Date | null) => {
    dispatch({ type: 'email.snooze', targetId: e.id, until: until && until.toISOString() }); setAsking(null)
    setSaid(until ? `${name(e)}: back ${fmtDay(until.toISOString(), now)} at ${fmtClock(until)}` : `${name(e)}: back in the list`)
  }
  const toTodo = (e: Email) => {
    todo.make(e)
    setSaid(`${name(e)}: added to your to-dos`)
  }

  const row = (e: Email) => {
    const isTodo = todo.has(e), open = e.status === 'todo', asleep = open && snoozed.includes(e)
    return (
      <motion.li key={e.id} data-row={e.id} className="row" {...rowMotion} onContextMenu={menu.email(e.id)} onKeyDown={k => { if (k.key === 'Escape' && asking === e.id) cancel(e) }}>
        <DueTag days={e.need && e.dueAt ? dueDays(e.dueAt, now) : null} done={hold.shown(e.id, e.status) === 'completed'} onToggle={() => hold.toggle(e.id)} name={name(e)}>
          <button type="button" className="tx em-open" data-mail={e.id} aria-haspopup="dialog" aria-expanded={openId === e.id} onClick={b => show(e.id, b.currentTarget)}>
            <span className="t1">{name(e)}</span>
            <span className="t2">
              {asleep ? `Back ${fmtDay(e.snoozedUntil!, now)}, ${fmtClock(new Date(e.snoozedUntil!))} · ` : e.need && e.dueAt && open ? `By ${fmtDay(e.dueAt, now)} · ` : ''}{e.from}{e.need && ` · ${e.subject}`}{!open && isTodo && ' · in your to-dos'}{unsaved.has(e.id) && ' · draft not saved'}
            </span>
          </button>
        </DueTag>
        {open && e.need !== null && (
          <span className="acts">
            {asking === e.id ? <>
              {wakeTimes(e, now).map(([label, t], i) => <Act key={label} act="snooze" label={`${label}: snooze ${name(e)}`} focus={i === 0} onClick={() => snooze(e, t)}>{label}</Act>)}
              <button type="button" className="act none" onClick={() => cancel(e)}>Cancel</button>
            </> : <>
              {asleep ? <Act act="wake" label={`Bring back ${name(e)}`} onClick={() => snooze(e, null)}>Bring back</Act>
                : wakeTimes(e, now).length > 0 && <Act act="snooze" stays label={`Snooze ${name(e)}`} onClick={() => setAsking(e.id)}>Snooze</Act>}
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
          <Drift />
        </div>
      </Panel>
      <Panel title="Just so you know" grow className="pg-side">
        <div className="list-scroll">
          {list(news)}
          {!news.length && <p className="pg-none">No news.</p>}
          {snoozed.length > 0 && <section className="pg-group"><h3 className="h">Snoozed <span className="pg-n">{snoozed.length}</span></h3>{list(snoozed)}</section>}
          <Drift />
        </div>
      </Panel>
      <p className="sr-only" role="status">{said}</p>
      {card}
    </>
  )
}
