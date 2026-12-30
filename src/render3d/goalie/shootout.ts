/** Meet the rush on the recorded track, commit just before contact. */
import type { Take } from '@render2d/broadcast/shootout'
import { blend, withPart, KICK_L, COVER, FLY, mirror, POKE, SET, STAND, STACK_L, SLUMP } from './shapes'

export function tryShape({ impact, end }: Take, t: number, resting: boolean, deciding = false) {
  if (resting) return STAND
  const s = t - impact
  const reach = (end.target.y * end.attack > 0) !== !!end.finish ? STACK_L : mirror(STACK_L)
  const kick = end.target.y * end.attack > 0 ? KICK_L : mirror(KICK_L)
  const high = end.spot === 'topGlove'
    ? withPart(FLY, { glove: { p: [1.65, end.spotZ + .25, 1.35], c: s > 0 ? 1 : 0 } })
    : withPart(FLY, { block: { p: [-1.65, end.spotZ + .2, 1.25] }, heel: [-2.6, 1, 2], ice: 0 })
  const action = end.finish === 'fiveHole' ? end.made ? SET : FLY
    : end.goalieRead === 'poke' ? POKE : end.goalieRead === 'bite' ? reach
    : end.spotZ < 1 ? kick : high
  const clamp = (x: number) => Math.min(1, Math.max(0, x))
  const save = blend(SET, action, clamp(1 + s / (end.goalieRead === 'bite' ? .85 : .42)))
  const settle = end.made ? SLUMP : end.result === 'saved' ? COVER : SET
  const recovery = blend(save, settle, clamp((s - .35) / .65))
  if (!deciding || end.made || s < .85) return recovery
  const win = withPart(STAND, {
    glove: { p: [2, 6.4, .6] }, block: { p: [-2, 6.2, .6] },
    heel: [-3, 2, 3], ice: 0,
  })
  return blend(recovery, win, clamp((s - .85) / .8))
}
