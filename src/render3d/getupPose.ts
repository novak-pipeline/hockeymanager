/**
 * Getting up, keyed by hand (WORK-QUEUE 1d): the way a skater does it. Off his front: hands under him, onto his knees, one
 * skate planted, up over it, stick down. Off his back: he sits up, tucks a leg and rolls onto that knee over his free glove,
 * then the same one skate and up. The stick stays in his top hand all the way and the low hand takes it as he stands.
 *
 * Written for a left shot in his own frame (feet): +x his left, the stick's side; +z ahead; a right shot is the mirror image.
 * Pure: swingRig.ts keyDown puts it on the bones. The ragdoll (hitPhysics.ts) gathers him onto the first pose.
 */
import { keyTable, sampleKeys, type KeyTable } from './swingPose'

export type GetupKind = 'front' | 'back'
type Key = {
  u: number
  hip: number[] // x y z yaw
  pelvis: number[] // pitch (+ = face down), roll
  trunk: number[] // chest yaw, pitch, roll
  look: number[]
  back: number[] // the stick side's skate: x y z yaw toe-down
  front: number[]
  kneeBack: number[] // which way the knee points
  kneeFront: number[]
  grip: number[] // the top hand on the knob
  shaft: number[] // hand to blade
  toe: number[]
  prop: number[] // the low hand on the ice
  both: number // 1 = it is on the shaft
}

const SK = 0.77
/** One knee, one skate: both ways up go through it. */
const RISE: Key[] = [
  { u: 0.8, hip: [0.04, 1.8, -0.05, 0], pelvis: [0.3, 0], trunk: [0.05, 0.92, 0], look: [0.05, 0.1], back: [0.46, 0.52, -1.12, 0.05, 1.4], front: [-0.4, SK, 1.0, 0.02, 0], kneeBack: [0.1, -0.3, 1], kneeFront: [-0.2, 0.4, 1], grip: [-0.62, 2.15, 2.1], shaft: [0.72, -0.45, 0.5], toe: [0.85, 0.5, 0], prop: [0.8, 1.2, 1.9], both: 0.55 },
  { u: 1.04, hip: [-0.1, 2.24, 0.42, 0], pelvis: [0.42, 0], trunk: [0.05, 0.98, 0], look: [0, 0], back: [0.44, 0.95, -0.95, 0.05, 0.95], front: [-0.34, SK, 0.72, 0.02, 0], kneeBack: [0.1, 0, 1], kneeFront: [-0.2, 0.2, 1], grip: [-0.5, 2.5, 2.05], shaft: [0.62, -0.55, 0.56], toe: [0.85, 0.5, 0], prop: [0.5, 1.4, 1.5], both: 1 },
  { u: 1.42, hip: [0, 2.74, 0.08, 0], pelvis: [0.2, 0], trunk: [0.05, 0.66, 0], look: [0, 0], back: [0.44, SK, -0.3, 0.08, 0], front: [-0.42, SK, 0.28, -0.05, 0], kneeBack: [0.22, 0, 1], kneeFront: [-0.22, 0, 1], grip: [-0.36, 2.95, 1.55], shaft: [0.55, -0.62, 0.55], toe: [0.85, 0.5, 0], prop: [0.5, 1.8, 1.4], both: 1 },
]
const FRONT: Key[] = [
  // chest on the ice, forearms under him, looking up
  { u: 0, hip: [0, 0.52, -0.1, 0], pelvis: [1.45, 0], trunk: [0, 1.22, 0], look: [0, 0.75], back: [0.45, 0.42, -2.6, 0.1, 1.6], front: [-0.45, 0.42, -2.55, -0.1, 1.6], kneeBack: [0.15, -1, 0.1], kneeFront: [-0.15, -1, 0.1], grip: [-0.85, 0.25, 2.15], shaft: [0.5, -0.02, 0.85], toe: [0.85, 0.3, -0.5], prop: [0.95, 0.24, 1.95], both: 0 },
  // the arms push, the knees come under
  { u: 0.3, hip: [0, 1.12, -0.35, 0], pelvis: [1.2, 0], trunk: [0, 1.12, 0], look: [0, 0.6], back: [0.45, 0.45, -2.25, 0.08, 1.55], front: [-0.45, 0.45, -2.1, -0.08, 1.55], kneeBack: [0.12, -1, 0.5], kneeFront: [-0.12, -1, 0.5], grip: [-0.8, 0.25, 1.95], shaft: [0.5, -0.02, 0.85], toe: [0.85, 0.35, -0.5], prop: [0.85, 0.24, 1.75], both: 0 },
  { u: 0.5, hip: [0.06, 1.7, -0.4, 0], pelvis: [0.8, 0], trunk: [0.05, 1.15, 0], look: [0, 0.4], back: [0.46, 0.5, -1.5, 0.05, 1.45], front: [-0.45, 0.66, -1.05, 0, 1.1], kneeBack: [0.1, -0.5, 1], kneeFront: [-0.15, 0.1, 1], grip: [-0.95, 0.5, 1.8], shaft: [0.5, -0.08, 0.85], toe: [0.85, 0.42, -0.3], prop: [0.8, 0.24, 1.55], both: 0 },
  // the free leg swings through
  { u: 0.66, hip: [0.1, 1.82, -0.22, 0], pelvis: [0.5, 0], trunk: [0.08, 1.05, 0.05], look: [0.05, 0.2], back: [0.46, 0.52, -1.25, 0.05, 1.42], front: [-0.47, 1.0, 0.25, 0, 0.35], kneeBack: [0.1, -0.4, 1], kneeFront: [-0.3, 0.4, 1], grip: [-1.0, 1.35, 2.0], shaft: [0.55, -0.28, 0.8], toe: [0.85, 0.48, -0.1], prop: [0.72, 0.5, 1.5], both: 0 },
  ...RISE,
]
const BACK: Key[] = [
  // on his back, head up, knees bent, the stick out beside him
  { u: 0, hip: [0, 0.5, 0, 0], pelvis: [-1.25, 0], trunk: [0, -0.95, 0], look: [0, -0.3], back: [0.5, 0.62, 1.75, 0.15, -0.7], front: [-0.45, 0.62, 1.9, -0.15, -0.7], kneeBack: [0.2, 1, 0], kneeFront: [-0.2, 1, 0], grip: [-1.2, 0.35, 0.5], shaft: [-0.18, -0.05, 1], toe: [0.4, 0.9, 0], prop: [1.35, 0.24, -0.9], both: 0 },
  // sits up over the free glove, the stick side's leg folding under
  { u: 0.3, hip: [0.02, 0.55, 0.05, 0.1], pelvis: [-0.35, 0.1], trunk: [0.2, 0.4, 0.2], look: [0.05, 0.2], back: [0.72, 0.5, 0.9, 0.7, 0.3], front: [-0.42, SK, 1.45, -0.05, -0.1], kneeBack: [1, 0.5, 0.4], kneeFront: [-0.2, 1, 0.3], grip: [-1.3, 1.0, 1.35], shaft: [-0.02, -0.18, 1], toe: [0.6, 0.8, 0], prop: [1.55, 0.24, 0.15], both: 0 },
  // rolled onto that knee
  { u: 0.54, hip: [0.2, 1.22, 0.05, 0.12], pelvis: [0.25, 0.2], trunk: [0.25, 0.95, 0.3], look: [0.1, 0.3], back: [0.82, 0.48, -0.55, 0.45, 1.2], front: [-0.42, SK, 1.2, 0, 0], kneeBack: [0.55, -0.4, 1], kneeFront: [-0.2, 0.8, 0.6], grip: [-1.05, 1.5, 1.95], shaft: [0.3, -0.3, 0.9], toe: [0.75, 0.6, 0], prop: [1.45, 0.24, 1.2], both: 0 },
  ...RISE,
]
const flat = (k: Key): number[] => [...k.hip, ...k.pelvis, ...k.trunk, ...k.look, ...k.back, ...k.front, ...k.kneeBack, ...k.kneeFront, ...k.grip, ...k.shaft, ...k.toe, ...k.prop, k.both]
const table = (keys: Key[]): KeyTable => keyTable(keys.map((k) => k.u), keys.map(flat))
const TABLE: Record<GetupKind, KeyTable> = { front: table(FRONT), back: table(BACK) }

/** From the pose the ragdoll gathers him onto until he skates (s at rate 1), how long the skating takes to have him back, and how long before the ragdoll lets go he starts. */
export const GETUP = { len: 1.42, outS: 0.4, leadS: 0.12 } as const

export type GetupPose = Omit<Key, 'u'> & { /** 0..1: how much of him is still the get-up's. */ w: number; /** 0..1: the low hand is on a rail (climb.ts), not on the ice. */ rail?: number }

/** Come to rest on his knees (chest over `chestFt`), he starts there: `skip` s into the way up off his front, and `sooner` s before a man flat on the ice would. */
export const KNEELING = { chestFt: 1.75, skip: 0.42, sooner: 0.4 } as const

/** The pose `u` seconds into getting up (before 0 = the first one), or null once he is up. */
export function getupPose(kind: GetupKind, u: number): GetupPose | null {
  if (u >= GETUP.len) return null
  const f = sampleKeys(TABLE[kind], u)
  let at = 0
  const take = (n: number): number[] => f.slice(at, (at += n))
  const x = Math.min(1, (GETUP.len - u) / GETUP.outS)
  return {
    hip: take(4), pelvis: take(2), trunk: take(3), look: take(2), back: take(5), front: take(5), kneeBack: take(3), kneeFront: take(3),
    grip: take(3), shaft: take(3), toe: take(3), prop: take(3), both: take(1)[0]!, w: x * x * (3 - 2 * x),
  }
}
