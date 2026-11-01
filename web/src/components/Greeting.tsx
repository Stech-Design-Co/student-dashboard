import { useNow } from '../data/DataProvider.tsx'

export function Greeting() {
  const h = useNow().getHours()
  return <h1 className="greeting">{h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}</h1>
}
