/**
 * A trunk that goes on moving through a change of pose. When a new clip or stance takes over, the gap between where he is and
 * where the new pose wants him is let go on a critically damped spring that starts at the speed he already had, so nothing
 * jumps and nothing stops dead. (A low-pass filter switched on at the change does stop him dead: that was most of the head
 * jerks in jank-meter.mjs.) Once the gap is gone the pose is the clip's own, with no lag.
 */
import { Quaternion, Vector3 } from 'three'

/** Half of the gap is gone after this long (s). */
export const CARRY_HL = 0.12

const q0 = new Quaternion(), v0 = new Vector3(), v1 = new Vector3()

/** The turn from `b` to `a` as an axis times its angle (the short way round). */
function gapOf(a: Quaternion, b: Quaternion, out: Vector3): Vector3 {
  q0.copy(b).invert().premultiply(a)
  const s = q0.w < 0 ? -1 : 1
  const l = Math.hypot(q0.x, q0.y, q0.z)
  if (l < 1e-9) return out.set(0, 0, 0)
  const k = (2 * Math.atan2(l, q0.w * s) * s) / l
  return out.set(q0.x * k, q0.y * k, q0.z * k)
}
function turnBy(g: Vector3, q: Quaternion): void {
  const a = g.length()
  if (a > 1e-9) q.premultiply(q0.setFromAxisAngle(v1.copy(g).multiplyScalar(1 / a), a))
}

/** One spring step of a gap toward nothing. */
function letGo(x: Vector3, v: Vector3, dt: number, hl: number): void {
  const y = (2 * Math.LN2 * 1.21) / hl
  const e = Math.exp(-y * dt)
  // critically damped, exact: x(t) = (x + (v + y x) t) e^-yt
  v0.copy(v).addScaledVector(x, y)
  x.addScaledVector(v0, dt).multiplyScalar(e)
  v.addScaledVector(v0, -y * dt).multiplyScalar(e)
}

/** The carry-over of one turning joint, or (`at`) of the hips' place. */
export class CarryOver {
  private readonly gap = new Vector3()
  private readonly gapV = new Vector3()
  private readonly speed = new Vector3()
  private readonly wasQ = new Quaternion()
  private readonly wantQ = new Quaternion()
  private readonly was = new Vector3()
  private readonly want = new Vector3()
  /** 0 = nothing carried, 1 = the change was last frame (the new pose's own speed is not known yet), 2 = letting go. */
  private state = 0
  private fresh = true

  /** What was shown last. */
  get shownQ(): Quaternion { return this.wasQ }
  get shown(): Vector3 { return this.was }

  reset(): void { this.state = 0; this.fresh = true; this.speed.set(0, 0, 0) }

  /** `q` comes in as the pose wants it and leaves as it is shown. */
  turn(q: Quaternion, change: boolean, dt: number, hl = CARRY_HL): void {
    if (this.fresh) { this.fresh = false; this.wasQ.copy(q); this.wantQ.copy(q); return }
    const want = this.wantQ
    const wantV = gapOf(q, want, v1).clone().divideScalar(dt)
    want.copy(q)
    if (change) {
      const next = q.clone().copy(this.wasQ)
      turnBy(this.gap.copy(this.speed).multiplyScalar(dt), next)
      gapOf(next, q, this.gap)
      this.state = 1
    } else if (this.state) {
      if (this.state === 1) { this.gapV.copy(this.speed).sub(wantV); this.state = 2 }
      letGo(this.gap, this.gapV, dt, hl)
      if (this.gap.lengthSq() < 1e-8 && this.gapV.lengthSq() < 1e-6) this.state = 0
    }
    if (this.state) turnBy(this.gap, q)
    gapOf(q, this.wasQ, this.speed).divideScalar(dt)
    this.wasQ.copy(q)
  }

  at(p: Vector3, change: boolean, dt: number, hl = CARRY_HL): void {
    if (this.fresh) { this.fresh = false; this.was.copy(p); this.want.copy(p); return }
    v1.copy(p).sub(this.want).divideScalar(dt)
    this.want.copy(p)
    if (change) {
      this.gap.copy(this.was).addScaledVector(this.speed, dt).sub(p)
      this.state = 1
    } else if (this.state) {
      if (this.state === 1) { this.gapV.copy(this.speed).sub(v1); this.state = 2 }
      letGo(this.gap, this.gapV, dt, hl)
      if (this.gap.lengthSq() < 1e-8 && this.gapV.lengthSq() < 1e-6) this.state = 0
    }
    if (this.state) p.add(this.gap)
    this.speed.copy(p).sub(this.was).divideScalar(dt)
    this.was.copy(p)
  }
}
