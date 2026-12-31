import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { useReload, useSnapshot, useSource } from '../../data/DataProvider.tsx'
import { classNames } from '../../data/derive.ts'
import { nameOf, shortDate, sign, words, type Entry, type Undone } from '../../data/history.ts'
import { request } from '../../data/session.ts'
import { applySheet, exportSheet, MAX_BYTES, NO_EXTRA, previewSheet, rowKey, selection, type Applied, type Choices, type Chosen, type Extra, type Option, type Preview, type Row, type SheetKind, type Table } from '../../data/sheet.ts'
import type { Snapshot } from '../../data/types.ts'
import type { Page } from '../../App.tsx'
import { Act, Twice } from '../Actions.tsx'
import { Drift } from '../Blueprint/Drift.tsx'
import { ComboField } from '../Fields/ComboField.tsx'
import { DateField } from '../Fields/DateField.tsx'
import { unread } from '../Fields/parse.ts'
import { SelectField } from '../Fields/SelectField.tsx'
import { Panel } from '../Panel.tsx'

/* Import and export (only with the server): your things as an Excel file, and a file or pasted rows looked at before anything is saved. */

const KINDS: Record<SheetKind, string> = { assignments: 'Assignments', exams: 'Exams', events: 'Events', todos: 'To-dos' }
const ONE: Record<string, string> = { assignments: 'Assignment', exams: 'Exam', events: 'Event', todos: 'To-do', calendars: 'Calendar' }
const OFFLINE = 'Import and export need the server, and it can’t be reached. Try again.'
const PAUSE_MS = 700
const SHOWN = 100
const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`
/** A date field's value as it goes to the server: what couldn't be read goes as typed, and it says why. */
const typedDate = (v: string) => (unread(v) ? v.slice(1) : v)
const focusOn = (selector: string) => document.querySelector<HTMLElement>(selector)?.focus()
/** To copy from What works: a table that reads as it is. */
const SAMPLE = 'Name\tClass\tDue date\tDue time\nLab report\tPhysics\tMar 8\t11:59 PM\nEssay 2\tEnglish\t3/12\t17:00'

export function ImportPage({ go }: { go: (p: Page) => void }) {
  /** What is being looked at; null at the start. */
  const [source, setSource] = useState<{ data: Blob; name: string } | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [done, setDone] = useState<Applied | null>(null)
  const [round, setRound] = useState(0) // a fresh preview starts with fresh choices
  const [text, setText] = useState('') // pasted rows stay until they are imported
  // A file dropped beside the box must not make the browser open it in place of the app.
  useEffect(() => {
    const keep = (e: globalThis.DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    addEventListener('dragover', keep); addEventListener('drop', keep)
    return () => { removeEventListener('dragover', keep); removeEventListener('drop', keep) }
  }, [])
  const again = () => { flushSync(() => { setSource(null); setPreview(null); setDone(null) }); focusOn('.im h3') }
  return (
    <Panel title="Import and export" grow className="pg-main im">
      {done ? <Result done={done} go={go} onMore={again} />
        : source && preview ? <Review key={round} source={source} first={preview} onBack={again} onDone={got => { flushSync(() => { setDone(got); setText('') }); focusOn('.im h3') }} />
        : <Start text={text} setText={setText} onPreview={(src, got) => { flushSync(() => { setSource(src); setPreview(got); setRound(r => r + 1) }); focusOn('.im h3') }} />}
    </Panel>
  )
}

/** The changes waiting here go first, so the preview is against what you see. False: they couldn't. */
function useSend() {
  const source = useSource()
  return async () => !(await source.send?.())
}

function Start({ text, setText, onPreview }: { text: string; setText: (v: string) => void; onPreview: (source: { data: Blob; name: string }, got: Preview) => void }) {
  const offline = useSource().offline, send = useSend()
  type At = 'export' | 'file' | 'paste' | 'sample' | 'empty'
  const [said, setSaid] = useState<{ at: At; text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false)
  const busyNow = useRef(false)

  const look = async (at: 'file' | 'paste', data: Blob, name: string) => {
    if (busyNow.current) return
    if (data.size > MAX_BYTES) return setSaid({ at, bad: true, text: `That is ${(data.size / MAX_BYTES).toFixed(1)} MB. The server reads 1 MB at a time: import it in parts.` })
    busyNow.current = true; setBusy(true); setSaid({ at, text: 'Reading…' })
    const got = (await send()) ? await previewSheet(data, {}, NO_EXTRA) : null
    busyNow.current = false; setBusy(false)
    if (got?.ok) return onPreview({ data, name }, got.data)
    setSaid({ at, bad: true, text: !got || !got.status ? OFFLINE : got.text })
  }
  const saveFile = async (at: 'export' | 'empty') => {
    setSaid({ at, text: 'Making the file…' })
    const wrong = await exportSheet(at === 'empty')
    setSaid({ at, bad: !!wrong, text: wrong || 'Saved to your downloads.' })
  }
  const copy = () => navigator.clipboard.writeText(SAMPLE).then(() => setSaid({ at: 'sample', text: 'Copied.' }), () => setSaid({ at: 'sample', bad: true, text: 'Couldn’t copy. Select it and copy it yourself.' }))
  /** One file, of a kind that can be read. */
  const take = (files: FileList) => {
    const file = files[0]
    if (!file) return
    if (files.length > 1) return setSaid({ at: 'file', bad: true, text: 'One file at a time.' })
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setSaid({ at: 'file', bad: true, text: 'Only Excel (.xlsx) and CSV files work here.' })
    void look('file', file, file.name)
  }
  // A file dropped anywhere on this screen is taken.
  const taking = useRef(take); taking.current = take
  useEffect(() => {
    const on = (e: globalThis.DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files') || document.querySelector('dialog[open]')) return
      e.preventDefault()
      setOver(e.type === 'dragover' || (e.type === 'dragleave' && !!e.relatedTarget))
      if (e.type === 'drop') taking.current(e.dataTransfer.files)
    }
    const types = ['dragover', 'dragleave', 'drop'] as const
    for (const t of types) addEventListener(t, on)
    return () => { for (const t of types) removeEventListener(t, on) }
  }, [])
  /** The line under a control: what is happening there, or what went wrong. */
  const line = (at: At) => (
    <p className={said?.at === at && said.bad ? 'im-err' : 'im-note'} role={said?.at === at && said.bad ? 'alert' : 'status'}>{said?.at === at && said.text}</p>
  )

  return (
    <div className="list-scroll im-area">
      {offline && <p className="im-warn">Import and export need the server. It can’t be reached just now.</p>}
      <div className="im-start">
        <section>
          <h3 className="h" tabIndex={-1}>Export</h3>
          <p>Your assignments, exams, events and to-dos as one Excel file. Edit it and import it again to change them.</p>
          <button type="button" className="gb sbtn im-big" onClick={() => void saveFile('export')}>Export</button>
          {line('export')}
        </section>
        <section>
          <h3 className="h">Import</h3>
          <p>You see what would change first, and nothing is saved until you say so. A spreadsheet never deletes anything.</p>
          <label className={over ? 'im-drop over' : 'im-drop'}>
            <input type="file" className="sr-only" accept=".xlsx,.csv" aria-describedby="im-file-hint" onChange={e => { take(e.target.files!); e.target.value = '' }} />
            <span className="im-drop-do">Choose a file</span>
            <span id="im-file-hint">or drop one here: Excel (.xlsx) or CSV, up to 1 MB</span>
          </label>
          {line('file')}
          <label className="im-paste"><span>or paste rows from a table</span>
            <textarea className="gi" aria-label="or paste rows from a table" rows={6} spellCheck={false} value={text} placeholder={'Name\tClass\tDue date\nLab report\tPhysics\tMar 8'} onChange={e => { setText(e.target.value); setSaid(null) }} />
          </label>
          <button type="button" className="gb sbtn im-big" aria-disabled={!text.trim() || busy} onClick={() => { if (text.trim()) void look('paste', new Blob([text]), 'Pasted rows') }}>Preview</button>
          {line('paste')}
        </section>
        <section className="im-works">
          <h3 className="h">What works</h3>
          <dl>
            <dt>Headings</dt><dd>One row of them above your rows, such as <code>Name</code>, <code>Class</code> and <code>Due date</code>. Words like <code>Course</code> or <code>Due</code> work too.</dd>
            <dt>Dates</dt><dd><code>Mar 8</code>, <code>3/8</code> or <code>2027-03-08</code>. Without a year it’s the coming one, or one from the last 30 days.</dd>
            <dt>Times</dt><dd><code>11:59 PM</code>, <code>17:00</code> or <code>9:00-9:50</code>. An assignment without one is due at 11:59 PM.</dd>
            <dt>Repeats</dt><dd>For events: <code>Mon, Wed</code> under “Repeats on” and <code>May 7</code> under “Until”. <code>2</code> under “Every” means every other week.</dd>
          </dl>
          <div className="im-head"><p>A sample to copy</p><Act label="copy" name="Copy the sample" onClick={() => void copy()} /></div>
          <pre>{SAMPLE}</pre>
          {line('sample')}
          <p>Or fill in an empty Excel file. It has a tab each for assignments, exams, events and to-dos.</p>
          <button type="button" className="gb sbtn im-big" onClick={() => void saveFile('empty')}>Empty Excel file</button>
          {line('empty')}
        </section>
      </div>
      <Drift />
    </div>
  )
}

/** "18 new, 2 changed, 1 unclear, 1 can’t be read, 40 unchanged" */
function summary({ counts: c, same }: Preview): string {
  const parts = [[c.add, 'new'], [c.change, 'changed'], [c.unclear, 'unclear'], [c.problem, 'can’t be read'], [same, 'unchanged']] as const
  return parts.filter(([n]) => n).map(([n, what]) => `${n.toLocaleString('en-US')} ${what}`).join(', ') || 'No rows with anything in them'
}

const GROUPS = [
  { id: 'problem', name: 'Can’t be read' },
  { id: 'unclear', name: 'For you to decide' },
  { id: 'change', name: 'Changes' },
  { id: 'add', name: 'New' },
] as const

function Review({ source, first, onBack, onDone }: { source: { data: Blob; name: string }; first: Preview; onBack: () => void; onDone: (got: Applied) => void }) {
  const snapshot = useSnapshot(), reload = useReload(), send = useSend()
  const [preview, setPreview] = useState(first)
  const [choices, setChoices] = useState<Choices>({ out: new Set(), picks: {} })
  const [shown, setShown] = useState<Record<string, number>>({})
  const [extra, setExtra] = useState(NO_EXTRA)
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  /** The newest question wins: an older answer that comes late is dropped. */
  const asked = useRef(0)
  const read = useRef({ chosen: {} as Chosen, extra: NO_EXTRA }) // what the preview on screen was read with
  const want = useRef(read.current)
  const busy = useRef(false)

  const ask = async (chosen: Chosen, extra: Extra) => {
    const n = ++asked.current
    want.current = { chosen, extra }
    setReading(true); setReadError('')
    const got = (await send()) ? await previewSheet(source.data, chosen, extra) : null
    if (n !== asked.current) return
    setReading(false)
    if (got?.ok) { read.current = want.current; setPreview(got.data); return }
    want.current = read.current
    setReadError(!got || !got.status ? OFFLINE : got.text)
  }
  // Typed a letter at a time: asked once it rests.
  useEffect(() => {
    const next: Extra = { course: extra.course.trim(), first: typedDate(extra.first), until: typedDate(extra.until) }
    if (JSON.stringify(next) === JSON.stringify(want.current.extra)) return
    const t = setTimeout(() => void ask(want.current.chosen, next), PAUSE_MS)
    return () => clearTimeout(t)
  }, [extra]) // eslint-disable-line react-hooks/exhaustive-deps
  const correct = (i: number, what: Chosen[string]) => void ask({ ...want.current.chosen, [i]: what }, want.current.extra)
  const fill = (patch: Partial<Extra>) => setExtra(x => ({ ...x, ...patch }))

  const { rows, tables, fields } = preview
  const { send: changes, toDecide, leftOut, homeless } = selection(rows, choices)
  // Calendars the file would add are named in the words about their events.
  const known: Snapshot = { ...snapshot, calendars: [...snapshot.calendars, ...rows.filter(r => r.kind === 'calendars').map(r => r.options[0].after as Snapshot['calendars'][number])] }

  const importNow = async () => {
    if (busy.current || reading || !changes.length) return
    busy.current = true; setSending(true); setError('')
    const got = (await send()) ? await applySheet(changes) : null
    busy.current = false; setSending(false)
    if (!got || (!got.ok && !got.status)) return setError('The connection broke, or the server can’t be reached. Press Import again: what already arrived isn’t added twice.')
    if (!got.ok) return setError(got.text)
    reload(); onDone(got.data)
  }

  const tick = (list: Row[], on: boolean) => setChoices(c => {
    const out = new Set(c.out)
    for (const r of list) if (on) out.delete(rowKey(r)); else out.add(rowKey(r))
    return { ...c, out }
  })
  // The tab's name is left out where it says what the row's kind already does.
  const where = (r: Row) => `${tables.length > 1 && r.table && r.table !== KINDS[r.kind as SheetKind] ? `${r.table}, ` : ''}row ${r.line}`
  const needsDays = tables.some(t => t.kind === 'events' && t.columns.includes('days') && !(t.columns.includes('date') && t.columns.includes('until')))
  const oldFile = !preview.exported && tables.some(t => t.own)
  const hasClass = tables.some(t => fields[t.kind].some(([f]) => f === 'course'))
  const stays = [leftOut && `${leftOut.toLocaleString('en-US')} left out`, toDecide && `${toDecide.toLocaleString('en-US')} to decide`].filter(Boolean).join(', ')

  return (
    <>
      <div className="list-scroll im-area">
        <div className="im-head">
          <h3 className="h" tabIndex={-1}>Before anything is saved</h3>
          <Act label="choose something else" onClick={onBack} />
        </div>
        <p className="im-counts" role="status"><span className="im-file">{source.name}: </span>{summary(preview)}{reading && ' (reading again…)'}</p>
        {oldFile && <p className="im-warn">This came from an export, but the hidden tab that remembers it is gone. Old values in the file would replace newer ones in the dashboard: check the changes below.</p>}

        <section className="im-read" aria-labelledby="im-read-h">
          <h4 className="h" id="im-read-h">How it was read</h4>
          {(hasClass || needsDays) && (
            <div className="im-extra">
              {hasClass && (
                <div className="im-pick"><span aria-hidden="true">Class for rows without one</span>
                  <ComboField aria-label="Class for rows without one" listLabel="Classes" maxLength={80} options={classNames(snapshot)} value={extra.course} onChange={course => fill({ course })} />
                </div>
              )}
              {needsDays && ([['first', 'First day of classes'], ['until', 'Last day']] as const).map(([k, label]) => (
                <div key={k} className="im-pick"><span aria-hidden="true">{label}</span><DateField aria-label={label} value={extra[k]} onChange={v => fill({ [k]: v })} /></div>
              ))}
            </div>
          )}
          {tables.map((t, i) => (t.own && !t.count ? null : <TableRead key={i} table={t} n={i} name={t.name || source.name} fields={fields[t.kind]} onChange={what => correct(i, what)} />))}
          {readError && <p className="im-err" role="alert">{readError}</p>}
        </section>

        {GROUPS.map(g => {
          const list = rows.filter(r => r.state === g.id)
          if (!list.length) return null
          const limit = shown[g.id] ?? SHOWN, more = list.length - limit
          const show = (to: number) => {
            flushSync(() => setShown(s => ({ ...s, [g.id]: to })))
            if (to >= list.length) document.querySelectorAll<HTMLElement>(`.im-${g.id} li`)[limit]?.querySelector<HTMLElement>('input')?.focus()
          }
          return (
            <section key={g.id} className={`im-group im-${g.id}`} aria-labelledby={`im-${g.id}`}>
              <div className="im-head">
                <h4 className="h" id={`im-${g.id}`}>{g.name} <span className="pg-n">{list.length.toLocaleString('en-US')}</span></h4>
                {(g.id === 'add' || g.id === 'change') && (<>
                  <Act label="leave all out" name={`Leave all out: ${g.name}`} onClick={() => tick(list, false)} />
                  <Act label="take all" name={`Take all: ${g.name}`} onClick={() => tick(list, true)} />
                </>)}
              </div>
              <ul>
                {list.slice(0, limit).map(r => (
                  <RowView key={r.n} row={r} where={where(r)} snapshot={known} out={choices.out.has(rowKey(r))} pick={choices.picks[rowKey(r)]}
                    onTick={on => tick([r], on)} onPick={p => setChoices(c => ({ ...c, picks: { ...c.picks, [rowKey(r)]: p } }))} />
                ))}
              </ul>
              {more > 0 && (
                <div className="hy-end">
                  <Act label={`show ${Math.min(SHOWN, more)} more`} name={`Show ${Math.min(SHOWN, more)} more: ${g.name}`} onClick={() => show(limit + SHOWN)} />
                  {more > SHOWN && <Act label="show all" name={`Show all: ${g.name}`} onClick={() => show(list.length)} />}
                </div>
              )}
            </section>
          )
        })}
        <Drift />
      </div>
      <div className="im-foot">
        {error && <p className="im-err" role="alert">{error}</p>}
        {!!homeless.length && <p className="im-note">Events on {homeless.map(r => `“${r.title}”`).join(', ')} go to Personal, because the calendar is left out.</p>}
        <p className="im-stays" role="status">{sending ? 'Importing…' : stays}</p>
        <button type="button" className="gb accent sbtn im-go" aria-disabled={!changes.length || sending || reading} onClick={() => void importNow()}>Import {changes.length.toLocaleString('en-US')}</button>
      </div>
    </>
  )
}

/** One table as it was read, and what to correct: its kind and each column. */
function TableRead({ table: t, n, name, fields, onChange }: { table: Table; n: number; name: string; fields: [string, string][]; onChange: (what: Chosen[string]) => void }) {
  const [open, setOpen] = useState(!t.own)
  const pick = (col: number, field: string) => {
    // A field stands in one column: taken for this one, it leaves the other.
    const columns = t.columns.map((f, i) => (i === col ? field || null : f === 'id' || (field && f === field) ? null : f))
    onChange({ kind: t.kind, columns })
  }
  const cols = [...t.columns.keys()].filter(i => t.columns[i] !== 'id')
  return (
    <div className="im-table" role="group" aria-label={name}>
      <div className="im-head">
        <p className="im-name"><b>{name}</b> <span>{many(t.count, 'row')}</span></p>
        {t.own && <Act label="columns" name={`Columns of ${name}`} expanded={open} onClick={() => setOpen(o => !o)} />}
        <span className="im-pick"><span aria-hidden="true">Read as</span>
          <SelectField label={`${name} is read as`} value={t.kind} onChange={v => onChange({ kind: v as SheetKind })} options={Object.entries(KINDS).map(([value, label]) => ({ value, label }))} />
        </span>
      </div>
      {open && (
        <ul className="im-cols">
          {cols.map(i => {
            const head = t.heads[i] || `Column ${i + 1}`
            return (
              <li key={i}>
                <p className="im-col">{head}</p>
                <p className="im-sample">{t.sample.map((r, k) => <span key={k}>{r[i] || ' '}</span>)}</p>
                <SelectField label={`Table ${n + 1}, column ${head} is`} value={t.columns[i] ?? ''} onChange={v => pick(i, v)} options={[...fields.map(([value, label]) => ({ value, label })), { value: '', label: 'Leave out' }]} />
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

/** An option as History would tell it. */
const entry = (kind: Row['kind'], o: Option): Entry => ({ id: 0, at: '', kind, item: String(o.after.id), before: o.before, after: o.after })

/** What a new row would add, or how an existing item would change. */
function told(kind: Row['kind'], o: Option, snapshot: Snapshot): { name: string; words: string } {
  const e = entry(kind, o)
  if (o.before) {
    const was = nameOf({ ...e, after: null }), now = nameOf(e)
    return { name: was, words: words(e, snapshot, shortDate).replace(`renamed from “${was}”`, `renamed to “${now}”`) }
  }
  if (kind === 'calendars') return { name: nameOf(e), words: 'A new calendar' }
  const course = o.after.course ? `${o.after.course}, ` : ''
  const meetings = o.events ? `, ${many(o.events, 'meeting')}, the last on ${shortDate(o.last!)}` : ''
  return { name: `${nameOf(e)}${meetings}`, words: `${course}${words(e, snapshot, shortDate)}` }
}

const Mark = ({ mark, said }: { mark: string; said: string }) => <><span className="hy-sign" aria-hidden="true">{mark}</span><span className="sr-only">{said} </span></>

function RowView({ row: r, where, snapshot, out, pick, onTick, onPick }: {
  row: Row; where: string; snapshot: Snapshot; out: boolean; pick?: Option['do'] | 'skip'
  onTick: (on: boolean) => void; onPick: (p: Option['do'] | 'skip') => void
}) {
  const what = <span className="im-what"><span className="im-kind">{ONE[r.kind]}</span> {where}</span>
  if (r.state === 'problem') {
    return (
      <li className="im-row">
        <Mark mark="!" said="can’t be read" />
        <div className="im-body"><span className="im-title">{r.title || 'A row without a name'}</span><span className="im-words">{r.why}</span></div>
        {what}
      </li>
    )
  }
  if (r.state === 'unclear') {
    const choice = (value: Option['do'] | 'skip', label: string) => (
      <label key={value}><input type="radio" name={`im-${r.n}`} checked={pick === value} onChange={() => onPick(value)} /> {label}</label>
    )
    return (
      <li className="im-row">
        <Mark mark="?" said="for you to decide" />
        <fieldset className="im-body">
          <legend><span className="im-title">{r.title}</span><span className="im-words">{r.why}</span></legend>
          {r.options.map(o => {
            const t = told(r.kind, o, snapshot)
            return choice(o.do, o.do === 'update' ? `Update “${t.name}”, ${t.words}` : `Add as new: ${t.name}, ${t.words}`)
          })}
          {choice('skip', 'Skip')}
        </fieldset>
        {what}
      </li>
    )
  }
  const o = r.options[0], t = told(r.kind, o, snapshot), [mark, said] = sign(entry(r.kind, o))
  return (
    <li className={out ? 'im-row out' : 'im-row'}>
      <label className="im-take">
        <input type="checkbox" checked={!out} onChange={e => onTick(e.target.checked)} />
        <Mark mark={mark} said={said} />
        <span className="im-body"><span className="im-title">{t.name}</span><span className="im-words">{t.words}{out && ' (left out)'}</span></span>
      </label>
      {what}
    </li>
  )
}

function Result({ done, go, onMore }: { done: Applied; go: (p: Page) => void; onMore: () => void }) {
  const reload = useReload()
  const [said, setSaid] = useState<{ text: string; left?: Undone['left']; bad?: boolean }>({ text: '' })
  const [undone, setUndone] = useState(false)
  const busy = useRef(false)
  const undo = async () => {
    if (busy.current) return
    busy.current = true; setSaid({ text: 'Working…' })
    const got = await request<Undone>('POST', '/history/undo', { run: done.run })
    busy.current = false
    if (!got.ok) return setSaid({ bad: true, text: got.status ? got.text : 'Can’t reach the server, so it isn’t known whether that was undone. Try again, or look at History.' })
    reload()
    flushSync(() => { setUndone(true); setSaid({ text: got.data.left.length ? `${got.data.undone} undone, ${got.data.left.length} left alone` : `${got.data.undone} undone`, left: got.data.left }) })
    focusOn('.im h3')
  }
  const list = (items: Undone['left']) => <ul className="im-left">{items.map((l, i) => <li key={i}>{l.title}, {l.why}</li>)}</ul>
  return (
    <div className="list-scroll im-area hy-area">{/* hy-area: where Twice looks for somewhere to put the focus */}
      <h3 className="h im-done" tabIndex={-1}>{done.done.toLocaleString('en-US')} imported{undone && ', then undone'}</h3>
      {!!done.left.length && <><p>{many(done.left.length, 'row was', 'rows were')} left alone:</p>{list(done.left)}</>}
      {done.run === null && !!done.done && <p className="im-note">It had arrived before. To undo it, use History.</p>}
      <div className="im-acts">
        {done.run !== null && !undone && (done.done > 1
          ? <Twice label="undo" name="Undo this import" onGo={undo} onArm={on => setSaid({ text: on ? 'Takes back the whole import. What was changed since stays.' : '' })} />
          : <Act label="undo" name="Undo this import" onClick={() => void undo()} />)}
        <Act label="history" name="See it in History" onClick={() => go('history')} />
        <Act label="import more" onClick={onMore} />
      </div>
      <div role={said.bad ? 'alert' : 'status'} className={said.bad ? 'im-err' : 'im-note'}>{said.text}{!!said.left?.length && list(said.left)}</div>
      <Drift />
    </div>
  )
}
