import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { useDispatch, useSnapshot, useUi } from '../../data/DataProvider.tsx'
import { uid } from '../../data/storage.ts'
import type { Todo } from '../../data/types.ts'
import { Check, Grip, Plus } from '../icons.tsx'
import { Panel } from '../Panel.tsx'
import { IconButton } from '../Segmented.tsx'
import { DoneSection, None } from './DoneSection.tsx'
import { useReorder } from './useReorder.ts'
import { useListMotion, useReorderKey } from './listMotion.ts'
import { useHold } from './useHold.ts'
import './lists.css'


export function TodoPanel() {
  const { row: rowMotion } = useListMotion()
  const { todos } = useSnapshot(); const dispatch = useDispatch()
  const { ui, setDoneOpen } = useUi()
  const [draft, setDraft] = useState(''); const inputRef = useRef<HTMLInputElement>(null)
  const open = todos.filter(t => t.status === 'todo').sort((a, b) => a.sortOrder - b.sortOrder)
  const done = todos.filter(t => t.status === 'completed').sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const dep = useReorderKey(open.map(t => t.id))
  const { rowClass, rowProps, gripProps } = useReorder(open.map(t => t.id), ids => dispatch({ type: 'todo.reorder', ids }))
  const hold = useHold(todos, (id, status) => dispatch({ type: 'todo.setStatus', targetId: id, status }))
  const toggle = (t: Todo) => hold.toggle(t.id)

  const add = () => {
    const text = draft.trim(); if (!text) return
    const todo: Todo = { id: uid(), text, status: 'todo', completedAt: null, sortOrder: 0, createdAt: new Date().toISOString(), source: 'manual' }
    dispatch({ type: 'todo.add', todo }); setDraft(''); inputRef.current?.focus()
  }

  const box = (t: Todo) => {
    const isDone = hold.shown(t.id, t.status) === 'completed'
    return (
    <label className={isDone ? 'cb is-done' : 'cb'}>
      <input type="checkbox" checked={isDone} onChange={() => toggle(t)} />
      <span className="box"><Check size={12} color="var(--accent-ink)" /></span>
      <span className="tx">{t.text}</span>
    </label>
    )
  }

  return (
    <Panel title="To-do" grow>
      <div className="list-scroll">
        <ul>
          <AnimatePresence initial={false}>
            {open.map((t, i) => (
              <motion.li key={t.id} layout layoutDependency={dep} className={`tr dr ${rowClass(t.id)}`} {...rowMotion}>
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
              <motion.li key={t.id} className="tr" {...rowMotion}>
                <span className="gs" aria-hidden="true" />
                {box(t)}
              </motion.li>
            ))}
          </AnimatePresence>
        </DoneSection>
      </div>
      <div className="add">
        <label htmlFor="add-task">Add task</label>
        <div className="fields">
          <input id="add-task" ref={inputRef} type="text" className="gi" placeholder="New task" value={draft}
            onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add() }} />
          <IconButton label="Add task" accent onClick={add}><Plus /></IconButton>
        </div>
      </div>
    </Panel>
  )
}
