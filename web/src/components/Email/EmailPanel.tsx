import { useSnapshot } from '../../data/DataProvider.tsx'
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

export function EmailPanel() {
  // Done or snoozed on the Emails page: gone from here too.
  const away = new Set(useSnapshot().emails.filter(e => e.status === 'completed' || (e.snoozedUntil && Date.parse(e.snoozedUntil) > Date.now())).map(e => e.id))
  return (
    <Panel title="Email Highlights" grow className="email-panel">
      <ul className="list-scroll em-list">
        {MAIL.filter(m => !away.has(m.id)).map(m => (
          <li key={m.id}>
            <button type="button" className="em">
              <span className="em-av" aria-hidden="true">{initials(m.from)}</span>
              <span className="t1 em-from">{m.from}</span>
              <span className="t2 em-subj" title={m.subject}>{m.subject}</span>
              <span className={m.accent ? 'em-chip acc' : 'em-chip'}>{m.reason}</span>
              <span className="t2 em-when">{m.when}</span>
            </button>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
