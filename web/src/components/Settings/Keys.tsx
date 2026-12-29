/* Security's Agents tab: your agents and what each may see, and the keys your scripts send data with. How to connect one is in the docs (docs/connect.md). */
import { useContext, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { request } from '../../data/session.ts'
import { Act, Twice } from '../Actions.tsx'
import { Check } from '../icons.tsx'
import { next } from '../Docs/open.ts'
import { Segmented } from '../Segmented.tsx'
import { Field } from '../SignIn/Field.tsx'
import { cap, CONNECT, Form, GoConnect, need, prove, Row, took, useAct, useCopy, used, type Account, type Keep, type Key } from './parts.tsx'

const KINDS: { id: Key['may']; label: string; ariaLabel: string }[] = [{ id: 'agent', label: 'Agent', ariaLabel: 'Agent' }, { id: 'usage', label: 'Claude usage', ariaLabel: 'Claude usage' }, { id: 'import', label: 'Import', ariaLabel: 'Import' }]
const CAN = {
  agent: 'For Claude Code, Codex, Hermes and the like. It adds and changes your things, and reads them only if you let it.',
  usage: 'Can only send Claude usage.',
  import: 'Can send your data in. It can’t read anything.',
}
interface Sees { read: boolean; emails: boolean }
/** What an agent may see, as two boxes. The second waits for the first, and goes when the first goes. */
const Cans = ({ sees, onChange, of }: { sees: Sees; onChange: (s: Sees) => void; of: string }) => (
  <div className="sig-cans" role="group" aria-label={`What ${of} may see`}>
    <label className="cb sig-can"><input type="checkbox" checked={sees.read} onChange={e => onChange({ read: e.target.checked, emails: false })} /><span className="box"><Check /></span>Can read</label>
    <label className="cb sig-can" title={sees.read ? undefined : 'Needs “Can read” first'}><input type="checkbox" checked={sees.emails} disabled={!sees.read} onChange={e => onChange({ read: true, emails: e.target.checked })} /><span className="box"><Check /></span>Read emails</label>
  </div>
)

/** The lists, or in their place the form for a new key, or the key just made. passkey: you have one that works here. */
export function Keys({ account, passkey, keep }: { account: Account; passkey: boolean; keep: Keep }) {
  const { act, error } = useAct(keep), { said, copy } = useCopy(), connect = useContext(GoConnect)
  const [open, setOpen] = useState(false)
  const [may, setMay] = useState<Key['may']>('agent'), [sees, setSees] = useState<Sees>({ read: false, emails: false })
  /** The key just made: the only time it can be seen. */
  const [made, setMade] = useState<{ key: string; may: Key['may']; name: string } | null>(null)
  const section = useRef<HTMLDivElement>(null)
  /** Draws the change, then puts the focus on the first of these. */
  const then = (change: () => void, find: string) => { flushSync(change); section.current?.querySelector<HTMLElement>(find)?.focus() }
  const create = async (v: Record<string, string>) => {
    if (!v.name.trim()) return need('name', 'Give it a name.')
    const by = await prove(v, passkey)
    if (by === 'stay' || !by.ok) return by
    // An agent's dates and times are read in your zone; the browser's stands in if your profile has none.
    const got = await request<Account & { key: string }>('POST', '/keys', { ...by.data, name: v.name.trim(), may, ...(may === 'agent' && { zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...sees }) })
    if (got.ok) setMade({ key: got.data.key, may, name: v.name.trim() })
    else if (got.status === 409) return { ...got, field: 'name', text: 'Another agent has this name. History tells agents apart by name.' }
    return took(got, keep, by.data)
  }
  const agents = account.keys.filter(k => k.may === 'agent'), scripts = account.keys.filter(k => k.may !== 'agent')
  const guide = connect && <Act label="how to connect" onClick={connect} />
  if (made) return (
    <div ref={section} className="pop-section">
      <h3 className="h" tabIndex={-1}>Key for {made.name}</h3>
      <div className="sig-made">
        <p role="status">Copy your new key now. It won’t be shown again after you leave Security.</p>
        <div className="sig-keyrow">
          <input className="gi sig-key" aria-label="Your new key" readOnly value={made.key} onFocus={e => e.currentTarget.select()} />
          <button type="button" className="gb sbtn accent" onClick={() => void copy(made.key)}>{said === 'Copied.' ? 'Copied' : 'Copy key'}</button>
        </div>
        {made.may === 'agent' && (
          <div className="sig-next">
            <p>Claude Code, Codex, Cursor, VS Code, Raycast, Hermes and others: the guide has the lines for each{connect && ', with this key filled in'}.</p>
            {connect ? <button type="button" className="gb sbtn" onClick={() => { next.key = made.key; connect() }}>How to connect</button> : <a className="gb sbtn" href={CONNECT} target="_blank" rel="noreferrer">How to connect</a>}
          </div>
        )}
        <div className="sig-foot">
          {said && <span className={said === 'Copied.' ? 'sig-said' : 'sig-sub'} role="status">{said}</span>}
          <button type="button" className="gb sbtn" onClick={() => then(() => setMade(null), '.sig-act')}>Done</button>
        </div>
      </div>
    </div>
  )
  if (open) return (
    <div ref={section} className="pop-section">
      <h3 className="h" tabIndex={-1}>New key</h3>
      <Form name="New key" submit="Make key" proof={{ passkey, username: account.username }} onSend={create} onDone={() => then(() => setOpen(false), '.sig-key, .h-row .sig-act')}>{error => <>
        <div className="sig-may">
          <Segmented small ariaLabel="What the key may do" value={may} onChange={setMay} options={KINDS} />
          <p className="set-note">{CAN[may]}</p>
        </div>
        <Field label="Name" name="name" autoCapitalize="sentences" maxLength={60} autoFocus error={error('name')} />
        {may === 'agent' && <Cans sees={sees} onChange={setSees} of="the agent" />}
      </>}</Form>
    </div>
  )
  return (
    <div ref={section}>
      <div className="pop-section">
        <div className="h-row"><h3 className="h" tabIndex={-1}>Agents</h3><div className="sig-do"><Act label="new key" onClick={() => { setMay('agent'); setSees({ read: false, emails: false }); setOpen(true) }} />{guide}</div></div>
        {!agents.length && <p className="set-note">No agents yet. An agent, such as Claude Code, Codex or Hermes, can put things in for you.</p>}
        {agents.map(a => <Agent key={a.id} agent={a} username={account.username} passkey={passkey} keep={keep} remove={() => act('DELETE', `/keys/${a.id}`)} />)}
        {agents.some(a => !a.read) && <p className="set-note">Without “Can read”, an agent sees only the title and date of things that match what it sends.</p>}
        {!scripts.length && error}
      </div>
      {scripts.length > 0 && (
        <div className="pop-section">
          <h3 className="h" tabIndex={-1}>Keys for scripts</h3>
          {scripts.map(k => (
            <Row key={k.id} title={k.name} sub={`${CAN[k.may]} ${cap(used(k.used))}`}>
              <Twice label="remove" name={`Remove key ${k.name}`} onGo={async () => {
                await act('DELETE', `/keys/${k.id}`)
                if (scripts.length === 1 && document.activeElement === document.body) section.current?.querySelector<HTMLElement>('.h')?.focus() // with the last one its section goes too
              }} />
            </Row>
          ))}
          {error}
        </div>
      )}
    </div>
  )
}

/** One agent: when it was last here, and what it may see. Change both boxes, then Apply once. Seeing more asks for your passkey or password, seeing less doesn't. */
function Agent({ agent, username, passkey, keep, remove }: { agent: Key; username: string; passkey: boolean; keep: Keep; remove: () => unknown }) {
  const now: Sees = { read: !!agent.read, emails: !!agent.emails }
  const [want, setWant] = useState<Sees | null>(null)
  const block = useRef<HTMLDivElement>(null)
  const sees = want ?? now, changed = sees.read !== now.read || sees.emails !== now.emails, more = (sees.read && !now.read) || (sees.emails && !now.emails)
  const apply = async (v: Record<string, string>) => {
    const by = more ? await prove(v, passkey) : null
    if (by === 'stay' || by?.ok === false) return by
    const got = await request<Account>('PATCH', `/keys/${agent.id}`, { ...sees, ...by?.data })
    // With nothing asked for, a refusal means that it sees less by now than shown here.
    return !got.ok && !by ? { ...got, field: undefined, text: got.status === 403 ? 'This was changed somewhere else. Close Settings, open it again and look.' : got.text } : took(got, keep, by?.data)
  }
  const done = () => {
    flushSync(() => setWant(null))
    block.current?.querySelector<HTMLElement>('.sig-can input')?.focus()
  }
  const says = !sees.read ? 'won’t see your things any more' : sees.emails ? 'will see your things and your emails' : now.emails ? 'will see your things, but no longer your emails' : 'will see your things, but not your emails'
  return (
    <div className="sig-agent" ref={block}>
      <div className="sig-row">
        <div className="sig-text"><div className="sig-title"><span>{agent.name}</span></div><div className="sig-sub">{cap(used(agent.used))}</div></div>
        <Cans sees={sees} onChange={setWant} of={agent.name} />
        <div className="sig-do"><Twice label="remove" name={`Remove agent ${agent.name}`} onGo={remove} /></div>
      </div>
      {changed && (
        <Form name={`Change what ${agent.name} sees`} submit="Apply" proof={more ? { passkey, username } : undefined} onSend={apply} onDone={done}>{() => <p className="sig-sub" role="status">{agent.name} {says}.</p>}</Form>
      )}
    </div>
  )
}
