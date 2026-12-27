// The speed each man has in the game at a moment, from the tape just before and just after it: a seek (every replay is one) puts him down skating.
// Put down standing, every man on the ice was pulled up to his speed at once and the whole picture lurched in the first tenths of a second.
import type { PosSnapshot } from '../render2d/timeline'
import { normXtoWorld, normYtoWorld } from './math'

/** The stretch of tape a speed is read over (s). */
export const START_V_S = 0.1

export function startSpeeds(a: PosSnapshot | null | undefined, b: PosSnapshot | null | undefined, dt: number, most: number): Map<string, { x: number; z: number }> {
  const out = new Map<string, { x: number; z: number }>()
  if (!a || !b || !(dt > 0)) return out
  const men = (s: PosSnapshot): Array<[string | undefined, { x: number; y: number }]> => [
    ...s.home.map((p, i): [string | undefined, { x: number; y: number }] => [s.homeIds?.[i], p]), ...s.away.map((p, i): [string | undefined, { x: number; y: number }] => [s.awayIds?.[i], p]),
    [s.homeGoalieId, s.homeGoalie], [s.awayGoalieId, s.awayGoalie],
  ]
  const was = new Map(men(a))
  for (const [id, p] of men(b)) {
    const q = id === undefined ? undefined : was.get(id)
    if (id === undefined || !q) continue
    const x = (normXtoWorld(p.x) - normXtoWorld(q.x)) / dt, z = (normYtoWorld(p.y) - normYtoWorld(q.y)) / dt
    // (faster than anyone skates: the tape set him somewhere else in between)
    if (Math.hypot(x, z) <= most) out.set(id, { x, z })
  }
  return out
}
