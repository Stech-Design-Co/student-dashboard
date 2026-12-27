import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { HttpSource } from '../../data/http/source.ts'
import type { DataSource } from '../../data/source.ts'
import { getSession, restart, takeLink, type Link, type Session } from '../../data/session.ts'
import { adopt, knownPerson, me, startFor } from '../../data/storage.ts'
import { Card, Frame, SignIn } from './SignIn.tsx'

/** One per page: the page belongs to one person until it starts over. */
let source: HttpSource | undefined
const sourceFor = (id: string) => { startFor(id); return source ??= new HttpSource() }

type View = { at: 'dashboard'; source: DataSource } | { at: 'asking' } | { at: 'unreachable' } | { at: 'out'; session: Session; link: Link | null }

/** The dashboard, or the sign-in page. A browser that knows its person starts at once, without asking the server: no slower, and it works offline. */
export function Gate({ link: first, dashboard }: { link: Link | null; dashboard: (source: DataSource) => ReactNode }) {
  const [view, setView] = useState<View>(() => { const who = knownPerson(); return who && !first ? { at: 'dashboard', source: sourceFor(who) } : { at: 'asking' } })
  const ask = useCallback((link: Link | null) => {
    setView({ at: 'asking' })
    getSession().then(session => {
      if (link || !session.user) return setView({ at: 'out', session, link })
      adopt(session.user)
      setView({ at: 'dashboard', source: sourceFor(session.user.id) })
    }, () => setView({ at: 'unreachable' }))
  }, [])
  useEffect(() => { if (view.at === 'asking') ask(first) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const linked = view.at === 'out' && !!view.link
  useEffect(() => {
    // Another tab signed in or out: follow it. A link's screen stays, or the link would be lost.
    const follow = () => { if (me() ? knownPerson() !== me() : !linked && knownPerson()) void restart() }
    const other = (e: StorageEvent) => { if (e.key === 'sd.who' || e.key === null) follow() }
    const back = (e: PageTransitionEvent) => { if (e.persisted) follow() }
    // A link pasted into an open tab changes only what's after the #, so nothing reloads by itself.
    const hash = () => { const link = takeLink(); if (link) ask(link) }
    addEventListener('storage', other); addEventListener('pageshow', back); addEventListener('hashchange', hash)
    return () => { removeEventListener('storage', other); removeEventListener('pageshow', back); removeEventListener('hashchange', hash) }
  }, [ask, linked])

  if (view.at === 'dashboard') return dashboard(view.source)
  if (view.at === 'out') return <SignIn key={view.link?.token ?? ''} session={view.session} link={view.link} />
  return (
    <Frame>
      {view.at === 'unreachable' && (
        <Card title="Can’t reach the server">
          <p role="alert">Check that it is running and that you’re online.</p>
          <button type="button" className="gb accent" autoFocus onClick={() => ask(first)}>Try again</button>
        </Card>
      )}
    </Frame>
  )
}
