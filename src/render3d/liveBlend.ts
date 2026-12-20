/** Smooth abrupt changes of the solved pose before fitting the shaft to the palms. */
import { Quaternion, Vector3, type Bone } from 'three'

const joints = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R',
  'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L',
  'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R',
  'stick', 'stick_blade',
] as const

/** A recursive smoothstep. Each step takes its share of the remaining distance,
 * so an interrupted transition starts at the visible pose, without a rewind. */
export function transitionShare(age: number, dt: number, span: number): number {
  if (age + dt >= span) return 1
  const a = age / span, b = (age + dt) / span
  return 1 - ((1 - b) ** 2 * (1 + 2 * b)) / ((1 - a) ** 2 * (1 + 2 * a))
}

export class LiveBlend {
  private readonly rotations = joints.map(() => new Quaternion())
  private readonly hips = new Vector3()
  private readonly shaft = new Vector3()
  private action = false
  private readonly lag = joints.map(() => new Quaternion())
  private readonly lagHip = new Vector3()
  private settling = 0
  private armTime = 0
  private bodyAge = 1
  private age = 1
  private span = 0
  private last = -1
  private mode = ''
  private who = ''
  private grip = ''

  step(bones: Record<string, Bone>, who: string, mode: string, grip: string, now: number, dt: number, action = false): void {
    const hip = bones.hips!.position
    const stick = bones.stick?.position
    const continuous = this.last >= 0 && dt > 0 && who === this.who && now > this.last && now - this.last <= dt + 0.001
    if (!continuous) {
      this.bodyAge = this.age = 1
    } else if (mode !== this.mode || grip !== this.grip || action !== this.action) {
      if (mode !== this.mode) this.bodyAge = 0
      this.span = mode !== this.mode ? 0.22 : grip === 'free' || this.grip === 'free' ? 0.15 : 0.105
      this.age = 0
    }
    // Two low-pass stages ease both edges of the transition. Fade the
    // residual out as the live clip takes over, including interrupted holds.
    if (!continuous) this.settling = 0
    else if (action || this.action || this.mode !== mode || hip.distanceToSquared(this.hips) > 0.16) this.settling = 0.32
    else this.settling = Math.max(0, this.settling - dt)
    // A reach can flip the arm solve after the grip label has already changed.
    // Limit that jump on both arms together without delaying ordinary strides.
    if (!continuous) this.armTime = 0
    else if (this.armTime <= 0 && joints.some((name, i) => i >= 11 && i < 19 &&
      name.startsWith('upperarm') && bones[name] && Math.abs(bones[name]!.quaternion.dot(this.rotations[i]!)) < 0.92)) {
      this.armTime = 0.16
    } else this.armTime = Math.max(0, this.armTime - dt)
    const reach = Math.exp(-dt / 0.033) * Math.min(1, this.armTime / 0.09)
    this.action = action
    this.who = who
    this.mode = mode
    this.grip = grip
    this.last = now
    const k = transitionShare(this.age, dt, this.span)
    this.age += dt
    // Start gently even when the incoming clip is several feet away.
    const tau = 0.044 + 0.065 * Math.max(0, 1 - this.bodyAge / 0.045)
    // At low frame rates the source has already advanced a large part of a
    // stride. Keep the two-stage filter inside the remaining response time.
    const detail = Math.min(1, 1 / (60 * dt))
    const damp = detail * Math.exp(-dt / tau) * Math.min(1, this.settling / 0.18)
    this.bodyAge += dt
    for (let i = 0; i < joints.length; i++) {
      const q = bones[joints[i]!]?.quaternion
      if (!q) continue
      const old = this.rotations[i]!
      // Keep the planted legs out of grip-only transitions.
      const lag = this.lag[i]!
      const w = i < 11 ? damp : Math.max((1 - k) * detail, damp * 0.8, reach)
      if (w > 0) {
        lag.slerp(q, 1 - w)
        q.copy(lag).slerp(old, w)
      } else lag.copy(q)
      old.copy(q)
    }
    this.lagHip.lerp(hip, 1 - damp)
    hip.copy(this.lagHip).lerp(this.hips, damp)
    if (stick && k < 1) {
      stick.lerp(this.shaft, 1 - k)
      bones.stick_blade?.position.copy(stick)
    }
    this.hips.copy(hip)
    if (stick) this.shaft.copy(stick)
  }
}
