import { useEffect, useRef, useState } from 'react'
import { Check } from '../icons.tsx'

/** How long a click on the name waits for a second one. The box itself ticks at once. */
const TWICE_MS = 250

interface Props { text: string; done: boolean; onToggle: () => void; onRename: (text: string) => void; /** Stands in the box while it isn't ticked. */ mark?: string; /** What it belongs to, in small print after the name. */ of?: string | null }

/** A box to tick and a name: click to tick, double-click the name (or F2 on the box) to change it. Enter or leaving saves, Esc doesn't. */
export function TaskCheck({ text, done, onToggle, onRename, mark, of }: Props) {
  const [draft, setDraft] = useState<string | null>(null), box = useRef<HTMLInputElement>(null), field = useRef<HTMLInputElement>(null)
  const wait = useRef(0), editing = draft !== null, over = useRef(false)
  useEffect(() => () => clearTimeout(wait.current), [])
  useEffect(() => { if (editing) field.current?.select() }, [editing])
  const edit = () => { over.current = false; setDraft(text) }
  const click = (n: number) => {
    if (n > 1) return
    clearTimeout(wait.current); wait.current = window.setTimeout(() => { wait.current = 0; onToggle() }, TWICE_MS)
  }
  const twice = () => {
    if (wait.current) { clearTimeout(wait.current); wait.current = 0 } else onToggle() // a slow second click: take the tick back
    edit()
  }
  const close = (save: boolean, back: boolean) => {
    if (over.current) return // Enter and Esc take the field away, which also blurs it
    over.current = true
    const to = (draft ?? '').trim()
    if (save && to && to !== text) onRename(to)
    setDraft(null); if (back) box.current?.focus()
  }
  return (
    <div className={done ? 'cb is-done' : 'cb'}>
      <label className="cb-box">
        <input ref={box} type="checkbox" checked={done} aria-label={text} aria-keyshortcuts="F2" onChange={onToggle} onKeyDown={e => { if (e.key === 'F2') { e.preventDefault(); edit() } }} />
        <span className="box">{mark && !done ? <span className="mark">{mark}</span> : <Check size={12} color="var(--accent-ink)" />}</span>
      </label>
      {editing
        ? <input ref={field} className="tx-edit" aria-label={`New name for ${text}`} value={draft} autoFocus spellCheck={false} onChange={e => setDraft(e.target.value)} onBlur={() => close(true, false)}
            onKeyDown={e => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') close(true, true); if (e.key === 'Escape') { e.stopPropagation(); close(false, true) } }} />
        : of ? <span className="tx-in" onClick={e => click(e.detail)} onDoubleClick={twice}><span className="tx">{text}</span><span className="tx-of" title={of}>{of}</span></span>
        : <span className="tx" onClick={e => click(e.detail)} onDoubleClick={twice}>{text}</span>}
    </div>
  )
}
