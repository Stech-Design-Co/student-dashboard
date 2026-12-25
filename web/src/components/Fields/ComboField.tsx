import { useId, useState, type InputHTMLAttributes } from 'react'
import { flushSync } from 'react-dom'
import { ChevronDown } from '../icons.tsx'
import { Drop, useDrop } from './Drop.tsx'
import { List, reveal, type Row } from './List.tsx'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & { value: string; onChange: (v: string) => void; options: string[]; listLabel: string }

/** Free text with everything there already is: a click shows the whole list, typing narrows it. */
export function ComboField({ value, onChange, options, listLabel, ...rest }: Props) {
  const { open, setOpen, main, wrapProps } = useDrop()
  const id = useId()
  const [typed, setTyped] = useState(false) // only what you type since opening narrows the list
  const [at, setAt] = useState(-1), [keys, setKeys] = useState(false)
  const name = value.trim(), low = name.toLowerCase()
  const found = typed ? options.filter(o => o.toLowerCase().includes(low)) : options
  const add = name && !options.some(o => o.toLowerCase() === low) ? name : null
  const rows: Row[] = [...found.map(o => ({ value: o, label: o, on: o === name })), ...(add ? [{ value: add, label: `Add “${add}”` }] : [])]
  const show = () => { if (!open && (options.length || name)) { setTyped(false); setAt(-1); setOpen(true) } }
  const pick = (v: string) => { onChange(v); main().focus(); setOpen(false) }
  const shown = open && rows.length > 0
  return (
    <div className="fd fd-combo" {...wrapProps}>
      <input className="gi" type="text" data-main role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={shown} aria-controls={id}
        aria-activedescendant={shown && at >= 0 ? `${id}-${at}` : undefined} autoComplete="off" spellCheck={false} {...rest} value={value} onClick={show}
        onChange={e => { onChange(e.target.value); setTyped(true); setAt(e.target.value.trim() ? 0 : -1); setKeys(true); setOpen(options.length > 0 || e.target.value.trim() !== '') }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) return show()
            const n = rows.length, i = e.key === 'ArrowDown' ? (at + 1) % n : (at <= 0 ? n : at) - 1
            flushSync(() => { setAt(i); setKeys(true) }); reveal(id, i)
          } else if (e.key === 'Enter' && open) {
            // Takes the row it is on; if that is already what stands there, the form takes the Enter.
            if (rows[at] && rows[at].value !== value) { e.preventDefault(); pick(rows[at].value) } else setOpen(false)
          }
        }} />
      <button type="button" className="fd-ic" tabIndex={-1} aria-label={`Show ${listLabel.toLowerCase()}`} onMouseDown={e => e.preventDefault()}
        onClick={() => { main().focus(); if (open) setOpen(false); else show() }}><ChevronDown size={12} /></button>
      <Drop className="fd-names" open={shown} onClose={() => setOpen(false)} onShown={() => reveal(id, rows.findIndex(r => r.on))}>{() =>
        <List id={id} label={listLabel} rows={rows} at={at} keys={keys} onAt={i => { setAt(i); setKeys(false) }} onPick={pick} />}</Drop>
    </div>
  )
}
