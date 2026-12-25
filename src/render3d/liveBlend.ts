/** Smooth abrupt changes of the solved pose before fitting the shaft to the palms. */
import { Quaternion, Vector3, type Bone } from 'three'
import { CarryOver } from './carryOver'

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

/** The trunk keeps its speed when the settling filter cuts in (`on` false = harness ?gentle=0). */
export const GENTLE = { on: true }

export class LiveBlend {
  /** Since the skating core has had him whole (s): the blend is on its way out. */
  out = 0
  private readonly rotations = joints.map(() => new Quaternion())
  private readonly prior = joints.map(() => new Quaternion())
  private readonly hips = new Vector3()
  private readonly shaft = new Vector3()
  private action = false
  private falling = false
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
  private lastDamp = 0
  private readonly trunk = [0, 1, 2, 3, 4].map(() => new CarryOver())
  private readonly place = new CarryOver()

  step(bones: Record<string, Bone>, who: string, mode: string, grip: string, now: number, dt: number, action = false, falling = false, load = 0, tied = false, reaching = false, impulse = false, loose: { low: 'L' | 'R'; k: number } | null = null): void {
    const hip = bones.hips!.position
    const stick = bones.stick?.position
    const continuous = this.last >= 0 && dt > 0 && who === this.who && now > this.last && now - this.last <= dt + 0.001
    const release = continuous && !falling && !this.falling &&
      ((this.grip === 'carry' && grip === 'relaxed') || (mode !== this.mode && mode.startsWith('departing')))
    if (!continuous) {
      this.bodyAge = this.age = 1
    } else if (mode !== this.mode || grip !== this.grip || action !== this.action || falling !== this.falling) {
      if (mode !== this.mode || falling !== this.falling) this.bodyAge = 0
      this.span = falling ? 0.15 : mode !== this.mode ? 0.22 : grip === 'free' || this.grip === 'free' ? 0.17 : 0.14
      if (release) this.span += 0.015
      this.age = 0
    }
    if (falling && !this.falling && GENTLE.on && continuous) {
      // (a fall starts from the pose on screen)
      this.trunk.forEach((c, i) => this.rotations[i]!.copy(c.shownQ))
      this.hips.copy(this.place.shown)
    }
    const carry = GENTLE.on && !falling
    if (!continuous || falling) { this.place.reset(); for (const c of this.trunk) c.reset() }
    // Two low-pass stages ease both edges of the transition. Fade the
    // residual out as the live clip takes over, including interrupted holds.
    if (!continuous || falling) this.settling = 0
    else if (action || this.action || this.mode !== mode || hip.distanceToSquared(this.hips) > 0.16) this.settling = 0.32
    else this.settling = Math.max(0, this.settling - dt)
    // A reach can flip the arm solve after the grip label has already changed.
    // Limit that jump on both arms together without delaying ordinary strides.
    if (!continuous || falling) this.armTime = 0
    else if (this.armTime < 0.09 && joints.some((name, i) => i >= 11 && i < 19 &&
      (name.startsWith('upperarm') || name.startsWith('forearm')) && bones[name] && Math.abs(bones[name]!.quaternion.dot(this.rotations[i]!)) < 0.96)) {
      this.armTime = 0.22
    } else this.armTime = Math.max(0, this.armTime - dt)
    const reach = Math.exp(-dt / (grip === 'carry' ? 0.033 : 0.045)) * Math.min(1, this.armTime / 0.09)
    this.falling = falling
    this.action = action
    this.who = who
    this.mode = mode
    this.grip = grip
    this.last = now
    const k = transitionShare(this.age, dt, this.span)
    this.age += dt
    // Start gently even when the incoming clip is several feet away.
    const tau = (impulse ? 0.062 : 0.052) + 0.065 * Math.max(0, 1 - this.bodyAge / 0.045)
    // At low frame rates the source has already advanced a large part of a
    // stride. Keep the two-stage filter inside the remaining response time.
    const detail = Math.min(1, 1 / (30 * dt))
    // A knockdown takes over in one frame. Ease in once, then follow
    // the physics pose directly so the body stays on the ice.
    const damp = falling ? 1 - k : detail * Math.exp(-dt / tau) * Math.min(1, this.settling / 0.18)
    // The filter cutting in would stop his trunk dead for a frame: the speed it takes away is carried on top and let go (carryOver.ts).
    const cut = damp - this.lastDamp > 0.05
    this.lastDamp = damp
    this.bodyAge += dt
    // Carry a little of the previous leg swing through abrupt changes
    // of edge. Leave planted legs and physics poses under their own solve.
    const leg = continuous && !falling ? Math.exp(-dt / (tied ? 0.052 : 0.022)) * load : 0
    // On long frames the first sample of a catch can travel most of
    // the way to the puck. Ease that sample without restarting the grip.
    const catchWeight = continuous && reaching ? Math.max(0, 1 - 0.025 / dt) : 0
    // With the gloves closer together a small wrist twitch moves the
    // blade much farther. Keep some lag through the end of a reach.
    const swing = continuous && !falling ? Math.exp(-dt / 0.026) * load : 0
    // Let the limbs finish the last push as the bench pose takes over.
    // Keep the head and torso on the regular tracking response.
    const exit = continuous && !falling && mode.startsWith('departing') ? Math.exp(-dt / 0.07) : 0
    const turnLimit = 9 * dt
    const limitDot = Math.cos(turnLimit / 2)
    for (let i = 0; i < joints.length; i++) {
      const q = bones[joints[i]!]?.quaternion
      if (!q) continue
      const old = this.rotations[i]!
      // Keep the planted legs out of grip-only transitions.
      const lag = this.lag[i]!
      // An arm that hangs free of the stick (skaterHabits.ts) has no grip to blend: a restarted transition would stop it
      // dead in mid-swing.
      const own = loose && !falling && i >= 11 && i < 19 && joints[i]!.endsWith(loose.low) ? 1 - loose.k : 1
      const w = falling || i < 5 ? damp : i < 11 ? Math.max(leg, damp, exit) : Math.max(exit, (1 - k) * detail * own, damp * 0.85 * own, swing, reach * own, catchWeight)
      if (w > 0) {
        if (falling) lag.copy(q)
        else lag.slerp(q, 1 - w)
        q.copy(lag).slerp(old, w)
      } else lag.copy(q)
      // A pole flip can still reverse the shortest arc mid-blend. Bound
      // the final shoulder/elbow step before fitting the shaft to the palms.
      if (continuous && !falling && (i === 12 || i === 13 || i === 16 || i === 17) &&
        Math.abs(q.dot(old)) < limitDot) {
        q.slerp(old, 1 - turnLimit / q.angleTo(old))
      }
      if (i >= 11) {
        // Carry part of the incoming angular velocity into a release.
        // Both histories belong to this player and reset together on seeks.
        const prev = this.prior[i]!
        if (release && Math.abs(prev.dot(old)) > 0.98) {
          q.slerp(prev, -0.45 * detail)
          lag.slerp(q, 0.5)
        }
        prev.copy(continuous ? old : q)
      }
      old.copy(q)
      if (carry && i < 5) this.trunk[i]!.turn(q, cut, dt)
    }
    if (falling) this.lagHip.copy(hip)
    else this.lagHip.lerp(hip, 1 - damp)
    hip.copy(this.lagHip).lerp(this.hips, damp)
    if (stick && k < 1) {
      stick.lerp(this.shaft, 1 - k)
      bones.stick_blade?.position.copy(stick)
    }
    this.hips.copy(hip)
    if (carry) this.place.at(hip, cut, dt)
    if (stick) this.shaft.copy(stick)
  }
}
