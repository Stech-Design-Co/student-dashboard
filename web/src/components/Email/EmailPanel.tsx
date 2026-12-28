import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { arrange, dueDays, fmtReceived, keepOrder } from '../../data/derive.ts'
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

/** "Dr. Okafor" is O, "Priya Nair" is PN: titles don't count. */
const initials = (name: string) => name.split(' ').filter(w => !w.endsWith('.')).slice(0, 2).map(w => w[0]).join('').toUpperCase()

/** What's dealt with (its reply ticked in the agenda, or done on the Emails page) folds into Done; unticked there, it is back here and in the agenda.
 *  Newest first until you move one; that order is kept with your settings. Only Blueprint has the handles: Liquid's cards stand in columns. */
export function EmailPanel() {
  const { ui, setOrder, setDoneOpen } = useUi(), dispatch = useDispatch(), { row } = useListMotion(), sort = ui.theme === 'blueprint'
  const { emails } = useSnapshot(), now = useNow(), all = [...emails].sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
  const away = new Set(emails.filter(e => e.status === 'completed' || (e.snoozedUntil && Date.parse(e.snoozedUntil) > now.getTime())).map(e => e.id))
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
                <span className="t1 em-from" title={m.from}>{m.from}</span>
                <span className="t2 em-subj" title={m.subject}>{m.subject}</span>
                {/* What it needs from you, if anything; it stands out when that is due within two days, as a due tag does. */}
                {m.need && <span className={m.dueAt && dueDays(m.dueAt, now) <= 2 ? 'em-chip acc' : 'em-chip'} title={m.need}>{m.need}</span>}
                <span className="t2 em-when">{fmtReceived(m.receivedAt, now)}</span>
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
