import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dayDiff, fmtClock, fmtReceived } from '../../data/derive.ts'
import { planDay, planView, wakeTimes } from '../../data/plan.ts'
import type { Email, Ref } from '../../data/types.ts'
import { Floating } from '../Calendar/EventPopover.tsx'
import { expand } from '../../motion.ts'
import { Check, Close, Copy, InfoIcon } from '../icons.tsx'
import { useMail } from './useMail.ts'
import { Writing } from './Writing.tsx'
import '../Calendar/calendar.css'
import './email.css'

const EDGE = 12

/** The points of the mark, column by column, and the lines from each column to the next, from rim to rim. */
const POINTS = [[[4.2, 7.5], [4.2, 16.5]], [[12, 3], [12, 12], [12, 21]], [[19.8, 7.5], [19.8, 16.5]]]
const LINES = [0, 1].flatMap(i => POINTS[i].flatMap(([x, y]) => POINTS[i + 1].map(([u, v]) => {
  const k = 1.75 / Math.hypot(u - x, v - y), dx = (u - x) * k, dy = (v - y) * k
  return { i, d: `M${x + dx} ${y + dy}L${u - dx} ${v - dy}` }
})))
/** The mark of a draft, and of the button that will ask for one. */
export const DraftIcon = ({ size = 18, busy }: { size?: number; /** Signals run through it, from the left column to the right. */ busy?: boolean }) => (
  <svg className={busy ? 'mc-net busy' : 'mc-net'} width={`${size / 10}rem`} height={`${size / 10}rem`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" aria-hidden="true">
    <path d="M13.52 3.87L18.28 6.63M19.8 9.25v5.5M18.28 17.37l-4.76 2.76M10.48 20.13l-4.76-2.76M4.2 14.75v-5.5M5.72 6.63l4.76-2.76M12 4.75v5.5M18.28 8.37l-4.76 2.76M18.28 15.63l-4.76-2.76M12 19.25v-5.5M5.72 15.63l4.76-2.76M5.72 8.37l4.76 2.76M12.88 4.52l6.04 10.46M11.12 4.52L5.08 14.98M12.88 19.48l6.04-10.46M11.12 19.48L5.08 9.02" />
    {busy && LINES.map(({ i, d }) => <path key={d} className="run" style={{ '--i': i } as CSSProperties} d={d} pathLength={1} strokeWidth="1.5" />)}
    {POINTS.flatMap((column, i) => column.map(([x, y]) => <circle key={`${x} ${y}`} style={{ '--i': i } as CSSProperties} cx={x} cy={y} r="1.75" strokeWidth="1.4" />))}
  </svg>
)

/** Stands left of the line of the row's pane, its middle on the row's; with no room there, right of the pane. The row is looked at
 *  again only when the window changes or something scrolls, so what arrives later doesn't move the card off where it was opened. */
function useBeside(box: RefObject<HTMLDivElement | null>, row: HTMLElement, shown: boolean) {
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    let middle = 0, pane = new DOMRect()
    const place = () => {
      const w = el.offsetWidth, h = el.offsetHeight, vw = document.documentElement.clientWidth, vh = innerHeight
      const gap = 1.6 * parseFloat(getComputedStyle(document.documentElement).fontSize) + 1 // and the line itself
      let x = pane.left - gap - w
      if (x < EDGE) x = pane.right + gap + w <= vw - EDGE ? pane.right + gap : Math.max(EDGE, Math.min(pane.right - w - EDGE, vw - w - EDGE))
      if (w > vw - 4 * EDGE) x = (vw - w) / 2
      el.style.left = `${Math.round(x)}px`
      el.style.top = `${Math.round(Math.max(EDGE, Math.min(middle - h / 2, vh - h - EDGE)))}px`
    }
    const look = () => {
      if (row.isConnected) {
        const r = row.getBoundingClientRect()
        middle = r.top + r.height / 2
        pane = (row.closest('.pn-c, .pn-pane, .panel') ?? row).getBoundingClientRect()
      }
      place()
    }
    const scrolled = (e: Event) => { if (!(e.target instanceof Node && el.contains(e.target))) look() }
    look()
    const size = new ResizeObserver(place)
    size.observe(el)
    addEventListener('resize', look); addEventListener('scroll', scrolled, true)
    return () => { size.disconnect(); removeEventListener('resize', look); removeEventListener('scroll', scrolled, true) }
  }, [box, row, shown])
}

/** "Sun, Dec 27", with the year only when it is months away. */
export const longDate = (d: Date, now: Date) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(Math.abs(dayDiff(now, d)) > 180 && { year: 'numeric' }) })

/** The text and what was attached, or why there is none. */
export function MailBody({ open: { got, mail, load } }: { open: ReturnType<typeof useMail> }) {
  if (got === null) return <p className="mc-none" role="status">Loading</p>
  if (got === 'failed') return <p className="mc-none" role="alert">Can’t load the email. The server can’t be reached. <button type="button" className="sig-act" onClick={() => load()}>try again</button></p>
  return (
    <>
      {mail?.text ? <div className="mc-text">{mail.text}</div> : <p className="mc-none">No text is kept for this email.</p>}
      {!!mail?.attachments.length && <p className="mc-files"><InfoIcon />
        <span>{mail.attachments.length === 1 ? '1 attachment' : `${mail.attachments.length} attachments`}, not kept here: <bdi>{mail.attachments.join(', ')}</bdi></span></p>}
    </>
  )
}

/** from: the button in the row that opened it, which gets the focus back. */
function EmailCard({ id, from, onClose }: { id: string; from: HTMLElement; onClose: () => void }) {
  const snapshot = useSnapshot(), dispatch = useDispatch(), now = useNow(), { ui } = useUi()
  const found = snapshot.emails.find(e => e.id === id), kept = useRef(found)
  if (found) kept.current = found
  const email = kept.current
  const box = useRef<HTMLDivElement>(null), here = useIsPresent(), still = useReducedMotion(), open = useMail(id, here)
  const { field, got, mail, draft, asked, writing, failed, older, agent, Agent, copied } = open

  const [snoozing, setSnoozing] = useState(false)

  const shown = !!email && (got !== null || open.slow)
  useBeside(box, from.closest('li') ?? from, shown)
  useEffect(() => { if (shown) box.current?.focus({ preventScroll: true }) }, [shown])
  // As tall as the draft is when it opens, up to the most the style allows; typing doesn't move the card about.
  useLayoutEffect(() => { const f = field.current; if (f) f.style.height = `${f.scrollHeight + 2}px` }, [draft === null, asked, shown])
  useLayoutEffect(() => {
    const row = from.closest('li')
    row?.setAttribute('data-lit', '')
    return () => row?.removeAttribute('data-lit')
  }, [from])

  /** to: where the focus goes, unless something else has taken it. */
  const close = (to: HTMLElement = from) => {
    const card = box.current
    onClose()
    setTimeout(() => {
      const at = document.activeElement
      if (!at || at === document.body || card?.contains(at)) (to.isConnected ? to : document.querySelector<HTMLElement>('[data-mail]'))?.focus({ preventScroll: true })
    })
  }
  const stay = () => { setSnoozing(false); setTimeout(() => box.current?.querySelector<HTMLElement>('[data-act="snooze"]')?.focus()) }
  const live = useRef({ close, stay, snoozing }); live.current = { close, stay, snoozing }
  useEffect(() => {
    if (!here) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Tab') { // round and round inside the card, or it would stay open with the focus somewhere behind it
        const all = [...box.current!.querySelectorAll<HTMLElement>('button, textarea, [tabindex="0"]')], end = e.shiftKey ? all[0] : all.at(-1), at = document.activeElement
        if (at === end || (e.shiftKey && at === box.current)) { e.preventDefault(); (e.shiftKey ? all.at(-1) : all[0])?.focus() }
        return
      }
      if (e.key !== 'Escape' || e.defaultPrevented) return
      e.preventDefault()
      if (live.current.snoozing) live.current.stay(); else live.current.close()
    }
    const down = (e: PointerEvent) => {
      const t = e.target as Element
      // Another email's row puts its own card in this one's place.
      if (!box.current?.contains(t) && !from.contains(t) && !t.closest('.cmenu, .bp-tip, [data-mail]')) live.current.close()
    }
    document.addEventListener('keydown', key); document.addEventListener('pointerdown', down, true)
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerdown', down, true) }
  }, [here, from])

  if (!email || !shown) return null
  const at = new Date(email.receivedAt), ref: Ref = `email:${id}`, done = email.status === 'completed'
  const asleep = !done && !!email.snoozedUntil && Date.parse(email.snoozedUntil) > now.getTime()
  const view = planView(snapshot, now, ui), planned = [...view.today, ...view.done].some(t => t.ref === ref)
  const times = wakeTimes(email, now)
  const button = !draft && mail !== null && mail.asked !== 'writing' && (failed || writing || !ui.draftsAuto)
  /** Its row leaves: the next one gets the focus. */
  const leave = (change: () => void) => {
    const rows = [...(from.closest('.panel, .pg') ?? document).querySelectorAll<HTMLElement>('[data-mail]')], i = rows.indexOf(from)
    change()
    close(rows[i + 1] ?? rows[i - 1] ?? from)
  }
  const askFor = async () => {
    if (await open.ask()) setTimeout(() => { if (document.activeElement === document.body) box.current?.focus({ preventScroll: true }) }) // the button that had the focus is gone
  }
  const act = (label: string, onClick: () => void, name?: string, focus?: boolean) => (
    <button key={name ?? label} type="button" className="gb sbtn cp-btn" data-act={name} autoFocus={focus} onClick={onClick}>{label}</button>
  )

  return (
    <Floating boxRef={box} className="cp mc" label={`Email: ${email.subject}`}>
      <button type="button" className="gb mc-x" aria-label="Close" onClick={() => close()}><Close /></button>
      <p className="cp-kind">Email · {dayDiff(at, now) <= 0 ? 'Today' : fmtReceived(email.receivedAt, now)}</p>
      <h2 className="cp-title ro" dir="auto">{email.subject}</h2>
      <p className="mc-from">From: <b><bdi>{email.from}</bdi></b></p>
      <p className="mc-at">{longDate(at, now)}, {fmtClock(at)}</p>
      <div className="mc-body" tabIndex={0} role="region" aria-label="Text">
        <MailBody open={open} />
      </div>
      {(draft !== null || writing) && (
        <motion.div className="mc-unfold" initial={asked && !still ? { height: 0, opacity: 0 } : false} animate={{ height: 'auto', opacity: 1 }} transition={expand}><div className="mc-draft">
          <div className="mc-drafthead">
            <DraftIcon busy={writing} /><span role="status">{writing ? `${Agent} is writing…` : `Draft from ${agent}`}</span>
            {!writing && <button type="button" className="gb mc-copy" aria-label={copied ? 'Copied' : 'Copy the draft'} title={copied ? 'Copied' : 'Copy the draft'} onClick={() => void open.copy()}>{copied ? <Check /> : <Copy />}</button>}
          </div>
          {writing ? <Writing /> : <textarea ref={field} className={asked === 'come' ? 'mc-field come' : 'mc-field'} dir="auto" maxLength={10_000} aria-label={`Draft of your reply to ${email.from}`} value={draft!}
            onChange={e => open.type(e.target.value)} onBlur={() => open.save()} />}
        </div></motion.div>
      )}
      <p className="mc-problem" role="status">{open.problem}{!open.problem && older && <>The draft was changed since you typed here, and yours wasn’t saved. <button type="button" className="sig-act" onClick={open.restore}>use yours</button></>}</p>
      {((email.dueAt && email.need !== null) || button) && (
        <div className="mc-due">
          {email.dueAt && email.need !== null && <span className="mc-date">Due {longDate(new Date(email.dueAt), now)}</span>}
          {failed && <span className="mc-state" role="status">No draft came, try again</span>}
          {button && <button type="button" className="gb accent mc-ask" aria-disabled={writing} aria-label="Draft a reply" title={writing ? undefined : `Let ${agent} draft a reply`} onClick={() => void askFor()}><DraftIcon size={28} busy={writing} /></button>}
        </div>
      )}
      {snoozing ? (
        <div className="cp-actions mc-actions" role="group" aria-label="Snooze until">
          {times.map(([label, t], i) => act(label, () => leave(() => dispatch({ type: 'email.snooze', targetId: id, until: t.toISOString() })), undefined, i === 0))}
          {act('Cancel', stay)}
        </div>
      ) : (
        <div className="cp-actions mc-actions">
          {done ? act('Reopen', () => { dispatch({ type: 'email.setStatus', targetId: id, status: 'todo' }); close() })
            : act('Resolve', () => leave(() => dispatch({ type: 'email.setStatus', targetId: id, status: 'completed' })))}
          {!done && email.need !== null && (planned ? act('Take out of plan', () => dispatch({ type: 'plan.remove', ref }), 'plan')
            : act('Add to today’s plan', () => dispatch({ type: 'plan.put', ref, day: planDay(now, ui.planDayStart), before: null }), 'plan'))}
          {asleep ? act('Bring back', () => { dispatch({ type: 'email.snooze', targetId: id, until: null }); close() })
            : !done && times.length > 0 && act('Snooze', () => setSnoozing(true), 'snooze')}
        </div>
      )}
    </Floating>
  )
}

/** One card for a list: show() opens it beside the row, and closes it when pressed again. */
export function useEmailCard() {
  const [open, setOpen] = useState<{ id: string; from: HTMLElement } | null>(null)
  const show = useCallback((id: Email['id'], from: HTMLElement) => setOpen(o => (o?.id === id ? null : { id, from })), [])
  const card = <AnimatePresence>{open && <EmailCard key={open.id} id={open.id} from={open.from} onClose={() => setOpen(o => (o?.id === open.id ? null : o))} />}</AnimatePresence>
  return { show, card, openId: open?.id }
}
