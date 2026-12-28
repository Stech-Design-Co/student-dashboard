/* Security's Messages tab: the address that hears what agents did (api/README.md, "Messages"). There only if the server allows hosts. */
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { request } from '../../data/session.ts'
import { Act } from '../Actions.tsx'
import { Segmented } from '../Segmented.tsx'
import { Field } from '../SignIn/Field.tsx'
import { Code, Current, Form, need, prove, RemoveHere, Row, took, useAct, useCopy, when } from './parts.tsx'

export interface Webhook { hosts: string[]; url: string | null; changed: boolean; unclear: boolean; last: { at: string; why: string } | null; secret?: string }

const ON_OFF = [{ id: 'on', label: 'On', ariaLabel: 'On' }, { id: 'off', label: 'Off', ariaLabel: 'Off' }]
/* docs/agents.md, step 3. */
const hermes = (secret: string) => `platforms:
  webhook:
    enabled: true
    extra:
      port: 8644
      routes:
        dashboard:
          secret: "${secret}"
          deliver: "telegram"
          deliver_only: true
          prompt: "{data.text}"`

/** shown: its tab is the chosen one; how the last message went is asked again each time. */
export function Messages({ hook, username, passkey, shown, keep }: { hook: Webhook; username: string; passkey: boolean; shown: boolean; keep: (h: Webhook) => void }) {
  const { act, error } = useAct<Webhook>(keep), { said, copy } = useCopy()
  const [open, setOpen] = useState(false)
  const [secret, setSecret] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const section = useRef<HTMLDivElement>(null)
  useEffect(() => { if (shown) void request<Webhook>('GET', '/webhook').then(got => { if (got.ok) keep(got.data) }) }, [shown, keep])
  /** Draws the change, then puts the focus on the first of these. */
  const then = (change: () => void, find: string) => { flushSync(change); section.current?.querySelector<HTMLElement>(find)?.focus() }
  const done = () => then(() => setOpen(false), '.sig-key, .sig-act[aria-expanded]')
  const save = async (v: Record<string, string>, url: string | null) => {
    if (url === '') return need('url', 'Enter an address.')
    const by = await prove(v, passkey)
    if (by === 'stay' || !by.ok) return by
    const got = await request<Webhook>('PUT', '/webhook', { ...by.data, url })
    if (got.ok) setSecret(got.data.secret ?? null)
    return took(got, keep, by.data)
  }
  const test = async () => {
    if (sending) return
    setSending(true)
    await act('POST', '/webhook/test')
    setSending(false)
  }
  const tell = (what: 'changed' | 'unclear', title: string, sub: string) => (
    <div className="sig-row">
      <div className="sig-text"><div className="sig-title">{title}</div><div className="sig-sub">{sub}</div></div>
      <div className="sig-do"><Segmented small ariaLabel={title} value={hook[what] ? 'on' : 'off'} onChange={v => void act('PATCH', '/webhook', { changed: hook.changed, unclear: hook.unclear, [what]: v === 'on' })} options={ON_OFF} /></div>
    </div>
  )
  const { last } = hook
  return (
    <div className="pop-section" ref={section}>
      <h3 className="h" tabIndex={-1}>Messages</h3>
      <p className="set-note">A short note to an address of yours when an agent changes your things or leaves something unclear.</p>
      <Row title="Address" sub={hook.url ?? 'None, so nothing is sent'}>
        <Act label={hook.url ? 'change' : 'add'} name={hook.url ? 'Change address' : 'Add address'} expanded={open} onClick={() => setOpen(o => !o)} />
      </Row>
      {open && (
        <Form name="Address" submit="Save" onSend={v => save(v, v.url.trim())} onDone={done}
          extra={hook.url && <RemoveHere label="Remove address" send={v => save(v, null)} done={done} />}>{error => <>
          <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
          <Field label="Address" name="url" inputMode="url" maxLength={500} autoFocus defaultValue={hook.url ?? ''} placeholder="https://host/path" error={error('url')}
            hint={error('url') ? undefined : `Messages can go to ${hook.hosts.join(', ')}.${hook.url ? ' Saving makes a new secret.' : ''}`} />
          <Current error={error} passkey={passkey} />
        </>}</Form>
      )}
      {secret && (
        <div className="sig-made">
          <p role="status">Copy the secret now. It won’t be shown again after you leave Security.</p>
          <div className="sig-keyrow">
            <input className="gi sig-key" aria-label="Your new secret" readOnly value={secret} onFocus={e => e.currentTarget.select()} />
            <button type="button" className="gb sbtn accent" onClick={() => void copy(secret)}>Copy secret</button>
          </div>
          <Code title="Hermes, in ~/.hermes/config.yaml" name="Copy the lines for Hermes" text={hermes(secret)} />
          <div className="sig-foot">
            {said && <span className="sig-sub" role="status">{said}</span>}
            <button type="button" className="gb sbtn" onClick={() => then(() => setSecret(null), '.sig-act[aria-expanded]')}>Done</button>
          </div>
        </div>
      )}
      {hook.url && <>
        {tell('changed', 'Your things changed', 'An agent changed or deleted what you entered, or moved an exam or due date')}
        {tell('unclear', 'Something left unclear', 'An agent didn’t save it, and left it for 10 minutes')}
        <Row title="Last message" sub={sending ? 'Sending a test' : !last ? 'Nothing sent yet' : last.why ? <span className="sig-bad">Didn’t arrive {when(last.at)}: {last.why}.</span> : `Arrived ${when(last.at)}`}>
          <Act label="send a test" name="Send a test" onClick={() => void test()} />
        </Row>
      </>}
      {error}
    </div>
  )
}
