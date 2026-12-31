/* Spreadsheets: the three routes (api/README.md, "Spreadsheets") and which changes the choices on screen come to. */
import { call, request } from './session.ts'
import type { Kind } from './history.ts'

export type Table = { name: string; kind: SheetKind; heads: string[]; columns: (string | null)[]; own: boolean; sample: string[][]; count: number }
export type SheetKind = 'assignments' | 'exams' | 'events' | 'todos'
type Item = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
export interface Option { do: 'add' | 'update'; mutations: Item[]; was: Item | null; before: Item | null; after: Item; /** A repeating event: how many, and when the last one starts. */ events?: number; last?: string }
export interface Row { n: number; table: number | string; line: number; kind: Kind; state: 'add' | 'change' | 'unclear' | 'problem'; title: string; why: string; options: Option[] }
export interface Preview { rows: Row[]; same: number; counts: Record<Row['state'], number>; exported: boolean; tables: Table[]; fields: Record<SheetKind, [string, string][]> }
export interface Applied { done: number; left: { title: string; why: string }[]; run: number | null }
export type Chosen = Record<string, { kind?: SheetKind; columns?: (string | null)[] }>

export const MAX_BYTES = 1_000_000 // as api/app.py
const WAIT_MS = 60_000 // 2,000 rows take the server a while
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** What the rows themselves don't say, as typed. course: for rows without a class. first, until: for a schedule of weekdays. */
export interface Extra { course: string; first: string; until: string }
export const NO_EXTRA: Extra = { course: '', first: '', until: '' }
export const previewSheet = (data: Blob, chosen: Chosen, extra: Extra) =>
  request<Preview>('POST', `/sheet/preview?${new URLSearchParams({ zone: zone(), chosen: JSON.stringify(chosen), ...Object.fromEntries(Object.entries(extra).filter(([, v]) => v)) })}`, data, false, WAIT_MS)
export const applySheet = (changes: Pick<Option, 'mutations' | 'was'>[]) => request<Applied>('POST', '/sheet/apply', { changes }, false, WAIT_MS)

/** Saves your things as an Excel file, or an empty one to fill in. Returns what went wrong, or ''. */
export async function exportSheet(empty = false): Promise<string> {
  const failed = 'Export needs the server, and it can’t be reached. Try again.'
  try {
    const res = await call(`/sheet?${new URLSearchParams({ zone: zone(), ...(empty && { empty: '1' }) })}`, { cache: 'no-store', signal: AbortSignal.timeout(WAIT_MS) })
    if (!res.ok) return res.status < 500 ? String(((await res.json().catch(() => null)) as { detail?: string[] } | null)?.detail?.[0] ?? failed) : 'Something went wrong on the server. Try again.'
    const url = URL.createObjectURL(await res.blob()), a = document.createElement('a')
    a.href = url; a.download = empty ? 'dashboard-empty.xlsx' : `dashboard-${new Date().toLocaleDateString('sv')}.xlsx`; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return ''
  } catch { return failed }
}

/** A row's choices are kept under where it came from, so they stay when the file is read again with other columns. */
export const rowKey = (r: Row) => `${r.table}|${r.line}|${r.kind}|${r.title}`
/** What you chose: rows unticked, and for an unclear one what to do. */
export interface Choices { out: Set<string>; picks: Record<string, Option['do'] | 'skip'> }

const optionOf = (r: Row, { out, picks }: Choices): Option | undefined =>
  r.state === 'unclear' ? r.options.find(o => o.do === picks[rowKey(r)]) : out.has(rowKey(r)) ? undefined : r.options[0]
/** The calendars an option's events stand on. */
const calendarsOf = (o: Option): string[] => o.mutations.flatMap(m => (m.events ?? [m.event ?? m.patch ?? {}]).map((e: Item) => e.calendarId)).filter(Boolean)

/** What Import sends, in the file's order (a calendar comes before what stands on it), and what stays out.
 *  homeless: calendars left out that something sent stands on: the server puts that on Personal. */
export function selection(rows: Row[], choices: Choices) {
  const picked = rows.map(r => [r, optionOf(r, choices)] as const)
  const used = new Set(picked.flatMap(([r, o]) => (o && r.kind !== 'calendars' ? calendarsOf(o) : [])))
  // A calendar nothing stands on is left to the server to skip, so it isn't counted either.
  const send = picked.filter(([r, o]) => o && (r.kind !== 'calendars' || used.has(o.after.id))).map(([, o]) => ({ mutations: o!.mutations, was: o!.was }))
  const toDecide = rows.filter(r => r.state === 'unclear' && !choices.picks[rowKey(r)]).length
  const leftOut = rows.filter(r => (r.state === 'unclear' ? choices.picks[rowKey(r)] === 'skip' : r.state !== 'problem' && choices.out.has(rowKey(r)))).length
  const homeless = rows.filter(r => r.kind === 'calendars' && choices.out.has(rowKey(r)) && used.has(r.options[0].after.id))
  return { send, toDecide, leftOut, homeless }
}
