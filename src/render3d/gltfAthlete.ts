/**
 * Blender-authored athletes: turns the glTF built by scripts/blender/
 * (skater.glb / goalie.glb) into
 *   - an AthleteTemplate: ONE shared set of vertex buffers (positions, normals,
 *     skin indices/weights) that every AthleteRig of that kind reuses; the
 *     per-player UVs (jersey-atlas slot) and vertex colours (kit) are the only
 *     per-rig attributes, so the GPU holds one copy of the body;
 *   - BakedClips: every authored action, RETARGETED onto the renderer's own
 *     skeleton convention (identity rest frames, see athlete.ts) and resampled
 *     at a fixed rate so runtime sampling is two array reads + a slerp.
 *
 * The glTF's own bones are never used at runtime. Its mesh is bound to the
 * AthleteRig's bones by NAME, which works because the Blender rig is built
 * from the same rest positions (a test checks the .glb against
 * restBonePositions()).
 *
 * Retarget maths (glTF rest local rotation R_j, rest world rotation of the
 * parent Wp, animated local A_j; renderer rest frames are identity):
 *   renderer local rotation  Q_j = Wp · A_j · R_j⁻¹ · Wp⁻¹
 *   renderer local position  p_j = Wp · T_j
 */

import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ATLAS_REGIONS } from './textures'
import { fitBoot, levelBoot } from './fitBoot'
import { BONE_NAMES, type BoneName } from './athlete'
import { LEG_FIT, cuffBoot, levelSocks } from './legFit'
import { roundCloth } from './roundCloth'
import { lowPass } from './capturePose'
import { dressAthlete, readDress } from './dressCloth'
import type { Follow } from './follow'
import type { Sleeves } from './sleeves'
import { loadNewSkater, type NewSkaterAssets } from './newSkater'

export const CLIP_FPS = 30

export interface BakedClip {
  name: string
  /** Contact time (s) authored into the clip name (`slot@cN`, owner imports); else the catalogue's. */
  contact?: number
  /** Number of samples (frames + 1: the last sample is the end pose). */
  samples: number
  duration: number
  /** Renderer-space local rotations, 4 floats per sample, per animated bone. */
  rot: Partial<Record<BoneName, Float32Array>>
  /** Renderer-space local positions (hips / stick / stick_blade), 3 floats per sample. */
  pos: Partial<Record<BoneName, Float32Array>>
}

export interface AthleteTemplate {
  goalie: boolean
  position: THREE.BufferAttribute
  normal: THREE.BufferAttribute
  skinIndex: THREE.BufferAttribute
  skinWeight: THREE.BufferAttribute
  /** Slot-local UVs (0..1 inside one jersey-atlas cell). */
  uvLocal: Float32Array
  /** Material role per vertex ('jersey', 'pants', …) — from the Blender material names. */
  roles: string[]
  /** Rest world position of every joint found in the file (renderer space). */
  joints: Partial<Record<BoneName, THREE.Vector3>>
  clips: Map<string, BakedClip>
  triangles: number
  /**
   * Owner-supplied athlete (scripts/blender/import_owner_assets.py): the body is
   * drawn in material GROUPS (clothes → the per-player kit atlas, gear → the
   * shared gear atlas, visor) instead of one role-coloured atlas material, and
   * its UVs are the owner's own (uvLocal holds them).
   */
  groups?: Array<{ start: number; count: number; group: OwnerGroup }>
  /** Weighted to bones of his own that go after ours (follow.ts), with his own picture's uv beside the kit sheet's (wholeSkater.ts). */
  follow?: Follow
  uvOwn?: THREE.BufferAttribute
  /** His loose sleeves' folds, and each corner's row in them (sleeves.ts). */
  sleeves?: Sleeves
  sleeveAt?: THREE.BufferAttribute
  trunkAt?: THREE.BufferAttribute
  /**
   * Which corner stands for each (the first that is the same in everything), and after those the lighter versions'
   * triangles; `levels` has each lighter version's groups in it (detail.ts).
   */
  index?: Uint32Array
  levels?: Array<NonNullable<AthleteTemplate['groups']>>
  /** Stick length (ft) — the grips slide along it. */
  stickLen?: number
  /**
   * Where each glove's PALM grips the shaft, in its hand bone's frame (owner
   * imports: measured from the owner's own idle, `<role>_grip.json`). Absent =
   * the wrist joint itself sits on the shaft (the Blender athletes).
   */
  grip?: Partial<Record<'L' | 'R', THREE.Vector3>>
  /**
   * The line each glove closes round, pointing from the blade end to the knob
   * end, in its hand bone's frame (same file). With it the hands are turned onto
   * the shaft in the overhand hold the baked clips use (athlete.ts holdArm).
   */
  gripAxis?: Partial<Record<'L' | 'R', THREE.Vector3>>
}

/** 'helmet' is the new skater's only (newSkater.ts): today's helmet, on its own sheet. */
export type OwnerGroup = 'clothes' | 'gear' | 'visor' | 'helmet'
const OWNER_GROUPS: OwnerGroup[] = ['clothes', 'gear', 'visor']

const isBone = (n: string): n is BoneName => (BONE_NAMES as readonly string[]).includes(n)

/** Rest rotation of `obj` relative to `stop` (exclusive), from the loaded (rest) TRS. */
function restRotationUpTo(obj: THREE.Object3D, stop: THREE.Object3D | null): THREE.Quaternion {
  const chain: THREE.Object3D[] = []
  for (let o: THREE.Object3D | null = obj; o && o !== stop; o = o.parent) chain.push(o)
  const q = new THREE.Quaternion()
  for (let i = chain.length - 1; i >= 0; i--) q.multiply(chain[i]!.quaternion)
  return q
}

/** Build the template (geometry + retargeted clips) from a parsed glTF. */
export function templateFromGltf(gltf: GLTF, goalie: boolean): AthleteTemplate {
  const meshes: THREE.SkinnedMesh[] = []
  gltf.scene.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh)
  })
  if (meshes.length === 0) throw new Error('athlete glTF: no skinned mesh')
  const skeleton = meshes[0]!.skeleton
  const rootBone = skeleton.bones.find((b) => b.name === 'root')
  if (!rootBone) throw new Error('athlete glTF: no root joint')
  const armatureNode = rootBone.parent // the Blender armature object (frame of the renderer's root space)

  // ── rest joints (renderer space = the armature node's local frame) ──
  gltf.scene.updateMatrixWorld(true)
  const toArm = new THREE.Matrix4().copy(armatureNode ? armatureNode.matrixWorld : new THREE.Matrix4()).invert()
  const joints: Partial<Record<BoneName, THREE.Vector3>> = {}
  for (const b of skeleton.bones) {
    if (isBone(b.name)) joints[b.name] = new THREE.Vector3().setFromMatrixPosition(b.matrixWorld).applyMatrix4(toArm)
  }

  // ── merge every primitive into one geometry, remapping joints by name ──
  let count = 0
  for (const m of meshes) count += m.geometry.getAttribute('position').count
  const pos = new Float32Array(count * 3)
  const nor = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  const si = new Uint16Array(count * 4)
  const sw = new Float32Array(count * 4)
  const roles: string[] = new Array(count)
  const indices: number[] = []
  let base = 0
  const meshToArm = new THREE.Matrix4()
  const nrm = new THREE.Matrix3()
  const v = new THREE.Vector3()
  for (const m of meshes) {
    const g = m.geometry
    const P = g.getAttribute('position')
    const N = g.getAttribute('normal')
    const T = g.getAttribute('uv')
    const J = g.getAttribute('skinIndex')
    const W = g.getAttribute('skinWeight')
    meshToArm.copy(toArm).multiply(m.matrixWorld)
    nrm.getNormalMatrix(meshToArm)
    const mat = Array.isArray(m.material) ? m.material[0] : m.material
    const role = (mat?.name ?? '').replace(/^role:/, '') || 'jersey'
    const remap = m.skeleton.bones.map((b) => (isBone(b.name) ? BONE_NAMES.indexOf(b.name) : 0))
    for (let i = 0; i < P.count; i++) {
      const k = base + i
      v.fromBufferAttribute(P, i).applyMatrix4(meshToArm)
      pos.set([v.x, v.y, v.z], k * 3)
      if (N) {
        v.fromBufferAttribute(N, i).applyMatrix3(nrm).normalize()
        nor.set([v.x, v.y, v.z], k * 3)
      }
      if (T) uv.set([T.getX(i), 1 - T.getY(i)], k * 2) // GLTFLoader flips V; undo → Blender's UV space
      for (let c = 0; c < 4; c++) {
        si[k * 4 + c] = remap[J.getComponent(i, c)] ?? 0
        sw[k * 4 + c] = W.getComponent(i, c)
      }
      roles[k] = role
    }
    const idx = g.getIndex()
    if (idx) for (let i = 0; i < idx.count; i++) indices.push(base + idx.getX(i))
    else for (let i = 0; i < P.count; i++) indices.push(base + i)
    base += P.count
  }
  // owner bodies: order the triangles by material group so each group is one draw range
  const owner = roles.some((r) => r.startsWith('own:'))
  let groups: AthleteTemplate['groups']
  if (owner) {
    const tri = indices.length / 3
    const byGroup: number[][] = OWNER_GROUPS.map(() => [])
    for (let t = 0; t < tri; t++) {
      const g = OWNER_GROUPS.indexOf(roles[indices[t * 3]!]!.slice(4) as OwnerGroup)
      byGroup[g < 0 ? 1 : g]!.push(indices[t * 3]!, indices[t * 3 + 1]!, indices[t * 3 + 2]!)
    }
    indices.length = 0
    groups = []
    for (let g = 0; g < OWNER_GROUPS.length; g++) {
      if (byGroup[g]!.length === 0) continue
      groups.push({ start: indices.length, count: byGroup[g]!.length, group: OWNER_GROUPS[g]! })
      for (const i of byGroup[g]!) indices.push(i)
    }
  }
  // de-index: the rig geometry is non-indexed (matches the procedural path)
  const n = indices.length
  const dp = new Float32Array(n * 3)
  const dn = new Float32Array(n * 3)
  const du = new Float32Array(n * 2)
  const di = new Uint16Array(n * 4)
  const dw = new Float32Array(n * 4)
  const dr: string[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const s = indices[i]!
    dp.set(pos.subarray(s * 3, s * 3 + 3), i * 3)
    dn.set(nor.subarray(s * 3, s * 3 + 3), i * 3)
    du.set(uv.subarray(s * 2, s * 2 + 2), i * 2)
    di.set(si.subarray(s * 4, s * 4 + 4), i * 4)
    dw.set(sw.subarray(s * 4, s * 4 + 4), i * 4)
    dr[i] = roles[s]!
  }
  mendChestSeam(dp, du, dr)

  return {
    goalie,
    position: new THREE.BufferAttribute(dp, 3),
    normal: new THREE.BufferAttribute(dn, 3),
    skinIndex: new THREE.Uint16BufferAttribute(di, 4),
    skinWeight: new THREE.BufferAttribute(dw, 4),
    uvLocal: du,
    roles: dr,
    joints,
    clips: bakeClips(gltf.animations, skeleton, armatureNode),
    triangles: n / 3,
    ...(groups ? { groups } : {}),
    ...withStick(stickLength(dp, di, dw)),
  }
}

/**
 * The sweater's sheet wraps round him and its two ends meet down the middle of the chest. On some rows the file has the faces left
 * of that line pressed onto the sheet's last column (u = 1), so half the crest was one smeared line: they get their own place
 * round the body back, from u = 0. Returns how many triangles it moved.
 */
export function mendChestSeam(pos: ArrayLike<number>, uv: Float32Array, roles: ArrayLike<string>): number {
  let moved = 0
  for (let i = 0; i + 2 < roles.length; i += 3) {
    if (roles[i] !== 'jersey') continue
    const k = [i, i + 1, i + 2]
    if (!k.every((v) => uv[v * 2]! > 0.9999 && uv[v * 2 + 1]! >= ATLAS_REGIONS.torso[0])) continue
    if (!(pos[i * 3]! + pos[i * 3 + 3]! + pos[i * 3 + 6]! > 0.01)) continue
    for (const v of k) uv[v * 2] = Math.max(0, Math.atan2(pos[v * 3]!, pos[v * 3 + 2]!) / (2 * Math.PI))
    moved++
  }
  return moved
}

const withStick = (len: number | undefined) => (len === undefined ? {} : { stickLen: len })

/** Longest reach (ft) of the vertices bound to the stick bone, along its rest shaft (+Y). */
function stickLength(pos: Float32Array, si: Uint16Array, sw: Float32Array): number | undefined {
  const stick = BONE_NAMES.indexOf('stick')
  let top = 0
  for (let v = 0; v < pos.length / 3; v++) {
    for (let c = 0; c < 4; c++) if (si[v * 4 + c] === stick && sw[v * 4 + c]! > 0.5) top = Math.max(top, pos[v * 3 + 1]!)
  }
  return top > 1 ? top : undefined
}

/**
 * Clips whose low arm the solver threw about from one key to the next (clip lint: up to 427 m/s2 and 5 kinks in half a
 * second, WORK-QUEUE "Step 5"): their keys go through a low pass as they load, the low arm's more than the rest. The poses,
 * the timing and the blade's path stay; off = as authored (harness ?soft=0).
 */
export const SOFT_CLIPS = { on: true, names: ['shot_snap', 'shot_snap_b', 'shot_tip', 'poke'] }
const softTimes = (b: string): number => (/arm_L|hand_L/.test(b) ? 4 : 1)

/** Retarget + resample every glTF animation onto the renderer's rig convention. */
export function bakeClips(anims: THREE.AnimationClip[], skeleton: THREE.Skeleton, armatureNode: THREE.Object3D | null): Map<string, BakedClip> {
  const byName = new Map<string, THREE.Bone>()
  for (const b of skeleton.bones) byName.set(b.name, b)
  const restLocal = new Map<string, THREE.Quaternion>()
  const parentWorld = new Map<string, THREE.Quaternion>()
  for (const b of skeleton.bones) {
    restLocal.set(b.name, b.quaternion.clone())
    parentWorld.set(b.name, b.parent && b.parent !== armatureNode ? restRotationUpTo(b.parent, armatureNode) : new THREE.Quaternion())
  }
  const out = new Map<string, BakedClip>()
  const a = new THREE.Quaternion()
  const t3 = new THREE.Vector3()
  for (const clip of anims) {
    const samples = Math.max(2, Math.round(clip.duration * CLIP_FPS) + 1)
    // owner imports carry their contact frame in the name: `shot_wrist@c22`
    const [base, ...tags] = clip.name.split('@')
    const ct = tags.find((x) => /^c\d+$/.test(x))
    const baked: BakedClip = { name: base!, samples, duration: (samples - 1) / CLIP_FPS, rot: {}, pos: {}, ...(ct ? { contact: Number(ct.slice(1)) / CLIP_FPS } : {}) }
    for (const track of clip.tracks) {
      const dot = track.name.lastIndexOf('.')
      const node = track.name.slice(0, dot)
      const prop = track.name.slice(dot + 1)
      if (!isBone(node) || node === 'root') continue
      const Wp = parentWorld.get(node)
      const R = restLocal.get(node)
      if (!Wp || !R) continue
      const interp = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant()
      if (prop === 'quaternion') {
        const WpInv = Wp.clone().invert()
        const Rinv = R.clone().invert()
        const arr = new Float32Array(samples * 4)
        for (let s = 0; s < samples; s++) {
          const r = interp.evaluate(Math.min(clip.duration, s / CLIP_FPS)) as ArrayLike<number>
          a.set(r[0]!, r[1]!, r[2]!, r[3]!)
          const q = Wp.clone().multiply(a).multiply(Rinv).multiply(WpInv)
          arr.set([q.x, q.y, q.z, q.w], s * 4)
        }
        baked.rot[node] = arr
      } else if (prop === 'position' && (node === 'hips' || node === 'stick' || node === 'stick_blade')) {
        const arr = new Float32Array(samples * 3)
        for (let s = 0; s < samples; s++) {
          const r = interp.evaluate(Math.min(clip.duration, s / CLIP_FPS)) as ArrayLike<number>
          t3.set(r[0]!, r[1]!, r[2]!).applyQuaternion(Wp)
          arr.set([t3.x, t3.y, t3.z], s * 3)
        }
        baked.pos[node] = arr
      }
    }
    // bones the exporter optimised away (constant) still need their rest-relative value
    for (const name of BONE_NAMES) {
      if (name === 'root' || baked.rot[name]) continue
      const b = byName.get(name)
      if (!b) continue
      const Wp = parentWorld.get(name)!
      const q = Wp.clone().multiply(b.quaternion).multiply(restLocal.get(name)!.clone().invert()).multiply(Wp.clone().invert())
      const arr = new Float32Array(samples * 4)
      for (let s = 0; s < samples; s++) arr.set([q.x, q.y, q.z, q.w], s * 4)
      baked.rot[name] = arr
    }
    for (const name of ['hips', 'stick', 'stick_blade'] as const) {
      const b = byName.get(name)
      if (baked.pos[name] || !b) continue
      t3.copy(b.position).applyQuaternion(parentWorld.get(name)!)
      const arr = new Float32Array(samples * 3)
      for (let s = 0; s < samples; s++) arr.set([t3.x, t3.y, t3.z], s * 3)
      baked.pos[name] = arr
    }
    out.set(baked.name, SOFT_CLIPS.on && SOFT_CLIPS.names.includes(baked.name) ? lowPass(baked, false, softTimes) : baked)
  }
  return out
}

// ── loading ─────────────────────────────────────────────────────────────────

export interface AthleteAssets {
  skater: AthleteTemplate
  goalie: AthleteTemplate
}

let cached: Promise<AthleteAssets | null> | null = null

/**
 * Load both athlete .glb files (inlined as data: URLs by Vite so they load
 * the same from the dev server, file:// in the packaged app and the harness).
 * Resolves null (→ procedural athletes) if anything fails.
 */
export function loadAthleteAssets(): Promise<AthleteAssets | null> {
  if (!cached) {
    cached = (async () => {
      try {
        const [{ GLTFLoader }, sk, gk] = await Promise.all([
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('./assets/skater.glb?inline'),
          import('./assets/goalie.glb?inline'),
        ])
        const loader = new GLTFLoader()
        const parse = async (url: string): Promise<GLTF> => {
          const buf = await (await fetch(url)).arrayBuffer()
          return loader.parseAsync(buf, '')
        }
        const [s, g] = await Promise.all([parse(sk.default), parse(gk.default)])
        return { skater: templateFromGltf(s, false), goalie: templateFromGltf(g, true) }
      } catch (e) {
        console.warn('[render3d] Blender athletes unavailable, using procedural bodies', e)
        return null
      }
    })()
  }
  return cached
}

// ── owner-supplied athletes ─────────────────────────────────────────────────
//
// Built locally by `npm run import:owner-assets` into src/render3d/assets/owner/
// (git-ignored: the owner's licence allows shipping them in the game but not
// redistributing them, and the repo is public). Absent → Blender athletes.

export interface OwnerTextures {
  clothesD: string
  clothesK: string
  clothesN: string
  gearD: string
  gearN: string
}

/** Sweater decal boxes (image fractions, top-left origin) + text rotation (deg). */
export interface OwnerKitLayout {
  boxes: Partial<Record<'numberBack' | 'numberLeft' | 'numberRight' | 'name' | 'crestFront' | 'crestLeft' | 'crestRight', [number, number, number, number]>>
  rotation: Partial<Record<string, number>>
  /** How much wider / taller to draw on the sheet so it comes out in proportion on the man ([1, 1] when absent). */
  stretch?: Partial<Record<string, [number, number]>>
  /** Where the sleeve is sewn on, from the middle of the sheet: the body's stripes end there (the owner sweater's curve when absent). */
  armhole?: number
}

export interface OwnerAssets {
  /** The bodies as bought, for the men on the bench (nobody sees their outline). */
  plain: { skater: AthleteTemplate; goalie: AthleteTemplate | null }
  skater: AthleteTemplate
  goalie: AthleteTemplate | null
  /**
   * The same man in street clothes (scripts/blender/owner_civilian.py): no helmet, visor, stick or
   * skate steel, bare hands, hair. His 'visor' material group is his hair. Coaches and fans.
   */
  civilian: AthleteTemplate | null
  tex: { skater: OwnerTextures; goalie: OwnerTextures | null }
  layout: { skater: OwnerKitLayout; goalie: OwnerKitLayout | null }
  /** The new skater (newSkater.ts), when he is switched on and built here. */
  fresh: NewSkaterAssets | null
}

// A glob, not an import: the folder is optional (a fresh clone has none).
const OWNER_FILES = import.meta.glob('./assets/owner/*.{glb,jpg,png,avif,json,bin}', { query: '?url', import: 'default' }) as Record<string, () => Promise<string>>

/** The local harness can preview an offline bake without replacing the installed owner pack. */
export function previewOwnerSkater(url: string): void {
  OWNER_FILES['./assets/owner/skater.glb'] = async () => url
}

export function ownerAssetsPresent(): boolean {
  return './assets/owner/skater.glb' in OWNER_FILES
}

let ownerCached: Promise<OwnerAssets | null> | null = null

let sealed: Promise<Record<string, Uint8Array> | null> | null = null
/** In a build the new skater's files are not loose: the main process unseals them (src/main/skaterArt.ts). */
export async function sealedUrl(file: string): Promise<string | null> {
  sealed ??= (async () => (globalThis as { hockey?: { skater?: { files(): Promise<Record<string, Uint8Array> | null> } } }).hockey?.skater?.files() ?? null)().catch(() => null)
  const b = (await sealed)?.[file]
  return b ? URL.createObjectURL(new Blob([b as BlobPart], { type: file.endsWith('.avif') ? 'image/avif' : '' })) : null
}

/** Load the owner athletes if they were built locally; null otherwise (or on any failure). */
export function loadOwnerAssets(): Promise<OwnerAssets | null> {
  if (!ownerCached) {
    ownerCached = (async () => {
      if (!ownerAssetsPresent()) return null
      try {
        const url = async (f: string): Promise<string | null> => (OWNER_FILES[`./assets/owner/${f}`] ? await OWNER_FILES[`./assets/owner/${f}`]!() : null)
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
        const loader = new GLTFLoader()
        const parse = async (u: string): Promise<GLTF> => loader.parseAsync(await (await fetch(u)).arrayBuffer(), '')
        const texFor = async (role: 'skater' | 'goalie'): Promise<OwnerTextures | null> => {
          const [clothesD, clothesK, clothesN, gearD, gearN] = await Promise.all(
            ['clothes_d.jpg', 'clothes_k.png', 'clothes_n.jpg', 'gear_d.jpg', 'gear_n.jpg'].map((f) => url(`${role}_${f}`))
          )
          return clothesD && clothesK && clothesN && gearD && gearN ? { clothesD, clothesK, clothesN, gearD, gearN } : null
        }
        const layoutUrl = await url('owner_layout.json')
        const layout = layoutUrl ? ((await (await fetch(layoutUrl)).json()) as Record<string, OwnerKitLayout>) : {}
        const sk = await url('skater.glb')
        const gk = await url('goalie.glb')
        const ck = await url('civilian.glb')
        const [s, g, ts, tg, cv] = await Promise.all([parse(sk!), gk ? parse(gk) : Promise.resolve(null), texFor('skater'), texFor('goalie'), ck ? parse(ck).catch(() => null) : Promise.resolve(null)])
        if (!ts || !layout['skater']) throw new Error('owner skater textures / layout missing — rerun npm run import:owner-assets')
        const goalieOk = g && tg && layout['goalie']
        const gripUrl = await url('skater_grip.json')
        const gripJson = gripUrl ? ((await (await fetch(gripUrl)).json()) as Record<'L' | 'R', { palm: [number, number, number]; axis?: [number, number, number] } | null>) : null
        const own = (t: AthleteTemplate, role: 'skater' | 'goalie') => {
          if (LEG_FIT.on) {
            levelSocks(t)
            if (role === 'skater') for (const s of ['L', 'R'] as const) cuffBoot(t, BONE_NAMES.indexOf(`foot_${s}`), BONE_NAMES.indexOf(`shin_${s}`), t.joints[`foot_${s}`]!.y)
          }
          if (role === 'goalie') for (const foot of ['foot_L', 'foot_R'] as const) levelBoot(t, BONE_NAMES.indexOf(foot), t.joints[foot]!)
          if (role === 'skater' && gripJson) {
            for (const foot of ['foot_L', 'foot_R'] as const) fitBoot(t, BONE_NAMES.indexOf(foot), t.joints[foot]!)
            t.grip = {}
            for (const h of ['L', 'R'] as const) {
              const g = gripJson[h]
              if (g) t.grip[h] = new THREE.Vector3(...g.palm)
              if (g?.axis) (t.gripAxis ??= {})[h] = new THREE.Vector3(...g.axis).normalize()
            }
          }
          return t
        }
        const plain = { skater: own(templateFromGltf(s, false), 'skater'), goalie: goalieOk ? own(templateFromGltf(g, true), 'goalie') : null }
        // the hung sweater (dressCloth.ts), if it has been built: the goalie's is cut from the same one
        const dressUrl = await url('skater_dress.bin')
        const dress = dressUrl ? readDress(await (await fetch(dressUrl)).arrayBuffer()) : null
        const civilian = cv ? templateFromGltf(cv, false) : null
        return {
          fresh: await loadNewSkater(plain.skater, async (f) => (await url(f)) ?? sealedUrl(f), plain.goalie, civilian),
          skater: dressAthlete(roundCloth(plain.skater), dress),
          goalie: plain.goalie && dressAthlete(roundCloth(plain.goalie), dress),
          plain,
          civilian,
          tex: { skater: ts, goalie: goalieOk ? tg : null },
          layout: { skater: layout['skater']!, goalie: goalieOk ? layout['goalie']! : null },
        }
      } catch (e) {
        console.warn('[render3d] owner athletes unavailable, using the Blender athletes', e)
        return null
      }
    })()
  }
  return ownerCached
}

/** A template's clips with every slot it lacks filled from `fallback` (owner clip wins). */
export function mergeClips(own: Map<string, BakedClip>, fallback: Map<string, BakedClip> | null | undefined): Map<string, BakedClip> {
  const out = new Map(fallback ?? [])
  for (const [k, v] of own) out.set(k, v)
  return out
}
