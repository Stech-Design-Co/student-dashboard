import { AnimatePresence, motion, useIsPresent, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react'
import { useDispatch, useNow, useSnapshot, useSource, useUi } from '../../data/DataProvider.tsx'
import { dayDiff, fmtClock, fmtReceived } from '../../data/derive.ts'
import { planDay, planView, wakeTimes } from '../../data/plan.ts'
import type { DataSource } from '../../data/source.ts'
import type { Email, MailText, Ref } from '../../data/types.ts'
import { Floating } from '../Calendar/EventPopover.tsx'
import { expand } from '../../motion.ts'
import { Check, Close, Copy, InfoIcon } from '../icons.tsx'
import { Writing } from './Writing.tsx'
import '../Calendar/calendar.css'
import './email.css'

const EDGE = 12, PAUSE_MS = 800

/* What you type in a draft. It is sent one save after another; what couldn't be saved is kept here, for as long as the page is,
   with the draft it was written over (base): if that has changed since, on another device, the newer one isn't overwritten. */
const sending = new Map<string, Promise<string>>(), unsaved = new Map<string, { text: string; base: string | null }>(), latest = new Map<string, number>(), watching = new Set<() => void>()
let marked: ReadonlySet<string> = new Set()
function tell() { marked = new Set(unsaved.keys()); for (const f of watching) f() }
/** leaving: the page may be gone in a moment, so it doesn't wait for an earlier save. */
function send(source: DataSource, id: string, text: string, base: string | null, leaving = false): Promise<string> {
  const nth = (latest.get(id) ?? 0) + 1, before = sending.get(id) ?? Promise.resolve('')
  latest.set(id, nth)
  const saved = leaving ? source.saveDraft(id, text) : before.then(() => source.saveDraft(id, text))
  const next = Promise.all([saved, before]).then(([why]) => {
    if (latest.get(id) === nth) { if (why) unsaved.set(id, { text, base }); else unsaved.delete(id); tell() } // an older one says nothing about what is typed now
    return why ?? ''
  })
  sending.set(id, next)
  return next
}
/** The emails whose draft isn't saved, for their rows to say so. */
export const useUnsaved = () => useSyncExternalStore(f => { watching.add(f); return () => { watching.delete(f) } }, () => marked)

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
const longDate = (d: Date, now: Date) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(Math.abs(dayDiff(now, d)) > 180 && { year: 'numeric' }) })

/** from: the button in the row that opened it, which gets the focus back. */
function EmailCard({ id, from, onClose }: { id: string; from: HTMLElement; onClose: () => void }) {
  const snapshot = useSnapshot(), dispatch = useDispatch(), now = useNow(), source = useSource(), { ui } = useUi()
  const found = snapshot.emails.find(e => e.id === id), kept = useRef(found)
  if (found) kept.current = found
  const email = kept.current
  const box = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), here = useIsPresent()

  const [got, setGot] = useState<{ mail: MailText | null } | 'failed' | null>(null)
  const [slow, setSlow] = useState(false) // shown without the text, rather than not at all
  const [draft, setDraft] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  const [snoozing, setSnoozing] = useState(false)
  /** Your words from before, when the draft has changed since. */
  const [older, setOlder] = useState<string | null>(null)
  const base = useRef<string | null>(null)
  /** A draft was asked for here, and what is left of that: it is being written, or has just come. */
  const [asked, setAsked] = useState<'writing' | 'come' | 'failed' | null>(null), still = useReducedMotion()
  const typed = useRef<string | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const save = useCallback((leaving = false) => {
    clearTimeout(timer.current)
    const text = typed.current
    if (text === null) return
    typed.current = null
    void send(source, id, text, base.current, leaving).then(why => { if (!why) base.current = text.trim() ? text : null; setProblem(why) })
  }, [source, id])
  const load = useCallback(() => {
    setGot(null)
    void (sending.get(id) ?? Promise.resolve('')).then(() => source.mail(id)).then(mail => {
      const mine = unsaved.get(id), there = mail?.draft || null, holds = mine && mine.base === there
      base.current = there
      if (holds) typed.current = mine.text
      setDraft(holds ? mine.text : mail?.draft ?? null) // an empty one is a field you emptied
      setOlder(mine && !holds && mine.text !== there ? mine.text : null)
      if (mine && !holds) { unsaved.delete(id); tell() }
      setGot({ mail })
      save()
    }, () => setGot('failed'))
  }, [source, id, save])
  useEffect(load, [load])
  useEffect(() => { const t = setTimeout(() => setSlow(true), 300); return () => clearTimeout(t) }, [])
  useEffect(() => { if (!here) save() }, [here, save]) // it starts closing: now, not when its fade ends
  useEffect(() => {
    const leave = () => save(true), hidden = () => { if (document.visibilityState === 'hidden') save(true) }
    addEventListener('pagehide', leave); document.addEventListener('visibilitychange', hidden)
    return () => { removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', hidden); save() }
  }, [save])

  const shown = !!email && (got !== null || slow)
  useBeside(box, from.closest('li') ?? from, shown)
  useEffect(() => { if (shown) box.current?.focus({ preventScroll: true }) }, [shown])
  const mail = got && got !== 'failed' ? got.mail : null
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
  const times = wakeTimes(email, now), agent = mail?.draftBy || 'your agent', Agent = mail?.draftBy || 'Your agent'
  const writing = asked === 'writing' || (mail?.asked === 'writing' && !draft), failed = !draft && !writing && (asked === 'failed' || (mail?.asked === 'failed' && !asked))
  const button = !draft && mail !== null && mail.asked !== 'writing' && (failed || writing || !ui.draftsAuto)
  /** Its row leaves: the next one gets the focus. */
  const leave = (change: () => void) => {
    const rows = [...(from.closest('.panel, .pg') ?? document).querySelectorAll<HTMLElement>('[data-mail]')], i = rows.indexOf(from)
    change()
    close(rows[i + 1] ?? rows[i - 1] ?? from)
  }
  const copy = async () => {
    // A page over plain http, other than this computer's, has no clipboard.
    try { await navigator.clipboard.writeText(draft!); setCopied(draft) } catch { field.current?.select(); setProblem('Couldn’t copy. It is selected: copy it yourself.') }
  }
  const askFor = async () => {
    if (writing) return
    setAsked('writing'); setProblem('')
    if (!source.askDraft) { // the look of it is there, the way to an agent isn't yet
      await new Promise(r => setTimeout(r, 2600))
      setAsked(null); setProblem('No agent is connected to this button yet.')
      return
    }
    const came = await source.askDraft(id).catch(() => null)
    if (came === null) return setAsked('failed')
    base.current = came; setDraft(came); setAsked('come')
    setTimeout(() => { if (document.activeElement === document.body) box.current?.focus({ preventScroll: true }) }) // the button that had the focus is gone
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
        {got === null && <p className="mc-none" role="status">Loading</p>}
        {got === 'failed' && <p className="mc-none" role="alert">Can’t load the email. The server can’t be reached. <button type="button" className="sig-act" onClick={load}>try again</button></p>}
        {got !== null && got !== 'failed' && (mail?.text ? <div className="mc-text">{mail.text}</div> : <p className="mc-none">No text is kept for this email.</p>)}
        {!!mail?.attachments.length && <p className="mc-files"><InfoIcon />
          <span>{mail.attachments.length === 1 ? '1 attachment' : `${mail.attachments.length} attachments`}, not kept here: <bdi>{mail.attachments.join(', ')}</bdi></span></p>}
      </div>
      {(draft !== null || writing) && (
        <motion.div className="mc-unfold" initial={asked && !still ? { height: 0, opacity: 0 } : false} animate={{ height: 'auto', opacity: 1 }} transition={expand}><div className="mc-draft">
          <div className="mc-drafthead">
            <DraftIcon busy={writing} /><span role="status">{writing ? `${Agent} is writing…` : `Draft from ${agent}`}</span>
            {!writing && <button type="button" className="gb mc-copy" aria-label={copied === draft ? 'Copied' : 'Copy the draft'} title={copied === draft ? 'Copied' : 'Copy the draft'} onClick={() => void copy()}>{copied === draft ? <Check /> : <Copy />}</button>}
          </div>
          {writing ? <Writing /> : <textarea ref={field} className={asked === 'come' ? 'mc-field come' : 'mc-field'} dir="auto" maxLength={10_000} aria-label={`Draft of your reply to ${email.from}`} value={draft!}
            onChange={e => { setDraft(e.target.value); setProblem(''); typed.current = e.target.value; clearTimeout(timer.current); timer.current = setTimeout(save, PAUSE_MS) }} onBlur={() => save()} />}
        </div></motion.div>
      )}
      <p className="mc-problem" role="status">{problem}{!problem && older !== null && <>The draft was changed since you typed here, and yours wasn’t saved. <button type="button" className="sig-act"
        onClick={() => { setDraft(older); typed.current = older; setOlder(null); save(); field.current?.focus() }}>use yours</button></>}</p>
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
