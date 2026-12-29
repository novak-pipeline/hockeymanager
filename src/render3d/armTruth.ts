/**
 * What an arm does, in the numbers a doctor would use (docs/handoff/arms.md): how far the elbow bends, how far the forearm is
 * turned over, how the wrist bends forward, back and to the sides, and how deep the forearm is in his own trunk. The same
 * reading for OUR bones and for the man who is drawn (follow.ts), so a fault can be put down to the pose or to the carrying over.
 *
 * Frames: an arm that hangs has its bones along -y with the elbow's crease to +z and the palm facing the thigh. Degrees and feet.
 */
import * as THREE from 'three'

export interface ArmBones { S: THREE.Vector3; E: THREE.Vector3; W: THREE.Vector3; fore: THREE.Quaternion; hand: THREE.Quaternion; upper: THREE.Quaternion; chest: THREE.Matrix4 }
export interface ArmTruth {
  /** Elbow: 0 = straight. `back`: bent against its crease. */
  elbow: number; back: boolean
  /** The forearm turned over: + = palm to the front or up (supinated), - = to the back or down. */
  twist: number
  /** The wrist: + = toward the palm; + = toward the thumb. */
  flex: number; side: number
  /** How deep the forearm's middle is in his trunk (ft). */
  inside: number
  /** The upper arm behind his trunk (deg off the plane of his chest; under 0 = in front). */
  behind: number
  /**
   * Which way the forearm bends off the upper arm, seen from his chest (deg): 0 = to the front, 90 = straight in or out, 180 = to his back.
   * `back` cannot see it: the drawn upper arm is turned so that its crease fits the bend, whatever the bend (Max, 25 Dec: both pictures).
   */
  crease: number
}
/** What a man's arm does at most, a glove on it. */
export const ARM_MAX = { elbow: 145, twist: 80, flex: 60, side: 25, inside: 0.05 } as const
/** An upper arm further back than this (deg) with the elbow bent more than that is folded behind his back (Max, 25 Dec); a thigh out to the side no further than `thigh`. */
export const FOLDED = { behind: 30, elbow: 35, crease: 115, thigh: 45 } as const

const DEG = 180 / Math.PI, V = (): THREE.Vector3 => new THREE.Vector3()
export const TRUNK = { a: 0.72, b: 0.5, z: 0.02 }
const wrap = (a: number): number => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))

/** How deep the forearm from `E` to `W` is in his trunk (ft), under 0 = that far clear. `inv` takes a point into his chest's frame. */
export function trunkDepth(inv: THREE.Matrix4, E: THREE.Vector3, W: THREE.Vector3): number {
  const p = V()
  let deep = -1
  for (let k = 1; k <= 6; k++) {
    p.copy(E).lerp(W, k / 6).applyMatrix4(inv)
    if (p.y < -1.1 || p.y > 0.75) continue
    deep = Math.max(deep, (1 - Math.hypot(p.x / TRUNK.a, (p.z - TRUNK.z) / TRUNK.b)) * TRUNK.b)
  }
  return deep
}

/** `h` 1 = left, -1 = right. */
export function armTruth(b: ArmBones, h: 1 | -1): ArmTruth {
  const u = b.E.clone().sub(b.S).normalize(), f = b.W.clone().sub(b.E).normalize()
  const crease = new THREE.Vector3(0, 0, 1).applyQuaternion(b.upper), elbow = u.angleTo(f) * DEG
  const rel = b.fore.clone().invert().multiply(b.hand)
  const t = wrap(2 * Math.atan2(rel.y, rel.w))
  // (what is left when the turn about the forearm is taken out, seen from the hand)
  const v = new THREE.Vector3(0, 1, 0).applyQuaternion(rel.clone().invert()).negate()
  const off = Math.hypot(v.x, v.z), bend = off > 1e-6 ? (Math.atan2(off, -v.y) * DEG) / off : 0
  const inv = b.chest.clone().invert()
  const inside = Math.max(0, trunkDepth(inv, b.E, b.W))
  // v: up the forearm, off the hand's own line. The hand points where the forearm does when it is (0, -1, 0).
  const behind = -Math.asin(Math.max(-1, Math.min(1, u.clone().transformDirection(inv).z))) * DEG
  // (off the upper arm: where the forearm goes, and where the front of his chest is)
  const front = new THREE.Vector3(0, 0, 1).transformDirection(b.chest), across = front.clone().addScaledVector(u, -front.dot(u)), bent = f.clone().addScaledVector(u, -f.dot(u))
  const bends = across.length() < 0.35 || bent.length() < 0.1 ? 0 : bent.angleTo(across) * DEG
  return { elbow, behind, crease: bends, back: elbow > 8 && f.clone().addScaledVector(u, -u.dot(f)).normalize().dot(crease) < -0.5, twist: t * h * DEG, flex: v.x * h * bend, side: -v.z * bend, inside }
}
/** How far over what a man can do, 0 = none; 1 = a whole limit over. For putting the worst first. */
export const armOver = (a: ArmTruth): number =>
  Math.max(0, (a.elbow - ARM_MAX.elbow) / 40, a.back ? 1 : 0, (Math.abs(a.twist) - ARM_MAX.twist) / 60, (Math.abs(a.flex) - ARM_MAX.flex) / 40, (Math.abs(a.side) - ARM_MAX.side) / 40, (a.inside - ARM_MAX.inside) / 0.3)
