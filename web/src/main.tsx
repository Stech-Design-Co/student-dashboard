import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'motion/react'
import './styles/tokens.css'
import './styles/base.css'
import { App } from './App.tsx'
import { DataProvider } from './data/DataProvider.tsx'
import { MockSource } from './data/mock/source.ts'

// The one place the data source is chosen. A future ApiSource implements the
// same interface (src/data/source.ts); nothing else changes.
const source = new MockSource()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <DataProvider source={source}>
        <App />
      </DataProvider>
    </MotionConfig>
  </StrictMode>,
)
