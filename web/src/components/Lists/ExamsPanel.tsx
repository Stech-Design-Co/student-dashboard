import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useNow, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { arrange, dueDays, fmtShortDate, keepOrder } from '../../data/derive.ts'
import type { Exam } from '../../data/types.ts'
import { Grip } from '../icons.tsx'
import { Panel } from '../Panel.tsx'
import { DoneSection, None } from './DoneSection.tsx'
import { DueTag } from './DueTag.tsx'
import { useListMotion, useReorderKey } from './listMotion.ts'
import { useReorder } from './useReorder.ts'
import { useHold } from './useHold.ts'
import { useRowMenu } from './RowMenu.tsx'
import { AddWork, EditWork, useWork } from './WorkForm.tsx'
import './lists.css'


/** Exams that aren't over yet, by date until you move one; that order is kept with your settings. Ticked or over, they are in Done, latest exam first.
 *  The list and its Done section, without a panel around them. */
export function ExamsList() {
  const { row: rowMotion } = useListMotion()
  const { exams } = useSnapshot(); const dispatch = useDispatch(); const now = useNow()
  const { ui, setDoneOpen, setOrder } = useUi()
  const over = (e: Exam) => Date.parse(e.endsAt) <= now.getTime()
  const byDate = exams.filter(e => e.status === 'todo' && !over(e)).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const done = exams.filter(e => e.status === 'completed' || over(e)).sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt))
  const open = arrange(byDate, ui.order.exams), ids = open.map(e => e.id), dep = useReorderKey(ids)
  const { rowClass, rowProps, gripProps } = useReorder(ids, to => setOrder('exams', keepOrder(byDate, to)), 'exam')
  const hold = useHold(exams, (id, status) => dispatch({ type: 'exam.setStatus', targetId: id, status }))
  const toggle = (e: Exam) => hold.toggle(e.id)
  const menu = useRowMenu(), { openWork } = useWork()

  const tag = (e: Exam) => (
    <DueTag days={dueDays(e.startsAt, now)} done={hold.shown(e.id, e.status) === 'completed'} onToggle={() => toggle(e)} name={e.title} over={over(e)} onEdit={from => openWork('exam', e.id, from)}>
      <span className="tx"><span className="t1">{e.title}</span><span className="t2">{e.course && `${e.course} · `}<span className="nb">{fmtShortDate(e.startsAt)}</span></span></span>
    </DueTag>
  )

  return (
      <div className="list-scroll">
        <ul><AnimatePresence initial={false}>{open.map((e, i) => (
          <motion.li key={e.id} layout layoutDependency={dep} className={`row dr ${rowClass(e.id)}`} {...rowMotion} onContextMenu={menu.work('exam', e.id)}>
            <div className="ri" {...rowProps(e.id, i)}><button type="button" className="grip" {...gripProps(e.id, i, e.title)}><Grip /></button>{tag(e)}<EditWork kind="exam" id={e.id} name={e.title} /></div>
          </motion.li>
        ))}</AnimatePresence></ul>
        <None when={!open.length}>No exams coming up.</None>
        <DoneSection count={done.length} open={ui.doneOpen.exams} onToggle={() => setDoneOpen('exams', !ui.doneOpen.exams)}>
          <AnimatePresence initial={false}>{done.map(e => <motion.li key={e.id} className="row" {...rowMotion} onContextMenu={menu.work('exam', e.id)}><span className="gs" aria-hidden="true" />{tag(e)}</motion.li>)}</AnimatePresence>
        </DoneSection>
      </div>
  )
}

export function ExamsPanel() {
  return <Panel title="Upcoming exams" grow right={<AddWork kind="exam" />}><ExamsList /></Panel>
}
