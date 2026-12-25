/**
 * One owner for the body, pelvis to head and both legs (behind ?body=1; docs/handoff/body-owner.md).
 *
 * The skating core, the clips, a brace and a pass each bend the same joints, and each is right alone. Here the finished man is taken as what
 * they ask for, and settled once: the back shared over its joints and inside a person's range, no joint thrown round, the knees over the skates.
 * What is in range passes through as it is. The arms are solved after this, on a trunk nobody touches again.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { followStep, type Spring } from '../springs'
import { Eased } from './lastWord'
import { legTo } from './tieStance'

const RAD = Math.PI / 180
type Range = readonly [free: number, end: number]
const deg = (free: number, end: number): Range => [free * RAD, end * RAD]
/** The chest off the pelvis (rad): free up to the first, ever stiffer to the second. The same ranges as body-truth.mjs. */
export const TRUNK_LIM = { turn: deg(38, 52), bend: deg(60, 80), arch: deg(22, 38), side: deg(30, 42) } as const
/** The head off the chest. */
export const NECK_LIM = { turn: deg(60, 80), bend: deg(35, 50), arch: deg(40, 58), side: deg(25, 38) } as const
/** The knee off the way its skate points; the skate off the way his pelvis faces (out, in); a boot in the air off its shin. */
export const LEG_WORD = { knee: deg(22, 38), skateOut: deg(62, 95), skateIn: deg(38, 62), ankle: { turn: deg(12, 22), bend: deg(22, 38), arch: deg(18, 28), side: deg(12, 22) } } as const
export const BODY_WORD = {
  /** The low back's share of the whole bend: it hardly turns, the ribs do. */
  low: { turn: 0.34, pitch: 0.6, side: 0.55 },
  /** How hard a joint may be thrown (rad/s²), how fast it may turn (rad/s), and how soon what that leaves over is gone (s). */
  pelvis: [60, 7], trunk: [70, 6.5], neck: [90, 8], letGo: 0.09,
  /** The hips as a weight (ft/s²), and how far they may come down for a leg that falls short (ft). */
  hips: 70, short: 0.3,
  /** What his back refuses of a turn, his pelvis takes this much of (skates and travel come first, so not much). */
  pelvisGives: 0.3,
} as const

/** As it is up to `free`, then ever less of it, never past `end`. */
export function soft(x: number, free: number, end: number): number {
  const a = Math.abs(x)
  return a <= free ? x : Math.sign(x) * (free + (end - free) * (1 - Math.exp(-(a - free) / (end - free))))
}

const V = (): THREE.Vector3 => new THREE.Vector3()
const Q = (): THREE.Quaternion => new THREE.Quaternion()
type Side = 'L' | 'R'
const SIDES = ['L', 'R'] as const
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const UP = new THREE.Vector3(0, 1, 0)

/** A bend of a joint: turn about its own length, pitch (forward +) and side (rad). */
export interface Bend { turn: number; pitch: number; side: number }
const _t = Q(), _s = Q(), _ax = V()
export function bendOf(q: THREE.Quaternion): Bend {
  const n = Math.hypot(q.y, q.w)
  if (n < 1e-6) return { turn: 0, pitch: Math.PI * q.x, side: Math.PI * q.z }
  const sign = q.w < 0 ? -1 : 1
  _t.set(0, (q.y / n) * sign, 0, (q.w / n) * sign)
  _s.copy(q).multiply(_t.clone().invert())
  if (_s.w < 0) _s.set(-_s.x, -_s.y, -_s.z, -_s.w)
  const sn = Math.hypot(_s.x, _s.z), a = 2 * Math.atan2(sn, _s.w), k = sn > 1e-7 ? a / sn : 2
  return { turn: 2 * Math.atan2(_t.y, _t.w), pitch: _s.x * k, side: _s.z * k }
}
export function bent(b: Bend, out = Q()): THREE.Quaternion {
  const a = Math.hypot(b.pitch, b.side)
  if (a > 1e-7) out.setFromAxisAngle(_ax.set(b.pitch / a, 0, b.side / a), a)
  else out.identity()
  return out.multiply(_t.setFromAxisAngle(UP, b.turn))
}
/** A bend brought into range. Turn, fold and side share one range: a man turned right round cannot fold right down too, and each gives by its part. */
export function inRange(b: Bend, lim: { turn: Range; bend: Range; arch: Range; side: Range }): Bend {
  const p = b.pitch < 0 ? lim.arch : lim.bend
  const n = Math.hypot(b.turn / lim.turn[1], b.pitch / p[1], b.side / lim.side[1])
  if (n < 1e-6) return b
  // (where it starts to give: each part's own comfortable share of its end, by how much of the bend that part is)
  const free = ((b.turn / lim.turn[1] / n) ** 2 * lim.turn[0]) / lim.turn[1] + ((b.pitch / p[1] / n) ** 2 * p[0]) / p[1] + ((b.side / lim.side[1] / n) ** 2 * lim.side[0]) / lim.side[1]
  const k = soft(n, free, 1) / n
  return { turn: b.turn * k, pitch: b.pitch * k, side: b.side * k }
}

/** A joint that is neither thrown nor spun: what the frame asks beyond that is carried on top and let go. */
class Turned {
  readonly at = Q()
  private readonly v = V()
  private readonly off = Q()
  private age = -1
  reset(): void { this.age = -1 }
  watch(at: THREE.Quaternion, dt: number): void {
    if (this.age >= 0 && dt > 0) between(this.at, at, this.v).divideScalar(dt)
    else this.v.setScalar(0)
    this.at.copy(at); this.off.identity(); this.age = 1
  }
  step(goal: THREE.Quaternion, dt: number, most: number, fastest: number, letGo: number): THREE.Quaternion {
    if (this.age < 0 || dt <= 0) { if (this.age < 0) { this.at.copy(goal); this.v.setScalar(0); this.off.identity(); this.age = 0 } return this.at }
    this.off.slerp(ID, 1 - Math.exp((-Math.LN2 * dt) / letGo))
    const next = Q().copy(this.off).multiply(goal), v = between(this.at, next, V()).divideScalar(dt)
    let held = false
    // (his first frame has no speed to compare with)
    if (this.age > 0) {
      const dv = v.clone().sub(this.v), cap = most * dt
      if (dv.length() > cap) { v.copy(this.v).add(dv.setLength(cap)); held = true }
    }
    if (v.length() > fastest) { v.setLength(fastest); held = true }
    if (held) {
      const a = v.length() * dt
      next.copy(this.at)
      if (a > 1e-9) next.premultiply(_s.setFromAxisAngle(_ax.copy(v).normalize(), a))
      this.off.copy(next).multiply(goal.clone().invert())
    }
    this.v.copy(v)
    this.age = 1
    return this.at.copy(next).normalize()
  }
}
const ID = Q()
/** The turn that takes `a` to `b`, as an axis times its angle (the parent's axes). */
function between(a: THREE.Quaternion, b: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
  const q = _t.copy(b).multiply(_s.copy(a).invert())
  const w = q.w < 0 ? -1 : 1, n = Math.hypot(q.x, q.y, q.z)
  return n < 1e-9 ? out.setScalar(0) : out.set(q.x, q.y, q.z).multiplyScalar((w * 2 * Math.atan2(n, q.w * w)) / n)
}

interface Man { who: string; pelvis: Turned; trunk: Turned; neck: Turned; hips: Eased; knee: Record<Side, Spring>; give: Spring }
/** What the arms would like of his back (rad), and what he was not given of the turn and the fold asked for. */
export interface Reach { turn: number; lean: number }
export interface Refused { turn: number; lean: number }

export class BodyWord {
  private readonly men = new WeakMap<AthleteRig, Man>()
  drop(rig: AthleteRig): void { this.men.delete(rig) }

  /** Runs once, on the finished pose. `watch`: something else owns the whole man (a fall, a fight, getting up): only remember him. `quick` ≥ 1: a swing is on. */
  step(rig: AthleteRig, who: string, dt: number, watch = false, quick = 1, reach: Reach | null = null): Refused {
    const B = rig.bones, root = rig.root, none = { turn: 0, lean: 0 }
    root.updateMatrixWorld(true)
    const inv = root.getWorldQuaternion(Q()).invert()
    const turnOf = (n: 'hips' | 'chest' | 'head'): THREE.Quaternion => inv.clone().multiply(B[n].getWorldQuaternion(Q()))
    let m = this.men.get(rig)
    if (!m || m.who !== who) this.men.set(rig, (m = { who, pelvis: new Turned(), trunk: new Turned(), neck: new Turned(), hips: new Eased(), knee: { L: [0, 0], R: [0, 0] }, give: [0, 0] }))
    const P0 = turnOf('hips'), C0 = turnOf('chest'), H0 = turnOf('head')
    if (watch) {
      m.pelvis.watch(P0, dt); m.trunk.watch(P0.clone().invert().multiply(C0), dt); m.neck.watch(C0.clone().invert().multiply(H0), dt)
      m.hips.watch(B.hips.position, dt)
      m.knee = { L: [0, 0], R: [0, 0] }; m.give = [0, 0]
      return none
    }
    // his skates, before anything moves: they stay
    const feet = SIDES.map((h) => {
      const f = B[`foot_${h}`], q = f.getWorldQuaternion(Q()), at = V().setFromMatrixPosition(f.matrixWorld), low = at.y - root.position.y - rig.dims.skate
      return { h, at, q, toe: V().set(0, 0, 1).applyQuaternion(inv.clone().multiply(q)), air: THREE.MathUtils.smoothstep(low, 0.06, 0.25) }
    })

    // ── the pelvis: with skates on the ice pointing further off it than hips open, it comes round after them ──
    const face = V().set(0, 0, 1).applyQuaternion(P0), faces = Math.atan2(face.x, face.z)
    let round = 0
    for (const f of feet) {
      const off = wrap(Math.atan2(f.toe.x, f.toe.z) - faces) * (f.h === 'L' ? 1 : -1)
      const lim = off > 0 ? LEG_WORD.skateOut : LEG_WORD.skateIn
      round += (off - soft(off, lim[0], lim[1])) * (f.h === 'L' ? 1 : -1) * (1 - f.air) * 0.6
    }
    if (reach) C0.premultiply(_s.setFromAxisAngle(UP, reach.turn)).multiply(_t.setFromAxisAngle(_ax.set(1, 0, 0), reach.lean))
    const P = Q().setFromAxisAngle(UP, round).multiply(P0)

    // ── the back: in range, and what it cannot turn the pelvis takes a little of ──
    const want = bendOf(P.clone().invert().multiply(C0))
    const may = inRange(want, TRUNK_LIM)
    const over = THREE.MathUtils.clamp(want.turn - may.turn, -0.8, 0.8) * BODY_WORD.pelvisGives
    P.premultiply(_s.setFromAxisAngle(UP, over))
    const pelvis = m.pelvis.step(P, dt, BODY_WORD.pelvis[0] * quick, BODY_WORD.pelvis[1] * quick, BODY_WORD.letGo).clone()
    // (against the pelvis as it is drawn: one that comes round slower than it was asked keeps the chest with it)
    const asked = inRange(bendOf(pelvis.clone().invert().multiply(C0)), TRUNK_LIM)
    const trunk = m.trunk.step(bent(asked), dt, BODY_WORD.trunk[0] * quick, BODY_WORD.trunk[1] * quick, BODY_WORD.letGo).clone()
    const b = bendOf(trunk), low = BODY_WORD.low
    const spine = bent({ turn: b.turn * low.turn, pitch: b.pitch * low.pitch, side: b.side * low.side })
    const chest = pelvis.clone().multiply(trunk)
    // ── the head stays on what it looks at, as far as a neck goes ──
    const neck = m.neck.step(bent(inRange(bendOf(chest.clone().invert().multiply(H0)), NECK_LIM)), dt, BODY_WORD.neck[0] * quick, BODY_WORD.neck[1] * quick, BODY_WORD.letGo).clone()
    const n = bendOf(neck), half = bent({ turn: n.turn / 2, pitch: n.pitch / 2, side: n.side / 2 })

    const above = B.hips.parent!.getWorldQuaternion(Q()).premultiply(inv).invert()
    B.hips.quaternion.copy(above.multiply(pelvis))
    B.spine.quaternion.copy(spine)
    B.chest.quaternion.copy(spine.clone().invert().multiply(trunk))
    B.neck.quaternion.copy(half)
    B.head.quaternion.copy(half.clone().invert().multiply(neck))
    if (dt > 0) B.hips.position.copy(m.hips.step(B.hips.position, dt, BODY_WORD.hips * quick, BODY_WORD.letGo))
    else m.hips.watch(B.hips.position, 0)
    B.hips.updateMatrixWorld(true)

    // ── the legs: hips down to a skate on the ice that is too far off, by degrees; then each knee over its skate ──
    const most = 0.985 * (rig.dims.thigh + rig.dims.shin)
    let short = 0
    for (const f of feet) {
      const j = V().setFromMatrixPosition(B[`thigh_${f.h}`].matrixWorld).sub(f.at), flat = Math.min(most * 0.98, Math.hypot(j.x, j.z))
      short = Math.max(short, (j.y - Math.sqrt(most * most - flat * flat)) * (1 - f.air))
    }
    if (dt > 0) followStep(m.give, Math.min(BODY_WORD.short, Math.max(0, short)), 0.03, dt, 60)
    B.hips.position.y -= Math.max(0, m.give[0])
    B.hips.updateMatrixWorld(true)
    for (const f of feet) this.leg(rig, f, m.knee[f.h], dt)
    root.updateMatrixWorld(true)
    return { turn: want.turn - b.turn, lean: want.pitch - b.pitch }
  }

  private leg(rig: AthleteRig, f: { h: Side; at: THREE.Vector3; q: THREE.Quaternion; air: number }, turned: Spring, dt: number): void {
    const B = rig.bones, hip = V().setFromMatrixPosition(B[`thigh_${f.h}`].matrixWorld)
    // which way his knee points off the line from hip to ankle, and which way the skate does, both seen along that line
    const line = f.at.clone().sub(hip).normalize()
    const knee = V().setFromMatrixPosition(B[`shin_${f.h}`].matrixWorld).sub(hip)
    knee.addScaledVector(line, -knee.dot(line))
    const toe = V().set(0, 0, 1).applyQuaternion(f.q)
    toe.addScaledVector(line, -toe.dot(line))
    let by = 0
    // (a leg that is all but straight, or a skate held along the line of it, says nothing: by degrees, so nothing jumps there)
    const sure = THREE.MathUtils.smoothstep(knee.length(), 0.08, 0.3) * THREE.MathUtils.smoothstep(toe.length(), 0.3, 0.6)
    if (sure > 0) {
      const off = Math.atan2(V().crossVectors(toe, knee).dot(line), toe.dot(knee))
      by = (soft(off, LEG_WORD.knee[0], LEG_WORD.knee[1]) - off) * sure
    }
    if (dt > 0) followStep(turned, by, 0.04, dt, 60)
    else { turned[0] = by; turned[1] = 0 }
    const hint = knee.lengthSq() > 1e-4 ? knee.applyAxisAngle(line, turned[0]).normalize() : undefined
    legTo(rig, f.h, f.at.clone(), f.q, hint)
    if (f.air <= 0) return
    // a boot in the air hangs off its shin; on the ice the ice has it
    const foot = B[`foot_${f.h}`]
    const held = inRange(bendOf(foot.quaternion), LEG_WORD.ankle)
    foot.quaternion.slerp(bent(held), f.air)
    foot.updateMatrixWorld(true)
  }
}
