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

/** Heel to knob (ft): a 1.52 m stick reaches about the chin of a player on skates. */
export const STICK_LEN_FT = 5.0
/** Blade length heel to toe, height, thickness (ft). */
export const BLADE_LEN_FT = 0.98
export const BLADE_H_FT = 0.24
export const BLADE_T_FT = 0.055
/** The blade runs this far back past the heel, under the shaft (ft). */
export const HOSEL_BACK_FT = 0.09
/** Shaft cross-section (ft): ~1.1 x 0.8 in. */
export const SHAFT_W_FT = 0.09
export const SHAFT_D_FT = 0.068
/** The shaft is never drawn thinner than this many screen pixels (widened at distance), nor widened past MAX. */
// The back-face hull adds another 50% to the projected width.
export const SHAFT_MIN_PX = 1.35
export const SHAFT_MAX_WIDEN = 2.6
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

function bladeGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(BLADE_LEN_FT, BLADE_H_FT, BLADE_T_FT, 10, 2, 1)
  // (the blade starts a little BEHIND the heel and the shaft runs down into it: a notch showed between the
  // two when the blade turned on the heel - the owner, 2026-12-05)
  g.translate(BLADE_LEN_FT / 2 - HOSEL_BACK_FT, BLADE_H_FT / 2, 0)
  const p = g.getAttribute('position') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const u = Math.min(1, Math.max(0, (p.getX(i) + HOSEL_BACK_FT) / BLADE_LEN_FT))
    // rounded toe: the top edge drops over the last quarter
    const s = u < 0.72 ? 0 : (u - 0.72) / 0.28
    const y = p.getY(i) * (1 - 0.35 * s * s)
    // a mid curve, concave on the +Z (forehand) face
    const z = p.getZ(i) + 0.075 * u * u
    // the heel rises a touch into the hosel
    // (no horn rising at the heel: it stood upright beside a leaning shaft and left a V of daylight between them)
    p.setXYZ(i, p.getX(i), y, z)
  }
  g.computeVertexNormals()
  return g
}

let _bladeGeo: THREE.BufferGeometry | null = null
let _shaftGeo: THREE.BufferGeometry | null = null
const mats = new Map<number, THREE.MeshStandardMaterial>()
const hullMat = new THREE.MeshBasicMaterial({ color: 0x14171d, side: THREE.BackSide })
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

export class StickMesh {
  /** Shaft + knob tape (+ an outline hull), children of the stick bone. */
  readonly shaft = new THREE.Group()
  /** The blade, a child of the stick bone at the heel, re-oriented each frame. */
  readonly blade: THREE.Mesh
  readonly len: number

  constructor(
    readonly look: StickLook,
    len: number,
    /** Blade azimuth about the shaft in the stick bone's rest frame (rad, from +X toward +Z). */
    readonly phi: number
  ) {
    this.len = len
    if (!_shaftGeo) {
      _shaftGeo = new THREE.BoxGeometry(SHAFT_W_FT, 1, SHAFT_D_FT)
      _shaftGeo.translate(0, 0.5, 0)
    }
    const shaftLen = len - 0.05
    const body = new THREE.Mesh(_shaftGeo, mat(look.shaft))
    body.scale.y = shaftLen + 0.05
    body.position.y = 0
    body.castShadow = true
    const knob = new THREE.Mesh(_shaftGeo, mat(look.knobTape))
    knob.scale.set(1.18, 0.42, 1.18)
    knob.position.y = len - 0.42
    const band = new THREE.Mesh(_shaftGeo, mat(look.accent))
    band.scale.set(1.04, 0.32, 1.04)
    band.position.y = len * 0.62
    const hull = new THREE.Mesh(_shaftGeo, hullMat)
    hull.scale.set(1.5, len, 1.5)
    hull.position.y = 0.02
    // the hosel: the foot of the shaft swells into a block the blade's heel sits inside, whatever way the blade
    // is turned on the ice (the blade is re-posed every frame; the shaft is not)
    const hosel = new THREE.Mesh(_shaftGeo, mat(look.bladeTape))
    hosel.scale.set(1.5, 0.3, 1.5)
    hosel.position.y = -0.01
    hosel.castShadow = true
    this.shaft.add(body, knob, band, hull, hosel)
    this.shaft.name = 'stick-shaft'
    if (!_bladeGeo) _bladeGeo = bladeGeometry()
    this.blade = new THREE.Mesh(_bladeGeo, mat(look.bladeTape))
    this.blade.castShadow = true
    this.blade.name = 'stick-blade'
    for (const o of [body, knob, band, hull, hosel, this.blade]) o.frustumCulled = false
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
  }
}
