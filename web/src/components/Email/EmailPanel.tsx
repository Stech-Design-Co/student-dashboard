import { motion } from 'motion/react'
import { useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { arrange, keepOrder } from '../../data/derive.ts'
import { Grip } from '../icons.tsx'
import { useListMotion, useReorderKey } from '../Lists/listMotion.ts'
import { useReorder } from '../Lists/useReorder.ts'
import { Panel } from '../Panel.tsx'
import './email.css'

interface Mail { id: string; from: string; subject: string; reason: string; when: string; accent?: boolean }
// shortcut: mock rows until Hermes ingests email highlights (Phase 6)
const MAIL: Mail[] = [
  { id: 'm1', from: 'Dr. Okafor', subject: 'Re: Thermo midterm review session moved to Thursday', reason: 'From professor', when: '2h', accent: true },
  { id: 'm2', from: 'Canvas', subject: 'Grade posted: Statics Homework 7', reason: 'Grade posted', when: '5h' },
  { id: 'm3', from: 'Priya Nair', subject: 'Can you send the lab data before Friday?', reason: 'Reply needed', when: 'Yesterday' },
  { id: 'm4', from: 'University Registrar', subject: 'Spring course registration closes November 15', reason: 'Deadline', when: 'Yesterday' },
  { id: 'm5', from: 'Prof. Lindqvist', subject: 'Fluid Mechanics project groups assigned', reason: 'From professor', when: 'Mon' },
  { id: 'm6', from: 'Career Services', subject: 'Reminder: internship fair RSVP due this week', reason: 'Deadline', when: 'Sun' },
]

/** "Dr. Okafor" is O, "Priya Nair" is PN: titles don't count. */
const initials = (name: string) => name.split(' ').filter(w => !w.endsWith('.')).slice(0, 2).map(w => w[0]).join('')

/** Newest first until you move one; that order stays on this device. Only Blueprint has the handles: Liquid's cards stand in columns. */
export function EmailPanel() {
  const { ui, setOrder } = useUi(), { row } = useListMotion(), sort = ui.theme === 'blueprint'
  // Done or snoozed on the Emails page: gone from here too.
  const { emails } = useSnapshot(), away = new Set(emails.filter(e => e.status === 'completed' || (e.snoozedUntil && Date.parse(e.snoozedUntil) > Date.now())).map(e => e.id))
  const newest = MAIL.filter(m => !away.has(m.id)), mail = arrange(newest, ui.order.emails), ids = mail.map(m => m.id), dep = useReorderKey(ids)
  const { rowClass, rowProps, gripProps } = useReorder(ids, to => setOrder('emails', keepOrder(newest, to)), 'email', id => emails.some(e => e.id === id))
  return (
    <Panel title="Email Highlights" grow className="email-panel">
      <ul className="list-scroll em-list">
        {mail.map((m, i) => (
          <motion.li key={m.id} layout={sort} layoutDependency={dep} transition={row.transition} className={sort ? `dr ${rowClass(m.id)}` : undefined}>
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
      </ul>
    </Panel>
  )
}
