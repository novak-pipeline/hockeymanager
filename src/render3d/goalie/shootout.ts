/** Meet the rush on the recorded track, commit just before contact. */
import type { Take } from '@render2d/broadcast/shootout'
import { blend, FLY, mirror, POKE, SET, STAND, STRETCH_L, SLUMP } from './shapes'

export function tryShape({ impact, end }: Take, t: number, resting: boolean) {
  if (resting) return STAND
  const s = t - impact
  const reach = end.target.y * end.attack > 0 ? STRETCH_L : mirror(STRETCH_L)
  const action = end.goalieRead === 'poke' ? POKE : end.goalieRead === 'bite' ? reach : FLY
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  return blend(blend(SET, action, clamp(1 + s / .38)), end.made ? SLUMP : SET, clamp((s - .65) / 1.35))
}
