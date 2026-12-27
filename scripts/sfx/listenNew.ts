// what the listening page needs of today's code only (listenPage.ts)
import { planAfterSound, planShowSound } from '@lib/showSounds'
import { MatchSoundscape } from '@lib/matchSoundscape'
import type { MatchSfx } from '@lib/sfx'

export const isNew = true
export const night = (playoff: boolean): unknown => ({ playoff, size: playoff ? 1 : 0.88 })
export const idle = (sc: MatchSoundscape): void => sc.idle(performance.now() / 1000)
export function show(sfx: MatchSfx, plan: { order?: never[]; after?: never }, from: number): (t: number) => void {
  const sc = new MatchSoundscape({ cues: [], puckT: new Float32Array(0), puckX: new Float32Array(0) }, () => 0.3, sfx, { playoff: !!plan.after, size: 1 })
  sfx.startCrowd()
  sc.startShow(plan.order ? planShowSound(plan.order, 7) : planAfterSound(plan.after!, 7))
  return (t) => { if (t + from >= 0) sc.showAt(t + from, performance.now() / 1000); else sc.update(0, performance.now() / 1000, { period: 3, clock: '00:00', homeScore: 3, awayScore: 2 }, false, false) }
}
