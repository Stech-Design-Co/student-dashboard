import { useRef, useState } from 'react'
import { Plus } from '../icons.tsx'
import { IconButton } from '../Segmented.tsx'

/** The field and button under a list. Enter or the button adds; the field keeps the focus for the next one. */
export function AddTask({ id, label, placeholder, onAdd }: { id: string; label: string; placeholder: string; onAdd: (text: string) => void }) {
  const [draft, setDraft] = useState(''), field = useRef<HTMLInputElement>(null)
  const add = () => { const text = draft.trim(); if (text) { onAdd(text); setDraft('') } field.current?.focus() }
  return (
    <div className="add">
      <label htmlFor={id}>{label}</label>
      <div className="fields">
        <input id={id} ref={field} type="text" className="gi" placeholder={placeholder} value={draft}
          onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add() }} />
        <IconButton label={label} accent onClick={add}><Plus /></IconButton>
      </div>
    </div>
  )
}
