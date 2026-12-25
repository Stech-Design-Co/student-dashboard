/** What the date and time fields make of what you type. Their value is 'YYYY-MM-DD' or 'HH:MM', '' when empty, and RAW plus the text when it can't be read. */
export const RAW = '?'
export const unread = (v: string): boolean => v.startsWith(RAW)

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const p2 = (n: number) => String(n).padStart(2, '0')
const make = (y: number, m: number, d: number): Date | null => { const x = new Date(y, m - 1, d); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d ? x : null }
const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
const month = (word: string) => (word.length < 3 ? 0 : MONTHS.findIndex(m => m.startsWith(word) || (word === 'sept' && m === 'september')) + 1)

/** A date without a year is the coming one, unless it went by within the last 30 days: then that one is meant. */
export function parseDate(text: string, now = new Date()): string | null {
  const t = text.trim().toLowerCase().replace(/^(sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+(?=\S)/, '')
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const near = ['today', 'tomorrow', 'yesterday'].indexOf(t)
  if (near >= 0) return iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() + [0, 1, -1][near]))
  let y: string | undefined, m: number, d: number, x: RegExpExecArray | null
  if ((x = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(t))) [y, m, d] = [x[1], +x[2], +x[3]]
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?$/.exec(t))) [m, d, y] = [+x[1], +x[2], x[3]]
  else if ((x = /^([a-z]+)\.?\s*(\d{1,2})(?:st|nd|rd|th)?(?:(?:\s*,\s*|\s+)(\d{4}|\d{2}))?$/.exec(t))) [m, d, y] = [month(x[1]), +x[2], x[3]]
  else if ((x = /^(\d{1,2})(?:st|nd|rd|th)?\s*([a-z]+)\.?(?:(?:\s*,\s*|\s+)(\d{4}|\d{2}))?$/.exec(t))) [d, m, y] = [+x[1], month(x[2]), x[3]]
  else return null
  if (y) { const found = make(y.length === 2 ? 2000 + +y : +y, m, d); return found && iso(found) }
  const years = [-1, 0, 1, 2, 3, 4].map(n => make(today.getFullYear() + n, m, d)).filter(z => z !== null)
  const recent = years.find(z => z < today && +today - +z <= 30.5 * 86_400_000)
  const found = recent ?? years.find(z => z >= today)
  return found ? iso(found) : null
}

/** 7:45, 745, 7:45p, 7 pm, 19:45, noon, midnight. Without am or pm it is read on the 24-hour clock. */
export function parseTime(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '')
  if (t === 'noon') return '12:00'
  if (t === 'midnight') return '00:00'
  const x = /^(\d{1,2}?)[:.]?(\d{2})?([ap])?\.?(?:m\.?)?$/.exec(t)
  if (!x || (!x[3] && t.includes('m'))) return null
  let h = +x[1]; const m = +(x[2] ?? 0)
  if (x[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (x[3] === 'p' ? 12 : 0) }
  return h < 24 && m < 60 ? `${p2(h)}:${p2(m)}` : null
}
