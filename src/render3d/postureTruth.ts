/**
 * Posture truth: how a DRAWN skater stands and holds his stick, measured from
 * the posed bones in world space (never from what the code meant to do). Feeds
 * the VT28 viewer-truth detector.
 *
 * The owner, 2026-11-04 ("the way they hold the stick and hunch over still
 * looks bad"; docs/3D-JANK-RUBRIC.md line 12): skaters folded near 90° at the
 * waist with the head down by the knees, the stick hanging vertical by the
 * skates like a cane, hands up at the helmet with no stick in view. A real
 * skater's torso leans ~25-45° from vertical, his head is up, his knees bend
 * ~100-120° with the hips above them; the shaft runs forward and down at
 * ~35-55° to the ice, the blade flat 1.5-2.5 ft ahead of the skates, the top
 * hand near the front of the hip.
 *
 * Angles in degrees, lengths in feet.
 */

import * as THREE from 'three'
import type { AthleteRig } from './athlete'

export interface PostureSample {
  /** Torso (mid-hip joints → neck base) from vertical. */
  torso: number
  /** Face direction below the horizontal (+ = looking down). */
  head: number
  /** Interior knee angle of the more bent leg (180 = straight). */
  knee: number
  /** Mean interior knee angle of both legs. */
  kneeAvg: number
  /** Hip joints above the knees (ft; < 0 = squatting, the hips below the knees). */
  hipOverKnee: number
  /** The shaft's angle to the ice (90 = vertical, a cane). */
  shaft: number
  /** Blade centre ahead of the skates' midpoint, along his heading (ft). */
  bladeAhead: number
  /** Blade centre height off the ice (ft). */
  bladeY: number
  /** Top hand's palm height above the ice, and above his hip joints (ft). */
  topY: number
  topOverHip: number
  /** No stick in hand: the stick hidden, the top hand off the shaft, or the hands up by the head. */
  noStick: boolean
  /**
   * Arms (rubric line 14, "arms / stick bending in ways they shouldnt"):
   * interior elbow angle per arm (180 = straight), whether either elbow bends
   * BACKWARD (against its crease), the worst wrist bend off the forearm's line
   * (beyond the rest angle), the worst twist about the forearm (elbow → wrist
   * roll; a candy wrapper past ~110°), and each palm's distance from the shaft.
   */
  elbowL: number
  elbowR: number
  elbowBack: boolean
  wrist: number
  twist: number
  palmOffTop: number
  palmOffLow: number
  /** The drawn stick's heel-to-knob length (ft): a rigid stick never changes it. */
  stickLen: number
}

/** The rubric's targets turned into per-frame bounds (VT28 judges shares of frames against them). */
export const POSTURE = {
  /** Torso lean band (a hair wider than the 25-45° target: a glide stands a little taller, a hard push folds a little more). */
  torsoMin: 18,
  torsoMax: 52,
  /** Folded: the hunch the owner flagged. */
  torsoFold: 60,
  /** Head: looking down more than this is the head-by-the-knees read. */
  headDownMax: 40,
  /** Knee (interior) of the bent leg: hockey bend, not standing straight, not sitting. */
  kneeMin: 90,
  kneeMax: 140,
  /** Shaft to the ice: forward and down, never a cane. */
  shaftMin: 25,
  shaftMax: 62,
  /** Cane: a shaft steeper than this. */
  shaftCane: 72,
  /** Blade ahead of the skates (two-handed carry). */
  bladeAheadMin: 1.0,
  bladeAheadMax: 3.6,
  /** The top hand stays below his hips + this (near the front of the hip, never by the helmet). */
  topOverHipMax: 1.2,
  /** A hand further than this from the shaft is off it. */
  offShaftFt: 0.5,
  /** Arms: an elbow never straighter than this past a lock, nor folded tighter than this. */
  elbowMin: 35,
  /** An elbow bent backward by more than this (deg off straight, against the crease) is hyperextended. */
  elbowBackDeg: 8,
  /** The wrist off the forearm's line, beyond its rest angle. */
  wristMax: 75,
  /** Twist about the forearm (deg). */
  twistMax: 110,
  /** A gripping palm within this of the shaft (~2 in). */
  palmOnFt: 0.17,
} as const

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()
const _c = new THREE.Vector3()
const _d = new THREE.Vector3()
const _e = new THREE.Vector3()
const _f = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _inv = new THREE.Matrix4()
const DEG = 180 / Math.PI

function knee(hip: THREE.Vector3, k: THREE.Vector3, ankle: THREE.Vector3): number {
  _e.copy(hip).sub(k)
  _f.copy(ankle).sub(k)
  return _e.angleTo(_f) * DEG
}

/** Twist (deg) of a local rotation about a unit axis (swing-twist decomposition). */
export function twistAbout(q: THREE.Quaternion, axis: THREE.Vector3): number {
  const p = q.x * axis.x + q.y * axis.y + q.z * axis.z
  const l = Math.hypot(q.w, p)
  if (l < 1e-9) return 180
  return 2 * Math.acos(Math.min(1, Math.abs(q.w) / l)) * DEG
}

/** One arm's joints: interior elbow angle, backward bend, wrist bend, forearm/wrist twist. */
function armJoints(rig: AthleteRig, h: 'L' | 'R'): { elbow: number; back: boolean; wrist: number; twist: number } {
  const B = rig.bones
  const upper = B[`upperarm_${h}`]
  const fore = B[`forearm_${h}`]
  const hand = B[`hand_${h}`]
  const S = upper.getWorldPosition(new THREE.Vector3())
  const E = fore.getWorldPosition(new THREE.Vector3())
  const W = hand.getWorldPosition(new THREE.Vector3())
  const u = E.clone().sub(S).normalize()
  const f = W.clone().sub(E).normalize()
  const elbow = 180 - u.angleTo(f) * DEG
  // the crease: the upper arm's rest +Z (the elbow bends toward it on every rig)
  const crease = new THREE.Vector3(0, 0, 1).applyQuaternion(upper.getWorldQuaternion(new THREE.Quaternion()))
  const perp = f.clone().addScaledVector(u, -u.dot(f))
  const back = 180 - elbow > POSTURE.elbowBackDeg && perp.dot(crease) < -0.5 * perp.length()
  // the forearm's own axis in its frame, and the hand's rest axis (the same line)
  const fa = hand.position.clone().normalize()
  const wrist = fa.clone().applyQuaternion(hand.quaternion).angleTo(fa) * DEG
  const twist = Math.max(twistAbout(hand.quaternion, fa), twistAbout(fore.quaternion, fa))
  return { elbow, back, wrist, twist }
}

/** Measure a posed skater rig (after apply(); bones' world matrices current). Null for goalies. */
export function measurePosture(rig: AthleteRig): PostureSample | null {
  if (rig.goalie) return null
  const B = rig.bones
  rig.root.updateMatrixWorld(true)
  const w = (b: THREE.Bone, out: THREE.Vector3) => b.getWorldPosition(out)
  const hipL = w(B.thigh_L, new THREE.Vector3())
  const hipR = w(B.thigh_R, new THREE.Vector3())
  const kneeL = w(B.shin_L, new THREE.Vector3())
  const kneeR = w(B.shin_R, new THREE.Vector3())
  const ankL = w(B.foot_L, new THREE.Vector3())
  const ankR = w(B.foot_R, new THREE.Vector3())
  const hipMid = _a.copy(hipL).add(hipR).multiplyScalar(0.5)
  const neck = w(B.neck, _b)
  const up = _c.copy(neck).sub(hipMid)
  const torso = Math.acos(Math.max(-1, Math.min(1, up.y / (up.length() || 1)))) * DEG
  // the face: the head bone's rest +Z (rest frames are identity in root space: his front)
  const face = _d.set(0, 0, 1).applyQuaternion(B.head.getWorldQuaternion(_q))
  const head = Math.asin(Math.max(-1, Math.min(1, -face.y))) * DEG
  const kL = knee(hipL, kneeL, ankL)
  const kR = knee(hipR, kneeR, ankR)
  const hipY = (hipL.y + hipR.y) / 2
  const hipOverKnee = hipY - (kneeL.y + kneeR.y) / 2
  // the stick: +Y of the stick bone runs heel → knob
  const sq = B.stick.getWorldQuaternion(new THREE.Quaternion())
  const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(sq).normalize()
  const shaft = Math.asin(Math.min(1, Math.abs(dir.y))) * DEG
  const heel = B.stick.getWorldPosition(new THREE.Vector3())
  const blade = rig.bladeWorld()?.clone() ?? heel.clone()
  // ahead of the skates along his heading (root +Z)
  _inv.copy(rig.root.matrixWorld).invert()
  const bl = blade.clone().applyMatrix4(_inv)
  const sk = ankL.clone().add(ankR).multiplyScalar(0.5).applyMatrix4(_inv)
  const bladeAhead = bl.z - sk.z
  const topSide: 'L' | 'R' = rig.topHand === B.hand_L ? 'L' : 'R'
  const top = B[`hand_${topSide}`].localToWorld(new THREE.Vector3().copy(rig.gripPalm[topSide]))
  const len = rig.dims.stickLen
  const tt = Math.min(len, Math.max(0, top.clone().sub(heel).dot(dir)))
  const off = top.distanceTo(heel.clone().addScaledVector(dir, tt))
  const headY = w(B.head, new THREE.Vector3()).y
  const shown = rig.root.visible && (rig.stick ? rig.stick.shaft.visible && rig.stick.shaft.parent !== null : true)
  const noStick = !shown || off > POSTURE.offShaftFt || top.y > headY - 0.4
  const lowSide: 'L' | 'R' = topSide === 'L' ? 'R' : 'L'
  const low = B[`hand_${lowSide}`].localToWorld(new THREE.Vector3().copy(rig.gripPalm[lowSide]))
  const tl = Math.min(len, Math.max(0, low.clone().sub(heel).dot(dir)))
  const offLow = low.distanceTo(heel.clone().addScaledVector(dir, tl))
  const arms = { L: armJoints(rig, 'L'), R: armJoints(rig, 'R') }
  return {
    elbowL: arms.L.elbow,
    elbowR: arms.R.elbow,
    elbowBack: arms.L.back || arms.R.back,
    wrist: Math.max(arms.L.wrist, arms.R.wrist),
    twist: Math.max(arms.L.twist, arms.R.twist),
    palmOffTop: off,
    palmOffLow: offLow,
    stickLen: B.stick.localToWorld(new THREE.Vector3(0, rig.stick ? rig.stick.len : len, 0)).distanceTo(heel),
    torso,
    head,
    knee: Math.min(kL, kR),
    kneeAvg: (kL + kR) / 2,
    hipOverKnee,
    shaft,
    bladeAhead,
    bladeY: blade.y,
    topY: top.y,
    topOverHip: top.y - hipY,
    noStick,
  }
}
