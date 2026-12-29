import { useEffect, useState } from 'react'
import { useSource, useUi } from '../../data/DataProvider.tsx'
import { request } from '../../data/session.ts'
import { Act } from '../Actions.tsx'
import { SelectField } from '../Fields/SelectField.tsx'
import { Segmented } from '../Segmented.tsx'
import type { Account } from './parts.tsx'

/** How long the server keeps email texts, and how many emails each choice would empty now. */
interface Keep { days: number | null; removes: Record<string, number> }
const KEEP = [{ value: '30', label: '30 days' }, { value: '90', label: '90 days' }, { value: '365', label: '1 year' }, { value: 'null', label: 'Forever' }]

export function EmailsSection() {
  const { ui, setMailPrefs } = useUi(), server = useSource().name === 'http'
  const [agents, setAgents] = useState<string[]>([]), agent = !server || agents.length > 0 // only an agent writes summaries, so without its key there are none to show
  const [keep, setKeep] = useState<Keep | null>(null)
  const [ask, setAsk] = useState<{ days: number; n: number } | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!server) return
    void request<Account>('GET', '/account').then(a => { if (a.ok) setAgents(a.data.keys.filter(k => k.may === 'agent').map(k => k.name)) })
    void request<Keep>('GET', '/emails/settings').then(k => (k.ok ? setKeep(k.data) : setError(k.text)))
  }, [server])

  const set = async (days: number | null) => {
    const got = await request<Keep>('PATCH', '/emails/settings', { days })
    setAsk(null); setError(got.ok ? '' : got.text)
    if (got.ok) setKeep(got.data)
  }
  const choose = async (value: string) => {
    const days = value === 'null' ? null : Number(value)
    setAsk(null)
    if (days === keep!.days) return
    // Asked again, for a count that is true now.
    const got = await request<Keep>('GET', '/emails/settings')
    if (!got.ok) return setError(got.text)
    const n = days === null ? 0 : got.data.removes[days]
    if (n) setAsk({ days: days!, n }); else await set(days)
  }
  const many = ask && `This removes the text of ${ask.n === 1 ? '1 email' : `${ask.n} emails`} for good.`

  return (
    <div className="pop-section">
      <h3 className="h">Emails</h3>
      <div className="srow"><span className="srow-l">Rows show</span><div className="srow-c">
        <Segmented small ariaLabel="Rows show" value={agent ? ui.mailRows : 'plain'} onChange={mailRows => setMailPrefs({ mailRows })}
          options={[...(agent ? [{ id: 'summary' as const, label: 'Summary', ariaLabel: 'Summary' }] : []), { id: 'plain' as const, label: 'Plain', ariaLabel: 'Plain' }]} />
      </div></div>
      <div className="srow"><span className="srow-l">Automatic drafts</span><div className="srow-c">
        <Segmented small ariaLabel="Automatic drafts" value={ui.draftsAuto ? 'on' : 'off'} onChange={v => setMailPrefs({ draftsAuto: v === 'on' })}
          options={[{ id: 'on', label: 'On', ariaLabel: 'On' }, { id: 'off', label: 'Off', ariaLabel: 'Off' }]} />
      </div></div>
      {ui.draftsAuto && agents.length > 1 && <div className="srow"><span className="srow-l">Drafts written by</span><div className="srow-c">
        <SelectField label="Drafts written by" value={agents.includes(ui.draftsBy) ? ui.draftsBy : agents[0]} onChange={draftsBy => setMailPrefs({ draftsBy })} options={agents.map(a => ({ value: a, label: a }))} />
      </div></div>}
      {keep && <div className="srow"><span className="srow-l">Keep email texts for</span><div className="srow-c">
        <SelectField label="Keep email texts for" value={String(ask?.days ?? keep.days)} onChange={v => void choose(v)} options={KEEP} />
      </div></div>}
      {ask && (
        <div className="set-note" role="group" aria-label={many!} onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); setAsk(null) } }}>
          <p>{many}</p>
          <Act label="remove" name="Remove the older texts" onClick={() => void set(ask.days)} />
          <Act label="keep them" autoFocus onClick={() => setAsk(null)} />
        </div>
      )}
      {error && <p className="set-err" role="alert">{error}</p>}
      {!agent && <p className="set-note">Summaries are written by your agent. Make it a key in Settings &gt; Security first.</p>}
      {keep && <p className="set-note">An email’s time starts when you resolve it, or when it came if it is only news. Texts take the most space, and daily copies keep a removed one up to 14 more days.</p>}
    </div>
  )
}
