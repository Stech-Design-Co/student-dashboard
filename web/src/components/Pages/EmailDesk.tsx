import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dayDiff, dueDays, fmtClock, fmtReceived } from '../../data/derive.ts'
import { mailView, planDay, planView, wakeTimes } from '../../data/plan.ts'
import type { Email, Ref } from '../../data/types.ts'
import { Drift } from '../Blueprint/Drift.tsx'
import { fullOnHover } from '../cut.ts'
import { DraftIcon, longDate, MailBody } from '../Email/EmailCard.tsx'
import { useMail, useUnsaved } from '../Email/useMail.ts'
import { Writing } from '../Email/Writing.tsx'
import { DoneSection } from '../Lists/DoneSection.tsx'
import { DueTag } from '../Lists/DueTag.tsx'
import { useListMotion } from '../Lists/listMotion.ts'
import { useRowMenu } from '../Lists/RowMenu.tsx'
import { useHold } from '../Lists/useHold.ts'
import { Panel } from '../Panel.tsx'
import { EMAILS, EMAILS_LAYOUT, type CellId } from '../Panes/layout.ts'
import { Panes } from '../Panes/Panes.tsx'
import { fmtDay, passTick, useMakeTodo } from './parts.tsx'
import './desk.css'

/** The Emails page in Blueprint: two lists, the open email, and your reply to it, in panes that move and resize like Home's. */
export function EmailDesk() {
  const { emails } = useSnapshot(), now = useNow(), dispatch = useDispatch(), { ui, setDoneOpen, setBlueprint } = useUi()
  const { needs, news, snoozed, done } = mailView(emails, now), { row: rowMotion } = useListMotion()
  const [id, setId] = useState<string | null>(null), [reply, setReply] = useState<HTMLElement | null>(null)
  // Until you pick one, the first. Then it stays, whatever comes in or leaves the lists, also when it is removed elsewhere while you type.
  const kept = useRef<Email | null>(null), open = emails.find(e => e.id === id) ?? (id && kept.current?.id === id ? kept.current : null) ?? needs[0] ?? news[0] ?? null
  kept.current = open
  useEffect(() => { if (open && open.id !== id) setId(open.id) }, [open, id])
  const hold = useHold(emails, (id, status) => { passTick(id); dispatch({ type: 'email.setStatus', targetId: id, status }) })
  const menu = useRowMenu(), unsaved = useUnsaved()

  /** The open one leaves its list: on to the next. */
  const leave = (change: () => void) => {
    change()
    if (kept.current?.id !== open!.id) return // you opened another one meanwhile
    const list = [needs, news].find(l => l.includes(open!)) ?? [], i = list.indexOf(open!), next = list[i + 1] ?? list[i - 1] ?? [...needs, ...news].find(e => e !== open) ?? null
    setId(next?.id ?? null)
    setTimeout(() => document.querySelector<HTMLElement>(next ? `.em-open[data-mail="${CSS.escape(next.id)}"]` : '.ds-mail')?.focus({ preventScroll: true }))
  }

  const row = (e: Email) => {
    const name = e.need ?? e.subject, on = e === open, asleep = snoozed.includes(e)
    const from = `${e.from}${e.need ? ` · ${e.subject}` : ''}`
    return (
      <motion.li key={e.id} data-row={e.id} className={on ? 'row on' : 'row'} {...rowMotion} onContextMenu={menu.email(e.id)}>
        <DueTag days={e.need && e.dueAt ? dueDays(e.dueAt, now) : null} done={hold.shown(e.id, e.status) === 'completed'} onToggle={() => hold.toggle(e.id)} name={name}>
          <button type="button" className="tx em-open" data-mail={e.id} aria-current={on || undefined} onPointerEnter={fullOnHover} onClick={() => setId(e.id)}>
            <span className={e.need ? 't1 ds-two' : 't1 ds-fade'} data-cut={name} dir="auto">{name}</span>
            <span className="t2"><span className="ds-fade" data-cut={from} dir="auto">{from}</span><span className="ds-when">{unsaved.has(e.id) ? 'draft not saved' : asleep ? `back ${fmtDay(e.snoozedUntil!, now)}` : fmtReceived(e.receivedAt, now)}</span></span>
          </button>
        </DueTag>
      </motion.li>
    )
  }
  const list = (items: Email[]) => <ul><AnimatePresence initial={false}>{items.map(row)}</AnimatePresence></ul>
  const pane = (title: string, n: number, children: ReactNode) => (
    <Panel title={title} right={n > 0 && <span className="ds-n" aria-label={`${n} emails`}>{n}</span>} grow><div className="list-scroll">{children}<Drift /></div></Panel>
  )
  const cell = (c: CellId) => (c === 'news' ? pane('Just so you know', news.length, <>{list(news)}{!news.length && <p className="pg-none">No news.</p>}</>)
    : c === 'needs' ? pane('Needs something from you', needs.length, <>
      {list(needs)}
      {!needs.length && <p className="pg-none">{emails.length ? 'Nobody is waiting for you.' : 'No emails yet.'}</p>}
      {snoozed.length > 0 && <section className="pg-group"><h3 className="h">Snoozed <span className="pg-n">{snoozed.length}</span></h3>{list(snoozed)}</section>}
      <DoneSection count={done.length} open={ui.doneOpen.emails} onToggle={() => setDoneOpen('emails', !ui.doneOpen.emails)}>{done.map(row)}</DoneSection>
    </>)
    : c === 'reply' ? <section className="gl panel ds-reply" aria-label="Your reply" ref={setReply} />
    : <section className="gl panel ds-mail" aria-label="Open email" tabIndex={-1}>{open ? <OpenEmail key={open.id} email={open} reply={reply} leave={leave} /> : <p className="pg-none">Nothing is open.</p>}</section>)
  return <Panes className="bp-grid" layout={ui.themes.blueprint.emailsLayout ?? EMAILS_LAYOUT} sizes={EMAILS} cell={cell} onLayout={emailsLayout => setBlueprint({ emailsLayout })} />
}

/** What it shows, and the reply, which stands in a pane of its own but belongs to it. */
function OpenEmail({ email, reply, leave }: { email: Email; reply: HTMLElement | null; leave: (change: () => void) => void }) {
  const snapshot = useSnapshot(), now = useNow(), dispatch = useDispatch(), { ui } = useUi(), todo = useMakeTodo()
  const open = useMail(email.id), [snoozing, setSnoozing] = useState(false)
  const id = email.id, ref: Ref = `email:${id}`, at = new Date(email.receivedAt), done = email.status === 'completed', due = email.need !== null && email.dueAt
  const asleep = !done && !!email.snoozedUntil && Date.parse(email.snoozedUntil) > now.getTime(), times = wakeTimes(email, now)
  const view = planView(snapshot, now, ui), planned = [...view.today, ...view.done].some(t => t.ref === ref)
  const resolve = () => leave(() => dispatch({ type: 'email.setStatus', targetId: id, status: 'completed' }))
  const act = (label: string, onClick: () => void, name?: string, focus?: boolean) => <button key={name ?? label} /* two words for one button keep the focus */ type="button" className="act" data-act={name} autoFocus={focus} onClick={onClick}>{label}</button>
  const stay = () => { setSnoozing(false); setTimeout(() => document.querySelector<HTMLElement>('.ds-bar [data-act="snooze"]')?.focus()) }
  return (
    <>
      {snoozing ? (
        <div className="ds-bar" role="group" aria-label="Snooze until" onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); stay() } }}>
          {times.map(([label, t], i) => act(label, () => leave(() => dispatch({ type: 'email.snooze', targetId: id, until: t.toISOString() })), undefined, i === 0))}
          {act('Cancel', stay)}
        </div>
      ) : (
        <div className="ds-bar" role="group" aria-label="This email">
          {done ? act('Reopen', () => dispatch({ type: 'email.setStatus', targetId: id, status: 'todo' }), 'status') : act('Resolve', resolve, 'status')}
          {!done && email.need !== null && (planned ? act('Take out of plan', () => dispatch({ type: 'plan.remove', ref }), 'plan')
            : act('Add to today’s plan', () => dispatch({ type: 'plan.put', ref, day: planDay(now, ui.planDayStart), before: null }), 'plan'))}
          {asleep ? act('Bring back', () => dispatch({ type: 'email.snooze', targetId: id, until: null }), 'snooze')
            : !done && times.length > 0 && act('Snooze', () => setSnoozing(true), 'snooze')}
          {!done && email.need !== null && (todo.has(email) ? <span className="t2">In your to-dos</span> : act('Make a to-do', () => leave(() => todo.make(email))))}
        </div>
      )}
      <div className="ds-text" tabIndex={0} role="region" aria-label="Text">
        <p className="cp-kind">Email · {dayDiff(at, now) <= 0 ? 'Today' : fmtReceived(email.receivedAt, now)}</p>
        <h2 className="ds-subj" dir="auto" data-cut={email.subject} onPointerEnter={fullOnHover}>{email.subject}</h2>
        <p className="ds-from"><span className="ds-who" data-cut={email.from} onPointerEnter={fullOnHover}><bdi>{email.from}</bdi></span><span>{longDate(at, now)}, {fmtClock(at)}</span>{due && <span className="mc-date">Due {longDate(new Date(due), now)}</span>}</p>
        {(open.got !== null || open.slow) && <MailBody open={open} />}
      </div>
      {reply && createPortal(<Reply email={email} open={open} resolve={done ? null : resolve} />, reply)}
    </>
  )
}

const CHANGES = ['Shorter', 'More formal', 'Friendlier', 'Start over'], ANSWERS = ['Say yes', 'Say no', 'Ask a question']

/** The draft, to change by hand or by asking, and to copy into your own mail app: nothing is sent from here. */
function Reply({ email, open, resolve }: { email: Email; open: ReturnType<typeof useMail>; resolve: (() => void) | null }) {
  const { mail, draft, writing, asked, older } = open, [wish, setWish] = useState('')
  const ask = async (what?: string) => {
    if (await open.ask(what)) setWish('')
  }
  // What had the focus made way for the animation: once that is over, what stands there instead gets it.
  const was = useRef(false)
  useEffect(() => {
    if (was.current && !writing && document.activeElement === document.body) document.querySelector<HTMLElement>('.ds-reply :is(textarea, [type="submit"])')?.focus({ preventScroll: true })
    was.current = writing
  }, [writing])
  const own = (e: FormEvent) => { e.preventDefault(); if (wish.trim() || draft === null) void ask(wish.trim() || undefined) }
  const chips = (all: string[]) => <div className="ds-chips">{all.map(c => <button key={c} type="button" className="act" onClick={() => void ask(c)}>{c}</button>)}</div>
  const words = (label: string) => <input className="gi" aria-label={label} placeholder={label} maxLength={500} value={wish} onChange={e => setWish(e.target.value)} />
  if (!mail) return <><div className="ds-head"><h2 className="h">Reply</h2></div>{open.got !== null && open.got !== 'failed' && <p className="pg-none">No text is kept for this email, so there is nothing to draft from.</p>}<Drift /></>
  return (
    <>
      <div className="ds-head"><DraftIcon size={20} busy={writing} /><h2 className="h" role="status">{writing ? `${open.Agent} is writing…` : draft !== null ? `Draft from ${open.agent}` : 'Reply'}</h2></div>
      {writing ? <Writing cols={130} rows={12} /> : draft !== null ? <>
        <textarea ref={open.field} className={asked === 'come' ? 'mc-field come' : 'mc-field'} dir="auto" maxLength={10_000} aria-label={`Draft of your reply to ${email.from}`} value={draft} onChange={e => open.type(e.target.value)} onBlur={() => open.save()} />
        {chips(CHANGES)}
        <form className="ds-ask" onSubmit={own}>{words('Say what to change')}<button type="submit" className="act" aria-disabled={!wish.trim()}>Change it</button></form>
        <div className="ds-end">
          <button type="button" className="gb accent sbtn" onClick={() => void open.copy()}>{open.copied ? 'Copied' : 'Copy'}</button>
          {resolve && <button type="button" className="gb sbtn" onClick={() => void open.copy().then(ok => { if (ok) resolve() })}>Copy and resolve</button>}
        </div>
      </> : <form className="ds-new" onSubmit={own}>
        {email.need !== null && <><p className="ds-hint">No draft yet. Say in a few words what you want, or leave it to {open.agent}.</p>{words('What should it say?')}{chips(ANSWERS)}</>}
        <button type="submit" className={email.need !== null ? 'gb accent sbtn' : 'gb sbtn'}>Draft a reply</button>
      </form>}
      <p className="ds-said" role="status">{open.problem || (open.failed ? 'No draft came, try again.' : older && <>{older.asked ? 'This is a new draft.' : 'The draft was changed since you typed here, and yours wasn’t saved.'} <button type="button" className="sig-act" onClick={open.restore}>{older.asked ? 'back to the one before' : 'use yours'}</button></>)}</p>
      <Drift />
    </>
  )
}
