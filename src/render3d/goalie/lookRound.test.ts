import { expect, it } from 'vitest'
import { lookRound } from './goalieRig'

it('turns his head after the puck, and never from one shoulder to the other at once as it goes round behind him', () => {
  for (const a of [-1.3, -0.4, 0, 0.7, 1.3]) expect(lookRound(Math.sin(a) * 20, Math.cos(a) * 20)).toBeCloseTo(a, 6)
  expect(lookRound(20, -2)).toBeCloseTo(1.35, 6)
  let was = lookRound(0, 20), most = 0
  for (let a = 0; a <= Math.PI * 2; a += 0.01) { const now = lookRound(Math.sin(a) * 20, Math.cos(a) * 20); most = Math.max(most, Math.abs(now - was)); was = now }
  // (a turn of a hundredth: his head never more than twice as fast as the puck goes round him)
  expect(most).toBeLessThan(0.02)
})
