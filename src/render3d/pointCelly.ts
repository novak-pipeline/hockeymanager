/**
 * The point (owner, 2026-12-24: "make them actually point with their finger and be looking at who assisted on it. right now it
 * looks like a hitler salute"). The scorer finds the man who set him up with his eyes, then his chest, then a gloved finger; the
 * passer answers, stick up or a finger back, and skates in.
 *
 * What it may never be, from any side, at any frame, in any blend: a straight arm, a raised one, or a flat hand. So the arm is not
 * aimed as a whole. The UPPER arm hangs (its elbow stays by the ribs) and only the forearm points: the elbow cannot open past
 * POINT.open and the glove cannot come up to the shoulder. The index finger is out, the rest stay closed (follow.ts `finger`).
 *
 * pointBody / elbowOf are pure; the rest writes bones, after the clip and before the seam (rink3dRenderer.ts goalGestures).
 */
import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { limbQuats } from './fightPose'
import { FollowSkeleton } from './follow'
import type { BakedClip } from './gltfAthlete'
import { hash01 } from './animCatalog'
import { keyDown } from './swingRig'
import { bodyOf, depthIn } from './armRoom'
import { keyTable, sampleKeys } from './swingPose'

export const POINT = {
  /** Seconds after the goal: his clip starts, he looks up, the finger is on him, it starts down, all done. */
  start: 1.3, look: 1.55, on: 2.2, off: 3.12, end: 3.85,
  /** The elbow never opens past this (deg), and the glove stays at least this far under the shoulder (ft). */
  open: 108, under: 0.35,
  /** The chest turns this far, the eyes this far past it, the arm this far across / out from the chest (rad). */
  chest: 1.15, eyes: 1.0, across: 0.45, out: 0.6,
  /** Past this the man is too far round to look at: he turns the whole of himself, skates and all, up to `spin` (rad). */
  round: 1.45, spin: 1.1,
} as const

/**
 * The stick while he points, in his top hand alone: the glove out from the middle of him, how high and how far in front (ft, off his chest), which
 * way the shaft lies (rad off his chest, + = over to the side he shoots from) and which way the elbow points (out, up, front).
 * It is the hold he skates with, less the low hand. A top hand has its thumb to the blade: swung round to trail behind him, as it did, the arm bent
 * to his back with the wrist at a right angle (Max, 25 Dec, three times).
 */
export const CARRY = { x: 1, y: 2.6, z: 0.1, over: 0.7, sway: 0.07, elbow: [1.2, 0, -0.5] }

const s01 = (u: number): number => { const x = Math.max(0, Math.min(1, u)); return x * x * (3 - 2 * x) }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

// [hips x y z yaw] [trunk yaw pitch side] [look yaw, down] [back skate x y z yaw tip] [front skate] : left shot, seconds after the goal
const SK = 0.77
const KEYS: Array<[number, number[]]> = [
  [1.30, [0, 2.78, 0.0, 0, 0, 0.62, 0, 0, 0.1, 0.45, SK, -0.25, 0.15, 0, -0.42, SK, 0.3, -0.1, 0]],
  // coming up out of the shot, the fist pulled in at his ribs
  [1.62, [-0.04, 2.92, 0.02, -0.08, -0.12, 0.40, 0.04, 0, 0.0, 0.46, SK, -0.35, 0.16, 0, -0.42, SK, 0.38, -0.08, 0]],
  // the pull: he sinks a little into it
  [1.80, [0.0, 2.80, 0.03, 0.02, 0.10, 0.52, 0.0, 0, 0.05, 0.47, SK, -0.40, 0.18, 0, -0.42, SK, 0.42, -0.06, 0]],
  // tall behind the finger, then down and up again on each jab with his weight going from skate to skate
  [2.16, [0.08, 3.10, 0.16, 0.06, 0.0, 0.16, 0.05, 0, -0.10, 0.44, SK, -0.46, 0.2, 0, -0.38, SK, 0.36, -0.04, 0]],
  [2.40, [-0.06, 2.84, 0.06, -0.06, 0.0, 0.40, -0.06, 0, 0.16, 0.45, SK, -0.40, 0.2, 0, -0.38, SK, 0.36, -0.04, 0]],
  [2.60, [-0.12, 3.08, 0.18, -0.10, 0.0, 0.16, -0.10, 0, -0.08, 0.45, SK, -0.36, 0.2, 0, -0.38, SK, 0.36, -0.04, 0]],
  [2.80, [0.04, 2.84, 0.06, 0.04, 0.0, 0.42, 0.04, 0, 0.18, 0.45, SK, -0.32, 0.18, 0, -0.38, SK, 0.34, -0.04, 0]],
  [3.00, [0.12, 3.08, 0.18, 0.10, 0.0, 0.18, 0.10, 0, -0.06, 0.45, SK, -0.28, 0.18, 0, -0.38, SK, 0.32, -0.04, 0]],
  // opening up to him as he comes in
  [3.35, [0.0, 2.94, 0.08, 0.0, 0.0, 0.26, 0.0, 0, 0.04, 0.44, SK, -0.2, 0.14, 0, -0.4, SK, 0.26, -0.06, 0]],
  [3.90, [0.0, 2.96, 0.0, 0, 0, 0.3, 0, 0, 0.0, 0.42, SK, 0.0, 0.1, 0, -0.42, SK, 0.14, -0.1, 0]],
]
const TABLE = keyTable(KEYS.map((k) => k[0]), KEYS.map((k) => k[1]))

/** How far out the finger is (0..1), with three jabs: "you, you, you". `far` ft to the man: the arm drops as he gets there, into the hug. */
export function pointOut(t: number, far = 99): { w: number; jab: number } {
  const w = s01((t - 1.86) / 0.34) * (1 - Math.max(s01((t - POINT.off) / 0.4), s01((t - 2.75) / 0.3) * s01((5.6 - far) / 2)))
  const beat = (c: number): number => Math.exp(-(((t - c) / 0.09) ** 2))
  return { w, jab: beat(2.22) + 0.85 * beat(2.62) + beat(3.02) }
}

/** The body at `t`, turned to a man at `aim` (rad from the way his root faces, + = his left, left shot's frame). */
export function pointBody(t: number, aim: number) {
  const f = sampleKeys(TABLE, t)
  const eyes = s01((t - POINT.look) / 0.28) * (1 - s01((t - 3.5) / 0.4))
  const body = s01((t - POINT.look - 0.12) / 0.42) * (1 - s01((t - 3.45) / 0.45))
  const full = wrap(aim)
  const spin = Math.sign(full) * Math.max(0, Math.min(POINT.spin, Math.abs(full) - POINT.round)) * body
  const a = wrap(full - spin)
  const turn = (v: number[], x: number, z: number, y: number): number[] => {
    const o = v.slice(), c = Math.cos(spin), n = Math.sin(spin)
    o[x] = v[x]! * c + v[z]! * n; o[z] = v[z]! * c - v[x]! * n; o[y] = v[y]! + spin
    return o
  }
  const chest = Math.max(-POINT.chest, Math.min(POINT.chest, a)) * body
  const look = Math.max(chest - POINT.eyes, Math.min(chest + POINT.eyes, a)) * eyes
  return {
    hip: turn([f[0]!, f[1]!, f[2]!, f[3]! + chest * 0.4], 0, 2, 3),
    trunk: [f[4]! * (1 - body * 0.5) + chest + spin, f[5]!, f[6]!],
    look: [look + spin, f[8]!],
    back: turn(f.slice(9, 14), 0, 2, 3), front: turn(f.slice(14, 19), 0, 2, 3),
    chest: chest + spin,
  }
}

/** Where the elbow and the glove are from the shoulder (unit directions: upper arm, forearm), for a point along `yaw` (rad), `jab` 0..1. */
export function pointArm(yaw: number, side: 1 | -1, jab: number): { upper: THREE.Vector3; fore: THREE.Vector3 } {
  const ahead = -0.16 + 0.36 * jab // (the elbow stays at his ribs: the bend has to show from behind and from the side too)
  const upper = new THREE.Vector3(Math.sin(yaw) * ahead + side * 0.2, -0.95, Math.cos(yaw) * ahead).normalize()
  const fore = new THREE.Vector3(Math.sin(yaw), -0.06 + 0.16 * jab, Math.cos(yaw)).normalize()
  return { upper, fore }
}
/** The elbow's angle (deg, 180 = straight). */
export const elbowOf = (upper: THREE.Vector3, fore: THREE.Vector3): number => THREE.MathUtils.radToDeg(upper.clone().negate().angleTo(fore))

const Y = new THREE.Vector3(0, 1, 0), OUT = new THREE.Vector3()
const rootSpot = (rig: AthleteRig, n: 'upperarm_L' | 'upperarm_R' | 'forearm_L' | 'forearm_R' | 'hand_L' | 'hand_R' | 'stick'): THREE.Vector3 => rig.root.worldToLocal(new THREE.Vector3().setFromMatrixPosition(rig.bones[n].matrixWorld))

export function setIn(rig: AthleteRig, bone: THREE.Bone, want: THREE.Quaternion, w: number): void {
  const p = bone.parent!.getWorldQuaternion(new THREE.Quaternion()).premultiply(rig.root.getWorldQuaternion(new THREE.Quaternion()).invert())
  bone.quaternion.slerp(p.invert().multiply(want), w)
  bone.updateMatrixWorld(true)
}

/** One arm: at rest by the ribs (`w` 0) to the finger on `yaw` (root frame, already the way he shoots). `have`: how much of the arm is ours. */
function arm(rig: AthleteRig, h: 'L' | 'R', yaw: number, w: number, jab: number, have: number, rest: THREE.Vector3[]): void {
  const side = h === 'L' ? 1 : -1
  const B = rig.bones
  const p = pointArm(yaw, side, jab)
  const u = rest[0]!.clone().lerp(p.upper, w).normalize(), f = rest[1]!.clone().lerp(p.fore, w).normalize()
  // (whatever is asked, the elbow stays bent and the glove under the shoulder)
  const { upperArm: a, forearm: b } = rig.dims
  const over = u.y * a + f.y * (b + 0.4) + POINT.under
  if (over > 0) { f.y -= over / (b + 0.4); f.normalize() }
  // (and out of his ribs and thighs: the elbow comes away from his side, no further than it has to)
  const body = bodyOf(rig), S0 = rootSpot(rig, `upperarm_${h}`)
  const S = new THREE.Vector3(), E = new THREE.Vector3(), W = new THREE.Vector3(), u0 = u.clone(), f0 = f.clone()
  const open0 = elbowOf(u0, f0)
  let least = Infinity
  const best = [u0.clone(), f0.clone()]
  for (let o = 0; o <= 1.0001; o += 0.04) {
    u.copy(u0).addScaledVector(OUT.set(side * Math.cos(yaw - side * 0.3), 0, -side * Math.sin(yaw - side * 0.3)), o).normalize()
    f.copy(f0).addScaledVector(OUT, o * 0.35).normalize()
    // (never at the price of a straighter arm or a higher glove)
    if (o > 0 && (elbowOf(u, f) > Math.max(POINT.open, open0) || u.y * a + f.y * (b + 0.4) > -POINT.under)) continue
    E.copy(u).multiplyScalar(a); W.copy(E).addScaledVector(f, b)
    const d = depthIn(body, E.clone().add(S0), W.clone().add(S0), 0.16)
    if (d < least - 1e-4) { least = d; best[0]!.copy(u); best[1]!.copy(f) }
    if (d < 1e-3) break
  }
  u.copy(best[0]!); f.copy(best[1]!)
  E.copy(u).multiplyScalar(a); W.copy(E).addScaledVector(f, b)
  const qu = new THREE.Quaternion(), qf = new THREE.Quaternion()
  limbQuats(S, E, W, new THREE.Vector3(side * 0.5, -0.4, -0.9), 1, qu, qf)
  setIn(rig, B[`upperarm_${h}`], qu, have)
  setIn(rig, B[`forearm_${h}`], qf, have)
  // knuckles half over: the finger lies on top, the palm in toward him
  const qh = qf.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(f, side * 0.55 * w))
  setIn(rig, B[`hand_${h}`], qh, have)
  const sk = rig.mesh.skeleton
  if (sk instanceof FollowSkeleton) sk.finger[h] = w * have
}

/**
 * The old clip threw a straight arm up (celly.py pump_point). It still runs under this for its skating; its free arm is held
 * where it starts, down at the stick, so nothing that blends with it, or shows it alone, can bring that arm back.
 */
export function tamePoint(clips: Map<string, BakedClip>): Map<string, BakedClip> {
  const c = clips.get('celly_point')
  if (!c) return clips
  const rot: BakedClip['rot'] = { ...c.rot }
  for (const [n, q] of Object.entries(rot) as Array<[string, Float32Array | undefined]>) {
    if (!q || !/^(shoulder|upperarm|forearm|hand|uptwist|foretwist)_L$/.test(n)) continue
    const still = new Float32Array(q.length)
    for (let i = 0; i < q.length; i++) still[i] = q[i % 4]!
    rot[n as keyof typeof rot] = still
  }
  return new Map(clips).set('celly_point', { ...c, rot })
}

/** The index finger back round the stick. */
export function restFinger(rig: AthleteRig): void {
  const sk = rig.mesh.skeleton
  if (sk instanceof FollowSkeleton) sk.finger.L = sk.finger.R = 0
}

/** Bearing of a point on the ice from the man, off the way his root faces. */
export function bearing(rig: AthleteRig, x: number, z: number): number {
  const e = rig.root.matrixWorld.elements
  const yaw = Math.atan2(e[8]!, e[10]!)
  return wrap(Math.atan2(x - e[12]!, z - e[14]!) - yaw)
}

/** The scorer, `t` s after the goal, pointing at (x, z). The stick stays low in his top hand. */
export function posePoint(rig: AthleteRig, t: number, x: number, z: number): void {
  if (t < POINT.start || t > POINT.end + 0.6 || !rig.stick) return
  const m = rig.mirrorW > 0.5 ? -1 : 1
  const aim = bearing(rig, x, z)
  const p = pointBody(t, aim * m)
  const trail = p.chest + CARRY.over + CARRY.sway * Math.sin((t - 2.1) * 3.9)
  // (its place is off his chest, not off his skates: he turns to the man and it turns with him; and it goes out from his hip until that arm and the shaft are clear of him)
  const top = m > 0 ? 'R' : 'L'
  const cg = Math.cos(p.chest), sg = Math.sin(p.chest), gz = CARRY.z
  for (let o = 0; o <= 0.8001; o += 0.05) {
   const gx = -CARRY.x - o
   keyDown(rig, {
    ...p, both: 0, prop: [0.9, 2.6, 0.4], elbow: CARRY.elbow,
    grip: [p.hip[0]! + gx * cg + gz * sg, CARRY.y + 0.2 * o, p.hip[2]! - gx * sg + gz * cg], shaft: [Math.sin(trail) * 0.72, -0.62, Math.cos(trail) * 0.72], toe: [-Math.cos(trail), 0, Math.sin(trail)],
   }, 1)
    const b = bodyOf(rig), hand = rootSpot(rig, `hand_${top}`), heel = rootSpot(rig, 'stick')
    const butt = hand.clone().sub(heel).setLength(rig.dims.stickLen).add(heel)
    if (depthIn(b, rootSpot(rig, `forearm_${top}`), hand, 0.16) + depthIn(b, heel, butt, 0.05) < 0.01) break
  }
  const o = pointOut(t, Math.hypot(x - rig.root.matrixWorld.elements[12]!, z - rig.root.matrixWorld.elements[14]!))
  const h = m > 0 ? 'L' : 'R', side = h === 'L' ? 1 : -1
  const chest = p.chest * m
  // (never across his own chest, never out behind him: his body does the turning)
  const off = wrap(aim - chest) * side
  const yaw = chest + side * Math.max(-POINT.across, Math.min(POINT.out, off))
  // at rest: the glove off the stick, a loose fist by the ribs, pulled in once before it goes out
  const pull = Math.exp(-(((t - 1.76) / 0.13) ** 2))
  const rest = [new THREE.Vector3(side * 0.34, -0.9, 0.12 - 0.5 * pull), new THREE.Vector3(-side * 0.2, 0.05 + 0.35 * pull - 0.45 * s01((t - 3.2) / 0.4), 0.9)].map((v) => v.applyAxisAngle(Y, chest))
  arm(rig, h, yaw, o.w, o.jab, 1, rest)
  rig.settleTwist()
}

export type Answer = 'stick' | 'finger'
export const answerOf = (id: string): Answer => (hash01(id + '#answer') < 0.6 ? 'stick' : 'finger')

/** How much of the passer's upper body the answer has: up once the finger is on him, done before he is in on the hug. */
export const answerW = (t: number): number => s01((t - 2.2) / 0.32) * (1 - s01((t - 3.0) / 0.4))

/** The passer, skating in: eyes on the scorer, then the stick up in his top hand or the finger back. */
export function poseAnswer(rig: AthleteRig, how: Answer, t: number, x: number, z: number): void {
  const w = answerW(t)
  if (w <= 0.001 || !rig.stick) return
  const B = rig.bones
  const top: 'L' | 'R' = rig.mirrorW > 0.5 ? 'L' : 'R', low: 'L' | 'R' = top === 'L' ? 'R' : 'L'
  const aim = bearing(rig, x, z)
  const turn = Math.max(-0.7, Math.min(0.7, aim))
  const q = new THREE.Quaternion()
  const spin = (b: THREE.Bone, a: number): void => {
    const pq = b.parent!.getWorldQuaternion(new THREE.Quaternion())
    b.quaternion.premultiply(q.setFromAxisAngle(Y.clone().applyQuaternion(pq.invert()), a))
    b.updateMatrixWorld(true)
  }
  spin(B.chest, turn * 0.5 * w)
  spin(B.neck, turn * 0.5 * w)
  const e = B.chest.matrixWorld.elements, r = rig.root.matrixWorld.elements
  const chest = wrap(Math.atan2(e[8]!, e[10]!) - Math.atan2(r[8]!, r[10]!))
  const side = low === 'L' ? 1 : -1
  if (how === 'finger') {
    const off = wrap(aim - chest) * side
    const beat = Math.exp(-(((t - 2.62) / 0.1) ** 2))
    arm(rig, low, chest + side * Math.max(-POINT.across, Math.min(POINT.out, off)), 1, beat, w, [new THREE.Vector3(side * 0.3, -0.9, 0.1), new THREE.Vector3(0, 0, 1)])
    return
  }
  // the stick: the glove at his helmet's height with the elbow bent out in front, the shaft straight up out of it, shaken twice
  const shake = 0.12 * Math.sin((t - 2.3) * 15) * w
  const S = new THREE.Vector3()
  const u = new THREE.Vector3(-side * 0.62, -0.05 + shake, 0.72).applyAxisAngle(Y, chest).normalize()
  const f = new THREE.Vector3(-side * 0.02, 0.96, 0.2).applyAxisAngle(Y, chest).normalize()
  const E = u.clone().multiplyScalar(rig.dims.upperArm), W = E.clone().addScaledVector(f, rig.dims.forearm)
  const qu = new THREE.Quaternion(), qf = new THREE.Quaternion()
  limbQuats(S, E, W, new THREE.Vector3(-side * 0.6, -0.6, 0.3).applyAxisAngle(Y, chest), 1, qu, qf)
  setIn(rig, B[`upperarm_${top}`], qu, w)
  setIn(rig, B[`forearm_${top}`], qf, w)
  setIn(rig, B[`hand_${top}`], qf, w)
  // the low glove lets go and rides at his hip
  const lu = new THREE.Vector3(side * 0.35, -0.92, 0.1).applyAxisAngle(Y, chest).normalize(), lf = new THREE.Vector3(-side * 0.15, -0.35, 0.9).applyAxisAngle(Y, chest).normalize()
  limbQuats(S, lu.clone().multiplyScalar(rig.dims.upperArm), lu.clone().multiplyScalar(rig.dims.upperArm).addScaledVector(lf, rig.dims.forearm), new THREE.Vector3(side * 0.4, -0.4, -0.9), 1, qu, qf)
  setIn(rig, B[`upperarm_${low}`], qu, w)
  setIn(rig, B[`forearm_${low}`], qf, w)
  setIn(rig, B[`hand_${low}`], qf, w)
  liftStick(rig, top, new THREE.Vector3(-side * 0.22, 0.95, 0.2).applyAxisAngle(Y, chest).normalize(), w)
  rig.settleTwist()
}

/** The blade end of the shaft swung to `up` (root frame) by `w`, the glove sliding down it a little so he can hold it up. */
export function liftStick(rig: AthleteRig, h: 'L' | 'R', up: THREE.Vector3, w: number): void {
  const B = rig.bones, inv = rig.root.matrixWorld.clone().invert()
  const m = inv.clone().multiply(B.stick.matrixWorld)
  const dir = new THREE.Vector3().setFromMatrixColumn(m, 1).normalize()
  const want = up.clone().negate()
  // (round by the front of him, never through his body)
  const axis = new THREE.Vector3().crossVectors(dir, want)
  if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0)
  const q = new THREE.Quaternion().setFromAxisAngle(axis.normalize(), dir.angleTo(want) * w)
  B.stick.quaternion.premultiply(q)
  const to = dir.applyQuaternion(q)
  const palm = B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone()).applyMatrix4(inv)
  B.stick.position.copy(palm).addScaledVector(to, -(rig.dims.stickLen - 0.3 - 1.5 * w))
  B.stick_blade.position.copy(B.stick.position)
  B.stick.updateMatrixWorld(true)
  B.stick_blade.updateMatrixWorld(true)
}
