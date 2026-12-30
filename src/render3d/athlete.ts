/**
 * Procedural athletes — ONE continuous skinned mesh per player on a clean,
 * named skeleton (no floating primitives, no visible joints).
 *
 * Skeleton (Bone names are the contract a future rigged glTF will match):
 *
 *   root ─ hips ─┬─ spine ─ chest ─┬─ neck ─ head
 *                │                 ├─ shoulder_L ─ upperarm_L ─ forearm_L ─ hand_L
 *                │                 └─ shoulder_R ─ upperarm_R ─ forearm_R ─ hand_R
 *                ├─ thigh_L ─ shin_L ─ foot_L
 *                └─ thigh_R ─ shin_R ─ foot_R
 *   root ─ stick            (shaft; +Y runs heel → knob)
 *   root ─ stick_blade      (+X along the blade, +Y up)
 *
 * Rest pose: standing straight, arms hanging, every limb bone pointing −Y.
 * Units are feet; +Z is the player's front, +X his LEFT.
 *
 * Geometry: equipment silhouette first — loose sweater wider than the torso
 * with a flared hem over bulky shoulder pads, padded breezers, taped stick,
 * big gloves, helmet + visor, striped socks, skates. Limbs are single tubes
 * that run THROUGH the joints with blended skin weights (thigh→shin,
 * upper-arm→forearm, hips→spine→chest), so bends are continuous.
 *
 * One shared material for everyone: the jersey atlas carries sweater, sleeve
 * and sock art per player; solid parts sample the atlas's white strip and take
 * colour from vertex colours; roughness is a per-vertex attribute (matte
 * cloth, satin breezers, glossy helmet). → 14 draw calls for all players.
 */

import { SKIN_TONES } from '../domain/skinTone'
import { PUMP, pump } from './armDrive'
import { elbowTurn } from './elbowWay'
import type { Rail } from './rail'
import { FollowSkeleton } from './follow'
import { MIDDLE, type Build } from './build'
import { sleeveDepth } from './sleeves'
import { sleeveSlot } from './wholeSkater'
import { fistFrame, fistOpens } from './bottle'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RIG, legDrop, solveTwoBone, type BodyPose, type V3 } from './pose'
import { ATLAS_GRID, ATLAS_REGIONS, atlasOffset } from './textures'
import type { Kit } from './palette'
import type { AthleteTemplate } from './gltfAthlete'
import { GRIP_GEOM, GRIP_STATES, dominantGrip, squareBladeDir, type GripInput, type HabitPose } from './gripState'
import { GLOVE, gloveAt, holdCost } from './holdCost'
import { BLADE_LEN_FT, StickMesh, levelBladeLocal, stickLenFor, stickLook } from './stickMesh'
import type { RideSample } from './rideGrip'
import { RigBone } from './rigBone'
import { drawBySize, type DetailLevels } from './detail'
import { followStep, type Spring } from './springs'
import { springStep } from './math'

export const BONE_NAMES = [
  'root', 'hips', 'spine', 'chest', 'neck', 'head',
  'shoulder_L', 'upperarm_L', 'forearm_L', 'hand_L',
  'shoulder_R', 'upperarm_R', 'forearm_R', 'hand_R',
  'thigh_L', 'shin_L', 'foot_L', 'thigh_R', 'shin_R', 'foot_R',
  'stick', 'stick_blade',
  // arm twist bones (owner models that carry them; settleTwist turns them, nothing keys them)
  'uptwist_L', 'foretwist_L', 'uptwist_R', 'foretwist_R',
] as const
export type BoneName = (typeof BONE_NAMES)[number]
/** Bones a model may leave out: they then sit on their parent and carry no skin. */
export const TWIST_BONES: readonly BoneName[] = ['uptwist_L', 'foretwist_L', 'uptwist_R', 'foretwist_R']

/** Rest hip-joint height (legs straight). */
export const REST_HIP_Y = RIG.thigh + RIG.shin + RIG.skate
const H = REST_HIP_Y

// ── materials roles ─────────────────────────────────────────────────────────

type Role =
  | 'jersey' | 'pants' | 'helmet' | 'visor' | 'gloves' | 'skin' | 'boot' | 'steel'
  | 'stick' | 'tape' | 'tapeW' | 'pad' | 'padTrim' | 'cage' | 'mask'

const ROUGH: Record<Role, number> = {
  jersey: 0.92, pants: 0.5, helmet: 0.24, visor: 0.12, gloves: 0.72, skin: 0.6, boot: 0.36,
  steel: 0.22, stick: 0.42, tape: 0.95, tapeW: 0.9, pad: 0.55, padTrim: 0.55, cage: 0.4, mask: 0.26,
}

const STICK_TONES = [0x16181b, 0x16181b, 0xe8e8e6, 0x3a3f46, 0x16181b, 0x9a1f24]

// ── geometry builder ────────────────────────────────────────────────────────

type Weights = Array<[BoneName, number]>

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

interface PartSpec {
  geo: THREE.BufferGeometry
  role: Role | ((p: THREE.Vector3) => Role)
  weights: (p: THREE.Vector3) => Weights
  /** Slot-local UV for atlas-painted parts; omitted → the white strip. */
  uv?: (p: THREE.Vector3, uvIn: THREE.Vector2) => [number, number] | null
}

class Builder {
  private readonly parts: THREE.BufferGeometry[] = []
  readonly roles: Role[] = []

  constructor(private readonly slot: number) {}

  add(spec: PartSpec): void {
    const g = spec.geo.index ? spec.geo.toNonIndexed() : spec.geo
    g.deleteAttribute('uv1')
    const pos = g.getAttribute('position') as THREE.BufferAttribute
    const uvIn = g.getAttribute('uv') as THREE.BufferAttribute | undefined
    const n = pos.count
    const uv = new Float32Array(n * 2)
    const skinIndex = new Uint16Array(n * 4)
    const skinWeight = new Float32Array(n * 4)
    const rough = new Float32Array(n)
    const [cu, cv] = atlasOffset(this.slot)
    const whiteV = (ATLAS_REGIONS.white[0] + ATLAS_REGIONS.white[1]) / 2
    const p = new THREE.Vector3()
    const t = new THREE.Vector2()
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i)
      if (uvIn) t.fromBufferAttribute(uvIn, i)
      else t.set(0, 0)
      const role = typeof spec.role === 'function' ? spec.role(p) : spec.role
      this.roles.push(role)
      rough[i] = ROUGH[role]
      const local = spec.uv ? spec.uv(p, t) : null
      const [lu, lv] = local ?? [0.5, whiteV]
      uv[i * 2] = cu + lu / ATLAS_GRID
      uv[i * 2 + 1] = cv + lv / ATLAS_GRID
      const w = spec.weights(p).filter(([, x]) => x > 1e-4)
      w.sort((a, b) => b[1] - a[1])
      const top = w.slice(0, 4)
      const sum = top.reduce((a, [, x]) => a + x, 0) || 1
      top.forEach(([bone, x], k) => {
        skinIndex[i * 4 + k] = BONE_NAMES.indexOf(bone)
        skinWeight[i * 4 + k] = x / sum
      })
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4))
    g.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4))
    g.setAttribute('aRough', new THREE.BufferAttribute(rough, 1))
    this.parts.push(g)
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.parts)!
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3))
    for (const p of this.parts) p.dispose()
    return g
  }
}

/** Lathe from (radius, y) points listed bottom → top; optional depth scale. */
function lathe(profile: Array<[number, number]>, segs: number, depth = 1): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-3), y)), segs)
  if (depth !== 1) g.scale(1, 1, depth)
  return g
}

const only = (b: BoneName) => (): Weights => [[b, 1]]

/** 0..1 around a lathe (u) — LatheGeometry's own u, 0 = front (+Z). */
const aroundU = (_p: THREE.Vector3, t: THREE.Vector2) => t.x

// ── rest-pose skeleton layout ──────────────────────────────────────────────

interface Layout {
  shoulderX: number
  sleeve: [number, number, number] // radius at shoulder cap / elbow / cuff
}

function restBoneOffsets(goalie: boolean): Record<BoneName, [number, number, number]> {
  const sw = goalie ? 0.95 : RIG.shoulderHalfWidth
  return {
    root: [0, 0, 0],
    hips: [0, H, 0],
    spine: [0, 0.32, 0],
    chest: [0, 0.8, 0],
    neck: [0, 1.18, 0.02],
    head: [0, 0.15, 0.08],
    shoulder_L: [sw, 0.88, 0.02],
    upperarm_L: [0, 0, 0],
    forearm_L: [0, -RIG.upperArm, 0],
    hand_L: [0, -RIG.forearm, 0],
    shoulder_R: [-sw, 0.88, 0.02],
    upperarm_R: [0, 0, 0],
    forearm_R: [0, -RIG.upperArm, 0],
    hand_R: [0, -RIG.forearm, 0],
    thigh_L: [RIG.hipHalfWidth, 0, 0],
    shin_L: [0, -RIG.thigh, 0],
    foot_L: [0, -RIG.shin, 0],
    thigh_R: [-RIG.hipHalfWidth, 0, 0],
    shin_R: [0, -RIG.thigh, 0],
    foot_R: [0, -RIG.shin, 0],
    stick: [0, 0, 0],
    stick_blade: [0, 0, 0],
    uptwist_L: [0, 0, 0],
    foretwist_L: [0, 0, 0],
    uptwist_R: [0, 0, 0],
    foretwist_R: [0, 0, 0],
  }
}

/**
 * x, saturating smoothly at -lo / +hi (linear to 70% of the limit, then a tanh knee): a hard clamp stopped the top
 * hand's give dead and let it go again (a 7 cm jolt of the hands, docs/3D-ANIM-HANDOFF.md "Animation smoothness").
 */
function softSat(x: number, lo: number, hi: number): number {
  const lim = x < 0 ? lo : hi
  const a = Math.abs(x)
  if (a <= 0.7 * lim) return x
  return Math.sign(x) * (0.7 * lim + 0.3 * lim * Math.tanh((a - 0.7 * lim) / (0.3 * lim)))
}

/** Half-life (s) of the low hand's slide along the shaft when the clip's spot is out of its reach (rideGrips). */
const LOW_SLIDE_HL = 0.04

const PARENT: Record<BoneName, BoneName | null> = {
  root: null, hips: 'root', spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck',
  shoulder_L: 'chest', upperarm_L: 'shoulder_L', forearm_L: 'upperarm_L', hand_L: 'forearm_L',
  shoulder_R: 'chest', upperarm_R: 'shoulder_R', forearm_R: 'upperarm_R', hand_R: 'forearm_R',
  thigh_L: 'hips', shin_L: 'thigh_L', foot_L: 'shin_L',
  thigh_R: 'hips', shin_R: 'thigh_R', foot_R: 'shin_R',
  stick: 'root', stick_blade: 'root',
  uptwist_L: 'upperarm_L', foretwist_L: 'forearm_L', uptwist_R: 'upperarm_R', foretwist_R: 'forearm_R',
}

/** Rest-pose world position of every bone (root at the origin). */
export function restBonePositions(goalie: boolean): Record<BoneName, THREE.Vector3> {
  const off = restBoneOffsets(goalie)
  const out = {} as Record<BoneName, THREE.Vector3>
  for (const name of BONE_NAMES) {
    const parent = PARENT[name]
    const o = off[name]
    out[name] = new THREE.Vector3(o[0], o[1], o[2]).add(parent ? out[parent] : new THREE.Vector3())
  }
  return out
}

// ── the body ───────────────────────────────────────────────────────────────

function buildBody(slot: number, goalie: boolean): { geo: THREE.BufferGeometry; roles: Role[] } {
  const b = new Builder(slot)
  const rest = restBonePositions(goalie)
  const R = ATLAS_REGIONS
  const layout: Layout = goalie
    ? { shoulderX: 0.95, sleeve: [0.33, 0.27, 0.23] }
    : { shoulderX: RIG.shoulderHalfWidth, sleeve: [0.29, 0.22, 0.19] }

  // ── sweater over shoulder pads: wider than the body, flared hem ──
  const torsoProfile: Array<[number, number]> = goalie
    ? [[0.92, -0.34], [0.88, -0.12], [0.86, 0.3], [0.94, 0.85], [1.04, 1.35], [1.12, 1.74], [1.06, 1.98], [0.72, 2.16], [0.34, 2.28], [0.001, 2.34]]
    : [[0.8, -0.34], [0.76, -0.14], [0.7, 0.28], [0.74, 0.8], [0.84, 1.34], [0.94, 1.76], [0.9, 1.98], [0.62, 2.16], [0.3, 2.28], [0.001, 2.33]]
  const tY0 = H + torsoProfile[0]![1]
  const tY1 = H + torsoProfile[torsoProfile.length - 1]![1]
  const torso = lathe(torsoProfile.map(([r, y]) => [r, H + y]), 28, goalie ? 0.8 : 0.74)
  b.add({
    geo: torso,
    role: 'jersey',
    weights: (p) => {
      const sp = smooth(H + 0.2, H + 0.7, p.y)
      const ch = smooth(H + 1.05, H + 1.55, p.y)
      return [['hips', 1 - sp], ['spine', sp * (1 - ch)], ['chest', sp * ch]]
    },
    uv: (p, t) => [aroundU(p, t), R.torso[0] + ((p.y - tY0) / (tY1 - tY0)) * (R.torso[1] - R.torso[0])],
  })

  // ── breezers (padded pants) around the pelvis ──
  const breezer = lathe(
    goalie
      ? [[0.001, H - 0.66], [0.8, H - 0.64], [0.88, H - 0.3], [0.84, H + 0.1], [0.74, H + 0.4]]
      : [[0.001, H - 0.62], [0.72, H - 0.6], [0.78, H - 0.3], [0.74, H + 0.08], [0.66, H + 0.36]],
    20,
    0.86
  )
  b.add({ geo: breezer, role: 'pants', weights: only('hips') })

  // ── legs: one tube hip → ankle; breezer leg, hem, knee, shin, striped sock ──
  for (const side of [1, -1] as const) {
    const sx = side * RIG.hipHalfWidth
    const L = side > 0 ? 'L' : 'R'
    const thigh = `thigh_${L}` as BoneName
    const shin = `shin_${L}` as BoneName
    const hem = H - 0.98
    const ankle = H - RIG.thigh - RIG.shin
    const legProfile: Array<[number, number]> = goalie
      ? [[0.17, ankle], [0.2, ankle + 0.5], [0.24, H - 1.5], [0.36, hem - 0.02], [0.42, hem], [0.46, H - 0.5], [0.44, H - 0.1], [0.34, H + 0.2]]
      : [[0.16, ankle], [0.17, ankle + 0.25], [0.2, ankle + 0.8], [0.23, H - 1.85], [0.27, H - 1.45], [0.25, H - 1.15], [0.29, hem - 0.02], [0.37, hem], [0.41, H - 0.55], [0.41, H - 0.15], [0.31, H + 0.18]]
    const leg = lathe(legProfile, 16)
    leg.translate(sx, 0, 0)
    b.add({
      geo: leg,
      role: (p) => (p.y > hem - 0.01 ? 'pants' : 'jersey'),
      weights: (p) => {
        const hipW = smooth(H - 0.25, H + 0.12, p.y)
        const k = 1 - smooth(H - 1.72, H - 1.28, p.y)
        return [['hips', hipW], [thigh, (1 - hipW) * (1 - k)], [shin, (1 - hipW) * k]]
      },
      uv: (p, t) => (p.y > hem - 0.01 ? null : [aroundU(p, t), R.sock[0] + ((p.y - ankle) / (hem - ankle)) * (R.sock[1] - R.sock[0])]),
    })

    // skate: boot, toe cap, blade holder, steel runner (foot bone at the ankle)
    const f = rest[`foot_${L}` as BoneName]
    const boot = new THREE.BoxGeometry(0.36, 0.42, 0.95, 1, 1, 2)
    boot.translate(f.x, f.y - 0.1, f.z + 0.14)
    const toe = new THREE.CylinderGeometry(0.18, 0.18, 0.3, 12, 1, false, -Math.PI / 2, Math.PI)
    toe.rotateX(0)
    toe.translate(f.x, f.y - 0.16, f.z + 0.6)
    const holder = new THREE.BoxGeometry(0.1, 0.07, 0.95)
    holder.translate(f.x, f.y - 0.31, f.z + 0.16)
    const runner = new THREE.BoxGeometry(0.035, 0.06, 1.06)
    runner.translate(f.x, f.y - RIG.skate + 0.03, f.z + 0.16)
    const fb = `foot_${L}` as BoneName
    b.add({ geo: boot, role: 'boot', weights: only(fb) })
    b.add({ geo: toe, role: 'boot', weights: only(fb) })
    b.add({ geo: holder, role: 'boot', weights: only(fb) })
    b.add({ geo: runner, role: 'steel', weights: only(fb) })

    if (goalie) {
      // leg pad: bends with the knee (thigh-rise above, shin below)
      const k = rest[shin]
      const pad = new THREE.BoxGeometry(0.88, 2.15, 0.52, 1, 6, 1)
      pad.translate(k.x + side * 0.02, k.y - 0.55, k.z + 0.22)
      const padW = (p: THREE.Vector3): Weights => {
        const s = 1 - smooth(k.y - 0.2, k.y + 0.2, p.y)
        return [[thigh, 1 - s], [shin, s]]
      }
      b.add({ geo: pad, role: 'pad', weights: padW })
      for (const dy of [0.15, -0.55, -1.25]) {
        const trim = new THREE.BoxGeometry(0.9, 0.12, 0.04)
        trim.translate(k.x + side * 0.02, k.y + dy, k.z + 0.49)
        b.add({ geo: trim, role: 'padTrim', weights: padW })
      }
      const roll = new THREE.CylinderGeometry(0.22, 0.22, 0.9, 12)
      roll.rotateZ(Math.PI / 2)
      roll.translate(k.x + side * 0.02, k.y + 0.52, k.z + 0.32)
      b.add({ geo: roll, role: 'pad', weights: only(thigh) })
    }
  }

  // ── arms: one sleeve tube shoulder → wrist through the elbow, + glove ──
  for (const side of [1, -1] as const) {
    const L = side > 0 ? 'L' : 'R'
    const sh = rest[`shoulder_${L}` as BoneName]
    const yS = sh.y
    const [r0, r1, r2] = layout.sleeve
    const top = yS + 0.14
    const wrist = yS - RIG.upperArm - RIG.forearm
    const sleeve = lathe(
      [[r2 * 0.95, wrist + 0.12], [r2, wrist + 0.3], [r1 * 0.95, yS - RIG.upperArm - 0.25], [r1, yS - RIG.upperArm], [r1 * 1.08, yS - 0.6], [r0, yS - 0.12], [r0 * 0.8, yS + 0.08], [0.001, top]],
      14
    )
    sleeve.translate(sh.x, 0, sh.z)
    const shoulderB = `shoulder_${L}` as BoneName
    const upper = `upperarm_${L}` as BoneName
    const fore = `forearm_${L}` as BoneName
    b.add({
      geo: sleeve,
      role: 'jersey',
      weights: (p) => {
        const c = 0.45 * smooth(yS - 0.3, yS + 0.08, p.y)
        const f = 1 - smooth(yS - 1.25, yS - 0.88, p.y)
        return [[shoulderB, c], [upper, (1 - c) * (1 - f)], [fore, (1 - c) * f]]
      },
      uv: (p, t) => [aroundU(p, t), R.sleeve[0] + ((p.y - (wrist + 0.12)) / (top - (wrist + 0.12))) * (R.sleeve[1] - R.sleeve[0])],
    })

    // glove at the hand (hand bone sits at the wrist)
    const hand = `hand_${L}` as BoneName
    const hp = rest[hand]
    if (goalie && side > 0) {
      // catching glove: big pocket + cuff
      const pocket = new THREE.CylinderGeometry(0.56, 0.5, 0.24, 20)
      pocket.rotateZ(Math.PI / 2)
      pocket.translate(hp.x + 0.08, hp.y - 0.22, hp.z + 0.05)
      const cuff = new THREE.CylinderGeometry(0.27, 0.25, 0.4, 12)
      cuff.translate(hp.x, hp.y + 0.05, hp.z)
      b.add({ geo: pocket, role: 'pad', weights: only(hand) })
      b.add({ geo: cuff, role: 'pad', weights: only(hand) })
    } else if (goalie) {
      // blocker: flat board on the back of the stick hand
      const board = new THREE.BoxGeometry(0.1, 0.95, 0.62)
      board.translate(hp.x - 0.18, hp.y - 0.2, hp.z + 0.04)
      const mitt = new THREE.BoxGeometry(0.34, 0.46, 0.4)
      mitt.translate(hp.x, hp.y - 0.18, hp.z)
      b.add({ geo: board, role: 'pad', weights: only(hand) })
      b.add({ geo: mitt, role: 'gloves', weights: only(hand) })
    } else {
      const mitt = new THREE.BoxGeometry(0.36, 0.5, 0.42, 1, 2, 1)
      mitt.translate(hp.x, hp.y - 0.2, hp.z + 0.02)
      const cuff = new THREE.CylinderGeometry(0.23, 0.2, 0.34, 12)
      cuff.translate(hp.x, hp.y + 0.1, hp.z)
      b.add({ geo: mitt, role: 'gloves', weights: only(hand) })
      b.add({ geo: cuff, role: 'gloves', weights: only(hand) })
    }
  }

  // ── neck + head: face, helmet with an open front, visor / goalie mask ──
  const nk = rest.neck
  const neck = new THREE.CylinderGeometry(0.19, 0.22, 0.42, 12)
  neck.translate(nk.x, nk.y + 0.12, nk.z)
  b.add({ geo: neck, role: 'skin', weights: (p) => [['chest', 1 - smooth(nk.y, nk.y + 0.25, p.y)], ['neck', smooth(nk.y, nk.y + 0.25, p.y)]] })
  const hd = rest.head
  const face = new THREE.SphereGeometry(0.27, 16, 12)
  face.scale(0.86, 1.04, 0.94)
  face.translate(hd.x, hd.y + 0.25, hd.z + 0.05)
  b.add({ geo: face, role: 'skin', weights: only('head') })
  if (goalie) {
    const mask = new THREE.SphereGeometry(0.4, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.74)
    mask.scale(0.95, 1.08, 1.12)
    mask.translate(hd.x, hd.y + 0.28, hd.z + 0.02)
    b.add({ geo: mask, role: 'mask', weights: only('head') })
    const cage = new THREE.SphereGeometry(0.415, 14, 8, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.36, Math.PI * 0.36)
    cage.scale(0.95, 1.08, 1.12)
    cage.translate(hd.x, hd.y + 0.28, hd.z + 0.02)
    b.add({ geo: cage, role: 'cage', weights: only('head') })
  } else {
    const crown = new THREE.SphereGeometry(0.36, 18, 6, 0, Math.PI * 2, 0, Math.PI * 0.3)
    const backShell = new THREE.SphereGeometry(0.36, 18, 6, Math.PI * 0.73, Math.PI * 1.54, Math.PI * 0.3, Math.PI * 0.38)
    for (const g of [crown, backShell]) {
      g.scale(0.96, 0.96, 1.1)
      g.translate(hd.x, hd.y + 0.3, hd.z - 0.02)
      b.add({ geo: g, role: 'helmet', weights: only('head') })
    }
    const visor = new THREE.CylinderGeometry(0.37, 0.365, 0.15, 16, 1, true, -Math.PI * 0.26, Math.PI * 0.52)
    visor.scale(0.96, 1, 1.1)
    visor.translate(hd.x, hd.y + 0.28, hd.z - 0.02)
    b.add({ geo: visor, role: 'visor', weights: only('head') })
  }

  // ── stick (shaft on `stick`, blade on `stick_blade`) ──
  if (goalie) {
    const shaft = new THREE.BoxGeometry(0.09, 2.6, 0.07)
    shaft.translate(0, 2.2 + 1.3, 0)
    const paddle = new THREE.BoxGeometry(0.22, 2.2, 0.08)
    paddle.translate(0, 1.1, 0)
    b.add({ geo: shaft, role: 'stick', weights: only('stick') })
    b.add({ geo: paddle, role: 'stick', weights: only('stick') })
    const blade = new THREE.BoxGeometry(1.5, 0.3, 0.06)
    blade.translate(0.72, 0.15, 0)
    b.add({ geo: blade, role: 'stick', weights: only('stick_blade') })
  }
  // (a skater's stick is drawn by stickMesh.ts on the stick bone)

  return { geo: b.build(), roles: b.roles }
}

// ── Blender-authored body (scripts/blender → gltfAthlete.ts) ────────────────

const ROLE_SET = new Set(Object.keys(ROUGH))
const roughCache = new WeakMap<AthleteTemplate, THREE.BufferAttribute>()

/**
 * A rig geometry that SHARES the template's vertex buffers (positions,
 * normals, skin indices/weights, roughness) — the GPU keeps one copy of the
 * body per kind — and owns only its UVs (its jersey-atlas slot) and colours.
 */
export function templateGeometry(t: AthleteTemplate, slot: number): { geo: THREE.BufferGeometry; roles: Role[] } {
  const n = t.position.count
  const roles = t.roles.map((r) => (ROLE_SET.has(r) ? (r as Role) : 'jersey'))
  let rough = roughCache.get(t)
  if (!rough) {
    const a = new Float32Array(n)
    for (let i = 0; i < n; i++) a[i] = ROUGH[roles[i]!]
    rough = new THREE.BufferAttribute(a, 1)
    roughCache.set(t, rough)
  }
  const [cu, cv] = atlasOffset(slot)
  const whiteV = (ATLAS_REGIONS.white[0] + ATLAS_REGIONS.white[1]) / 2
  const uv = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const atlas = roles[i] === 'jersey'
    const lu = atlas ? Math.min(0.998, Math.max(0.002, t.uvLocal[i * 2]!)) : 0.5
    const lv = atlas ? Math.min(0.998, Math.max(0.002, t.uvLocal[i * 2 + 1]!)) : whiteV
    uv[i * 2] = cu + lu / ATLAS_GRID
    uv[i * 2 + 1] = cv + lv / ATLAS_GRID
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', t.position)
  g.setAttribute('normal', t.normal)
  g.setAttribute('skinIndex', t.skinIndex)
  g.setAttribute('skinWeight', t.skinWeight)
  g.setAttribute('aRough', rough)
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
  return { geo: g, roles }
}

/**
 * Geometry for an OWNER-supplied body (gltfAthlete OwnerAssets): shares the
 * template's buffers like templateGeometry, draws in material groups
 * (0 clothes, 1 gear, 2 visor). uv = the clothes vertices moved into this
 * player's kit-atlas slot (numbers/name are painted per slot), everything else
 * the owner's own UVs; uv1 = the owner's UVs everywhere (normal maps).
 */
export function ownerGeometry(t: AthleteTemplate, slot: number): THREE.BufferGeometry {
  const n = t.position.count
  const [cu, cv] = atlasOffset(slot)
  const uv = new Float32Array(t.uvLocal)
  for (const g of t.groups ?? []) {
    if (g.group !== 'clothes') continue
    for (let i = g.start; i < g.start + g.count; i++) {
      uv[i * 2] = cu + Math.min(0.998, Math.max(0.002, t.uvLocal[i * 2]!)) / ATLAS_GRID
      uv[i * 2 + 1] = cv + Math.min(0.998, Math.max(0.002, t.uvLocal[i * 2 + 1]!)) / ATLAS_GRID
    }
  }
  let uv1 = ownerUv1.get(t)
  if (!uv1) {
    uv1 = new THREE.BufferAttribute(t.uvLocal, 2)
    ownerUv1.set(t, uv1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', t.position)
  g.setAttribute('normal', t.normal)
  g.setAttribute('skinIndex', t.skinIndex)
  g.setAttribute('skinWeight', t.skinWeight)
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('uv1', uv1)
  if (t.uvOwn) g.setAttribute('uv2', t.uvOwn)
  if (t.sleeveAt) g.setAttribute('sleeve', t.sleeveAt)
  if (t.trunkAt) g.setAttribute('trunk', t.trunkAt)
  if (t.goalie && t.joints.hand_R) g.setAttribute('fist', fistOf(t))
  const order = ['clothes', 'gear', 'visor', 'helmet']
  for (const gr of t.groups ?? []) g.addGroup(gr.start, gr.count, order.indexOf(gr.group))
  if (t.index) {
    let index = ownerIndex.get(t)
    if (!index) ownerIndex.set(t, (index = new THREE.BufferAttribute(t.index, 1)))
    g.setIndex(index)
    g.setDrawRange(0, n)
    g.userData.full = n
    g.userData.levels = [t.groups!, ...(t.levels ?? [])].map((l) => l.reduce<DetailLevels[number]>((a, r) => { a[order.indexOf(r.group)] = { start: r.start, count: r.count }; return a }, []))
  }
  return g
}
/** How far each point of the goalie's blocker fist goes to open round his bottle (bottle.ts; ownerKit.ts gearMaterial moves them). */
const fists = new WeakMap<AthleteTemplate, THREE.BufferAttribute>()
function fistOf(t: AthleteTemplate): THREE.BufferAttribute {
  let had = fists.get(t)
  if (had) return had
  const n = t.position.count, out = new Float32Array(n * 3), hand = BONE_NAMES.indexOf('hand_R'), wrist = t.joints.hand_R!, F = fistFrame(), p = new THREE.Vector3(), d = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    let w = 0
    for (let k = 0; k < 4; k++) if (t.skinIndex.getComponent(i, k) === hand) w += t.skinWeight.getComponent(i, k)
    if (w < 0.5) continue
    fistOpens(p.fromBufferAttribute(t.position, i).sub(wrist), d, F).toArray(out, i * 3)
  }
  fists.set(t, (had = new THREE.BufferAttribute(out, 3)))
  return had
}
const depths = new WeakMap<object, THREE.MeshDepthMaterial>()
function hungDepth(t: AthleteTemplate): THREE.MeshDepthMaterial {
  let m = depths.get(t.sleeves!)
  if (!m) depths.set(t.sleeves!, (m = sleeveDepth(t.sleeves!, sleeveSlot(t.follow!.names))))
  return m
}
const ownerUv1 = new WeakMap<AthleteTemplate, THREE.BufferAttribute>(), ownerIndex = new WeakMap<AthleteTemplate, THREE.BufferAttribute>()

/** Blade centre in the carry, root space (ft): forehand side (+X = his left), out front. Matches math.puckCarriedOffset. */
export const CARRY_BLADE = { x: 1.0, z: 4.1 }
/** How far down the shaft a carrier's top hand may choke to keep the blade on a puck in close (ft; W3 S4). */
export const CARRY_CHOKE_FT = 0.5
/**
 * In close the shaft from the top hand to the blade is at most this long (ft):
 * a longer stick (the owner rigs' is 5.6 ft) chokes further down so the blade
 * still reaches a puck a stride in front of him.
 */
export const CARRY_TIGHT_SHAFT_FT = 4.2

/**
 * The skater's torso and head (rubric line 12; settleTorso): the grip asks for
 * a lean of the torso (hips → neck, from vertical); at most `topUp` rad is
 * added to what the body already has, never past `maxLean`; the face is lifted
 * to at most `headDown` rad below the horizontal (eyes up the ice).
 */
export const TORSO = { topUp: 0.5, maxLean: (48 * Math.PI) / 180, headDown: (14 * Math.PI) / 180, twist: 0.4 } as const

/**
 * The two-handed stick (rubric line 12): the top hand at the front of his
 * top-hand hip (`lift` above the hip joints, `fwd` ahead of them, at `side` of
 * the shoulder's x), the stick held at the knob so the shaft runs forward and
 * down at a real lie, never steeper than `maxShaft` rad to the ice (the cane);
 * the hand never further back than `back` behind the hip joints; whatever
 * moves it after, the shaft never stands steeper than `caneMax` (the cane).
 */
export const TOP_HAND = { lift: 0.25, fwd: 0.45, side: 0.85, back: 0.1, maxShaft: (55 * Math.PI) / 180, minUnderHip: 0.6, caneMax: (62 * Math.PI) / 180 } as const
/**
 * The same spot for a body whose gloves close round the shaft (posekit.default_top,
 * its glove branch): the wrist then rides a palm's length above the shaft, so the
 * knob sits lower and outside the hip, where the top wrist comes over the shaft
 * without folding the elbow shut.
 * (2026-12-04: `fwd` 0.5 -> 0.25. The carrier's puck is drawn about 2.7 ft from his
 * middle, and a hand half a foot ahead of the hip left under 2.6 ft of ice between
 * hand and blade: the shaft stood at 55 deg and the top glove came off its line in
 * the worst tenth of frames (74 deg). A quarter foot back the carry runs at 45 deg
 * and 30. At 0.1 it is flatter still (44, 14) but the low hand misses the shaft more
 * often under the stickhandle loop: 5 inches off in the worst twentieth.)
 */
export const TOP_HAND_HELD = { lift: -0.2, fwd: 0.25, side: 1.3 } as const

/**
 * The lance guard (VT17): a two-handed blade less than `foreFt` out to his
 * forehand side (fully at `foreFt` − 0.5 and across) brings the top hand
 * forward to `aheadFt` behind it, so the stick never runs straight out ahead
 * of him from the hip (the lance test: ≥ 2.5 ft ahead and < 0.5 ft across).
 */
export const LANCE_GUARD = { foreFt: 0.95, aheadFt: 2.0 } as const

/** Segment lengths the pose / IK maths uses (the owner's rig keeps its own proportions). */
export interface RigDims {
  upperArm: number
  forearm: number
  thigh: number
  shin: number
  /** Ankle-joint height above the ice at rest. */
  skate: number
  stickLen: number
}
const RIG_DIMS: RigDims = { upperArm: RIG.upperArm, forearm: RIG.forearm, thigh: RIG.thigh, shin: RIG.shin, skate: RIG.skate, stickLen: RIG.stickLen }

/** Rest offsets from a template's joints (every bone present), else null. */
function offsetsFromJoints(t: AthleteTemplate): Record<BoneName, [number, number, number]> | null {
  const j = t.joints
  if (!BONE_NAMES.every((b) => j[b] || TWIST_BONES.includes(b))) return null
  const out = {} as Record<BoneName, [number, number, number]>
  for (const b of BONE_NAMES) {
    const p = PARENT[b]
    const v = j[b] ?? j[p!]!
    const q = p ? j[p]! : new THREE.Vector3()
    out[b] = [v.x - q.x, v.y - q.y, v.z - q.z]
  }
  return out
}

/**
 * Hooks a clip layer (animLayer.ts) uses to blend authored motion into the
 * procedural pose at the right points of AthleteRig.apply().
 */
export interface PoseOverlay {
  /** After the procedural body pose (torso, legs, hips) is written. */
  body(bones: Record<BoneName, THREE.Bone>): void
  /** After the procedural stick is placed, before the hands are solved onto it. */
  stick(bones: Record<BoneName, THREE.Bone>): void
  /** After the IK: the clips' own (baked) arm motion. */
  arms(bones: Record<BoneName, THREE.Bone>): void
  /** A clip at full weight sets every arm bone in `arms`: whatever the hands were solved to before it is thrown away. */
  ownsArms?(): boolean
  /** How strongly each hand must then be locked onto the shaft (0..1). */
  grip?(): { L: number; R: number }
  /** The stick as the playing clips hold it in the hands (rideGrip.ts); null = no stick-hands clip is on. */
  ride?(): RideSample | null
}

// ── rig ─────────────────────────────────────────────────────────────────────

const _v = new THREE.Vector3()
const _w = new THREE.Vector3()
const _q0 = new THREE.Quaternion()
/** A clip's blade at or under the first height (heel, ft, on the clip's own level body) is on the ice and is held to the real ice; by the second it is in the air and left alone. */
const CLIP_BLADE_ICE_FT = [0.3, 1.1] as const
const _q1 = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const _q3 = new THREE.Quaternion()
const HALF_TURN_Y = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
const MIRROR_CENTRE = ['hips', 'spine', 'chest', 'neck', 'head'] as const
const MIRROR_PAIRS = (['shoulder', 'upperarm', 'forearm', 'hand', 'thigh', 'shin', 'foot'] as const).map((n) => [`${n}_L`, `${n}_R`] as [BoneName, BoneName])
const _u = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _inv = new THREE.Matrix4()
const _m0 = new THREE.Matrix4()
const _m1 = new THREE.Matrix4()
const UP = new THREE.Vector3(0, 1, 0)
const toV3 = (v: THREE.Vector3): V3 => ({ x: v.x, y: v.y, z: v.z })

const bladeCache = new WeakMap<THREE.BufferGeometry, { boneIndex: number; local: THREE.Vector3 } | null>()

/**
 * The blade's centre in the local frame of the bone that skins it, from the
 * bind pose: the stick's verts (weighted > 0.6 to `stick` / `stick_blade`)
 * within 0.3 ft of the stick's lowest point. Cached per geometry.
 */
export function bladeAnchor(mesh: THREE.SkinnedMesh): { bone: THREE.Bone; local: THREE.Vector3 } | null {
  const geo = mesh.geometry
  let hit = bladeCache.get(geo)
  if (hit === undefined) {
    hit = null
    const bones = mesh.skeleton.bones
    const stickIdx = new Set(bones.map((b, i) => (b.name === 'stick' || b.name === 'stick_blade' ? i : -1)).filter((i) => i >= 0))
    const P = geo.getAttribute('position')
    const J = geo.getAttribute('skinIndex')
    const W = geo.getAttribute('skinWeight')
    if (stickIdx.size && P && J && W) {
      const verts: Array<{ i: number; bone: number }> = []
      let minY = Infinity
      for (let i = 0; i < P.count; i++) {
        for (let c = 0; c < 4; c++) {
          const b = J.getComponent(i, c)
          if (stickIdx.has(b) && W.getComponent(i, c) > 0.6) {
            verts.push({ i, bone: b })
            // bind space = mesh space at bind; the blade is the stick's low end
            const y = new THREE.Vector3().fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix).y
            if (y < minY) minY = y
            break
          }
        }
      }
      const v = new THREE.Vector3()
      const sum = new Map<number, { x: number; y: number; z: number; n: number }>()
      for (const { i, bone } of verts) {
        v.fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix)
        if (v.y > minY + 0.3) continue
        const s = sum.get(bone) ?? { x: 0, y: 0, z: 0, n: 0 }
        s.x += v.x; s.y += v.y; s.z += v.z; s.n++
        sum.set(bone, s)
      }
      // the bone carrying most of the blade
      let best: [number, { x: number; y: number; z: number; n: number }] | null = null
      for (const e of sum) if (!best || e[1].n > best[1].n) best = e
      if (best && best[1].n > 0) {
        const [bi, s] = best
        // skinned world = bone.matrixWorld · boneInverse · bindMatrix · v  →  bone-local = boneInverse · (bindMatrix · v)
        const local = new THREE.Vector3(s.x / s.n, minY, s.z / s.n).applyMatrix4(mesh.skeleton.boneInverses[bi]!)
        hit = { boneIndex: bi, local }
      }
    }
    bladeCache.set(geo, hit)
  }
  return hit ? { bone: mesh.skeleton.bones[hit.boneIndex]!, local: hit.local } : null
}

const hiddenStick = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, number>()

/**
 * Collapse the body mesh's own stick (verts skinned > 0.5 to `stick` /
 * `stick_blade`) to a point, once per shared position buffer; returns the
 * blade's azimuth about the shaft in the stick bone's rest frame (rad, from +X
 * toward +Z; 0 when the blade isn't on the stick bone).
 */
function hideBodyStick(mesh: THREE.SkinnedMesh, blade: { bone: THREE.Bone; local: THREE.Vector3 } | null): number {
  const geo = mesh.geometry
  const P = geo.getAttribute('position')
  const known = hiddenStick.get(P)
  if (known !== undefined) return known
  const phi = blade && blade.bone.name === 'stick' && Math.hypot(blade.local.x, blade.local.z) > 0.05 ? Math.atan2(blade.local.z, blade.local.x) : 0
  const N = geo.getAttribute('normal')
  const J = geo.getAttribute('skinIndex')
  const W = geo.getAttribute('skinWeight')
  const bones = mesh.skeleton.bones
  const idx = new Set(bones.map((b, i) => (b.name === 'stick' || b.name === 'stick_blade' ? i : -1)).filter((i) => i >= 0))
  if (P && J && W && idx.size) {
    for (let i = 0; i < P.count; i++) {
      let w = 0
      for (let c = 0; c < 4; c++) if (idx.has(J.getComponent(i, c))) w += W.getComponent(i, c)
      if (w <= 0.5) continue
      P.setXYZ(i, 0, 0, 0)
      N?.setXYZ(i, 0, 1, 0)
    }
    P.needsUpdate = true
    if (N) N.needsUpdate = true
  }
  hiddenStick.set(P, phi)
  return phi
}

/**
 * The visor's triangles (non-indexed body geometry, one role per vertex) as a
 * geometry of their own (glassVisor), and those triangles collapsed out of the
 * body once. Shared template buffers are shared here too: cached per position
 * buffer, so every rig on one template gets the same visor geometry.
 */
const visorGeoCache = new WeakMap<THREE.BufferAttribute | THREE.InterleavedBufferAttribute, THREE.BufferGeometry | null>()
function visorGeometry(body: THREE.BufferGeometry, roles: readonly Role[]): THREE.BufferGeometry | null {
  const P = body.getAttribute('position') as THREE.BufferAttribute
  if (visorGeoCache.has(P)) return visorGeoCache.get(P)!
  if (body.index) { visorGeoCache.set(P, null); return null }
  const N = body.getAttribute('normal') as THREE.BufferAttribute | undefined
  const J = body.getAttribute('skinIndex') as THREE.BufferAttribute
  const W = body.getAttribute('skinWeight') as THREE.BufferAttribute
  const tris: number[] = []
  for (let t = 0; t + 2 < P.count; t += 3) if (roles[t] === 'visor' && roles[t + 1] === 'visor' && roles[t + 2] === 'visor') tris.push(t)
  if (!tris.length) { visorGeoCache.set(P, null); return null }
  const n = tris.length * 3
  const pos = new Float32Array(n * 3)
  const nor = new Float32Array(n * 3)
  const ji = new Float32Array(n * 4)
  const wi = new Float32Array(n * 4)
  let k = 0
  for (const t of tris) {
    for (let v = t; v < t + 3; v++, k++) {
      pos.set([P.getX(v), P.getY(v), P.getZ(v)], k * 3)
      nor.set(N ? [N.getX(v), N.getY(v), N.getZ(v)] : [0, 0, 1], k * 3)
      ji.set([J.getX(v), J.getY(v), J.getZ(v), J.getW(v)], k * 4)
      wi.set([W.getX(v), W.getY(v), W.getZ(v), W.getW(v)], k * 4)
    }
  }
  // the opaque body loses them (no tinted shell under the glass)
  for (const t of tris) for (let v = t; v < t + 3; v++) { P.setXYZ(v, 0, 0, 0); N?.setXYZ(v, 0, 1, 0) }
  P.needsUpdate = true
  if (N) N.needsUpdate = true
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ji, 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(wi, 4))
  visorGeoCache.set(P, g)
  return g
}

/** Clear polycarbonate: a faint cool tint, the face through it, a sharp glint off the lights. */
export function visorGlassMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0xcfe2ee, transparent: true, opacity: 0.24, roughness: 0.04, metalness: 0.55, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide })
}

export class AthleteRig {
  /** World placement (position, heading, bank). The skeleton hangs below. */
  readonly root = new THREE.Group()
  readonly bones = {} as Record<BoneName, THREE.Bone>
  readonly mesh: THREE.SkinnedMesh
  kit: Kit | null = null
  /** The visor's tint (vertex colour): dark smoked by default; the bench figures read clear (benchPeople.ts). */
  visorColor = 0x1a2128
  skin: number
  readonly stickColor: number
  private readonly roles: Role[]

  /** True when the body is the Blender-authored mesh (template), false = procedural. */
  readonly authored: boolean

  /** Segment lengths for the IK / hip-height maths (the RIG constants unless the body is an owner import). */
  dims: RigDims

  /** Each bone's rest offset from its parent (ft): the clips' own skeleton (rideGrip.ts). */
  readonly restOff: Record<BoneName, [number, number, number]>

  /** Where each glove's palm holds the shaft, in its hand bone's frame (zero = the wrist joint). */
  readonly gripPalm: Record<'L' | 'R', THREE.Vector3>

  /**
   * How far the palm sits past the wrist, along the forearm (ft; 0 = the wrist).
   * The arm IK aims the PALM at the grip point: a solve to the wrist left an
   * owner glove's palm ~0.4 ft past the shaft, and the reach short of a real
   * grip a third of the way down.
   */
  /** The line each glove closes round, blade end to knob end, in its hand bone's frame (null = no glove data). */
  readonly gripAxis: Record<'L' | 'R', THREE.Vector3 | null>

  /** How far past its limits the last hold asked each wrist to go (rad; 0 = a hold the wrist can make). Read by the gym. */
  readonly holdOver = { L: 0, R: 0 }

  get palmExt(): number {
    return Math.max(0, -Math.min(this.gripPalm.L.y, this.gripPalm.R.y))
  }

  /** Shoulder → palm at full stretch (ft). */
  get armReach(): number {
    return this.dims.upperArm + this.dims.forearm + this.palmExt
  }

  constructor(readonly goalie: boolean, readonly slot: number, material: THREE.Material | THREE.Material[], template?: AthleteTemplate | null) {
    this.skin = SKIN_TONES[2]
    this.stickColor = STICK_TONES[(slot * 7) % STICK_TONES.length]!
    // An owner body keeps its own proportions: rest offsets + segment lengths
    // come from its joints. (Blender/procedural bodies are built on RIG.)
    const ownOff = template?.groups ? offsetsFromJoints(template) : null
    const off = ownOff ?? restBoneOffsets(goalie)
    this.restOff = off
    const len = (b: BoneName) => Math.hypot(...off[b])
    this.dims = ownOff
      ? { upperArm: len('forearm_L'), forearm: len('hand_L'), thigh: len('shin_L'), shin: len('foot_L'), skate: template!.joints.foot_L!.y, stickLen: template!.stickLen ?? RIG.stickLen }
      : RIG_DIMS
    this.gripPalm = { L: template?.grip?.L?.clone() ?? new THREE.Vector3(), R: template?.grip?.R?.clone() ?? new THREE.Vector3() }
    this.gripAxis = { L: template?.gripAxis?.L?.clone() ?? null, R: template?.gripAxis?.R?.clone() ?? null }
    for (const name of BONE_NAMES) {
      const bone = new RigBone()
      bone.name = name
      const o = off[name]
      bone.position.set(o[0], o[1], o[2])
      this.bones[name] = bone
    }
    for (const name of BONE_NAMES) {
      const parent = PARENT[name]
      if (parent) this.bones[parent].add(this.bones[name])
    }
    for (const n of ['thigh_L', 'thigh_R'] as const) this.bones[n].rotation.order = 'ZXY'
    for (const n of ['shin_L', 'shin_R'] as const) this.bones[n].rotation.order = 'YXZ'

    const { geo, roles } = template?.groups ? { geo: ownerGeometry(template, slot), roles: [] as Role[] } : template ? templateGeometry(template, slot) : buildBody(slot, goalie)
    this.authored = !!template
    this.roles = roles
    this.mesh = new THREE.SkinnedMesh(geo, material)
    this.mesh.name = goalie ? 'goalie' : 'skater'
    this.mesh.add(this.bones.root)
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    // A fixed bound (root space). Left null, three CPU-skins every vertex the
    // first time a rig is drawn (render-list sorting calls computeBoundingSphere):
    // 30–100 ms hitches whenever a line change brings a fresh rig on.
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3.2, 0), 6.5)
    this.mesh.boundingBox = new THREE.Box3(new THREE.Vector3(-6, -1, -6), new THREE.Vector3(6, 8, 6))
    this.root.add(this.mesh)
    this.root.updateMatrixWorld(true)
    const ours = BONE_NAMES.map((n) => this.bones[n])
    this.mesh.bind(template?.follow ? new FollowSkeleton(ours, template.follow, this.mesh) : new THREE.Skeleton(ours))
    if (template?.sleeves) {
      this.mesh.customDepthMaterial = hungDepth(template)
      this.mesh.userData.hung = { sleeves: template.sleeves, slot: sleeveSlot(template.follow!.names) }
    }
    if (template?.follow) {
      // his visor is clear: it throws no shadow over his eyes (the shadow pass draws it as if it were solid)
      drawBySize(this.mesh, 2)
    }
    this.hasTwist = !!template?.joints.foretwist_L || !!template?.joints.uptwist_L
    this.root.rotation.order = 'YXZ'
    this.blade = bladeAnchor(this.mesh)
    if (!goalie) {
      // The stick is drawn by stickMesh.ts: the body mesh's own stick (the owner
      // rig's is 5.6 ft, ~1 px wide at broadcast, its blade on its heel) is
      // collapsed out of the shared template buffers once; its blade's azimuth
      // about the shaft is kept so the clips' stick twist still lands the blade.
      const phi = hideBodyStick(this.mesh, this.blade)
      this.stick = new StickMesh(stickLook(slot), stickLenFor(slot), phi)
      this.bones.stick.add(this.stick.shaft, this.stick.blade)
      this.cutStick(slot)
    }
  }

  /** His own stick length, by `own` (a whole number that is his: not his figure's, or a seek that gives him another figure moves his hands). */
  cutStick(own: number): void {
    if (!this.stick) return
    const len = stickLenFor(own)
    this.weighTurn = own % 3
    this.stick.cut(len)
    this.dims = { ...this.dims, stickLen: len }
    if (this.mesh.skeleton instanceof FollowSkeleton) this.mesh.skeleton.stickLen = len
  }
  private weighTurn = 0

  /** The drawn stick (skaters; stickMesh.ts). */
  readonly stick: StickMesh | null = null
  private readonly fwdTmp = new THREE.Vector3()

  /** Lay the drawn blade flat on the ice and keep the shaft readable on screen (after every pose change). */
  syncStick(camera: THREE.Camera | null, pxPerFtAt1: number): void {
    if (!this.stick) return
    this.fwdTmp.set(0, 0, 1).applyQuaternion(this.root.quaternion)
    this.stick.sync(this.bones.stick, this.mirrorW > 0.5, this.fwdTmp, camera, pxPerFtAt1)
  }

  /**
   * Where the blade's middle really is, in the local frame of the bone that
   * skins it — measured once from the stick geometry (its lowest verts at bind),
   * so a carried puck can sit on the DRAWN blade whatever the rig's bone layout
   * (owner sticks skin the blade to `stick`, not `stick_blade`).
   */
  readonly blade: { bone: THREE.Bone; local: THREE.Vector3 } | null

  private readonly bladeTmp = new THREE.Vector3()
  /** The drawn blade's centre in world space (null if the rig has no stick). */
  bladeWorld(): THREE.Vector3 | null {
    if (this.stick) {
      this.bones.stick.updateWorldMatrix(true, false)
      return this.stick.bladeCentre(this.bones.stick, this.mirrorW > 0.5, this.bladeTmp)
    }
    if (!this.blade) return null
    this.blade.bone.updateWorldMatrix(true, false)
    return this.bladeTmp.copy(this.blade.local).applyMatrix4(this.blade.bone.matrixWorld)
  }

  get visible(): boolean {
    return this.root.visible
  }
  set visible(v: boolean) {
    this.root.visible = v
  }

  /** Per-role colours that win over the kit (a coach in a suit: bare hands, hair, shoes). */
  roleOverride: Partial<Record<Role, number>> | null = null

  /** The clear visor (glassVisor): its own skinned mesh on this rig's skeleton. */
  visorMesh: THREE.SkinnedMesh | null = null

  /**
   * A clear polycarbonate visor (owner, 2026-11: "their visors have their skin
   * colors"): the visor's triangles are drawn by their own skinned mesh in a
   * glass material, and taken out of the opaque body. Authored / procedural
   * bodies only (an owner body has its own visor material group).
   */
  glassVisor(material: THREE.Material): void {
    if (!this.roles.length || this.visorMesh) return
    const geo = visorGeometry(this.mesh.geometry, this.roles)
    if (!geo) return
    const m = new THREE.SkinnedMesh(geo, material)
    m.name = 'visor'
    m.frustumCulled = false
    m.castShadow = false
    m.renderOrder = 2
    m.boundingSphere = this.mesh.boundingSphere
    m.boundingBox = this.mesh.boundingBox
    this.root.add(m)
    m.bind(this.mesh.skeleton, this.mesh.bindMatrix)
    this.visorMesh = m
  }

  /**
   * A coach (owner, 2026-11: "the coach shouldnt have a helmet should have a
   * suit"): this rig's own copy of the body with the helmet pulled in to a
   * hair line, the visor, skate steel and stick gone, the gloves down to bare
   * hands; the jacket, shirt and tie are painted on the sweater (textures.ts
   * paintSuitSlot). Authored / procedural bodies only.
   */
  suitUp(hair: number): void {
    if (!this.roles.length) return
    const g = this.mesh.geometry
    const P = (g.getAttribute('position') as THREE.BufferAttribute).clone()
    const N = (g.getAttribute('normal') as THREE.BufferAttribute | undefined)?.clone()
    g.setAttribute('position', P)
    if (N) g.setAttribute('normal', N)
    const centre = (pred: (i: number) => boolean): THREE.Vector3 | null => {
      const c = new THREE.Vector3()
      let n = 0
      for (let i = 0; i < P.count; i++) if (pred(i)) { c.x += P.getX(i); c.y += P.getY(i); c.z += P.getZ(i); n++ }
      return n ? c.multiplyScalar(1 / n) : null
    }
    const role = (i: number): Role => this.roles[i] ?? 'jersey'
    const helmet = centre((i) => role(i) === 'helmet')
    const handL = centre((i) => role(i) === 'gloves' && P.getX(i) > 0)
    const handR = centre((i) => role(i) === 'gloves' && P.getX(i) <= 0)
    const pull = (i: number, c: THREE.Vector3, k: number, dy = 0): void => {
      P.setXYZ(i, c.x + (P.getX(i) - c.x) * k, c.y + (P.getY(i) - c.y) * k + dy, c.z + (P.getZ(i) - c.z) * k)
    }
    for (let i = 0; i < P.count; i++) {
      const r = role(i)
      if (r === 'visor' || r === 'steel' || r === 'stick' || r === 'tape' || r === 'tapeW') {
        P.setXYZ(i, 0, 0, 0)
        N?.setXYZ(i, 0, 1, 0)
      } else if (r === 'helmet' && helmet) {
        // pulled in to the skull, and its lower edge (the ear guards, the brim) taken
        // up to the hairline so the ears and the forehead show
        pull(i, helmet, 0.86, -0.04)
        const floor = helmet.y - 0.06
        if (P.getY(i) < floor) P.setY(i, floor + (P.getY(i) - floor) * 0.3)
      }
      else if (r === 'gloves') {
        const c = P.getX(i) > 0 ? handL : handR
        if (c) pull(i, c, 0.5)
      }
    }
    P.needsUpdate = true
    if (N) N.needsUpdate = true
    this.roleOverride = { helmet: hair, gloves: this.skin, boot: 0x0b0b0d, pants: 0x1c1e24 }
  }

  /** Bare hands (officialHands.ts) take his tone too. `own`: read off his own face, so it is to be shown as it is. */
  onSkin: ((hex: number, own?: boolean) => void) | null = null

  setSkinTone(index: number): void {
    this.skin = SKIN_TONES[index] ?? SKIN_TONES[2]
    if (this.roleOverride?.gloves !== undefined) this.roleOverride.gloves = this.skin
    this.onSkin?.(this.skin)
    // (his gear, and on a coach the head, which is a group of its own)
    if (Array.isArray(this.mesh.material)) for (const m of this.mesh.material) m.userData.uSkin?.value.setHex(this.skin)
    else this.recolor()
  }

  /** Write the kit into the vertex colours. */
  recolor(): void {
    const kit = this.kit
    const col = this.mesh.geometry.getAttribute('color') as THREE.BufferAttribute | undefined
    if (!col) return // owner bodies: kit colours live in the textures
    const c = new THREE.Color()
    const padBase = 0xf2f2ee
    for (let i = 0; i < this.roles.length; i++) {
      const role = this.roles[i]!
      let hex = 0xffffff
      switch (role) {
        case 'jersey': hex = 0xffffff; break
        case 'pants': hex = kit ? kit.pants : 0x222222; break
        case 'helmet': hex = kit ? kit.helmet : 0x222222; break
        case 'gloves': hex = kit ? kit.gloves : 0x222222; break
        case 'visor': hex = this.visorColor; break
        case 'skin': hex = this.skin; break
        case 'boot': hex = 0x15171a; break
        case 'steel': hex = 0xc9ced6; break
        case 'stick': hex = this.goalie ? 0xe6e6e2 : this.stickColor; break
        case 'tape': hex = 0x141517; break
        case 'tapeW': hex = 0xeeeeee; break
        case 'pad': hex = padBase; break
        case 'padTrim': hex = kit ? (kit.jersey === 0xf4f4f2 ? kit.trim : kit.jersey) : 0x444444; break
        case 'cage': hex = 0x2a2d33; break
        case 'mask': hex = kit ? new THREE.Color(kit.helmet).lerp(new THREE.Color(0xffffff), 0.35).getHex() : 0xffffff; break
      }
      c.setHex(this.roleOverride?.[role] ?? hex)
      col.setXYZ(i, c.r, c.g, c.b)
    }
    col.needsUpdate = true
  }

  /** Nothing of what he was doing is kept: he was put somewhere else in the game (a seek, a replay). What he is (build, kit, hand) stays. */
  forget(): void {
    this.skatingLoad = this.crossBeat = this.coreSeat = this.coreLean = this.coreBrake = this.coreTurn = this.brakeEntrySpeed = this.brake = this.coast = 0
    this.bodyLed = this.liftLed = this.letGo = this.lowGone = this.elbowOut = this.boardTurn = this.boardTurnV = this.lastHip = this.lastLow = 0
    for (const s of [this.brakeSpring, this.stopHands, this.lowSlideS]) s[0] = s[1] = 0
    this.coreHip.setScalar(0); this.rideShift.setScalar(0); this.reachCorrection.setScalar(0)
    this.preStick = this.habit = this.seatRel = this.weighed = this.gripState = null
    this.eased = this.rideStat.on = this.held2 = false
    this.twistAng.foreL = this.twistAng.foreR = this.twistAng.upL = this.twistAng.upR = this.lockDelta.L = this.lockDelta.R = this.chestYaw = 0
    for (const h of ['L', 'R'] as const) {
      this.thighEnv[h] = this.holdWas[h] = null
      this.bendSet[h] = false
      this.twistWas[h] = 0
      this.handWas[h].set(0, 0, 0, 2)
    }
  }

  /** Weight of the owner's two-glove skating posture, also used by the foot lock. */
  skatingLoad = 0
  readonly brakeSpring: [number, number] = [0, 0]
  crossBeat = 0
  /** The same for his arms, a moment ahead: the hands lead the skate (armDrive.ts). */
  armBeat = 0
  /** The skating core (motion/core.ts): its share of him this frame and where it has his hips off his spot (ft); the held stick hangs from them. */
  coreSeat = 0
  /** 0..1: he plays the carrier's puck with his stick (pressStick.ts), and the top glove's extra roll on the shaft for it (rad). */
  private pressNow = 0
  /** 0..1: that is a poke now, one hand. */
  private jabNow = 0
  private readonly topRoll: Spring = [0, 0]
  /** 1, or less while his top wrist cannot follow the stick to that puck. */
  private readonly wristLets: Spring = [1, 0]
  /** Where the knob of his stick was last frame (his own frame, authored left). */
  private readonly knobAt = new THREE.Vector3()
  /** How far forward the core has his back (rad). */
  coreLean = 0
  coreBrake = 0
  /** How far the core has turned his shoulders (rad): off the puck the hold turns with them. */
  coreTurn = 0
  readonly coreHip = new THREE.Vector3()
  brakeEntrySpeed = 0
  brake = 0
  coast = 0

  /**
   * Pose the skeleton.
   * @param wx,wz   world position   @param heading  yaw (rad)
   * @param stick   'carry' (blade on the ice at the puck spot), 'shoot'
   *                (0..1 swing progress), 'raise' (celebration)
   */
  apply(wx: number, wz: number, heading: number, pose: BodyPose, stick: { mode: 'carry' | 'shoot' | 'raise'; t?: number }, overlay?: PoseOverlay | null, grip?: GripInput | null, skatingLoad = 0): void {
    this.skatingLoad = skatingLoad
    this.place('L', 0); this.place('R', 0)
    this.habit = grip?.habit && !this.goalie && grip.habit.w > 0.001 ? grip.habit : null
    const B = this.bones
    const r = this.root
    r.position.set(wx, 0, wz)
    // The cross step already banks the pelvis. Ease the extra whole-body
    // roll on hard turns so the head stays over the inside edge.
    const bank = pose.bodyRoll
    r.rotation.set(0, heading, -bank + skatingLoad * (bank - (0.55 - 0.38 * this.coast) * Math.tanh(bank / 0.55)))
    // the pose's hip height assumes RIG leg lengths; re-solve it for this body's
    let hipY = pose.hipHeight
    const d = this.dims
    if (d !== RIG_DIMS) {
      const rig = Math.max(legDrop(pose.left), legDrop(pose.right)) + RIG.skate
      const own = Math.max(legDrop(pose.left, d.thigh, d.shin), legDrop(pose.right, d.thigh, d.shin)) + d.skate
      hipY += own - rig
    }
    B.hips.position.set(0, hipY, 0)
    // bones only clips rotate: back to rest every frame (the code never sets them)
    B.hips.quaternion.identity()
    B.shoulder_L.quaternion.identity()
    B.shoulder_R.quaternion.identity()
    B.hand_L.quaternion.identity()
    B.hand_R.quaternion.identity()
    B.spine.rotation.set(pose.lean * 0.8, pose.torsoYaw * 0.6, -pose.torsoRoll)
    B.chest.rotation.set(pose.lean * 0.2, pose.torsoYaw * 0.4, 0)
    B.neck.rotation.set(-pose.lean * 0.45, -pose.torsoYaw * 0.4, 0)
    B.head.rotation.set(-pose.lean * 0.35, -pose.torsoYaw * 0.3, 0)
    const legs: Array<[THREE.Bone, THREE.Bone, THREE.Bone, BodyPose['left'], 1 | -1]> = [
      [B.thigh_L, B.shin_L, B.foot_L, pose.left, 1],
      [B.thigh_R, B.shin_R, B.foot_R, pose.right, -1],
    ]
    for (const [thigh, shin, foot, leg, side] of legs) {
      thigh.rotation.set(-leg.flex, 0, side * leg.abduct)
      shin.rotation.set(leg.knee, -side * leg.splay, 0)
      foot.rotation.set(-leg.ankle, 0, 0)
    }
    overlay?.body(B)
    // Counter-rotate the shoulders with the push before placing either hand.
    if (!this.goalie && skatingLoad) B.chest.rotation.y += 0.065 * this.crossBeat * skatingLoad * (1 - this.brake)
    // the renderer's say over the body before the stick is placed (netFront.ts: a man braced in a tie-up)
    this.preStick?.(this)
    // the grip's torso lean (gripState.ts GRIP_BEND, a target) and the head up the ice
    if (grip && !this.goalie && !grip.ownTorso) this.settleTorso(grip)
    r.updateMatrixWorld(true)
    // ── hands & stick, solved in root space ──
    _inv.copy(r.matrixWorld).invert()
    // the arm chain starts at the upper-arm joint (== the shoulder bone on RIG bodies)
    const shL = toV3(B.upperarm_L.getWorldPosition(_v).applyMatrix4(_inv))
    const shR = toV3(B.upperarm_R.getWorldPosition(_w).applyMatrix4(_inv))

    let heel: V3
    let shaftDir: V3
    /** A clip moved the stick this frame (blendStick). */
    let clipStick = false
    let bladeDir: V3
    let topGrip: number
    let lowGrip: number
    let handL: V3
    let handR: V3
    // one-handed grip: where the free (bottom) hand goes, and how far it has let go (0..1)
    let freeHand: V3 | null = null
    let freeW = 0
    // The stick is placed in the TORSO's frame, not the root's: a stop or a
    // start turns his chest up to a radian off the way he travels, and a blade
    // left out ahead of the root lay across his body where no arm reached it.
    // (A small turn is the stride's own sway: the stick does not swing with it.)
    const hipT = toV3(this.hipCentre(new THREE.Vector3()))
    const yawRaw = Math.atan2(-(shL.z - shR.z), shL.x - shR.x)
    const yawT = this.goalie ? 0 : Math.sign(yawRaw) * Math.max(0, Math.min(1.3, Math.abs(yawRaw)) - TORSO_FRAME_FREE)
    // (no frame time given = a pose asked for on its own: nothing is eased or remembered, the same pose every time)
    const wasRiding = this.rideStat.on
    this.rideStat.on = false
    this.eased = grip?.dt !== undefined
    this.frameDt = Math.min(0.1, Math.max(0, grip?.dt ?? 1 / 60))
    if (!this.eased) {
      this.seatRel = null
      this.holdWas.L = this.holdWas.R = null
      this.twistWas.L = this.twistWas.R = 0
      this.handWas.L.w = this.handWas.R.w = 2
    }
    this.chestYaw = this.goalie ? 0 : Math.max(-1.3, Math.min(1.3, yawRaw))
    const tsL = turnY(shL, hipT, -yawT)
    const tsR = turnY(shR, hipT, -yawT)
    // a body with glove data closes its gloves round the shaft (holdArm)
    // (a man with no stick in his hands, on the bench or in stripes, has nothing to hold: the search for the grip was
    // a third of every frame, spent on sticks nobody sees)
    const bare = B.stick.scale.x < 0.5
    const holds = !bare && !this.goalie && !!this.stick && !!this.gripAxis.L && !!this.gripAxis.R
    if (this.goalie) {
      heel = { x: -0.62, y: 0.02, z: 1.6 }
      bladeDir = { x: 1, y: 0, z: 0.05 }
      const top = { x: -1.0, y: hipY + 0.45, z: 1.25 }
      shaftDir = norm(sub3(top, heel))
      topGrip = Math.min(len3(sub3(top, heel)), 3.9)
      lowGrip = topGrip
      handR = add3(heel, scale3(shaftDir, topGrip))
      handL = { x: 1.2, y: hipY + 0.7, z: 1.25 } // catcher open at the side
    } else if (stick.mode === 'raise') {
      const top = { x: shR.x - 0.1, y: shR.y + 1.3, z: shR.z + 0.5 }
      shaftDir = norm({ x: -0.25, y: -1, z: -0.3 })
      heel = add3(top, scale3(shaftDir, -3.9))
      bladeDir = { x: 1, y: 0, z: 0 }
      topGrip = 3.9
      lowGrip = 3.1
      handR = add3(heel, scale3(shaftDir, topGrip))
      handL = add3(heel, scale3(shaftDir, lowGrip))
    } else {
      // carry / shoot: the carry puts the blade on the puck spot (math.puckCarriedOffset):
      // blade flat on the ice out front on the forehand side, stick at a ~45°
      // lie, top hand at the hip/waist out in front, bottom hand a third of the
      // way down the shaft. The grip (gripState.ts) is a blend of grips chosen
      // from what the sim says he is doing; without one, the two-handed carry.
      const gw = grip?.w ?? null
      this.gripState = gw ? dominantGrip(gw) : 'carry'
      let mid: V3 = { x: CARRY_BLADE.x, y: 0.02, z: CARRY_BLADE.z }
      bladeDir = { x: 1, y: 0, z: 0.28 }
      // oneHand share: the bottom hand lets go of the shaft
      let oh = 0
      let low = 0
      if (gw) {
        mid = { x: 0, y: 0, z: 0 }
        bladeDir = { x: 0, y: 0, z: 0 }
        for (const s of GRIP_STATES) {
          const k = gw[s]
          if (k <= 0) continue
          const g = GRIP_GEOM[s]
          const dir = s === 'receive' && grip?.incoming ? squareBladeDir(grip.incoming) : g.bladeDir
          mid = add3(mid, scale3(g.blade, k))
          bladeDir = add3(bladeDir, scale3(dir, k))
        }
        oh = gw.oneHand
        low = gw.faceoff + gw.ready * 0.5
      }
      mid.x += pose.stickSway * (1 - oh)
      const t = stick.mode === 'shoot' ? (stick.t ?? 0) : -1
      // W3 S4: the carrier's blade goes onto the SIM's puck (root frame,
      // authored left-handed), by the carry grip's share; the sim's puck wins,
      // the blade bends to it (never the puck to the blade).
      const pk = t < 0 && grip?.puck ? turnY({ x: grip.puck.x, y: 0, z: grip.puck.z }, hipT, -yawT) : null
      // (not while the bottom hand is letting go: a one-handed stick reaching
      // for the puck out in front is the lance, VT17)
      // (the hold is the renderer's eased puck weight, not the carry grip's
      // share: the blade gets to a puck he has just taken before the grip blend
      // is through, and a won draw puts it on the blade under the faceoff grip)
      const pkW = pk ? (grip?.puckW ?? (gw ? gw.carry : 1)) * (gw ? Math.max(0, 1 - 2.5 * gw.oneHand) : 1) : 0
      if (pk && pkW > 0) mid = { x: mid.x + (pk.x - mid.x) * pkW, y: mid.y, z: mid.z + (pk.z - mid.z) * pkW }
      if (t >= 0) {
        // the code swing (no clip): always two hands
        oh = 0
        if (t < 0.45) {
          const k = t / 0.45
          mid.z = CARRY_BLADE.z - 2.9 * k
          mid.y = 0.02 + 0.9 * k
        } else {
          const k = (t - 0.45) / 0.55
          mid.z = 0.8 + 4.0 * k
          mid.y = 0.92 + 0.6 * k
        }
      }
      bladeDir = norm(bladeDir)
      heel = add3(mid, scale3(bladeDir, -0.45))
      // Two hands (owner, 2026-11-04: "the way they hold the stick and hunch
      // over still looks bad"; rubric line 12): the top hand at the FRONT OF
      // HIS TOP-HAND HIP holding the knob, the shaft forward and down to the
      // blade at a real lie (~35-55° to the ice). The old solve put the top
      // hand out ahead of his chest and, with the blade on a puck 2-3 ft in
      // front of him, choked down until the hands sat right over the blade:
      // the shaft stood near vertical with the knob up by his face (the cane).
      // The hand keeps its height and goes back along the ice-plane line from
      // the blade until the shaft is full length (never further back than his
      // hip), and drops if the shaft would still be steeper than a real lie.
      // One hand: the top hand rides at his hip, beside the body (the stick
      // runs across him to the forehand side, blade low; never out in front).
      const hipC = this.hipCentre(new THREE.Vector3())
      // (a bent arm's length below and ahead of the shoulder: at his hip it sat a foot under a leaning
      // shoulder, the arm folded shut and the elbow jumped in a tenth of the one-handed frames)
      const TO = { x: tsR.x - 0.25, y: Math.min(hipY - 0.05, tsR.y - 0.72 * this.armReach), z: tsR.z + 0.28 * this.armReach }
      const lerpV = (a: V3, b: V3, k: number): V3 => add3(a, scale3(sub3(b, a), k))
      let full = this.dims.stickLen - 0.25
      const guardU = Math.min(1, Math.max(0, (LANCE_GUARD.foreFt - mid.x) / 0.5))
      const guardK = guardU * guardU * (3 - 2 * guardU)
      // The top hand holds the KNOB, always (owner, 2026-12-04: the hands
      // stacked a foot and a half down the shaft with the knob run on past
      // the glove; in starts and stops both slid to the one spot the arms
      // could reach). So the hand sits on the sphere of the shaft's length
      // round the blade, at the point nearest its spot at the front of his
      // top-hand hip that both arms reach with a bent elbow and that keeps the
      // shaft off his body (seatTop). A blade in close lifts the hand up and
      // out beside his ribs, as a player's does: it never slides down the shaft.
      const gapWant = HAND_GAP + 0.4 * low
      const T2raw = ((): V3 => {
        const spot = holds ? TOP_HAND_HELD : TOP_HAND
        const A = { x: tsR.x * spot.side, y: hipC.y + spot.lift - 0.35 * low, z: hipC.z + spot.fwd }
        // a blade that is his to place (not on the puck) goes out along the ice
        // until the hand's own spot is a shaft's length from it: the shaft keeps
        // its lie and the hand stays at his hip. On the puck in close he may
        // choke a little (CARRY_CHOKE_FT) before the hand has to lift.
        const dy = A.y - heel.y
        const hx = heel.x - A.x
        const hz = heel.z - A.z
        const hl = Math.hypot(hx, hz)
        const want = Math.sqrt(Math.max(0.01, full * full - dy * dy))
        let Lt = full
        if (hl > 1e-3 && want > hl) {
          let out = Math.min(SEAT.slideFt, want - hl) * (1 - pkW)
          // (never further out ahead of his skates than a carried blade sits: VT28)
          if (hz > 1e-3) out = Math.min(out, Math.max(0, hipC.z + SEAT.aheadFt - heel.z) / (hz / hl))
          heel = { x: heel.x + (hx / hl) * out, y: heel.y, z: heel.z + (hz / hl) * out }
          Lt -= Math.min(CARRY_CHOKE_FT, want - hl - out)
        }
        // what the top glove's own hold costs there (the wrist's bend and twist
        // to close round that shaft): the seat is where the glove sits easy
        const hold = holds
          ? ((): ((P: V3) => number) => {
              const Hr = turnY(heel, hipT, yawT), blade = turnY(bladeDir, ZERO3, yawT), pole = this.elbowPole(shR, -1)
              return (P) => {
                const Pr = turnY(P, hipT, yawT)
                stickQuat(B.stick.quaternion, norm(sub3(Pr, Hr)), blade, this.stick!.phi)
                gloveAt(_hg, 0, this.holdFrame('R', _hr), 0, UP, this.gripPalm.R, Pr)
                return holdCost(_hg, 0, 0, shR, pole, this.dims.upperArm, this.dims.forearm, HOLD)
              }
            })()
          : null
        if (bare) return A
        const H = toV3(hipC), from = sub3(heel, H), was = this.weighed
        // (out of the picture, or on a weak machine, he is weighed in turns; the easing below runs every frame. A blade on the puck, or one that
        // has gone somewhere else since, is weighed at once)
        if (was && this.seatRel && this.eased && grip!.dt! > 0 && pkW === 0 && was.age < this.seatEvery && len3(sub3(from, was.heel)) < SEAT.againFt) {
          was.age++
          return add3(H, was.rel)
        }
        const seat = this.seatTop(heel, A, tsR, tsL, H, Lt, gapWant, hold)
        this.weighed = { rel: sub3(seat, H), heel: from, age: was ? 1 : 1 + this.weighTurn } // (not all of them on the same frame)
        return seat
      })()
      // The seat eases over time, in the chest's frame from his hip: the weighing
      // above is rough ground (a wrist limit, a reach edge) and a seat taken
      // fresh each frame shook the hands and the stick (27 pops a skater-second
      // against 3; motion-probe). A jump of the whole body (a seek) takes it at once.
      const T2 = ((): V3 => {
        const rel = sub3(T2raw, toV3(hipC))
        const was = this.seatRel
        if (was && len3(sub3(rel, was)) < SEAT.snapFt) {
          const k = 1 - Math.exp(-Math.min(0.1, Math.max(0, grip?.dt ?? 1 / 60)) / SEAT.tau)
          this.seatRel = add3(was, scale3(sub3(rel, was), k))
        } else this.seatRel = rel
        return add3(toV3(hipC), this.seatRel)
      })()
      let top = lerpV(T2, TO, oh)
      const carry = grip?.deke?.approach
      if (carry && grip?.puck && grip.deke?.handle) {
        // Work the blade in front of the skates. The knob stays beside the
        // ribs and leads the lower glove clear of the chest as he turns.
        const centre = (tsR.x + tsL.x) * .5
        const front = (tsR.z + tsL.z) * .5
        const { sweep, face, lift, weight } = grip.deke.handle
        const catchAngle = 1.2 - .48 * yawT
        const catchTop = { x: centre - 1.15, y: .02 + Math.sqrt(Math.max(10, full ** 2 - 2.9 ** 2)), z: Math.min(hipT.z + 1.36, front + .62) }
        const catchHeel = { x: catchTop.x + 2.9 * Math.sin(catchAngle), y: .02, z: catchTop.z + 2.9 * Math.cos(catchAngle) }
        // Draw the heel in as the shaft crosses the skates.
        const span = 2.08 + .95 * sweep
        // Keep the glove ahead of the shoulder through the stride, even
        // when the torso twists away from the direction of travel.
        const knob = turnY({
          x: -1.56 - .14 * sweep,
          y: .02 + 1.4 * lift + Math.sqrt(Math.max(10, full ** 2 - span ** 2)),
          z: Math.min(hipT.z + 1.12, front + .54),
        }, hipT, -yawT)
        knob.z = Math.max(tsR.z + .4, Math.min(knob.z, hipT.z + .52 + .45 * sweep))
        const angle = .68 + .58 * sweep - yawT
        bladeDir = norm(lerpV(bladeDir, turnY({ x: -.18 + .38 * sweep + .34 * face, y: 0, z: 1 }, ZERO3, -yawT), weight))
        top = lerpV(top, lerpV(catchTop, knob, weight), carry)
        heel = lerpV(heel, lerpV(catchHeel, { x: knob.x + span * Math.sin(angle), y: .02 + lift, z: knob.z + span * Math.cos(angle) }, weight), carry)
      }
      // the blade on the puck: no slide-out, the knob runs on past the hand
      if (pkW > 0) full += (Math.min(full, len3(sub3(top, heel))) - full) * pkW
      {
        const dd = sub3(top, heel)
        const hx = heel.x - top.x
        const hz = heel.z - top.z
        const hl = Math.hypot(hx, hz)
        if (len3(dd) < full && hl > 1e-3 && full > Math.abs(dd.y)) {
          // (at most half a foot further out: the blade stays 1.5-2.5 ft ahead of his skates)
          // (none under the lance guard: it would carry the blade back out ahead of the hand)
          const want = Math.min(hl + 0.5 * (1 - guardK), Math.sqrt(full * full - dd.y * dd.y))
          heel = { x: top.x + (hx / hl) * want, y: heel.y, z: top.z + (hz / hl) * want }
        }
      }
      const d = sub3(top, heel)
      shaftDir = norm(d)
      topGrip = Math.min(len3(d), this.dims.stickLen - 0.25)
      lowGrip = Math.max(topGrip * 0.5, topGrip - gapWant)
      handR = add3(heel, scale3(shaftDir, topGrip))
      handL = add3(heel, scale3(shaftDir, lowGrip))
      if (oh > 0.001) {
        // the free arm hangs a little forward of the shoulder and swings with the stride
        const arm = (this.dims.upperArm + this.dims.forearm) * 0.86
        const a = 0.32 * (grip?.armSwing ?? 0) + 0.12
        freeHand = { x: tsL.x + 0.22, y: tsL.y - arm * Math.cos(a), z: tsL.z + arm * Math.sin(a) }
        freeW = oh
      }
      if (yawT !== 0) {
        heel = turnY(heel, hipT, yawT)
        handR = turnY(handR, hipT, yawT)
        handL = turnY(handL, hipT, yawT)
        if (freeHand) freeHand = turnY(freeHand, hipT, yawT)
        shaftDir = turnY(shaftDir, ZERO3, yawT)
        bladeDir = turnY(bladeDir, ZERO3, yawT)
      }
    }

    B.stick.position.set(heel.x, heel.y, heel.z)
    if (this.stick) stickQuat(B.stick.quaternion, shaftDir, bladeDir, this.stick.phi)
    else B.stick.quaternion.setFromUnitVectors(UP, _v.set(shaftDir.x, shaftDir.y, shaftDir.z))
    B.stick_blade.position.set(heel.x, heel.y, heel.z)
    B.stick_blade.rotation.set(0, Math.atan2(-bladeDir.z, bladeDir.x), 0)
    if (overlay) {
      // a clip may move the stick: re-derive the grips along wherever it now is
      const seatHeel = heel
      overlay.stick(B)
      heel = toV3(B.stick.position)
      clipStick = len3(sub3(heel, seatHeel)) > 1e-4
      shaftDir = toV3(_v.copy(UP).applyQuaternion(B.stick.quaternion))
      handR = add3(heel, scale3(shaftDir, topGrip))
      if (!this.goalie) handL = add3(heel, scale3(shaftDir, lowGrip))
    }
    // Keep both hands ON the shaft: a grip the arm can't reach (short owner
    // arms, a clip moving the stick) slides along the shaft to the nearest
    // reachable point; if the shaft is out of reach altogether the stick comes
    // to the top hand (never the hand off the stick).
    // A glove closed round the shaft has its wrist on a line beside the shaft,
    // not on it: there the reach is the bare arm's, measured to that line.
    const reach = holds ? (this.dims.upperArm + this.dims.forearm) * 0.975 : this.armReach * 0.985
    const from = (sh: V3, h: 'L' | 'R'): V3 => (holds ? add3(sh, toV3(_v.copy(this.gripPalm[h]).applyQuaternion(this.holdFrame(h, _hr)))) : sh)
    const top = gripOnShaft(heel, shaftDir, from(shR, 'R'), topGrip, reach, Math.max(topGrip * 0.7, topGrip - 0.4), topGrip)
    if (top.shift) {
      heel = add3(heel, top.shift)
      B.stick.position.set(heel.x, heel.y, heel.z)
      B.stick_blade.position.add(_v.set(top.shift.x, top.shift.y, top.shift.z))
    }
    if (clipStick && !this.goalie && grip?.puck && (grip.puckW ?? 1) > 0.01) {
      // The carrier in his baked hold (hold_carry): the clip's stick turns about the top hand until the blade
      // is on the ice at the puck, and works either side of it in time with his stride (the owner: the puck
      // looked dragged; a passive back-and-forth of the blade over it).
      const Gp = add3(heel, scale3(shaftDir, top.t))
      const px0 = grip.puck.x - Gp.x
      const pz0 = grip.puck.z - Gp.z
      const ul0 = Math.hypot(px0, pz0) || 1
      const sw = CARRY_WEAVE_FT * (grip.armSwing ?? 0)
      const ux = px0 + (-pz0 / ul0) * sw
      const uz = pz0 + (px0 / ul0) * sw
      const ul = Math.hypot(ux, uz)
      const dyp = Gp.y - 0.02
      if (ul > 0.3 && dyp > 0.5 && dyp < top.t) {
        const outp = Math.sqrt(top.t * top.t - dyp * dyp)
        const nhp = { x: Gp.x + (ux / ul) * outp, y: 0.02, z: Gp.z + (uz / ul) * outp }
        const top2 = norm(sub3(Gp, nhp))
        _q0.setFromUnitVectors(_v.set(shaftDir.x, shaftDir.y, shaftDir.z), _u.set(top2.x, top2.y, top2.z))
        const wp = grip.puckW ?? 1
        if (wp < 1) _q0.slerp(_q1.identity(), 1 - wp)
        _v.set(-shaftDir.x * top.t, -shaftDir.y * top.t, -shaftDir.z * top.t).applyQuaternion(_q0)
        heel = { x: Gp.x + _v.x, y: Gp.y + _v.y, z: Gp.z + _v.z }
        shaftDir = norm(sub3(Gp, heel))
        B.stick.quaternion.premultiply(_q0)
        B.stick.position.set(heel.x, heel.y, heel.z)
        B.stick_blade.position.set(heel.x, heel.y, heel.z)
      }
    }
    if (clipStick && heel.y < CLIP_BLADE_ICE_FT[1]) {
      // A clip that keeps its blade on the ice (a shot's load and release, a pass) was
      // solved on a level body. In play the root banks into a turn and the skating
      // hips ride higher or lower, and a blade three feet out to his side came a foot
      // off the puck or went under the ice. The stick turns about the top hand until
      // the blade is on the real ice; the hands are then solved onto it as ever. Eased
      // out as the clip lifts its own blade (a follow-through is left alone).
      const k = 1 - Math.min(1, Math.max(0, (heel.y - CLIP_BLADE_ICE_FT[0]) / (CLIP_BLADE_ICE_FT[1] - CLIP_BLADE_ICE_FT[0])))
      r.updateWorldMatrix(true, false)
      // (a right shot is posed as a left one and mirrored afterwards: the ice is read where he will be drawn)
      const toWorld = _m0.copy(r.matrixWorld)
      if (this.mirrorW > 0.5) toWorld.multiply(_m1.makeScale(-1, 1, 1))
      const Gl = add3(heel, scale3(shaftDir, top.t))
      const Gw = _v.set(Gl.x, Gl.y, Gl.z).applyMatrix4(toWorld)
      const Hw = _u.set(heel.x, heel.y, heel.z).applyMatrix4(toWorld)
      const len = Hw.distanceTo(Gw)
      const dy = Gw.y - 0.02
      const hx = Hw.x - Gw.x
      const hz = Hw.z - Gw.z
      const hl = Math.hypot(hx, hz)
      if (dy > 0.5 && dy < len && hl > 1e-3 && Math.abs(Hw.y - 0.02) > 1e-3) {
        const out = Math.sqrt(len * len - dy * dy)
        Hw.set(Gw.x + (hx / hl) * out, 0.02, Gw.z + (hz / hl) * out).applyMatrix4(_inv.copy(toWorld).invert())
        const to = norm(sub3(Gl, { x: Hw.x, y: Hw.y, z: Hw.z }))
        _q0.setFromUnitVectors(_v.set(shaftDir.x, shaftDir.y, shaftDir.z), _u.set(to.x, to.y, to.z))
        if (k < 1) _q0.slerp(_q1.identity(), 1 - k)
        _v.set(-shaftDir.x * top.t, -shaftDir.y * top.t, -shaftDir.z * top.t).applyQuaternion(_q0)
        heel = { x: Gl.x + _v.x, y: Gl.y + _v.y, z: Gl.z + _v.z }
        shaftDir = norm(sub3(Gl, heel))
        B.stick.quaternion.premultiply(_q0)
        B.stick.position.set(heel.x, heel.y, heel.z)
        B.stick_blade.position.set(heel.x, heel.y, heel.z)
      }
    }
    handR = add3(heel, scale3(shaftDir, top.t))
    if (!this.goalie) {
      const low = gripOnShaft(heel, shaftDir, from(shL, 'L'), lowGrip, reach, Math.min(lowGrip * 0.8, top.t - HAND_GAP_MIN), top.t - HAND_GAP_MIN)
      handL = add3(heel, scale3(shaftDir, low.t))
      // one-handed: the bottom hand lets go (eased by the grip blend — never pops)
      if (freeHand) handL = add3(handL, scale3(sub3(freeHand, handL), freeW))
    }
    B.stick.updateMatrixWorld(true)
    B.stick_blade.updateMatrixWorld(true)

    if (AthleteRig.skipLostArms && overlay?.ownsArms?.()) {
      // (the solve is a search over a few dozen holds per hand, a tenth of the frame for twelve men: not for arms nobody sees)
      this.holdWas.L = this.holdWas.R = null
      this.twistWas.L = this.twistWas.R = 0
    } else {
      this.gripArm(shL, handL, 'L', 1 - freeW)
      this.gripArm(shR, handR, 'R', 1)
    }
    if (overlay) {
      overlay.arms(B)
      r.updateMatrixWorld(true)
      // A body with glove data under a stick-hands clip: the stick rides in the hands as the clip holds it
      // (rideGrip.ts). Any other body, or no such clip: the hands are locked onto the stick where it is.
      const ride = holds && !AthleteRig.rideOff && overlay.ride ? overlay.ride() : null
      if (ride) this.rideGrips(ride, grip ?? null, wasRiding)
      else {
        const g = !this.goalie && overlay.grip ? overlay.grip() : null
        if (g && (g.L > 0.001 || g.R > 0.001)) this.lockGrips(g)
        // A clip with its own hands has the stick where those hands hold it. The stick was moved above for the hold's
        // sake (reach, the real ice), and the glove stayed behind: it goes back to the clip's own place.
        else if (g && clipStick && overlay.ride) {
          overlay.stick(B)
          r.updateMatrixWorld(true)
        }
      }
    }
    if (this.mirrorW > 0.001) {
      this.mirrorPose(Math.min(1, this.mirrorW))
      r.updateMatrixWorld(true)
    }
    this.settleTwist()
  }

  /** Whether the model carries arm twist bones (skin on them). */
  readonly hasTwist: boolean
  private readonly twistAng = { foreL: 0, foreR: 0, upL: 0, upR: 0 }

  /**
   * Spreads the arms' axial turn along the limb, the way a real arm carries it:
   * the forearm bone keeps none (an elbow is a hinge; what it had moves to the
   * hand, which stays where it was), the lower forearm's twist bone takes a share
   * of the hand's turn, and the upper arm's twist bone turns back against the
   * humerus so the shoulder end of the sleeve stays with the body. Without it a
   * turned wrist or shoulder wrings the sleeve at one joint. Runs last, after any
   * pose writer (apply, the hit physics); running it twice changes nothing.
   */
  settleTwist(): void {
    if (!this.hasTwist) return
    const B = this.bones
    for (const h of ['L', 'R'] as const) {
      const upper = B[`upperarm_${h}`]
      const fore = B[`forearm_${h}`]
      const hand = B[`hand_${h}`]
      // forearm: no turn about its own line; the hand keeps it
      const aF = _tA.copy(hand.position).normalize()
      const tF = twistOf(fore.quaternion, aF, _tQ)
      fore.quaternion.multiply(_tI.copy(tF).invert())
      hand.quaternion.premultiply(tF)
      let a = angleOf(twistOf(hand.quaternion, aF, _tQ), aF)
      const kF = `fore${h}` as const
      if (Math.abs(a) > 2 && this.twistAng[kF] * a < 0) a -= Math.sign(a) * 2 * Math.PI
      this.twistAng[kF] = a
      B[`foretwist_${h}`].quaternion.setFromAxisAngle(aF, a * TWIST.fore)
      // upper arm: the shoulder end turns back (less so as the arm swings far from rest, where the turn is ill-defined)
      const aU = _tA.copy(fore.position).normalize()
      const tU = twistOf(upper.quaternion, aU, _tQ)
      let u = angleOf(tU, aU)
      const kU = `up${h}` as const
      if (Math.abs(u) > 2 && this.twistAng[kU] * u < 0) u -= Math.sign(u) * 2 * Math.PI
      this.twistAng[kU] = u
      const sw = _tI.copy(upper.quaternion).multiply(tU.invert())
      const swing = 2 * Math.acos(Math.min(1, Math.abs(sw.w)))
      const fade = 1 - smooth(TWIST.swingLo, TWIST.swingHi, swing)
      B[`uptwist_${h}`].quaternion.setFromAxisAngle(aU, -u * TWIST.up * fade)
    }
    this.bones.shoulder_L.updateMatrixWorld(true)
    this.bones.shoulder_R.updateMatrixWorld(true)
  }

  /** A bone's position in root space (the root's world matrix current; `_inv` = its inverse). */
  private rootPos(b: THREE.Bone, out: THREE.Vector3): THREE.Vector3 {
    return b.getWorldPosition(out).applyMatrix4(_inv)
  }

  /** Mid-point of the hip joints in root space (after the body pose is written). */
  private hipCentre(out: THREE.Vector3): THREE.Vector3 {
    this.rootPos(this.bones.thigh_L, out)
    return out.add(this.rootPos(this.bones.thigh_R, _w)).multiplyScalar(0.5)
  }

  /** Pitch a bone about the ROOT's lateral axis (+ = forward), whatever its parent's orientation. */
  private pitchBone(b: THREE.Bone, a: number): void {
    const rootQi = this.root.getWorldQuaternion(_q2).invert()
    const parentQ = b.parent!.getWorldQuaternion(_q3).premultiply(rootQi)
    _u.set(1, 0, 0).applyQuaternion(parentQ.invert())
    b.quaternion.premultiply(_q1.setFromAxisAngle(_u, a))
    b.updateMatrixWorld(true)
  }

  /** Turn a bone about the ROOT's vertical (+ = to his left), whatever its parent's orientation. */
  private yawBone(b: THREE.Bone, a: number): void {
    if (Math.abs(a) < 1e-4) return
    const rootQi = this.root.getWorldQuaternion(_q2).invert()
    const parentQ = b.parent!.getWorldQuaternion(_q3).premultiply(rootQi)
    _u.set(0, 1, 0).applyQuaternion(parentQ.invert())
    b.quaternion.premultiply(_q1.setFromAxisAngle(_u, a))
    b.updateMatrixWorld(true)
  }

  /**
   * The torso and head (owner, 2026-11-04: "the way they hold the stick and
   * hunch over still looks bad"; rubric line 12). The grip's lean used to be a
   * waist bend ADDED to whatever the body already had: on top of the skating
   * clip's (or the code stride's) own ~35° that folded a carrier to ~60° with
   * his head down by his knees. Now the grip asks for a torso lean (hips →
   * neck, from vertical) and only the shortfall is added; a torso folded past
   * TORSO.maxLean comes back up; and the head is lifted to look up the ice.
   * All about his own side axis (so a mirrored pose keeps it). Weighted by
   * `grip.free` (an action clip owns the torso and the head).
   */
  private settleTorso(grip: GripInput): void {
    const B = this.bones
    const free = grip.free ?? 1
    this.root.updateMatrixWorld(true)
    _inv.copy(this.root.matrixWorld).invert()
    const hip = this.hipCentre(new THREE.Vector3())
    const neck = this.rootPos(B.neck, new THREE.Vector3())
    const lean = Math.atan2(neck.z - hip.z, neck.y - hip.y)
    const want = grip.bend ?? 0
    let d = Math.min(TORSO.topUp, Math.max(0, want - lean))
    if (lean + d > TORSO.maxLean) d -= (lean + d - TORSO.maxLean) * free
    if (Math.abs(d) > 1e-3) {
      // two thirds at the lower back, a third at the chest: a flat back, not a curl
      this.pitchBone(B.spine, d * 0.67)
      this.pitchBone(B.chest, d * 0.33)
    }
    if (this.skatingLoad > 0) {
      // Pitch from the hips. Counter the extra tilt at the neck, keeping
      // the helmet brim just below level in profile.
      const hb = this.habit
      const crouch = hb ? 0.79 + (hb.lean - 0.79) * hb.w * (1 - this.brake) : 0.79
      const pitch = this.skatingLoad * Math.min(0.52, (crouch - 0.39 * this.brake - lean - d) * 1.25)
      const faceY = _v.set(0, 0, 1).applyQuaternion(B.head.getWorldQuaternion(_q0)).y
      const chin = this.skatingLoad * THREE.MathUtils.clamp(faceY + 0.24, -0.35, 0.35)
      this.pitchBone(B.neck, chin - pitch)
      this.pitchBone(B.spine, pitch)
      if (this.brake > 0) {
        // Turn across travel first, then bank back against the loaded steel.
        const w = this.brake
        B.hips.position.y -= 0.52 * w
        B.hips.position.z -= 0.69 * w
        B.hips.quaternion.premultiply(_q0.setFromAxisAngle(_u.set(0, 1, 0), 1.14 * w))
        B.hips.quaternion.premultiply(_q0.setFromAxisAngle(_u.set(1, 0, 0), -0.46 * w))
        B.hips.updateMatrixWorld(true)
        this.pitchBone(B.spine, -0.71 * w)
        this.pitchBone(B.neck, 0.68 * w)
      }
    }
    if (free <= 0.001) return
    // two hands on the stick: the shoulders turn a little toward the blade side,
    // the bottom-hand shoulder forward (how a real carrier gets his bottom hand
    // a third of the way down without folding at the waist); the neck turns back
    const two = grip.w ? Math.max(0, 1 - grip.w.oneHand - grip.w.faceoff) : 1
    const tw = TORSO.twist * two * free * (1 - 0.8 * (this.habit ? this.habit.w * Math.max(this.habit.oneHand, this.habit.raise) : 0))
    if (tw > 1e-3) {
      B.chest.quaternion.multiply(_q0.setFromAxisAngle(_u.set(0, 1, 0), -tw))
      B.neck.quaternion.multiply(_q0.setFromAxisAngle(_u.set(0, 1, 0), tw * 0.8))
      B.chest.updateMatrixWorld(true)
    }
    // the face down the ice: the head bone's rest +Z is his front
    const face = _v.set(0, 0, 1).applyQuaternion(B.head.getWorldQuaternion(_q0)).applyQuaternion(this.root.getWorldQuaternion(_q1).invert())
    const down = Math.asin(Math.max(-1, Math.min(1, -face.y)))
    const lift = (down - TORSO.headDown) * free
    if (lift > 1e-3) {
      this.pitchBone(B.neck, -lift * 0.55)
      this.pitchBone(B.head, -lift * 0.45)
    }
    // his eyes on the play: the chest gives a little, the neck and head the rest, about the vertical whatever the lean
    if (this.habit) {
      const k = this.habit.w * free
      this.yawBone(B.chest, this.habit.chest * k)
      this.yawBone(B.neck, this.habit.neck * 0.5 * k)
      this.yawBone(B.head, this.habit.neck * 0.5 * k)
    }
  }

  /**
   * Shoots RIGHT (player handedness 'R'): every clip and the code pose are
   * authored left-handed, so the finished pose is MIRRORED across his own
   * sagittal plane — never the mesh (scale.x = −1 would mirror the jersey
   * numbers and flip the winding). With rest frames that are identity and a
   * symmetric skeleton, the mirror of a local rotation (x, y, z, w) is
   * (x, −y, −z, w) on the partner bone; the stick turns a half-turn about its
   * own shaft as well, so the blade's toe points out on the right. Top hand =
   * hand_L, blade on his right.
   */
  mirrorPose(w: number, keepHands = false): void {
    const B = this.bones
    const mq = (q: THREE.Quaternion) => q.set(q.x, -q.y, -q.z, q.w)
    // w < 1: a rig handed over to a player who shoots the other way eases into
    // the mirror (a quarter second) instead of snapping
    const put = (q: THREE.Quaternion, m: THREE.Quaternion) => (w >= 1 ? q.copy(m) : q.slerp(m, w))
    for (const n of MIRROR_CENTRE) put(B[n].quaternion, mq(_q1.copy(B[n].quaternion)))
    for (const [a, b] of MIRROR_PAIRS) {
      if (keepHands && !/^(thigh|shin|foot)/.test(a)) continue
      _q0.copy(B[a].quaternion)
      put(B[a].quaternion, mq(_q1.copy(B[b].quaternion)))
      put(B[b].quaternion, mq(_q1.copy(_q0)))
    }
    B.hips.position.x *= 1 - 2 * w
    if (keepHands) return
    for (const n of ['stick', 'stick_blade'] as const) {
      put(B[n].quaternion, mq(_q1.copy(B[n].quaternion)).multiply(HALF_TURN_Y))
      B[n].position.x *= 1 - 2 * w
    }
  }

  /** The dominant grip this frame (gripState.ts), for probes; null before the first pose. */
  gripState: string | null = null

  /** This glove is AT something (0..1, until the next pose): the drawn man's keeps its place there (follow.ts). */
  /** The boards he stands at (rail.ts, in the root's frame): the drawn man's elbows stay out of them. Said anew with every pose. */
  lean(rail: Rail | null): void { if (this.mesh.skeleton instanceof FollowSkeleton) this.mesh.skeleton.rail = rail }
  placedAt(h: 'L' | 'R'): number { return this.mesh.skeleton instanceof FollowSkeleton ? this.mesh.skeleton.placed[h] : 0 }
  place(h: 'L' | 'R', w: number): void { if (this.mesh.skeleton instanceof FollowSkeleton) this.mesh.skeleton.placed[h] = w }
  /** This empty hand is posed to the inch, until told otherwise (null): the drawn man's is where ours is and turned as ours, his elbow out this way from his shoulder (follow.ts). */
  posed(h: 'L' | 'R', elbow: THREE.Vector3 | null): void { if (this.mesh.skeleton instanceof FollowSkeleton) this.mesh.skeleton.posed[h] = elbow }
  /** The side the drawn man's elbow goes to, until told otherwise, and how strictly; his glove and wrist stay his own (follow.ts). */
  elbowTo(h: 'L' | 'R', side: THREE.Vector3 | null, strict = 0): void { if (this.mesh.skeleton instanceof FollowSkeleton) { this.mesh.skeleton.side[h] = side; this.mesh.skeleton.strict[h] = strict } }
  elbowHeld(): number { return this.mesh.skeleton instanceof FollowSkeleton ? this.mesh.skeleton.strict.L : 0 }
  /** The drawn man's own arm (follow.ts `ownArm`); null = he is drawn on ours. */
  ownArm(h: 'L' | 'R'): ReturnType<FollowSkeleton['ownArm']> | null { return this.mesh.skeleton instanceof FollowSkeleton ? this.mesh.skeleton.ownArm(h) : null }
  /** One picture's game time for the drawn man (follow.ts): his hands take a while to let go of a stick. */
  tick(dt: number, who: string | null): void { if (this.mesh.skeleton instanceof FollowSkeleton) this.mesh.skeleton.tick(dt, who) }
  /** How tall and broad he is (build.ts). Only the new body can wear it. */
  build: Build = MIDDLE
  /** Snow on his boots and clothes, sweat on his face (manWear.ts), 0 to 1. */
  setWorn(boots: number, clothes: number, sweat: number, own: number): void {
    if (!(this.mesh.skeleton instanceof FollowSkeleton)) return
    const w = this.mesh.skeleton.worn
    w[0] = boots; w[1] = clothes; w[2] = sweat; w[3] = own
  }
  setStained(drops: number, dry: number, own: number): void {
    if (!(this.mesh.skeleton instanceof FollowSkeleton)) return
    const s = this.mesh.skeleton.stained
    s[0] = drops; s[1] = dry; s[2] = own
  }
  setBuild(b: Build): void {
    if (this.goalie || !(this.mesh.skeleton instanceof FollowSkeleton)) return
    this.build = b
    this.mesh.skeleton.size(b)
  }

  /** How much he stands at ease (0..1): his elbows hang then, whatever that asks of a wrist (motion/lastWord.ts). */
  hang = 0
  /** Right-handed shooter: the pose is mirrored (see mirrorPose). The renderer eases mirrorW toward it. */
  rightHanded = false
  /** 0 = the authored (left-handed) pose, 1 = fully mirrored. */
  mirrorW = 0

  /** The hand at the top of the stick (the grip the stick pivots about). */
  get topHand(): THREE.Bone {
    return this.mirrorW > 0.5 ? this.bones.hand_L : this.bones.hand_R
  }

  /** +1 when the blade is on his left (shoots left), −1 on his right. */
  get bladeSide(): 1 | -1 {
    return this.mirrorW > 0.5 ? -1 : 1
  }

  /**
   * Lock the gripping hands onto the shaft: each clip's baked arms were solved
   * with the hands on ITS stick, but the body under them (skating hips, a
   * blended torso) moves the shoulders a little. The correction is MINIMAL and
   * keeps the clip's arm (its twist, its bend plane): first the elbow opens or
   * closes about its own hinge until the palm is as far from the shoulder as
   * the grip point, then the whole arm swings about the shoulder onto it.
   * (A fresh two-bone solve chose its own elbow and flipped between frames.)
   * The grip point is the shaft point nearest the palm — or the nearest one
   * the shoulder can reach (the hand slides along the shaft). Weighted by the clip.
   */
  private readonly lockDelta = { L: 0, R: 0 }

  private lockGrips(w: { L: number; R: number }): void {
    const B = this.bones
    const r = this.root
    _inv.copy(r.matrixWorld).invert()
    const rootQi = r.getWorldQuaternion(new THREE.Quaternion()).invert()
    const heel = B.stick.getWorldPosition(new THREE.Vector3()).applyMatrix4(_inv)
    const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(B.stick.quaternion).normalize()
    const len = this.dims.stickLen
    const reach = this.armReach * 0.95
    for (const h of ['R', 'L'] as const) {
      const k = w[h]
      if (k <= 0.001) continue
      const upper = B[`upperarm_${h}`]
      const fore = B[`forearm_${h}`]
      const hand = B[`hand_${h}`]
      const palm = () => hand.localToWorld(new THREE.Vector3().copy(this.gripPalm[h])).applyMatrix4(_inv)
      const S = upper.getWorldPosition(new THREE.Vector3()).applyMatrix4(_inv)
      let P = palm()
      const want = Math.min(len - 0.1, Math.max(0.3, P.clone().sub(heel).dot(dir)))
      const t = gripOnShaft(toV3(heel), toV3(dir), toV3(S), want, reach, 0.3, len - 0.1).t
      const G = heel.clone().addScaledVector(dir, t)
      if (this.stick && this.gripAxis[h] && B.stick.scale.x >= 0.5) {
        // A body with glove data re-closes the glove round the shaft where the
        // clip moved it: nudging the clip's arm only put the PALM on the shaft
        // and left the glove 40-80 deg across it (one-timers, stops, starts).
        const miss = G.distanceTo(P)
        if (miss > LOCK_MISS_FT[1]) {
          const qu = upper.quaternion.clone()
          const qf = fore.quaternion.clone()
          const qh = hand.quaternion.clone()
          this.holdArm(toV3(S), toV3(G), upper, fore, hand, h)
          if (k < 0.999) {
            upper.quaternion.copy(qu.slerp(upper.quaternion, k))
            fore.quaternion.copy(qf.slerp(fore.quaternion, k))
            hand.quaternion.copy(qh.slerp(hand.quaternion, k))
            upper.updateMatrixWorld(true)
          }
          continue
        }
        // (a small miss: the clip's own arm is NUDGED onto the shaft below - elbow, then shoulder - and keeps
        // its shape; blending toward a fresh solve here turned the pack's wide hold back into the bunched one)
      }
      if (G.distanceToSquared(P) < 1e-4) continue
      // 1) elbow: rotate forearm + hand about the hinge (the upper arm's local X, through the elbow)
      const E = fore.getWorldPosition(new THREE.Vector3()).applyMatrix4(_inv)
      const upQ = upper.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQi)
      const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(upQ)
      const d = S.clone().sub(E)
      const v = P.clone().sub(E)
      const L = Math.min(S.distanceTo(G), d.length() + v.length() - 1e-3)
      const av = ax.dot(v)
      const A = d.dot(v) - av * ax.dot(d)
      const Bq = d.dot(ax.clone().cross(v))
      const C = av * ax.dot(d)
      const K = (d.lengthSq() + v.lengthSq() - L * L) / 2
      const R0 = Math.hypot(A, Bq)
      if (R0 > 1e-6) {
        const phi = Math.atan2(Bq, A)
        const c = Math.acos(Math.max(-1, Math.min(1, (K - C) / R0)))
        const w1 = wrapAngle3(phi + c)
        const w2 = wrapAngle3(phi - c)
        // a SMALL correction only: when the nearest fix is a big re-bend the two
        // roots trade places frame to frame (the elbow flipped) — leave the bend
        // to the clip and let the swing below do the work
        // (the root nearest last frame's: the choice never flips between frames)
        const prev = this.lockDelta[h]
        const best = Math.abs(w1 - prev) < Math.abs(w2 - prev) ? w1 : w2
        const delta = Math.max(-0.3, Math.min(0.3, best)) * k
        this.lockDelta[h] = best
        // in the upper arm's local frame the hinge is +X: premultiply the forearm's local rotation
        fore.quaternion.premultiply(_q0.setFromAxisAngle(_u.set(1, 0, 0), delta))
        fore.updateMatrixWorld(true)
      }
      // 2) shoulder: swing the arm so the palm points at the grip
      P = palm()
      const q = _q1.setFromUnitVectors(P.clone().sub(S).normalize(), G.clone().sub(S).normalize())
      if (k < 1) q.slerp(_q2.identity(), 1 - k)
      // upper world (root space) ← q · upper world;  local = parent⁻¹ · that
      const parentQ = upper.parent!.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQi)
      upper.quaternion.copy(parentQ.invert().multiply(q.multiply(upQ)))
      upper.updateMatrixWorld(true)
    }
  }


  /**
   * One arm reached to a point in the world (a bench man's glove out over the boards for the scoring line):
   * a two-bone reach with the elbow down and out and the wrist straight, on whatever pose is on the bones.
   */
  reachHand(h: 'L' | 'R', world: THREE.Vector3): void {
    const B = this.bones
    this.root.updateMatrixWorld(true)
    _inv.copy(this.root.matrixWorld).invert()
    const sh = toV3(_v.setFromMatrixPosition(B[`upperarm_${h}`].matrixWorld).applyMatrix4(_inv))
    const t = toV3(_w.copy(world).applyMatrix4(_inv))
    this.placeArm(sh, t, B[`upperarm_${h}`], B[`forearm_${h}`], h === 'L' ? 1 : -1)
    B[`hand_${h}`].quaternion.identity()
    this.place(h, 1)
    this.root.updateMatrixWorld(true)
    this.settleTwist()
  }

  /**
   * Set by the renderer for one frame (cleared by it): runs on the posed body, after the clips and before the
   * stick and hands are placed, so whatever it does to the trunk and legs the hold follows (netFront.ts braceRig).
   */
  preStick: ((rig: AthleteRig) => void) | null = null
  /** The stick bone's turn for a shaft running `dir` (heel to knob) with the blade's toe toward `toe` (left shot; swingRig.ts). */
  stickFrame(dir: V3, toe: V3): THREE.Quaternion {
    return stickQuat(new THREE.Quaternion(), dir, toe, this.stick?.phi ?? 0)
  }
  /** 0..1: how far a shot's or a celebration's body (strokeBody.ts) leads the legs instead of the stride (footLock.ts). */
  bodyLed = 0
  /** 0..1: how far the skate they lift (his stick side's) is theirs. */
  liftLed = 0

  /** His own carriage this frame (skaterHabits.ts): it owns the trunk's lean, the hips' height and the loose stick. */
  habit: HabitPose | null = null
  /** 1 while the low hand is off the stick, running down over half a second once it is back (fitHeldStick). */
  private letGo = 0
  private lowGone = 0
  /** The hockey stop as the loose carry feels it: the hands come back over a beat, not with the edges. */
  private readonly stopHands: Spring = [0, 0]
  /** How far the top elbow is swung out to keep the forearm off his trunk (rad, eased). */
  private elbowOut = 0

  /** Dev switch (harness `?ride=0`): the old lock in place of the ride, for before / after readings. */
  static rideOff = false
  /** Off = solve the hands even when a clip then replaces them (to check that skipping it changes no pose). */
  static skipLostArms = true

  /**
   * What the last ride did (probes; ft): how far the drawn stick slid up into the top hand, how far that
   * hand gave along the shaft's line to reach the puck, how far short of its spot the blade stayed, how far
   * the low hand slid along the shaft to stay in reach, and how far the hold was moved clear of the thighs.
   */
  readonly rideStat = { on: false, slide: 0, give: 0, short: 0, lowSlide: 0, clear: 0, moveR: 0, moveL: 0, extR: 0, extL: 0, kR: 0, kL: 0, heelY: 0, lean: 0, free: 0, raise: 0 }

  /** The hold's move clear of the thighs last frame (root space, eased), and each thigh's lift it is measured against. */
  private readonly rideShift = new THREE.Vector3()
  private readonly thighEnv: Record<'L' | 'R', { lift: number; out: number } | null> = { L: null, R: null }
  /** Each arm's bend-plane normal in its upper arm's frame (followArm keeps it through a straight elbow). */
  private readonly bendN = { L: new THREE.Vector3(-1, 0, 0), R: new THREE.Vector3(-1, 0, 0) }
  private readonly bendSet = { L: false, R: false }

  /**
   * The stick rides in the hands (rideGrip.ts). The clips' arms are already on
   * the bones, hanging off the real chest; the stick goes into the TOP hand as
   * the clips hold it. The blade is then brought to where it belongs - onto the
   * ice when the clip keeps it there, onto the puck when he carries one - by
   * turning the stick about the top hand, which may give a little along the
   * line to the blade so it gets there. The whole hold (both hands and the
   * stick) is first moved clear of his thighs. The top hand turns with the
   * stick, the low hand rides the stick where the clip had it, and both arms
   * follow in the clip's own shape (followArm): nothing is searched, so nothing
   * flips. Root space (authored left-handed: a right shot is mirrored afterwards).
   */
  /** The low hand's slide along the shaft (ft) and its rate: a spring (LOW_SLIDE_HL) so it never jumps. */
  private readonly lowSlideS: [number, number] = [0, 0]

  private readonly lastGrip = { L: new THREE.Quaternion(), R: new THREE.Quaternion() }
  private readonly lastSeat = new THREE.Vector3()
  private readonly lastShaft = new THREE.Quaternion()
  private readonly lastPlane = { L: new THREE.Vector3(), R: new THREE.Vector3() }
  private readonly reachCorrection = new THREE.Vector3()
  /** Both hands rode the stick last frame. */
  private held2 = false
  private readonly handleAim = new THREE.Vector3()
  /** How far the boards have swung his stick round (rad). */
  private boardTurn = 0
  private boardTurnV = 0
  private readonly heldWrist = new THREE.Vector3()
  private lastHip = 0
  /** His shoulders last frame: their middle (x, z) and, in y, the way they faced (rad). */
  private readonly lastSh = new THREE.Vector3()
  private lastLow = 0
  /**
   * Inertia blends each joint separately, then skate contact moves the hips.
   * Fit the shaft to the resulting glove centres once, after both passes.
   * Pivot at their midpoint so a small lie correction is shared by both palms.
   */
  fitHeldStick(): void {
    const stat = this.rideStat
    if (!stat.on || (this.mirrorW > 0.001 && this.mirrorW < 0.999)) return
    const paired = stat.kR >= 0.999 && stat.kL >= 0.999
    if (!paired && !this.skatingLoad) return
    const B = this.bones
    const top = this.mirrorW > 0.5 ? 'L' : 'R'
    const low = top === 'L' ? 'R' : 'L'
    // Blending local joints can roll either palm back through vertical.
    // Twist about the glove's own grip axis before measuring its centre.
    // A low hand that let go (skaterHabits.ts) holds nothing: the stick stays where the top hand has it. Coming back, the
    // drawn glove trails its solve (liveBlend.ts), so it counts again only once its palm is really on the shaft.
    let gone = smooth(0, 0.2, stat.free)
    this.letGo = gone > 0 ? Math.min(1, this.letGo + this.frameDt * 6) : Math.max(0, this.letGo - this.frameDt * 2)
    if (this.letGo > 0 && paired) {
      const up = _rUp.set(0, 1, 0).applyQuaternion(B.stick.getWorldQuaternion(_rQi))
      const gap = B[`hand_${low}`].localToWorld(_rB.copy(this.gripPalm[low])).sub(B[`hand_${top}`].localToWorld(_rA.copy(this.gripPalm[top])))
      gap.addScaledVector(up, -gap.dot(up))
      gone = Math.max(gone, smooth(0.03, 0.2, gap.length()) * Math.min(1, this.letGo * 2))
      gone = this.lowGone = Math.max(gone, this.lowGone - this.frameDt * 5)
    } else this.lowGone = gone
    for (const h of ['L', 'R'] as const) {
      if (h === low && gone > 0) continue
      const hand = B[`hand_${h}`]
      const axis = this.gripAxis[h]!
      const q = hand.getWorldQuaternion(_rHq)
      const dir = _rDir.copy(axis).applyQuaternion(q)
      const normal = _rA.set(h === 'R' ? 1 : -1, 0, 0)
      normal.addScaledVector(axis, -normal.dot(axis)).normalize().applyQuaternion(q)
      const target = _rB.set(0, h === top ? -1 : 1, 0)
      target.addScaledVector(dir, -target.dot(dir))
      if (target.lengthSq() < 1e-6) continue
      target.normalize()
      const turn = Math.atan2(_rC.crossVectors(normal, target).dot(dir), normal.dot(target))
      const excess = turn - THREE.MathUtils.clamp(turn, -1.39, 1.39)
      if (excess) hand.quaternion.multiply(_rQ0.setFromAxisAngle(axis, excess))
    }
    // A fading hold still needs the correct palm sides, but its partly
    // blended wrists cannot define a stable shaft direction yet.
    if (!paired) return
    const hi = B[`hand_${top}`].localToWorld(_rA.copy(this.gripPalm[top]))
    const lo = B[`hand_${low}`].localToWorld(_rB.copy(this.gripPalm[low]))
    if (gone > 0) lo.lerp(_rC.set(0, 1, 0).applyQuaternion(B.stick.getWorldQuaternion(_rQi)).multiplyScalar(-1.37).add(hi), gone)
    const line = _rDir.copy(hi).sub(lo)
    // Near full extension the low wrist can fall short. A pair of nearly
    // coincident palms gives a poor shaft direction. Use the current solve's
    // direction and minimum grip spacing as the low palm loses leverage.
    // Keep the knob anchored and use no previous-frame shaft or blade.
    const carried = _rUp.set(0, 1, 0).applyQuaternion(B.stick.getWorldQuaternion(_rQi))
    const span = line.dot(carried)
    if (span < RIDE.minSpanFt) {
      // A stop turns the chest across the blade. The projected span can
      // vanish even with the gloves apart. Trust the measured separation
      // until the hands actually converge or start to trade places.
      const trust = smooth(-0.15, 0.32, span) * smooth(0.32, 0.94, line.length())
      line.multiplyScalar(trust).addScaledVector(carried, RIDE.minSpanFt * (1 - trust))
      lo.copy(hi).sub(line)
    }
    const gap = line.length()
    line.multiplyScalar(1 / gap)
    const mid = hi.lerp(lo, 0.5)
    const len = this.dims.stickLen - RIDE.knobFt + 0.11 * this.skatingLoad * (1 - this.brake) - gap * 0.5
    const ice = (1 - smooth(CLIP_BLADE_ICE_FT[0], CLIP_BLADE_ICE_FT[1], stat.heelY)) * (1 - smooth(0, 0.3, stat.raise))
    const pitch = Math.asin(THREE.MathUtils.clamp(line.y, -1, 1))
    const target = Math.asin(THREE.MathUtils.clamp((mid.y - RIDE.iceFt) / len, -1, 1))
    const axis = _rC.set(-line.z, 0, line.x)
    if (axis.lengthSq() > 1e-6) {
      line.applyAxisAngle(axis.normalize(), THREE.MathUtils.clamp(target - pitch, -0.26 / gap, 0.26 / gap) * (target < pitch ? 1 : ice))
    }
    const inv = this.root.getWorldQuaternion(_rQi).invert()
    line.applyQuaternion(inv)
    const shaft = B.stick
    const old = _rUp.set(0, 1, 0).applyQuaternion(shaft.quaternion)
    shaft.quaternion.premultiply(_rQ0.setFromUnitVectors(old, line))
    shaft.position.copy(this.root.worldToLocal(mid)).addScaledVector(line, -len)
    B.stick_blade.position.copy(shaft.position)
    shaft.updateMatrixWorld(true)
    B.stick_blade.updateMatrixWorld(true)
  }

  private rideGrips(ride: RideSample, grip: GripInput | null, wasRiding: boolean): void {
    const B = this.bones
    const r = this.root
    _inv.copy(r.matrixWorld).invert()
    const rootQi = r.getWorldQuaternion(_rQi).invert()
    const stat = this.rideStat
    stat.on = true
    stat.give = stat.short = stat.lowSlide = stat.clear = stat.free = stat.raise = 0
    const kR = ride.kR
    // A poke fades the authored low arm out but retains the base hold in shaft space.
    const kL = ride.lp.lengthSq() > 0 && kR >= 0.999 ? 1 : ride.kL
    stat.kR = kR
    stat.kL = kL
    // Both hands ride. A hold that gives way to a clip (he is hit) stays the same hold while its weight runs out: dropped at once, the
    // blade went 3 ft off and back in two frames.
    const both = (this.held2 = (kR >= 0.999 && kL >= 0.999) || (this.held2 && wasRiding && Math.min(kR, kL) > 0.05))
    stat.heelY = ride.heelY
    for (let i = 0; i < 6; i++) _rPre[i]!.copy(B[RIDE_BONES[i]!].quaternion)

    // ── the stick in the top hand, as the clips hold it ──
    const hq = B.hand_R.getWorldQuaternion(_rHq).premultiply(rootQi)
    const hp = _rHp.setFromMatrixPosition(B.hand_R.matrixWorld).applyMatrix4(_inv)
    {
      // The hold goes where the SHOULDERS go but keeps its own tilt: when the chest pitches off the one the
      // clip was posed on (a start throws it 30 degrees forward; a base hold leaves the torso to the skating
      // clip), most of that pitch is taken back out about the line through the shoulders. Glued to the chest,
      // the stick swung back between his legs on every start.
      const sR = _rS.setFromMatrixPosition(B.upperarm_R.matrixWorld).applyMatrix4(_inv)
      const ax = _rA.setFromMatrixPosition(B.upperarm_L.matrixWorld).applyMatrix4(_inv).sub(sR).normalize()
      const D = B.chest.getWorldQuaternion(_rQ0).premultiply(rootQi).multiply(_rLq.copy(ride.cq).invert())
      let ang = 2 * Math.atan2(D.x * ax.x + D.y * ax.y + D.z * ax.z, D.w)
      if (ang > Math.PI) ang -= 2 * Math.PI
      else if (ang < -Math.PI) ang += 2 * Math.PI
      stat.lean = ang
      const qc = _rDq.setFromAxisAngle(ax, -ang * RIDE.leanKeep)
      hp.sub(sR).applyQuaternion(qc).add(sR)
      hq.premultiply(qc)
    }
    const sq = _rSq.copy(hq).multiply(ride.sq)
    const heel = _rHeel.copy(ride.sp).applyQuaternion(hq).add(hp)
    if (kR < 0.999) {
      // (a clip fading in or out: from the stick the live solve / the clip's own track left there)
      heel.lerpVectors(B.stick.position, heel, kR)
      sq.copy(_rQ0.copy(B.stick.quaternion).slerp(sq, kR))
    }
    const dir = _rDir.set(0, 1, 0).applyQuaternion(sq)
    // The palm on the shaft. A drawn stick shorter than the clip's own (the pack's clips hold the pack's
    // 5.6 ft stick) slides up into the top hand, the knob just past the glove, and the low hand closes up
    // toward the top one in proportion: left where the clip had it, it sat on a shaft tipped 9 degrees
    // steeper to reach the ice, a third of a foot further down than its arm reaches.
    const G = _rG.copy(this.gripPalm.R).applyQuaternion(hq).add(hp)
    let L = _rT.copy(G).sub(heel).dot(dir)
    const drive = this.skatingLoad * (1 - this.brake)
    const maxL = this.dims.stickLen - RIDE.knobFt + 0.11 * drive
    let slide = 0
    let lowShift = 0
    const lowClip = kL > 0.001 ? _rT.copy(this.gripPalm.L).applyQuaternion(ride.lq).add(ride.lp).y : 0
    if (L > maxL) {
      slide = L - maxL
      if (kL > 0.001) lowShift = (L - lowClip) * (slide / L)
      heel.addScaledVector(dir, slide)
      L = maxL
    } else if (L < 1) L = 1
    if (both) {
      L = maxL
      heel.copy(G).addScaledVector(dir, -L)
    }
    stat.slide = slide
    // the pivot: the shaft point in the palm
    const Gs = _rGs.copy(heel).addScaledVector(dir, L)
    // where the low palm sits along the drawn shaft (from the heel)
    let lowT = kL > 0.001 ? Math.min(L - HAND_GAP_MIN * 0.6, Math.max(0.6, lowClip - slide + lowShift - (grip?.lowDown ?? 0))) : L * 0.6
    if (both) lowT += (L - 1.37 - lowT) * drive

    // ── the ice plane in his own frame (the root banks into turns; a right shot's pose is mirrored afterwards) ──
    const up = _rUp.set(0, 1, 0).applyQuaternion(rootQi)
    if (this.mirrorW > 0.5) up.x = -up.x
    const iceC = RIDE.iceFt - r.getWorldPosition(_rT).y
    const kClip = 1 - smooth(CLIP_BLADE_ICE_FT[0], CLIP_BLADE_ICE_FT[1], ride.heelY)
    const pkW = grip?.puck ? Math.min(1, Math.max(0, grip.puckW ?? 1)) : 0
    const kIce = Math.max(kClip, pkW)
    // the puck's spot for the blade's heel (the blade's MIDDLE on the puck, worked either side of it with his stride)
    let puckHeel: THREE.Vector3 | null = null
    if (pkW > 0 && grip?.puck) {
      const P = _rP.set(grip.puck.x, 0, grip.puck.z)
      P.y = (iceC - P.x * up.x - P.z * up.z) / (up.y || 1)
      const toP = _rA.copy(P).sub(Gs)
      toP.addScaledVector(up, -toP.dot(up))
      const tl = toP.length()
      if (tl > 0.3) {
        // (the side step is square to the hand → puck line, along the ice)
        P.addScaledVector(_rB.crossVectors(up, toP).multiplyScalar(1 / tl), CARRY_WEAVE_FT * (grip.armSwing ?? 0) * (1 - (grip.handle?.w ?? 0)))
        if (grip.handle) P.addScaledVector(up, grip.handle.lift)
        const phi = this.stick!.phi
        const ax = Math.cos(phi)
        const az = Math.sin(phi)
        const lv = levelBladeLocal(ax, az, dir.dot(up), _rB.set(ax, 0, az).applyQuaternion(sq).dot(up))
        const toe = _rB.set(lv.x, lv.y, lv.z).applyQuaternion(sq)
        toe.addScaledVector(up, -toe.dot(up))
        P.addScaledVector(toe, -BLADE_LEN_FT * 0.5)
        puckHeel = P
        this.handleAim.copy(P)
      }
    }
    // A set top hand (a faceoff): the whole hold goes where the shaft runs from that hand to the blade's spot.
    const seatW = puckHeel && grip?.seat ? grip.seat.w * pkW : 0
    if (puckHeel && grip?.seat && seatW > 0) {
      const T = _rA.set(grip.seat.x, grip.seat.y, 0)
      const gone = L * L - (T.x - puckHeel.x) ** 2 - (T.y - puckHeel.y) ** 2
      T.z = puckHeel.z - Math.sqrt(Math.max(0.25, gone))
      T.sub(Gs).multiplyScalar(seatW)
      Gs.add(T)
      hp.add(T)
      heel.add(T)
    }
    // Where the stick lies with the whole hold moved by `shift`: the heel on the ice on its bearing from the
    // hand (or on the puck's spot, the hand giving along that line), turned about the palm's shaft point.
    // Leaves the hand's give in _rMove, the turn in _rDq, the new shaft point in _rGm, heel in _rH2, line in _rD2.
    const place = (shift: THREE.Vector3): void => {
      const dq = _rDq.identity()
      const move = _rMove.set(0, 0, 0)
      const G0 = _rGm.copy(Gs).add(shift)
      const vh = _rVh.copy(dir).multiplyScalar(-1)
      vh.addScaledVector(up, -vh.dot(up))
      let hG = G0.dot(up) - iceC
      if (kIce > 0.001 && vh.lengthSq() > 1e-6 && L > hG + 0.05) {
        vh.normalize()
        // where the heel meets the ice on its own bearing from the hand
        const tgt = _rTgt.copy(G0).addScaledVector(vh, Math.sqrt(L * L - hG * hG)).addScaledVector(up, -hG)
        if (puckHeel) {
          tgt.lerp(puckHeel, pkW)
          // the hand gives along the line to the blade's spot, so the blade gets there
          const to = _rA.copy(tgt).sub(G0)
          const d = to.length()
          if (d > 1e-3) {
            const give = softSat(d - L, RIDE.giveIn, RIDE.giveOut) * pkW
            // (a puck out of reach: the hand goes toward it along the shaft's line. A puck too near: the knob
            // LIFTS, the way a player brings his blade in - drawn back along the line the hand went into his ribs)
            if (give >= 0) move.copy(to).multiplyScalar(give / d)
            else move.copy(up).multiplyScalar(-give * RIDE.liftShare).addScaledVector(to, (give * (1 - RIDE.liftShare)) / d)
            stat.give = give
          }
        }
        G0.add(move)
        hG = G0.dot(up) - iceC
        const w = _rA.copy(tgt).sub(G0)
        w.addScaledVector(up, -w.dot(up))
        if (w.lengthSq() > 1e-6 && L > hG + 0.02) {
          w.normalize()
          const ht = _rB.copy(G0).addScaledVector(w, Math.sqrt(L * L - hG * hG)).addScaledVector(up, -hG)
          if (puckHeel) stat.short = ht.distanceTo(tgt)
          dq.setFromUnitVectors(dir, _rA.copy(G0).sub(ht).normalize())
          if (kIce < 0.999) dq.slerp(_rQ0.identity(), 1 - kIce)
          // No further than a wrist and a low arm follow (more toward a puck than toward bare ice): past that
          // the blade is left off the ice - a stop or a hard lean lifted it anyway - and the turn saturates
          // smoothly, so nothing steps where the cap comes in.
          const th = 2 * Math.acos(Math.min(1, Math.abs(dq.w)))
          const cap = RIDE.turnIce + (RIDE.turnPuck - RIDE.turnIce) * (puckHeel ? pkW : 0) + 4 * seatW
          if (th > 1e-4) dq.slerp(_rQ0.identity(), 1 - (cap * Math.tanh(th / cap)) / th)
        } else {
          G0.sub(move)
          move.set(0, 0, 0)
        }
      }
      _rD2.copy(dir).applyQuaternion(dq)
      _rH2.copy(G0).addScaledVector(_rD2, -L)
    }

    // ── the hold keeps clear of his thighs ──
    // Each thigh as it stands at the TOP of its stride, held there (a peak that fades over a second): the hands
    // then sit clear of where the knee comes up and stay there. Measured against the striding thigh itself the
    // whole hold breathed in and out with every stride (the owner saw that as twitching, 2026-12-05).
    const shift = _rShift.set(0, 0, 0)
    if (!this.goalie) {
      const dt = this.eased ? this.frameDt : 0
      for (const s of ['L', 'R'] as const) {
        const hipJ = _rT.setFromMatrixPosition(B[`thigh_${s}`].matrixWorld).applyMatrix4(_inv)
        const knee = _rA.setFromMatrixPosition(B[`shin_${s}`].matrixWorld).applyMatrix4(_inv).sub(hipJ)
        const lift = Math.atan2(knee.z, -knee.y)
        const out = Math.atan2(knee.x, -knee.y)
        const env = this.thighEnv[s]
        if (!env || dt <= 0) this.thighEnv[s] = { lift, out }
        else {
          env.lift += (lift - env.lift) * (1 - Math.exp(-dt / (lift > env.lift ? RIDE.thighUp : RIDE.thighDown)))
          env.out += (out - env.out) * (1 - Math.exp(-dt / RIDE.thighDown))
        }
        const e = this.thighEnv[s]!
        const tl = this.dims.thigh
        _rThA[s].copy(hipJ)
        _rThB[s].set(Math.sin(e.out) * Math.cos(e.lift), -Math.cos(e.out) * Math.cos(e.lift), Math.sin(e.lift)).multiplyScalar(tl).add(hipJ)
      }
      // two passes: the push moves the hold, the blade is put back on the ice, what is left is pushed again
      for (let pass = 0; pass < 2; pass++) {
        place(shift)
        const push = _rPush.set(0, 0, 0)
        // the two hands (a glove's half-width) and the shaft below the low hand
        for (let k = 0; k < 5; k++) {
          const t = k === 0 ? L : k === 1 ? lowT : lowT - 0.45 * (k - 1)
          if (t < 0.4) break
          const rad = k < 2 ? RIDE.gloveFt : RIDE.shaftFt
          const X = _rB.copy(_rH2).addScaledVector(_rD2, t)
          // (the wrist end of each glove sits back from the shaft toward the body: the forearm is what comes through)
          for (const s of ['L', 'R'] as const) {
            const A = _rThA[s]
            const ab = _rA.copy(_rThB[s]).sub(A)
            const u = Math.min(1, Math.max(0, _rC.copy(X).sub(A).dot(ab) / (ab.lengthSq() || 1)))
            const off = _rC.copy(X).sub(A).addScaledVector(ab, -u)
            const d = off.length()
            const pen = RIDE.thighFt + rad - d
            if (pen <= 0 || d < 1e-4) continue
            // a soft start (no step where the push begins)
            const m = RIDE.clearSoft
            const amt = pen < m ? (pen * pen) / (2 * m) : pen - m / 2
            push.addScaledVector(off, amt / d)
          }
        }
        // (never down or back into the body: forward, up and out only)
        if (push.y < 0) push.y = 0
        if (push.z < 0) push.z = 0
        shift.add(push)
        if (shift.length() > RIDE.clearMax) shift.setLength(RIDE.clearMax)
      }
      // eased, so a thigh coming up or a grip change never steps the hold
      if (dt > 0) this.rideShift.lerp(shift, 1 - Math.exp(-dt / RIDE.clearTau))
      else this.rideShift.copy(shift)
      shift.copy(this.rideShift)
      stat.clear = shift.length()
    }
    place(shift)
    const dq = _rDq
    // the stick and the top hand turn together about the palm's shaft point, and move with the shift and the give
    sq.premultiply(dq)
    dir.copy(_rD2)
    hq.premultiply(dq)
    const wrist = _rW.copy(hp).sub(Gs).applyQuaternion(dq).add(_rGm)
    heel.copy(_rH2)

    // A new puck target can be feet away from the previous blade. Limit
    // the assembly in root space before IK so neither wrist trails the stick.
    const dt = this.eased ? this.frameDt : 0
    const seat = _rGm.copy(heel).addScaledVector(dir, L)
    /** How far his swinging arms may take a glove back beside him (ft). */
    let beside = 0
    if (both) {
      const shoulder = _rA.setFromMatrixPosition(B.upperarm_R.matrixWorld).applyMatrix4(_inv)
        .lerp(_rB.setFromMatrixPosition(B.upperarm_L.matrixWorld).applyMatrix4(_inv), 0.5)
      const high = wrist.dot(up) - shoulder.dot(up) + 0.28
      const drop = 0.5 * (high + Math.hypot(high, 0.12))
      seat.y -= drop
      // Move both palms as one rigid hold before the existing wrist and
      // elbow solve. Keep some of the clip's lateral puck handling.
      const load = this.skatingLoad
      if (load > 0) {
        // Reach wide for balance, but let the puck steer the blade during a carry.
        const reach = this.brake * (1 - pkW)
        seat.x += (-1.02 - 0.28 * drive + 0.98 * this.brake + 0.5 * reach - seat.x) * load * 0.96
        seat.y += (B.hips.position.y - 0.19 + 0.08 * drive - seat.y) * load
        seat.z += (0.36 + drive * (0.4 + this.crossBeat * (0.20 - 0.12 * pkW) * (1 - Math.min(1, 3 * (this.habit?.swing ?? 0)))) + pkW * (0.63 * (1 - this.coast) ** 2 - 0.08 - 0.08 * this.coast) - 0.29 * this.brake - 0.22 * reach - seat.z) * load * 0.97
        seat.x += this.coreHip.x * this.coreSeat * load * 0.9
        seat.z += this.coreHip.z * this.coreSeat * load * 0.9
        const shoulders = this.coreTurn * this.coreSeat * load * 0.75 * (1 - pkW)
        if (shoulders) turnV(seat, shoulders)
        const bearing = _rA.set(0.43 + 0.11 * drive + 0.12 * pkW + 0.45 * this.brake + 1.75 * reach, 0, 0.9 - 0.15 * pkW - 0.48 * reach)
        // (his blade stays out on his forehand side as his shoulders turn away from it: taken round with them it stood straight out in front of him, the lance)
        if (shoulders) turnV(bearing, Math.max(shoulders, shoulders * SHAFT_AWAY))
        bearing.addScaledVector(up, -bearing.dot(up)).normalize()
        // THE LOOSE CARRY (skaterHabits.ts): the same hold taken off the ice. The knob comes up in front of his top-hand
        // hip and the shaft lies out across him to the forehand side; with one hand it runs flatter past his hip.
        const hb = this.habit
        // (each man lays his blade his own way: skaterHabits.ts bladeAim)
        if (hb?.aim && this.coreSeat > 0) turnV(bearing, hb.aim * hb.w * this.coreSeat * (1 - pkW) * (1 - hb.oneHand))
        followStep(this.stopHands, Math.max(this.brake, this.coreBrake), 0.13, this.frameDt, 60)
        const held = Math.max(0, 1 - this.stopHands[0])
        // (playing the carrier's puck, he gives up the loose carries: pressStick.ts)
        const press = hb?.reach ? hb.reach.w * hb.w * this.coreSeat * (1 - pkW) * held * this.wristLets[0] : 0
        // (bent over his stride his shoulders are down where the hands would be: the stick comes down as he works)
        const up1 = hb ? hb.raise * hb.w * (1 - pkW) * (1 - press) * held * (1 - this.coreSeat * smooth(0.35, 0.75, this.coreLean)) : 0
        const jab = press > 0.001 ? hb!.reach!.jab * press : 0
        const one = hb ? Math.max(jab, hb.oneHand * hb.w * (1 - pkW) * (1 - press) * held) : 0
        if (up1 > 0 || one > 0) {
          seat.x += (-0.78 - seat.x) * up1 * (1 - one) + (-1.2 - seat.x) * one
          seat.y += (B.hips.position.y + 0.3 - seat.y) * up1 + (B.hips.position.y - 0.02 - seat.y) * one * (1 - up1)
          seat.z += (0.62 - seat.z) * up1 * (1 - one) + (0.5 - seat.z) * one
          const across = Math.max(up1, 0.7 * one)
          // (in one hand too it lies out to his forehand side, half way round: a stick held out ahead in one hand is the lance Max saw)
          bearing.lerp(_rB.set(0.8 - 0.08 * one, 0, 0.6 + 0.09 * one), across)
          turnV(bearing, Math.max(this.habit!.chest, this.habit!.chest * SHAFT_AWAY) * across)
          turnV(seat, this.habit!.chest * Math.max(across, one))
          bearing.addScaledVector(up, -bearing.dot(up)).normalize()
        }
        // (his arms go with his push: armDrive.ts)
        let lifts = 0
        const swing = hb?.swing ? hb.swing * hb.w * (1 - pkW) * (1 - press) * held : 0
        if (swing && this.armBeat) {
          const go = pump(swing, this.armBeat, hb!.swingOwn)
          beside = go.beside
          lifts = go.lift * drive
          turnV(seat, go.turn)
          seat.z -= go.back
          turnV(bearing, go.shaft)
          bearing.addScaledVector(up, -bearing.dot(up)).normalize()
        }
        // THE STICK AT THE PUCK: turned about the top glove (that glove goes outside his own hip: across his chest its wrist folds).
        this.pressNow = press
        this.jabNow = 0
        if (press > 0.001) {
          const to = hb!.reach!
          // (the nearer the puck is to straight ahead or across him, the further his gloves come out in front of him: at his hip the low arm cannot follow the shaft round)
          const front = press * (1 - smooth(0.7, 1.4, Math.atan2(to.x, to.z)))
          seat.x += (PRESS_HOLD.x - seat.x) * front
          seat.z += Math.max(0, PRESS_HOLD.z - seat.z) * front
          // (a poke is low: the hand goes out from his hip at hip height, the stick flat, the blade on the ice; the other hand is off it)
          const far = Math.hypot(to.x, to.z) || 1
          seat.x += ((to.x * PRESS_HOLD.jab) / far - 1 - seat.x) * jab
          seat.z += ((to.z * PRESS_HOLD.jab) / far + 0.4 - seat.z) * jab
          seat.y += Math.min(0, B.hips.position.y - PRESS_HOLD.jabDown - seat.y) * jab
          this.jabNow = jab
          // (from where the glove really was last frame: what his lean, his chest and his low arm make of the hold comes after this, up to a foot and a half)
          const from = wasRiding && dt > 0 ? this.knobAt : seat
          const dx = to.x - from.x, dz = to.z - from.z
          const want = THREE.MathUtils.clamp(Math.atan2(dx, dz), -PRESS_HOLD.across - 0.7 * jab, PRESS_HOLD.out)
          turnV(bearing, (want - Math.atan2(bearing.x, bearing.z)) * press)
          bearing.addScaledVector(up, -bearing.dot(up)).normalize()
        }
        const height = THREE.MathUtils.clamp(seat.dot(up) - iceC - 0.18 * load - (hb ? up1 * hb.bladeFt : 0) - lifts, 0.4 * up1, L)
        bearing.multiplyScalar(Math.sqrt(L * L - height * height)).add(seat).addScaledVector(up, -height)
        heel.lerp(bearing, load * (0.94 - (0.46 + 0.14 * this.brake) * pkW))
        if (this.coreSeat > 0) {
          // The stick stays within his low arm however far he leans, so that elbow keeps a bend (not on the puck: the blade stays
          // where the puck is). It TURNS about his top glove to bring the low one across: moved over with it, the top glove
          // ended up in the middle of his chest, and no elbow can stand behind it there (the wrist folded over 80 degrees in a third
          // of all frames, docs/handoff/arms.md).
          const share = 1 - Math.min(lowT, L - RIDE.minSpanFt) / L
          const low = _rB.setFromMatrixPosition(B.upperarm_L.matrixWorld).applyMatrix4(_inv)
          const arm = _rA.copy(heel).sub(seat).multiplyScalar(share).add(seat).sub(low)
          const over = arm.length() - 0.88 * (this.dims.upperArm + this.dims.forearm) - PRESS_HOLD.spare * press
          const give = 0.5 * (over + Math.hypot(over, 0.1)) * this.coreSeat * load * (1 - one) * (1 - pkW)
          const flat = arm.addScaledVector(up, -arm.dot(up)).length()
          if (flat > 0.05) {
            arm.multiplyScalar(-Math.min(give * 1.3, 0.9 * flat, 1.1) / flat)
            // (level, round the top glove: only the part of the way that is across the shaft can be had by turning)
            const lie = _rB.copy(heel).sub(seat); lie.addScaledVector(up, -lie.dot(up))
            const len = lie.length() || 1
            const cross = (lie.x * arm.z - lie.z * arm.x) / len
            const swing = THREE.MathUtils.clamp(-cross / (len * share), -CARRY.turn, CARRY.turn)
            heel.sub(seat); turnV(heel, swing); heel.add(seat)
            // (and what is left, a little, straight back toward him along the shaft)
            const along = THREE.MathUtils.clamp((lie.x * arm.x + lie.z * arm.z) / len, -CARRY.back, CARRY.back) / len
            turnV(lie, swing)
            seat.addScaledVector(lie, along); heel.addScaledVector(lie, along)
          }
        }
      }
      const turn = _rQ0.setFromUnitVectors(dir, _rA.copy(seat).sub(heel).normalize())
      sq.premultiply(turn)
      hq.premultiply(turn)
      dir.applyQuaternion(turn)
      heel.copy(seat).addScaledVector(dir, -L)
    }
    // his shoulders this frame: where their middle is, and which way they face
    const shL = _rA.setFromMatrixPosition(B.upperarm_L.matrixWorld).applyMatrix4(_inv)
    const shR = _rB.setFromMatrixPosition(B.upperarm_R.matrixWorld).applyMatrix4(_inv)
    const shX = (shL.x + shR.x) / 2, shZ = (shL.z + shR.z) / 2, shYaw = Math.atan2(shR.z - shL.z, shL.x - shR.x)
    if (wasRiding && dt > 0 && both) {
      const rise = B.hips.position.y - this.lastHip
      this.lastSeat.y += rise
      this.heldWrist.y += rise
      // He CARRIES the stick: what the hold was eases to what it should be as seen from his shoulders, not from his skates. Counted
      // from the skates, a man thrown into a hard turn swung his chest 4 ft away and left both gloves behind on the wrong side of him.
      const c = CARRIED.share
      let by = shYaw - this.lastSh.y
      by = Math.atan2(Math.sin(by), Math.cos(by)) * c
      for (const p of [this.lastSeat, this.heldWrist]) {
        p.x -= this.lastSh.x; p.z -= this.lastSh.z
        turnV(p, by)
        p.x += this.lastSh.x + (shX - this.lastSh.x) * c; p.z += this.lastSh.z + (shZ - this.lastSh.z) * c
      }
      this.lastShaft.premultiply(_rQ0.setFromAxisAngle(_rA.set(0, 1, 0), by))
      const travel = seat.distanceTo(this.lastSeat)
      const turn = sq.angleTo(this.lastShaft)
      const blend = 1 - Math.exp(-dt / 0.047)
      seat.lerp(this.lastSeat, 1 - Math.min(blend, 9 * dt / (travel || 1e-6)))
      _rQ0.copy(sq).invert()
      sq.slerp(this.lastShaft, 1 - Math.min(blend, 5 * dt / (turn || 1e-6)))
      hq.premultiply(_rQ0.premultiply(sq))
      dir.set(0, 1, 0).applyQuaternion(sq)
      heel.copy(seat).addScaledVector(dir, -L)
    }
    this.lastHip = B.hips.position.y
    this.lastSh.set(shX, shYaw, shZ)
    this.lastSeat.copy(seat)
    this.lastShaft.copy(sq)

    // During a cross-fade the separately interpolated wrist and shaft can
    // disagree. Rebuild each wrist from the palm at its station on the shaft.
    const lq = _rLq.copy(sq).multiply(ride.lq)
    const lp = _rLp.copy(ride.lp)
    const paired = both
    if (!paired || !wasRiding || !dt) {
      this.reachCorrection.setScalar(0)
      this.lastPlane.L.setScalar(0)
      this.lastPlane.R.setScalar(0)
      this.lastLow = 0
    }
    if (paired) {
      seatPalm(hq, this.gripAxis.R!, this.gripPalm.R, dir, heel, L, wrist, this.lastGrip.R, wasRiding ? dt : 0, up)
      seatPalm(lq, this.gripAxis.L!, this.gripPalm.L, dir, heel, Math.min(lowT, L - RIDE.minSpanFt), lp, this.lastGrip.L, wasRiding ? dt : 0, up)
    } else {
      lp.y += lowShift - slide
      lp.applyQuaternion(sq).add(heel)
    }

    // ── the low hand rides the stick where the clip had it ──
    if (kL > 0.001) {
      // out of the arm's reach: the hand slides along the shaft (up toward the top hand, never nearer
      // than HAND_GAP_MIN; or a little down) to the nearest point it reaches
      // (the stretch it is asked for saturates smoothly from RIDE.reach[0] of a full arm to [1]: an arm run out
      // straight throws its elbow sideways for an inch of the wrist)
      const S = _rS.setFromMatrixPosition(B.upperarm_L.matrixWorld).applyMatrix4(_inv)
      const full = this.dims.upperArm + this.dims.forearm
      const r0 = full * RIDE.reach[0]
      const r1 = full * RIDE.reach[1]
      const c = _rA.copy(lp).sub(S)
      const cl = c.length()
      let tau = 0
      if (cl > r0) {
        const want = r0 + (r1 - r0) * Math.tanh((cl - r0) / (r1 - r0))
        const hi = Math.max(0, L - lowT - HAND_GAP_MIN)
        const cd = c.dot(dir)
        const disc = cd * cd - (cl * cl - want * want)
        tau = -cd
        if (disc >= 0) {
          // of the two places on the shaft the arm reaches, the one nearer where the hand was last frame: picking
          // the smaller slide each frame flipped between them (the low hand jumped 15-20 cm on alternate frames in
          // a pass, docs/3D-ANIM-HANDOFF.md "Animation smoothness")
          const s = Math.sqrt(disc)
          const ref = this.lowSlideS[0]
          tau = Math.abs(-cd - s - ref) < Math.abs(-cd + s - ref) ? -cd - s : -cd + s
        }
        tau = Math.min(hi, Math.max(-RIDE.lowDown, tau))
      }
      // and the slide itself follows on a short spring (it is a hand sliding along the shaft, never a jump)
      const sdt = this.eased ? this.frameDt : 0
      if (sdt > 0) {
        const y = (4 * Math.LN2) / LOW_SLIDE_HL / 2
        const j0 = this.lowSlideS[0] - tau
        const j1 = this.lowSlideS[1] + j0 * y
        const e = Math.exp(-y * sdt)
        this.lowSlideS[0] = e * (j0 + j1 * sdt) + tau
        this.lowSlideS[1] = e * (this.lowSlideS[1] - j1 * y * sdt)
      } else {
        this.lowSlideS[0] = tau
        this.lowSlideS[1] = 0
      }
      if (Math.abs(this.lowSlideS[0]) > 1e-5) {
        lp.addScaledVector(dir, paired ? Math.min(this.lowSlideS[0], Math.max(0, L - lowT - RIDE.minSpanFt)) : this.lowSlideS[0])
        stat.lowSlide = this.lowSlideS[0]
      }

      // The spring can lag behind a fast reach, and some shaft lines
      // miss the reach sphere altogether. Bring the entire rigid hold
      // back with the low wrist before solving either elbow.
      if (paired) {
        const station = _rA.copy(lp).sub(heel).dot(dir)
        if (this.lastLow > 0) {
          const change = this.lastLow - station
          // Keep the lower glove on its shaft station through a grip change.
          // Limit travel along the stick even when a new clip starts far away.
          const travel = THREE.MathUtils.clamp(change * (1 - Math.exp(-dt / 0.045)), -4 * dt, 4 * dt)
          lp.addScaledVector(dir, change - travel)
        }
        this.lastLow = _rA.copy(lp).sub(heel).dot(dir)
        // (a low hand that has let go pulls nothing back)
        const delta = _rA.copy(S).sub(lp)
        const dist = delta.length()
        const start = full * (0.89 - 0.065 * drive)
        if (dist > start) {
          const width = full * 0.08
          const radius = start + width * Math.tanh((dist - start) / width)
          delta.multiplyScalar((1 - radius / dist) * (1 - (this.habit ? this.habit.oneHand * this.habit.w : 0)))
          lp.add(delta)
          wrist.add(delta)
          heel.add(delta)
        }
        // Retracting the far glove can pull the other wrist through the
        // sweater. Keep both in front of the chest, sliding along the ice.
        const front = _rB.set(0, 0, 1).applyQuaternion(B.chest.getWorldQuaternion(_rQ0)).applyQuaternion(rootQi)
        const chest = _rC.setFromMatrixPosition(B.chest.matrixWorld).applyMatrix4(_inv)
        // (a glove his swing takes back beside him, wide of his trunk, is not in it: armDrive.ts)
        const past = (h: THREE.Vector3): number => {
          const d = h.dot(front) - chest.dot(front)
          return beside ? d + beside * smooth(PUMP.wideFt[0], PUMP.wideFt[1], Math.hypot(h.x - chest.x, h.z - chest.z)) : d
        }
        const depth = Math.min(past(wrist), past(lp))
        const clearanceFt = 1.26 - this.skatingLoad * (0.54 + 0.02 * pkW - 0.46 * this.brake)
        if (depth < clearanceFt) {
          front.addScaledVector(up, -front.dot(up))
          const push = Math.min(1.85, (clearanceFt - depth) / Math.max(0.5, front.lengthSq()))
          heel.addScaledVector(front, push)
          wrist.addScaledVector(front, push)
          lp.addScaledVector(front, push)
        }
        // And the top glove on its own side of him: at the middle of his chest or past it no elbow can stand behind it, and the wrist
        // folds to 90 degrees (a hard turn, shoulders thrown round). The hold comes over with it; on the puck the blade stays.
        const own = _rB.setFromMatrixPosition(B.upperarm_R.matrixWorld).applyMatrix4(_inv).sub(S)
        own.addScaledVector(up, -own.dot(up))
        const span = own.length()
        if (span > 0.3) {
          own.multiplyScalar(1 / span)
          const short = CARRIED.ownSide - _rA.copy(wrist).sub(chest).dot(own)
          const over = Math.min(0.9, 0.5 * (short + Math.hypot(short, 0.12))) * (1 - pkW)
          heel.addScaledVector(own, over)
          wrist.addScaledVector(own, over)
          lp.addScaledVector(own, over)
        }
        // Both reach limits act on the same assembly. Ease their combined
        // displacement so a stride crossing the boundary cannot kick a wrist.
        const shoulder = _rA.setFromMatrixPosition(B.upperarm_R.matrixWorld).applyMatrix4(_inv)
        const high = wrist.dot(up) - (S.dot(up) + shoulder.dot(up)) * 0.5 + 0.18
        const drop = (high + Math.hypot(high, 0.1)) * 0.5
        heel.y -= drop
        wrist.y -= drop
        lp.y -= drop
        // The knees lead the hips under braking. Move the whole hold forward
        // before the reach filter so the blade and both palms move together.
        const clearance = (this.gripState === 'relaxed' || this.gripState === 'receive' ? 0.38 : 0.08) + 0.32 * this.brake
        heel.z += clearance
        wrist.z += clearance
        lp.z += clearance
        // (and the glove hangs in front of its shoulder, not against it)
        const hung = _rB.copy(wrist).sub(shoulder)
        const ahead = Math.sqrt(1 - HANGS.down * HANGS.down)
        const along = hung.z * ahead - hung.y * HANGS.down
        const go = Math.sqrt(Math.max(0, along * along + HANGS.ft * HANGS.ft - hung.lengthSq())) - along
        const wants = Math.min(HANGS.most, 0.5 * (go + Math.hypot(go, HANGS.soft))) * this.skatingLoad * (1 - this.jabNow)
        // (only as far as his low arm comes along with a bend left in it: past that its glove was pulled off the stick)
        const lower = _rB.copy(lp).sub(S)
        const with_ = lower.z * ahead - lower.y * HANGS.down
        const room = Math.sqrt(Math.max(0, with_ * with_ + (HANGS.lowArm * full) ** 2 - lower.lengthSq())) - with_
        const may = 0.5 * (room + Math.hypot(room, HANGS.soft))
        const hang = 0.5 * (wants + may - Math.hypot(wants - may, HANGS.soft)) * smooth(0, HANGS.soft, wants)
        for (const v of [heel, wrist, lp]) { v.y -= hang * HANGS.down; v.z += hang * ahead }
        const correction = _rA.copy(heel).addScaledVector(dir, L).sub(seat)
        if (wasRiding && dt > 0) this.reachCorrection.lerp(correction, 1 - Math.exp(-dt / 0.045))
        else this.reachCorrection.copy(correction)
        const offset = correction.negate().add(this.reachCorrection)
        if (wasRiding && dt > 0) {
          const step = _rB.copy(wrist).add(offset).sub(this.heldWrist)
          const gain = Math.min(1 - Math.exp(-dt / 0.045), 7 * dt / (step.length() || 1e-6))
          offset.addScaledVector(step, gain - 1)
        }
        heel.add(offset)
        wrist.add(offset)
        lp.add(offset)
      }
    }

    const hand = grip?.handle && !grip.deke && grip.handle.w > 0.001 ? grip.handle : null
    // (the smoothing above works from where the hold itself had his hand, not from where the stickhandle takes it)
    const plainWrist = (hand && paired && puckHeel) || grip?.boards ? _rWr.copy(wrist) : null
    if (paired && (grip?.deke || hand) && puckHeel) {
      // After smoothing, turn the whole assembly around the knob so the blade stays down.
      // (his chest is where he leans, not over his skates: the glove keeps clear of it on his far side; laid right over into a turn
      // he only carries it)
      const ch = _rC.setFromMatrixPosition(B.chest.matrixWorld).applyMatrix4(_inv)
      const chX = ch.x
      const chZ = ch.z
      const { weight, tuck } = grip!.deke ?? { weight: smooth(0, 0.35, hand!.w) * pkW * (1 - smooth(HANDLE_HAND.over[0], HANDLE_HAND.over[1], Math.abs(chX))), tuck: 0 }
      const pivot = _rGm.copy(heel).addScaledVector(dir, L)
      const target = _rA.copy(pivot)
      if (tuck > 0) target.lerp(_rB.set(-0.76, 3.93, 1.96), tuck)
      const down = _rB.copy(heel).sub(pivot)
      down.addScaledVector(up, -down.dot(up))
      if (hand) {
        // (the top hand comes back, so the blade works close in front of him and not a stick's length away; it stays at the height
        // he carries it at and well beside his chest: brought in and up, the arm folded and the elbow stood over his shoulder)
        target.x += (THREE.MathUtils.clamp(this.handleAim.x - HANDLE_HAND.side, chX - HANDLE_HAND.out, chX - HANDLE_HAND.clear) - target.x) * weight
        // (as far back as the stick is long, laid from a glove at its height; no nearer his chest than the forearm needs)
        const lies = Math.sqrt(Math.max(0.5, L * L - HANDLE_HAND.high ** 2 - (this.handleAim.x - target.x) ** 2))
        target.z += (Math.max(chZ + HANDLE_HAND.front, THREE.MathUtils.clamp(this.handleAim.z - lies, HANDLE_HAND.z[0], HANDLE_HAND.z[1])) - target.z) * weight
        // Both hands have to reach a stick that lies on the puck. Where his bottom arm is too short for it (the backhand, most of
        // all) the top glove comes in towards that shoulder. Left short, the shaft was laid through the glove where it stopped
        // (fitHeldStick) and the blade stood a foot and more up on his forehand side with the puck on his backhand.
        const was = target.dot(up) - iceC
        const flat = _hFlat.copy(down)
        const low = _hLow.setFromMatrixPosition(B.upperarm_L.matrixWorld).applyMatrix4(_inv)
        const arm = (this.dims.upperArm + this.dims.forearm) * HANDLE_REACH.arm
        const nearest = _hP.copy(pivot).sub(wrist).dot(dir) + RIDE.minSpanFt
        const farthest = Math.max(nearest, _hP.copy(pivot).sub(lp).dot(dir))
        for (let i = 0; ; i++) {
          target.y += was - (target.dot(up) - iceC)
          const h = target.dot(up) - iceC
          down.copy(flat).setLength(Math.sqrt(Math.max(1, L * L - h * h)))
          // stickhandling: the stick swings about the top hand to the puck's side of the moment (the smoothed hold is too
          // slow for it). Shaft and top hand set how far out the blade lies; the puck's place across him sets the swing.
          const r = down.length()
          const x = THREE.MathUtils.clamp(this.handleAim.x - target.x, -0.1 * r, 0.97 * r)
          const yaw = Math.atan2(x, Math.sqrt(r * r - x * x)) - Math.atan2(down.x, down.z)
          down.applyAxisAngle(up, THREE.MathUtils.clamp(yaw, -HANDLE_YAW, HANDLE_YAW))
          if (i >= HANDLE_REACH.tries) break
          // (the place on the shaft his bottom hand has least far to)
          const shaft = _hD.copy(down).addScaledVector(up, -h).normalize()
          const at = THREE.MathUtils.clamp(_hP.copy(low).sub(target).dot(shaft), nearest, farthest)
          const miss = low.distanceTo(_hP.copy(target).addScaledVector(shaft, at)) - arm
          if (miss <= 0.01) break
          _hP.subVectors(low, _hP).setY(0).setLength(miss * weight)
          target.x = Math.min(Math.max(target.x, chX - HANDLE_REACH.clear), target.x + _hP.x)
          target.z += Math.max(0, _hP.z)
        }
      }
      if (tuck > 0) {
        // Roll around the forehand edge and back out on the same side. Interpolating
        // opposing aim vectors through zero can reverse the shaft in a single frame.
        const angle = Math.atan2(down.x, down.z)
        const sweep = angle + (3.35 - angle) * tuck
        down.set(Math.sin(sweep), 0, Math.cos(sweep))
        down.addScaledVector(up, -down.dot(up))
      }
      const height = Math.max(0, Math.min(L - 0.04, target.dot(up) - iceC - (hand?.lift ?? 0)))
      down.setLength(Math.sqrt(L * L - height * height)).addScaledVector(up, -height)
      const turn = _rDq.setFromUnitVectors(dir, down.negate().normalize())
      turn.slerp(_rQ0.identity(), 1 - weight)
      sq.premultiply(turn)
      hq.premultiply(turn)
      lq.premultiply(turn)
      dir.applyQuaternion(turn)
      for (const point of [heel, wrist, lp]) point.sub(pivot).applyQuaternion(turn).add(target)
      if (tuck > 0) {
        // Shorten the grip as he brings the knob up. Both palms stay on the same line.
        const low = _rC.copy(target).addScaledVector(dir, -1.34).sub(_rB.copy(this.gripPalm.L).applyQuaternion(lq))
        // Lead the lower glove across the body against the arm and wrist limits.
        low.x -= 0.65
        lp.lerp(low, tuck)
        wrist.lerp(_rC.copy(target).sub(_rB.copy(this.gripPalm.R).applyQuaternion(hq)), tuck)
      }
      // Slide the lower palm up the stick as his arm nears full extension.
      const sh = _rA.setFromMatrixPosition(B.upperarm_L.matrixWorld).applyMatrix4(_inv)
      const v = _rB.copy(lp).sub(sh)
      const along = v.dot(dir)
      const radius = (this.dims.upperArm + this.dims.forearm) * 0.96
      const slack = radius * radius - v.lengthSq() + along * along
      if (along < 0 && v.lengthSq() > radius * radius) {
        const room = Math.max(0, _rC.copy(wrist).sub(lp).dot(dir) - RIDE.minSpanFt)
        lp.addScaledVector(dir, weight * Math.min(room, -along - Math.sqrt(Math.max(0, slack))))
      }
    }

    // ── the boards are solid ── the hands stay off them, and a stick that would go through swings round the top hand to
    // lie along them (the smallest turn that clears, so it comes and goes with no switch)
    if (grip?.boards) {
      const n = _rA.set(grip.boards.x, 0, grip.boards.z)
      const room = grip.boards.dist - BOARDS_CLEAR_FT
      const pivot = _rGm.copy(heel).addScaledVector(dir, L)
      const over = Math.max(0, wrist.dot(n) + 0.15 - room, pivot.dot(n) - room, paired ? lp.dot(n) + 0.15 - room : 0)
      if (over > 0) for (const point of [heel, wrist, lp, pivot]) point.addScaledVector(n, -over)
      const h = dir.dot(up)
      const flat = _rB.copy(dir).negate().addScaledVector(up, h)
      const r = flat.length()
      // (the blade runs on past the heel)
      const reach = r * L + BLADE_LEN_FT * 0.8
      const most = (room - pivot.dot(n)) / reach
      if (r > 0.1) {
        flat.divideScalar(r)
        const now = flat.dot(n)
        const at = Math.atan2(flat.dot(_rC.crossVectors(up, n)), now)
        const side = grip.boards.side ?? (at >= 0 ? 1 : -1)
        const want = now > most ? side * Math.acos(THREE.MathUtils.clamp(most, -1, 1)) - at : 0
        // (eased: which side it clears to can change while it leans on them)
        const bt = dt > 0 && wasRiding ? springStep({ pos: this.boardTurn, vel: this.boardTurnV }, want, dt, 0.07) : { pos: want, vel: 0 }
        this.boardTurn = bt.pos
        this.boardTurnV = bt.vel
        const angle = this.boardTurn
        if (Math.abs(angle) > 1e-3) {
          const turn = _rDq.setFromAxisAngle(up, angle)
          sq.premultiply(turn)
          hq.premultiply(turn)
          lq.premultiply(turn)
          dir.applyQuaternion(turn)
          for (const point of [heel, wrist, lp]) point.sub(pivot).applyQuaternion(turn).add(pivot)
        }
      }
    } else this.boardTurn = this.boardTurnV = 0

    // ── the top arm follows its hand ──
    {
      this.heldWrist.copy(plainWrist ?? wrist)
      const Wf = this.followArm('R', wrist, rootQi)
      // (out of reach: the stick stays in the hand, the blade falls that far short)
      heel.add(_fW1).sub(wrist)
      lp.add(_fW1).sub(wrist)
      if (paired) {
        const hand = _rA.set(0, -1, 0).applyQuaternion(hq)
        const fore = _rB.set(0, -1, 0).applyQuaternion(Wf)
        const side = _rC.crossVectors(dir, hand)
        const bend = Math.acos(THREE.MathUtils.clamp(hand.dot(fore), -1, 1))
        let turn = THREE.MathUtils.clamp(side.dot(fore) * 1.8, -0.95, 0.95) * smooth(0.7, 1.55, bend)
        // (playing the carrier's puck the stick goes far round, and the glove rolls on the shaft to where the wrist folds least: of the
        // ways the settled hold allows, palm down and so far to either side of it, so it never goes round the wrong way)
        const ex = side.dot(fore), ey = hand.dot(fore) - hand.dot(dir) * fore.dot(dir)
        const way = Math.atan2(ex, ey), palm = palmOff(hq, this.gripAxis.R!, dir, up)
        const lo = palm - PALM_ROUND_MOST, hi = palm + PALM_ROUND_MOST
        const best = way > lo && way < hi ? way : Math.cos(lo - way) > Math.cos(hi - way) ? lo : hi
        const whole = turn + (best - turn) * smooth(0.15, 0.5, Math.hypot(ex, ey))
        if (dt > 0 && wasRiding) followStep(this.topRoll, (whole - turn) * this.pressNow, 0.05, dt, 400)
        else this.topRoll[0] = this.topRoll[1] = 0
        turn += this.topRoll[0]
        // (where his wrist cannot follow, the stick comes back toward his own carry until it can)
        const folds = Math.acos(THREE.MathUtils.clamp(_rA.set(0, -1, 0).applyQuaternion(hq).applyAxisAngle(dir, turn).dot(fore), -1, 1))
        const lets = 1 - smooth(PRESS_HOLD.folds[0], PRESS_HOLD.folds[1], folds)
        if (dt > 0 && wasRiding) followStep(this.wristLets, lets, 0.1, dt, 90)
        else { this.wristLets[0] = 1; this.wristLets[1] = 0 }
        const delta = _rA.copy(this.gripPalm.R).applyQuaternion(hq).negate()
        hq.premultiply(_rQ0.setFromAxisAngle(dir, turn))
        facePalm(hq, this.gripAxis.R!, dir, up)
        delta.add(_rB.copy(this.gripPalm.R).applyQuaternion(hq))
        heel.add(delta)
        lp.add(delta)
      }
      B.hand_R.quaternion.copy(_rQ0.copy(Wf).invert().multiply(hq))
      this.holdOver.R = limitWrist(B.hand_R.quaternion, _rPre[2]!)
      if (kR < 0.999) {
        B.upperarm_R.quaternion.copy(_rQ0.copy(_rPre[0]!).slerp(B.upperarm_R.quaternion, kR))
        B.forearm_R.quaternion.copy(_rQ0.copy(_rPre[1]!).slerp(B.forearm_R.quaternion, kR))
        B.hand_R.quaternion.copy(_rQ0.copy(_rPre[2]!).slerp(B.hand_R.quaternion, kR))
      }
    }
    B.stick.position.copy(heel)
    B.stick.quaternion.copy(sq)
    B.stick_blade.position.copy(heel)
    this.knobAt.copy(heel).addScaledVector(dir, L)

    if (kL > 0.001) {
      const Wf = this.followArm('L', lp, rootQi)
      B.hand_L.quaternion.copy(_rQ0.copy(Wf).invert().multiply(lq))
      this.holdOver.L = limitWrist(B.hand_L.quaternion, _rPre[5]!)
      if (kL < 0.999) {
        B.upperarm_L.quaternion.copy(_rQ0.copy(_rPre[3]!).slerp(B.upperarm_L.quaternion, kL))
        B.forearm_L.quaternion.copy(_rQ0.copy(_rPre[4]!).slerp(B.forearm_L.quaternion, kL))
        B.hand_L.quaternion.copy(_rQ0.copy(_rPre[5]!).slerp(B.hand_L.quaternion, kL))
      }
    }
    // The low hand lets go: from where it holds the shaft to an arm hanging easy at his side, pumping as he strides.
    stat.free = this.habit ? this.habit.oneHand * this.habit.w * (1 - pkW) * Math.max(0, 1 - this.stopHands[0]) * Math.min(1, this.skatingLoad * 1.5) : 0
    stat.raise = this.habit ? this.habit.raise * this.habit.w * (1 - pkW) * Math.max(0, 1 - this.stopHands[0]) * this.skatingLoad : 0
    if (stat.free > 0.001) this.freeLowArm(stat.free, grip?.armSwing ?? 0, rootQi)
    r.updateMatrixWorld(true)
  }

  /** Where the shaft goes through a glove, in the hand's own frame. */
  palm(h: 'L' | 'R'): THREE.Vector3 { return new THREE.Vector3().copy(this.gripPalm[h]) }

  /** The bottom-hand arm (authored left) eased by `k` from the stick to hanging at his side; it swings with the stride. */
  private freeLowArm(k: number, swing: number, rootQi: THREE.Quaternion): void {
    const B = this.bones
    // (while he pokes with the other it stays back at his side: pumping it came up in front of his chest)
    const own = 1 - this.jabNow
    const d = (this.habit?.drive ?? 0) * own
    swing *= own
    // (on the skating core it is a sprinter's arm: from well behind him to up in front, the elbow closing as it comes)
    const big = this.coreSeat * d
    const fwd = -0.05 - 0.25 * this.jabNow + 0.6 * d * swing + big * (0.1 + 0.5 * swing)
    const flex = 0.42 + 0.55 * d + 0.18 * d * swing + big * 0.3 * swing
    // (each bone's rest hangs straight down in the root's frame)
    // (the shoulder goes with the chest when he looks round, and so does the arm)
    const upper = _fQu
    const fore = _fQf
    const pose = (out: number): void => {
      upper.setFromAxisAngle(_fm.set(0, 1, 0), (this.habit?.chest ?? 0) * 0.9)
        .multiply(_fq.setFromAxisAngle(_fm.set(0, 0, 1), out)).multiply(_fq.setFromAxisAngle(_fm.set(1, 0, 0), -fwd))
      fore.copy(upper).multiply(_fq.setFromAxisAngle(_fm.set(0, 1, 0), -0.08)).multiply(_fq.setFromAxisAngle(_fm.set(1, 0, 0), -flex))
    }
    // It hangs as close to his side as the trunk lets it: how far out is solved, so a turned or bent body never has the
    // forearm in it. (The trunk is the oval clip-through.mjs counts with, in the chest's own frame, and a sleeve's room.)
    const S = this.rootPos(B.upperarm_L, _cS)
    const toChest = _cM.copy(B.chest.matrixWorld).invert().multiply(this.root.matrixWorld)
    // (and bent low in a poke, his own raised thigh: the forearm goes outside it)
    const hip = this.rootPos(B.thigh_L, _cH)
    const shank = this.rootPos(B.shin_L, _cK).sub(hip)
    const clears = (out: number): boolean => {
      pose(out)
      const elbow = _cE.set(0, -this.dims.upperArm, 0).applyQuaternion(upper).add(S)
      const arm = _cF.set(0, -this.dims.forearm, 0).applyQuaternion(fore)
      for (let i = 0; i <= 4; i++) {
        const q = _fm.copy(elbow).addScaledVector(arm, i / 4).applyMatrix4(toChest)
        if ((q.x / 0.74) ** 2 + (q.z / 0.54) ** 2 < 1) return false
        if (this.jabNow < 0.02) continue
        q.copy(elbow).addScaledVector(arm, i / 4).sub(hip)
        const along = Math.min(1, Math.max(0, q.dot(shank) / shank.lengthSq()))
        if (q.addScaledVector(shank, -along).length() < 0.42 * this.jabNow) return false
      }
      return true
    }
    const least = 0.3 + 0.06 * d
    if (!clears(least)) {
      let lo = least
      let hi = least + FREE_ARM_OUT
      for (let i = 0; i < 9; i++) {
        const mid = (lo + hi) / 2
        if (clears(mid)) hi = mid
        else lo = mid
      }
      pose(hi)
    }
    const e = k * k * (3 - 2 * k)
    const parent = B.upperarm_L.parent!.getWorldQuaternion(_fq0).premultiply(rootQi).invert()
    B.upperarm_L.quaternion.slerp(_fq.copy(parent).multiply(upper), e)
    B.forearm_L.quaternion.slerp(_fq.copy(upper).invert().multiply(fore), e)
    B.hand_L.quaternion.slerp(_fq.identity(), e)
  }

  /**
   * Move an arm the clips have already posed so its wrist sits at `W1` (root
   * space), keeping the clip's own shape: the elbow opens or closes in its own
   * bend plane, the arm swings about the shoulder by the least turn, and the
   * upper arm and forearm keep their roll against that plane. With the wrist
   * where the clip left it nothing changes at all. (A fresh two-bone solve
   * picked its own plane: a near-straight arm's elbow then swung a long way
   * for an inch of the wrist, and the sleeve's roll jumped with it.) Returns
   * the forearm's rotation in the root's frame (a shared temp); the wrist it
   * reached is left in `_fW1`. `_inv` and `rootQi` must be current.
   */
  private followArm(h: 'L' | 'R', W1: THREE.Vector3, rootQi: THREE.Quaternion): THREE.Quaternion {
    const upper = this.bones[`upperarm_${h}`]
    const fore = this.bones[`forearm_${h}`]
    const hand = this.bones[`hand_${h}`]
    const a = this.dims.upperArm
    const b = this.dims.forearm
    const S = _fS.setFromMatrixPosition(upper.matrixWorld).applyMatrix4(_inv)
    const E0 = _fE.setFromMatrixPosition(fore.matrixWorld).applyMatrix4(_inv)
    const W0 = _fW0.setFromMatrixPosition(hand.matrixWorld).applyMatrix4(_inv)
    const Wu = upper.getWorldQuaternion(_fQu).premultiply(rootQi)
    const Wf = fore.getWorldQuaternion(_fQf).premultiply(rootQi)
    const u0 = _fu0.copy(E0).sub(S).normalize()
    const f0 = _ff0.copy(W0).sub(E0).normalize()
    // the bend plane's normal: the arm's own (u × f) while it is bent; through a straight elbow the one it had
    // (kept in the upper arm's frame), so the plane never spins on a line
    const ref = _fRef.copy(this.bendN[h]).applyQuaternion(Wu)
    const n = _fn.crossVectors(u0, f0)
    const sin = n.length()
    const k = smooth(0.05, 0.22, sin)
    if (sin > 1e-6) {
      n.multiplyScalar(1 / sin)
      // (the first pose sets the side the elbow bends to; after that a bent arm's own plane is believed and a
      // near-straight one keeps the side it had: the elbow never changes sides on a line)
      if (!this.bendSet[h] && sin > 0.02) {
        ref.copy(n)
        this.bendSet[h] = true
      }
      if (k < 1) {
        if (n.dot(ref) < 0) {
          if (k >= 0.6) ref.negate()
          else n.negate()
        }
        n.multiplyScalar(k).addScaledVector(ref, 1 - k)
      }
    } else n.copy(ref)
    n.addScaledVector(u0, -n.dot(u0))
    if (n.lengthSq() < 1e-8) n.copy(ref).addScaledVector(u0, -ref.dot(u0))
    n.normalize()
    if (k > 0.5 || !this.bendSet[h]) this.bendN[h].copy(n).applyQuaternion(_fq.copy(Wu).invert())
    this.rideStat[h === 'L' ? 'moveL' : 'moveR'] = W1.distanceTo(W0)
    // the wrist's new place off the shoulder (inside the arm's reach)
    const w0 = _fw0.copy(W0).sub(S).normalize()
    const w1 = _fw1.copy(W1).sub(S)
    const D = w1.length()
    const start = (a + b) * 0.91
    const width = (a + b) * 0.065
    const d1 = D > start ? start + width * Math.tanh((D - start) / width) : Math.max(Math.abs(a - b) + 1e-3, D)
    this.rideStat[h === 'L' ? 'extL' : 'extR'] = d1 / (a + b)
    if (D > 1e-6) w1.multiplyScalar(1 / D)
    else w1.copy(w0)
    // the plane swings with the shoulder → wrist line
    const n1 = _fn1.copy(n).applyQuaternion(_fq.setFromUnitVectors(w0, w1))
    n1.addScaledVector(w1, -n1.dot(w1))
    if (n1.lengthSq() < 1e-8) n1.copy(n)
    n1.normalize()
    const along = (a * a + d1 * d1 - b * b) / (2 * d1)
    const hh = Math.sqrt(Math.max(0, a * a - along * along))
    // A blended clip can take the bend normal across the straight-arm
    // singularity. Turn around the new shoulder-wrist axis at a bounded rate.
    if (this.rideStat.kL >= 0.999 && this.rideStat.kR >= 0.999) {
      if (h === 'R') {
        // Prefer an elbow that leaves the forearm pointing into the glove.
        const hand = _rA.set(0, -1, 0).applyQuaternion(_rHq)
        const pole = _rB.crossVectors(w1, hand)
        const flex = (d1 - along) * w1.dot(hand) + hh * n1.dot(pole)
        const strength = smooth(0, 0.62, 0.62 - flex / b)
        n1.addScaledVector(pole, strength * 0.52).normalize()
      }
      if (h === 'R' && this.skatingLoad > 0) {
        // Keep the elbow clear of the ribs. Project the desired
        // elbow direction onto the existing shoulder-to-wrist circle.
        const low = _fm.crossVectors(_rA.set(-1.22 + 0.19 * (1 - this.coast), -0.65 - 1.12 * (1 - this.coast), -1), w1)
        if (low.lengthSq() > 0.01) n1.lerp(low.normalize(), 0.86 * this.skatingLoad).normalize()
      }
      // The elbow runs on a circle about shoulder–wrist. Keep it outside
      // the tangent to the near corner of the chest without moving the grip.
      const chest = this.bones.chest
      const out = _rA.set(h === 'L' ? 0.48 : -0.48, 0, 0.88)
        .applyQuaternion(chest.getWorldQuaternion(_fq)).applyQuaternion(rootQi)
      const center = _rB.setFromMatrixPosition(chest.matrixWorld).applyMatrix4(_inv)
      const base = _rC.copy(S).sub(center).addScaledVector(w1, along).dot(out)
      const pole = _fm.crossVectors(out, w1)
      const span = hh * pole.length()
      const held = span > 1e-4
      if (held) pole.normalize()
      const limit = held ? Math.acos(Math.max(-1, Math.min(1, ((h === 'L' ? 0.98 : 0.55) - base) / span))) : Math.PI
      const about = (v: THREE.Vector3): number => Math.atan2(_rB.crossVectors(pole, v).dot(w1), pole.dot(v))
      const prev = this.lastPlane[h]
      prev.addScaledVector(w1, -prev.dot(w1))
      if (prev.lengthSq() > 1e-6) {
        prev.normalize()
        // (elbowWay.ts: the short way may lead through his chest)
        const turn = held ? elbowTurn(about(prev), about(n1), limit) : Math.atan2(_rB.crossVectors(prev, n1).dot(w1), prev.dot(n1))
        const cap = 6 * this.frameDt
        n1.copy(prev).applyAxisAngle(w1, Math.max(-cap, Math.min(cap, turn * (1 - Math.exp(-this.frameDt / 0.065)))))
      }
      if (held) {
        const angle = about(n1)
        if (Math.abs(angle) > limit) n1.copy(pole).applyAxisAngle(w1, Math.sign(angle) * limit)
      }
      // Share extreme wrist bend with the elbow. Rotating its plane about
      // shoulder-to-wrist keeps both segment lengths and the palm target.
      if (h === 'R' && hh > 0.01 && this.skatingLoad > 0) {
        const hand = _rA.set(0, -1, 0).applyQuaternion(_rHq)
        const axis = _rB.crossVectors(w1, hand)
        const flex = ((d1 - along) * w1.dot(hand) + hh * n1.dot(axis)) / b
        if (flex < 0.32) n1.addScaledVector(axis, (0.32 - flex) * this.skatingLoad * 1.6).normalize()
      }
      prev.copy(n1)
    }
    // (the elbow on the clip's own side of that line: E = S + w·along − (n × w)·h)
    const E1 = _fE1.copy(S).addScaledVector(w1, along).addScaledVector(_fm.crossVectors(n1, w1), -hh)
    if (h === 'R' && hh > 0.05) {
      // The last word on the top arm: if the forearm is in his trunk, the elbow swings out round the shoulder-wrist line
      // until it is not. The hand, and with it the stick, stays where it is.
      const chest = this.bones.chest
      const toChest = _cM.copy(chest.matrixWorld).invert().multiply(this.root.matrixWorld)
      const W = _cF.copy(S).addScaledVector(w1, d1)
      const at = (turn: number): THREE.Vector3 => _cE.copy(S).addScaledVector(w1, along).addScaledVector(_cS.crossVectors(n1, w1).applyAxisAngle(w1, turn), -hh)
      const clears = (turn: number): boolean => {
        at(turn)
        for (let i = 0; i <= 6; i++) {
          const q = _cS.copy(_cE).lerp(W, i / 8).applyMatrix4(toChest)
          if (q.y > -1 && (q.x / 0.7) ** 2 + (q.z / 0.5) ** 2 < 1) return false
        }
        return true
      }
      let want = 0
      if (!clears(0)) {
        // the way that takes the elbow outward, from the chest's own side
        const side = _rA.set(-1, 0, 0).applyQuaternion(chest.getWorldQuaternion(_fq)).applyQuaternion(rootQi)
        const way = side.dot(at(0.2)) >= side.dot(at(-0.2)) ? 1 : -1
        want = way * 1.3
        for (let a = 0.1; a <= 1.3; a += 0.1) if (clears(way * a)) { want = way * a; break }
      }
      this.elbowOut += (want - this.elbowOut) * (1 - Math.exp(-this.frameDt / 0.04))
      if (Math.abs(this.elbowOut) > 1e-3) {
        n1.applyAxisAngle(w1, this.elbowOut)
        E1.copy(at(0))
      }
    }
    _fW1.copy(S).addScaledVector(w1, d1)
    const u1 = _fu1.copy(E1).sub(S).normalize()
    const f1 = _ff1.copy(_fW1).sub(E1).normalize()
    // each bone: its frame (along the bone, the plane's normal) carried from the clip's to the new one
    const carry = (x0: THREE.Vector3, x1: THREE.Vector3, W: THREE.Quaternion): THREE.Quaternion => {
      const y0 = _fy.copy(n).addScaledVector(x0, -n.dot(x0)).normalize()
      _fq0.setFromRotationMatrix(_fM.makeBasis(x0, y0, _fz.crossVectors(x0, y0)))
      const y1 = _fy.copy(n1).addScaledVector(x1, -n1.dot(x1)).normalize()
      _fq.setFromRotationMatrix(_fM.makeBasis(x1, y1, _fz.crossVectors(x1, y1)))
      return W.premultiply(_fq.multiply(_fq0.invert()))
    }
    carry(u0, u1, Wu)
    carry(f0, f1, Wf)
    upper.quaternion.copy(_fq.copy(rootQi).multiply(upper.parent!.getWorldQuaternion(_fq0)).invert().multiply(Wu))
    fore.quaternion.copy(_fq.copy(Wu).invert().multiply(Wf))
    upper.updateMatrixWorld(true)
    return Wf
  }

  /** The chest's turn off the root this frame (rad): the elbows hang out and down from the CHEST, not the root. */
  private chestYaw = 0
  /** Each glove's turn round the shaft and its elbow's swing last frame (holdArm eases from them). */
  private readonly holdWas: Record<'L' | 'R', { d: number; psi: number } | null> = { L: null, R: null }
  /** Wall seconds this frame covers (the eases in the hold). */
  private frameDt = 1 / 60
  private eased = false
  private readonly twistWas = { L: 0, R: 0 }
  /** Each wrist's local turn last frame (w = 2: none yet). */
  private readonly handWas = { L: new THREE.Quaternion(0, 0, 0, 2), R: new THREE.Quaternion(0, 0, 0, 2) }
  /** The top hand's seat last frame, from his hip in the chest's frame (eased; null = take the next one at once). */
  private seatRel: V3 | null = null
  /** The seat as it was last weighed (from his hip), where the blade was then, and how many frames ago. */
  private weighed: { rel: V3; heel: V3; age: number } | null = null
  /** Weigh the hold one frame in so many (`holdEvery`, lessWork.ts); 1 = every frame. */
  seatEvery = 1

  /** Where an elbow is drawn toward: out to its side and down, a little forward, in the chest's frame. */
  private elbowPole(sh: V3, side: number): V3 {
    const o = turnY({ x: side * 1.5, y: -1.3, z: 0.2 }, ZERO3, this.chestYaw)
    return { x: sh.x + o.x, y: sh.y + o.y, z: sh.z + o.z }
  }

  /**
   * Where the top hand holds the knob: the point `Lt` from the blade's heel
   * nearest its spot `A`, weighed over a fan of lies and turns round the blade
   * (blended, so it never jumps): both arms reach their grips with the elbow
   * bent, and neither hand is inside his trunk.
   */
  private seatTop(heel: V3, A: V3, shT: V3, shLow: V3, hipC: V3, Lt: number, gap: number, hold: ((P: V3) => number) | null): V3 {
    // (shoulder to the palm's grip point: the glove reaches past the wrist)
    const arm = this.armReach
    const chest = { x: (shT.x + shLow.x) / 2, y: (shT.y + shLow.y) / 2, z: (shT.z + shLow.z) / 2 }
    const dA = sub3(A, heel)
    const a0 = Math.atan2(dA.x, dA.z)
    const at = (da: number, lie: number): V3 => {
      const c = Math.cos(lie) * Lt
      return { x: heel.x + c * Math.sin(a0 + da), y: heel.y + Math.sin(lie) * Lt, z: heel.z + c * Math.cos(a0 + da) }
    }
    const sq = (x: number): number => x * x
    // The shaft keeps clear of his thighs (clip-through meter, 2026-12-05: in plain skating the stick
    // was inside a thigh in a third of all frames; the seat only kept the two HANDS off his trunk).
    const legs: Array<[V3, V3]> = []
    if (!this.goalie) {
      _inv.copy(this.root.matrixWorld).invert()
      for (const L of ['L', 'R'] as const) {
        // (a thigh in a skating crouch, FIXED off the hip joint: following the striding knee made the
        // whole stick breathe in and out with every stride - the owner saw it as twitching)
        const th = this.bones[`thigh_${L}`]
        th.updateWorldMatrix(true, false)
        const h = toV3(_v.setFromMatrixPosition(th.matrixWorld).applyMatrix4(_inv))
        legs.push([h, { x: h.x + (L === 'L' ? 0.1 : -0.1), y: h.y - 1.25, z: h.z + 0.9 }])
      }
    }
    const legCost = (P: V3, Q: V3): number => {
      let c = 0
      for (let k = 1; k <= 5; k++) {
        // along the shaft from the low hand toward the blade (the part that crosses his legs)
        const X = add3(heel, scale3(sub3(P, heel), 0.2 + 0.12 * k))
        for (const [h, kn] of legs) c += sq(Math.max(0, SEAT.leg - segDist(X, h, kn)))
      }
      // ... and the low hand itself (its forearm came through the lead thigh in a skating crouch)
      for (const [h, kn] of legs) c += 2 * sq(Math.max(0, SEAT.leg + 0.15 - segDist(Q, h, kn)))
      return c
    }
    // (near last frame's seat is a little cheaper: two near-equal seats traded places and the stick shook)
    const last = this.seatRel ? add3(hipC, this.seatRel) : null
    let best = Infinity, first = 0
    const Q = { x: 0, y: 0, z: 0 }
    for (let j = 0; j < SEAT.turns; j++) {
      const da = ((j / (SEAT.turns - 1)) * 2 - 1) * SEAT.turn
      for (let i = 0; i < SEAT.lies; i++) {
        const lie = SEAT.lieMin + ((SEAT.lieMax - SEAT.lieMin) * i) / (SEAT.lies - 1)
        const P = at(da, lie)
        const dT = len3(sub3(P, shT))
        // the low hand may close up toward the top one to reach (never nearer than HAND_GAP_MIN)
        Q.x = P.x; Q.y = P.y; Q.z = P.z
        let low = Infinity
        for (let g = 0; g < 3; g++) {
          const gg = HAND_GAP_MIN + ((gap - HAND_GAP_MIN) * g) / 2
          const s = (Lt - gg) / Lt
          const qx = heel.x + (P.x - heel.x) * s, qy = heel.y + (P.y - heel.y) * s, qz = heel.z + (P.z - heel.z) * s
          const ex = qx - shLow.x, ey = qy - shLow.y, ez = qz - shLow.z
          const dq = Math.sqrt(ex * ex + ey * ey + ez * ez)
          const cq = SEAT.reachW * (sq(Math.max(0, dq - SEAT.far * arm)) + 0.4 * sq(Math.max(0, SEAT.near * arm - dq))) + SEAT.gapW * sq(gap - gg)
          if (cq < low) { low = cq; Q.x = qx; Q.y = qy; Q.z = qz }
        }
        const c =
          sq(len3(sub3(P, A))) +
          SEAT.reachW * (sq(Math.max(0, dT - SEAT.far * arm)) + sq(Math.max(0, SEAT.near * arm - dT))) +
          low +
          SEAT.bodyW * (sq(Math.max(0, SEAT.body - segDist(P, hipC, chest))) + sq(Math.max(0, SEAT.body - 0.15 - segDist(Q, hipC, chest)))) +
          SEAT.lieW * sq(lie - SEAT.lie) +
          (LEG_COST ? SEAT.legW * legCost(P, Q) : 0) +
          (last ? SEAT.stayW * sq(len3(sub3(P, last))) : 0)
        const n = j * SEAT.lies + i
        _sc[n] = c
        if (c < best) { best = c; first = n }
      }
    }
    if (hold) {
      // What the glove's own hold costs is never under nothing, and it is the dear part to work out: weighed first for the
      // seat that is best without it, then only for those that could still count in the blend below.
      const seat = (n: number): number => (_sc[n]! += SEAT.holdW * hold(at(((Math.floor(n / SEAT.lies) / (SEAT.turns - 1)) * 2 - 1) * SEAT.turn, SEAT.lieMin + ((SEAT.lieMax - SEAT.lieMin) * (n % SEAT.lies)) / (SEAT.lies - 1))))
      best = seat(first)
      for (let n = 0; n < _sc.length; n++) {
        if (n === first) continue
        if (_sc[n]! > best + SEAT.soft * NO_WEIGHT) _sc[n] = Infinity
        else best = Math.min(best, seat(n))
      }
    }
    let ws = 0
    let das = 0
    let ls = 0
    for (let j = 0; j < SEAT.turns; j++) {
      for (let i = 0; i < SEAT.lies; i++) {
        const w = Math.exp((best - _sc[j * SEAT.lies + i]!) / SEAT.soft)
        ws += w
        das += w * ((j / (SEAT.turns - 1)) * 2 - 1) * SEAT.turn
        ls += w * (SEAT.lieMin + ((SEAT.lieMax - SEAT.lieMin) * i) / (SEAT.lies - 1))
      }
    }
    return at(das / ws, ls / ws)
  }

  /**
   * One arm onto its grip point. A body with glove data closes the glove round
   * the shaft in the overhand hold, by `k` (0 = that hand has let go of the
   * stick); a body without aims its wrist line at the grip.
   */
  private gripArm(sh: V3, target: V3, h: 'L' | 'R', k: number): void {
    const B = this.bones
    const upper = B[`upperarm_${h}`]
    const fore = B[`forearm_${h}`]
    const hand = B[`hand_${h}`]
    const side = h === 'L' ? 1 : -1
    if (this.goalie || !this.stick || !this.gripAxis[h] || k <= 0.001) return this.placeArm(sh, target, upper, fore, side)
    if (k >= 0.999) return this.holdArm(sh, target, upper, fore, hand, h)
    this.placeArm(sh, target, upper, fore, side)
    const qu = upper.quaternion.clone()
    const qf = fore.quaternion.clone()
    this.holdArm(sh, target, upper, fore, hand, h)
    upper.quaternion.copy(qu.slerp(upper.quaternion, k))
    fore.quaternion.copy(qf.slerp(fore.quaternion, k))
    hand.quaternion.copy(_hq.identity().slerp(hand.quaternion, k))
    upper.updateMatrixWorld(true)
  }

  /**
   * The overhand hold: the hold the baked clips are solved with
   * (posekit._grip_arm), so a live arm and a clip arm put the same glove on the
   * shaft the same way. The glove's grip line lies along the shaft, knob end to
   * knob end, and its palm sits HOLD.round from the shaft's top edge toward the
   * forehand face. It may turn HOLD.give either side of that to spare the wrist
   * (weighed over a few turns and blended, so the choice never jumps between
   * frames). Half the forearm's twist is carried by the forearm (the cuff is not
   * wrung), and a wrist past its limit leaves the glove a little across the
   * shaft with the palm still on the grip point.
   */
  private holdArm(sh: V3, target: V3, upper: THREE.Bone, fore: THREE.Bone, hand: THREE.Bone, h: 'L' | 'R'): void {
    const palm = this.gripPalm[h]
    const side = h === 'L' ? 1 : -1
    const pole0 = this.elbowPole(sh, side)
    const R0 = this.holdFrame(h, _hr)
    const sy = _h2.set(0, 1, 0).applyQuaternion(this.bones.stick.quaternion)
    const T = _h7.set(target.x, target.y, target.z)
    // the elbow may swing about the shoulder → grip line (posekit's swivel): a
    // fixed elbow left the top wrist wringing itself to keep the hold
    const ax = _h8.set(T.x - sh.x, T.y - sh.y, T.z - sh.z)
    if (ax.lengthSq() > 1e-6) ax.normalize()
    else ax.set(0, -1, 0)
    const poleAt = (psi: number): V3 => {
      if (Math.abs(psi) < 1e-6) return pole0
      _h9.set(pole0.x - sh.x, pole0.y - sh.y, pole0.z - sh.z).applyQuaternion(_hq.setFromAxisAngle(ax, psi))
      return { x: sh.x + _h9.x, y: sh.y + _h9.y, z: sh.z + _h9.z }
    }

    const was = this.holdWas[h]
    let best = Infinity
    for (let i = 0; i < HOLD_TURNS; i++) gloveAt(_hg, i * GLOVE, R0, ((i / (HOLD_TURNS - 1)) * 2 - 1) * HOLD.give, sy, palm, T)
    for (let j = 0; j < HOLD_SWIVELS; j++) {
      const psi = ((j / (HOLD_SWIVELS - 1)) * 2 - 1) * HOLD.swivel
      const pl = poleAt(psi)
      for (let i = 0; i < HOLD_TURNS; i++) {
        const dd = ((i / (HOLD_TURNS - 1)) * 2 - 1) * HOLD.give
        // (a turn near last frame's is a little cheaper: two near-equal holds traded places frame to frame and the wrist shook)
        const c = (_hc[j * HOLD_TURNS + i] = holdCost(_hg, i * GLOVE, dd, sh, pl, this.dims.upperArm, this.dims.forearm, HOLD) + Math.abs(psi) * HOLD.swivelW + (was ? (Math.abs(dd - was.d) + Math.abs(psi - was.psi)) * HOLD.stayW : 0))
        if (c < best) best = c
      }
    }
    let ws = 0
    let ds = 0
    let ps = 0
    for (let j = 0; j < HOLD_SWIVELS; j++) {
      for (let i = 0; i < HOLD_TURNS; i++) {
        const w = Math.exp((best - _hc[j * HOLD_TURNS + i]) / HOLD.soft)
        ws += w
        ds += w * ((i / (HOLD_TURNS - 1)) * 2 - 1) * HOLD.give
        ps += w * ((j / (HOLD_SWIVELS - 1)) * 2 - 1) * HOLD.swivel
      }
    }
    // ... and the turn taken eases toward the weighed one over time
    let dNow = ds / ws
    let pNow = ps / ws
    if (was) {
      const k = 1 - Math.exp(-this.frameDt / HOLD.tau)
      dNow = was.d + (dNow - was.d) * k
      pNow = was.psi + (pNow - was.psi) * k
      was.d = dNow
      was.psi = pNow
    } else if (this.eased) this.holdWas[h] = { d: dNow, psi: pNow }
    const pole = poleAt(pNow)
    this.holdAt(dNow, sh, pole, upper, fore, R0, sy, T, palm)

    this.holdOver[h] = Math.max(0, holdBend - HOLD.wristBend) + Math.max(0, Math.abs(holdTwist) - HOLD.wristTwist)
    // the wrist's limits, and the forearm's share of the twist
    const swing = _hs
    if (holdBend > HOLD.wristBend) {
      const s = Math.sin(HOLD.wristBend / 2) / Math.sin(holdBend / 2)
      swing.set(swing.x * s, swing.y * s, swing.z * s, Math.cos(HOLD.wristBend / 2))
    }
    // (a twist near the half turn reads either way round: it keeps last frame's
    // side, or the cuff flipped from one limit to the other in a frame)
    let tw = holdTwist
    const tWas = this.twistWas[h]
    if (Math.abs(tw) > 2 && tWas * tw < 0) tw -= Math.sign(tw) * 2 * Math.PI
    const twist = Math.max(-HOLD.wristTwist, Math.min(HOLD.wristTwist, tw))
    this.twistWas[h] = twist
    const roll = twist * HOLD.forearmShare
    const local = _hl.setFromAxisAngle(UP, -roll).multiply(swing).multiply(_hq.setFromAxisAngle(UP, twist))
    const rootQi = this.root.getWorldQuaternion(_hi).invert()
    for (let it = 0; ; it++) {
      fore.quaternion.multiply(_hq.setFromAxisAngle(UP, roll))
      hand.quaternion.copy(local)
      upper.updateMatrixWorld(true)
      if (it >= 3) break
      // a limited wrist left the palm off the grip point: walk the wrist back
      const Hq = _hf.copy(rootQi).multiply(hand.getWorldQuaternion(_hq))
      const next = _h9.copy(palm).applyQuaternion(Hq).negate().add(T)
      if (next.distanceToSquared(_hW) < 1e-6) break
      _hW.copy(next)
      const { elbow, hand: wrist } = solveTwoBone(sh, toV3(_hW), this.dims.upperArm, this.dims.forearm, pole)
      this.aimArm(upper, fore, sh, elbow, wrist, pole)
    }
    // the wrist's own turn follows over a few frames: what is left of a
    // one-frame jump in the solve reads as a twitch of the glove
    const hw = this.handWas[h]
    if (this.eased && hw.w <= 1 && hw.angleTo(hand.quaternion) < 1.2) hand.quaternion.copy(hw.slerp(hand.quaternion, 1 - Math.exp(-this.frameDt / HOLD.wristTau)))
    else hw.copy(hand.quaternion)
  }

  /** Hand `h`'s rotation (root frame) at its set place round the shaft, wherever the stick bone now points. */
  private holdFrame(h: 'L' | 'R', out: THREE.Quaternion): THREE.Quaternion {
    const a = this.gripAxis[h]!
    // the hand's frame: its grip line, and the palm's normal square to it (at rest the palms face the thighs)
    const nx = h === 'L' ? -1 : 1
    const nh = _h0.set(nx, 0, 0).addScaledVector(a, -nx * a.x).normalize()
    const lz = _h1.crossVectors(a, nh)
    // the stick's frame: up the shaft, its top edge (the blade's side), the forehand face
    const sq = this.bones.stick.quaternion
    const phi = this.stick!.phi
    const sy = _h2.set(0, 1, 0).applyQuaternion(sq)
    const sx = _h3.set(Math.cos(phi), 0, Math.sin(phi)).applyQuaternion(sq)
    // The hands sit on the shaft's TOP, straight up off it, however the blade is
    // rolled (posekit's carry lays the blade straight out from the top hand, so
    // there the two agree; the live carry turns the blade ~45 deg across and the
    // top wrist was asked 1.5 rad past its limit to follow it). A shaft held
    // near upright has no top: the blade's side takes over.
    const flat = Math.sqrt(Math.max(0, 1 - sy.y * sy.y))
    const k = Math.min(1, flat / 0.5)
    if (k > 0) {
      sx.multiplyScalar(1 - k).addScaledVector(UP, k / flat).addScaledVector(sy, (-k * sy.y) / flat)
      if (sx.lengthSq() < 1e-6) sx.set(Math.cos(phi), 0, Math.sin(phi)).applyQuaternion(sq)
      sx.normalize()
    }
    const sz = _h4.crossVectors(sx, sy)
    const r = HOLD.round[h]
    const n = _h5.copy(sx).multiplyScalar(-Math.cos(r)).addScaledVector(sz, -Math.sin(r))
    return out.setFromRotationMatrix(_hm.makeBasis(sy, n, _h6.crossVectors(sy, n)).multiply(_hn.makeBasis(a, nh, lz).transpose()))
  }

  /**
   * One turn of the hold: the glove `d` round the shaft from its set place. Aims
   * the arm there, leaves the wrist point and the wrist's swing in the hold
   * temps (bend and twist in holdBend / holdTwist) and returns what it costs.
   */
  private holdAt(d: number, sh: V3, pole: V3, upper: THREE.Bone, fore: THREE.Bone, R0: THREE.Quaternion, sy: THREE.Vector3, T: THREE.Vector3, palm: THREE.Vector3): number {
    const Rh = _hR.setFromAxisAngle(sy, d).multiply(R0)
    const W = _hW.copy(palm).applyQuaternion(Rh).negate().add(T)
    const { elbow, hand: wrist } = solveTwoBone(sh, toV3(W), this.dims.upperArm, this.dims.forearm, pole)
    // wrist = swing · twist about the forearm's own line
    const q = _hf.copy(this.aimArm(upper, fore, sh, elbow, wrist, pole)).invert().multiply(Rh)
    const tl = Math.hypot(q.y, q.w)
    if (tl > 1e-9) _ht.set(0, q.y / tl, 0, q.w / tl)
    else _ht.identity()
    _hs.copy(q).multiply(_hq.copy(_ht).invert())
    if (_hs.w < 0) _hs.set(-_hs.x, -_hs.y, -_hs.z, -_hs.w)
    holdBend = 2 * Math.acos(Math.min(1, _hs.w))
    const t = 2 * Math.atan2(_ht.y, _ht.w)
    holdTwist = Math.atan2(Math.sin(t), Math.cos(t))
    const miss = Math.hypot(wrist.x - W.x, wrist.y - W.y, wrist.z - W.z)
    // An arm folded shut (the wrist in under the shoulder) throws its elbow a
    // foot for an inch of the wrist: the elbows jumped 7.7 times a skater-second
    // (arm-probe). The wrist keeps a bent arm's length from the shoulder.
    const fold = Math.max(0, HOLD.minReach * (this.dims.upperArm + this.dims.forearm) - Math.hypot(W.x - sh.x, W.y - sh.y, W.z - sh.z))
    return (
      fold * HOLD.foldW +
      miss * 8 + holdBend + Math.abs(holdTwist) * 0.35 + Math.abs(d) * HOLD.faceW +
      Math.max(0, holdBend - HOLD.wristBend) * 3 + Math.max(0, Math.abs(holdTwist) - HOLD.wristTwist) * 3
    )
  }

  /** Two-bone IK → bone-local rotations (bones keep their fixed lengths). */
  private placeArm(sh: V3, target: V3, upper: THREE.Bone, fore: THREE.Bone, side: 1 | -1): void {
    // elbows out and down, not tucked back: the arms reach forward to the stick
    const pole = { x: sh.x + side * 1.5, y: sh.y - 1.3, z: sh.z + 0.2 }
    // The solve aims the forearm's LINE at the grip, but an owner glove's palm
    // sits off that line (in front of the wrist, ~0.2 ft): the palm hung off the
    // shaft (rubric line 14, "hands on the stick"). So: solve, swing the arm
    // about the shoulder until the palm itself points at the grip (the bend is
    // kept), and re-solve for what is left of the reach (a few fixed-point steps).
    const palm = this.gripPalm[side > 0 ? 'L' : 'R']
    const handB = side > 0 ? this.bones.hand_L : this.bones.hand_R
    const T = new THREE.Vector3(target.x, target.y, target.z)
    let tgt: V3 = target
    for (let it = 0; it < 3; it++) {
      const { elbow, hand } = solveTwoBone(sh, tgt, this.dims.upperArm, this.dims.forearm + this.palmExt, pole)
      this.aimArm(upper, fore, sh, elbow, hand, pole)
      if (palm.lengthSq() < 1e-6) return
      this.root.updateMatrixWorld(true)
      const rootQi = this.root.getWorldQuaternion(new THREE.Quaternion()).invert()
      const S = new THREE.Vector3(sh.x, sh.y, sh.z)
      const a = handB.localToWorld(palm.clone()).applyMatrix4(_inv).sub(S)
      const b = T.clone().sub(S)
      if (a.lengthSq() < 1e-6 || b.lengthSq() < 1e-6) return
      const q = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize())
      const upQ = upper.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQi)
      const parentQ = upper.parent!.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQi)
      upper.quaternion.copy(parentQ.invert().multiply(q.multiply(upQ)))
      upper.updateMatrixWorld(true)
      // what is left is reach along the shoulder → grip line
      const short = b.length() - a.length()
      if (Math.abs(short) < 0.015) return
      const u = b.normalize()
      tgt = { x: tgt.x + u.x * short, y: tgt.y + u.y * short, z: tgt.z + u.z * short }
    }
  }

  /**
   * Upper arm + forearm as a HINGE (posekit.arm_frames, same maths): each
   * bone's −Y runs along it, the elbow bends about their shared local X and the
   * forearm swings toward local +Z — where the elbow crease faces at rest. A
   * shortest-arc aim gives the upper arm an arbitrary twist, so the skinned
   * elbow bent sideways or backwards. Returns the forearm's rotation in the
   * root's frame (a shared temp: read it before the next call).
   */
  private aimArm(upper: THREE.Bone, fore: THREE.Bone, sh: V3, elbow: V3, hand: V3, pole: V3, prefZ?: V3): THREE.Quaternion {
    let ux = elbow.x - sh.x, uy = elbow.y - sh.y, uz = elbow.z - sh.z, l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1
    ux /= l; uy /= l; uz /= l
    let fx = hand.x - elbow.x, fy = hand.y - elbow.y, fz = hand.z - elbow.z
    l = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1
    fx /= l; fy /= l; fz /= l
    // the bend direction: the forearm's swing off the upper arm, with a small
    // steady share of the pole's side (or the arm's current crease) so a nearly
    // straight arm never flips its twist from one frame to the next
    const vx = pole.x - sh.x, vy = pole.y - sh.y, vz = pole.z - sh.z
    let k = vx * ux + vy * uy + vz * uz
    let ax = ux * k - vx, ay = uy * k - vy, az = uz * k - vz
    l = Math.sqrt(ax * ax + ay * ay + az * az)
    if (prefZ && l < 0.2) {
      k = prefZ.x * ux + prefZ.y * uy + prefZ.z * uz
      ax = prefZ.x - ux * k; ay = prefZ.y - uy * k; az = prefZ.z - uz * k
      l = Math.sqrt(ax * ax + ay * ay + az * az)
    }
    if (l < 1e-6) {
      ax = -ux * uz; ay = -uy * uz; az = 1 - uz * uz
      l = Math.sqrt(ax * ax + ay * ay + az * az)
    }
    k = fx * ux + fy * uy + fz * uz
    const steady = 0.08 / (l || 1)
    let zx = fx - ux * k + ax * steady, zy = fy - uy * k + ay * steady, zz = fz - uz * k + az * steady
    l = Math.sqrt(zx * zx + zy * zy + zz * zz)
    if (l < 1e-6) { zx = ax; zy = ay; zz = az; l = Math.sqrt(zx * zx + zy * zy + zz * zz) || 1 }
    zx /= l; zy /= l; zz /= l
    // x = -u × z, and the forearm's own z = x × -f
    let xx = uz * zy - uy * zz, xy = ux * zz - uz * zx, xz = uy * zx - ux * zy
    l = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1
    xx /= l; xy /= l; xz /= l
    let wx = xz * fy - xy * fz, wy = xx * fz - xz * fx, wz = xy * fx - xx * fy
    l = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1
    wx /= l; wy /= l; wz /= l
    const Wf = _q1.setFromRotationMatrix(_m.set(xx, -fx, wx, 0, xy, -fy, wy, 0, xz, -fz, wz, 0, 0, 0, 0, 1))
    const Wu = _q0.setFromRotationMatrix(_m.set(xx, -ux, zx, 0, xy, -uy, zy, 0, xz, -uz, zz, 0, 0, 0, 0, 1))
    // shoulder orientation in root space
    const rootQ = this.root.getWorldQuaternion(_q2).invert()
    const parentRoot = rootQ.multiply(upper.parent!.getWorldQuaternion(_q3))
    upper.quaternion.copy(parentRoot.invert().multiply(Wu))
    fore.quaternion.copy(Wu.invert().multiply(Wf))
    upper.updateMatrixWorld(true)
    return Wf
  }
}

/**
 * rideGrips: the knob's length past the top palm on the drawn stick (ft), the
 * ice the blade's heel rests on (ft), how far the top hand may give toward /
 * away from the blade to put it on the puck (ft), the share of a wrist's bend
 * past its limit that is kept, the shares of a full arm between which the low
 * hand's reach saturates, and how far it may slide DOWN the shaft to reach (ft).
 */
export const RIDE = {
  minSpanFt: 1.15,
  knobFt: 0.2, iceFt: 0.02, giveIn: 0.5, giveOut: 0.65, wristSoft: 0.35, reach: [0.86, 0.955], lowDown: 0.35,
  /** the share of the chest's pitch off the clip's own that the hold does NOT follow */
  leanKeep: 0.85,
  /** the share of a give toward himself that the top hand takes as a lift */
  liftShare: 0.75,
  /** the most the stick turns about the top hand to put its blade on bare ice / on a puck (rad) */
  turnIce: 0.3, turnPuck: 0.75,
  /** the hold's clearance of the thighs: a thigh's and a glove's / the shaft's radius (ft), the soft start and the cap of the push (ft), its ease (s) */
  thighFt: 0.3, gloveFt: 0.3, shaftFt: 0.08, clearSoft: 0.12, clearMax: 0.9, clearTau: 0.1,
  /** how fast a thigh's remembered lift follows it up, and fades when it comes down (s) */
  thighUp: 0.04, thighDown: 1.0,
} as const
/** How far the stick turns about the top glove to stay in the low arm's reach (rad), and how far it slides along itself after that (ft). */
const CARRY = { turn: 0.55, back: 0.35 } as const
/** How much of his shoulders' own swing the stick is carried along with, and how far to its own side of his chest the top wrist stays (ft). */
const CARRIED = { share: 0.5, ownSide: 0.4 } as const
/**
 * The top wrist stays `ft` from its own shoulder (an elbow at about 105 degrees), coming in over `soft`; what is missing goes forward and `down`
 * (its share). The hold is placed from his hips and then pushed clear of his chest: bent over his stride that left the glove right under his
 * shoulder, the arm folded past 110 degrees in four fifths of that time, and the elbow had nowhere to go but up beside his chin.
 */
const HANGS = { ft: 1.1, soft: 0.1, down: 0.5, most: 1, lowArm: 0.96 } as const
/**
 * Playing the carrier's puck (pressStick.ts). How far across him / out to his forehand the shaft turns from the top glove (rad); where
 * that glove is: outside his own hip, the only place its wrist can follow from; `spare`: what his low
 * arm may give beyond its usual bend (ft); from which fold of the wrist the stick starts to come back, and where it is all the way back (rad); how
 * far the one hand goes out in a poke, and how far under his hips it is (ft).
 */
const PRESS_HOLD = { across: 0.2, out: 1.35, x: -1.9, z: 0.55, spare: 0.1, folds: [0.9, 1.5], jab: 0.9, jabDown: 0.65 } as const
const RIDE_BONES = ['upperarm_R', 'forearm_R', 'hand_R', 'upperarm_L', 'forearm_L', 'hand_L'] as const
const _rPre = RIDE_BONES.map(() => new THREE.Quaternion())
const _rQi = new THREE.Quaternion()
const _rHq = new THREE.Quaternion()
const _rSq = new THREE.Quaternion()
const _rLq = new THREE.Quaternion()
const _rDq = new THREE.Quaternion()
const _rQ0 = new THREE.Quaternion()
const _rHp = new THREE.Vector3()
const _rHeel = new THREE.Vector3()
const _rDir = new THREE.Vector3()
const _rG = new THREE.Vector3()
const _rGs = new THREE.Vector3()
const _rGm = new THREE.Vector3()
const _rT = new THREE.Vector3()
const _rUp = new THREE.Vector3()
const _rMove = new THREE.Vector3()
const _rVh = new THREE.Vector3()
const _rTgt = new THREE.Vector3()
const _rP = new THREE.Vector3()
const _rA = new THREE.Vector3()
const _rB = new THREE.Vector3()
const _rW = new THREE.Vector3()
const _rS = new THREE.Vector3()
const _rLp = new THREE.Vector3()
const _rShift = new THREE.Vector3()
const _rPush = new THREE.Vector3()
const _rC = new THREE.Vector3()
const _rD2 = new THREE.Vector3()
const _rH2 = new THREE.Vector3()
const _rThA = { L: new THREE.Vector3(), R: new THREE.Vector3() }
const _rThB = { L: new THREE.Vector3(), R: new THREE.Vector3() }
const _fS = new THREE.Vector3()
const _fE = new THREE.Vector3()
const _fE1 = new THREE.Vector3()
const _fW0 = new THREE.Vector3()
const _fW1 = new THREE.Vector3()
const _fu0 = new THREE.Vector3()
const _fu1 = new THREE.Vector3()
const _ff0 = new THREE.Vector3()
const _ff1 = new THREE.Vector3()
const _fn = new THREE.Vector3()
const _fn1 = new THREE.Vector3()
const _fw0 = new THREE.Vector3()
const _fw1 = new THREE.Vector3()
const _fm = new THREE.Vector3()
const _fy = new THREE.Vector3()
const _fz = new THREE.Vector3()
const _fRef = new THREE.Vector3()
const _cS = new THREE.Vector3()
const _cE = new THREE.Vector3()
const _cF = new THREE.Vector3()
const _cM = new THREE.Matrix4()
const _cH = new THREE.Vector3()
const _cK = new THREE.Vector3()
const _fQu = new THREE.Quaternion()
const _fQf = new THREE.Quaternion()
const _fq = new THREE.Quaternion()
const _fq0 = new THREE.Quaternion()
const _fM = new THREE.Matrix4()
const _lwT = new THREE.Quaternion()
const _lwS = new THREE.Quaternion()

/** A wrist's bend (rad): the swing of a hand's local rotation off its forearm's own line. */
function wristBend(q: THREE.Quaternion): number {
  const tl = Math.hypot(q.y, q.w)
  if (tl < 1e-9) return Math.PI
  _lwT.set(0, q.y / tl, 0, q.w / tl)
  _lwS.copy(q).multiply(_lwT.invert())
  return 2 * Math.acos(Math.min(1, Math.abs(_lwS.w)))
}

/** How far round the shaft the palm is from facing down across it (rad). */
function palmOff(q: THREE.Quaternion, axis: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3): number {
  const n = _palmN.set(1, 0, 0).addScaledVector(axis, -axis.x).normalize().applyQuaternion(q)
  const down = _palmD.copy(dir).multiplyScalar(dir.dot(up)).sub(up)
  if (down.lengthSq() < 1e-5) return 0
  down.normalize()
  return Math.atan2(_palmT.crossVectors(n, down).dot(dir), n.dot(down))
}
const _palmN = new THREE.Vector3(), _palmD = new THREE.Vector3(), _palmT = new THREE.Vector3()

/** The palm stays within this much of facing down across the shaft (rad). */
const PALM_ROUND_MOST = 1.04
/** Keep the glove's inward normal on its side of the shaft, allowing wrist roll. */
function facePalm(q: THREE.Quaternion, axis: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3): void {
  // The two rest palms face opposite thighs and need opposite vertical polarity.
  // In both cases the hand's +X should point down across the shaft.
  const turn = palmOff(q, axis, dir, up)
  const excess = turn - THREE.MathUtils.clamp(turn, -PALM_ROUND_MOST, PALM_ROUND_MOST)
  q.premultiply(_rQ0.setFromAxisAngle(dir, excess))
}

function seatPalm(q: THREE.Quaternion, axis: THREE.Vector3, palm: THREE.Vector3, dir: THREE.Vector3, heel: THREE.Vector3, t: number, wrist: THREE.Vector3, last: THREE.Quaternion, dt: number, up: THREE.Vector3): void {
  const line = _rA.copy(axis).applyQuaternion(q)

  q.premultiply(_rQ0.setFromUnitVectors(line, dir))
  if (dt > 0) {
    // Carry the previous roll to this shaft before turning around it.
    last.premultiply(_rQ0.setFromUnitVectors(line.copy(axis).applyQuaternion(last), dir))
    last.slerp(q, Math.min(1 - Math.exp(-dt / 0.04), 7 * dt / (last.angleTo(q) || 1e-6)))
    q.copy(last)
  } else last.copy(q)
  facePalm(q, axis, dir, up)
  wrist.copy(heel).addScaledVector(dir, t).sub(_rA.copy(palm).applyQuaternion(q))
}

/**
 * Keep a hand's local rotation `q` inside the wrist's bend: past the limit
 * (the hold's, or the clip's own bend `pre` when that is already further) only
 * RIDE.wristSoft of the excess is kept (the glove then sits a little across the
 * shaft). Returns how far past the hold's limit it was asked (rad).
 */
function limitWrist(q: THREE.Quaternion, pre: THREE.Quaternion): number {
  const max = Math.max(HOLD.wristBend, wristBend(pre) + 0.05)
  const tl = Math.hypot(q.y, q.w)
  if (tl < 1e-9) return 0
  _lwT.set(0, q.y / tl, 0, q.w / tl)
  _lwS.copy(q).multiply(_rQ0.copy(_lwT).invert())
  if (_lwS.w < 0) _lwS.set(-_lwS.x, -_lwS.y, -_lwS.z, -_lwS.w)
  const bend = 2 * Math.acos(Math.min(1, _lwS.w))
  if (bend > max) {
    const nb = max + (bend - max) * RIDE.wristSoft
    const s = Math.sin(nb / 2) / Math.sin(bend / 2)
    _lwS.set(_lwS.x * s, _lwS.y * s, _lwS.z * s, Math.cos(nb / 2))
    q.copy(_lwS).multiply(_lwT)
  }
  return Math.max(0, bend - HOLD.wristBend)
}

/**
 * posekit's PALM_ROUND, PALM_GIVE, PALM_FACE_W, WRIST_BEND, WRIST_TWIST and
 * FOREARM_SHARE: one hold for the baked clips and the live arms. `soft` is how
 * sharply the cheapest turn wins the blend.
 */
const HOLD = {
  round: { L: (150 * Math.PI) / 180, R: (25 * Math.PI) / 180 },
  give: (50 * Math.PI) / 180,
  faceW: 0.5,
  wristBend: 0.95,
  wristTwist: 1.5,
  forearmShare: 0.5,
  soft: 0.15,
  /** posekit SWIVEL and its cost weight */
  swivel: 0.9,
  swivelW: 0.12,
  /** what a turn away from last frame's costs (per rad), and how fast the turn taken follows (s) */
  stayW: 0.4,
  tau: 0.07,
  wristTau: 0.035,
  /** the nearest the wrist sits to the shoulder (share of the arm's length: 0.7 = an elbow bent to about 90 deg) and what nearer costs (per ft) */
  minReach: 0.7,
  foldW: 8,
}
/**
 * seatTop: the fan it weighs (turn round the blade either side of the line to
 * the hand's spot, the shaft's lie to the ice), how near and far of a full arm
 * a grip may sit, how far the hands keep off the trunk's line (ft), and the
 * lie it leans to. `soft` is how sharply the cheapest seat wins the blend.
 */
const SEAT = {
  turns: 7, turn: 0.5, lies: 5, lieMin: (26 * Math.PI) / 180, lieMax: (60 * Math.PI) / 180,
  slideFt: 1.6, aheadFt: 2.85, near: 0.42, far: 0.86, gapW: 0.5, holdW: 1, tau: 0.09, snapFt: 2.5, againFt: 0.35, reachW: 30, body: 0.7, bodyW: 40, leg: 0.55, legW: 0, lie: (40 * Math.PI) / 180, lieW: 0.6, soft: 0.25, stayW: 1.5,
} as const
/** (Weighing a seat against his thighs is off while its weight is 0: it was worked out 35 times a man a frame for nothing.) */
const LEG_COST: boolean = (SEAT.legW as number) > 0
const _sc = new Float64Array(SEAT.turns * SEAT.lies)
/** So many times the softness dearer than the best, a seat weighs under a millionth of it in the blend. */
const NO_WEIGHT = 14
/** The hands on the shaft: how far apart the low hand wants to sit from the top one, and the least it may (ft). */
/** The carrier's blade works this far (ft) either side of the puck with his stride. */
const CARRY_WEAVE_FT = 0.3
/** The most a stickhandle turns the stick about the top hand off its smoothed hold (rad). */
/** Hands and sticks stay this far inside the boards (ft). */
const BOARDS_CLEAR_FT = 0.12
const HANDLE_YAW = 1.1
const _rWr = new THREE.Vector3()
/** Bringing the top glove in for the bottom arm: how much of that arm it may ask for, how near his own chest's middle it comes (ft), how often it is tried. */
/** Shoulders turned to his backhand side take this much of their turn to the shaft (all of it to the other side). */
const SHAFT_AWAY = 0.3
const HANDLE_REACH = { arm: 0.93, clear: 1.3, tries: 5 } as const
const _hFlat = new THREE.Vector3(), _hLow = new THREE.Vector3(), _hP = new THREE.Vector3(), _hD = new THREE.Vector3()
/**
 * The top hand for it (ft, his own frame): `high` off the ice, `side` how far
 * beside the puck it wants to be, `z` as far back and forward as it goes, and off his chest: `clear`..`out` to his far side, `front` before it.
 * `over`: his chest this far off to one side of his skates (none..all) and it is the plain carry again.
 */
const HANDLE_HAND = { over: [1.4, 2.2], high: 2.8, side: 2.95, z: [-0.2, 0.9], out: 1.7, clear: 1.4, front: 0.52 } as const
/** How far (ft) a clip's baked palm may sit off the shaft before the live hold takes the arm over (none → all). */
const LOCK_MISS_FT = [0.12, 0.7] as const
export const HAND_GAP = 1.4
export const HAND_GAP_MIN = 0.9
/** How far the chest may turn off the root before the stick turns with it (rad). */
/** How far (rad) past its rest the free arm may swing out to clear the trunk: more reads as an arm held out stiff. */
const FREE_ARM_OUT = 0.2
const TORSO_FRAME_FREE = 0.2
const ZERO3: V3 = { x: 0, y: 0, z: 0 }
/** Turn a vector about the vertical in place (+ = to his left). */
function turnV(v: THREE.Vector3, a: number): THREE.Vector3 {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return v.set(v.x * c + v.z * s, v.y, v.z * c - v.x * s)
}

/** `v` turned `a` about the vertical through `c`. */
function turnY(v: V3, c: V3, a: number): V3 {
  if (a === 0) return v
  const dx = v.x - c.x
  const dz = v.z - c.z
  const cs = Math.cos(a)
  const sn = Math.sin(a)
  return { x: c.x + dx * cs + dz * sn, y: v.y, z: c.z - dx * sn + dz * cs }
}
/** Distance from `p` to the segment a → b. */
function segDist(p: V3, a: V3, b: V3): number {
  const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z, px = p.x - a.x, py = p.y - a.y, pz = p.z - a.z
  const t = Math.max(0, Math.min(1, (px * x + py * y + pz * z) / (x * x + y * y + z * z || 1)))
  const dx = px - x * t, dy = py - y * t, dz = pz - z * t
  return Math.sqrt(dx * dx + dy * dy + dz * dz)
}
const HOLD_TURNS = 5
const HOLD_SWIVELS = 5
const _hc = new Float64Array(HOLD_TURNS * HOLD_SWIVELS)
const _hg = new Float64Array(HOLD_TURNS * GLOVE)
const _h8 = new THREE.Vector3()
let holdBend = 0
let holdTwist = 0
const _h0 = new THREE.Vector3()
const _h1 = new THREE.Vector3()
const _h2 = new THREE.Vector3()
const _h3 = new THREE.Vector3()
const _h4 = new THREE.Vector3()
const _h5 = new THREE.Vector3()
const _h6 = new THREE.Vector3()
const _h7 = new THREE.Vector3()
const _h9 = new THREE.Vector3()
const _hW = new THREE.Vector3()
const _hm = new THREE.Matrix4()
const _hn = new THREE.Matrix4()
const _hr = new THREE.Quaternion()
const _hR = new THREE.Quaternion()
const _hi = new THREE.Quaternion()
const _hf = new THREE.Quaternion()
const _hq = new THREE.Quaternion()
const _ht = new THREE.Quaternion()
const _hs = new THREE.Quaternion()
const _hl = new THREE.Quaternion()

const _sq = new THREE.Quaternion()
const _sm = new THREE.Matrix4()
const _sa = new THREE.Vector3()
const _ss = new THREE.Vector3()
const _sz = new THREE.Vector3()
/**
 * The stick bone's rotation for a code pose: +Y up the shaft, twisted about it
 * so the blade's azimuth `phi` (stick-local) faces the blade direction the grip
 * wants (root frame) - the drawn blade (stickMesh.ts) then lies along it.
 */
export function stickQuat(out: THREE.Quaternion, shaft: V3, bladeDir: V3, phi: number): THREE.Quaternion {
  _ss.set(shaft.x, shaft.y, shaft.z).normalize()
  _sa.set(bladeDir.x, bladeDir.y, bladeDir.z).addScaledVector(_ss, -(bladeDir.x * _ss.x + bladeDir.y * _ss.y + bladeDir.z * _ss.z))
  if (_sa.lengthSq() < 1e-6) return out.setFromUnitVectors(UP, _ss)
  _sa.normalize()
  _sz.crossVectors(_sa, _ss)
  out.setFromRotationMatrix(_sm.makeBasis(_sa, _ss, _sz))
  return out.multiply(_sq.setFromAxisAngle(UP, phi))
}

/**
 * The grip parameter (ft along the shaft from the heel) nearest `want` that a
 * shoulder at `sh` can reach, clamped to [lo, hi]. When no point of the shaft
 * is in reach, `shift` moves the stick perpendicular to itself just into reach.
 */
export function gripOnShaft(heel: V3, dir: V3, sh: V3, want: number, reach: number, lo: number, hi: number): { t: number; shift: V3 | null } {
  const d = sub3(sh, heel)
  const tc = d.x * dir.x + d.y * dir.y + d.z * dir.z
  const perp = sub3(d, scale3(dir, tc))
  const dist = len3(perp)
  const clamp = (x: number) => Math.min(hi, Math.max(lo, x))
  if (dist >= reach) {
    // no point of the shaft is in reach: bring the grip point to the shoulder
    const t = clamp(tc)
    const toSh = sub3(sh, add3(heel, scale3(dir, t)))
    const L = len3(toSh)
    return { t, shift: scale3(toSh, (L - reach * 0.98) / (L || 1)) }
  }
  const half = Math.sqrt(reach * reach - dist * dist)
  const t = Math.min(tc + half, Math.max(tc - half, want))
  const tt = clamp(t)
  if (Math.abs(tt - tc) <= half + 1e-6) return { t: tt, shift: null }
  // the clamp pushed the grip out of reach again: bring that point of the
  // shaft to the edge of the reach sphere (straight toward the shoulder)
  const p = add3(heel, scale3(dir, tt))
  const toSh = sub3(sh, p)
  const L = len3(toSh)
  return { t: tt, shift: scale3(toSh, (L - reach * 0.98) / (L || 1)) }
}

const sub3 = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
const add3 = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const scale3 = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k })
// (not Math.hypot: it guards against overflow and costs several times a root)
const len3 = (a: V3) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z)
const wrapAngle3 = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const norm = (a: V3): V3 => {
  const l = len3(a) || 1
  return { x: a.x / l, y: a.y / l, z: a.z / l }
}

// ── the set of on-ice players ───────────────────────────────────────────────

/** Shares of an arm's axial turn its twist bones take (settleTwist). */
export const TWIST = { fore: 0.6, up: 0.7, swingLo: 1.9, swingHi: 2.7 } as const
const _tA = new THREE.Vector3()
const _tQ = new THREE.Quaternion()
const _tI = new THREE.Quaternion()
/** The part of `q` that turns about unit `axis` (swing-twist split, q = swing · twist). */
function twistOf(q: THREE.Quaternion, axis: THREE.Vector3, out: THREE.Quaternion): THREE.Quaternion {
  const d = q.x * axis.x + q.y * axis.y + q.z * axis.z
  out.set(axis.x * d, axis.y * d, axis.z * d, q.w)
  if (out.lengthSq() < 1e-12) return out.identity()
  return out.normalize()
}
/** Signed angle (−π..π] of a twist about `axis`. */
function angleOf(t: THREE.Quaternion, axis: THREE.Vector3): number {
  const a = 2 * Math.atan2(t.x * axis.x + t.y * axis.y + t.z * axis.z, t.w)
  return a > Math.PI ? a - 2 * Math.PI : a <= -Math.PI ? a + 2 * Math.PI : a
}

/** One shared material: atlas × vertex colour, per-vertex roughness. */
export function athleteMaterial(atlasTex: THREE.Texture): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: atlasTex, vertexColors: true, roughness: 1, metalness: 0 })
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aRough;\nvarying float vRough;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvRough = aRough;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRough;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor *= vRough;')
  }
  m.customProgramCacheKey = () => 'athlete-v2'
  return m
}

/** Owns every rig; kept API-compatible with the renderer (group/applyColors/sync). */
export class AthleteBatch {
  readonly group = new THREE.Group()
  readonly material: THREE.MeshStandardMaterial

  constructor(readonly rigs: AthleteRig[], material: THREE.MeshStandardMaterial) {
    this.material = material
    for (const r of rigs) this.group.add(r.root)
  }

  /** (Re)apply kit colours to every player. Call after kits change. */
  applyColors(): void {
    for (const r of this.rigs) r.recolor()
  }

  /** Skinned meshes update from their bones at render time — nothing to copy. */
  sync(): void {}

  /** Draw calls this set issues per pass (one per player). */
  get drawCalls(): number {
    return this.rigs.length
  }

  dispose(): void {
    for (const r of this.rigs) {
      r.mesh.geometry.dispose()
      r.mesh.skeleton.dispose()
    }
    this.material.dispose()
  }
}
