import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from '../icons.tsx'

import { useTwice } from './useHold.ts'

interface Props { text: string; done: boolean; onToggle: () => void; onRename: (text: string) => void; /** Stands in the box while it isn't ticked. */ mark?: string; /** What it belongs to, in small print after the name. */ of?: string | null; /** Right after the name. */ after?: ReactNode; /** On a line of its own under it. */ under?: ReactNode }

/** A name being changed, in its own place. Enter or leaving saves, Esc doesn't. back: the keys ended it, so take the focus back. */
export function NameField({ text, onRename, onEnd }: { text: string; onRename: (text: string) => void; onEnd: (back: boolean) => void }) {
  const [draft, setDraft] = useState(text), field = useRef<HTMLInputElement>(null), over = useRef(false)
  useEffect(() => { field.current?.select() }, [])
  const close = (save: boolean, back: boolean) => {
    if (over.current) return // Enter and Esc take the field away, which also blurs it
    over.current = true
    const to = draft.trim()
    if (save && to && to !== text) onRename(to)
    onEnd(back)
  }
  return <input ref={field} className="tx-edit" aria-label={`New name for ${text}`} value={draft} autoFocus spellCheck={false} onChange={e => setDraft(e.target.value)} onBlur={() => close(true, false)}
    onKeyDown={e => { e.stopPropagation(); if (e.nativeEvent.isComposing) return; if (e.key === 'Enter') { e.preventDefault(); close(true, true) } if (e.key === 'Escape') { e.preventDefault(); close(false, true) } }} />
}

/** A box to tick and a name: click to tick, double-click the name (or F2 on the box) to change it. */
export function TaskCheck({ text, done, onToggle, onRename, mark, of, after, under }: Props) {
  const [editing, setEditing] = useState(false), box = useRef<HTMLInputElement>(null)
  const edit = () => setEditing(true)
  const { click, dblclick } = useTwice(onToggle, edit)
  return (
    <div className={done ? 'cb is-done' : 'cb'}>
      <label className="cb-box">
        <input ref={box} type="checkbox" checked={done} aria-label={text} aria-keyshortcuts="F2" onChange={onToggle} onKeyDown={e => { if (e.key === 'F2') { e.preventDefault(); edit() } }} />
        <span className="box">{mark && !done ? <span className="mark">{mark}</span> : <Check size={12} color="var(--accent-ink)" />}</span>
      </label>
      {editing
        ? <NameField text={text} onRename={onRename} onEnd={back => { setEditing(false); if (back) box.current?.focus() }} />
        : of || under ? <span className="tx-in" onClick={e => click(e.detail)} onDoubleClick={dblclick}><span className="tx">{text}{after}</span>{of && <span className="tx-of" title={of}>{of}</span>}{under}</span>
        : <span className="tx" onClick={e => click(e.detail)} onDoubleClick={dblclick}>{text}{after}</span>}
    </div>
  )
}
