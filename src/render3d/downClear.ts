/**
 * A man on the ice keeps out of things (WORK-QUEUE 1d leftovers, 2026-12-23): his knees and skates stay on top of the ice as he
 * starts up, his stick turns in his glove so it lies beside him and not through his head or legs, and whoever is standing over
 * him stands beside him. Bodies are capsules in feet; swingRig.ts and the renderer call this on the finished pose.
 */
import * as THREE from 'three'
import type { AthleteRig, BoneName } from './athlete'
import { limbQuats } from './fightPose'
import { followSpring } from './footLock'
import { solveTwoBone } from './pose'

/** Off = as before 2026-12-23 (harness ?down=0). */
export const DOWN_CLEAR = { on: true }

export type Cap = { a: THREE.Vector3; b: THREE.Vector3; r: number }
const V = (): THREE.Vector3 => new THREE.Vector3()
const Q = (): THREE.Quaternion => new THREE.Quaternion()
const at = (rig: AthleteRig, n: BoneName): THREE.Vector3 => V().setFromMatrixPosition(rig.bones[n].matrixWorld)

/** Lowest a knee and an ankle go (ft): the pad and the boot's side lie on the ice. */
export const ON_ICE = { knee: 0.22, foot: 0.28 } as const
/** How the stick finds room: widest turn either way (rad), step of the search, what a turn costs against a foot of stick inside him, the spring. */
export const STICK_ROOM = { most: 1.9, step: 0.16, turnCost: 0.12, moveCost: 0.1, hl: 0.07, wrist: 0.6 } as const
/** Men over a man who is down: the most one is moved off him (ft), how much pads give, the spring (s), from when in the fall and how long after he is up. */
export const STAND_CLEAR = { most: 1.7, give: 0.06, hl: 0.09, fromS: 0.22, afterS: 0.5 } as const

/** Closest points of two segments: the gap from the first to the second (world), and its length. */
export function gapOf(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3, out: THREE.Vector3): number {
  const d1x = q1.x - p1.x, d1y = q1.y - p1.y, d1z = q1.z - p1.z
  const d2x = q2.x - p2.x, d2y = q2.y - p2.y, d2z = q2.z - p2.z
  const rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z
  const f = d2x * rx + d2y * ry + d2z * rz, b = d1x * d2x + d1y * d2y + d1z * d2z, c = d1x * rx + d1y * ry + d1z * rz
  const den = a * e - b * b
  const one = (x: number): number => Math.min(1, Math.max(0, x))
  let s = den > 1e-9 ? one((b * f - c * e) / den) : 0
  let t = (b * s + f) / (e || 1)
  if (t < 0) { t = 0; s = one(-c / (a || 1)) } else if (t > 1) { t = 1; s = one((b - c) / (a || 1)) }
  out.set(p2.x + d2x * t - p1.x - d1x * s, p2.y + d2y * t - p1.y - d1y * s, p2.z + d2z * t - p1.z - d1z * s)
  return out.length()
}

/** His trunk, head and legs as drawn (world). */
export function bodyCaps(rig: AthleteRig): Cap[] {
  const head = at(rig, 'head')
  const crown = V().setFromMatrixColumn(rig.bones.head.matrixWorld, 1).normalize().multiplyScalar(0.4).add(head)
  const out: Cap[] = [{ a: head, b: crown, r: 0.38 }, { a: at(rig, 'hips'), b: at(rig, 'neck'), r: 0.5 }]
  for (const h of ['L', 'R'] as const) {
    const k = at(rig, `shin_${h}`)
    out.push({ a: at(rig, `thigh_${h}`), b: k, r: 0.29 }, { a: k, b: at(rig, `foot_${h}`), r: 0.23 })
  }
  return out
}

/** A knee or skate the blend left under the ice is bent back up onto it; the hips and the way the boot points stay. */
export function legsOnIce(rig: AthleteRig): void {
  const B = rig.bones
  for (const h of ['L', 'R'] as const) {
    const H = at(rig, `thigh_${h}`), K = at(rig, `shin_${h}`), A = at(rig, `foot_${h}`)
    if (K.y >= ON_ICE.knee && A.y >= ON_ICE.foot) continue
    const boot = B[`foot_${h}`].getWorldQuaternion(Q())
    const hint = K.clone().sub(H.clone().add(A).multiplyScalar(0.5))
    if (hint.lengthSq() < 1e-4) hint.set(0, 1, 0)
    hint.normalize()
    A.y = Math.max(A.y, ON_ICE.foot)
    const pole = V()
    let knee = K
    // (the knee comes up round the line from hip to skate, no further than it has to)
    for (let i = 0; i <= 12; i++) {
      pole.copy(hint).lerp(UP, i / 12).normalize().multiplyScalar(3).add(H.clone().add(A).multiplyScalar(0.5))
      const s = solveTwoBone(H, A, rig.dims.thigh, rig.dims.shin, pole)
      knee = V().copy(s.elbow as THREE.Vector3)
      if (knee.y >= ON_ICE.knee || i === 12) { A.copy(s.hand as THREE.Vector3); break }
    }
    const qt = Q(), qs = Q()
    limbQuats(H, knee, A, pole.sub(H.clone().add(A).multiplyScalar(0.5)), -1, qt, qs)
    setWorldQuat(B[`thigh_${h}`], qt)
    setWorldQuat(B[`shin_${h}`], qs)
    setWorldQuat(B[`foot_${h}`], boot)
  }
}
const UP = new THREE.Vector3(0, 1, 0)

function setWorldQuat(bone: THREE.Bone, q: THREE.Quaternion): void {
  bone.quaternion.copy(bone.parent!.getWorldQuaternion(Q()).invert().multiply(q))
  bone.updateMatrixWorld(true)
}

/** How much of a stick from `palm` along `dir` (length `len`) is inside him (ft, summed; the head counts double). */
export function stickInside(palm: THREE.Vector3, dir: THREE.Vector3, len: number, caps: readonly Cap[], tmp = V()): number {
  // (the first half foot is his own glove)
  const a = palm.clone().addScaledVector(dir, 0.5), b = palm.clone().addScaledVector(dir, len)
  let s = 0
  caps.forEach((c, i) => { s += Math.max(0, c.r + 0.06 - gapOf(a, b, c.a, c.b, tmp)) * (i === 0 ? 2 : 1) })
  return s
}

/** The turn about the vertical (rad) that takes the stick clear of him, near where it is turned now. */
export function roomForStick(palm: THREE.Vector3, dir: THREE.Vector3, len: number, caps: readonly Cap[], now: number): number {
  let best = 0, least = Infinity
  const d = V(), tmp = V()
  const n = Math.round(STICK_ROOM.most / STICK_ROOM.step)
  for (let i = -n; i <= n; i++) {
    const a = i * STICK_ROOM.step
    const cost = stickInside(palm, d.copy(dir).applyAxisAngle(UP, a), len, caps, tmp) + STICK_ROOM.turnCost * Math.abs(a) + STICK_ROOM.moveCost * Math.abs(a - now)
    if (cost < least) { least = cost; best = a }
  }
  return best
}

/** Each man's turn of the stick while he is down: [turn, rate], and the frame it was last asked for. */
export class StickRoom {
  private readonly turn = new WeakMap<AthleteRig, { s: [number, number]; at: number }>()

  /** Turns the stick (and his wrist with it, as far as one goes) in glove `h`; `k` 0..1 = how much of that the pose wants. */
  apply(rig: AthleteRig, h: 'L' | 'R', len: number, k: number, dt: number, now: number): boolean {
    const B = rig.bones
    let st = this.turn.get(rig)
    if (!st || now - st.at > 0.25 || now < st.at) this.turn.set(rig, (st = { s: [0, 0], at: now }))
    st.at = now
    const palm = B[`hand_${h}`].localToWorld(rig.gripPalm[h].clone())
    const dir = V().setFromMatrixColumn(B.stick.matrixWorld, 1).normalize().negate()
    // (a stick near upright has no way to lie: leave it)
    const want = k > 0.01 && dir.y > -0.92 ? roomForStick(palm, dir, len, bodyCaps(rig), st.s[0]) * k : 0
    followSpring(st.s, want, STICK_ROOM.hl, dt)
    const a = st.s[0]
    if (Math.abs(a) < 0.01) return false
    const hand = B[`hand_${h}`]
    const w = Math.max(-STICK_ROOM.wrist, Math.min(STICK_ROOM.wrist, a))
    setWorldQuat(hand, hand.getWorldQuaternion(Q()).premultiply(Q().setFromAxisAngle(UP, w)))
    const by = Q().setFromAxisAngle(UP, a)
    setWorldQuat(B.stick, B.stick.getWorldQuaternion(Q()).premultiply(by))
    const to = hand.localToWorld(rig.gripPalm[h].clone()).addScaledVector(dir.applyAxisAngle(UP, a), len)
    B.stick.position.copy(B.stick.parent!.worldToLocal(to))
    B.stick_blade.position.copy(B.stick.position)
    B.stick.updateMatrixWorld(true)
    B.stick_blade.updateMatrixWorld(true)
    return true
  }
}

/** How far (over the ice) a man's body has to go to be out of the one lying there. */
export function wayClear(lying: readonly Cap[], man: readonly Cap[]): { x: number; z: number } {
  let x = 0, z = 0
  const g = V(), a = V(), b = V()
  for (let it = 0; it < 4; it++) {
    let deep = 0, gx = 0, gz = 0
    for (const m of man) {
      a.set(m.a.x + x, m.a.y, m.a.z + z)
      b.set(m.b.x + x, m.b.y, m.b.z + z)
      for (const c of lying) {
        const d = c.r + m.r - STAND_CLEAR.give - gapOf(c.a, c.b, a, b, g)
        if (d > deep) { deep = d; gx = g.x; gz = g.z }
      }
    }
    if (deep <= 0) break
    let l = Math.hypot(gx, gz)
    if (l < 0.08) {
      // right on top of him: off to the side the rest of the man is on
      const c = lying[1]!, m = man[1]!
      gx = m.a.x + x - (c.a.x + c.b.x) / 2; gz = m.a.z + z - (c.a.z + c.b.z) / 2
      l = Math.hypot(gx, gz) || 1
    }
    x += (gx / l) * (deep + 0.02)
    z += (gz / l) * (deep + 0.02)
  }
  const l = Math.hypot(x, z)
  if (l > STAND_CLEAR.most) { x *= STAND_CLEAR.most / l; z *= STAND_CLEAR.most / l }
  return { x, z }
}
