import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import { App } from './App'
import { applyA11y, useA11y } from './lib/accessibility'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root not found')

// Accessibility (Settings → Accessibility): palette, motion and text scale go on before the first paint.
applyA11y()

/** Reduced motion reaches every framer-motion animation: the player's setting, else the OS one. */
function A11yRoot(): JSX.Element {
  const a11y = useA11y()
  return (
    <MotionConfig reducedMotion={a11y.reducedMotion ? 'always' : 'user'}>
      <App />
    </MotionConfig>
  )
}

createRoot(root).render(
  <StrictMode>
    <A11yRoot />
  </StrictMode>
)
