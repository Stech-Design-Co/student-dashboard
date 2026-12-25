import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { arrange, keepOrder } from '../../data/derive.ts'
import { Grip } from '../icons.tsx'
import { DoneSection, None } from '../Lists/DoneSection.tsx'
import { DueTag } from '../Lists/DueTag.tsx'
import { useListMotion, useReorderKey } from '../Lists/listMotion.ts'
import { useReorder } from '../Lists/useReorder.ts'
import { useHold } from '../Lists/useHold.ts'
import { Panel } from '../Panel.tsx'
import '../Lists/lists.css'
import { useRowMenu } from '../Lists/RowMenu.tsx'
import './email.css'

interface Mail { id: string; from: string; subject: string; reason: string; when: string; accent?: boolean }
// shortcut: made-up rows until emails can be imported. Shown only with sample data, never next to your own.
const SAMPLE: Mail[] = [
  { id: 'm1', from: 'Dr. Okafor', subject: 'Re: Thermo midterm review session moved to Thursday', reason: 'From professor', when: '2h', accent: true },
  { id: 'm2', from: 'Canvas', subject: 'Grade posted: Statics Homework 7', reason: 'Grade posted', when: '5h' },
  { id: 'm3', from: 'Priya Nair', subject: 'Can you send the lab data before Friday?', reason: 'Reply needed', when: 'Yesterday' },
  { id: 'm4', from: 'University Registrar', subject: 'Spring course registration closes November 15', reason: 'Deadline', when: 'Yesterday' },
  { id: 'm5', from: 'Prof. Lindqvist', subject: 'Fluid Mechanics project groups assigned', reason: 'From professor', when: 'Mon' },
  { id: 'm6', from: 'Career Services', subject: 'Reminder: internship fair RSVP due this week', reason: 'Deadline', when: 'Sun' },
]

/** "Dr. Okafor" is O, "Priya Nair" is PN: titles don't count. */
const initials = (name: string) => name.split(' ').filter(w => !w.endsWith('.')).slice(0, 2).map(w => w[0]).join('')

/** What's dealt with (its reply ticked in the agenda, or done on the Emails page) folds into Done; unticked there, it is back here and in the agenda.
 *  Newest first until you move one; that order is kept with your settings. Only Blueprint has the handles: Liquid's cards stand in columns. */
export function EmailPanel() {
  const { ui, setOrder, setDoneOpen } = useUi(), dispatch = useDispatch(), { row } = useListMotion(), sort = ui.theme === 'blueprint'
  const { emails } = useSnapshot(), away = new Set(emails.filter(e => e.status === 'completed' || (e.snoozedUntil && Date.parse(e.snoozedUntil) > Date.now())).map(e => e.id)), all = emails.length ? SAMPLE : []
  const newest = all.filter(m => !away.has(m.id)), mail = arrange(newest, ui.order.emails), ids = mail.map(m => m.id), dep = useReorderKey(ids)
  const { rowClass, rowProps, gripProps } = useReorder(ids, to => setOrder('emails', keepOrder(newest, to)), 'email', id => emails.some(e => e.id === id))
  const hold = useHold(emails, (id, status) => dispatch({ type: 'email.setStatus', targetId: id, status }))
  const menu = useRowMenu()
  const done = all.filter(m => emails.some(e => e.id === m.id && e.status === 'completed'))
  return (
    <Panel title="Email Highlights" grow className="email-panel">
      <div className="list-scroll">
      <ul className="em-list"><AnimatePresence initial={false}>
        {mail.map((m, i) => (
          <motion.li key={m.id} layout={sort} layoutDependency={dep} {...(sort ? row : { transition: row.transition })} className={sort ? `dr ${rowClass(m.id)}` : undefined} onContextMenu={menu.email(m.id)}>
            <div className="ri" {...(sort && rowProps(m.id, i))}>
              {sort && <button type="button" className="grip" {...gripProps(m.id, i, `${m.from}, ${m.subject}`)}><Grip /></button>}
              <button type="button" className="em">
                <span className="em-av" aria-hidden="true">{initials(m.from)}</span>
                <span className="t1 em-from">{m.from}</span>
                <span className="t2 em-subj" title={m.subject}>{m.subject}</span>
                <span className={m.accent ? 'em-chip acc' : 'em-chip'}>{m.reason}</span>
                <span className="t2 em-when">{m.when}</span>
              </button>
            </div>
          </motion.li>
        ))}
      </AnimatePresence></ul>
      <None when={!all.length}>No emails yet.</None>
      <DoneSection count={done.length} open={ui.doneOpen.highlights} onToggle={() => setDoneOpen('highlights', !ui.doneOpen.highlights)}>
        <AnimatePresence initial={false}>
          {done.map(m => (
            <motion.li key={m.id} className="row" {...row} onContextMenu={menu.email(m.id)}><span className="gs" aria-hidden="true" />
              <DueTag days={null} done={hold.shown(m.id, 'completed') === 'completed'} onToggle={() => hold.toggle(m.id)} name={`${m.from}, ${m.subject}`}><span className="tx"><span className="t1">{m.from}</span><span className="t2">{m.subject}</span></span></DueTag>
            </motion.li>
          ))}
        </AnimatePresence>
      </DoneSection>
      </div>
    </Panel>
  )
}
