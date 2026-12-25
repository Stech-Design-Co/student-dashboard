import { AnimatePresence, motion } from 'motion/react'
import { useDispatch, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { uid } from '../../data/storage.ts'
import type { Todo } from '../../data/types.ts'
import { Grip } from '../icons.tsx'
import { Panel } from '../Panel.tsx'
import { AddTask } from './AddTask.tsx'
import { TaskCheck } from './TaskCheck.tsx'
import { DoneSection, None } from './DoneSection.tsx'
import { useReorder } from './useReorder.ts'
import { useListMotion, useReorderKey } from './listMotion.ts'
import { useHold } from './useHold.ts'
import { useRowMenu } from './RowMenu.tsx'
import './lists.css'


export function TodoPanel() {
  const { row: rowMotion } = useListMotion()
  const { todos } = useSnapshot(); const dispatch = useDispatch()
  const { ui, setDoneOpen } = useUi()
  const open = todos.filter(t => t.status === 'todo').sort((a, b) => a.sortOrder - b.sortOrder)
  const done = todos.filter(t => t.status === 'completed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const dep = useReorderKey(open.map(t => t.id))
  const { rowClass, rowProps, gripProps } = useReorder(open.map(t => t.id), ids => dispatch({ type: 'todo.reorder', ids }), 'todo')
  const hold = useHold(todos, (id, status) => dispatch({ type: 'todo.setStatus', targetId: id, status }))
  const toggle = (t: Todo) => hold.toggle(t.id)
  const menu = useRowMenu()

  const add = (text: string) => dispatch({ type: 'todo.add', todo: { id: uid(), text, status: 'todo', completedAt: null, sortOrder: 0, createdAt: new Date().toISOString(), source: 'manual' } })
  const box = (t: Todo) => <TaskCheck text={t.text} done={hold.shown(t.id, t.status) === 'completed'} onToggle={() => toggle(t)} onRename={text => dispatch({ type: 'todo.rename', targetId: t.id, text })} />

  return (
    <Panel title="To-do" grow>
      <div className="list-scroll">
        <ul>
          <AnimatePresence initial={false}>
            {open.map((t, i) => (
              <motion.li key={t.id} layout layoutDependency={dep} className={`tr dr ${rowClass(t.id)}`} {...rowMotion} onContextMenu={menu.todo(t.id)}>
                <div className="ri" {...rowProps(t.id, i)}>
                  <button type="button" className="grip" {...gripProps(t.id, i, t.text)}><Grip /></button>
                  {box(t)}
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <None when={!open.length}>Nothing to do.</None>
        <DoneSection count={done.length} open={ui.doneOpen.todos} onToggle={() => setDoneOpen('todos', !ui.doneOpen.todos)}>
          <AnimatePresence initial={false}>
            {done.map(t => (
              <motion.li key={t.id} className="tr" {...rowMotion} onContextMenu={menu.todo(t.id)}>
                <span className="gs" aria-hidden="true" />
                {box(t)}
              </motion.li>
            ))}
          </AnimatePresence>
        </DoneSection>
      </div>
      <AddTask id="add-task" label="Add task" placeholder="New task" onAdd={add} />
    </Panel>
  )
}
