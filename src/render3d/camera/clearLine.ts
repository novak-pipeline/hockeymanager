/**
 * A clear line to the man (or the puck) a close shot is about: who stands between the lens and him, which side to
 * stand on so nobody does, and a slow walk round him when somebody comes into the way during the shot.
 * Pure (no THREE); world feet, seconds.
 */
import { axisAt, axisStep, type Axis, type AxisLimits } from './limits'

export interface Spot { x: number; z: number }
export interface Mover extends Spot {
  vx?: number
  vz?: number
  /** Where he will be, off the tape, when the game knows it: one spot for each of LATER_S. */
  later?: readonly Spot[]
  /** The shot's own man: others nearer than this are with him, not in front of him (ft; else WITH_HIM_FT, a hug). */
  withFt?: number
  /** Better not behind the shot's man either: another official in the picture of the referee making a call. */
  aside?: boolean
}

/** Half a man with his arms and stick (ft): this near the line he is in the picture's way. */
const MAN_HALF_FT = 2.4
/** Men this near the subject are with him (a hug), not in front of him (ft). */
const WITH_HIM_FT = 4.5

/** 0 = nobody in the way; about 1 = a man square in front. A man near the lens counts more: he is bigger and out of focus. */
export function inTheWay(cam: Spot, at: Spot, men: readonly Spot[], withHim: number = WITH_HIM_FT): number {
  const dx = at.x - cam.x
  const dz = at.z - cam.z
  const d = Math.hypot(dx, dz) || 1
  let sum = 0
  for (const m of men) {
    const along = ((m.x - cam.x) * dx + (m.z - cam.z) * dz) / d
    if (along < -1.5 || along > d - withHim) continue
    const off = Math.abs((m.x - cam.x) * dz - (m.z - cam.z) * dx) / d
    // (the picture is a cone: near the lens a man a little off the line still fills a side of it)
    const room = MAN_HALF_FT + 1.4 * (1 - Math.max(0, along) / d)
    if (off < room) sum += (1 - off / room) * (1 + 0.8 * (1 - Math.max(0, along) / d))
  }
  return sum
}

/** A man this near the lens (ft) is a big soft shape wherever in the picture he is; half the width of a close shot's picture, per ft out. */
export const NEAR_LENS = { ft: 12, half: 0.44 } as const
/**
 * 0 = nobody near the lens in the picture; 1 = a man right by it. Not only on the line to the subject: an opponent
 * skating home past the lens filled a corner of the scorer's picture with his helmet. Men with the subject don't count.
 */
export function nearLens(cam: Spot, at: Spot, men: readonly Spot[], withHim: number = WITH_HIM_FT): number {
  const dx = at.x - cam.x
  const dz = at.z - cam.z
  const d = Math.hypot(dx, dz) || 1
  let worst = 0
  for (const m of men) {
    const along = ((m.x - cam.x) * dx + (m.z - cam.z) * dz) / d
    if (along < -1 || along > NEAR_LENS.ft || Math.hypot(m.x - at.x, m.z - at.z) < withHim) continue
    const off = Math.abs((m.x - cam.x) * dz - (m.z - cam.z) * dx) / d
    if (off > Math.max(0, along) * NEAR_LENS.half + MAN_HALF_FT) continue
    worst = Math.max(worst, Math.min(1, 1.6 * (1 - Math.max(0, along) / NEAR_LENS.ft)))
  }
  return worst
}

/** What an `aside` man in the background costs: as the shot opens it is worth another side; later not enough on his own to set the lens walking. */
const BEHIND_COST = { open: 1.2, later: 0.45 } as const
/** Is `m` in the picture behind the shot's man (or beside him), near enough to be somebody (ft past him)? */
export function behindHim(cam: Spot, at: Spot, m: Spot, pastFt = 45): boolean {
  const dx = at.x - cam.x
  const dz = at.z - cam.z
  const d = Math.hypot(dx, dz) || 1
  const along = ((m.x - cam.x) * dx + (m.z - cam.z) * dz) / d
  const off = Math.abs((m.x - cam.x) * dz - (m.z - cam.z) * dx) / d
  return along > 0 && along < d + pastFt && off < along * NEAR_LENS.half + 1
}

/** How far round the subject the lens may walk from where the shot wants it (rad), nearest first. */
const OFFSETS: readonly number[] = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1]
const AHEAD_S: readonly number[] = [0, 0.4, 0.9, 1.6]
/** The moments ahead (s) `Mover.later` is given for: as long as a close shot at a whistle lasts. */
export const LATER_S: readonly number[] = [0.4, 0.8, 1.2, 1.6, 2, 2.4]
/** Where a man who is on his way to `to` at `v` ft/s is at each of LATER_S (he takes half a second to get going). */
export function onHisWay(from: Spot, to: Spot, v: number): Spot[] {
  const d = Math.hypot(to.x - from.x, to.z - from.z)
  return LATER_S.map((s) => {
    const k = d < 0.01 ? 1 : Math.min(1, (v * Math.max(0, s - 0.25)) / d)
    return { x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k }
  })
}
/** Where a man is `s` from now: off the tape, else on as he is going. */
export function whereIn(m: Mover, s: number): Spot {
  if (m.later && s > 0) {
    let k = 0
    LATER_S.forEach((q, i) => { if (Math.abs(q - s) < Math.abs(LATER_S[k] - s)) k = i })
    const at = m.later[k]
    if (at) return at
  }
  return { x: m.x + (m.vx ?? 0) * s, z: m.z + (m.vz ?? 0) * s }
}
/** An operator walking round: no whip, no snap. */
const WALK: AxisLimits = { vmax: 0.75, amax: 1.6, jmax: 9, hl: 0.35 }

/**
 * The lens's place round a man: opens on the clearest side, holds it, and walks to a clearer one only when somebody is
 * (or is about to be) in the way. `step` may be asked more than once for the same moment.
 */
export class ClearLine {
  private off: Axis = axisAt(0)
  private want = 0
  private last: number | null = null

  /**
   * @param base the bearing from the subject to the lens the shot asks for (atan2(x, z))
   * @param ok may the lens stand here (over ice, on the right side of the line)?
   * @returns the bearing to use
   */
  step(t: number, at: Mover, base: number, dist: number, men: readonly Mover[], ok: (cam: Spot) => boolean, limits: { hold?: boolean } = {}): number {
    if (this.last !== null && t === this.last) return base + this.off.pos
    const camAt = (off: number, s: number): Spot => {
      const { x, z } = whereIn(at, s)
      return { x: x + Math.sin(base + off) * dist, z: z + Math.cos(base + off) * dist }
    }
    const opening = this.last === null || t < this.last || t - this.last > 0.6
    const cost = (off: number): number => {
      if (!ok(camAt(off, 0))) return Infinity
      let c = 0
      // (known, a man crossing at the end of the shot counts nearly as much as one there now; guessed, less and less)
      const known = at.later !== undefined
      for (const s of known ? [0, ...LATER_S] : AHEAD_S) {
        const [cam, him, them] = [camAt(off, s), whereIn(at, s), men.map((m) => whereIn(m, s))]
        c += Math.max(inTheWay(cam, him, them, at.withFt), nearLens(cam, him, them, at.withFt)) * (s === 0 ? 1.4 : known ? 0.7 : 1 / (1 + s))
      }
      if (men.some((m) => m.aside && behindHim(camAt(off, 2), whereIn(at, 2), whereIn(m, 2)))) c += opening ? BEHIND_COST.open : BEHIND_COST.later
      return c
    }
    const best = (from: number): number => {
      let k = from
      let low = Infinity
      for (const o of OFFSETS) {
        const c = cost(o) + 0.25 * Math.abs(o) + 0.35 * Math.abs(o - from)
        if (c < low) { low = c; k = o }
      }
      return k
    }
    const dt = this.last === null ? null : t - this.last
    this.last = t
    if (dt === null || dt < 0 || dt > 0.6) {
      this.want = best(0)
      this.off = axisAt(this.want)
    } else {
      if (!limits.hold && cost(this.want) > 0.5) this.want = best(this.want)
      this.off = axisStep(this.off, this.want, dt, WALK)
    }
    return base + this.off.pos
  }

  reset(): void {
    this.last = null
  }
}
