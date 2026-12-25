import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import './styles/tokens.css'
import './styles/base.css'
import { App } from './App.tsx'
import { DataProvider } from './data/DataProvider.tsx'
import { WorkProvider } from './components/Lists/WorkForm.tsx'
import { MenuProvider } from './components/Lists/RowMenu.tsx'
import { MockSource } from './data/mock/source.ts'
import { HttpSource } from './data/http/source.ts'
import { watchZoom } from './zoom.ts'

watchZoom()

// The one place the data source is chosen (VITE_DATA_SOURCE=mock|http, default mock).
// Both implement the same interface (src/data/source.ts); nothing else changes.
const source = import.meta.env.VITE_DATA_SOURCE === 'http' ? new HttpSource() : new MockSource()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <DataProvider source={source}>
        <WorkProvider>
          <MenuProvider>
            <App />
          </MenuProvider>
        </WorkProvider>
      </DataProvider>
    </MotionConfig>
  </StrictMode>,
)
