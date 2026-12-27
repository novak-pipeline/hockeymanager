/**
 * No lone straight arm (owner: "looks like a salute"; 2026-12-24, over every celebration): an empty arm that goes up on its own, from
 * level to overhead, is bent at the elbow into a fist pump, whatever clip plays. Both arms up together stay as they are. And the
 * one-arm raise puts his STICK up: the glove at his helmet with the elbow bent, the blade in the air over him.
 *
 * Applied to the drawn man after his clip and its blends, so no blend can bring the arm back. The rule is the pure `bentArm`.
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { trunkDepth } from './armTruth'
import { limbQuats } from './fightPose'
import { liftStick, setIn } from './pointCelly'

export const LONE = {
  /** The glove this far up from the shoulder (sine of the arm's angle, 0 = level): the bend is on its way / all there. */
  from: -0.72, full: -0.2,
  /** Both arms this high are arms up in joy, not a salute: starts / all. */
  both: [0.45, 0.75],
  /** An elbow wider than this (deg) counts as straight: in a loose sleeve 120 already reads as a straight arm. */
  open: 105,
  /** The highest a lone empty glove goes over his shoulder: the side of his helmet (sine of the arm's angle). */
  high: 0.36,
} as const

const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
const Y = new THREE.Vector3(0, 1, 0)

/** How much of the bend an empty arm gets with its glove at `mine` and the other at `other` (sine up from the shoulders). */
export const bendW = (mine: number, other: number): number =>
  s01((mine - LONE.from) / (LONE.full - LONE.from)) * (1 - s01((Math.min(mine, other) - LONE.both[0]) / (LONE.both[1] - LONE.both[0])))

/** The empty arm bent: unit directions of the upper arm and forearm (root frame) in, out. `out`: his side of the body (left = +1). */
export function bentArm(upper: THREE.Vector3, fore: THREE.Vector3, other: number, side: 1 | -1, a = 1, b = 1, beat = 0, lean?: THREE.Quaternion): { upper: THREE.Vector3; fore: THREE.Vector3; w: number } {
  const hand = upper.clone().multiplyScalar(a).addScaledVector(fore, b)
  const mine = hand.y / (a + b)
  // (an arm the clip already bends, a glove at his ear, is left as it is; over his head it never is)
  const open = upper.clone().negate().angleTo(fore) * 180 / Math.PI
  const w = bendW(mine, other) * Math.max(s01((open - (LONE.open - 25)) / 25), s01((mine - 0.3) / 0.08) * s01((open - 64) / 14), s01((mine - 0.42) / 0.15))
  if (w <= 0) return { upper: upper.clone(), fore: fore.clone(), w }
  // the way the arm was going, level; straight overhead it goes out in front of his shoulder
  // (one thrown out behind him comes round to the front: the fist never goes up behind his back)
  const flat = new THREE.Vector3(hand.x, 0, Math.max(hand.z, 0)).add(new THREE.Vector3(side * 0.35, 0, 0.45)).normalize()
  // The elbow down by his ribs and the fist by his chin, pumped. (Bent to 85 deg with the elbow at the shoulder it still read as one
  // raised arm: the loose sleeve fills the bend. It is the outline that has to be broken.)
  const u = flat.clone().multiplyScalar(0.5).setY(-0.86 - 0.12 * beat).normalize(), f = flat.clone().multiplyScalar(0.3 + 0.25 * beat).setY(0.95 - 0.35 * beat).normalize()
  // (by his ribs and his chin as his trunk leans: bent over on a knee, straight up is behind his back, and the forearm went there)
  if (lean) { u.applyQuaternion(lean); f.applyQuaternion(lean) }
  const U = turnTo(upper, u, w), F = turnTo(fore, f, w)
  // (half way there the glove is already up while the elbow is still opening: the elbow closes as the glove comes to the shoulder)
  const apart = 1 - s01((Math.min(mine, other) - LONE.both[0]) / (LONE.both[1] - LONE.both[0]))
  const near = (): number => Math.PI - s01(((U.y * a + F.y * b) / (a + b) + 0.45) / 0.3) * apart * (Math.PI - (LONE.open - 12) * Math.PI / 180)
  const back = U.clone().negate()
  for (let i = 0; i < 4; i++) {
    const over = back.angleTo(F) - near()
    if (over <= 0) break
    const axis = new THREE.Vector3().crossVectors(F, f.clone().lerp(back, 0.3))
    if (axis.lengthSq() < 1e-6) axis.crossVectors(F, back)
    const n = new THREE.Vector3().crossVectors(F, back)
    F.applyAxisAngle((n.lengthSq() < 1e-4 ? axis : n).normalize(), over)
  }
  return { upper: U, fore: F, w }
}
/** From one direction to another round the shorter way, outside him if they are opposite. */
function turnTo(a: THREE.Vector3, b: THREE.Vector3, w: number): THREE.Vector3 {
  const v = a.clone().lerp(b, w)
  if (v.lengthSq() < 0.01) v.add(new THREE.Vector3(0, 0, 0.2))
  return v.normalize()
}

const at = (rig: AthleteRig, n: 'upperarm_L' | 'upperarm_R' | 'forearm_L' | 'forearm_R' | 'hand_L' | 'hand_R', inv: THREE.Matrix4): THREE.Vector3 =>
  new THREE.Vector3().setFromMatrixPosition(rig.bones[n].matrixWorld).applyMatrix4(inv)

function setArm(rig: AthleteRig, h: 'L' | 'R', u: THREE.Vector3, f: THREE.Vector3, w: number): void {
  const side = h === 'L' ? 1 : -1, B = rig.bones
  const E = u.clone().multiplyScalar(rig.dims.upperArm), W = E.clone().addScaledVector(f, rig.dims.forearm)
  const qu = new THREE.Quaternion(), qf = new THREE.Quaternion()
  limbQuats(new THREE.Vector3(), E, W, new THREE.Vector3(side * 0.5, -0.5, -0.4), 1, qu, qf)
  setIn(rig, B[`upperarm_${h}`], qu, w)
  setIn(rig, B[`forearm_${h}`], qf, w)
  setIn(rig, B[`hand_${h}`], qf, w)
}

/** A celebrating man's empty arm, after his clip: never straight on its own between level and overhead. */
export function noLoneArm(rig: AthleteRig, t = 0): void {
  rig.root.updateMatrixWorld(true)
  const inv = rig.root.matrixWorld.clone().invert()
  const low: 'L' | 'R' = rig.mirrorW > 0.5 ? 'R' : 'L', top: 'L' | 'R' = low === 'L' ? 'R' : 'L'
  const S = at(rig, `upperarm_${low}`, inv), E = at(rig, `forearm_${low}`, inv), W = at(rig, `hand_${low}`, inv)
  const So = at(rig, `upperarm_${top}`, inv), Wo = at(rig, `hand_${top}`, inv)
  const reach = rig.dims.upperArm + rig.dims.forearm
  const b = bentArm(E.sub(S).normalize(), W.sub(at(rig, `forearm_${low}`, inv)).normalize(), (Wo.y - So.y) / reach, low === 'L' ? 1 : -1, rig.dims.upperArm, rig.dims.forearm, 0.5 - 0.5 * Math.cos(t * 11), new THREE.Quaternion().setFromUnitVectors(Y, Y.clone().transformDirection(rig.bones.chest.matrixWorld).transformDirection(inv)))
  if (b.w > 0.001) { setArm(rig, low, b.upper, b.fore, Math.min(1, b.w * 12)); rig.settleTwist() }
}

/** How far a palm is off the shaft (ft). */
function offShaft(rig: AthleteRig, h: 'L' | 'R'): number {
  const B = rig.bones, heel = new THREE.Vector3().setFromMatrixPosition(B.stick.matrixWorld), up = new THREE.Vector3().setFromMatrixColumn(B.stick.matrixWorld, 1).normalize()
  const palm = B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()).sub(heel)
  return palm.addScaledVector(up, -Math.max(0, Math.min(rig.dims.stickLen, palm.dot(up)))).length()
}
/** An empty forearm stays this far off his trunk (ft), and where it opens to if it does not (his chest's frame, out to its own side). */
export const CLEAR = { ft: 0.06, upper: [0.52, -0.78, 0.3], fore: [0.16, -0.5, 0.86] } as const
/** His empty arm off the stick is never drawn through his own chest (down on a knee, his trunk comes down over it): it opens to its own side, no more than it must. */
export function clearFree(rig: AthleteRig): void {
  rig.root.updateMatrixWorld(true)
  const low: 'L' | 'R' = rig.mirrorW > 0.5 ? 'R' : 'L', side = low === 'L' ? 1 : -1
  const w = s01((offShaft(rig, low) - 0.35) / 0.35)
  if (w <= 0) return
  const inv = rig.root.matrixWorld.clone().invert(), toChest = rig.bones.chest.matrixWorld.clone().invert().multiply(rig.root.matrixWorld)
  const S = at(rig, `upperarm_${low}`, inv), E = at(rig, `forearm_${low}`, inv), W = at(rig, `hand_${low}`, inv)
  if (trunkDepth(toChest, E, W) <= -CLEAR.ft) return
  const u = E.clone().sub(S).normalize(), f = W.clone().sub(E).normalize()
  const from = (v: readonly [number, number, number]): THREE.Vector3 => new THREE.Vector3(v[0] * side, v[1], v[2]).transformDirection(rig.bones.chest.matrixWorld).transformDirection(inv)
  const u1 = from(CLEAR.upper), f1 = from(CLEAR.fore)
  const deep = (k: number): number => { const e = S.clone().addScaledVector(turnTo(u, u1, k), rig.dims.upperArm); return trunkDepth(toChest, e, e.clone().addScaledVector(turnTo(f, f1, k), rig.dims.forearm)) }
  let lo = 0, hi = 1
  for (let i = 0; i < 8; i++) { const k = (lo + hi) / 2; if (deep(k) > -CLEAR.ft) lo = k; else hi = k }
  setArm(rig, low, turnTo(u, u1, hi), turnTo(f, f1, hi), w)
  rig.settleTwist()
}

/** An empty arm in a celebration: how far behind his chest the upper arm goes (deg: slows from, never past), and how much of the forearm may point to his back off the line of the upper arm (sine: same). */
export const SOUND = { behind: [14, 29], back: [0, 0.12] } as const
/** `x` as it is up to `from`, then slower and slower, never past `most`. */
export const upTo = (x: number, [from, most]: readonly [number, number]): number => x <= from ? x : from + (most - from) * (1 - Math.exp(-(x - from) / (most - from)))
/** No empty arm bends to his back (Max, 25 Dec: "all bending backwards"): the shoulder stops where a shoulder does, and an elbow bent the wrong way opens until the arm is nearly straight. */
export function soundArm(rig: AthleteRig, h: 'L' | 'R', w = 1): void {
  if (w <= 0) return
  rig.root.updateMatrixWorld(true)
  const inv = rig.root.matrixWorld.clone().invert()
  const S = at(rig, `upperarm_${h}`, inv), E = at(rig, `forearm_${h}`, inv), f = at(rig, `hand_${h}`, inv).sub(E).normalize(), u = E.sub(S).normalize()
  const back = new THREE.Vector3(0, 0, -1).transformDirection(rig.bones.chest.matrixWorld).transformDirection(inv)
  const deg = Math.asin(Math.max(-1, Math.min(1, u.dot(back)))) * 180 / Math.PI
  const bend = u.angleTo(f), u1 = u.clone(), f1 = f.clone(), axis = new THREE.Vector3().crossVectors(u, back)
  // (a straight arm may swing back further: it is the folded one that no shoulder does)
  const by = (upTo(deg, SOUND.behind) - deg) * s01((bend * 180 / Math.PI - 15) / 20)
  if (by < 0 && axis.lengthSq() > 1e-4) { axis.normalize(); u1.applyAxisAngle(axis, by * Math.PI / 180); f1.applyAxisAngle(axis, by * Math.PI / 180) }
  const rear = back.clone().addScaledVector(u1, -u1.dot(back)), len = rear.length()
  if (len > 1e-3) {
    rear.divideScalar(len)
    const c = f1.dot(rear), over = (c - upTo(c, SOUND.back)) * s01((len - 0.15) / 0.2)
    if (over > 0) { f1.addScaledVector(rear, -over); if (f1.dot(u1) < 0.05) f1.addScaledVector(u1, 0.05 - f1.dot(u1)); f1.normalize() }
  }
  if (u1.angleTo(u) + f1.angleTo(f) < 0.002) return
  setArm(rig, h, u1, f1, w)
  rig.settleTwist()
}

/** How a free arm swings as he glides: how far the upper arm goes (rad), how much more the forearm, how far behind it (rad), how fast (rad/s). */
export const SWING = { upper: 0.13, fore: 0.2, lag: 0.7, rate: 4.2 } as const
/** An arm that is off the stick and hangs is never held still: it swings from the shoulder, the elbow trailing. Gone by the hug. */
export function swingFree(rig: AthleteRig, t: number): void {
  const on = s01((t - 0.9) / 0.5) * (1 - s01((t - 3.5) / 0.6))
  if (on <= 0) return
  rig.root.updateMatrixWorld(true)
  const inv = rig.root.matrixWorld.clone().invert()
  const low: 'L' | 'R' = rig.mirrorW > 0.5 ? 'R' : 'L'
  const off = offShaft(rig, low)
  const S = at(rig, `upperarm_${low}`, inv), E = at(rig, `forearm_${low}`, inv), W = at(rig, `hand_${low}`, inv)
  const w = on * s01((off - 0.35) / 0.35) * (1 - s01(((W.y - S.y) / (rig.dims.upperArm + rig.dims.forearm) + 0.45) / 0.35))
  if (w <= 0) return
  const X = new THREE.Vector3(1, 0, 0), u = E.clone().sub(S).normalize(), f = W.sub(E).normalize(), a = t * SWING.rate
  const by = -SWING.upper * Math.sin(a)
  setArm(rig, low, u.applyAxisAngle(X, by), f.applyAxisAngle(X, by - SWING.fore * (0.5 + 0.5 * Math.sin(a - SWING.lag))), w)
  rig.settleTwist()
}

/** When the raised stick is up in 'raise' (s from the goal): on, there, coming down, done. */
export const RAISE = { on: 1.45, up: 1.9, down: 3.3, off: 3.75 } as const
export const raiseW = (t: number): number => s01((t - RAISE.on) / (RAISE.up - RAISE.on)) * (1 - s01((t - RAISE.down) / (RAISE.off - RAISE.down)))
/** The stick arm of the raise: unit directions off a chest that faces +z. `side`: the stick arm's side of the body. */
export function raiseArm(t: number, side: 1 | -1): { upper: THREE.Vector3; fore: THREE.Vector3; shaft: THREE.Vector3 } {
  // (pushed up at the crowd three times: the elbow opens a little and closes again)
  const push = 0.5 - 0.5 * Math.cos(Math.max(0, t - RAISE.up) * 7.5)
  return {
    upper: new THREE.Vector3(side * 0.74, -0.42 + 0.34 * push, 0.5).normalize(),
    fore: new THREE.Vector3(-side * 0.08, 0.97, 0.14 + 0.05 * push).normalize(),
    shaft: new THREE.Vector3(side * (0.3 - 0.12 * push), 0.94, -0.1 + 0.18 * push).normalize(),
  }
}
export function poseRaise(rig: AthleteRig, t: number): void {
  const w = raiseW(t)
  if (w <= 0.001 || !rig.stick) return
  rig.root.updateMatrixWorld(true)
  const top: 'L' | 'R' = rig.mirrorW > 0.5 ? 'L' : 'R', side = top === 'L' ? 1 : -1
  const e = rig.bones.chest.matrixWorld.elements, r = rig.root.matrixWorld.elements
  const chest = Math.atan2(e[8]!, e[10]!) - Math.atan2(r[8]!, r[10]!)
  const p = raiseArm(t, side)
  for (const v of [p.upper, p.fore, p.shaft]) v.applyAxisAngle(Y, chest)
  setArm(rig, top, p.upper, p.fore, w)
  liftStick(rig, top, p.shaft, w)
  rig.settleTwist()
}
