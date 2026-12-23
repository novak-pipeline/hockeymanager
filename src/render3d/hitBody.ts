/**
 * A body check read from the broadcast camera (docs/PHYSICS-HITS.md "Reading from the broadcast camera"): what the two
 * trunks do, over the clips and under the ragdoll. The hitter sinks onto his legs before contact and comes up
 * through the man; the man hit who stays up is thrown the way he was pushed, as far as the hit was hard, over
 * planted skates, and comes back. The clips alone rock him the same way whichever side he is hit from.
 *
 * Pure functions of the time from the hit (so a seek or a replay reads the same), plus the bend itself. Only the
 * trunk, the hips and the legs: the rig root (the sim's position and speed) and the arms are not touched.
 */

import * as THREE from 'three'
import type { AthleteRig } from './athlete'
import { braceRig } from './netFront'
import { nearestBoards } from './rinkShape'

export const HIT_BODY = {
  /** The hitter: from this long before contact (s), how far he sinks (ft, and more with force), and his drive through it (rad). */
  loadS: 0.5,
  sinkFt: 0.3,
  sinkForceFt: 0.3,
  coil: 0.1,
  drive: 0.1,
  driveForce: 0.14,
  outS: 0.7,
  /** The man hit, on his feet: trunk lean along the push (rad), hips carried along it (ft), knees giving (ft). */
  lean: 0.2,
  leanForce: 1.5,
  leanMax: 0.95,
  shiftFt: 0.15,
  shiftForceFt: 1.3,
  shiftMax: 0.8,
  giveFt: 0.08,
  giveForceFt: 0.45,
  /** The furthest off upright his trunk goes along the push (rad). */
  foldMax: 1.2,
  /** The hitter's own share of the blow (`jolt`, 0..1): his trunk whips on over his stopped hips (rad), then he is knocked back off the man (rad, ft). */
  whip: 0.3,
  recoil: 0.34,
  recoilFt: 0.75,
  /** He is there this soon after contact (s, sooner the harder), and back this much later (s, and more with force). */
  inS: 0.16,
  inForceS: 0.06,
  backS: 0.45,
  backForceS: 0.6,
  /** His head and trunk stop this short of the glass (ft). */
  glassFt: 0.75,
  /** The two roots at the moment of contact, along the push (ft): the hitter behind the man hit, never past or through him. */
  apartFt: 2.65,
  /** Chest to chest along the push at contact (ft): shoulder into him, not trunk through trunk; the hitter's hips go up to meetFt either way for it. */
  chestFt: 1.2,
  meetFt: 0.7,
} as const

/** One hit as the stream tells it (game s; world ft, where the man hit was; force 0..1; `push` = the engine's contact line). */
export interface HitBeat { t: number; x: number; z: number; by: string; on: string; force: number; knockdown: boolean; pinned: boolean; battle: boolean; push?: { x: number; z: number }; vBy?: number; vOn?: number }

/** The bend this frame: lean (rad) and hips shift (ft) along the push, hips down and skates out (ft). */
export interface HitBend { lean: number; shift: number; drop: number; widen: number }

/** The speed (ft/s) the two men met at, along the push: a man skating into it adds his own, one going away takes his off. */
export const closingOf = (h: Pick<HitBeat, 'force' | 'vBy' | 'vOn'>): number => h.vBy === undefined ? 4 + 24 * h.force : Math.max(0, h.vBy - (h.vOn ?? 0))

/** How hard the HITTER feels it (0..1): the speed they met at, more when he brought it himself. A glide into a man is nothing. */
export function joltOf(h: Pick<HitBeat, 'force' | 'battle' | 'vBy' | 'vOn'>): number {
  if (h.battle) return 0
  const own = h.vBy === undefined ? 0.5 : ss(4, 24, h.vBy)
  return ss(6, 32, closingOf(h)) * (0.6 + 0.4 * own)
}

/** How far a man knocked down is thrown, against the usual fall: by the speed they met at. */
export const throwOf = (h: Pick<HitBeat, 'force' | 'vBy' | 'vOn'>): number => 0.7 + 0.65 * ss(8, 38, closingOf(h))

const ss = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** How long after a hit of this force the man hit is still moving (s). */
export const bendEnd = (force: number): number => HIT_BODY.inS + HIT_BODY.backS + HIT_BODY.backForceS * force

/** The hitter `u` s from contact (< 0 = before): down on his legs, then up and through. */
export function hitterBend(u: number, h: Pick<HitBeat, 'force' | 'battle' | 'vBy' | 'vOn'>): HitBend | null {
  const H = HIT_BODY
  if (u <= -H.loadS || u >= H.outS) return null
  const k = h.battle ? 0.5 : 1
  const load = ss(-H.loadS, -0.16, u) * (1 - ss(-0.1, 0.2, u))
  const thru = ss(-0.14, 0.08, u) * (1 - ss(0.14, H.outS, u))
  // the blow comes back through him: hips stopped, trunk on over them, then knocked back off his man
  const j = joltOf(h)
  const whip = j * H.whip * ss(-0.03, 0.09, u) * (1 - ss(0.1, 0.26, u))
  const back = j * ss(0.09, 0.27, u) * (1 - ss(0.3, H.outS, u))
  return { lean: k * ((H.drive + H.driveForce * h.force) * thru * (1 - 0.5 * back) - H.coil * load) + whip - H.recoil * back, shift: -H.recoilFt * back, drop: k * (H.sinkFt + H.sinkForceFt * h.force) * Math.max(load, 0.35 * thru), widen: 0.22 * k * Math.max(load, thru) }
}

/** How much the hitter's hips see to the gap `u` s from contact (0..1). */
export const meetWeight = (u: number): number => ss(-0.22, -0.02, u) * (1 - ss(0.12, 0.45, u))

/** Residual overlap after both men have leaned and the followers have settled.
 * Back the checker out along the contact normal, leaving the puck side fixed. */
export function checkClearance(gap: number, u: number): number {
  return Math.min(1.1, Math.max(0, 1.62 - gap)) * (1 - ss(0.04, 0.2, Math.abs(u)))
}

/** The hitter's hips shift (ft along the push) that puts his chest chestFt off his man's, from the gap there is. */
export function meetShift(gapFt: number, u: number): number {
  const H = HIT_BODY
  // (once they have met he is not drawn back up to him: only held off)
  return Math.min(H.meetFt * (1 - ss(0.02, 0.14, u)), Math.max(-H.meetFt, gapFt - H.chestFt)) * meetWeight(u)
}

/** The man hit `u` s after contact, when he stays on his feet (a knockdown is the ragdoll's). */
export function hitBend(u: number, h: Pick<HitBeat, 'force' | 'knockdown'>): HitBend | null {
  const H = HIT_BODY
  if (h.knockdown || u <= 0 || u >= bendEnd(h.force)) return null
  const f = Math.min(1, Math.max(0, h.force))
  const w = ss(0, H.inS - H.inForceS * f, u) * (1 - ss(H.inS + 0.06, bendEnd(f), u))
  return { lean: Math.min(H.leanMax, H.lean + H.leanForce * f) * w, shift: Math.min(H.shiftMax, H.shiftFt + H.shiftForceFt * f) * w, drop: (H.giveFt + H.giveForceFt * f) * w, widen: 0.2 * w }
}

/**
 * The push (dx, dz) a man whose head is at (x, z) has room for before the glass: the part of it INTO the boards is cut to what
 * fits, the part along them stays. Its length (at most 1) scales the bend.
 */
export function glassRoom(x: number, z: number, dx: number, dz: number, b: HitBend): { x: number; z: number } {
  const nb = nearestBoards(x, z)
  const into = dx * nb.nx + dz * nb.nz
  if (into <= 0.05) return { x: dx, z: dz }
  // (his head is about 2.6 ft up his trunk from the hips)
  const need = (b.shift + 2.6 * Math.sin(Math.max(0, b.lean))) * into
  const room = Math.max(0, nb.dist - HIT_BODY.glassFt)
  const cut = need <= room ? 0 : into * (1 - room / need)
  return { x: dx - nb.nx * cut, z: dz - nb.nz * cut }
}

const _ax = new THREE.Vector3()
const _l = new THREE.Quaternion()
const _p = new THREE.Quaternion()
const _q = new THREE.Quaternion()

const _h = new THREE.Vector3()
const _n = new THREE.Vector3()

/**
 * Bend a posed rig (before its stick and hands are placed) along the world push (dx, dz), |d| = 1. `thrown`: the man
 * hit - cut to the room he has before the glass, from where his head is now. A skater is already bent well forward:
 * the lean stops where his trunk would be HIT_BODY.foldMax off upright along the push (he is carried over his
 * skates instead of folded face down to the ice).
 */
export function bendRig(rig: AthleteRig, dx: number, dz: number, b: HitBend, thrown = false): void {
  if (rig.goalie) return
  const B = rig.bones
  rig.root.updateMatrixWorld(true)
  _h.setFromMatrixPosition(B.hips.matrixWorld)
  _n.setFromMatrixPosition(B.neck.matrixWorld)
  let lean = b.lean
  if (lean > 0) {
    const now = Math.atan2((_n.x - _h.x) * dx + (_n.z - _h.z) * dz, Math.max(0.05, _n.y - _h.y))
    const room = Math.max(0, HIT_BODY.foldMax - now)
    // (eased into the stop: the bend comes and goes without a corner in it)
    lean = room * (1 - Math.exp(-lean / Math.max(room, 1e-3)))
  }
  // (hit from behind he is bent that way already: what his trunk cannot take goes into a lurch, hips on and knees giving)
  const lost = thrown ? Math.max(0, b.lean - lean) : 0
  const bend = { ...b, lean, shift: b.shift + 0.7 * lost, drop: b.drop + 0.35 * lost }
  if (thrown) {
    _n.setFromMatrixPosition(B.head.matrixWorld)
    const g = glassRoom(_n.x, _n.z, dx, dz, bend)
    dx = g.x
    dz = g.z
  }
  braceRig(rig, bend.drop, b.widen, 0, 1, { x: dx * bend.shift, z: dz * bend.shift })
  const k = Math.hypot(dx, dz)
  if (Math.abs(lean * k) < 1e-4) return
  _ax.set(dz / k, 0, -dx / k)
  for (const [bone, share] of [[B.spine, 0.6], [B.chest, 0.4]] as const) {
    bone.parent!.updateWorldMatrix(true, false)
    bone.parent!.getWorldQuaternion(_p)
    _l.setFromAxisAngle(_ax, lean * k * share)
    bone.quaternion.premultiply(_q.copy(_p).invert().multiply(_l).multiply(_p))
  }
  rig.root.updateMatrixWorld(true)
}
