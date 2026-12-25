/**
 * Fights in 3D as a two-man interaction (the script and the maths are
 * fightMotion.ts; this writes the bones). The old fight was two solo clips
 * played on two men who happened to stand near each other: a grab that held
 * nothing, a punch thrown at the air. Here the pair is posed TOGETHER, from the
 * sim's beats, every frame:
 *
 *   - the pair's frame: its middle and line come from the sim's two men
 *     (smoothed); the solver stands them a bent arm's reach apart on it (the
 *     sim's own 2.6 ft put chest inside chest), closer in a tie-up;
 *   - each man is posed whole: skates planted on the ice (they shuffle after
 *     the body in short steps, legs by IK), pelvis, torso and head from a few
 *     keyed poses, a landed punch rocks the head and trunk of the man hit;
 *   - the hands have TARGETS ON THE OTHER MAN: the grab hand on his sweater at
 *     the collar, the punching fist on his helmet at the beat (or past it as he
 *     slips), both arms round him in a tie-up. Arms by two-bone IK, elbows kept
 *     inside a natural range.
 *
 * Order in a frame (rink3dRenderer.ts, the `FIGHT-POSE hook` lines):
 *   begin()   before the skaters are posed: which fight, the pair's frame;
 *   pose(rig) right after a fighter's AthleteRig.apply(), before the hit
 *             physics: his root, legs, trunk (so a fall starts from this pose);
 *   finish()  once both are posed: heads and hands onto the other man, and
 *             settleTwist() last.
 * A man the ragdoll owns (the fall) is left to it. Reads only what the stream
 * decided; a seek or a replay shows the same fight.
 */

import * as THREE from 'three'
import type { AthleteRig, BoneName } from './athlete'
import { clearOf, type StagedFight } from './fightChoreo'
import { FIST_REACH, bareFists, wearsWhole } from './fightGear'
import { solveTwoBone } from './pose'
import { loadRapier } from './hitPhysics'
import { PunchBody } from './punchPhysics'
import {
  BODY_POSES, STANCE, bodyAt, clinchWeight, evalTrack, fatigue, footHome, gapAt, hitShake, newFoot, otherSide, pairDrift, pairTurn, reachAt,
  scriptFight, slipAt, smoothstep, solverWeights, stepFeet, workBody,
  type ArmPose, type BodyParams, type FightScript, type FightSide, type FootSpot, type FootState, type Hand, type HitShake, type Key, type PunchPlan,
} from './fightMotion'

type V = THREE.Vector3
type Q = THREE.Quaternion
const v3 = (x = 0, y = 0, z = 0): V => new THREE.Vector3(x, y, z)
const AX = v3(1, 0, 0)
const AY = v3(0, 1, 0)
const AZ = v3(0, 0, 1)
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const _m = new THREE.Matrix4()
const _qa = new THREE.Quaternion()
const _qb = new THREE.Quaternion()
const _qc = new THREE.Quaternion()
const _qd = new THREE.Quaternion()

/** Elbow range the arms are kept in (deg), and the knee's straightest. */
export const LIMB = { elbowMin: 34, elbowMax: 162, legMax: 0.985 } as const
/** A helmet (ft) and the fist that meets it; the head's middle in its bone's frame. */
const HEAD_R = 0.36
const FIST_R = 0.1
const HEAD_C = v3(0, 0.3, 0.05)
/** Tied up they stand this near, root to root (ft). */
const CLINCH_GAP = 2.0
/** Hip joints above the ice in the stance, as a share of the straight leg. */
const STANCE_LEG = 0.93
/** Holding the sweater the elbow sits at about this (deg): the pair stands that reach apart. */
const HOLD_ELBOW = 112
/** A hold stretched past this (deg) draws the two men together (the arm is a rope, not a rod). */
const HOLD_TAUT = 150
/** The lean's shares: pelvis, lower back, chest. */
const LEAN_SHARE = [0.42, 0.33, 0.25] as const
/** A man standing keeps his skates this far from the body of the man who is down (ft), moving at most this fast. */
const CLEAR_FT = 2.3
const CLEAR_SPEED = 6
/** The gloves are on the ice this long after the drop (fightChoreo.ts fightProps): from then the hands are bare. */
export const GLOVES_OFF_S = 0.4
/** The most a taut hold draws the pair together (ft). */
const PULL_MAX = 0.7
/** The most the hips go after a punch that would fall short (ft). */
const LUNGE_MAX = 0.5

/** Arm targets, from the shoulder joint in the chest's frame: [out to that arm's side, up, forward] (ft). */
const ARM = {
  // (the rear fist rides in front of its own shoulder at the cheek, clear of the other man's arm to this collar)
  guard: { L: [-0.1, 0.24, 1.02], R: [0.1, 0.4, 0.6] },
  // (loaded: the fist up beside the helmet with the elbow drawn back; in front of the chin; out wide)
  cock: { overhand: [-0.03, 0.62, 0.12], straight: [-0.08, 0.42, 0.58], hook: [0.45, 0.25, 0.5], uppercut: [0.3, -0.5, 0.52] },
  low: [0.05, -0.32, 0.78],
  apart: [0.18, -1.0, 0.38],
  /** On the other man, from HIS shoulder joint: the collar on the near side; behind his neck (over his shoulder); his far shoulder blade (under his arm). */
  hold: [-0.24, -0.03, 0.37],
  tieL: [-0.26, 0.2, -0.3],
  tieR: [0.04, -0.45, -0.5],
} as const
/**
 * Elbow hints, same axes but LEVEL (up is up, forward is the way the chest faces
 * over the ice): in the chest's own frame a forward lean tipped "back" up over
 * the head, and a cocked elbow stood above the helmet.
 */
const POLE = {
  guard: [0.35, -1, -0.15], hold: [0.6, -1, 0], low: [0.6, -1, -0.2], apart: [0.5, -1, -0.5],
  cock: { overhand: [0.7, 0.1, -1], straight: [0.25, -1, -0.2], hook: [1, -0.1, -0.5], uppercut: [0.5, -0.2, -1] },
  strike: { overhand: [0.9, 0.55, -0.2], straight: [0.6, -0.6, 0], hook: [1, 0.15, 0.1], uppercut: [0.55, -1, 0.1] },
  tieL: [0.8, 0.45, 0], tieR: [0.9, -0.6, -0.2],
} as const
/** Where a punch meets the helmet: toward the puncher, toward the side it comes from, up. */
const LAND = { overhand: [0.7, 0.5, 0.45], straight: [0.95, 0.2, 0.1], hook: [0.4, 0.9, 0.05], uppercut: [0.72, 0.18, -0.67] } as const
/** A punch that misses passes this far beside the helmet's middle, or stops this far short of it (ft). */
const MISS_SIDE = 0.9
const MISS_SHORT = 0.82
const MISS_OVER = 0.9
/** Spent arms: the guard fist comes down this far by the end (ft). */
const GUARD_DROP = 0.14
/** A missed punch's fist keeps this far from the middle of the helmet it missed (ft). */
const MISS_CLEAR = HEAD_R + FIST_R + 0.16
/** A slipping skate goes this far out to its own side and back (ft), and turns this much (rad). */
const SLIP_FT = { out: 0.34, back: 0.26, yaw: 0.28 } as const

/**
 * World rotations of a two-bone limb whose bones run along their own -Y and
 * hinge about X (the convention of athlete.ts aimArm): `sign` +1 folds the
 * lower bone toward the upper's +Z (an arm), -1 toward its -Z (a leg). `hint`
 * is the way the joint points (it settles the hinge when the limb is straight).
 */
export function limbQuats(S: V, E: V, W: V, hint: V, sign: 1 | -1, upper: Q, lower: Q): void {
  const u = E.clone().sub(S).normalize()
  const f = W.clone().sub(E).normalize()
  const away = hint.clone().addScaledVector(u, -hint.dot(u)).multiplyScalar(-1)
  if (away.lengthSq() < 1e-8) away.set(0, 0, 1).addScaledVector(u, -u.z)
  away.normalize()
  const d = f.clone().addScaledVector(u, -f.dot(u)).addScaledVector(away, 0.08)
  const z = d.normalize().multiplyScalar(sign)
  const y = u.clone().negate()
  const x = y.clone().cross(z).normalize()
  z.copy(x).cross(y)
  upper.setFromRotationMatrix(_m.makeBasis(x, y, z))
  const y2 = f.clone().negate()
  const z2 = x.clone().cross(y2).normalize()
  lower.setFromRotationMatrix(_m.makeBasis(x, y2, z2))
}

/** A man lying on the ice (his hips are down): where his body is over it, for everyone else to keep off. Empty if he is up. */
export function lyingPoints(rig: AthleteRig): Array<{ x: number; z: number }> {
  const B = rig.bones
  if (!rig.visible || B.hips.matrixWorld.elements[13]! > LYING_HIPS_FT) return []
  const out: Array<{ x: number; z: number }> = []
  for (const n of LYING_BONES) {
    const e = B[n].matrixWorld.elements
    if (e[13]! < LYING_HIPS_FT) out.push({ x: e[12]!, z: e[14]! })
  }
  return out
}
const LYING_HIPS_FT = 2.1
const LYING_BONES: readonly BoneName[] = ['hips', 'spine', 'chest', 'head', 'shin_L', 'shin_R', 'foot_L', 'foot_R', 'forearm_L', 'forearm_R', 'hand_L', 'hand_R']

/** The bones the solver writes on a fighter. */
const LOWER: readonly BoneName[] = ['hips', 'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R']
const TRUNK: readonly BoneName[] = ['spine', 'chest', 'shoulder_L', 'shoulder_R']
const UPPER: readonly BoneName[] = ['neck', 'head', 'upperarm_L', 'forearm_L', 'hand_L', 'upperarm_R', 'forearm_R', 'hand_R']
const ALL: readonly BoneName[] = [...LOWER, ...TRUNK, ...UPPER]
const TWISTS: readonly BoneName[] = ['uptwist_L', 'foretwist_L', 'uptwist_R', 'foretwist_R']
/** A fighter's sleeve twist bones turn no faster than this (rad/s): a flip of the twist read at a raised arm becomes a quick unwinding. */
const TWIST_RATE = 7
/** The neck's part of a head knocked round by a punch (the head bone takes the rest). */
const NECK_SHARE = 0.45
/** Fastest the neck or the head bone turns in a fight (rad/s; the motion probe's pop line is 12). */
const HEAD_RATE = 10.5
/** How quickly the eyes follow the other man (s). */
const LOOK_TAU = 0.1

interface Anchors {
  chest: THREE.Matrix4
  chestQ: Q
  /** The chest's heading alone (a turn about the vertical): the level frame the elbow hints are given in. */
  flatQ: Q
  head: V
  shoulder: Record<Hand, V>
}

interface Man {
  side: FightSide
  rig: AthleteRig
  wPose: number
  wRoot: number
  wUp: number
  /** Where the solver stands him and the way he faces (world). */
  x: number
  z: number
  yaw: number
  body: BodyParams
  shake: HitShake
  feet: Record<Hand, FootState> | null
  base: Map<BoneName, Q>
  /** Last frame's finished head and arms (stage one puts them back under the physics). */
  last: Map<BoneName, Q>
  hasLast: boolean
  posed: boolean
  /** His step back from the man who is down (ft, world). */
  clearX: number
  clearZ: number
  /** His punching shoulder short of its target last frame, and how far the hips went after it (ft). */
  lunge: number
  /** Where his eyes are (the other man's head, followed a beat behind). */
  look: V
  /** The sleeve twist bones as drawn last frame (they are rate-limited). */
  twist: Map<BoneName, Q>
  anchors: Anchors
  /** A punch on him as a physical impact: his trunk's chain and his stagger (punchPhysics.ts); null = the keyed rock. */
  phys: PunchBody | null
  /** The posed neck and head before the chain's share went on (its targets next frame). */
  neckC: Q
  headC: Q
  hasClean: boolean
  /** The neck and head as drawn last frame (their turn rate is capped). */
  drawnNeck: Q
  drawnHead: Q
  /** His fists (world) this frame and last, for the way a punch is travelling. */
  fist: Record<Hand, V>
  fistWas: Record<Hand, V>
  fistOk: boolean
}

// ── gloves off ────────────────────────────────────────────────────────────────

/**
 * A hockey glove down to a bare fist (a little under the 0.62 of the owner's
 * man in street clothes, owner_civilian.py: a closed fist is smaller than an
 * open hand), and the wrist left where its cuff was:
 * no wider than this at the hand (ft), a little wider up the forearm.
 */
export const BARE = { fist: 0.55, wrist: 0.09, wristUp: 0.2, wristMax: 0.125 } as const

/**
 * One glove vertex, bare: `p` in the body's bind space, `J` the wrist joint,
 * `a` the unit line of the forearm (elbow to wrist). The hand (past the wrist)
 * shrinks whole about the wrist; the cuff (up the forearm) keeps its place
 * along the arm and closes in to a wrist, so nothing is left floating round it.
 */
export function bareVertex(p: V, J: V, a: V, out: V): V {
  const d = out.copy(p).sub(J)
  const t = d.dot(a)
  if (t >= 0) return d.multiplyScalar(BARE.fist).add(J)
  d.addScaledVector(a, -t).multiplyScalar(BARE.fist)
  const r = d.length()
  const max = Math.min(BARE.wristMax, BARE.wrist + BARE.wristUp * -t)
  if (r > max) d.multiplyScalar(max / r)
  return d.addScaledVector(a, t).add(J)
}

interface Glove {
  /** The body's own positions, and the same with the gloves off (shared by every rig of that body). */
  gloved: THREE.BufferAttribute
  bare: THREE.BufferAttribute
  /** Normals and relief-map UVs to match: a bare fist shades as a smooth fist and reads the forehead's skin
   *  relief, not the glove's padded finger ridges (which read as ribs on a bare hand). Absent: none to swap. */
  glovedN?: THREE.BufferAttribute
  bareN?: THREE.BufferAttribute
  glovedUv1: THREE.BufferAttribute
  bareUv1: THREE.BufferAttribute
  idx: number[]
  u: number
  v: number
}
const gloveCache = new WeakMap<object, Glove | null>()
const bared = new WeakSet<AthleteRig>()
/** Rigs whose bare hands are in the geometry (an owner body), not in the hand bones' scale. */
const bareGeo = new WeakSet<AthleteRig>()

/**
 * An owner body's gloves, found once per shared body: the gear group's
 * triangles in the accessory quarter of its unwrap (u < 0.5, v >= 0.5: helmet,
 * gloves, skates) that hang on a hand or a forearm, cuff and all, less the
 * stick; and the texel of bare skin on his forehead (the face is the quarter
 * with u >= 0.5, v >= 0.5; owner_civilian.py reads the same texel for the
 * coaches' hands). The bare positions are a second buffer: no shared buffer is
 * written.
 */
function gloveOf(rig: AthleteRig): Glove | null {
  const geo = rig.mesh.geometry
  const P = geo.getAttribute('position') as THREE.BufferAttribute
  const known = gloveCache.get(P)
  if (known !== undefined) return known
  let hit: Glove | null = null
  const J = geo.getAttribute('skinIndex')
  const W = geo.getAttribute('skinWeight')
  const UV = geo.getAttribute('uv1')
  const gear = geo.groups.find((g) => g.materialIndex === 1)
  if (P && J && W && UV && gear && !geo.index) {
    const bones = rig.mesh.skeleton.bones
    const dom = (i: number): string => {
      let bone = -1
      let best = 0
      for (let c = 0; c < 4; c++) {
        const w = W.getComponent(i, c)
        if (w > best) { best = w; bone = J.getComponent(i, c) }
      }
      return bones[bone]?.name ?? ''
    }
    const sideOf = new Map<number, Hand>()
    const face: number[] = []
    for (let i = gear.start; i + 2 < gear.start + gear.count; i += 3) {
      const names = [dom(i), dom(i + 1), dom(i + 2)]
      const acc = UV.getX(i) < 0.5 && UV.getY(i) >= 0.5
      if (acc && !names.some((n) => n.startsWith('stick'))) {
        const arm = names.find((n) => n.startsWith('hand_') || n.startsWith('forearm_') || n.startsWith('foretwist_'))
        if (arm) for (let k = 0; k < 3; k++) sideOf.set(i + k, arm.endsWith('_L') ? 'L' : 'R')
      }
      for (let k = 0; k < 3; k++) if (names[k] === 'head' && UV.getX(i + k) >= 0.5 && UV.getY(i + k) >= 0.5) face.push(i + k)
    }
    if (sideOf.size && face.length) {
      const bind = rig.mesh.bindMatrix
      // (not bindMatrixInverse: an attached mesh keeps the inverse of its WORLD matrix there)
      const unbind = bind.clone().invert()
      const p = v3()
      let top = -Infinity
      let low = Infinity
      let front = -Infinity
      for (const i of face) {
        p.fromBufferAttribute(P, i).applyMatrix4(bind)
        top = Math.max(top, p.y)
        low = Math.min(low, p.y)
        front = Math.max(front, p.z)
      }
      const hh = top - low
      let u = 0
      let v = 0
      let n = 0
      for (const i of face) {
        p.fromBufferAttribute(P, i).applyMatrix4(bind)
        if (Math.abs(p.x) < 0.06 && p.y > top - 0.3 * hh && p.y < top - 0.18 * hh && p.z > front - 0.12) { u += UV.getX(i); v += UV.getY(i); n++ }
      }
      // the wrist joint and the forearm's line, in the positions' own space
      const joint = (name: string): V | null => {
        const bi = bones.findIndex((b) => b.name === name)
        const inv = rig.mesh.skeleton.boneInverses[bi]
        return inv ? v3().setFromMatrixPosition(_m.copy(inv).invert()).applyMatrix4(unbind) : null
      }
      const frame = (h: Hand): { J: V; a: V } | null => {
        const Jw = joint(`hand_${h}`)
        const E = joint(`forearm_${h}`)
        return Jw && E && Jw.distanceToSquared(E) > 1e-6 ? { J: Jw, a: Jw.clone().sub(E).normalize() } : null
      }
      const fr = { L: frame('L'), R: frame('R') }
      if (n > 0 && fr.L && fr.R) {
        const bare = new THREE.BufferAttribute(new Float32Array(P.array as Float32Array), 3)
        const N0 = geo.getAttribute('normal') as THREE.BufferAttribute | undefined
        const bareN = N0 ? new THREE.BufferAttribute(new Float32Array(N0.array as Float32Array), 3) : undefined
        const bareUv1 = new THREE.BufferAttribute(new Float32Array(UV.array as Float32Array), UV.itemSize)
        const nrm = v3()
        const q = v3()
        for (const [i, h] of sideOf) {
          bareVertex(p.fromBufferAttribute(P, i), fr[h]!.J, fr[h]!.a, q)
          // The glove has a squared cuff and raised protective finger pads.
          // Close those ridges into a rounded fist without moving the wrist.
          const { J, a } = fr[h]!
          q.sub(J)
          const t = q.dot(a)
          if (t > 0) {
            const transverse = Math.sqrt(Math.max(0, q.lengthSq() - t * t))
            const cap = 0.115 + 0.05 * Math.sin(Math.PI * Math.min(1, t / 0.31))
            const squeeze = Math.min(1, cap / (transverse || 1))
            const length = t > 0.21 ? 0.21 + 0.09 * Math.tanh((t - 0.21) / 0.09) : t
            q.multiplyScalar(squeeze).addScaledVector(a, length - t * squeeze)
          }
          // a fist's surface: out from the forearm's line along the knuckles, rounding over to the axis at the end
          const tt = q.dot(a)
          nrm.copy(q).addScaledVector(a, -tt)
          if (nrm.lengthSq() < 1e-8) nrm.copy(a)
          nrm.normalize().multiplyScalar(1 - Math.min(1, Math.max(0, (tt - 0.18) / 0.14))).addScaledVector(a, Math.min(1, Math.max(0, (tt - 0.18) / 0.14)) * (tt > 0 ? 1 : -1)).normalize()
          q.add(J)
          bare.setXYZ(i, q.x, q.y, q.z)
          if (bareN) bareN.setXYZ(i, nrm.x, nrm.y, nrm.z)
          bareUv1.setXY(i, u / n, v / n)
        }
        hit = { gloved: P, bare, ...(N0 && bareN ? { glovedN: N0, bareN } : {}), glovedUv1: UV as THREE.BufferAttribute, bareUv1, idx: [...sideOf.keys()], u: u / n, v: v / n }
        gloveCache.set(bare, hit)
      }
    }
  }
  gloveCache.set(P, hit)
  return hit
}

/**
 * Gloves off / back on for one rig. An owner body: this rig's geometry draws
 * the bare positions (the glove a fist, its cuff a wrist) and the glove's
 * verts take the forehead's skin texel in this rig's own UVs. Any other body:
 * the hand bones shrink the glove and it takes his skin colour. Idempotent; a
 * rig is always put back before it is another player's.
 */
export function bareHands(rig: AthleteRig, on: boolean): void {
  if (bared.has(rig) === on) return
  if (wearsWhole(rig)) {
    bareFists(rig, on)
    if (on) { bared.add(rig); bareGeo.add(rig) } else { bared.delete(rig); bareGeo.delete(rig) }
    return
  }
  const B = rig.bones
  const geo = rig.mesh.geometry
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute | undefined
  const uv1 = geo.getAttribute('uv1') as THREE.BufferAttribute | undefined
  const g = uv && uv1 && geo.groups.length ? gloveOf(rig) : null
  if (g && uv && uv1) {
    geo.setAttribute('position', on ? g.bare : g.gloved)
    if (g.bareN && g.glovedN) geo.setAttribute('normal', on ? g.bareN : g.glovedN)
    geo.setAttribute('uv1', on ? g.bareUv1 : g.glovedUv1)
    // (the colour UVs come back from the glove's own uv1, never from the bare copy)
    for (const i of g.idx) uv.setXY(i, on ? g.u : g.glovedUv1.getX(i), on ? g.v : g.glovedUv1.getY(i))
    uv.needsUpdate = true
    if (on) bareGeo.add(rig)
    else bareGeo.delete(rig)
  } else {
    const s = on ? BARE.fist : 1
    B.hand_L.scale.setScalar(s)
    B.hand_R.scale.setScalar(s)
    if (!(uv && uv1 && geo.groups.length)) {
      const o = { ...(rig.roleOverride ?? {}) }
      if (on) o.gloves = rig.skin
      else delete o.gloves
      rig.roleOverride = Object.keys(o).length ? o : null
      rig.recolor()
    }
  }
  if (on) bared.add(rig)
  else bared.delete(rig)
}

/** The hand's own size as drawn now (1 = gloved). */
function handScale(rig: AthleteRig): number {
  return bareGeo.has(rig) ? (wearsWhole(rig) ? FIST_REACH : BARE.fist) : 1
}

/** The pelvis, lower back and chest rotations of a body pose (their own frames, parent to child). */
function trunkQuats(P: BodyParams, hips: Q, spine: Q, chest: Q): void {
  const turn = P.yaw - P.hipYaw
  // (he leans from the hips: the pelvis takes the largest share, so the whole trunk comes forward, not just the shoulders)
  hips.setFromAxisAngle(AY, P.hipYaw).multiply(_qa.setFromAxisAngle(AX, P.lean * LEAN_SHARE[0])).multiply(_qb.setFromAxisAngle(AZ, -P.side * 0.3))
  spine.setFromAxisAngle(AY, turn * 0.5).multiply(_qa.setFromAxisAngle(AX, P.lean * LEAN_SHARE[1])).multiply(_qb.setFromAxisAngle(AZ, -P.side * 0.4))
  chest.setFromAxisAngle(AY, turn * 0.5).multiply(_qa.setFromAxisAngle(AX, P.lean * LEAN_SHARE[2])).multiply(_qb.setFromAxisAngle(AZ, -P.side * 0.3))
}

/** Hip joints above the ice for a body pose (ft). */
function hipHeight(rig: AthleteRig, P: BodyParams): number {
  return STANCE_LEG * (rig.dims.thigh + rig.dims.shin) + rig.dims.skate - P.crouch
}

/**
 * In the stance, in a man's own frame (ft): his left shoulder joint, and the
 * spot on his sweater the other man's left hand holds. From his bones' rest
 * offsets, with nothing posed.
 */
function stanceReach(rig: AthleteRig): { shoulder: V; collar: V } {
  const B = rig.bones
  const P = BODY_POSES.stance
  const qh = new THREE.Quaternion()
  const qs = new THREE.Quaternion()
  const qc = new THREE.Quaternion()
  trunkQuats(P, qh, qs, qc)
  const one = v3(1, 1, 1)
  const chest = new THREE.Matrix4().compose(v3(P.hipX, hipHeight(rig, P), P.hipZ), qh, one)
    .multiply(new THREE.Matrix4().compose(B.spine.position, qs, one))
    .multiply(new THREE.Matrix4().compose(B.chest.position, qc, one))
  const joint = (h: Hand): V => B[`shoulder_${h}`].position.clone().add(B[`upperarm_${h}`].position)
  const shoulder = joint('L').applyMatrix4(chest)
  const collar = joint('R').add(v3(-ARM.hold[0], ARM.hold[1], ARM.hold[2])).applyMatrix4(chest)
  return { shoulder, collar }
}

/** Root to root (ft) at which `a`'s left hand holds `b`'s collar with the elbow at HOLD_ELBOW, both in the stance. */
function holdGap(a: AthleteRig, b: AthleteRig, palm: number): number {
  const s = stanceReach(a).shoulder
  const c = stanceReach(b).collar
  const reach = reachAt(a.dims.upperArm, a.dims.forearm + palm, HOLD_ELBOW)
  // (he faces me: his point (x, y, z) is at (-x, y, gap - z) in my frame)
  return c.z + s.z + Math.sqrt(Math.max(0.25, reach * reach - (s.x + c.x) * (s.x + c.x) - (s.y - c.y) * (s.y - c.y)))
}

export interface FightFrame {
  f: StagedFight
  /** Seconds since the gloves dropped. */
  tau: number
  home: { rig: AthleteRig; x: number; z: number }
  away: { rig: AthleteRig; x: number; z: number }
}

export interface FightDebug {
  active: boolean
  tau: number
  gap: number
  /** `knock`: his head off its pose by a punch (rad); `sway`: he off his spot (ft). */
  home: { w: number; grabErr: number; strikeErr: number; knock: number; sway: number }
  away: { w: number; grabErr: number; strikeErr: number; knock: number; sway: number }
}

function newBody(): BodyParams {
  return { ...BODY_POSES.stance }
}

export class FightSolver {
  /** Off: the fight plays on its clips alone (the renderer's `fightPose` flag). */
  enabled = true
  /** The fighters' gloves come off with the props that land on the ice (either way the fight is posed). */
  gloves = true
  /** A landed punch is a physical impact on the man hit (punchPhysics.ts). Off, or no Rapier: the keyed rock of fightMotion.ts hitShake. */
  physics = true
  /** A punch just landed, here (world): the building reacts (the renderer's crowd). */
  onLand: ((x: number, z: number, heavy: boolean) => void) | null = null
  private rapier: Awaited<ReturnType<typeof loadRapier>> = null
  /** The last punch that landed on each man: the way the fist was travelling over the ice, and when (a punch knockdown falls that way). */
  private readonly lastHit: Record<FightSide, { dirX: number; dirZ: number; tau: number } | null> = { home: null, away: null }
  private prevTau = 0
  private stepped = false
  private readonly bare: AthleteRig[] = []
  /** What the solver did this frame (read by the fight meter). */
  readonly debug: FightDebug = { active: false, tau: 0, gap: 0, home: { w: 0, grabErr: -1, strikeErr: -1, knock: 0, sway: 0 }, away: { w: 0, grabErr: -1, strikeErr: -1, knock: 0, sway: 0 } }

  private fight: StagedFight | null = null
  private script: FightScript | null = null
  private readonly scripts = new WeakMap<StagedFight, FightScript>()
  private tau = 0
  private dt = 0
  private live = false
  /** A holding arm's stretch past HOLD_TAUT in the arm just posed (ft). */
  private taut = 0
  private men: Record<FightSide, Man> | null = null
  /** The pair's frame (smoothed): its middle and the bearing of the home man from the away man. */
  private cx = 0
  private cz = 0
  private ang = 0
  /** How far a hold stretched taut has drawn the two men together (ft; eases back out). */
  private pull = 0

  constructor() {
    void loadRapier().then((R) => { this.rapier = R })
  }

  /** For tests: resolves once the physics engine is in (or is not to be had). */
  async ready(): Promise<boolean> {
    this.rapier = await loadRapier()
    return this.rapier !== null
  }

  /**
   * A fall about to go to the ragdoll: a man dropped by a punch falls the way
   * that punch was travelling (the stream says who and when; this only aims it).
   */
  aimBlow<T extends { kind: 'punch' | 'down'; on: string; takedown?: boolean }>(b: T): T & { dirX?: number; dirZ?: number } {
    const f = this.fight
    if (!f || b.kind !== 'down' || b.takedown) return b
    const side: FightSide | null = b.on === f.home ? 'home' : b.on === f.away ? 'away' : null
    const hit = side ? this.lastHit[side] : null
    return hit && this.tau - hit.tau < 1 ? { ...b, dirX: hit.dirX, dirZ: hit.dirZ } : b
  }

  /** The size a rig's hands are drawn at now (1 = gloved; the meter's palm point follows it). */
  handScaleOf(rig: AthleteRig): number {
    return handScale(rig) * rig.bones.hand_L.scale.y
  }

  private dropMen(): void {
    if (!this.men) return
    for (const side of ['home', 'away'] as const) {
      this.men[side].phys?.dispose()
      this.men[side].phys = null
    }
  }

  /** The script of a fight (cached). */
  scriptOf(f: StagedFight): FightScript {
    let s = this.scripts.get(f)
    if (!s) this.scripts.set(f, (s = scriptFight(f.beats, f.separateAt, f.boxAt, Math.round(f.absT * 10))))
    return s
  }

  /** Does the solver stand this man (the renderer leaves his skates alone)? */
  owns(rig: AthleteRig): boolean {
    if (!this.live || !this.men) return false
    const m = this.men.home.rig === rig ? this.men.home : this.men.away.rig === rig ? this.men.away : null
    return !!m && m.wPose > 0.5
  }

  /** A seek, a load: nothing is carried over. */
  reset(): void {
    for (const r of this.bare) bareHands(r, false)
    this.bare.length = 0
    this.dropMen()
    this.lastHit.home = this.lastHit.away = null
    this.fight = null
    this.script = null
    this.men = null
    this.live = false
    this.debug.active = false
  }

  /**
   * Start the frame: the fight on now (null: none) and where the sim has the two
   * men. `dt` is the game seconds this frame covers (0 while paused: nothing
   * moves on); `seek` = the clock jumped (nothing is carried over).
   */
  begin(frame: FightFrame | null, dt: number, seek = false, bare: readonly AthleteRig[] = frame && frame.tau >= GLOVES_OFF_S ? [frame.home.rig, frame.away.rig] : []): void {
    this.debug.active = false
    // gloves off from the moment he drops them until he is off the ice himself (`bare`: the other man may be gone before him)
    const want = this.gloves ? bare : []
    for (let i = this.bare.length - 1; i >= 0; i--) {
      if (want.includes(this.bare[i]!)) continue
      bareHands(this.bare[i]!, false)
      this.bare.splice(i, 1)
    }
    for (const r of want) {
      if (this.bare.includes(r)) continue
      bareHands(r, true)
      this.bare.push(r)
    }
    if (!frame || !this.enabled) {
      this.live = false
      this.fight = null
      this.dropMen()
      this.men = null
      return
    }
    const { f, tau } = frame
    const s = this.scriptOf(f)
    const jumped = seek || Math.abs(tau - this.tau - Math.max(0, dt)) > 0.35
    const fresh = this.fight !== f || !this.men || this.men.home.rig !== frame.home.rig || this.men.away.rig !== frame.away.rig || jumped
    this.fight = f
    this.script = s
    this.prevTau = this.tau
    this.stepped = !fresh && dt > 0
    this.tau = tau
    this.dt = dt > 0 ? Math.min(dt, 0.1) : 0
    if (fresh) {
      this.dropMen()
      this.lastHit.home = this.lastHit.away = null
      const mk = (side: FightSide, rig: AthleteRig): Man => ({
        side, rig, wPose: 0, wRoot: 0, wUp: 0, x: 0, z: 0, yaw: 0, body: newBody(), shake: { headYaw: 0, headRoll: 0, headPitch: 0, yaw: 0, lean: 0, back: 0 },
        feet: null, base: new Map(ALL.map((n) => [n, new THREE.Quaternion()])), last: new Map(UPPER.map((n) => [n, new THREE.Quaternion()])), hasLast: false, posed: false,
        clearX: 0, clearZ: 0, lunge: 0, look: v3(), twist: new Map(TWISTS.map((n) => [n, new THREE.Quaternion()])),
        anchors: { chest: new THREE.Matrix4(), chestQ: new THREE.Quaternion(), flatQ: new THREE.Quaternion(), head: v3(), shoulder: { L: v3(), R: v3() } },
        phys: null, neckC: new THREE.Quaternion(), headC: new THREE.Quaternion(), hasClean: false, drawnNeck: new THREE.Quaternion(), drawnHead: new THREE.Quaternion(),
        fist: { L: v3(), R: v3() }, fistWas: { L: v3(), R: v3() }, fistOk: false,
      })
      this.men = { home: mk('home', frame.home.rig), away: mk('away', frame.away.rig) }
    }
    const men = this.men!
    // the pair's frame, from the sim's two men
    const mx = (frame.home.x + frame.away.x) / 2
    const mz = (frame.home.z + frame.away.z) / 2
    const dx = frame.home.x - frame.away.x
    const dz = frame.home.z - frame.away.z
    const simAng = Math.hypot(dx, dz) > 0.3 ? Math.atan2(dx, dz) : this.ang
    if (fresh) {
      this.cx = mx
      this.cz = mz
      this.ang = simAng
    } else {
      const k = 1 - Math.exp(-this.dt / 0.12)
      this.cx += (mx - this.cx) * k
      this.cz += (mz - this.cz) * k
      this.ang += wrap(simAng - this.ang) * (1 - Math.exp(-this.dt / 0.18))
    }
    let any = false
    for (const side of ['home', 'away'] as const) {
      const m = men[side]
      const w = solverWeights(s, tau, side)
      m.wPose = w.pose
      m.wRoot = w.root
      m.wUp = w.up
      m.posed = false
      if (w.up > 0 || w.root > 0) any = true
      this.debug[side].w = w.pose
      this.debug[side].grabErr = -1
      this.debug[side].strikeErr = -1
      this.debug[side].knock = 0
      this.debug[side].sway = m.phys ? Math.hypot(m.phys.stagger.x, m.phys.stagger.z) : 0
    }
    this.live = any
    this.debug.active = any
    this.debug.tau = tau
    if (!any) return
    // how far apart: a bent arm's reach holding sweaters (from the two men's own bodies)
    const grabGap = (holdGap(men.home.rig, men.away.rig, this.palmLen(men.home, 'L')) + holdGap(men.away.rig, men.home.rig, this.palmLen(men.away, 'L'))) / 2
    if (fresh) this.pull = 0
    const gap = gapAt(s, tau, grabGap, Math.min(CLINCH_GAP, grabGap - 0.3)) - this.pull
    this.debug.gap = gap
    const ang = this.ang + pairTurn(s, tau)
    const ux = Math.sin(ang)
    const uz = Math.cos(ang)
    // they do not stand on one spot: the pair's middle wanders as they haul on each other
    const drift = pairDrift(s, tau, { along: 0, across: 0 })
    const px = this.cx + ux * drift.along + uz * drift.across
    const pz = this.cz + uz * drift.along - ux * drift.across
    const tl = tau - s.grabAt
    for (const side of ['home', 'away'] as const) {
      const m = men[side]
      const sgn = side === 'home' ? 1 : -1
      bodyAt(s, side, tau, m.body)
      // a landed punch: a physical impact (the chain bends his trunk in pose(); here only where he stands), else the keyed rock
      if (this.physics && this.rapier) {
        m.phys ??= new PunchBody(this.rapier, m.rig)
        m.phys.stagger.advance(this.dt)
        m.shake.headYaw = m.shake.headRoll = m.shake.headPitch = m.shake.yaw = m.shake.lean = m.shake.back = 0
      } else {
        m.phys?.dispose()
        m.phys = null
        hitShake(s, side, tau, m.shake)
      }
      // never quite still: breath and sway (more of it once they are spent)
      const tired = s.tiredAt !== null ? smoothstep(s.tiredAt - 3, s.tiredAt + 1, tau) : smoothstep(12, 30, tl) * 0.6
      const ph = s.phase + (side === 'home' ? 0 : 2.1)
      m.body.lean += (0.012 + 0.03 * tired) * Math.sin((2.2 + 2.6 * tired) * tl + ph) + m.shake.lean
      m.body.side += 0.02 * Math.sin(0.9 * tl + 1.7 * ph)
      m.body.yaw += 0.03 * Math.sin(0.7 * tl + ph) + m.shake.yaw
      m.body.crouch += 0.02 * Math.sin((2.2 + 2.6 * tired) * tl + ph + 1) + 0.08 * tired
      m.body.hipZ += m.lunge
      workBody(s, side, tau, m.body)
      // he faces his man down the pair's line; stands half the gap from its middle, off it to his left by `lat`
      m.yaw = Math.atan2(-ux * sgn, -uz * sgn)
      const back = gap / 2 + m.shake.back
      const lx = Math.cos(m.yaw)
      const lz = -Math.sin(m.yaw)
      m.x = px + ux * sgn * back + lx * m.body.lat + m.clearX + (m.phys?.stagger.x ?? 0)
      m.z = pz + uz * sgn * back + lz * m.body.lat + m.clearZ + (m.phys?.stagger.z ?? 0)
    }
    this.keepClear(s, tau)
  }

  /** The man left standing steps back off the body of the man who is down (from last frame's bones). */
  private keepClear(s: FightScript, tau: number): void {
    const men = this.men!
    for (const side of ['home', 'away'] as const) {
      const m = men[side]
      const o = men[otherSide(side)]
      let wantX = 0
      let wantZ = 0
      if (s.down && s.down.side !== side && tau > s.down.at + 0.05) {
        const pts = lyingPoints(o.rig)
        if (pts.length) {
          const at = { x: m.x - m.clearX, z: m.z - m.clearZ }
          const out = clearOf(at, pts, CLEAR_FT, -Math.sin(m.yaw), -Math.cos(m.yaw))
          wantX = out.x - at.x
          wantZ = out.z - at.z
        }
      }
      // he gets there on his skates, not in a frame
      const ex = wantX - m.clearX
      const ez = wantZ - m.clearZ
      const d = Math.hypot(ex, ez)
      const step = CLEAR_SPEED * this.dt
      const k = d > step ? step / d : 1
      m.x += ex * k
      m.z += ez * k
      m.clearX += ex * k
      m.clearZ += ez * k
    }
  }

  /** Palm past the wrist along the hand (ft): the glove's hold point, as the hand bone is scaled now. */
  private palmLen(m: Man, h: Hand): number {
    const g = m.rig.gripPalm[h]
    const len = g.lengthSq() > 1e-6 ? Math.abs(g.y) : 0.3
    return len * m.rig.bones[`hand_${h}`].scale.y * handScale(m.rig)
  }

  /** The palm's hold point (world), as the hand is drawn now. */
  private palmAt(m: Man, h: Hand, out: V): V {
    const g = m.rig.gripPalm[h]
    if (g.lengthSq() > 1e-6) out.copy(g)
    else out.set(0, -0.3, 0)
    return out.multiplyScalar(handScale(m.rig)).applyMatrix4(m.rig.bones[`hand_${h}`].matrixWorld)
  }

  /** Stage one: a fighter's root, legs and trunk (call right after his AthleteRig.apply()). */
  pose(rig: AthleteRig): void {
    if (!this.live || !this.men || !this.script) return
    const m = this.men.home.rig === rig ? this.men.home : this.men.away.rig === rig ? this.men.away : null
    if (!m) return
    m.posed = false
    if (m.wUp <= 0 && m.wRoot <= 0) {
      m.feet = null
      m.hasLast = false
      m.phys?.release()
      return
    }
    const Bn = rig.bones
    const r = rig.root
    for (const n of ALL) m.base.get(n)!.copy(Bn[n].quaternion)
    const baseHipX = Bn.hips.position.x
    const baseHipY = Bn.hips.position.y
    const baseHipZ = Bn.hips.position.z
    // where he stands and faces: the sim's man eased onto the solver's spot
    const x = r.position.x + (m.x - r.position.x) * m.wRoot
    const z = r.position.z + (m.z - r.position.z) * m.wRoot
    const yaw = r.rotation.y + wrap(m.yaw - r.rotation.y) * m.wRoot
    if (m.wUp <= 0) {
      // (the ragdoll has him: only the spot is eased back; the bodies ride the root)
      r.position.x = x
      r.position.z = z
      r.updateMatrixWorld(true)
      m.feet = null
      m.hasLast = false
      m.phys?.release()
      return
    }
    const P = m.body
    const d = rig.dims
    if (m.wPose > 0) {
      // skates: planted where the base pose had them when the solver took his legs, then stepping after the body
      if (!m.feet) {
        r.updateMatrixWorld(true)
        const at = (h: Hand): FootSpot => {
          const e = Bn[`foot_${h}`].matrixWorld.elements
          return { x: e[12]!, z: e[14]!, yaw: Math.atan2(e[8]!, e[10]!) }
        }
        m.feet = { L: newFoot(at('L')), R: newFoot(at('R')) }
      }
      r.position.x = x
      r.position.z = z
      r.rotation.y = yaw
      r.rotation.z *= 1 - m.wPose
      const home = { L: footHome(x, z, yaw, STANCE.L, { x: 0, z: 0, yaw: 0 }), R: footHome(x, z, yaw, STANCE.R, { x: 0, z: 0, yaw: 0 }) }
      stepFeet(m.feet, home, this.dt)
      Bn.hips.position.set(P.hipX, hipHeight(rig, P), P.hipZ)
    } else m.feet = null

    // pelvis and trunk (until the legs are the solver's the pelvis stays the skating one: the trunk leans over it)
    trunkQuats(P, m.wPose > 0 ? Bn.hips.quaternion : _qd, Bn.spine.quaternion, Bn.chest.quaternion)
    for (const h of ['L', 'R'] as const) {
      const arm = Math.abs(Bn[`upperarm_${h}`].position.x)
      const lift = h === 'L' ? P.shrugL : P.shrugR
      Bn[`shoulder_${h}`].quaternion.setFromAxisAngle(AZ, arm > 0.05 ? ((h === 'L' ? 1 : -1) * lift) / arm : 0)
    }
    if (m.feet) {
      r.updateMatrixWorld(true)
      // the hips come down until both skates are in reach with the knees still bent
      const legMax = LIMB.legMax * (d.thigh + d.shin)
      let drop = 0
      for (const h of ['L', 'R'] as const) {
        const f = m.feet[h]
        const e = Bn[`thigh_${h}`].matrixWorld.elements
        const hor = Math.hypot(e[12]! - f.x, e[14]! - f.z)
        const ver = e[13]! - (d.skate + f.lift)
        if (hor * hor + ver * ver <= legMax * legMax) continue
        drop = Math.max(drop, ver - Math.sqrt(Math.max(0.04, legMax * legMax - hor * hor)))
      }
      if (drop > 0) {
        Bn.hips.position.y -= Math.min(drop, 1.2)
        r.updateMatrixWorld(true)
      }
      for (const h of ['L', 'R'] as const) this.poseLeg(m, h, yaw)
      if (m.wPose < 1) {
        for (const n of LOWER) {
          const solved = _qc.copy(Bn[n].quaternion)
          Bn[n].quaternion.copy(m.base.get(n)!).slerp(solved, m.wPose)
        }
        Bn.hips.position.set(
          baseHipX + (Bn.hips.position.x - baseHipX) * m.wPose,
          baseHipY + (Bn.hips.position.y - baseHipY) * m.wPose,
          baseHipZ + (Bn.hips.position.z - baseHipZ) * m.wPose,
        )
      }
    }
    if (m.wUp < 1) {
      for (const n of TRUNK) {
        const solved = _qc.copy(Bn[n].quaternion)
        Bn[n].quaternion.copy(m.base.get(n)!).slerp(solved, m.wUp)
      }
    }
    // a punch that landed on him: the chain's share over the spine and chest (the head's goes on in finish())
    if (m.phys) {
      r.updateMatrixWorld(true)
      m.phys.step(this.dt, m.hasClean ? m.neckC : Bn.neck.quaternion, m.hasClean ? m.headC : Bn.head.quaternion)
    }
    // head and arms as they were left last frame (finish() does them properly once both men stand)
    if (m.hasLast) for (const n of UPPER) Bn[n].quaternion.copy(m.last.get(n)!)
    r.updateMatrixWorld(true)
    m.posed = true
  }

  /** One leg from its hip joint to its planted skate, the knee out over the toe. */
  private poseLeg(m: Man, h: Hand, yaw: number): void {
    const Bn = m.rig.bones
    const d = m.rig.dims
    const f = m.feet![h]
    const thigh = Bn[`thigh_${h}`]
    const shin = Bn[`shin_${h}`]
    const foot = Bn[`foot_${h}`]
    const hip = v3().setFromMatrixPosition(thigh.matrixWorld)
    const ankle = v3(f.x, d.skate + f.lift, f.z)
    // a skate that loses the ice: out to its side and back from under him, then pulled in again
    const slip = slipAt(this.script!, m.side, this.tau)
    let footYaw = f.yaw
    if (slip && slip.foot === h && m.wPose > 0.5) {
      const sd = h === 'L' ? 1 : -1
      ankle.x += (Math.cos(yaw) * sd * SLIP_FT.out - Math.sin(yaw) * SLIP_FT.back) * slip.k
      ankle.z += (-Math.sin(yaw) * sd * SLIP_FT.out - Math.cos(yaw) * SLIP_FT.back) * slip.k
      footYaw += sd * SLIP_FT.yaw * slip.k
    }
    // the knee goes out over the toe (a skate boot does not let the ankle bend sideways), a little the way he faces
    const fwd = v3(Math.sin(yaw) * 0.3 + Math.sin(f.yaw), 0, Math.cos(yaw) * 0.3 + Math.cos(f.yaw)).normalize()
    const pole = hip.clone().add(ankle).multiplyScalar(0.5).addScaledVector(fwd, 3)
    const { elbow, hand } = solveTwoBone(hip, ankle, d.thigh, d.shin, pole)
    const knee = v3(elbow.x, elbow.y, elbow.z)
    const end = v3(hand.x, hand.y, hand.z)
    const Wt = new THREE.Quaternion()
    const Ws = new THREE.Quaternion()
    limbQuats(hip, knee, end, fwd, -1, Wt, Ws)
    const parentQ = thigh.parent!.getWorldQuaternion(_qa)
    thigh.quaternion.copy(parentQ.invert()).multiply(Wt)
    shin.quaternion.copy(_qb.copy(Wt).invert()).multiply(Ws)
    // the skate flat on the ice, pointing where its plant points
    foot.quaternion.copy(_qb.copy(Ws).invert()).multiply(_qc.setFromAxisAngle(AY, footYaw))
  }

  /**
   * Stage two, once both men are posed (and the physics has run): each man's
   * head and hands onto the other man. `isDown` = the ragdoll owns that rig.
   */
  finish(isDown: (rig: AthleteRig) => boolean): void {
    if (!this.live || !this.men || !this.script) return
    const men = this.men
    const s = this.script
    let taut = 0
    // (a man who has gone down keeps the anchors he had standing: nobody's hands follow him to the ice)
    for (const side of ['home', 'away'] as const) if (!(s.down && s.down.side === side && this.tau >= s.down.at)) this.readAnchors(men[side])
    for (const side of ['home', 'away'] as const) {
      const m = men[side]
      const o = men[otherSide(side)]
      if (!m.posed || isDown(m.rig)) {
        m.hasLast = false
        m.hasClean = false
        m.fistOk = false
        if (isDown(m.rig)) m.phys?.release()
        continue
      }
      const Bn = m.rig.bones
      const fresh = !m.hasLast
      this.poseHead(m, o, isDown(o.rig), fresh)
      const lunge = Math.max(this.poseArm(m, o, 'L'), this.poseArm(m, o, 'R'))
      m.lunge += (lunge - m.lunge) * (lunge > m.lunge ? 0.5 : 0.15)
      taut = Math.max(taut, this.taut)
      if (m.wUp < 1) {
        for (const n of UPPER) {
          const solved = _qc.copy(Bn[n].quaternion)
          Bn[n].quaternion.copy(m.base.get(n)!).slerp(solved, m.wUp)
        }
      }
      for (const n of UPPER) m.last.get(n)!.copy(Bn[n].quaternion)
      m.hasLast = true
      m.rig.root.updateMatrixWorld(true)
      m.rig.settleTwist()
      if (m.rig.hasTwist) {
        // the sleeves never wring in a frame: the twist bones follow settleTwist at a limited rate
        const max = TWIST_RATE * this.dt
        for (const n of TWISTS) {
          const was = m.twist.get(n)!
          const now = Bn[n].quaternion
          const ang = was.angleTo(now)
          if (!fresh && ang > max) now.copy(_qc.copy(was).slerp(now, max / ang))
          was.copy(now)
        }
        Bn.shoulder_L.updateMatrixWorld(true)
        Bn.shoulder_R.updateMatrixWorld(true)
      }
    }
    this.landPunches(isDown)
    // a hold stretched taut pulls the pair together; it lets them back out slowly
    if (this.dt > 0) this.pull = taut > 0 ? Math.min(PULL_MAX, this.pull + taut * 0.6) : this.pull * Math.exp(-this.dt / 0.6)
  }

  private readAnchors(m: Man): void {
    const Bn = m.rig.bones
    const a = m.anchors
    Bn.chest.updateWorldMatrix(true, false)
    a.chest.copy(Bn.chest.matrixWorld)
    Bn.chest.getWorldQuaternion(a.chestQ)
    const fwd = v3(0, 0, 1).applyQuaternion(a.chestQ)
    a.flatQ.setFromAxisAngle(AY, Math.atan2(fwd.x, fwd.z))
    Bn.head.updateWorldMatrix(true, false)
    a.head.copy(HEAD_C).applyMatrix4(Bn.head.matrixWorld)
    for (const h of ['L', 'R'] as const) {
      Bn[`upperarm_${h}`].updateWorldMatrix(true, false)
      a.shoulder[h].setFromMatrixPosition(Bn[`upperarm_${h}`].matrixWorld)
    }
  }

  /** He looks at his man (past him in a tie-up, down at him once he has fallen); a landed punch turns the head. */
  private poseHead(m: Man, o: Man, otherDown: boolean, fresh: boolean): void {
    const Bn = m.rig.bones
    const s = this.script!
    const P = m.body
    // (eye to eye: from the middle of his own head, not from the neck joint under it; the eyes follow a beat behind)
    const target = otherDown ? v3().setFromMatrixPosition(o.rig.bones.chest.matrixWorld) : o.anchors.head
    if (fresh) m.look.copy(target)
    else m.look.lerp(target, 1 - Math.exp(-this.dt / LOOK_TAU))
    const dir = m.look.clone().sub(m.anchors.head).applyQuaternion(_qa.copy(m.anchors.chestQ).invert())
    const follow = 1 - 0.75 * clinchWeight(s, this.tau)
    let yaw = Math.atan2(dir.x, dir.z) * follow
    let pitch = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * (otherDown ? 1 : follow) - P.lean * (1 - follow) * 0.7
    yaw = Math.max(-1.0, Math.min(1.0, yaw + P.headYaw + m.shake.headYaw))
    pitch = Math.max(-0.75, Math.min(0.7, pitch + P.headPitch + m.shake.headPitch))
    const roll = P.headRoll + m.shake.headRoll
    Bn.neck.quaternion.setFromAxisAngle(AY, yaw * 0.4).multiply(_qa.setFromAxisAngle(AX, pitch * 0.45)).multiply(_qb.setFromAxisAngle(AZ, -roll * 0.4))
    Bn.head.quaternion.setFromAxisAngle(AY, yaw * 0.6).multiply(_qa.setFromAxisAngle(AX, pitch * 0.55)).multiply(_qb.setFromAxisAngle(AZ, -roll * 0.6))
    m.neckC.copy(Bn.neck.quaternion)
    m.headC.copy(Bn.head.quaternion)
    m.hasClean = true
    // the chain's share: the head turned against the chest (in the chest's frame), the neck taking the lower part of it
    if (m.phys && m.phys.busy) {
      const D = m.phys.headDelta
      const all = _qc.copy(D).multiply(m.neckC).multiply(m.headC)
      Bn.neck.quaternion.copy(_qa.identity().slerp(D, NECK_SHARE)).multiply(m.neckC)
      Bn.head.quaternion.copy(_qb.copy(Bn.neck.quaternion).invert()).multiply(all)
      this.debug[m.side].knock = 2 * Math.acos(Math.min(1, Math.abs(D.w)))
    }
    // a head turns fast, it does not jump: neither bone faster than the pop line (the look, a slip and a blow can add up)
    for (const [bone, was] of [[Bn.neck, m.drawnNeck], [Bn.head, m.drawnHead]] as const) {
      if (!fresh && this.dt > 0) {
        const ang = was.angleTo(bone.quaternion)
        const max = HEAD_RATE * this.dt
        if (ang > max) bone.quaternion.copy(_qa.copy(was).slerp(bone.quaternion, max / ang))
      }
      was.copy(bone.quaternion)
    }
  }

  /**
   * The punches that land this frame, as impacts on the man hit: at the point
   * the fist is on his helmet, the way the fist has been travelling. (The beat
   * and whether it landed are the stream's; a miss never gets here.)
   */
  private landPunches(isDown: (rig: AthleteRig) => boolean): void {
    const s = this.script!
    const men = this.men!
    if (this.stepped) {
      for (const p of s.punches) {
        if (!p.landed || p.at <= this.prevTau || p.at > this.tau) continue
        const by = men[p.by]
        const on = men[otherSide(p.by)]
        if (!on.phys || !by.posed || !on.posed || !by.fistOk || isDown(on.rig) || isDown(by.rig)) continue
        const at = by.fist[p.hand]
        const dir = at.clone().sub(by.fistWas[p.hand])
        // (a fist that was already there, or is coming back: from his shoulder through the helmet)
        const through = on.anchors.head.clone().sub(by.anchors.shoulder[p.hand])
        if (dir.lengthSq() < 1e-6 || dir.dot(through) <= 0) dir.copy(through)
        dir.normalize()
        on.phys.hit(at, dir, p.heavy)
        this.onLand?.(at.x, at.z, p.heavy)
        const n = Math.hypot(dir.x, dir.z)
        // over the ice it goes mostly away from the puncher (a hook's sideways part turns the fall, it does not aim it)
        const away = through.setY(0).normalize()
        const fx = n > 1e-3 ? 0.6 * (dir.x / n) + 0.4 * away.x : away.x
        const fz = n > 1e-3 ? 0.6 * (dir.z / n) + 0.4 * away.z : away.z
        const fn = Math.hypot(fx, fz) || 1
        this.lastHit[on.side] = { dirX: fx / fn, dirZ: fz / fn, tau: p.at }
      }
    }
    for (const side of ['home', 'away'] as const) {
      const m = men[side]
      if (!m.posed || isDown(m.rig)) continue
      for (const h of ['L', 'R'] as const) m.fistWas[h].copy(m.fist[h])
      m.fistOk = true
    }
  }

  /** A point given from a shoulder joint in a chest's frame ([out, up, forward]) → world. */
  private fromShoulder(a: Anchors, h: Hand, off: readonly number[], out: V): V {
    const side = h === 'L' ? 1 : -1
    return out.set(off[0]! * side, off[1]!, off[2]!).applyQuaternion(a.chestQ).add(a.shoulder[h])
  }

  /** Where one key pose puts a hand: the palm (world) and the way the elbow points (world). */
  private armGoal(m: Man, o: Man, h: Hand, key: Key<ArmPose>, palm: V, pole: V): void {
    const A = m.anchors
    const O = o.anchors
    const side = h === 'L' ? 1 : -1
    const dirIn = (frame: Anchors, hint: readonly number[]): V => pole.set(hint[0]! * side, hint[1]!, hint[2]!).applyQuaternion(frame.flatQ)
    const p: PunchPlan | null = key.punch !== undefined ? (this.script!.punches[key.punch] ?? null) : null
    switch (key.pose) {
      case 'guard':
        this.fromShoulder(A, h, ARM.guard[h], palm)
        // spent arms hang: the fists come down off the cheek as the fight goes on
        if (GUARD_DROP > 0) palm.y -= GUARD_DROP * fatigue(this.script!, this.tau)
        dirIn(A, POLE.guard)
        return
      case 'low':
        this.fromShoulder(A, h, ARM.low, palm)
        dirIn(A, POLE.low)
        return
      case 'apart':
        this.fromShoulder(A, h, ARM.apart, palm)
        dirIn(A, POLE.apart)
        return
      case 'cock': {
        const style = p?.style ?? 'overhand'
        this.fromShoulder(A, h, ARM.cock[style], palm)
        dirIn(A, POLE.cock[style])
        return
      }
      case 'hold':
        // his sweater at the collar, on the side facing this hand (my left hand: his right shoulder)
        this.fromShoulder(O, h === 'L' ? 'R' : 'L', ARM.hold, palm)
        dirIn(A, POLE.hold)
        return
      case 'tie':
        if (h === 'L') {
          this.fromShoulder(O, 'R', ARM.tieL, palm)
          dirIn(A, POLE.tieL)
        } else {
          this.fromShoulder(O, 'L', ARM.tieR, palm)
          dirIn(A, POLE.tieR)
        }
        return
      case 'strike':
      case 'follow': {
        const style = p?.style ?? 'overhand'
        // toward the puncher (level), the side the fist comes from (the other man's side facing this hand), up
        const toMe = A.shoulder[h].clone().sub(O.head).setY(0).normalize()
        const from = v3(-toMe.z * side, 0, toMe.x * side)
        if (p && !p.landed) {
          const through = key.pose === 'follow'
          if (p.dodge === 'duck') {
            // over the top of a man who has gone under it, and on past
            palm.copy(O.head).addScaledVector(toMe, through ? -0.4 : 0.12).addScaledVector(from, through ? -0.1 : 0.1)
            palm.y += MISS_OVER - (through ? 0.1 : 0)
          } else if (p.dodge === 'smother') {
            // he has come in under it: the arm goes over his shoulder and lands across his back
            palm.copy(O.head).addScaledVector(toMe, through ? -0.75 : -0.5).addScaledVector(from, 0.3)
            palm.y += through ? 0.28 : 0.52
          } else if (p.index % 2 === 0) {
            // it falls short as he pulls his head back, and swings on across in front of his face
            palm.copy(O.head).addScaledVector(toMe, through ? 0.6 : MISS_SHORT).addScaledVector(from, through ? -0.5 : 0.22)
            palm.y += through ? -0.3 : 0.04
          } else {
            // past his ear on that side, and on over his shoulder
            palm.copy(O.head).addScaledVector(from, MISS_SIDE).addScaledVector(toMe, through ? -0.45 : 0.05)
            palm.y += through ? -0.1 : 0.06
          }
        } else {
          const L = LAND[style]
          const n = toMe.clone().multiplyScalar(L[0]).addScaledVector(from, L[1]).addScaledVector(AY, L[2]).normalize()
          palm.copy(O.head).addScaledVector(n, HEAD_R + FIST_R - (key.pose === 'follow' ? 0.04 : 0))
        }
        dirIn(A, POLE.strike[style])
        return
      }
    }
  }

  /** One arm: the track's two key poses blended, the palm put there by IK with the elbow in its range. */
  private poseArm(m: Man, o: Man, h: Hand): number {
    const s = this.script!
    const Bn = m.rig.bones
    const { a, b, u } = evalTrack(s.arm[m.side][h], this.tau)
    const palm = v3()
    const pole = v3()
    this.armGoal(m, o, h, b, palm, pole)
    if (u < 1 && a !== b) {
      const p0 = v3()
      const q0 = v3()
      this.armGoal(m, o, h, a, p0, q0)
      palm.lerpVectors(p0, palm, u)
      pole.lerpVectors(q0, pole, u).normalize()
      // an overhand comes over the top; a reach for the sweater comes up to it
      const style = b.punch !== undefined ? s.punches[b.punch]?.style : undefined
      if (b.pose === 'strike' && style === 'overhand') palm.y += 0.22 * Math.sin(Math.PI * u)
      else if (b.pose === 'strike' && style === 'uppercut') palm.y -= 0.16 * Math.sin(Math.PI * u)
      else if (b.pose === 'hold' && a.pose !== 'tie') palm.y += 0.1 * Math.sin(Math.PI * u)
    }
    // a punch that misses never passes through the helmet it missed on its way there
    const pb = b.punch !== undefined ? s.punches[b.punch] : undefined
    if (pb && !pb.landed) {
      const off = palm.clone().sub(o.anchors.head)
      const dist = off.length()
      if (dist < MISS_CLEAR && dist > 1e-4) palm.addScaledVector(off, MISS_CLEAR / dist - 1)
    }
    const upper = Bn[`upperarm_${h}`]
    const fore = Bn[`forearm_${h}`]
    const hand = Bn[`hand_${h}`]
    const d = m.rig.dims
    const S = v3().setFromMatrixPosition(upper.matrixWorld)
    const la = d.upperArm
    const lb = d.forearm + this.palmLen(m, h)
    const lo = reachAt(la, lb, LIMB.elbowMin)
    const hi = reachAt(la, lb, LIMB.elbowMax)
    const want = palm.clone()
    this.taut = (a.pose === 'hold' || a.pose === 'tie') && (b.pose === 'hold' || b.pose === 'tie') ? Math.max(0, S.distanceTo(want) - reachAt(la, lb, HOLD_TAUT)) : 0
    hand.quaternion.identity()
    const Wu = new THREE.Quaternion()
    const Wf = new THREE.Quaternion()
    let goal = palm.clone()
    const at = v3()
    for (let it = 0; it < 2; it++) {
      // the palm no nearer the shoulder than a folded arm, no further than a nearly straight one
      const off = goal.clone().sub(S)
      const dist = off.length() || 1e-6
      const T = S.clone().addScaledVector(off, Math.max(lo, Math.min(hi, dist)) / dist)
      const polePt = S.clone().add(T).multiplyScalar(0.5).addScaledVector(pole, 3)
      const sol = solveTwoBone(S, T, la, lb, polePt)
      const E = v3(sol.elbow.x, sol.elbow.y, sol.elbow.z)
      limbQuats(S, E, T, pole, 1, Wu, Wf)
      const parentQ = upper.parent!.getWorldQuaternion(_qa)
      upper.quaternion.copy(parentQ.invert()).multiply(Wu)
      fore.quaternion.copy(_qb.copy(Wu).invert()).multiply(Wf)
      upper.updateMatrixWorld(true)
      // the glove's own hold point sits a little off the forearm's line: aim again by what it missed
      const miss = want.clone().sub(this.palmAt(m, h, at))
      if (it === 1 || miss.lengthSq() < 1e-5) break
      goal = T.add(miss)
    }
    m.fist[h].copy(this.palmAt(m, h, at))
    if (m.wPose >= 1) {
      const err = at.distanceTo(want)
      if (h === 'L' && b.pose === 'hold' && u >= 1) this.debug[m.side].grabErr = err
      if (b.pose === 'strike' && u > 0.98) this.debug[m.side].strikeErr = err
    }
    // a punching shoulder short of its target: how far the hips should go after it (finish() eases them there)
    if (b.pose === 'strike' || b.pose === 'follow') return Math.max(0, Math.min(LUNGE_MAX, S.distanceTo(want) - hi + m.lunge)) * (b.pose === 'strike' ? u : 1)
    return 0
  }
}
