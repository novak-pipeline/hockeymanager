/**
 * What play asks of a captured take and the take does not have (?mc=1): the lean of this curve, a touch deeper or taller
 * stance. The skates stay where the capture put them and the knees take up the difference; nothing is restyled.
 * Runs on the authored (left-handed) pose, before the mirror and the hand-off.
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import type { BakedClip } from './gltfAthlete'
import { solveTwoBone } from './pose'

const _inv = new THREE.Matrix4()
const _rootQ = new THREE.Quaternion()
const _bank = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _q = new THREE.Quaternion()
const _qu = new THREE.Quaternion()
const _qf = new THREE.Quaternion()
const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _d = new THREE.Vector3()
const _pole = new THREE.Vector3()
const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
const limb = () => ({ s: new THREE.Vector3(), e: new THREE.Vector3(), w: new THREE.Vector3(), t: new THREE.Vector3(), q: new THREE.Quaternion() })
const legs = { L: limb(), R: limb() }

/** A bone's rotation in the rig's root frame. */
function rootRot(b: THREE.Object3D, out: THREE.Quaternion): THREE.Quaternion {
  return b.getWorldQuaternion(out).premultiply(_rootQ)
}

const _h0 = new THREE.Quaternion()
const _hv = new THREE.Vector3()
/** Which way round its own length a limb bends, seen from the upper bone; and how bent it is (0 = straight). */
function hinge(upper: THREE.Quaternion, along: THREE.Vector3): readonly [number, number] {
  _hv.copy(along).applyQuaternion(_h0.copy(upper).invert())
  return [Math.atan2(_hv.x, _hv.z), Math.hypot(_hv.x, _hv.z)]
}
/**
 * Turn `upper` about its own length until the next bone (`along`, unit, root frame) bends off it the same way as `was`
 * did: an elbow only hinges one way, and an arm swung over to a new grip without this wrung its own shoulder.
 */
export function keepHinge(upper: THREE.Quaternion, along: THREE.Vector3, was: readonly [number, number]): void {
  const now = hinge(upper, along)
  let t = now[0] - was[0]
  if (t > Math.PI) t -= 2 * Math.PI
  else if (t < -Math.PI) t += 2 * Math.PI
  const k = Math.min(1, Math.max(0, (Math.min(now[1], was[1]) - 0.08) / 0.25))
  upper.multiply(_h0.setFromAxisAngle(Y, t * k * k * (3 - 2 * k)))
}
export { hinge }

/**
 * Carry a two-bone limb's end to `target` (root frame), keeping the plane and the twist it was bent in. `s0 e0 w0` is the
 * limb as the capture has it; `s1` where its root is now. `endQ` is the end bone's own rotation, kept. `hang` lets the
 * elbow drop by its own weight (an arm brought in close had it up beside his ear).
 */
export function bendLimb(rig: AthleteRig, upper: THREE.Bone, fore: THREE.Bone, end: THREE.Bone, s0: THREE.Vector3, e0: THREE.Vector3, w0: THREE.Vector3, s1: THREE.Vector3, target: THREE.Vector3, endQ: THREE.Quaternion, hang = 0): void {
  rig.root.getWorldQuaternion(_rootQ).invert()
  const a = e0.distanceTo(s0), b = w0.distanceTo(e0)
  _a.copy(w0).sub(s0).normalize()
  _b.copy(target).sub(s1).normalize()
  _q.setFromUnitVectors(_a, _b)
  // the elbow / knee off the line between the ends, turned with it
  _c.copy(e0).sub(s0)
  _c.addScaledVector(_a, -_c.dot(_a)).applyQuaternion(_q)
  _pole.copy(s1).addScaledVector(_b, 0.5).add(_c.lengthSq() > 1e-6 ? _c.normalize().multiplyScalar(4) : _c)
  _pole.y -= 4 * hang
  const k = solveTwoBone(s1, target, a, b, _pole)
  rootRot(upper, _qu)
  rootRot(fore, _qf)
  // the bones as they stand now point along these
  _a.setFromMatrixPosition(fore.matrixWorld).sub(_d.setFromMatrixPosition(upper.matrixWorld)).applyQuaternion(_rootQ).normalize()
  _b.set(k.elbow.x, k.elbow.y, k.elbow.z).sub(s1).normalize()
  _d.setFromMatrixPosition(end.matrixWorld).sub(_c.setFromMatrixPosition(fore.matrixWorld)).applyQuaternion(_rootQ).normalize()
  const was = hinge(_qu, _d)
  _qu.premultiply(_q.setFromUnitVectors(_a, _b))
  _d.set(k.hand.x - k.elbow.x, k.hand.y - k.elbow.y, k.hand.z - k.elbow.z).normalize()
  keepHinge(_qu, _d, was)
  _a.setFromMatrixPosition(end.matrixWorld).sub(_d.setFromMatrixPosition(fore.matrixWorld)).applyQuaternion(_rootQ).normalize()
  _b.set(k.hand.x - k.elbow.x, k.hand.y - k.elbow.y, k.hand.z - k.elbow.z).normalize()
  _qf.premultiply(_q.setFromUnitVectors(_a, _b))
  upper.quaternion.copy(rootRot(upper.parent!, _pq).invert()).multiply(_qu)
  fore.quaternion.copy(_pq.copy(_qu).invert()).multiply(_qf)
  end.quaternion.copy(_pq.copy(_qf).invert()).multiply(endQ)
  upper.updateMatrixWorld(true)
}

/** Turn a bone about an axis of the root frame. */
function turn(b: THREE.Object3D, axis: THREE.Vector3, ang: number): void {
  rootRot(b.parent!, _pq)
  _q.setFromAxisAngle(axis, ang)
  b.quaternion.premultiply(_pq).premultiply(_q).premultiply(_pq.invert())
  b.updateMatrixWorld(true)
}

/**
 * @param bank lean to add (rad, + = over to his left)
 * @param drop hips down this far (ft; negative = taller)
 * @param lean trunk forward this much more (rad)
 * @param wide his skates swing this many times as far from where they ride under him (a bigger cut at more speed)
 */
export function settleCapture(rig: AthleteRig, bank: number, drop: number, lean: number, wide = 1, recover = 0): void {
  const B = rig.bones
  const ice = rig.dims.skate
  rig.root.updateMatrixWorld(true)
  _inv.copy(rig.root.matrixWorld).invert()
  rig.root.getWorldQuaternion(_rootQ).invert()
  // (about the line he travels: a lean to his left, +x, is a negative turn about z)
  _bank.setFromAxisAngle(Z, -bank)
  for (const h of ['L', 'R'] as const) {
    const l = legs[h]
    l.s.setFromMatrixPosition(B[`thigh_${h}`].matrixWorld).applyMatrix4(_inv)
    l.e.setFromMatrixPosition(B[`shin_${h}`].matrixWorld).applyMatrix4(_inv)
    l.w.setFromMatrixPosition(B[`foot_${h}`].matrixWorld).applyMatrix4(_inv)
    if (wide !== 1) l.t.set(l.w.x + (l.w.x - (h === 'L' ? 0.75 : -0.85)) * (wide - 1), l.w.y, l.w.z + (l.w.z - 0.05) * (wide - 1))
    else l.t.copy(l.w)
    // Ease the lifted skate back under the hip as the tight turn unwinds.
    if (recover > 0 && l.t.y > ice) {
      const w = recover * Math.min(1, (l.t.y - ice) / 0.45)
      l.t.y += (ice - l.t.y) * w
      l.t.z += (l.s.z - l.t.z) * w * 0.45
    }
    rootRot(B[`foot_${h}`], l.q).premultiply(_bank)
  }
  const p = B.hips.position
  const s = Math.sin(bank), c = Math.cos(bank)
  const y = p.y - drop
  // the body goes in over his edges; half of it is the skates running wide of him
  p.x += 0.5 * s * y
  p.y = c * y
  B.hips.quaternion.premultiply(_bank)
  B.hips.updateMatrixWorld(true)
  // where each skate belongs: on the ice under the same step, tipped onto its edge
  let over = 0
  const reach = 0.985 * (rig.dims.thigh + rig.dims.shin)
  const to: Record<'L' | 'R', THREE.Vector3> = { L: _toL, R: _toR }
  for (const h of ['L', 'R'] as const) {
    const w = legs[h].t
    to[h].set(w.x - 0.5 * s * y + s * ice, Math.max(ice - 0.02, w.y) - ice + c * ice, w.z)
    _a.setFromMatrixPosition(B[`thigh_${h}`].matrixWorld).applyMatrix4(_inv)
    const d = _a.distanceTo(to[h])
    // (as long as the capture itself had this leg; a skate coming off the ice asks for less and less)
    const long = Math.max(reach, legs[h].w.distanceTo(legs[h].s))
    const down = 1 - Math.min(1, Math.max(0, (w.y - ice) / 0.35))
    if (d > long && down > 0) {
      const flat = Math.hypot(_a.x - to[h].x, _a.z - to[h].z)
      over = Math.max(over, down * down * (3 - 2 * down) * (_a.y - to[h].y - Math.sqrt(Math.max(0.04, long * long - flat * flat))))
    }
  }
  if (over > 0) {
    p.y -= Math.min(0.5, over)
    B.hips.updateMatrixWorld(true)
  }
  for (const h of ['L', 'R'] as const) {
    const l = legs[h]
    _hipAt.setFromMatrixPosition(B[`thigh_${h}`].matrixWorld).applyMatrix4(_inv)
    bendLimb(rig, B[`thigh_${h}`], B[`shin_${h}`], B[`foot_${h}`], l.s, l.e, l.w, _hipAt, to[h], l.q)
  }
  if (Math.abs(lean) > 1e-3) {
    turn(B.spine, X, lean)
    turn(B.neck, X, -0.7 * lean)
  }
  // he keeps his eyes level through the curve
  if (Math.abs(bank) > 1e-3) turn(B.neck, Z, 0.4 * bank)
}
const _toL = new THREE.Vector3()
const _toR = new THREE.Vector3()
const _hipAt = new THREE.Vector3()

const taken = new WeakMap<BakedClip, BakedClip>()
/**
 * The take with the solver's single-frame jolts filtered out (a 1-4-6-4-1 low pass over the 30 fps keys, the usual
 * clean-up of a capture): the bake set the hips off whichever blade was lowest, and at a landing that was a step.
 */
export function cleanTake(clip: BakedClip, loop: boolean): BakedClip {
  const had = taken.get(clip)
  if (had) return had
  // (the arms and the stick were solved frame by frame off marks on the video: they carry the most of it)
  const made = lowPass(clip, loop, (k) => (/arm_L|hand_L/.test(k) ? 7 : /arm|hand|stick/.test(k) ? 3 : 1))
  taken.set(clip, made)
  return made
}

/** The clip with each bone's keys run through the low pass `times(bone)` times (its first and last pose hold). */
export function lowPass(clip: BakedClip, loop: boolean, times: (bone: string) => number): BakedClip {
  const last = clip.samples - 1
  const at = (i: number) => (loop ? ((i % last) + last) % last : Math.max(0, Math.min(last, i)))
  const K = [1, 4, 6, 4, 1]
  const pass = (src: Float32Array, n: number): Float32Array => {
    const out = new Float32Array(src.length)
    for (let i = 0; i <= last; i++) {
      const m = at(i) * n
      for (let k = -2; k <= 2; k++) {
        const o = at(i + k) * n
        let sign = 1
        if (n === 4 && src[m]! * src[o]! + src[m + 1]! * src[o + 1]! + src[m + 2]! * src[o + 2]! + src[m + 3]! * src[o + 3]! < 0) sign = -1
        for (let j = 0; j < n; j++) out[i * n + j]! += (sign * K[k + 2]! * src[o + j]!) / 16
      }
      if (n === 4) {
        const l = Math.hypot(out[i * 4]!, out[i * 4 + 1]!, out[i * 4 + 2]!, out[i * 4 + 3]!) || 1
        for (let j = 0; j < 4; j++) out[i * 4 + j]! /= l
      }
    }
    return out
  }
  const made: BakedClip = { ...clip, rot: {}, pos: {} }
  const run = (src: Float32Array, n: number, left: number) => { for (let i = 0; i < left; i++) src = pass(src, n); return src }
  for (const k in clip.rot) made.rot[k as keyof BakedClip['rot']] = run(clip.rot[k as keyof BakedClip['rot']]!, 4, times(k))
  for (const k in clip.pos) made.pos[k as keyof BakedClip['pos']] = run(clip.pos[k as keyof BakedClip['pos']]!, 3, times(k))
  return made
}

/** Re-express lateral flex as humeral roll. The forearm's world transform and both endpoints
 * stay put. In the owner rig -Y runs down the arm, +Z is the inside of the elbow. */
export function captureHinge(upper: THREE.Quaternion, fore: THREE.Quaternion, hand: THREE.Quaternion): void {
  const d = _a.set(0, -1, 0).applyQuaternion(fore)
  const radial = Math.hypot(d.x, d.z)
  if (radial > 1e-6) {
    const yaw = Math.atan2(d.x, d.z)
    const slack = Math.asin(Math.min(0.99, 0.28 / radial))
    const roll = yaw - Math.max(-slack, Math.min(slack, yaw))
    _q.setFromAxisAngle(Y, roll)
    upper.multiply(_q)
    fore.premultiply(_q.invert())
  }
  // Limit wrist swing independently of pronation.
  d.set(0, -1, 0).applyQuaternion(hand)
  const angle = Math.acos(THREE.MathUtils.clamp(-d.y, -1, 1))
  const limit = 75 * Math.PI / 180
  if (angle > limit) {
    _b.set(-d.z, 0, d.x).normalize()
    if (_b.lengthSq() < 1e-8) _b.copy(X)
    hand.premultiply(_q.setFromAxisAngle(_b, limit - angle))
  }
}

const hi = new THREE.Vector3(), low = new THREE.Vector3()
const gradHi = new THREE.Vector3(), gradLow = new THREE.Vector3()
const shaft = new THREE.Vector3()
const knob = 4.75

/** Roll around the wrist-to-palm line. This keeps the captured arm, the
 * centre of the glove and the stick fixed even during a change of take. */
function seatGlove(rig: AthleteRig, side: 'L' | 'R', under: boolean): void {
  const hand = rig.bones[`hand_${side}`]
  const axis = rig.gripAxis[side]
  if (!axis) return
  const pivot = _a.copy(rig.gripPalm[side]).normalize()
  const normal = _b.copy(X).addScaledVector(axis, -axis.x).normalize()
  if (side === 'L') normal.negate()
  const up = _c.copy(Y).addScaledVector(shaft, -shaft.y).normalize()
  if (!under) up.negate()
  up.applyQuaternion(rootRot(hand, _qf).invert())
  // Only intervene near the edge of the grip. Measure the two projected
  // directions in the plane normal to the swivel axis.
  const margin = 0.04
  if (normal.dot(up) >= margin) return
  const parallel = pivot.dot(normal) * pivot.dot(up)
  const x = normal.dot(up) - parallel
  const y = _d.crossVectors(normal, up).dot(pivot)
  const radius = Math.hypot(x, y)
  if (radius < 1e-6) return
  const angle = Math.atan2(y, x)
  const allowed = Math.acos(THREE.MathUtils.clamp((margin - parallel) / radius, -1, 1))
  hand.quaternion.multiply(_q.setFromAxisAngle(pivot, angle - Math.sign(angle) * allowed))
  // With the swivel almost vertical, even a full turn can leave the
  // palm edge-on. Tip the glove by at most one degree in this case.
  if (radius + parallel <= 0) {
    normal.applyQuaternion(_q)
    const tip = _d.crossVectors(normal, up).normalize()
    hand.quaternion.multiply(_q.setFromAxisAngle(tip, Math.min(0.017, 0.005 - radius - parallel)))
  }
  hand.updateMatrixWorld(true)
}

/** Marked two-hand takes adjust only the shaft. For legacy clips,
 * minimise the heel's height error by swinging each whole arm from the shoulder.
 * The derivative of (high.y - low.y) - pitch * span gives the correction axis.
 * Two bounded steps keep the solve continuous even when the gloves nearly meet. */
export function followPalms(rig: AthleteRig, roll = 0, fixedArms = false): void {
  const B = rig.bones
  const top = rig.rightHanded ? 'L' : 'R', bottom = top === 'L' ? 'R' : 'L'
  rig.root.updateMatrixWorld(true)
  _inv.copy(rig.root.matrixWorld).invert()
  rig.root.getWorldQuaternion(_rootQ).invert()
  const read = (h: 'L' | 'R', out: THREE.Vector3) =>
    out.copy(rig.gripPalm[h]).applyMatrix4(B[`hand_${h}`].matrixWorld).applyMatrix4(_inv)
  const swing = (bone: THREE.Bone, grad: THREE.Vector3, scale: number) => {
    const size = grad.length()
    if (size > 1e-7) turn(bone, grad.divideScalar(size), 0.04 * Math.tanh(size * scale / 0.04))
  }
  for (let i = 0; i <= 2; i++) {
    read(top, hi)
    read(bottom, low)
    const span = shaft.subVectors(hi, low).length()
    if (span < 1e-5) return
    shaft.divideScalar(span)
    const pitch = (hi.y - 0.02) / knob
    const error = span * (shaft.y - pitch)
    if (fixedArms) {
      // Leave both elbows and shoulders in the take. Allow a small change
      // of lie inside the padding of the lower glove, pivoting at the knob.
      const lie = Math.asin(THREE.MathUtils.clamp(shaft.y, -1, 1))
      const target = Math.asin(THREE.MathUtils.clamp(pitch, -1, 1))
      // Keep contact corrections inside a glove even on a wide grip.
      const limit = Math.min(0.15, 0.14 / span)
      const angle = lie + THREE.MathUtils.clamp((target - lie) * 0.72, -limit, limit)
      shaft.y = 0
      if (shaft.lengthSq() < 1e-10) shaft.copy(Z)
      shaft.normalize().multiplyScalar(Math.cos(angle))
      shaft.y = Math.sin(angle)
      break
    }
    if (i === 2 || Math.abs(error) < 0.0001) break
    const u = B[`upperarm_${top}`], l = B[`upperarm_${bottom}`]
    const normal = _c.copy(Y).addScaledVector(shaft, -pitch)
    gradLow.setFromMatrixPosition(l.matrixWorld).applyMatrix4(_inv).sub(low).cross(normal)
    gradHi.setFromMatrixPosition(u.matrixWorld).applyMatrix4(_inv).sub(hi).negate().cross(normal.addScaledVector(Y, -span / knob))
    const scale = -error / (0.015 + gradHi.lengthSq() + gradLow.lengthSq())
    swing(u, gradHi, scale)
    swing(l, gradLow, scale)
  }
  const stick = B.stick
  if (fixedArms) {
    seatGlove(rig, top, false)
    seatGlove(rig, bottom, true)
  }
  const was = _b.copy(Y).applyQuaternion(stick.quaternion)
  stick.quaternion.premultiply(_q.setFromUnitVectors(was, shaft))
  if (roll) stick.quaternion.multiply(_q.setFromAxisAngle(Y, roll))
  stick.position.copy(hi).addScaledVector(shaft, -knob)
  B.stick_blade.position.copy(stick.position)
  stick.updateMatrixWorld(true)
  B.stick_blade.updateMatrixWorld(true)
}
