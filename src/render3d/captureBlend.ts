/**
 * One captured take handing over to the next (?mc=1). The whole man is carried as one: every joint, the hips and the
 * stick leave the old take at the speed they had and arrive in the new one over the same beat.
 *
 * The offset from the new take dies away on a fifth-order curve with no corner at either end (D. Bollo,
 * "Inertialization", GDC 2018, from the published formula). inertia.ts uses a spring, which starts at full pull: fine
 * for a hand that moves a few inches, a visible kick for a skate that has two feet to go.
 *
 * The arms are carried by where the GLOVES are, not joint by joint: two takes hold the same stick with the shoulder and
 * the elbow turned quite differently, and easing each joint's own turn threw both gloves up past his helmet on the way.
 */
import * as THREE from 'three'
import { quatToVec, vecToQuat } from './inertia'
import { solveTwoBone } from './pose'
import { hinge, keepHinge } from './capturePose'

export const CAPTURE_BLEND = { takeS: 0.48, /** Into and out of a shot, a pass, a hit: the action cannot wait. */ actionS: 0.3 }

type Bones = Record<string, THREE.Bone>
const SIDES = ['L', 'R'] as const
/** One arm in the rig's root frame. */
interface Arm { w: THREE.Vector3; e: THREE.Vector3; h: THREE.Quaternion; u: THREE.Quaternion; f: THREE.Quaternion }
const newArm = (): Arm => ({ w: new THREE.Vector3(), e: new THREE.Vector3(), h: new THREE.Quaternion(), u: new THREE.Quaternion(), f: new THREE.Quaternion() })
const copyArm = (a: Arm, b: Arm) => { a.w.copy(b.w); a.e.copy(b.e); a.h.copy(b.h); a.u.copy(b.u); a.f.copy(b.f) }
/** Offsets of one arm: wrist, elbow and glove (3 each), the two sleeves' twist. */
const ARM_N = 11
interface State {
  arms: { in0: Arm[]; out0: Arm[]; out1: Arm[]; x: Float64Array; v: Float64Array }
  sig: string
  who: string
  last: number
  frames: number
  /** Seconds into the hand-off; < 0 = none. */
  age: number
  span: number
  /** The new take's own speed is known one frame in: until then only the old pose's is. */
  fresh: boolean
  in0: Float64Array
  out0: Float64Array
  out1: Float64Array
  x0: Float64Array
  v0: Float64Array
}

/** Offset after `t` s of `T`, from x0 moving at v0, to rest at 0 (no overshoot). */
export function handOff(x0: number, v0: number, T: number, t: number): number {
  if (x0 < 0) return -handOff(-x0, -v0, T, t)
  if (v0 < 0 && x0 > 0) T = Math.min(T, (-5 * x0) / v0)
  if (t >= T || T <= 0) return 0
  const T2 = T * T
  const a0 = Math.max(0, (-8 * v0 * T - 20 * x0) / T2)
  const A = -(a0 * T2 + 6 * v0 * T + 12 * x0) / (2 * T2 * T2 * T)
  const B = (3 * a0 * T2 + 16 * v0 * T + 30 * x0) / (2 * T2 * T2)
  const C = -(3 * a0 * T2 + 12 * v0 * T + 20 * x0) / (2 * T2 * T)
  return ((((A * t + B) * t + C) * t + a0 / 2) * t + v0) * t + x0
}

const _a = new THREE.Quaternion()
const _b = new THREE.Quaternion()
const _rq = new THREE.Quaternion()
const _h = new THREE.Quaternion()
const _u = new THREE.Quaternion()
const _f = new THREE.Quaternion()
const _m = new THREE.Matrix4()
const _w = new THREE.Vector3()
const _e = new THREE.Vector3()
const _sh = new THREE.Vector3()
const _d = new THREE.Vector3()
const _l = new THREE.Vector3()
/** A glove never carries more than this (ft/s, relative to him). */
const lim = (x: number): number => Math.max(-14, Math.min(14, x))
/** Turn from p to q as a rotation vector a second, capped. */
function turned(p: THREE.Quaternion, q: THREE.Quaternion, dt: number, out: number[]): void {
  quatToVec(_a.copy(q).multiply(_b.copy(p).invert()), out)
  const m = Math.hypot(out[0]!, out[1]!, out[2]!) / dt
  const k = (m > 14 ? 14 / m : 1) / dt
  for (let j = 0; j < 3; j++) out[j]! *= k
}
const _r = [0, 0, 0]
const _s = [0, 0, 0]

export class CaptureBlend {
  private readonly rigs = new WeakMap<object, State>()
  private readonly size: number
  constructor(private readonly bones: readonly string[], private readonly posBones: readonly string[]) {
    this.size = bones.length * 4 + posBones.length * 3
  }

  reset(rig: object): void {
    this.rigs.delete(rig)
  }

  private read(B: Bones, out: Float64Array): void {
    this.bones.forEach((n, i) => B[n]?.quaternion.toArray(out as unknown as number[], i * 4))
    this.posBones.forEach((n, i) => B[n]?.position.toArray(out as unknown as number[], this.bones.length * 4 + i * 3))
  }

  /** How fast bone `i` turned from pose p to pose q (rotation vector a second). */
  private spin(p: Float64Array, q: Float64Array, i: number, dt: number, out: number[]): void {
    turned(_h.fromArray(p as unknown as number[], i * 4), _u.fromArray(q as unknown as number[], i * 4), dt, out)
  }

  /** After the pose is on the bones: start a hand-off when `sig` changed, and draw it. */
  step(rig: object, root: THREE.Object3D, B: Bones, sig: string, dt: number, who: string, now: number, span: number): void {
    const nb = this.bones.length, np = this.posBones.length, base = nb * 4
    let st = this.rigs.get(rig)
    if (!st || !(dt > 0) || st.who !== who || now - st.last > 0.25 || now < st.last) {
      const f = () => new Float64Array(this.size)
      st = { sig, who, arms: { in0: SIDES.map(newArm), out0: SIDES.map(newArm), out1: SIDES.map(newArm), x: new Float64Array(2 * ARM_N), v: new Float64Array(2 * ARM_N) }, last: now, frames: 0, age: -1, span, fresh: false, in0: f(), out0: f(), out1: f(), x0: new Float64Array((nb + np) * 3), v0: new Float64Array((nb + np) * 3) }
      this.rigs.set(rig, st)
      this.read(B, st.in0)
      st.out0.set(st.in0)
      st.out1.set(st.in0)
      this.readArms(root, B, st.arms.out0)
      st.arms.out0.forEach((a, i) => copyArm(st!.arms.out1[i]!, a))
      return
    }
    st.last = now
    st.frames++
    const { x0, v0 } = st
    const now1 = this.now
    if (sig !== st.sig || st.age >= 0) this.readArms(root, B, now1)
    if (sig !== st.sig) {
      // he goes on a frame at the speed he had, and what is left between that and the new take is what dies away
      for (let i = 0; i < nb; i++) {
        const b = B[this.bones[i]!]
        if (!b) continue
        this.spin(st.out1, st.out0, i, dt, _r)
        for (let j = 0; j < 3; j++) { v0[i * 3 + j] = _r[j]!; _s[j] = _r[j]! * dt }
        _a.fromArray(st.out0 as unknown as number[], i * 4).premultiply(vecToQuat(_s, 0, _b))
        quatToVec(_a.multiply(_b.copy(b.quaternion).invert()), _r)
        for (let j = 0; j < 3; j++) x0[i * 3 + j] = _r[j]!
      }
      for (let i = 0; i < np; i++) {
        const p = B[this.posBones[i]!]?.position
        if (!p) continue
        for (let j = 0; j < 3; j++) {
          const k = (nb + i) * 3 + j, o = base + i * 3 + j
          v0[k] = Math.max(-12, Math.min(12, (st.out0[o]! - st.out1[o]!) / dt))
          x0[k] = st.out0[o]! + v0[k]! * dt - p.getComponent(j)
        }
      }
      st.sig = sig
      st.age = 0
      st.span = span
      st.fresh = true
      this.read(B, st.in0)
      now1.forEach((a, i) => copyArm(st!.arms.in0[i]!, a))
    } else if (st.age >= 0) {
      if (st.fresh) {
        const now0 = _tmp(this.size)
        this.read(B, now0)
        for (let i = 0; i < nb; i++) {
          this.spin(st.in0, now0, i, dt, _r)
          for (let j = 0; j < 3; j++) v0[i * 3 + j]! -= _r[j]!
        }
        for (let i = 0; i < np * 3; i++) v0[nb * 3 + i]! -= Math.max(-12, Math.min(12, (now0[base + i]! - st.in0[base + i]!) / dt))
        for (let a = 0; a < 2; a++) {
          const m = now1[a]!, was = st.arms.in0[a]!, v = st.arms.v, o = a * ARM_N
          for (let j = 0; j < 3; j++) {
            v[o + j]! -= lim((m.w.getComponent(j) - was.w.getComponent(j)) / dt)
            v[o + 3 + j]! -= lim((m.e.getComponent(j) - was.e.getComponent(j)) / dt)
          }
          turned(was.h, m.h, dt, _r)
          for (let j = 0; j < 3; j++) v[o + 6 + j]! -= _r[j]!
        }
        st.fresh = false
      }
      st.age += dt
    }
    if (st.age >= 0) {
      for (let i = 0; i < nb; i++) {
        const b = B[this.bones[i]!]
        if (!b) continue
        for (let j = 0; j < 3; j++) _r[j] = handOff(x0[i * 3 + j]!, v0[i * 3 + j]!, st.span, st.age)
        b.quaternion.premultiply(vecToQuat(_r, 0, _a)).normalize()
      }
      for (let i = 0; i < np; i++) {
        const p = B[this.posBones[i]!]?.position
        if (p) for (let j = 0; j < 3; j++) p.setComponent(j, p.getComponent(j) + handOff(x0[(nb + i) * 3 + j]!, v0[(nb + i) * 3 + j]!, st.span, st.age))
      }
      this.drawArms(st, root, B, now1, dt)
      if (st.age >= st.span) st.age = -1
    }
    st.out1.set(st.out0)
    this.read(B, st.out0)
    st.arms.out0.forEach((a, i) => copyArm(st!.arms.out1[i]!, a))
    this.readArms(root, B, st.arms.out0)
  }

  /** The pose as finally drawn, when something settled it after `step` (the grip): the next hand-off starts there. */
  commit(rig: object, root: THREE.Object3D, B: Bones): void {
    const st = this.rigs.get(rig)
    if (!st) return
    this.read(B, st.out0)
    this.readArms(root, B, st.arms.out0)
  }

  private readonly now = SIDES.map(newArm)

  private readArms(root: THREE.Object3D, B: Bones, out: Arm[]): void {
    root.updateMatrixWorld(true)
    _m.copy(root.matrixWorld).invert()
    root.getWorldQuaternion(_rq).invert()
    SIDES.forEach((h, i) => {
      const a = out[i]!
      a.w.setFromMatrixPosition(B[`hand_${h}`]!.matrixWorld).applyMatrix4(_m)
      a.e.setFromMatrixPosition(B[`forearm_${h}`]!.matrixWorld).applyMatrix4(_m)
      B[`hand_${h}`]!.getWorldQuaternion(a.h).premultiply(_rq)
      B[`upperarm_${h}`]!.getWorldQuaternion(a.u).premultiply(_rq)
      B[`forearm_${h}`]!.getWorldQuaternion(a.f).premultiply(_rq)
    })
  }

  /** The arms onto the carried gloves, on the body already drawn. `to` = the new take's own arms this frame. */
  private drawArms(st: State, root: THREE.Object3D, B: Bones, to: Arm[], dt: number): void {
    const { x, v, out0, out1 } = st.arms
    const first = st.age === 0
    root.updateMatrixWorld(true)
    _m.copy(root.matrixWorld).invert()
    root.getWorldQuaternion(_rq).invert()
    for (let i = 0; i < 2; i++) {
      const h = SIDES[i]!, n = to[i]!, o = i * ARM_N
      if (first) {
        const p = out0[i]!, q = out1[i]!
        for (let j = 0; j < 3; j++) {
          v[o + j] = lim((p.w.getComponent(j) - q.w.getComponent(j)) / dt)
          v[o + 3 + j] = lim((p.e.getComponent(j) - q.e.getComponent(j)) / dt)
          x[o + j] = p.w.getComponent(j) + v[o + j]! * dt - n.w.getComponent(j)
          x[o + 3 + j] = p.e.getComponent(j) + v[o + 3 + j]! * dt - n.e.getComponent(j)
        }
        turned(q.h, p.h, dt, _r)
        for (let j = 0; j < 3; j++) { v[o + 6 + j] = _r[j]!; _s[j] = _r[j]! * dt }
        quatToVec(_a.copy(p.h).premultiply(vecToQuat(_s, 0, _b)).multiply(_b.copy(n.h).invert()), _r)
        for (let j = 0; j < 3; j++) x[o + 6 + j] = _r[j]!
        v[o + 9] = v[o + 10] = 0
      }
      const off = (k: number) => handOff(x[o + k]!, v[o + k]!, st.span, st.age)
      _w.set(n.w.x + off(0), n.w.y + off(1), n.w.z + off(2))
      _e.set(n.e.x + off(3), n.e.y + off(4), n.e.z + off(5))
      for (let j = 0; j < 3; j++) _r[j] = off(6 + j)
      _h.copy(n.h).premultiply(vecToQuat(_r, 0, _a)).normalize()
      const up = B[`upperarm_${h}`]!, fore = B[`forearm_${h}`]!, hand = B[`hand_${h}`]!
      _sh.setFromMatrixPosition(up.matrixWorld).applyMatrix4(_m)
      const k = solveTwoBone(_sh, _w, fore.position.length(), hand.position.length(), _e)
      // each sleeve along its new line, turned about it as the new take has it plus what is left of the old turn
      for (const [c, q, from, a, b, root0] of [[9, _u, n.u, _sh, k.elbow, fore.position], [10, _f, n.f, k.elbow, k.hand, hand.position]] as const) {
        _d.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize()
        q.copy(from).premultiply(_a.setFromUnitVectors(_l.copy(root0).normalize().applyQuaternion(from), _d))
        if (c === 9) {
          const was = hinge(n.u, _l.copy(hand.position).normalize().applyQuaternion(n.f))
          keepHinge(q, _l.set(k.hand.x - k.elbow.x, k.hand.y - k.elbow.y, k.hand.z - k.elbow.z).normalize(), was)
        }
        if (first) {
          _a.copy(c === 9 ? out0[i]!.u : out0[i]!.f).multiply(_b.copy(q).invert())
          let t = 2 * Math.atan2(_a.x * _d.x + _a.y * _d.y + _a.z * _d.z, _a.w)
          if (t > Math.PI) t -= 2 * Math.PI
          else if (t < -Math.PI) t += 2 * Math.PI
          x[o + c] = t
        }
        q.premultiply(_a.setFromAxisAngle(_d, off(c)))
      }
      up.quaternion.copy(up.parent!.getWorldQuaternion(_a).premultiply(_rq).invert()).multiply(_u)
      fore.quaternion.copy(_a.copy(_u).invert()).multiply(_f)
      hand.quaternion.copy(_a.copy(_f).invert()).multiply(_h)
    }
    root.updateMatrixWorld(true)
  }
}
let tmp = new Float64Array(0)
function _tmp(n: number): Float64Array {
  if (tmp.length !== n) tmp = new Float64Array(n)
  return tmp
}
