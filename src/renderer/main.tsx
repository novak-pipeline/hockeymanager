import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { preloadCrestImages } from '@render2d/clubArt/crestImages'
import { MotionConfig } from 'framer-motion'
import { App } from './App'
import { applyA11y, useA11y } from './lib/accessibility'
import { readHeadsFromPack } from './lib/heads'
import { watchForCrashes } from './lib/crashReport'
import './index.css'

const root = document.getElementById('root')
if (!root) throw new Error('Root element #root not found')

watchForCrashes()
// Accessibility (Settings → Accessibility): palette, motion and text scale go on before the first paint.
applyA11y()
// The shipped club crests (a few KB each): decoded up front so the first match's sweaters and centre ice paint them.
void preloadCrestImages()
readHeadsFromPack()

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
