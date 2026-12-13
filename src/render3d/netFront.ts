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
  /** ...and a shove in time with nothing in particular: the hand works in and out this far (ft) at this rate (Hz). */
  shoveFt: 0.12,
  shoveHz: 1.6,
  /** The defender's blade goes on the forward's stick: this far toward the forward's blade from his own skates (share). */
  tieShare: 0.85,
  /** The forward's blade: on the ice this far in front of his skates (ft), toward the puck (nearer stands the stick up like a cane). */
  tipFt: 4.4,
  /** ...and this far to his side (ft; + = the side the renderer reckons his forehand). Measured, seed 3, 20 tie-ups:
   *  +1.3 put his low forearm through his own belly in 6.5% of tie frames, -1.8 in 2.6%; the stick then crosses
   *  in front of him, the way a man in front holds it to take a pass from the point. */
  tipSideFt: -1.8,
  /** The defender's blade is never nearer his own skates than this (ft). */
  bladeMinFt: 3.2,
  /** Root to root (ft): the defender leans in and has his glove on the forward fully at [0] and closer, not at all past [1]. */
  closeFt: [3.0, 4.0] as [number, number],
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
export function braceRig(rig: AthleteRig, drop: number, widen: number, lean: number, w: number): void {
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
  }
  B.hips.position.y -= drop * w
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

/** Shot blocks (the agent engine's `blockedShot`): who blocked it and when, in time order. */
export interface ShotBlock { id: string; t: number }
export function extractBlocks(stream: GameStream): ShotBlock[] {
  const out: ShotBlock[] = []
  for (const ev of stream) if (ev.type === 'blockedShot') out.push({ id: ev.blocker as string, t: playAbsT(ev) })
  return out.sort((a, b) => a.t - b.t)
}

/** A block: the man goes down into the lane - hips right down, skates wide, chest over the puck's line (ft, rad, s). */
export const BLOCK = { drop: 0.95, widen: 0.42, lean: 0.38, inS: 0.22, holdS: 0.25, outS: 0.55 } as const

/** 0..1: how far down `id` is for a block at `t` (down just before the puck gets there, up again after). */
export function blockWeight(blocks: readonly ShotBlock[], id: string, t: number): number {
  let w = 0
  for (const b of blocks) {
    if (b.t > t + BLOCK.inS) break
    if (b.id !== id || t > b.t + BLOCK.holdS + BLOCK.outS) continue
    const u = t < b.t ? 1 - (b.t - t) / BLOCK.inS : t < b.t + BLOCK.holdS ? 1 : 1 - (t - b.t - BLOCK.holdS) / BLOCK.outS
    const k = Math.min(1, Math.max(0, u))
    w = Math.max(w, k * k * (3 - 2 * k))
  }
  return w
}
