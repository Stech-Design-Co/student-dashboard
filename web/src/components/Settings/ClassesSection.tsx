import { useEffect, useRef, useState } from 'react'
import { useDispatch, useSnapshot, useSource } from '../../data/DataProvider.tsx'
import { classNames } from '../../data/derive.ts'
import { IconButton } from '../Segmented.tsx'
import { Close, Pencil, Plus } from '../icons.tsx'

const MAX = 80 // as contracts/mutation.schema.json
const count = (n: number, what: string) => (n ? `${n} ${what}${n > 1 ? 's' : ''}` : '')
/** Esc is this field's or question's own: Settings must stay open. */
const ownEsc = (e: React.KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation() }

export function ClassesSection() {
  const snapshot = useSnapshot(), dispatch = useDispatch(), names = classNames(snapshot)
  const server = useSource().name === 'http' // only there is there a History to undo it from
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  /** Renaming onto a class there is waits for a yes. byKey: the focus may move to the question. */
  const [ask, setAsk] = useState<{ from: string; to: string; byKey: boolean } | null>(null)
  const [said, setSaid] = useState('')
  const root = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null)
  /** The row whose pencil gets the focus once it is there. */
  const next = useRef<string | null>(null)
  /** Set while a rename field is open, so leaving it saves once, and not after Enter or Esc. */
  const open = useRef(false)
  useEffect(() => {
    const b = next.current !== null && [...root.current!.querySelectorAll<HTMLElement>('[data-cls]')].find(x => x.dataset.cls === next.current)
    if (b) { next.current = null; b.focus() }
  })

  const like = (name: string, not?: string) => names.find(n => n !== not && n.toLowerCase() === name.toLowerCase())
  const add = () => {
    const name = draft.trim()
    field.current?.focus()
    if (!name) return
    const had = like(name)
    if (had) return setSaid(`You already have “${had}”.`)
    dispatch({ type: 'class.add', name })
    setDraft(''); setSaid(`Added “${name}”.`)
  }
  const edit = (name: string) => { open.current = true; setEditing(name); setAsk(null); setSaid('') }
  const save = (from: string, value: string, byKey: boolean) => {
    if (!open.current) return
    open.current = false
    setEditing(null)
    const to = value.trim(), had = to && like(to, from)
    if (had) return setAsk({ from, to: had, byKey })
    if (to && to !== from) dispatch({ type: 'class.rename', from, to })
    if (byKey) next.current = to || from
  }
  const cancel = (name: string) => { open.current = false; setEditing(null); setAsk(null); next.current = name }
  const join = ({ from, to }: { from: string; to: string }) => {
    dispatch({ type: 'class.rename', from, to })
    setAsk(null); setSaid(`“${from}” is now part of “${to}”.`); next.current = to
  }
  const remove = (name: string, i: number) => {
    dispatch({ type: 'class.remove', name })
    setSaid(`Removed “${name}”.`)
    const near = names[i + 1] ?? names[i - 1]
    if (near !== undefined) next.current = near
    else field.current?.focus()
  }

  const work = names.map(n => [count(snapshot.assignments.filter(a => a.course === n).length, 'assignment'), count(snapshot.exams.filter(e => e.course === n).length, 'exam')].filter(Boolean).join(', '))
  return (
    <div className="pop-section cls" ref={root}>
      <h3 className="h">Classes</h3>
      <div className="add cls-add">
        <div className="fields">
          <input ref={field} className="gi" aria-label="New class" placeholder="Add a class" maxLength={MAX} autoComplete="off" spellCheck={false} value={draft}
            onChange={e => { setDraft(e.target.value); setSaid('') }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add() }} />
          <IconButton label="Add class" accent onClick={add}><Plus /></IconButton>
        </div>
      </div>
      <p className="cls-said" role="status">{said}</p>
      {!names.length && <p className="set-note">No classes yet.</p>}
      <ul className="cls-list">
        {names.map((name, i) => (
          <li key={name} className="cls-row">
            {ask?.from === name ? (
              <div className="cls-ask" role="group" aria-label="Join classes" onKeyDown={e => { if (e.key === 'Escape') { ownEsc(e); cancel(name) } }}>
                <p>“{ask.to}” is already a class. Make “{name}” and “{ask.to}” one? {server ? 'You can undo this from History.' : 'This can’t be undone.'}</p>
                <button type="button" className="gb sbtn" onClick={() => join(ask)}>Make one</button>
                <button type="button" className="gb sbtn" autoFocus={ask.byKey} onClick={() => cancel(name)}>Cancel</button>
              </div>
            ) : editing === name ? (
              <input className="gi cls-edit" aria-label={`New name for ${name}`} defaultValue={name} maxLength={MAX} autoComplete="off" spellCheck={false}
                autoFocus onFocus={e => e.currentTarget.select()} onBlur={e => save(name, e.currentTarget.value, false)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); save(name, e.currentTarget.value, true) }
                  else if (e.key === 'Escape') { ownEsc(e); cancel(name) }
                }} />
            ) : (
              <>
                <div className="cls-text" onClick={() => edit(name)}>
                  <span className="cls-name">{name}</span>
                  <span className="t2">{work[i] || 'Nothing yet'}</span>
                </div>
                {work[i] ? <span /> : <button type="button" className="gb ic cls-btn" aria-label={`Remove ${name}`} title="Remove" onClick={() => remove(name, i)}><Close /></button>}
                <button type="button" className="gb ic cls-btn" data-cls={name} aria-label={`Rename ${name}`} title="Rename" onClick={() => edit(name)}><Pencil /></button>
              </>
            )}
          </li>
        ))}
      </ul>
      {work.some(Boolean) && <p className="set-note">A class with work in it can’t be removed.</p>}
    </div>
  )
}
