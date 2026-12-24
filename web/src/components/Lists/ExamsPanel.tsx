import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays, fmtShortDate } from '../../data/derive.ts'
import type { Exam } from '../../data/types.ts'
import { Panel } from '../Panel.tsx'
import { DoneSection, None } from './DoneSection.tsx'
import { DueTag } from './DueTag.tsx'
import { useListMotion } from './listMotion.ts'
import { useHold } from './useHold.ts'
import './lists.css'


/** The exam list and its Done section, without a panel around them. */
export function ExamsList() {
  const { row: rowMotion } = useListMotion()
  const { exams } = useSnapshot(); const dispatch = useDispatch(); const now = useNow()
  const { ui, setDoneOpen } = useUi()
  const open = exams.filter(e => e.status === 'todo').sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const done = exams.filter(e => e.status === 'completed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const hold = useHold(exams, (id, status) => dispatch({ type: 'exam.setStatus', targetId: id, status }))
  const toggle = (e: Exam) => hold.toggle(e.id)

  const row = (e: Exam) => (
    <motion.li key={e.id} className="row" {...rowMotion}>
      <span className="gs" aria-hidden="true" />
      <DueTag days={dueDays(e.startsAt, now)} done={hold.shown(e.id, e.status) === 'completed'} onToggle={() => toggle(e)} name={e.title}>
        <span className="tx"><span className="t1">{e.title}</span><span className="t2">{e.course} · {fmtShortDate(e.startsAt)}</span></span>
      </DueTag>
    </motion.li>
  )

  return (
      <div className="list-scroll">
        <ul><AnimatePresence initial={false}>{open.map(e => row(e))}</AnimatePresence></ul>
        <None when={!open.length}>No exams coming up.</None>
        <DoneSection count={done.length} open={ui.doneOpen.exams} onToggle={() => setDoneOpen('exams', !ui.doneOpen.exams)}>
          <AnimatePresence initial={false}>{done.map(e => row(e))}</AnimatePresence>
        </DoneSection>
      </div>
  )
}

export function ExamsPanel() {
  return <Panel title="Upcoming exams" grow><ExamsList /></Panel>
}
