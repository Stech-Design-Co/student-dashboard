import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import './styles/tokens.css'
import './styles/base.css'
import { App } from './App.tsx'
import { ALL_THEMES, DataProvider } from './data/DataProvider.tsx'
import { WorkProvider } from './components/Lists/WorkForm.tsx'
import { MenuProvider } from './components/Lists/RowMenu.tsx'
import { MockSource } from './data/mock/source.ts'
import type { DataSource } from './data/source.ts'
import { Gate } from './components/SignIn/Gate.tsx'
import { takeLink } from './data/session.ts'
import { watchZoom } from './zoom.ts'

// The one place the data source is chosen (VITE_DATA_SOURCE=mock|http, default mock).
// Both implement the same interface (src/data/source.ts). The server's also has accounts, so it stands behind a sign-in.
const accounts = import.meta.env.VITE_DATA_SOURCE === 'http'
// Before anything else: a sign-in link's token leaves the address bar.
const link = accounts ? takeLink() : null

watchZoom()

const dashboard = (source: DataSource) => (
  <DataProvider source={source}>
    <WorkProvider>
      <MenuProvider>
        <App />
      </MenuProvider>
    </WorkProvider>
  </DataProvider>
)

const start = () => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      {accounts ? <Gate link={link} dashboard={dashboard} /> : dashboard(new MockSource())}
    </MotionConfig>
  </StrictMode>,
)
if (ALL_THEMES) void Promise.all([import('./styles/liquid.css'), import('./styles/atrium.css')]).then(start)
else start()
