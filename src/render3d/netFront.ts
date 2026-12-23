/**
 * Net-front play in 3D (owner, 2026-12-07: "any shots / tie ups / scuffles in front of the net should look more
 * realistic, that's where most of the 'float around' weirdness happens").
 *
 * The agent engine plants a net-front tie-up (agentSim NET_FRONT): a `battle` event of kind 'netFront' names the
 * defender and the forward and how long both are committed (holdS); the sim holds the defender goal-side a
 * stick's grip off the forward, turned into him, and the forward on his spot facing the puck. This module turns
 * that into bodies that fight for the ice:
 *  - both men BRACE: hips down, skates wider, the knees taking the weight (`braceRig`, run over the clips before
 *    the stick is placed, so the hands and the stick come down with the body);
 *  - the defender leans INTO the forward, his bottom hand off the stick and in the forward's back
 *    (`backPoint`), his blade tying up the forward's stick (`tieBlade`);
 *  - the forward sits low with his blade on the ice for the tip, leaning back into the man behind him.
 * And at a rebound (a save the sim lets loose) the attackers next to the puck jab at it (`jabTarget`).
 * Pure apart from `braceRig` (bones); nothing here decides anything the sim did not.
 */
import * as THREE from 'three'
import type { GameStream } from '@domain'
import { playAbsT } from '@domain'
import type { AthleteRig } from './athlete'
import { solveTwoBone } from './pose'
import { limbQuats } from './fightPose'

export interface NetTie {
  /** The defender (goal-side) and the forward. */
  d: string
  f: string
  /** Playback seconds: the tie-up starts / is let go. */
  t0: number
  t1: number
}

/** The net-front tie-ups in a stream, in time order. */
export function extractNetTies(stream: GameStream): NetTie[] {
  const out: NetTie[] = []
  for (const ev of stream) {
    if (ev.type !== 'battle' || ev.kind !== 'netFront' || ev.players.length < 2) continue
    const t0 = playAbsT(ev)
    out.push({ d: ev.players[0] as string, f: ev.players[1] as string, t0, t1: t0 + (ev.holdS ?? ev.durationS ?? 1.3) })
  }
  return out.sort((a, b) => a.t0 - b.t0)
}

/** Rebound saves (the sim let the puck loose off the goalie): playback seconds, in order. */
export function extractRebounds(stream: GameStream): number[] {
  const out: number[] = []
  for (const ev of stream) if (ev.type === 'save' && ev.rebound) out.push(playAbsT(ev))
  return out.sort((a, b) => a - b)
}

/** How the tie-up reads (ft, rad, s). Mutable for the harness (`?nftie=key:value,...`). */
export const NET_TIE = {
  /** Ease into the tie-up / out of it (s). */
  inS: 0.22,
  outS: 0.35,
  /** Hips down (ft), each skate out to its side (ft), the trunk pitched forward (rad) - defender / forward. */
  dropD: 0.34,
  dropF: 0.3,
  widenD: 0.22,
  widenF: 0.3,
  leanD: 0.3,
  leanF: -0.02,
  /** The defender's glove on the forward's back: off the middle of his trunk toward the defender (ft), below the chest bone (ft). */
  backOut: 0.62,
  /** ...and across his back toward the defender's reaching shoulder, this share of that shoulder's offset. */
  backSide: 1.4,
  backDown: 0.35,
  /** The gloves' target off the other man's trunk (ft; the reach places the WRIST, the glove reaches past it, so a
   *  little inside the oval puts the glove on him): the defender's on the forward's back, the forward's on the
   *  defender. Measured, seed 3: +0.22 / +0.2 left engaged at 25%; -0.1 / -0.1 gives 51% with no forearm in a trunk added. */
  padD: -0.1,
  padF: -0.1,
  /** The forward's arm bar on the defender: this far under the defender's chest bone (ft), at this share of the tie's weight. */
  barDown: 0.15,
  barW: 0.85,
  /** No glove is sent further than this from its shoulder (ft; past it the arm locks out like a lance). */
  reachFt: 2.25,
  /** The reach's weight is the tie's closeness times this (capped at 1): fully on from a third of the way in. */
  reachGain: 3,
  /** ...and a shove in time with nothing in particular: the hand works in and out this far (ft) at this rate (Hz). */
  shoveFt: 0.12,
  shoveHz: 1.6,
  /** The fight for the ice (battleShove): hips driven into the other man (ft), the share of a shove the man taking it gives, the trunk
   *  behind it (rad), the knees with it (ft), and no hips closer than this root to root (ft). */
  driveFt: 0.35,
  /** Each man's weight over on the other between shoves (ft at most): the sim stands them a stick's grip apart. */
  overFt: 0.35,
  give: 0.75,
  driveLean: 0.16,
  driveDrop: 0.1,
  driveGapFt: 2.35,
  /** The defender's blade goes on the forward's stick: this far toward the forward's blade from his own skates (share). */
  tieShare: 0.85,
  /** The forward's blade: on the ice this far in front of his skates (ft), toward the puck (nearer stands the stick up like a cane). */
  tipFt: 4.4,
  /** ...and this far to his side (ft; + = the side the renderer reckons his forehand). Measured, seed 3, 20 tie-ups:
   *  +1.3 put his low forearm through his own belly in 6.5% of tie frames, -1.8 in 2.6%; the stick then crosses
   *  in front of him, the way a man in front holds it to take a pass from the point. */
  tipSideFt: -1.8,
  /** 1 = the blade goes out to the side away from the defender (size |tipSideFt|, softened over this many ft of his offset); 0 = always tipSideFt. */
  awaySide: 1,
  awaySoftFt: 0.8,
  /** The defender's blade is never nearer his own skates than this (ft). */
  bladeMinFt: 3.2,
  /** Root to root (ft): the defender leans in and has his glove on the forward fully at [0] and closer, not at all past [1]. */
  closeFt: [3.0, 4.0] as [number, number],
  /** ...but leans in only with this much room (root to root, ft): none at [0], fully from [1]. */
  roomFt: [2.2, 3.0] as [number, number],
}

/** 0..1: how far into the tie-up `t` is (eased in at the start, out at the end; 0 outside it). */
export function tieWeight(tie: NetTie, t: number): number {
  if (t <= tie.t0 - NET_TIE.inS * 0.5 || t >= tie.t1 + NET_TIE.outS) return 0
  const a = Math.min(1, Math.max(0, (t - tie.t0 + NET_TIE.inS * 0.5) / NET_TIE.inS))
  const b = Math.min(1, Math.max(0, (tie.t1 + NET_TIE.outS - t) / NET_TIE.outS))
  const k = Math.min(a, b)
  return k * k * (3 - 2 * k)
}

/** The tie-up `id` is in at `t` (the strongest if two overlap), his part in it and its weight. */
export function tieAt(ties: readonly NetTie[], id: string, t: number): { tie: NetTie; role: 'd' | 'f'; w: number } | null {
  let best: { tie: NetTie; role: 'd' | 'f'; w: number } | null = null
  // (ties are in time order: everything that can still be on started within the longest hold before t)
  let lo = 0
  let hi = ties.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (ties[m]!.t0 < t - 6) lo = m + 1
    else hi = m
  }
  for (let i = lo; i < ties.length && ties[i]!.t0 <= t + NET_TIE.inS; i++) {
    const tie = ties[i]!
    if (tie.d !== id && tie.f !== id) continue
    const w = tieWeight(tie, t)
    if (w > 0 && (!best || w > best.w)) best = { tie, role: tie.d === id ? 'd' : 'f', w }
  }
  return best
}

/** The push between the two men at `t`: > 0 the defender drives, < 0 the forward shoves back. Uneven, softer and rests, the same on every replay. */
export function battleShove(t: number): number {
  const w = 2 * Math.PI * 0.7 * t
  const s = Math.sin(w + 0.8 * Math.sin(0.41 * w)) * (0.75 + 0.25 * Math.sin(0.57 * w + 1))
  return s > 0 ? s : 0.7 * s
}

/** What the push does to a man `w` closed up: his hips along the line defender -> forward (ft), his trunk forward (rad), his knees (ft). */
export function shoveBody(role: 'd' | 'f', t: number, gapFt: number, closed: number): { along: number; lean: number; drop: number } {
  const N = NET_TIE
  // (the man taking it feels it a moment later)
  const p = battleShove(t)
  const felt = battleShove(t - 0.08)
  const mine = role === 'd' ? Math.max(0, p) : Math.max(0, -p)
  const his = role === 'd' ? Math.min(0, felt) : Math.max(0, felt)
  const room = Math.min(1, Math.max(0, (gapFt - N.driveGapFt) / 0.7))
  const fwd = role === 'd' ? 1 : -1
  return {
    along: closed * (fwd * Math.min(N.overFt, Math.max(0, (gapFt - N.driveGapFt) / 2)) + N.driveFt * (fwd * mine * room + his * N.give)),
    // (the forward has his back to him: he sits back into the man, and is tipped forward when he is driven)
    lean: closed * N.driveLean * (role === 'd' ? mine - 0.6 * Math.abs(his) : his - 0.8 * mine),
    drop: closed * N.driveDrop * (mine + 0.5 * Math.abs(his)),
  }
}

/** The defender's glove target: on the forward's back, between his shoulder blades and his belt, on the defender's side. */
export function backPoint(fChest: { x: number; y: number; z: number }, dChest: { x: number; z: number }, t: number, out: THREE.Vector3): THREE.Vector3 {
  const ux = dChest.x - fChest.x
  const uz = dChest.z - fChest.z
  const l = Math.hypot(ux, uz) || 1
  const shove = NET_TIE.shoveFt * 0.5 * (1 - Math.cos(2 * Math.PI * NET_TIE.shoveHz * t))
  const o = NET_TIE.backOut - shove
  return out.set(fChest.x + (ux / l) * o, fChest.y - NET_TIE.backDown, fChest.z + (uz / l) * o)
}

const _hip = new THREE.Vector3()
const _ank = new THREE.Vector3()
const _fq = new THREE.Quaternion()
const _wt = new THREE.Quaternion()
const _ws = new THREE.Quaternion()
const _pq = new THREE.Quaternion()
const _inv = new THREE.Matrix4()
const _ax = new THREE.Vector3(1, 0, 0)
const _q = new THREE.Quaternion()

/**
 * A man braced for contact: hips `drop` ft lower, each skate `widen` ft further out to its side, the trunk pitched
 * `lean` rad (forward +), all scaled by `w`. Runs on the posed bones before the stick is placed (athlete.ts
 * `preStick`), in his own frame, so it is the same whichever way he shoots (the pose is mirrored afterwards).
 * The legs are solved from the lowered hips onto the planted skates, knees out over the toes.
 */
const _ax2 = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
export function braceRig(rig: AthleteRig, drop: number, widen: number, lean: number, w: number, shift?: { x: number; z: number }, flat = 0, kickL = 0): void {
  if (w <= 0.001 || rig.goalie) return
  const B = rig.bones
  const r = rig.root
  r.updateMatrixWorld(true)
  _inv.copy(r.matrixWorld).invert()
  // the skates where the clips put them (root space), each moved out to its side
  const ank = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  const footQ = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }
  for (const h of ['L', 'R'] as const) {
    ank[h].setFromMatrixPosition(B[`foot_${h}`].matrixWorld)
    B[`foot_${h}`].getWorldQuaternion(footQ[h])
    ank[h].applyMatrix4(_inv)
    // (+x is his left in his own frame)
    ank[h].x += (h === 'L' ? 1 : -1) * widen * w
    // (the skate he rides is on the ice, wherever his stride had it)
    if (h === 'R' && kickL > 0) ank[h].y -= Math.max(0, ank[h].y - rig.dims.skate) * Math.min(1, kickL / 0.25) * w
    if (h === 'L' && kickL > 0) {
      // the back skate up off the ice behind him, toe down (a shot's follow-through: strokeBody.ts; left-shot terms, mirrored after)
      ank[h].y += kickL * w
      ank[h].z -= kickL * 1.3 * w
      footQ[h].multiply(_q.setFromAxisAngle(_ax, kickL * 1.4 * w))
    }
    if (flat > 0) {
      // the skate flat on its blade, its own heading kept (a clip keyed up on his toes)
      const f = _ax2.set(0, 0, 1).applyQuaternion(footQ[h])
      footQ[h].slerp(_q.setFromAxisAngle(_up, Math.atan2(f.x, f.z)), flat)
      ank[h].y += (rig.dims.skate - ank[h].y) * flat
    }
  }
  B.hips.position.y -= drop * w
  if (shift) {
    // (world feet, over the skates: the legs below reach back to them)
    const c = Math.cos(r.rotation.y)
    const s = Math.sin(r.rotation.y)
    B.hips.position.x += (shift.x * c - shift.z * s) * w
    B.hips.position.z += (shift.x * s + shift.z * c) * w
  }
  if (Math.abs(lean) > 1e-4) {
    B.spine.quaternion.multiply(_q.setFromAxisAngle(_ax, lean * 0.6 * w))
    B.chest.quaternion.multiply(_q.setFromAxisAngle(_ax, lean * 0.4 * w))
    // the head stays up on the play
    B.neck.quaternion.multiply(_q.setFromAxisAngle(_ax, -lean * 0.6 * w))
  }
  r.updateMatrixWorld(true)
  const d = rig.dims
  const yaw = r.rotation.y
  const fwd = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw))
  for (const h of ['L', 'R'] as const) {
    const thigh = B[`thigh_${h}`]
    const shin = B[`shin_${h}`]
    const foot = B[`foot_${h}`]
    _hip.setFromMatrixPosition(thigh.matrixWorld)
    _ank.copy(ank[h]).applyMatrix4(r.matrixWorld)
    // (never asked past a nearly straight leg: the hips only came down, so this is the clips' own reach or less)
    const reach = 0.985 * (d.thigh + d.shin)
    const off = _ank.clone().sub(_hip)
    if (off.length() > reach) _ank.copy(_hip).addScaledVector(off.normalize(), reach)
    const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(h === 'L' ? 0.35 : -0.35)
    const hint = fwd.clone().add(side).normalize()
    const pole = _hip.clone().add(_ank).multiplyScalar(0.5).addScaledVector(hint, 3)
    const s = solveTwoBone(_hip, _ank, d.thigh, d.shin, pole)
    const knee = new THREE.Vector3(s.elbow.x, s.elbow.y, s.elbow.z)
    const end = new THREE.Vector3(s.hand.x, s.hand.y, s.hand.z)
    limbQuats(_hip, knee, end, hint, -1, _wt, _ws)
    thigh.quaternion.copy(thigh.parent!.getWorldQuaternion(_pq).invert()).multiply(_wt)
    shin.quaternion.copy(_fq.copy(_wt).invert()).multiply(_ws)
    // the skate keeps its own heading and lie on the ice
    foot.quaternion.copy(_fq.copy(_ws).invert()).multiply(footQ[h])
    r.updateMatrixWorld(true)
  }
}

/**
 * A rebound's jab: where the blade of a man going at the loose puck aims at `t` (s since the save), on the line
 * from his skates to the puck - short of it and onto it again, two or three stabs a second.
 */
export function jabTarget(px: number, pz: number, mx: number, mz: number, since: number): { x: number; z: number } {
  const dx = px - mx
  const dz = pz - mz
  const l = Math.hypot(dx, dz) || 1
  const stab = 0.55 * Math.max(0, Math.sin(2 * Math.PI * 2.6 * since))
  return { x: px - (dx / l) * stab, z: pz - (dz / l) * stab }
}

/** A rebound is played at: the save was this recent (s). */
export const REBOUND_JAB_S = 1.3
/** ...by a man this near the loose puck (ft). */
export const REBOUND_JAB_FT = 6
/** ...and in front of him: no further round than this off his facing (rad); a puck behind him is not jabbed at. */
export const REBOUND_JAB_ARC = 1.7

/** Shot blocks (the agent engine's `blockedShot`): who blocked it and when, in time order; `dive` = he laid out in the lane. */
export interface ShotBlock { id: string; t: number; dive?: boolean }
export function extractBlocks(stream: GameStream): ShotBlock[] {
  const out: ShotBlock[] = []
  for (const ev of stream) if (ev.type === 'blockedShot') out.push({ id: ev.blocker as string, t: playAbsT(ev), ...(ev.dive ? { dive: true } : {}) })
  return out.sort((a, b) => a.t - b.t)
}

/** A block: the man goes down into the lane - hips right down, skates wide, chest over the puck's line (ft, rad, s). */
export const BLOCK = { drop: 0.95, widen: 0.42, lean: 0.38, inS: 0.22, holdS: 0.25, outS: 0.55 } as const
/**
 * A DIVING block (BlockedShotEvent.dive, 2026-12-13: well out from the shooter, the blocker moving): he lays out -
 * hips as low as the legs let them, skates far apart, the trunk pitched toward the ice over the lane - goes down a
 * beat earlier and stays down longer (the get-up from the ice).
 */
export const DIVE = { drop: 1.55, widen: 0.75, lean: 0.95, inS: 0.3, holdS: 0.45, outS: 0.9 } as const

/** How far down `id` is for a block at `t` (0..1; down just before the puck gets there, up again after) and whether it is a dive. */
export function blockAt(blocks: readonly ShotBlock[], id: string, t: number): { w: number; dive: boolean } {
  let w = 0
  let dive = false
  for (const b of blocks) {
    const P = b.dive ? DIVE : BLOCK
    if (b.t > t + DIVE.inS) break
    if (b.id !== id || t > b.t + P.holdS + P.outS || t < b.t - P.inS) continue
    const u = t < b.t ? 1 - (b.t - t) / P.inS : t < b.t + P.holdS ? 1 : 1 - (t - b.t - P.holdS) / P.outS
    const k = Math.min(1, Math.max(0, u))
    const v = k * k * (3 - 2 * k)
    if (v > w) { w = v; dive = !!b.dive }
  }
  return { w, dive }
}

/** 0..1: how far down `id` is for a block at `t` (blockAt's weight). */
export function blockWeight(blocks: readonly ShotBlock[], id: string, t: number): number {
  return blockAt(blocks, id, t).w
}

// ── arms that stay out of bodies (2026-12-13, second round) ──────────────────────────────────────────────────
// The first round put the defender's glove on the forward's back and the forward's blade out to one side: engaged
// went 7.6% -> 47.9% of tie frames, but a forearm through the OTHER man 3.1% -> 6.0% and through his OWN trunk
// 0% -> 4.7%. Every reach is now aimed at the near SURFACE of the other man's trunk, tried at full weight and
// backed off until neither forearm is inside a trunk (`trunkGap`, the probe's own oval), and a low hand whose
// forearm still crosses his own belly slides along the shaft until it does not.

/** A trunk as the net-front probe sees it: an oval this wide (x) and deep (z) round the chest bone, from the hips to the neck (ft). */
export const TRUNK = { rx: 0.6, rz: 0.4, below: 0.1 } as const

const _ce = new THREE.Vector3()
const _cx = new THREE.Vector3()
const _cy = new THREE.Vector3()
const _cz = new THREE.Vector3()
const _d = new THREE.Vector3()
const _hp = new THREE.Vector3()
const _np = new THREE.Vector3()

/** Signed distance (ft) of world point `q` outside `rig`'s trunk; under 0 = inside (the probe's measure). */
export function trunkGap(rig: AthleteRig, q: THREE.Vector3): number {
  const B = rig.bones
  const e = B.chest.matrixWorld.elements
  _ce.set(e[12], e[13], e[14])
  _cx.set(e[0], e[1], e[2])
  _cy.set(e[4], e[5], e[6])
  _cz.set(e[8], e[9], e[10])
  const lo = _d.setFromMatrixPosition(B.hips.matrixWorld).sub(_ce).dot(_cy) - TRUNK.below
  const hi = _d.setFromMatrixPosition(B.neck.matrixWorld).sub(_ce).dot(_cy)
  _d.copy(q).sub(_ce)
  const x = _d.dot(_cx)
  const y = _d.dot(_cy)
  const z = _d.dot(_cz)
  const radial = (Math.sqrt((x / TRUNK.rx) ** 2 + (z / TRUNK.rz) ** 2) - 1) * 0.5
  const vert = y < lo ? lo - y : y > hi ? y - hi : 0
  return vert > 0 ? Math.max(vert, radial) : radial
}

/**
 * The near surface of `rig`'s trunk as seen from `from` (world): the point on his oval toward `from`, `pad` ft out
 * (a glove's thickness), at `drop` ft under his chest bone. A glove aimed here lands ON him, not through him.
 */
export function trunkSurface(rig: AthleteRig, from: THREE.Vector3, pad: number, drop: number, out: THREE.Vector3): THREE.Vector3 {
  const e = rig.bones.chest.matrixWorld.elements
  _ce.set(e[12], e[13], e[14])
  _cx.set(e[0], e[1], e[2])
  _cy.set(e[4], e[5], e[6])
  _cz.set(e[8], e[9], e[10])
  _d.copy(from).sub(_ce)
  let x = _d.dot(_cx)
  let z = _d.dot(_cz)
  const l = Math.hypot(x / TRUNK.rx, z / TRUNK.rz) || 1
  x /= l
  z /= l
  // out along the oval's normal by `pad`
  const nx = x / (TRUNK.rx * TRUNK.rx)
  const nz = z / (TRUNK.rz * TRUNK.rz)
  const nl = Math.hypot(nx, nz) || 1
  x += (nx / nl) * pad
  z += (nz / nl) * pad
  // (back to world: the frame's axes carry the bone's scale, and x / z were read off them)
  const sx = _cx.lengthSq() || 1
  const sy = _cy.length() || 1
  const sz = _cz.lengthSq() || 1
  return out.copy(_ce).addScaledVector(_cx, x / sx).addScaledVector(_cy, -drop / sy).addScaledVector(_cz, z / sz)
}

/** The deepest a man's forearm (elbow to glove, sampled from `from` of the way) goes into `body`'s trunk (ft; > 0 = inside). */
export function forearmDepth(rig: AthleteRig, h: 'L' | 'R', body: AthleteRig, from = 0): number {
  _hp.setFromMatrixPosition(rig.bones[`hand_${h}`].matrixWorld)
  _np.setFromMatrixPosition(rig.bones[`forearm_${h}`].matrixWorld)
  let worst = -Infinity
  const q = new THREE.Vector3()
  for (let s = from; s <= 6; s++) worst = Math.max(worst, -trunkGap(body, q.copy(_np).lerp(_hp, s / 6)))
  return worst
}

/** Clear of a trunk by this much (ft) counts as out of it (the probe calls a forearm "through" at 0.12 ft in). */
export const ARM_CLEAR_FT = 0.02

/** The arm's bones, kept so a reach that ends inside a body can be taken back. */
export function saveArm(rig: AthleteRig, h: 'L' | 'R'): THREE.Quaternion[] {
  const B = rig.bones
  return [B[`upperarm_${h}`], B[`forearm_${h}`], B[`hand_${h}`]].map((b) => b.quaternion.clone())
}
export function restoreArm(rig: AthleteRig, h: 'L' | 'R', q: THREE.Quaternion[]): void {
  const B = rig.bones
  ;[B[`upperarm_${h}`], B[`forearm_${h}`], B[`hand_${h}`]].forEach((b, i) => b.quaternion.copy(q[i]!))
  rig.root.updateMatrixWorld(true)
  rig.settleTwist()
}

/** The arm is clear of his own trunk and of `other`'s. */
export function armClear(rig: AthleteRig, h: 'L' | 'R', other: AthleteRig | null): boolean {
  if (forearmDepth(rig, h, rig, 2) > -ARM_CLEAR_FT) return false
  return !other || forearmDepth(rig, h, other, 0) <= -ARM_CLEAR_FT
}

/**
 * Reach `rig`'s `h` glove from where it is toward `target` by weight `w`, backing off (2/3, 1/3) until the forearm is
 * clear of both trunks; nothing at all if no weight is clear. Returns the weight it kept.
 */
export function reachClear(rig: AthleteRig, h: 'L' | 'R', target: THREE.Vector3, w: number, other: AthleteRig | null): number {
  const keep = saveArm(rig, h)
  const now = new THREE.Vector3().setFromMatrixPosition(rig.bones[`hand_${h}`].matrixWorld)
  for (const k of [1, 2 / 3, 1 / 3]) {
    rig.reachHand(h, now.clone().lerp(target, w * k))
    if (armClear(rig, h, other)) return w * k
    restoreArm(rig, h, keep)
  }
  return 0
}

/**
 * A glove on the stick whose forearm is through his own trunk (or the other man's) slides along the shaft - up
 * toward the top hand or down toward the blade, nearest first - to the first spot it is clear. Returns true if it
 * had to move and found a spot (false: left as it was).
 */
export function clearLowHand(rig: AthleteRig, h: 'L' | 'R', other: AthleteRig | null): boolean {
  if (armClear(rig, h, other)) return false
  const B = rig.bones
  const st = B.stick
  if (st.scale.x < 0.5) return false
  const e = st.matrixWorld.elements
  const heel = new THREE.Vector3(e[12], e[13], e[14])
  const up = new THREE.Vector3(e[4], e[5], e[6]).normalize()
  const hand = new THREE.Vector3().setFromMatrixPosition(B[`hand_${h}`].matrixWorld)
  const s0 = hand.clone().sub(heel).dot(up)
  const keep = saveArm(rig, h)
  const len = rig.dims.stickLen
  for (const ds of [0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2]) {
    const s = s0 + ds
    if (s < 1.2 || s > len - 0.6) continue
    rig.reachHand(h, heel.clone().addScaledVector(up, s))
    if (armClear(rig, h, other)) return true
    restoreArm(rig, h, keep)
  }
  return false
}
