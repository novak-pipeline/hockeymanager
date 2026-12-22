/**
 * Reveal — brings a meeting's pieces in one after another, so a room speaks in
 * order instead of appearing all at once. Under reduced motion (the system's or
 * the game's own setting) everything is simply there.
 */
import { motion, useReducedMotion } from 'framer-motion'
import { useA11y } from '../../lib/accessibility'

/** True when the player has asked for less motion, in the system or in Settings. */
export function useStill(): boolean {
  const system = useReducedMotion() ?? false
  const game = useA11y().reducedMotion
  return system || game
}

export function Reveal(props: { order?: number; from?: 'below' | 'left' | 'right'; children: React.ReactNode; className?: string }): JSX.Element {
  const still = useStill()
  if (still) return <div className={props.className}>{props.children}</div>
  const from = props.from ?? 'below'
  return (
    <motion.div
      className={props.className}
      initial={{ opacity: 0, x: from === 'left' ? -18 : from === 'right' ? 18 : 0, y: from === 'below' ? 10 : 0 }}
      animate={{ opacity: 1, x: 0, y: 0 }}
      transition={{ duration: 0.28, delay: Math.min(1.2, (props.order ?? 0) * 0.16), ease: [0.22, 1, 0.36, 1] }}
    >
      {props.children}
    </motion.div>
  )
}
