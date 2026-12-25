import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown } from '../icons.tsx'
import { Drop, useDrop } from './Drop.tsx'
import { List, reveal } from './List.tsx'

interface Props { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; label: string; search?: boolean; className?: string }

/** One of a fixed list. With `search`, a long one is narrowed by typing. */
export function SelectField({ value, options, onChange, label, search, className = 'gi' }: Props) {
  const { open, setOpen, wrap, close, wrapProps } = useDrop()
  const id = useId()
  const [query, setQuery] = useState(''), [at, setAt] = useState(0), [keys, setKeys] = useState(false)
  const word = useRef({ text: '', t: 0 })
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = words.length ? options.filter(o => words.every(w => o.label.toLowerCase().includes(w))) : options
  const chosen = options.findIndex(o => o.value === value)
  const go = (i: number) => { flushSync(() => { setAt(i); setKeys(true) }); reveal(id, i) }
  const show = () => { setQuery(''); setAt(Math.max(0, chosen)); setOpen(true) }
  const pick = (v: string) => { close(); if (v !== value) onChange(v) }
  const onKey = (e: KeyboardEvent) => {
    const n = found.length
    if (!open) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setKeys(true); flushSync(show) } return }
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + 8, PageUp: at - 8, ...(search ? {} : { Home: 0, End: n - 1 }) }[e.key]
    if (to !== undefined) { e.preventDefault(); if (n) go(Math.max(0, Math.min(n - 1, to))) }
    else if (e.key === 'Enter' || (e.key === ' ' && !search)) { e.preventDefault(); if (found[at]) pick(found[at].value) }
    else if (!search && e.key.length === 1 && !e.ctrlKey && !e.metaKey) { // type "7" or "Noon" to get there
      word.current = { text: (e.timeStamp - word.current.t < 800 ? word.current.text : '') + e.key.toLowerCase(), t: e.timeStamp }
      const i = found.findIndex(o => o.label.toLowerCase().startsWith(word.current.text))
      if (i >= 0) go(i)
    }
  }
  const active = open && found[at] ? `${id}-${at}` : undefined
  return (
    <div className="fd fd-sel" {...wrapProps}>
      <button type="button" data-main className={`${className} fd-btn`} role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-label={label}
        aria-activedescendant={search ? undefined : active} onKeyDown={onKey} onClick={() => { if (open) setOpen(false); else { setKeys(false); show() } }}>
        <span>{options[chosen]?.label ?? value}</span><ChevronDown size={11} />
      </button>
      <Drop open={open} onClose={() => setOpen(false)} className={search ? 'fd-find' : ''}
        onShown={() => { if (search) wrap.current!.querySelector<HTMLElement>('.fd-search')?.focus({ preventScroll: true }); reveal(id, at) }}>{() => (<>
        {search && <input className="gi fd-search" type="text" aria-label={`Search: ${label.toLowerCase()}`} placeholder="Type to search" autoComplete="off" spellCheck={false}
          aria-controls={id} aria-activedescendant={active} value={query} onChange={e => { setQuery(e.target.value); setAt(0); setKeys(true) }}
          onKeyDown={e => { onKey(e); e.stopPropagation(); if (e.key === 'Escape' || e.key === 'Tab') wrapProps.onKeyDown(e) }} />}
        <List id={id} label={label} at={at} keys={keys} onAt={i => { setAt(i); setKeys(false) }} onPick={pick} rows={found.map(o => ({ ...o, on: o.value === value }))} />
        {!found.length && <p className="fd-none">No match.</p>}
      </>)}</Drop>
    </div>
  )
}
