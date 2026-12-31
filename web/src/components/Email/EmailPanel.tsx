import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { arrange, dueClass, dueDays, dueTag, fmtReceived, fmtShortDate, keepOrder } from '../../data/derive.ts'
import { Grip } from '../icons.tsx'
import { DoneSection, None } from '../Lists/DoneSection.tsx'
import { DueTag } from '../Lists/DueTag.tsx'
import { useListMotion, useReorderKey } from '../Lists/listMotion.ts'
import { useReorder } from '../Lists/useReorder.ts'
import { useHold } from '../Lists/useHold.ts'
import { Panel } from '../Panel.tsx'
import '../Lists/lists.css'
import { useRowMenu } from '../Lists/RowMenu.tsx'
import { useEmailCard } from './EmailCard.tsx'
import { useUnsaved } from './useMail.ts'
import './email.css'

/** "Dr. Okafor" is O, "Priya Nair" is PN: titles don't count. */
const initials = (name: string) => name.split(' ').filter(w => !w.endsWith('.')).slice(0, 2).map(w => w[0]).join('').toUpperCase()

/** What's dealt with (its reply ticked in the agenda, or done on the Emails page) folds into Resolved; reopened there, it is back here and in the agenda.
 *  Newest first until you move one; that order is kept with your settings. Only Blueprint has the handles: Liquid's cards stand in columns. */
export function EmailPanel() {
  const { ui, setOrder, setDoneOpen } = useUi(), dispatch = useDispatch(), { row } = useListMotion(), sort = ui.theme === 'blueprint'
  const { emails } = useSnapshot(), now = useNow(), all = [...emails].sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))
  const newest = all.filter(e => e.status !== 'completed' && !(e.snoozedUntil && Date.parse(e.snoozedUntil) > now.getTime())), mail = arrange(newest, ui.order.emails), ids = mail.map(m => m.id), dep = useReorderKey(ids)
  const { rowClass, rowProps, gripProps } = useReorder(ids, to => setOrder('emails', keepOrder(newest, to)), 'email', id => emails.some(e => e.id === id))
  const hold = useHold(emails, (id, status) => dispatch({ type: 'email.setStatus', targetId: id, status }))
  const menu = useRowMenu(), { show, card, openId } = useEmailCard(), unsaved = useUnsaved()
  const done = all.filter(m => m.status === 'completed')
  return (
    <Panel title="Email Highlights" grow className="email-panel">
      <div className="list-scroll">
      <ul className="em-list"><AnimatePresence initial={false}>
        {mail.map((m, i) => {
          // What the row says under the sender (Settings > Emails). Without a summary it shows what there is: the subject and how the text starts.
          const summary = sort && ui.mailRows === 'summary' ? m.summary : null, preview = sort && !summary ? m.preview : null
          // As on the other lists, from the day its tag gets a colour there.
          const days = sort && m.need !== null && m.dueAt ? dueDays(m.dueAt, now) : null, due = days !== null && dueClass(days) !== 'n' ? `Due ${fmtShortDate(m.dueAt!)}` : null
          return (
          <motion.li key={m.id} layout={sort} layoutDependency={dep} {...(sort ? row : { transition: row.transition })} className={sort ? `dr ${rowClass(m.id)}` : undefined} onContextMenu={menu.email(m.id)}>
            <div className="ri" {...(sort && rowProps(m.id, i))}>
              {sort && <button type="button" className="grip" {...gripProps(m.id, i, `${m.from}, ${m.subject}`)}><Grip /></button>}
              <button type="button" className={summary ? 'em has-sum' : preview ? 'em has-pre' : 'em'} data-mail={m.id} aria-haspopup="dialog" aria-expanded={openId === m.id} onClick={e => show(m.id, e.currentTarget)}>
                <span className="em-av" aria-hidden="true">{initials(m.from)}</span>
                <span className="t1 em-from" title={m.from}>{m.from}</span>
                {summary ? <span className="t2 em-sum" title={summary} dir="auto">{summary}</span> : <span className="t2 em-subj" title={m.subject}>{m.subject}</span>}
                {preview && <span className="t2 em-pre" dir="auto">{preview}</span>}
                {/* What it needs from you, if anything; it stands out when that is due within two days, as a due tag does. */}
                {unsaved.has(m.id) ? <span className="em-chip acc">Draft not saved</span> : m.need && !summary && !preview && <span className={m.dueAt && dueDays(m.dueAt, now) <= 2 ? 'em-chip acc' : 'em-chip'} title={m.need}>{m.need}</span>}
                {due && <span className={`tg em-due ${dueClass(days!)}`} role="img" aria-label={due} title={due}><span className="d">{dueTag(days!)}</span></span>}
                <span className="t2 em-when">{fmtReceived(m.receivedAt, now)}</span>
              </button>
            </div>
          </motion.li>
          )
        })}
      </AnimatePresence></ul>
      <None when={!all.length}>No emails yet.</None>
      <DoneSection count={done.length} open={ui.doneOpen.highlights} onToggle={() => setDoneOpen('highlights', !ui.doneOpen.highlights)}>
        <AnimatePresence initial={false}>
          {done.map(m => (
            <motion.li key={m.id} className="row" {...row} onContextMenu={menu.email(m.id)}><span className="gs" aria-hidden="true" />
              <DueTag days={null} done={hold.shown(m.id, 'completed') === 'completed'} onToggle={() => hold.toggle(m.id)} name={`${m.from}, ${m.subject}`}><button type="button" className="tx em-open" data-mail={m.id} aria-haspopup="dialog" aria-expanded={openId === m.id} onClick={e => show(m.id, e.currentTarget)}><span className="t1">{m.from}</span><span className="t2">{m.subject}</span></button></DueTag>
            </motion.li>
          ))}
        </AnimatePresence>
      </DoneSection>
      </div>
      {card}
    </Panel>
  )
}
