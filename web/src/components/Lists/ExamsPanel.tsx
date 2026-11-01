import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { dueDays, fmtShortDate } from '../../data/derive.ts'
import type { Exam } from '../../data/types.ts'
import { Panel } from '../Panel.tsx'
import { DoneSection } from './DoneSection.tsx'
import { DueTag } from './DueTag.tsx'
import { useMotion } from '../../motion.ts'
import './lists.css'


export function ExamsPanel() {
  const { row: rowMotion } = useMotion()
  const { exams } = useSnapshot(); const dispatch = useDispatch(); const now = useNow()
  const { ui, setDoneOpen } = useUi()
  const open = exams.filter(e => e.status === 'todo').sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const done = exams.filter(e => e.status === 'completed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const dep = open.map(e => e.id).join() + '|' + done.length
  const toggle = (e: Exam) => dispatch({ type: 'exam.setStatus', targetId: e.id, status: e.status === 'todo' ? 'completed' : 'todo' })

  const row = (e: Exam, isDone: boolean) => (
    <motion.li key={e.id} layout layoutDependency={dep} className="row" {...rowMotion}>
      <span className="gs" aria-hidden="true" />
      <DueTag days={dueDays(e.startsAt, now)} done={isDone} onToggle={() => toggle(e)} name={e.title}>
        <span className="tx"><span className="t1">{e.title}</span><span className="t2">{e.course} · {fmtShortDate(e.startsAt)}</span></span>
      </DueTag>
    </motion.li>
  )

  return (
    <Panel title="Upcoming exams" grow>
      <div className="list-scroll">
        <ul><AnimatePresence initial={false} mode="popLayout">{open.map(e => row(e, false))}</AnimatePresence></ul>
        <DoneSection count={done.length} open={ui.doneOpen.exams} onToggle={() => setDoneOpen('exams', !ui.doneOpen.exams)}>
          <AnimatePresence initial={false} mode="popLayout">{done.map(e => row(e, true))}</AnimatePresence>
        </DoneSection>
      </div>
    </Panel>
  )
}
