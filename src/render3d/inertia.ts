/**
 * Inertialization (docs/3D-ANIM-HANDOFF.md "Animation smoothness", phase 2 step 1): a clip, a grip or a base hold
 * switches IN ONE FRAME, and the pose carries what it was doing at the switch as an offset that dies away on a
 * critically damped spring, instead of the two poses being cross-faded.
 *
 * Why: the cross-fades popped. A clip started part-way in (choreo lines its contact frame up with the event:
 * `faceoff_draw` at its contact, a pass `late`) skipped its own fade-in (the envelope ran on clip time), and a
 * fade over a fast clip throws the hand from the hold's velocity to the clip's in a frame or two. Measured by the
 * jank meter: `+pass` 13-14 cm pops, `+faceoff_draw` 33 cm, grip into carry up to 45 cm.
 *
 * How (D. Bollo, "Inertialization", GDC 2018; the spring maths after D. Holden's Spring-It-On, MIT,
 * https://github.com/orangeduck/Spring-It-On - ported from the article's formulas, no code copied): per bone,
 * at the switch the offset is (last frame's OUTPUT) relative to (this frame's new INPUT), with the output's
 * angular velocity less the input's as its velocity; every frame the offset decays exactly (no dt dependence:
 * `decaySpring`) and the output is offset x input. The input pipeline (clips, IK, grips, physics) is untouched:
 * this runs after all of it, on the final local rotations (and the hips' and stick's positions).
 *
 * The switch itself is told by the renderer (`step(..., signature)`: a change of the clips playing, the grip
 * state, the mode, or the net-front tie), never guessed from the motion.
 */

import * as THREE from 'three'

export const INERTIA = {
  /** Half-life of the offset (s): ~95% gone in 4.3 half-lives (0.15-0.25 s, the plan's window). */
  halflife: 0.12,
  /** Offsets larger than this (rad) are clamped: a switch that far is a different body (a fall), not a hand-off. */
  maxAngle: 1.6,
  maxPos: 2,
  /** Carried velocity cap (rad/s for rotations, ft/s for positions). */
  maxVel: 6,
  /**
   * Bones left out: the legs and the hips (their own cross-fades are kept). Inertializing them too was measured
   * worse (feet popped 60-84 cm when a start or a stop ended): what the skates do after the pose (skateHeading,
   * the contact IK) is not part of what is carried.
   */
  skip: new Set<string>(),
}

/** Exact decay of a critically damped spring toward 0 (x, v per axis; halflife s). Mutates x and v. */
export function decaySpring(x: number[], v: number[], halflife: number, dt: number): void {
  const y = (4 * Math.LN2) / Math.max(1e-5, halflife) / 2
  const e = Math.exp(-y * dt)
  for (let i = 0; i < x.length; i++) {
    const j1 = v[i]! + x[i]! * y
    x[i] = e * (x[i]! + j1 * dt)
    v[i] = e * (v[i]! - j1 * y * dt)
  }
}

/** Quaternion -> scaled angle-axis (rotation vector, rad), shortest way. */
export function quatToVec(q: THREE.Quaternion, out: number[], o = 0): void {
  let { x, y, z, w } = q
  if (w < 0) { x = -x; y = -y; z = -z; w = -w }
  const s = Math.hypot(x, y, z)
  const a = 2 * Math.atan2(s, w)
  const k = s > 1e-9 ? a / s : 2
  out[o] = x * k
  out[o + 1] = y * k
  out[o + 2] = z * k
}

export function vecToQuat(v: number[], o: number, out: THREE.Quaternion): THREE.Quaternion {
  const a = Math.hypot(v[o]!, v[o + 1]!, v[o + 2]!)
  if (a < 1e-9) return out.set(v[o]! / 2, v[o + 1]! / 2, v[o + 2]! / 2, 1).normalize()
  const s = Math.sin(a / 2) / a
  return out.set(v[o]! * s, v[o + 1]! * s, v[o + 2]! * s, Math.cos(a / 2))
}

interface RigInertia {
  sig: string
  /** Last frame's input and output rotations (4 per bone) and positions (3 per positional bone), and the one before. */
  inQ: Float32Array
  outQ: Float32Array
  inQ1: Float32Array
  outQ1: Float32Array
  inP: Float32Array
  outP: Float32Array
  inP1: Float32Array
  outP1: Float32Array
  /** Offset (rotation vector per bone; position per positional bone) and its velocity. */
  ox: number[]
  ov: number[]
  px: number[]
  pv: number[]
  handoff?: number
  frames: number
  active: number
  /** Who the rig was drawing and when it was last stepped (wall s): a new man or a gap starts over. */
  who: string
  last: number
}

const _a = new THREE.Quaternion()
const _b = new THREE.Quaternion()
const _c = new THREE.Quaternion()
const _w0 = [0, 0, 0]
const _w1 = [0, 0, 0]

/** Angular velocity (rad/s, rotation vector) from rotation q0 to q1 over dt. */
function angVel(q0: THREE.Quaternion, q1: THREE.Quaternion, dt: number, out: number[]): void {
  _c.copy(q0).invert().premultiply(q1) // q1 * q0^-1
  quatToVec(_c, out)
  out[0]! /= dt
  out[1]! /= dt
  out[2]! /= dt
}

type Bones = Record<string, THREE.Bone>

export class Inertializer {
  private readonly rigs = new WeakMap<object, RigInertia>()
  constructor(readonly bones: readonly string[], readonly posBones: readonly string[]) {}

  /** Forget a rig (a seek, a rig handed to another player, hidden). */
  reset(rig: object): void {
    this.rigs.delete(rig)
  }

  /** Is an offset still decaying on this rig? (for tests / probes) */
  activeOn(rig: object): boolean {
    return (this.rigs.get(rig)?.active ?? 0) > 0
  }

  /**
   * After the rig is fully posed this frame: read the input pose, start a transition when `sig` changed, apply
   * the decaying offset. `dt` <= 0 (a seek / a paused frame) resets.
   */
  step(rig: object, B: Bones, sig: string, dt: number, who = '', now = 0, capture = false): void {
    const nb = this.bones.length, np = this.posBones.length
    let st = this.rigs.get(rig)
    if (!st || !(dt > 0) || st.who !== who || now - st.last > 0.25 || now < st.last) {
      st = {
        sig, inQ: new Float32Array(nb * 4), outQ: new Float32Array(nb * 4), inQ1: new Float32Array(nb * 4), outQ1: new Float32Array(nb * 4),
        inP: new Float32Array(np * 3), outP: new Float32Array(np * 3), inP1: new Float32Array(np * 3), outP1: new Float32Array(np * 3),
        ox: new Array(nb * 3).fill(0), ov: new Array(nb * 3).fill(0), px: new Array(np * 3).fill(0), pv: new Array(np * 3).fill(0), frames: 0, active: 0, who, last: now,
      }
      this.rigs.set(rig, st)
      this.record(st, B, true)
      return
    }
    st.last = now
    const h = INERTIA.halflife
    if (sig !== st.sig && st.frames >= 1) {
      // the switch: offset = last output relative to this input; velocity = output's - input's (the input's
      // velocity read from its own last two frames, before the switch: the new source's is not known yet)
      for (let i = 0; i < nb; i++) {
        const b = B[this.bones[i]!]
        if (!b || INERTIA.skip.has(this.bones[i]!)) { st.ox[i * 3] = st.ox[i * 3 + 1] = st.ox[i * 3 + 2] = 0; st.ov[i * 3] = st.ov[i * 3 + 1] = st.ov[i * 3 + 2] = 0; continue }
        _a.fromArray(st.outQ, i * 4)
        _b.copy(b.quaternion)
        _c.copy(_b).invert().premultiply(_a) // out * in^-1
        quatToVec(_c, st.ox, i * 3)
        const ang = Math.hypot(st.ox[i * 3]!, st.ox[i * 3 + 1]!, st.ox[i * 3 + 2]!)
        if (!capture && ang > INERTIA.maxAngle) for (let k = 0; k < 3; k++) st.ox[i * 3 + k] = (st.ox[i * 3 + k]! * INERTIA.maxAngle) / ang
        angVel(_a.fromArray(st.outQ1, i * 4), _b.fromArray(st.outQ, i * 4), dt, _w0)
        angVel(_a.fromArray(st.inQ1, i * 4), _b.fromArray(st.inQ, i * 4), dt, _w1)
        for (let k = 0; k < 3; k++) st.ov[i * 3 + k] = _w0[k]! - _w1[k]!
        // (the input's velocity across an earlier switch is a jump, not a motion: never carry more than maxVel)
        const vm = Math.hypot(st.ov[i * 3]!, st.ov[i * 3 + 1]!, st.ov[i * 3 + 2]!)
        if (vm > INERTIA.maxVel) for (let k = 0; k < 3; k++) st.ov[i * 3 + k] = (st.ov[i * 3 + k]! * INERTIA.maxVel) / vm
      }
      for (let i = 0; i < np; i++) {
        const b = B[this.posBones[i]!]
        if (!b || INERTIA.skip.has(this.posBones[i]!)) { st.px[i * 3] = st.px[i * 3 + 1] = st.px[i * 3 + 2] = 0; st.pv[i * 3] = st.pv[i * 3 + 1] = st.pv[i * 3 + 2] = 0; continue }
        const p = b.position
        const off = [st.outP[i * 3]! - p.x, st.outP[i * 3 + 1]! - p.y, st.outP[i * 3 + 2]! - p.z]
        const l = Math.hypot(off[0]!, off[1]!, off[2]!)
        const s = !capture && l > INERTIA.maxPos ? INERTIA.maxPos / l : 1
        for (let k = 0; k < 3; k++) {
          st.px[i * 3 + k] = off[k]! * s
          st.pv[i * 3 + k] = Math.max(-INERTIA.maxVel, Math.min(INERTIA.maxVel, (st.outP[i * 3 + k]! - st.outP1[i * 3 + k]! - (st.inP[i * 3 + k]! - st.inP1[i * 3 + k]!)) / dt))
        }
      }
      st.active = 1
      st.handoff = capture ? 0.12 : 0
    } else if (st.active) {
      // A new take's first actual velocity is available one frame after the switch.
      // Cancel its abrupt onset in the decaying offset, tapering to full cadence.
      if (st.handoff && capture) {
        const weight = st.handoff / 0.12
        for (let i = 0; i < nb; i++) {
          const b = B[this.bones[i]!]
          if (!b) continue
          _a.fromArray(st.inQ, i * 4).multiply(_b.copy(b.quaternion).invert())
          _a.slerp(_b.identity(), 1 - weight)
          quatToVec(vecToQuat(st.ox, i * 3, _c).multiply(_a), st.ox, i * 3)
        }
        for (let i = 0; i < np; i++) {
          const p = B[this.posBones[i]!]?.position
          if (!p) continue
          for (let k = 0; k < 3; k++) {
            const j = i * 3 + k
            st.px[j] = st.px[j]! + weight * (st.inP[j]! - p.getComponent(k))
          }
        }
        st.handoff = Math.max(0, st.handoff - dt)
      }
      decaySpring(st.ox, st.ov, h, dt)
      decaySpring(st.px, st.pv, h, dt)
    }
    st.sig = sig
    // shift the input history, then write the output
    st.inQ1.set(st.inQ)
    st.inP1.set(st.inP)
    for (let i = 0; i < nb; i++) { const b = B[this.bones[i]!]; if (b) b.quaternion.toArray(st.inQ, i * 4) }
    for (let i = 0; i < np; i++) { const b = B[this.posBones[i]!]; if (b) b.position.toArray(st.inP, i * 3) }
    if (st.active) {
      let left = 0
      for (let i = 0; i < nb; i++) {
        const b = B[this.bones[i]!]
        if (!b) continue
        left = Math.max(left, Math.abs(st.ox[i * 3]!) + Math.abs(st.ox[i * 3 + 1]!) + Math.abs(st.ox[i * 3 + 2]!))
        b.quaternion.premultiply(vecToQuat(st.ox, i * 3, _a)).normalize()
      }
      for (let i = 0; i < np; i++) {
        const b = B[this.posBones[i]!]
        if (!b) continue
        left = Math.max(left, Math.abs(st.px[i * 3]!) + Math.abs(st.px[i * 3 + 1]!) + Math.abs(st.px[i * 3 + 2]!))
        b.position.x += st.px[i * 3]!
        b.position.y += st.px[i * 3 + 1]!
        b.position.z += st.px[i * 3 + 2]!
      }
      if (left < 1e-4) st.active = 0
    }
    this.record(st, B, false)
  }

  private record(st: RigInertia, B: Bones, first: boolean): void {
    st.outQ1.set(st.outQ)
    st.outP1.set(st.outP)
    for (let i = 0; i < this.bones.length; i++) { const b = B[this.bones[i]!]; if (b) b.quaternion.toArray(st.outQ, i * 4) }
    for (let i = 0; i < this.posBones.length; i++) { const b = B[this.posBones[i]!]; if (b) b.position.toArray(st.outP, i * 3) }
    if (first) {
      st.inQ.set(st.outQ)
      st.inQ1.set(st.outQ)
      st.outQ1.set(st.outQ)
      st.inP.set(st.outP)
      st.inP1.set(st.outP)
      st.outP1.set(st.outP)
    }
    st.frames++
  }
}
