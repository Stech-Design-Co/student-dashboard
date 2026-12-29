import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useSource } from '../../data/DataProvider.tsx'
import { getSession } from '../../data/session.ts'
import { Drift } from '../Blueprint/Drift.tsx'
import { inline, parse, type Block } from '../Docs/markdown.ts'
import { DOCS, next, type DocId } from '../Docs/open.ts'
import { Panel } from '../Panel.tsx'
import { Code } from '../Settings/parts.tsx'
import './docs.css'

const REPO = 'https://github.com/Stech-Design-Co/student-dashboard/blob/main/docs/'
/** What docs/connect.md writes for your address and your key. */
const ADDRESS = 'https://my-server.example.ts.net', KEY = '<key>'

/** The docs folder, to read in the app. "Connect an agent" shows one program at a time, with your address and key filled in. */
export function DocsPage() {
  const [at, setAt] = useState<{ doc: DocId; hash?: string }>({ doc: next.doc }), [blocks, setBlocks] = useState<Block[] | 'failed' | null>(null)
  const text = useRef<HTMLDivElement>(null), [tries, setTries] = useState(0)
  // From here on the key is in this page alone, whichever guide is open, and gone with it.
  const [brought] = useState(next.key), [key, setKey] = useState(brought ?? '')
  useEffect(() => { next.key = null; next.doc = 'getting-started' }, [])
  useEffect(() => {
    let on = true
    setBlocks(null)
    DOCS[at.doc].load().then(m => { if (on) setBlocks(parse(m.default)) }, () => { if (on) setBlocks('failed') })
    return () => { on = false }
  }, [at.doc, tries])
  useEffect(() => { // once it is drawn: to the heading a link named, or to the top
    if (!Array.isArray(blocks)) return
    const to = at.hash && text.current?.querySelector(`#${CSS.escape(`dc-${at.hash}`)}`)
    if (to) to.scrollIntoView(); else text.current?.scrollTo(0, 0)
    if (document.activeElement === document.body) text.current?.focus({ preventScroll: true }) // the link that was pressed is gone
  }, [blocks, at])
  const link = (to: string, children: ReactNode) => {
    const [, file, hash] = /^(?:([\w-]+)\.md)?(?:#(.*))?$/.exec(to) ?? []
    if ((file ?? at.doc) in DOCS && (file || hash)) return <button type="button" className="dc-link" onClick={() => setAt({ doc: (file ?? at.doc) as DocId, hash })}>{children}</button>
    return <a href={/^https?:/.test(to) ? to : REPO + to} target="_blank" rel="noreferrer">{children}</a>
  }
  const words = (s: string): ReactNode => inline(s).map((x, i) => (typeof x === 'string' ? x : x.t === 'code' ? <code key={i}>{x.text}</code> : x.t === 'b' ? <b key={i}>{words(x.text)}</b> : x.t === 'a' ? <Fragment key={i}>{link(x.to, words(x.text))}</Fragment> : <i key={i}>{words(x.text)}</i>))
  const show = (list: Block[], fill = (s: string) => s): ReactNode => list.map((b, i) => {
    switch (b.t) {
      case 'h': { const H = `h${b.level + 1}` as 'h2'; return <H key={i} id={`dc-${b.id}`}>{words(b.text)}</H> }
      case 'p': return <p key={i}>{words(b.text)}</p>
      case 'code': return <Code key={i} title="" name="Copy these lines" text={fill(b.text)} />
      case 'note': return <blockquote key={i}>{show(b.blocks, fill)}</blockquote>
      case 'table': return <div key={i} className="dc-table"><table><thead><tr>{b.head.map((c, n) => <th key={n}>{words(c)}</th>)}</tr></thead><tbody>{b.rows.map((r, n) => <tr key={n}>{r.map((c, m) => <td key={m}>{words(c)}</td>)}</tr>)}</tbody></table></div>
      case 'list': { const L = b.ordered ? 'ol' : 'ul'; return <L key={i}>{b.items.map((x, n) => <li key={n}>{show(x, fill)}</li>)}</L> }
    }
  })
  return (
    <>
      <Panel title="Docs" grow className="dc-list">
        <nav aria-label="Docs">{(Object.keys(DOCS) as DocId[]).map(id => <button key={id} type="button" className={id === at.doc ? 'dc-item on' : 'dc-item'} aria-current={id === at.doc ? 'page' : undefined} onClick={() => setAt({ doc: id })}>{DOCS[id].name}</button>)}</nav>
        <Drift />
      </Panel>
      <section className="gl panel grow dc" aria-label={DOCS[at.doc].name}>
        <div className="dc-text" ref={text} tabIndex={-1}>
          {blocks === 'failed' ? <p role="alert">Can’t load this page. Reload the dashboard, or <button type="button" className="sig-act" onClick={() => setTries(n => n + 1)}>try again</button>{brought && <> Your new key, before you leave: <code>{brought}</code></>}</p>
            : blocks && (at.doc === 'connect' ? <Connect blocks={blocks} show={show} brought={brought} value={key} onKey={setKey} /> : show(blocks))}
        </div>
      </section>
    </>
  )
}

/** docs/connect.md: under "1.", a field for your key; under "2.", its programs as tabs. The rest as it stands. */
function Connect({ blocks, show, brought, value: key, onKey: setKey }: { brought: string | null; value: string; onKey: (k: string) => void; blocks: Block[]; show: (list: Block[], fill?: (s: string) => string) => ReactNode }) {
  const real = useSource().name === 'http', tabs = useRef<HTMLDivElement>(null)
  const [address, setAddress] = useState(real ? location.origin : ADDRESS), [chosen, setChosen] = useState(0)
  useEffect(() => { if (real) getSession().then(s => setAddress(s.url.replace(/\/$/, '')), () => {}) }, [real])
  const whole = /^sd_[\w-]+$/.test(key.trim()), fill = (s: string) => s.replaceAll(ADDRESS, address).replaceAll(KEY, whole ? key.trim() : KEY)
  const cut = (list: Block[], level: number) => list.reduce<Block[][]>((all, b) => { if (b.t === 'h' && b.level === level) all.push([b]); else (all.at(-1) ?? all[all.push([]) - 1]).push(b); return all }, [])
  return cut(blocks, 2).map((part, i) => {
    const title = part[0].t === 'h' ? part[0].text : ''
    if (title.startsWith('2.')) {
      const [head, ...programs] = cut(part, 3), names = programs.map(p => (p[0] as { text: string }).text)
      const move = (e: KeyboardEvent) => {
        const to = { ArrowRight: chosen + 1, ArrowLeft: chosen - 1, Home: 0, End: names.length - 1 }[e.key]
        if (to === undefined) return
        e.preventDefault()
        const n = (to + names.length) % names.length
        setChosen(n); tabs.current?.querySelectorAll<HTMLElement>('[role="tab"]')[n].focus()
      }
      return (
        <Fragment key={i}>
          {show(head, fill)}
          <div className="dc-tabs" role="tablist" aria-label="Your agent" ref={tabs} onKeyDown={move}>
            {names.map((name, n) => <button key={name} type="button" role="tab" id={`dc-tab-${n}`} className={n === chosen ? 'act on' : 'act'} aria-selected={n === chosen} aria-controls="dc-program" tabIndex={n === chosen ? 0 : -1} onClick={() => setChosen(n)}>{name}</button>)}
          </div>
          <div role="tabpanel" id="dc-program" aria-labelledby={`dc-tab-${chosen}`} key={chosen}>{show(programs[chosen].slice(1), fill)}</div>
        </Fragment>
      )
    }
    return (
      <Fragment key={i}>
        {show(part, fill)}
        {title.startsWith('1.') && (
          <div className="dc-key">
            <input className="gi sig-key" aria-label="Your key" placeholder="Paste it here, and it is filled in below" autoComplete="off" spellCheck={false} value={key} onChange={e => setKey(e.target.value)} onFocus={e => e.currentTarget.select()} />
            <p role="status">{brought && key === brought ? 'Your new key, filled in below. It won’t be shown again once you leave this page.' : key.trim() && !whole ? 'That isn’t a whole key. It starts with sd_ and has no spaces.' : 'It stays in this page, and is gone when you leave.'}</p>
          </div>
        )}
      </Fragment>
    )
  })
}
