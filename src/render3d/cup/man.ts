/**
 * A man of the scenes after a game (the handshake line, the Cup): his whole body as numbers, how one body turns into another, and
 * the numbers on his bones. His own frame throughout: +x his left, +y up, +z the way he faces, feet. A hand can be told a place in
 * the building instead (the other man's hand, a handle of the Cup). Every arm is solved with its elbow bent; no arm is ever straight.
 */
import * as THREE from 'three'
import type { AthleteRig } from '../athlete'
import { keyWhole } from '../swingRig'
import { setIn } from '../pointCelly'
import type { Fingers } from '../officialHands'
import { armTo, handFrame, solveArm } from './hand'

export type V3 = [number, number, number]
export interface Spot { x: number; z: number; yaw: number }
export interface Arm {
  /** The palm. */
  at: V3
  /** Which way the elbow goes from the shoulder. */
  out: V3
  /** The way the palm looks (none = as the forearm brings it). */
  palm?: V3
  /** The way its fingers go (none = on along the forearm, as far as the palm allows). */
  fingers?: V3
  /** The most this arm opens, as a share of its length (none = REACH; one that hangs is straighter). */
  reach?: number
  /** How this hand is held (none = as the body says). */
  hand?: Fingers
  /** A place in the building (rink ft) the palm is on by `k` (0..1), and the ways palm and fingers look there. `closed`: it is what his fist is round. */
  world?: { p: V3; k: number; palm?: V3; fingers?: V3; closed?: boolean }
}
export interface Body {
  /** Hips: x y z yaw. */
  hip: [number, number, number, number]
  /** Chest: yaw, pitch (+ forward), roll. */
  trunk: V3
  /** Eyes: yaw, down. */
  look: [number, number]
  /** His hips let down on one side (rad, + = his right side lower). */
  list?: number
  /** How straight a leg of his may get, as a share of its length (none = a skater's, which keeps a bend). */
  straight?: number
  /** Skates (the ankle): x y z yaw tip. */
  footL: [number, number, number, number, number]
  footR: [number, number, number, number, number]
  /** Which way a knee points when it is not over its toes (kneeling). */
  kneeL?: V3
  kneeR?: V3
  L: Arm
  R: Arm
  /** How much of his hips, trunk and legs is this body (1) and how much his own skating (0). */
  whole: number
  /** His hands are closed (round a handle, up in the air). */
  fists?: boolean
  /** How each hand is held, where that is not said by the two below. */
  hands?: { L?: Fingers; R?: Fingers }
  /** ... or this one has a finger out. */
  point?: 'L' | 'R'
}
/** How high the ankle is over a blade flat on the ice. */
export const ANKLE = 0.77

const mix = (a: number, b: number, k: number): number => a + (b - a) * k
const mixN = <T extends readonly number[]>(a: T, b: T, k: number): T => a.map((v, i) => mix(v, b[i]!, k)) as unknown as T
const opt = (a: V3 | undefined, b: V3 | undefined, k: number): V3 | undefined => (a && b ? mixN(a, b, k) : k < 0.5 ? a : b)
function mixArm(a: Arm, b: Arm, k: number): Arm {
  const palm = opt(a.palm, b.palm, k), fingers = opt(a.fingers, b.fingers, k), wa = a.world, wb = b.world
  // (a place in the building belongs to one of the two: it comes and goes by weight, it is never averaged with another)
  const world = wa && wb ? (k < 0.5 ? { ...wa, k: wa.k * (1 - 2 * k) } : { ...wb, k: wb.k * (2 * k - 1) }) : wa ? { ...wa, k: wa.k * (1 - k) } : wb ? { ...wb, k: wb.k * k } : undefined
  return { at: mixN(a.at, b.at, k), out: mixN(a.out, b.out, k), ...(palm ? { palm } : {}), ...(fingers ? { fingers } : {}), ...((k < 0.5 ? a : b).hand ? { hand: (k < 0.5 ? a : b).hand! } : {}), ...(world ? { world } : {}), ...(a.reach || b.reach ? { reach: mix(a.reach ?? REACH, b.reach ?? REACH, k) } : {}) }
}
/** One body on its way to another. */
export function mixBody(a: Body, b: Body, k: number): Body {
  if (k <= 0) return a
  if (k >= 1) return b
  const list = mix(a.list ?? 0, b.list ?? 0, k), straight = a.straight || b.straight ? mix(a.straight ?? 0.985, b.straight ?? 0.985, k) : undefined
  const kneeL = opt(a.kneeL, b.kneeL, k), kneeR = opt(a.kneeR, b.kneeR, k)
  return {
    hip: mixN(a.hip, b.hip, k), trunk: mixN(a.trunk, b.trunk, k), look: mixN(a.look, b.look, k), footL: mixN(a.footL, b.footL, k), footR: mixN(a.footR, b.footR, k),
    ...(list ? { list } : {}), ...(straight ? { straight } : {}), ...(kneeL ? { kneeL } : {}), ...(kneeR ? { kneeR } : {}), L: mixArm(a.L, b.L, k), R: mixArm(a.R, b.R, k), whole: mix(a.whole, b.whole, k), ...((k < 0.5 ? a : b).hands ? { hands: (k < 0.5 ? a : b).hands! } : {}), ...((k < 0.5 ? a : b).fists ? { fists: true } : {}), ...((k < 0.5 ? a : b).point ? { point: (k < 0.5 ? a : b).point! } : {}),
  }
}
export const ease = (a: number, b: number, x: number): number => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
/** A number of his own (0..1) that never changes. */
export const own = (id: string, k: number): number => { let h = 2166136261 ^ Math.imul(k, 2654435761); for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^ (h >>> 16)) >>> 0) / 4294967296 }
/** From his own frame into the building. */
export const inRink = (m: Spot, p: V3): V3 => { const c = Math.cos(m.yaw), s = Math.sin(m.yaw); return [m.x + p[0] * c + p[2] * s, p[1], m.z - p[0] * s + p[2] * c] }
/** The bearing of a spot off the way he faces (+ = his left). */
export const bearing = (m: Spot, x: number, z: number): number => { const a = Math.atan2(x - m.x, z - m.z) - m.yaw; return Math.atan2(Math.sin(a), Math.cos(a)) }

/** An arm is never opened past this share of its length: a bend shows in every elbow. */
export const REACH = 0.93
const v3 = (a: readonly number[]): THREE.Vector3 => new THREE.Vector3(a[0], a[1], a[2])
function armOn(rig: AthleteRig, h: 'L' | 'R', arm: Arm): void {
  const B = rig.bones, inv = rig.root.matrixWorld.clone().invert(), S = new THREE.Vector3().setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(inv)
  const at = v3(arm.at), w = arm.world && arm.world.k > 0 ? arm.world : null
  let palm = arm.palm ? v3(arm.palm) : null, fingers = arm.fingers ? v3(arm.fingers) : null, fk = fingers ? 1 : 0
  if (w) {
    at.lerp(v3(w.p).applyMatrix4(inv), w.k)
    if (w.palm) { const q = v3(w.palm).normalize().transformDirection(inv); palm = palm ? palm.normalize().lerp(q, w.k) : q }
    if (w.fingers) { const q = v3(w.fingers).normalize().transformDirection(inv); fingers = fingers ? fingers.normalize().lerp(q, w.k) : q; fk = fk ? 1 : w.k }
  }
  // (on the arm that is in the picture: the bought skater's shoulder, bones and wrist are not where ours are)
  const his = rig.ownArm(h), chest = B.chest.getWorldQuaternion(new THREE.Quaternion()).premultiply(rig.root.getWorldQuaternion(new THREE.Quaternion()).invert()), from = his ? his.S.clone().applyQuaternion(chest).add(S) : S
  const goal = { at, palm, fingers, fk, closed: w?.closed ? w.k : 0, slack: w ? 0.75 * Math.min(1, 6 * w.k * (1 - w.k)) : 0, out: v3(arm.out).normalize() }, s = solveArm(from, goal, his?.a ?? rig.dims.upperArm, his?.b ?? rig.dims.forearm, arm.reach ?? REACH, handFrame(rig, h), h, his?.W)
  const elbow = s.elbow.clone().sub(from)
  // (ours then only has to bring the hand there)
  if (his) { const { upper, fore } = armTo(S, s.wrist.clone().sub(his.W.applyQuaternion(s.hand)), elbow, rig.dims.upperArm, rig.dims.forearm); s.upper = upper; s.fore = fore }
  // (what it was told to be on, for scripts/dev/render3d-harness/drawn-hands.js)
  if (w && w.k > 0.98) (rig.root.userData.holds ??= {})[h] = { p: w.p, palm: w.palm, closed: !!w.closed, miss: s.miss, over: s.over }
  setIn(rig, B[`upperarm_${h}`], s.upper, 1)
  setIn(rig, B[`forearm_${h}`], s.fore, 1)
  setIn(rig, B[`hand_${h}`], s.hand, 1)
  rig.posed(h, elbow)
}

/** The body on his bones: over whatever the frame had posed. */
export function wear(rig: AthleteRig, p: Body): void {
  if (rig.goalie) return
  const m = rig.mirrorW > 0.5 ? -1 : 1
  const foot = (f: Body['footL']): number[] => [f[0] * m, f[1], f[2], f[3] * m, f[4]], knee = (k: V3 | undefined): number[] | undefined => k && [k[0] * m, k[1], k[2]]
  const [back, front] = m > 0 ? [p.footL, p.footR] : [p.footR, p.footL], [kb, kf] = m > 0 ? [p.kneeL, p.kneeR] : [p.kneeR, p.kneeL]
  rig.root.userData.holds = undefined
  rig.root.updateMatrixWorld(true)
  // (swingRig.ts takes the left shot's frame)
  if (p.whole > 0.001) keyWhole(rig, {
    hip: [p.hip[0] * m, p.hip[1], p.hip[2], p.hip[3] * m], trunk: [p.trunk[0] * m, p.trunk[1], p.trunk[2] * m], look: [p.look[0] * m, p.look[1]],
    ...(p.list ? { pelvis: [p.trunk[1] * 0.3, p.list * m] as [number, number] } : {}), ...(p.straight ? { straight: p.straight } : {}),
    back: foot(back), front: foot(front), ...(kb ? { kneeBack: knee(kb)! } : {}), ...(kf ? { kneeFront: knee(kf)! } : {}),
  }, p.whole)
  armOn(rig, 'L', p.L)
  armOn(rig, 'R', p.R)
  rig.settleTwist()
}
