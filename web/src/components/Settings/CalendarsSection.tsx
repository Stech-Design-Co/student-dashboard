import { useEffect, useRef, useState } from 'react'
import { useDispatch, useSnapshot, useSource, useUi } from '../../data/DataProvider.tsx'
import { OWN_CALENDAR } from '../../data/reduce.ts'
import { uid } from '../../data/storage.ts'
import type { Calendar, Source } from '../../data/types.ts'
import { Act, Twice } from '../Actions.tsx'
import { PickerPop } from '../Blueprint/AccentPicker.tsx'
import { freshColor, isOwn, NAME_MAX, nameProblem } from '../Calendar/calendarNames.ts'
import { LookEdit } from '../Calendar/CalendarsMenu.tsx'
import { IconButton } from '../Segmented.tsx'
import { Plus } from '../icons.tsx'

/** Settings > Calendar > Calendars: your own to add, rename, recolor and delete, and the feeds' to show your way. */
export function CalendarsSection({ from }: { from: Record<Source, string> }) {
  const snapshot = useSnapshot(), dispatch = useDispatch(), { realCalendars, setCalendarLook } = useUi()
  const server = useSource().name === 'http' // only there is there a History to undo it from
  const [draft, setDraft] = useState('')
  const [color, setColor] = useState<string | null>(null)
  const was = useRef<string | null>(null)
  const [said, setSaid] = useState('')
  /** The calendar with events whose Delete waits for an answer. */
  const [ask, setAsk] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null), root = useRef<HTMLDivElement>(null)
  /** Where the focus goes once the question is gone: the Delete button that opened it. */
  const back = useRef<string | null>(null)
  useEffect(() => {
    if (back.current === null) return
    root.current!.querySelector<HTMLElement>(`[data-cal="${CSS.escape(back.current)}"] .cal-del`)?.focus()
    back.current = null
  })
  const hue = color ?? freshColor(snapshot.calendars)

  const add = () => {
    const name = draft.trim()
    field.current?.focus()
    if (!name) return
    const problem = nameProblem(name, snapshot.calendars)
    if (problem) return setSaid(problem)
    dispatch({ type: 'calendar.add', calendar: { id: uid(), name, color: hue, source: 'manual' } })
    setDraft(''); setColor(null); setSaid(`Added “${name}”.`)
  }
  const undoable = server ? ' You can undo this from History.' : ''
  const remove = (c: Calendar, events: 'delete' | 'move') => {
    dispatch({ type: 'calendar.delete', targetId: c.id, events })
    setCalendarLook(c.id, null)
    setAsk(null); setSaid(`Deleted “${c.name}”.${undoable}`)
    field.current?.focus()
  }
  const keep = (id: string) => { setAsk(null); back.current = id }
  const personal = snapshot.calendars.find(c => c.id === OWN_CALENDAR)?.name ?? 'Personal'

  return (
    <div className="pop-section cals" ref={root}>
      <h3 className="h">Calendars</h3>
      <ul className="cals-list">
        {snapshot.calendars.map(c => {
          const real = realCalendars.find(r => r.id === c.id)!, n = snapshot.events.filter(e => e.calendarId === c.id).length, events = `${n || 'No'} event${n === 1 ? '' : 's'}`
          return (
            <li key={c.id} className="cals-row" data-cal={c.id}>
              <span className="cdot" style={{ background: c.color }} aria-hidden="true" />
              <div className="cals-text">
                <span className="cls-name">{c.name}</span>
                <span className="t2">{isOwn(c) ? events : `From ${from[c.source]}`}</span>
              </div>
              <LookEdit real={real} name={c.name} color={c.color} button="edit" />
              {!isOwn(c) || c.id === OWN_CALENDAR ? <span />
                : n ? <span><button type="button" className="sig-act cal-del" aria-label={`Delete ${c.name}`} aria-expanded={ask === c.id} onClick={() => setAsk(ask === c.id ? null : c.id)}>delete</button></span>
                : <span><Twice label="delete" name={`Delete ${c.name}`} onGo={() => remove(c, 'delete')} /></span>}
              {ask === c.id && n > 0 && (
                <div className="cals-ask" role="group" aria-label={`Delete ${c.name}`} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); keep(c.id) } }}>
                  <p>“{c.name}” has {n} event{n === 1 ? '' : 's'}. {server ? 'You can undo either choice from History.' : 'This can’t be undone.'}</p>
                  <Act label={`delete ${n === 1 ? 'its event' : `its ${n} events`} too`} onClick={() => remove(c, 'delete')} />
                  <Act label={`move ${n === 1 ? 'it' : 'them'} to ${personal}`} onClick={() => remove(c, 'move')} />
                  <Act label="cancel" autoFocus onClick={() => keep(c.id)} />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="cls-add cals-add">
        <div className="fields">
          <button type="button" className="gb cals-color" popoverTarget="cal-new-color" aria-label="Color of the new calendar" title="Color of the new calendar"><span className="cdot" style={{ background: hue }} /></button>
          <input ref={field} className="gi" aria-label="New calendar" placeholder="New calendar" maxLength={NAME_MAX} autoComplete="off" spellCheck={false} value={draft}
            onChange={e => { setDraft(e.target.value); setSaid('') }} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add() }} />
          <IconButton label="Add calendar" accent onClick={add}><Plus /></IconButton>
        </div>
      </div>
      <PickerPop id="cal-new-color" label="Color of the new calendar" accent={hue} onPick={setColor} onOpen={() => { was.current = color }} onCancel={() => setColor(was.current)} />
      <p className="cls-said" role="status">{said}</p>
    </div>
  )
}
