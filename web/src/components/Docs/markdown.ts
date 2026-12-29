// The docs folder's Markdown, as far as it goes there: headings, paragraphs, lists, tables, code, notes. Pure, so scripts/docs.test.mjs can read every file with it.
export type Block =
  | { t: 'h'; level: number; text: string; id: string }
  | { t: 'p'; text: string }
  | { t: 'code'; text: string }
  | { t: 'note'; blocks: Block[] }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'list'; ordered: boolean; items: Block[][] }
export type Inline = string | { t: 'code' | 'b' | 'i'; text: string } | { t: 'a'; text: string; to: string }

/** As GitHub makes it, so a link into a page works in both places. */
export const slug = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')
const MARK = /^(\d+\.|-) +/, FENCE = /^\s*```/, HEAD = /^(#{1,4}) +(.*)$/
const starts = (l: string) => MARK.test(l) || FENCE.test(l) || HEAD.test(l) || l.startsWith('|') || l.startsWith('>')
const cells = (l: string) => l.replace(/^\||\|\s*$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replaceAll('\\|', '|'))

export function parse(md: string): Block[] {
  const lines = md.replaceAll('\r\n', '\n').split('\n'), out: Block[] = []
  for (let i = 0; i < lines.length;) {
    const l = lines[i], h = HEAD.exec(l), m = MARK.exec(l)
    if (!l.trim() || /^(<\w+ \/>|!\[.*\]\(.*\))$/.test(l.trim())) { i++; continue } // a picture or the fill-in box: only the docs website shows them
    if (FENCE.test(l)) {
      const code: string[] = []
      for (i++; i < lines.length && !FENCE.test(lines[i]); i++) code.push(lines[i])
      i++; out.push({ t: 'code', text: code.join('\n') })
    } else if (h) { out.push({ t: 'h', level: h[1].length, text: h[2], id: slug(h[2].replace(/[`*]/g, '')) }); i++ }
    else if (l.startsWith('|')) {
      const rows: string[][] = []
      for (; i < lines.length && lines[i].startsWith('|'); i++) if (!/^\|[\s:|-]+\|\s*$/.test(lines[i])) rows.push(cells(lines[i]))
      out.push({ t: 'table', head: rows[0], rows: rows.slice(1) })
    } else if (l.startsWith('>')) {
      const said: string[] = []
      for (; i < lines.length && lines[i].startsWith('>'); i++) said.push(lines[i].replace(/^> ?/, ''))
      out.push({ t: 'note', blocks: parse(said.join('\n')) })
    } else if (m) {
      const ordered = m[1] !== '-', items: Block[][] = []
      while (i < lines.length) {
        const n = MARK.exec(lines[i]); if (!n || (n[1] !== '-') !== ordered) break
        const item = [lines[i].slice(n[0].length)]
        // What belongs to it is indented, blank lines between included.
        for (i++; i < lines.length && (/^\s{2,}\S/.test(lines[i]) || (!lines[i].trim() && /^\s{2,}\S/.test(lines[i + 1] ?? ''))); i++) item.push(lines[i].startsWith(' '.repeat(n[0].length)) ? lines[i].slice(n[0].length) : lines[i].trimStart())
        items.push(parse(item.join('\n')))
        if (i < lines.length && !lines[i].trim() && MARK.test(lines[i + 1] ?? '')) i++
      }
      out.push({ t: 'list', ordered, items })
    } else {
      const text = [l.trim()]
      for (i++; i < lines.length && lines[i].trim() && !starts(lines[i]); i++) text.push(lines[i].trim())
      out.push({ t: 'p', text: text.join(' ') })
    }
  }
  return out
}

export function inline(s: string): Inline[] {
  return s.split(/(`[^`]+`|\*\*.+?\*\*|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)]+\))/).filter(Boolean).map(x => {
    const a = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(x)
    if (a) return { t: 'a', text: a[1], to: a[2] }
    if (/^`.+`$/.test(x)) return { t: 'code', text: x.slice(1, -1) }
    if (/^\*\*.+\*\*$/.test(x)) return { t: 'b', text: x.slice(2, -2) }
    return /^\*[^*]+\*$/.test(x) ? { t: 'i', text: x.slice(1, -1) } : x
  })
}
