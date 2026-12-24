import { useState, type DragEvent, type KeyboardEvent } from 'react'

const moveTo = (ids: string[], id: string, to: number): string[] => {
  const arr = ids.slice(); const from = arr.indexOf(id); if (from < 0) return ids
  const [x] = arr.splice(from, 1); arr.splice(to, 0, x); return arr
}

/** Drag-to-reorder (HTML5 DnD) plus arrow keys on the grip, as in the wireframe. */
export function useReorder(ids: string[], onReorder: (ids: string[], moved: string) => void) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const clear = () => { setDragId(null); setOverId(null) }
  const from = dragId ? ids.indexOf(dragId) : -1

  const rowClass = (id: string): string =>
    from < 0 ? '' : id === dragId ? 'dragging' : id === overId ? (from < ids.indexOf(id) ? 'over-down' : 'over-up') : ''

  const rowProps = (id: string, index: number) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => { try { e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move' } catch { /* older engines */ } setDragId(id); setOverId(null) },
    onDragOver: (e: DragEvent) => { if (!dragId) return; e.preventDefault(); if (overId !== id) setOverId(id) },
    onDrop: (e: DragEvent) => { e.preventDefault(); if (dragId && dragId !== id) onReorder(moveTo(ids, dragId, index), dragId); clear() },
    onDragEnd: clear,
  })

  const gripProps = (id: string, index: number, name: string) => ({
    'aria-label': `Reorder ${name}, use arrow keys`,
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' && index > 0) { e.preventDefault(); onReorder(moveTo(ids, id, index - 1), id) }
      if (e.key === 'ArrowDown' && index < ids.length - 1) { e.preventDefault(); onReorder(moveTo(ids, id, index + 1), id) }
    },
  })

  return { rowClass, rowProps, gripProps }
}
