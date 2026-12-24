/**
 * A clear line to the man (or the puck) a close shot is about: who stands between the lens and him, which side to
 * stand on so nobody does, and a slow walk round him when somebody comes into the way during the shot.
 * Pure (no THREE); world feet, seconds.
 */
import { axisAt, axisStep, type Axis, type AxisLimits } from './limits'

export interface Spot { x: number; z: number }
export interface Mover extends Spot { vx?: number; vz?: number }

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

/** How far round the subject the lens may walk from where the shot wants it (rad), nearest first. */
const OFFSETS: readonly number[] = [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1]
const AHEAD_S: readonly number[] = [0, 0.4, 0.9, 1.6]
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
      const x = at.x + (at.vx ?? 0) * s
      const z = at.z + (at.vz ?? 0) * s
      return { x: x + Math.sin(base + off) * dist, z: z + Math.cos(base + off) * dist }
    }
    const cost = (off: number): number => {
      if (!ok(camAt(off, 0))) return Infinity
      let c = 0
      for (const s of AHEAD_S) {
        const there = men.map((m) => ({ x: m.x + (m.vx ?? 0) * s, z: m.z + (m.vz ?? 0) * s }))
        c += inTheWay(camAt(off, s), { x: at.x + (at.vx ?? 0) * s, z: at.z + (at.vz ?? 0) * s }, there) * (s === 0 ? 1.4 : 1 / (1 + s))
      }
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
