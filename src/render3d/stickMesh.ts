/**
 * The skater's stick, drawn by the renderer (not the body mesh).
 *
 * The owner's 2026-10-31 note: "fix how they hold the sticks and how the
 * sticks look" - at the broadcast camera the old stick (part of each body
 * mesh) read as a thin, over-long black line with a tiny blade: the owner
 * rig's stick was 5.6 ft from heel to knob (above the chin of a player on
 * skates), ~1 px wide at broadcast distance, and its blade was skinned to the
 * shaft at whatever twist the pose left it, so it stood on its heel.
 *
 * This stick is real-hockey sized and always readable:
 *  - shaft 5.0 ft (1.52 m) heel to knob, ~1.1 x 0.8 in, with a taped knob;
 *  - a 0.98 ft (30 cm) blade, ~3 in tall, curved, fully taped (white or black);
 *  - the blade is rigid on the shaft in its own plane but its LIE is solved per
 *    frame so the blade sits flat on the ice (rotating within the blade's plane,
 *    clamped to a real stick's 100-160 degree heel angle);
 *  - a minimum screen width: far from the camera the shaft is drawn wider so it
 *    never thins below ~2 px (the broadcast camera sees a player ~100 px tall).
 * Team-neutral black / white / grey shafts with some variety.
 *
 * The shaft and blade hang off the rig's `stick` bone (heel at its origin, +Y
 * up the shaft: the AthleteRig contract), so every clip and IK that moves the
 * stick bone moves this stick.
 */
import * as THREE from 'three'
import { applyKitDetail } from './kitDetail'
import { knobTape, wornShaft } from './stickWear'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** Heel to knob (ft): a 1.52 m stick reaches about the chin of a player on skates. */
export const STICK_LEN_FT = 5.0
/** Blade length heel to toe, height, thickness (ft). */
export const BLADE_LEN_FT = 0.98
export const BLADE_H_FT = 0.24
export const BLADE_T_FT = 0.021
/** The blade runs this far back past the heel, under the shaft (ft). */
export const HOSEL_BACK_FT = 0.09
/** Shaft cross-section (ft): ~1.1 x 0.8 in. */
export const SHAFT_W_FT = 0.09
export const SHAFT_D_FT = 0.068
/** The shaft is never drawn thinner than this many screen pixels (widened at distance), nor widened past MAX. */
export const SHAFT_MIN_PX = 2
export const SHAFT_MAX_WIDEN = 3.9
/** How far the shaft's long edges are rounded off (ft): a real shaft has soft corners that catch the light. */
const SHAFT_ROUND_FT = 0.016
/**
 * Heel angle between the shaft and the blade (rad): a real lie is ~135 deg; the solve stays in this band.
 * (2026-11-04, rubric line 14 "stick bending in ways they shouldnt": 100-160 let the blade swing a
 * visible 60 deg against the shaft frame to frame; the shaft now holds a real 35-55 deg lie, so the band
 * is a real stick's, ~125-150, and outside it the blade tips rather than the stick bending.)
 */
/** The blade's face leans at most this far off upright (rad). */
export const BLADE_LEAN_MAX = (12 * Math.PI) / 180
export const HEEL_ANGLE_MIN = (124 * Math.PI) / 180
export const HEEL_ANGLE_MAX = (150 * Math.PI) / 180

export interface StickLook {
  shaft: number
  /** A narrow graphic band on the shaft. */
  accent: number
  bladeTape: number
  knobTape: number
}

/** Off = the plain shaft before 2026-12-23 (harness ?wear=0). */
export const STICK_WEAR = { on: true }

const BLACK = 0x15171a
const WHITE = 0xe9e9e6
const GREY = 0x4a4f57

/** Team-neutral looks, picked by slot (deterministic): mostly black shafts, some white / grey. */
export function stickLook(slot: number): StickLook {
  const k = (slot * 7 + 3) % 10
  const shaft = k < 6 ? BLACK : k < 8 ? WHITE : GREY
  const accent = shaft === WHITE ? [BLACK, 0x9a1f24, 0x1d4f9a][slot % 3]! : [WHITE, 0x9a1f24, 0xc9a227, 0x6e7781][slot % 4]!
  const bladeTape = (slot * 5) % 3 === 0 ? BLACK : WHITE
  const knobTape = (slot * 3) % 4 === 0 ? BLACK : WHITE
  return { shaft, accent, bladeTape, knobTape }
}

/** Stick length per skater (ft): a little variety around STICK_LEN_FT. */
export function stickLenFor(slot: number): number {
  return STICK_LEN_FT + (((slot * 13) % 5) - 2) * 0.04
}

// Bevelled section in (height, thickness), wound around +X.
const section = [
  [1, -0.55], [1, 0.55], [0.95, 1], [-0.95, 1],
  [-1, 0.55], [-1, -0.55], [-0.95, -1], [0.95, -1]
] as const
const N = section.length
const toe = BLADE_LEN_FT - HOSEL_BACK_FT

function bladeGeometry(): THREE.BufferGeometry {
  const colors: number[] = []
  const pos: number[] = [], uv: number[] = [], indices: number[] = []
  // First four sections are fitted to the shaft in fitHeel. Flat running
  // surface through puck contact, then a shallow rocker and elliptical toe.
  const profile = [
    [-0.26, 0.21, 0.31], [-0.16, 0.075, 0.244],
    [-HOSEL_BACK_FT, 0.022, 0.222], [-0.035, 0.006, 0.219],
    [0.06, 0, 0.222], [0.27, 0, 0.23], [0.49, 0, BLADE_H_FT],
    [0.6, 0.001, 0.24], [0.68, 0.004, 0.239], [0.76, 0.009, 0.235],
    [0.81, 0.015, 0.228], [0.85, 0.027, 0.211], [0.876, 0.049, 0.183],
    [toe - 0.003, 0.077, 0.151], [toe, 0.102, 0.129]
  ] as const
  for (const [x, low, high] of profile) {
    const start = pos.length / 3
    const curl = Math.max(0, (x - 0.49) / (toe - 0.49))
    const depth = BLADE_T_FT + 0.011 * Math.max(0, 1 - x / 0.3)
    for (const [h, d] of section) {
      const y = (low + high + h * (high - low)) / 2
      pos.push(x, y, 0.07 * curl * curl + d * depth / 2)
      const shade = Math.abs(h) === 1 ? 0.38 : 1
      colors.push(shade, shade, shade)
      uv.push((x - y * 0.15) * 15, y * 4)
    }
    if (start) for (let j = 0; j < N; j++) {
      const a = start + j, b = start + (j + 1) % N
      indices.push(a - N, b - N, a, a, b - N, b)
    }
  }
  const end = pos.length / 3 - N
  for (let j = 1; j < N - 1; j++) indices.push(0, j + 1, j, end, end + j, end + j + 1)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  fitHeel(g, -Math.SQRT1_2, Math.SQRT1_2, 0, 1)
  return g
}

// Follow the actual shaft through the lie range. The upper section sits
// inside the shaft end, the lower one fans out into the blade.
function fitHeel(g: THREE.BufferGeometry, x: number, y: number, z: number, s: number): void {
  const p = g.getAttribute('position')
  const l = Math.hypot(x, y) || 1
  for (let j = 0; j < N; j++) {
    const [h, d] = section[j]!
    const w = h * 0.028 * s / l
    // Quadratic rails turn from the shaft into the flat running edge.
    const top = (1 + h) / 2
    const startX = x * 0.385 + y * w
    const startY = y * 0.385 - x * w
    const bendX = x * 0.22 + 0.068 * h
    for (let i = 0; i < 4; i++) {
      const t = i / 4, u = 1 - t
      p.setXYZ(i * N + j,
        u * u * startX + 2 * u * t * bendX + t * t * 0.06,
        u * u * startY + (1 - u * u) * top * 0.222,
        u * u * z * 0.385 + d * (u * 0.022 * s + t * 0.0154))
    }
  }
  p.needsUpdate = true
  g.computeVertexNormals()
}

// A narrow overlap shadow and raised lip. Mipmaps average away the seams at broadcast distance.
const tapeMaterials = new Map<number, THREE.MeshStandardMaterial>()
function tapeMaterial(color: number): THREE.MeshStandardMaterial {
  let m = tapeMaterials.get(color)
  if (m) return m
  const pixels = new Uint8Array(32 * 4)
  for (let i = 0; i < 32; i++) {
    const v = [128, 163, 255, 250][i] ?? 230 - Math.floor(i / 2)
    pixels.set([v, v, v, 255], i * 4)
  }
  const map = new THREE.DataTexture(pixels, 32, 1)
  map.wrapS = THREE.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  m = applyKitDetail(new THREE.MeshStandardMaterial({ color: color === BLACK ? 0x57595e : color, vertexColors: true, map, roughness: 0.88 }), 'tape')
  tapeMaterials.set(color, m)
  return m
}

let _shaftGeo: THREE.BufferGeometry | null = null

/** Rings of a bevelled tube up +Y: [height, how much wider than the shaft]. uv.x counts tape turns. */
function tube(rings: ReadonlyArray<readonly [number, number]>, turn = 0.055): THREE.BufferGeometry {
  const w = SHAFT_W_FT / 2, d = SHAFT_D_FT / 2, b = 0.014
  const sec: Array<[number, number]> = [[w, -d + b], [w, d - b], [w - b, d], [-w + b, d], [-w, d - b], [-w, -d + b], [-w + b, -d], [w - b, -d]]
  const pos: number[] = [], uv: number[] = []
  const at = (r: readonly [number, number], j: number): void => {
    const [x, z] = sec[j % 8]!
    pos.push(x * r[1], r[0], z * r[1])
    uv.push(r[0] / turn + j / 8, j / 8)
  }
  for (let i = 1; i < rings.length; i++) for (let j = 0; j < 8; j++) {
    const a = rings[i - 1]!, c = rings[i]!
    for (const [r, k] of [[a, j], [c, j], [c, j + 1], [a, j], [c, j + 1], [a, j + 1]] as const) at(r, k)
  }
  const top = rings[rings.length - 1]!
  for (let j = 1; j < 7; j++) for (const k of [0, j + 1, j]) at(top, k)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(pos.length).fill(1), 3))
  g.computeVertexNormals()
  return g
}
let _fine: { shaft: THREE.BufferGeometry; grip: THREE.BufferGeometry; band: THREE.BufferGeometry } | null = null
/** The new skater's stick (newSkater.ts): a bevelled shaft, a wound grip that swells to a knob, slim painted rings. */
function finePieces(): NonNullable<typeof _fine> {
  return (_fine ??= {
    shaft: tube([[0, 1], [1, 1]]),
    // (from the bottom of the tape, ft; the knob ends at 0.62)
    grip: tube([[0, 1.03], [0.004, 1.09], [0.5, 1.09], [0.53, 1.24], [0.6, 1.26], [0.62, 1.12]]),
    band: tube([[0, 1.012], [1, 1.012]]),
  })
}
const mats = new Map<number, THREE.MeshStandardMaterial>()
const mat = (hex: number) => {
  let m = mats.get(hex)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: hex, roughness: hex === WHITE ? 0.6 : 0.45, metalness: 0 })
    mats.set(hex, m)
  }
  return m
}

const _wY = new THREE.Vector3()
const _wa = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _b = new THREE.Vector3()
const _n = new THREE.Vector3()
const _y = new THREE.Vector3()
const _m = new THREE.Matrix4()
const _heel = new THREE.Vector3()
const _cam = new THREE.Vector3()

/**
 * The blade's direction in the stick bone's LOCAL frame so it lies flat on the
 * ice: in the blade's plane (spanned by the shaft +Y and the azimuth `a`), the
 * one direction that is level in the world, toe away from the shaft; clamped to
 * the heel-angle band. `wYy` / `way` are the world-up components of the shaft
 * and of `a`. Pure (tested).
 */
export function levelBladeLocal(ax: number, az: number, wYy: number, way: number): { x: number; y: number; z: number } {
  // b = wYy * a - way * Y  (world y of b = wYy*way - way*wYy = 0)
  let bx = wYy * ax
  let by = -way
  let bz = wYy * az
  const l = Math.hypot(bx, by, bz)
  if (l < 1e-6 || wYy <= 0.05) {
    // shaft flat or upside down (a celebration, a fall): the authored lie
    const t = (135 * Math.PI) / 180
    return { x: Math.sin(t) * ax, y: Math.cos(t), z: Math.sin(t) * az }
  }
  bx /= l
  by /= l
  bz /= l
  // heel angle = angle between the shaft (+Y) and the blade
  const ang = Math.acos(Math.max(-1, Math.min(1, by)))
  const c = Math.min(HEEL_ANGLE_MAX, Math.max(HEEL_ANGLE_MIN, ang))
  if (c !== ang || bx * ax + bz * az < 0) return { x: Math.sin(c) * ax, y: Math.cos(c), z: Math.sin(c) * az }
  return { x: bx, y: by, z: bz }
}

/**
 * The shaft from y = 0 to `h`: flat sides with rounded corners, smooth across the corner so light runs along the edge.
 * U is the side (a quarter each, front, right, back, left: the wear sheet's layout), V runs heel to knob.
 */
export function roundedShaft(h: number): THREE.BufferGeometry {
  const hx = SHAFT_W_FT / 2, hz = SHAFT_D_FT / 2, r = SHAFT_ROUND_FT, steps = 3
  // the outline seen from the knob, side by side; each side runs from the middle of one corner to the middle of the next
  const ring: { x: number; z: number; nx: number; nz: number; u: number }[] = []
  const sides = [[1, 1, 0], [1, -1, -Math.PI / 2], [-1, -1, -Math.PI], [-1, 1, -Math.PI * 1.5]] as const
  // corner k sits between side k and side k + 1; its normal turns from side k's to side k + 1's
  const corner = (k: number, f: number): { x: number; z: number; nx: number; nz: number } => {
    const [sx, sz, turn] = sides[k]!
    const a = Math.PI / 2 + turn - f * (Math.PI / 2)
    const nx = Math.cos(a), nz = Math.sin(a)
    return { x: sx * (hx - r) + nx * r, z: sz * (hz - r) + nz * r, nx, nz }
  }
  for (let s = 0; s < 4; s++) {
    const pts = []
    for (let i = 0; i <= steps; i++) pts.push(corner((s + 3) % 4, 0.5 + (0.5 * i) / steps))
    for (let i = 0; i <= steps; i++) pts.push(corner(s, (0.5 * i) / steps))
    pts.forEach((p, i) => ring.push({ ...p, u: (s + (i <= steps ? 0.12 * (i / steps) : 0.88 + 0.12 * ((i - steps - 1) / steps))) / 4 }))
  }
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []
  for (const y of [0, 1]) for (const p of ring) { pos.push(p.x, y * h, p.z); nor.push(p.nx, 0, p.nz); uv.push(p.u, y) }
  const n = ring.length
  for (let i = 0; i < n; i++) {
    if ((i + 1) % (n / 4) === 0) continue // (the next side starts on the same point, with its own U)
    idx.push(i, i + 1, n + i, i + 1, n + i + 1, n + i)
  }
  for (const y of [0, 1]) {
    const c = pos.length / 3
    pos.push(0, y * h, 0); nor.push(0, y ? 1 : -1, 0); uv.push(0.1, y)
    for (const p of ring) { pos.push(p.x, y * h, p.z); nor.push(0, y ? 1 : -1, 0); uv.push(0.1, y) }
    for (let i = 0; i < n; i++) { const a = c + 1 + i, b = c + 1 + ((i + 1) % n); idx.push(...(y ? [c, a, b] : [c, b, a])) }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}

export class StickMesh {
  /** Shaft + knob tape, children of the stick bone. */
  readonly shaft = new THREE.Group()
  /** The blade, a child of the stick bone at the heel, re-oriented each frame. */
  readonly blade: THREE.Mesh
  readonly len: number
  /** The fine stick's dark outline: none up close, full at the broadcast camera. */
  private readonly hull: THREE.Mesh | null = null

  constructor(
    readonly look: StickLook,
    len: number,
    /** Blade azimuth about the shaft in the stick bone's rest frame (rad, from +X toward +Z). */
    readonly phi: number,
    /** The new skater's finer stick. */
    fine = false
  ) {
    this.len = len
    if (fine) {
      const g = finePieces()
      const part = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, h = 1): THREE.Mesh => {
        const o = new THREE.Mesh(geo, m)
        o.position.y = y
        o.scale.y = h
        o.frustumCulled = false
        this.shaft.add(o)
        return o
      }
      part(g.shaft, mat(look.shaft), 0.36, len - 0.4).castShadow = true
      part(g.grip, tapeMaterial(look.knobTape), len - 0.62)
      part(g.band, mat(look.accent), len * 0.3, len * 0.26)
      part(g.band, mat(look.shaft === WHITE ? BLACK : WHITE), len * 0.565, 0.035)
      part(g.band, mat(look.accent), len * 0.58, 0.09)
      this.hull = part(g.shaft, hullMat, 0.35, len - 0.38)
      this.shaft.name = 'stick-shaft'
      this.blade = new THREE.Mesh(bladeGeometry(), tapeMaterial(look.bladeTape))
      this.blade.castShadow = true
      this.blade.name = 'stick-blade'
      this.blade.frustumCulled = false
      return
    }
    if (!_shaftGeo) {
      _shaftGeo = roundedShaft(1)
    }
    const body = new THREE.Mesh(_shaftGeo, STICK_WEAR.on ? wornShaft(look.shaft, look.shaft === WHITE ? 0.6 : 0.5) : mat(look.shaft))
    body.scale.y = len - 0.36
    body.position.y = 0.36
    body.castShadow = true
    const knob = new THREE.Mesh(_shaftGeo, STICK_WEAR.on ? knobTape(look.knobTape === BLACK ? 0x2c2e32 : look.knobTape) : mat(look.knobTape))
    knob.scale.set(1.18, 0.42, 1.18)
    knob.position.y = len - 0.42
    const band = new THREE.Mesh(_shaftGeo, mat(look.accent))
    band.scale.set(1.04, 0.32, 1.04)
    band.position.y = len * 0.62
    this.shaft.add(body, knob, band)
    this.shaft.name = 'stick-shaft'
    this.blade = new THREE.Mesh(bladeGeometry(), tapeMaterial(look.bladeTape))
    this.blade.castShadow = true
    this.blade.name = 'stick-blade'
    for (const o of [body, knob, band, this.blade]) o.frustumCulled = false
  }

  private azimuth(mirrored: boolean): [number, number] {
    // a mirrored (right-shot) pose turns the stick a half-turn about its shaft
    // after the reflection (athlete.ts mirrorPose): the blade's azimuth flips in z
    return [Math.cos(this.phi), mirrored ? -Math.sin(this.phi) : Math.sin(this.phi)]
  }

  /**
   * The blade's world basis now: heel (origin), direction heel -> toe and the
   * concave face's normal (toward `fwd`, his front). Reads the stick bone's
   * world matrix (must be current).
   */
  bladeWorld(bone: THREE.Bone, mirrored: boolean, fwd: THREE.Vector3 | null, outHeel: THREE.Vector3, outDir: THREE.Vector3, outN?: THREE.Vector3): void {
    const [ax, az] = this.azimuth(mirrored)
    bone.getWorldQuaternion(_q)
    outHeel.setFromMatrixPosition(bone.matrixWorld)
    _wY.set(0, 1, 0).applyQuaternion(_q)
    _wa.set(ax, 0, az).applyQuaternion(_q)
    const b = levelBladeLocal(ax, az, _wY.y, _wa.y)
    outDir.set(b.x, b.y, b.z).applyQuaternion(_q).normalize()
    if (outN) {
      // the plane normal (a x Y), toward his front
      outN.set(az, 0, -ax).applyQuaternion(_q).normalize()
      if (fwd && outN.dot(fwd) < 0) outN.negate()
    }
  }

  /** The blade's centre on the ice (world ft). */
  bladeCentre(bone: THREE.Bone, mirrored: boolean, out: THREE.Vector3): THREE.Vector3 {
    this.bladeWorld(bone, mirrored, null, _heel, _b)
    return out.copy(_heel).addScaledVector(_b, BLADE_LEN_FT * 0.5).setY(Math.max(0, _heel.y + _b.y * BLADE_LEN_FT * 0.5))
  }

  /**
   * Pose the blade flat on the ice and keep the shaft at least SHAFT_MIN_PX
   * wide on screen. `pxPerFtAt1` = the camera's focal length in px (a 1 ft
   * object 1 ft away), 0 to skip the widening.
   */
  sync(bone: THREE.Bone, mirrored: boolean, fwd: THREE.Vector3, camera: THREE.Camera | null, pxPerFtAt1: number): void {
    bone.updateWorldMatrix(true, false)
    this.bladeWorld(bone, mirrored, fwd, _heel, _b, _n)
    // The blade stands on its edge: its face may lean no more than BLADE_LEAN_MAX off upright. The face
    // used to lie in the shaft's own plane, and with the shaft out to his side that leaned the blade 30 deg
    // in every hold and laid it FLAT on the ice while receiving a pass (70% of those frames): from the
    // broadcast camera it read as a slab kinked at the heel (the owner, 2026-12-05).
    {
      const up = _y.set(0, 1, 0).addScaledVector(_b, -_b.y).normalize()
      const lean = Math.asin(Math.max(-1, Math.min(1, _n.dot(up))))
      if (Math.abs(lean) > BLADE_LEAN_MAX) {
        const flatN = _cam.copy(_n).addScaledVector(up, -_n.dot(up))
        if (flatN.lengthSq() < 1e-6) flatN.crossVectors(_b, up)
        flatN.normalize()
        const c = Math.sign(lean) * BLADE_LEAN_MAX
        _n.copy(flatN).multiplyScalar(Math.cos(c)).addScaledVector(up, Math.sin(c))
      }
    }
    // world basis X = blade, Z = concave face normal, Y = Z x X -> local = bone^-1 * world
    _y.crossVectors(_n, _b).normalize()
    // A forehand normal on the opposite side used to rotate the entire
    // right-shot blade below the ice. Reflect only the face and toe curve.
    const face = _y.y < 0 ? -1 : 1
    _y.multiplyScalar(face)
    this.blade.scale.z = face
    _n.crossVectors(_b, _y).normalize()
    _m.makeBasis(_b, _y, _n)
    _q.setFromRotationMatrix(_m)
    bone.getWorldQuaternion(this.blade.quaternion).invert().multiply(_q)
    this.blade.position.set(0, 0, 0)
    let s = 1
    if (camera && pxPerFtAt1 > 0) {
      const d = _cam.setFromMatrixPosition(camera.matrixWorld).distanceTo(_heel.addScaledVector(_wY, this.len * 0.5))
      s = Math.min(SHAFT_MAX_WIDEN, Math.max(1, (SHAFT_MIN_PX * d) / (SHAFT_W_FT * pxPerFtAt1)))
    }
    this.shaft.scale.set(s, 1, s)
    if (this.hull) {
      const k = 1.02 + 0.48 * Math.min(1, Math.max(0, s - 1) / 0.5)
      this.hull.scale.x = this.hull.scale.z = k
    }
    fitHeel(this.blade.geometry, _wY.dot(_b), _wY.dot(_y), face * _wY.dot(_n), s)
  }
}

// Static props share the profile without a second draw. Bench sticks
// stand upright along Y. Fight gear lies flat along Z, curl facing up.
export function propStickGeometry(dropped: boolean): THREE.BufferGeometry {
  const blade = bladeGeometry()
  blade.deleteAttribute('color')
  const shaft = roundedShaft(STICK_LEN_FT - 0.36)
  shaft.translate(0, 0.36, 0)
  if (dropped) blade.rotateZ(-Math.PI / 4)
  else {
    fitHeel(blade, 0, 1, 0, 1)
    blade.rotateY(-Math.PI / 2)
  }
  const g = mergeGeometries([shaft, blade])!
  if (dropped) g.rotateX(-Math.PI / 2).translate(0, 0, STICK_LEN_FT / 2)
  return g
}
