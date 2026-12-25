/**
 * How far a carrier stands off to the side of his puck (the renderer's carryAside), as numbers only: one step of it. With a man near he
 * gives the wide stand up, once, and takes it again only when he has been clear for a while (Max, 2026-12-25: he rocked as if dodging the
 * man: the stand followed the distance to him, 2 ft out and back as the gap went from 6 to 9 ft and back again).
 */
export const CARRY_ASIDE = {
  /** He stands off until the puck's middle is `ft` on his forehand side: at most `maxFt`, at `ftS`, eased over `tauS`. */
  ft: 2.6, maxFt: 2.2, ftS: 2.5, tauS: 0.3,
  /** The middle of the puck's swing, over this long (s): longer than one swing, or he follows the puck across. */
  midS: 1.2,
  /** None of it with a man at the first, all of it at the second (ft); back only after `clearS` with nobody inside `clearFt`. */
  foeFt: [6, 9] as [number, number], clearFt: 13, clearS: 0.8,
}
export interface Aside { s: number; mid: number; free: number; clear: number }
export const newAside = (): Aside => ({ s: 0, mid: CARRY_ASIDE.ft, free: 1, clear: 0 })

/** One step: `x` where the puck is on his forehand side (ft; null = he has not got it), `foe` the nearest man now or in a moment. Gives the new `s` before the room there is. */
export function asideStep(m: Aside, x: number | null, foe: number, dt: number): number {
  const C = CARRY_ASIDE
  const fresh = m.s === 0 && m.mid === C.ft
  const free = Math.min(1, Math.max(0, (foe - C.foeFt[0]) / (C.foeFt[1] - C.foeFt[0])))
  if (x === null) {
    if (m.s === 0) Object.assign(m, newAside())
  } else {
    m.mid = fresh ? x : m.mid + (x - m.mid) * (1 - Math.exp(-dt / C.midS))
    m.clear = foe > C.clearFt ? m.clear + dt : 0
    m.free = m.clear >= C.clearS || fresh ? free : Math.min(m.free, free)
  }
  const want = x === null ? 0 : Math.min(C.maxFt, Math.max(0, C.ft - m.mid)) * m.free
  const step = C.ftS * dt
  return m.s + Math.max(-step, Math.min(step, ((want - m.s) * dt) / C.tauS))
}
