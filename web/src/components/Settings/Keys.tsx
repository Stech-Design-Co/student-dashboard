/* Security's Agents tab: your agents and what each may see, the keys your scripts send data with, and a new key of either. */
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { request } from '../../data/session.ts'
import { Act, Twice } from '../Actions.tsx'
import { Segmented } from '../Segmented.tsx'
import { Field } from '../SignIn/Field.tsx'
import { cap, Code, Current, Form, need, prove, Row, took, useAct, useCopy, used, type Account, type Keep, type Key } from './parts.tsx'

const KINDS: { id: Key['may']; label: string; ariaLabel: string }[] = [{ id: 'agent', label: 'Agent', ariaLabel: 'Agent' }, { id: 'usage', label: 'Claude usage', ariaLabel: 'Claude usage' }, { id: 'import', label: 'Import', ariaLabel: 'Import' }]
const CAN = {
  agent: 'For Claude Code, Hermes and the like. It adds and changes your things, and reads them only if you let it.',
  usage: 'Can only send Claude usage.',
  import: 'Can send your data in. It can’t read anything.',
}
/* How each program is told about the dashboard: docs/agents.md says the same. */
const claude = (url: string, key: string) => `claude mcp add --transport http dashboard ${url}/mcp --header "Authorization: Bearer ${key}"`
const hermes = (url: string, key: string) => `mcp_servers:\n  dashboard:\n    url: "${url}/mcp"\n    headers:\n      Authorization: "Bearer ${key}"`

/** url: the dashboard's own address, as the server knows it. passkey: you have one that works here. */
export function Keys({ account, url, passkey, keep }: { account: Account; url: string; passkey: boolean; keep: Keep }) {
  const { act, error } = useAct(keep), { said, copy } = useCopy()
  const [open, setOpen] = useState(false)
  const [may, setMay] = useState<Key['may']>('agent')
  /** The key just made: the only time it can be seen. */
  const [made, setMade] = useState<{ key: string; may: Key['may']; nth: number } | null>(null)
  const section = useRef<HTMLDivElement>(null)
  /** Draws the change, then puts the focus on the first of these. */
  const then = (change: () => void, find: string) => { flushSync(change); section.current?.querySelector<HTMLElement>(find)?.focus() }
  const create = async (v: Record<string, string>) => {
    if (!v.name.trim()) return need('name', 'Give it a name.')
    const by = await prove(v, passkey)
    if (by === 'stay' || !by.ok) return by
    // An agent's dates and times are read in your zone; the browser's stands in if your profile has none.
    const got = await request<Account & { key: string }>('POST', '/keys', { ...by.data, name: v.name.trim(), may, ...(may === 'agent' && { zone: Intl.DateTimeFormat().resolvedOptions().timeZone }) })
    if (got.ok) setMade(m => ({ key: got.data.key, may, nth: (m?.nth ?? 0) + 1 }))
    else if (got.status === 409) return { ...got, field: 'name', text: 'Another agent has this name. History tells agents apart by name.' }
    return took(got, keep, by.data)
  }
  // All of it on screen, as far as it fits: it opens below everything else.
  useEffect(() => { if (made) section.current?.querySelector('.sig-made')?.scrollIntoView({ block: 'start' }) }, [made])
  const agents = account.keys.filter(k => k.may === 'agent'), scripts = account.keys.filter(k => k.may !== 'agent')
  const address = url.replace(/\/$/, '')
  return (
    <div ref={section}>
      <div className="pop-section">
        <h3 className="h" tabIndex={-1}>Agents</h3>
        {!agents.length && <p className="set-note">No agents yet. An agent, such as Claude Code or Hermes, can put things in for you.</p>}
        {agents.map(a => <Agent key={a.id} agent={a} username={account.username} passkey={passkey} keep={keep} remove={() => act('DELETE', `/keys/${a.id}`)} />)}
        {agents.some(a => !a.read) && <p className="set-note">Without “Can read”, an agent sees only the title and date of things that match what it sends.</p>}
      </div>
      <div className="pop-section">
        <h3 className="h" tabIndex={-1}>Keys for scripts</h3>
        {!scripts.length && <p className="set-note">No keys yet.</p>}
        {scripts.map(k => (
          <Row key={k.id} title={k.name} sub={`${CAN[k.may]} ${cap(used(k.used))}`}>
            <Twice label="remove" name={`Remove key ${k.name}`} onGo={() => act('DELETE', `/keys/${k.id}`)} />
          </Row>
        ))}
        {error}
      </div>
      {/* A new key of either kind: under both, in a place of its own. */}
      <div className="pop-section">
        {made && (
          <div className="sig-made" key={made.nth}>
            <p role="status">Copy your new key now. It won’t be shown again after you leave Security.</p>
            <div className="sig-keyrow">
              <input className="gi sig-key" aria-label="Your new key" readOnly value={made.key} onFocus={e => e.currentTarget.select()} />
              <button type="button" className="gb sbtn accent" onClick={() => void copy(made.key)}>Copy key</button>
            </div>
            {made.may === 'agent' && <>
              <Code title="Claude Code, in a terminal" name="Copy the Claude Code command" text={claude(address, made.key)} />
              <Code title="Hermes, in ~/.hermes/config.yaml" name="Copy the lines for Hermes" text={hermes(address, made.key)} />
            </>}
            <div className="sig-foot">
              {said && <span className="sig-sub" role="status">{said}</span>}
              <button type="button" className="gb sbtn" onClick={() => then(() => setMade(null), '.sig-end .sig-act')}>Done</button>
            </div>
          </div>
        )}
        {open ? (
          <Form name="New key" submit="Make key" onSend={create} onDone={() => then(() => setOpen(false), '.sig-key, .sig-end .sig-act')}>{error => <>
            <div className="sig-may">
              <Segmented small ariaLabel="What the key may do" value={may} onChange={setMay} options={KINDS} />
              <p className="set-note">{CAN[may]}</p>
            </div>
            <Field label="Name" name="name" autoCapitalize="sentences" maxLength={60} autoFocus error={error('name')} />
            <input type="text" name="username" autoComplete="username" value={account.username} readOnly hidden />
            <Current error={error} passkey={passkey} />
          </>}</Form>
        ) : <div className="sig-end"><Act label="new key" onClick={() => { setMade(null); setOpen(true) }} /></div>}
      </div>
    </div>
  )
}

const ON_OFF = [{ id: 'on', label: 'On', ariaLabel: 'On' }, { id: 'off', label: 'Off', ariaLabel: 'Off' }]
type See = 'read' | 'emails'

/** One agent: when it was last here, and its two switches. Seeing more asks for your password or passkey, seeing less doesn't. */
function Agent({ agent, username, passkey, keep, remove }: { agent: Key; username: string; passkey: boolean; keep: Keep; remove: () => unknown }) {
  const { act, error } = useAct(keep)
  const [asking, setAsking] = useState<See | null>(null)
  const block = useRef<HTMLDivElement>(null)
  const turn = (what: See, on: boolean) => {
    if (on === !!agent[what]) return setAsking(null)
    if (on) return setAsking(what)
    setAsking(null)
    void act('PATCH', `/keys/${agent.id}`, { read: what === 'emails', emails: false })
  }
  const allow = async (v: Record<string, string>) => {
    const by = await prove(v, passkey)
    if (by === 'stay' || !by.ok) return by
    return took(await request<Account>('PATCH', `/keys/${agent.id}`, { read: true, emails: asking === 'emails', ...by.data }), keep, by.data)
  }
  /** Closes the form and goes back to the switch that opened it. */
  const done = () => {
    const what = asking
    flushSync(() => setAsking(null))
    block.current?.querySelector<HTMLElement>(`[data-see="${what}"] [aria-pressed="true"]`)?.focus()
  }
  const see = (what: See, title: string) => (
    <div className="sig-row" data-see={what}>
      <div className="sig-text"><div className="sig-title">{title}</div></div>
      <Segmented small ariaLabel={`${title}: ${agent.name}`} value={agent[what] ? 'on' : 'off'} onChange={v => turn(what, v === 'on')} options={ON_OFF} />
    </div>
  )
  return (
    <div className="sig-agent" ref={block}>
      <Row title={<span>{agent.name}</span>} sub={cap(used(agent.used))}>
        <Twice label="remove" name={`Remove agent ${agent.name}`} onGo={remove} />
      </Row>
      {see('read', 'Can read')}
      {agent.read && see('emails', 'Can read emails')}
      {asking && (
        <Form key={asking} name={asking === 'read' ? `Let ${agent.name} read` : `Let ${agent.name} read emails`} submit="Allow" onSend={allow} onDone={done}>{error => <>
          <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
          <Current error={error} passkey={passkey} autoFocus />
        </>}</Form>
      )}
      {error}
    </div>
  )
}
