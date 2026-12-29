import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useSnapshot, useSource } from '../../data/DataProvider.tsx'
import type { DataSource } from '../../data/source.ts'
import type { MailText } from '../../data/types.ts'

const PAUSE_MS = 800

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
/** Drafts being written, and those that came while their email wasn't open, with what stood there before: it is offered back when you open it. */
const asking = new Map<string, { before: string | null; came: Promise<string | null> }>()
/** The emails whose draft isn't saved, for their rows to say so. */
export const useUnsaved = () => useSyncExternalStore(f => { watching.add(f); return () => { watching.delete(f) } }, () => marked)

/** An open email: its text, and the draft of your reply. The card and the Emails page share it; each email open has its own (key).
 *  here: false once it starts to close. */
export function useMail(id: string, here = true) {
  const source = useSource(), row = useSnapshot().emails.find(e => e.id === id), field = useRef<HTMLTextAreaElement>(null)
  const [got, setGot] = useState<{ mail: MailText | null } | 'failed' | null>(null)
  const [slow, setSlow] = useState(false) // shown without the text, rather than not at all
  const [draft, setDraft] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState<string | null>(null)
  /** Your words from before, when the draft has changed since: elsewhere, or because you asked for another (asked). */
  const [older, setOlder] = useState<{ text: string; asked: boolean } | null>(null)
  const base = useRef<string | null>(null)
  /** A draft was asked for here, and what is left of that: it is being written, or has just come. */
  const [asked, setAsked] = useState<'writing' | 'come' | 'failed' | null>(null)
  const now = useRef(draft); now.current = draft
  const typed = useRef<string | null>(null), timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  const save = useCallback((leaving = false) => {
    clearTimeout(timer.current)
    const text = typed.current
    if (text === null) return
    typed.current = null
    void send(source, id, text, base.current, leaving).then(why => { if (!why) base.current = text.trim() ? text : null; setProblem(why) })
  }, [source, id])
  const [again, setAgain] = useState(0), open = useRef(false)
  useEffect(() => { open.current = true; return () => { open.current = false } }, [])
  /** Waits for a draft that was asked for, and shows it. True when one came. */
  const follow = useCallback(async (run: { before: string | null; came: Promise<string | null> }): Promise<boolean> => {
    setAsked('writing'); setProblem('')
    const came = await run.came, { before } = run
    if (!open.current) return false // whoever opens it next is shown it
    asking.delete(id)
    if (came === null) { setAsked('failed'); if (before) setProblem('No new draft came. This is the one from before.'); return false }
    base.current = came; setDraft(came); setAsked('come'); setOlder(before?.trim() && before !== came ? { text: before, asked: true } : null)
    return true
  }, [id])
  /** quiet: what is there stays until the new one has come, and if none comes. */
  const load = useCallback((quiet = false) => {
    if (!quiet) setGot(null)
    void (sending.get(id) ?? Promise.resolve('')).then(() => source.mail(id)).then(mail => {
      if (quiet && now.current !== null) return setGot({ mail }) // a draft is on screen, and you may be typing in it
      const mine = unsaved.get(id), there = mail?.draft || null, holds = mine && mine.base === there
      base.current = there
      if (holds) typed.current = mine.text
      setDraft(holds ? mine.text : mail?.draft ?? null) // an empty one is a field you emptied
      setOlder(mine && !holds && mine.text !== there ? { text: mine.text, asked: false } : null)
      if (mine && !holds) { unsaved.delete(id); tell() }
      setGot({ mail })
      save()
      const run = asking.get(id); if (run) void follow(run)
    }, () => { if (quiet) setTimeout(() => setAgain(n => n + 1), 10_000); else setGot('failed') })
  }, [source, id, save, follow])
  useEffect(() => load(), [load])
  useEffect(() => { const t = setTimeout(() => setSlow(true), 300); return () => clearTimeout(t) }, [])
  useEffect(() => { if (!here) save() }, [here, save]) // it starts closing: now, not when its fade ends
  useEffect(() => {
    const leave = () => save(true), hidden = () => { if (document.visibilityState === 'hidden') save(true) }
    addEventListener('pagehide', leave); document.addEventListener('visibilitychange', hidden)
    return () => { removeEventListener('pagehide', leave); document.removeEventListener('visibilitychange', hidden); save() }
  }, [save])

  const mail = got && got !== 'failed' ? got.mail : null
  // It stays open while an agent works: a draft or a text that comes later shows up by itself.
  const news = got !== null && got !== 'failed' && asked !== 'writing' && ((!!row?.draft && draft === null) || (!!row?.preview && !mail?.text))
  useEffect(() => { if (news) load(true) }, [news, load, again])

  const writing = asked === 'writing' || (mail?.asked === 'writing' && !draft)
  return {
    field, got, mail, slow, draft, problem, asked, older, writing, load, save,
    failed: !draft && !writing && (asked === 'failed' || (mail?.asked === 'failed' && !asked)),
    agent: mail?.draftBy || 'your agent', Agent: mail?.draftBy || 'Your agent', copied: copied !== null && copied === draft,
    type(text: string) { setDraft(text); setProblem(''); typed.current = text; clearTimeout(timer.current); timer.current = setTimeout(save, PAUSE_MS) },
    /** Back to your words from before. */
    restore() { const text = older!.text; setDraft(text); typed.current = text; setOlder(null); save(); field.current?.focus() },
    async copy(): Promise<boolean> {
      // A page over plain http, other than this computer's, has no clipboard.
      try { await navigator.clipboard.writeText(draft!); setCopied(draft); return true } catch { field.current?.select(); setProblem('Couldn’t copy. It is selected: copy it yourself.'); return false }
    },
    /** Asks an agent for a draft, or for another one. wish: what you want it to say, or changed. True when one came. */
    async ask(wish?: string): Promise<boolean> {
      if (writing || asking.has(id)) return false
      save()
      if (!source.askDraft) { // the look of it is there, the way to an agent isn't yet
        setAsked('writing'); setProblem('')
        await new Promise(r => setTimeout(r, 2600))
        setAsked(null); setProblem('No agent is connected to this button yet.')
        return false
      }
      const run = { before: draft, came: (sending.get(id) ?? Promise.resolve('')).then(() => source.askDraft!(id, wish)).catch(() => null) }
      asking.set(id, run)
      return follow(run)
    },
  }
}
