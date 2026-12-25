/**
 * Over the bench boards, keyed by hand: a glove on the rail, the stick in the other hand, and either one leg up and over, his seat across the
 * rail, the other leg after it, or both legs at once. It used to be a hop: his whole skating body lifted over at 16 ft/s, a fifth of a second.
 *
 * Written for a left shot in his own frame (feet): +x his left (the stick's side), +z the way he goes; a right shot is the mirror image.
 * Hands on the rail and skates are placed from the BOARDS, not from him: however fast he comes to them, the glove stays on the rail and
 * the skates go over it. Pure: swingRig.ts keyDown puts it on the bones.
 */
import { keyTable, sampleKeys, type KeyTable } from './swingPose'
import type { GetupPose } from './getupPose'

export type ClimbWay = 'off' | 'on'
/** One leg after the other over the rail, or both together. */
export type ClimbMove = 'step' | 'both'
type Key = {
  t: number // s
  at: number // his middle, from the face of the boards
  hip: number // height of his hips
  pelvis: number[] // pitch, roll
  trunk: number[] // chest yaw, pitch, roll
  look: number[]
  back: number[] // the stick side's skate: x y z yaw toe-down
  front: number[]
  kneeBack: number[]
  kneeFront: number[]
  prop: number[] // the hand on the rail
  grip: number[] // the top hand on the knob, z from his middle
  shaft: number[]
}

/** The boards, from their face on the ice: how thick they are, how high the rail (arena.ts). */
export const BOARDS = { thick: 0.75, top: 3.62 } as const
/** The ankle over ice he stands on, and over the bench's floor. */
const ICE = 0.77, FLOOR = ICE + 0.6
/** The glove on the rail. */
const RAIL = BOARDS.top + 0.06
const fwd = [0.2, 0, 1], fwdF = [-0.2, 0, 1]

const COME: Key[] = [
  { t: -0.25, at: -5.6, hip: 2.72, pelvis: [0.3, 0], trunk: [0, 0.62, 0], look: [0, 0.1], back: [0.42, ICE, -5.9, 0.05, 0], front: [-0.42, ICE, -5.3, -0.05, 0], kneeBack: fwd, kneeFront: fwdF, prop: [0.7, 3.3, -4.4], grip: [-0.4, 3.1, 1.2], shaft: [0.45, -0.35, 0.8] },
  { t: 0, at: -2.7, hip: 2.7, pelvis: [0.3, 0], trunk: [0, 0.6, 0], look: [0, 0.1], back: [0.42, ICE, -3.0, 0.05, 0], front: [-0.42, ICE, -2.5, -0.05, 0], kneeBack: fwd, kneeFront: fwdF, prop: [0.75, 3.8, -0.9], grip: [-0.4, 3.35, 1.2], shaft: [0.5, 0, 0.8] },
]
const BENCH = { hip: 3.4, pelvis: [0.12, 0], trunk: [0, 0.35, 0], look: [0, 0.15], kneeBack: fwd, kneeFront: fwdF, grip: [-0.4, 4.1, 0.95], shaft: [0.35, 0.35, 0.85] }

const OFF: Record<ClimbMove, Key[]> = {
  step: [
    ...COME,
    // the hand is on the rail, the knees give
    { t: 0.2, at: -1.6, hip: 2.5, pelvis: [0.3, 0], trunk: [0, 0.75, 0.05], look: [0, 0.2], back: [0.45, 1.1, -1.75, 0.05, 0.5], front: [-0.4, ICE, -1.25, -0.05, 0], kneeBack: [0.3, 0.2, 1], kneeFront: [-0.6, 0, 1], prop: [0.85, RAIL, 0.35], grip: [-0.45, 4.0, 1.0], shaft: [0.5, 0.3, 0.75] },
    { t: 0.33, at: -1.15, hip: 3.1, pelvis: [0.25, -0.1], trunk: [0.05, 0.85, 0.1], look: [0, 0.25], back: [0.85, 4.05, -1.1, 0.15, 0.2], front: [-0.36, 1.0, -1.25, 0, 0.4], kneeBack: [1.2, 0.9, -0.3], kneeFront: [-0.7, 0, 0.8], prop: [0.88, RAIL, 0.35], grip: [-0.5, 4.3, 0.85], shaft: [0.5, 0.45, 0.65] },
    // the stick side's leg goes up and over
    { t: 0.44, at: -0.55, hip: 3.75, pelvis: [0.2, -0.12], trunk: [0.05, 0.95, 0.1], look: [0, 0.25], back: [0.85, 4.55, 0.2, 0.2, 0.1], front: [-0.36, 1.9, -1.3, 0, 0.8], kneeBack: [0.5, 1, 0.4], kneeFront: [-1, 0, 0.2], prop: [0.88, RAIL, 0.35], grip: [-0.55, 4.6, 0.8], shaft: [0.5, 0.45, 0.65] },
    // his seat on the rail
    { t: 0.6, at: 0.35, hip: 4.25, pelvis: [0.12, -0.03], trunk: [0.05, 1.1, 0.08], look: [0, 0.3], back: [0.7, 3.5, 1.6, 0.1, 0.2], front: [-0.6, 4.0, -1.05, 0, 0.7], kneeBack: [0.3, 0.8, 0.8], kneeFront: [-1, 0.3, 0], prop: [0.88, RAIL, 0.35], grip: [-0.55, 4.9, 0.8], shaft: [0.45, 0.4, 0.7] },
    // the other leg after it
    { t: 0.76, at: 1.0, hip: 4.1, pelvis: [0.12, 0.1], trunk: [0, 1.1, 0.05], look: [0, 0.3], back: [0.52, 2.3, 1.75, 0.05, 0.15], front: [-0.75, 4.55, 0.35, -0.15, 0.15], kneeBack: [0.2, 0.2, 1], kneeFront: [-0.7, 1, 0.4], prop: [0.82, RAIL, 0.4], grip: [-0.5, 4.7, 0.9], shaft: [0.45, 0.35, 0.75] },
    { t: 0.92, at: 1.75, hip: 3.4, pelvis: [0.18, 0], trunk: [0, 0.7, 0], look: [0, 0.2], back: [0.42, FLOOR, 1.85, 0.05, 0], front: [-0.5, 3.15, 1.95, -0.05, 0.1], kneeBack: fwd, kneeFront: [-0.3, 0.3, 1], prop: [0.72, RAIL, 0.7], grip: [-0.45, 4.2, 0.95], shaft: [0.4, 0.35, 0.8] },
    { ...BENCH, t: 1.05, at: 2.4, back: [0.4, FLOOR, 2.3, 0.05, 0], front: [-0.4, FLOOR, 2.5, -0.05, 0], prop: [0.6, 3.8, 1.9] },
  ],
  both: [
    ...COME,
    { t: 0.2, at: -1.65, hip: 2.4, pelvis: [0.35, 0], trunk: [0, 0.8, 0.05], look: [0, 0.2], back: [0.4, ICE, -1.55, 0.05, 0], front: [-0.4, ICE, -1.2, -0.05, 0], kneeBack: [0.6, 0, 1], kneeFront: [-0.6, 0, 1], prop: [0.85, RAIL, 0.35], grip: [-0.45, 4.0, 1.0], shaft: [0.5, 0.3, 0.75] },
    // off both skates, his weight on the hand
    { t: 0.36, at: -0.95, hip: 3.6, pelvis: [0.3, 0.1], trunk: [0.05, 0.95, 0.15], look: [0, 0.25], back: [0.1, 2.3, -1.4, -0.1, 0.9], front: [-0.6, 2.5, -1.4, -0.1, 0.9], kneeBack: [-0.6, 0.3, 0.6], kneeFront: [-0.9, 0.2, 0.4], prop: [0.9, RAIL, 0.35], grip: [-0.5, 4.5, 0.85], shaft: [0.45, 0.45, 0.65] },
    { t: 0.47, at: -0.1, hip: 4.4, pelvis: [0.3, 0.2], trunk: [0.05, 1.15, 0.15], look: [0, 0.3], back: [-0.25, 4.45, -0.85, -0.2, 0.3], front: [-0.95, 4.6, -0.7, -0.2, 0.3], kneeBack: [-0.3, 0.9, 0.7], kneeFront: [-0.7, 0.9, 0.6], prop: [0.9, RAIL, 0.35], grip: [-0.55, 5.1, 0.8], shaft: [0.45, 0.45, 0.65] },
    // both legs over beside him
    { t: 0.6, at: 0.5, hip: 4.4, pelvis: [0.2, 0.2], trunk: [0, 1.3, 0.15], look: [0, 0.3], back: [-0.2, 4.5, 0.8, -0.1, 0.1], front: [-0.95, 4.6, 0.9, -0.15, 0.1], kneeBack: [-0.2, 1, 0.6], kneeFront: [-0.6, 1, 0.5], prop: [0.88, RAIL, 0.4], grip: [-0.5, 5.1, 0.85], shaft: [0.45, 0.4, 0.7] },
    { t: 0.73, at: 1.15, hip: 4.0, pelvis: [0.15, 0.08], trunk: [0, 1.2, 0.1], look: [0, 0.25], back: [0.15, 3.1, 1.75, 0, 0.15], front: [-0.65, 3.2, 1.85, -0.05, 0.15], kneeBack: [0.1, 0.4, 1], kneeFront: [-0.3, 0.4, 1], prop: [0.82, RAIL, 0.45], grip: [-0.5, 4.7, 0.9], shaft: [0.42, 0.35, 0.75] },
    { t: 0.88, at: 1.85, hip: 3.1, pelvis: [0.25, 0], trunk: [0, 0.65, 0], look: [0, 0.2], back: [0.4, FLOOR, 1.75, 0.05, 0], front: [-0.42, FLOOR, 2.05, -0.05, 0], kneeBack: fwd, kneeFront: fwdF, prop: [0.72, RAIL, 0.7], grip: [-0.45, 4.0, 0.95], shaft: [0.4, 0.35, 0.8] },
    { ...BENCH, t: 1.05, at: 2.4, back: [0.4, FLOOR, 2.3, 0.05, 0], front: [-0.4, FLOOR, 2.5, -0.05, 0], prop: [0.6, 3.8, 1.9] },
  ],
}

const WAIT: Key = { ...BENCH, t: 0, at: -2.4, back: [0.4, FLOOR, -2.5, 0.05, 0], front: [-0.4, FLOOR, -2.3, -0.05, 0], prop: [0.7, RAIL, -0.75] }
const SKATES: Key = { t: 1.1, at: 3.7, hip: 2.7, pelvis: [0.28, 0], trunk: [0, 0.6, 0], look: [0, 0.1], back: [0.42, ICE, 3.4, 0.05, 0], front: [-0.42, ICE, 4.0, -0.05, 0], kneeBack: fwd, kneeFront: fwdF, prop: [0.3, 2.3, 5.0], grip: [-0.36, 2.95, 1.45], shaft: [0.5, -0.6, 0.6] }

const ON: Record<ClimbMove, Key[]> = {
  step: [
    WAIT,
    { t: 0.17, at: -2.0, hip: 3.35, pelvis: [0.2, 0.05], trunk: [0, 0.65, 0], look: [0, 0.25], back: [0.4, FLOOR, -2.05, 0.05, 0.1], front: [-0.6, 3.95, -1.75, -0.1, 0.2], kneeBack: fwd, kneeFront: [-1, 0.8, 0.2], prop: [0.82, RAIL, -0.4], grip: [-0.5, 4.3, 0.95], shaft: [0.35, 0.3, 0.85] },
    // the far leg up and over
    { t: 0.32, at: -1.4, hip: 3.85, pelvis: [0.15, 0.12], trunk: [0, 0.85, -0.05], look: [0, 0.3], back: [0.36, 1.95, -1.85, 0, 0.6], front: [-0.8, 4.55, -0.45, -0.2, 0.1], kneeBack: [0.9, 0, 0.5], kneeFront: [-0.6, 1, 0.4], prop: [0.88, RAIL, -0.38], grip: [-0.55, 4.7, 0.9], shaft: [0.35, 0.25, 0.9] },
    // his seat on the rail
    { t: 0.47, at: -0.5, hip: 4.25, pelvis: [0.1, 0.03], trunk: [0, 1.0, 0], look: [0, 0.35], back: [0.6, 4.05, -1.75, 0.1, 0.7], front: [-0.65, 3.4, 0.95, -0.05, 0.2], kneeBack: [1, 0.3, 0], kneeFront: [-0.3, 0.8, 0.8], prop: [0.9, RAIL, -0.36], grip: [-0.5, 4.8, 0.95], shaft: [0.35, 0.05, 0.95] },
    { t: 0.62, at: 0.35, hip: 4.0, pelvis: [0.12, -0.1], trunk: [0, 1.0, 0.05], look: [0, 0.3], back: [0.78, 4.55, -0.4, 0.15, 0.15], front: [-0.48, 2.1, 1.0, -0.05, 0.1], kneeBack: [0.7, 1, 0.4], kneeFront: [-0.2, 0.2, 1], prop: [0.88, RAIL, -0.35], grip: [-0.45, 4.2, 1.0], shaft: [0.35, -0.2, 0.92] },
    // down on one skate, the knee takes it, the other comes down behind
    { t: 0.71, at: 0.95, hip: 3.35, pelvis: [0.2, -0.05], trunk: [0, 0.9, 0], look: [0, 0.25], back: [0.7, 4.0, 0.65, 0.1, 0.4], front: [-0.42, 1.25, 1.4, -0.05, 0.05], kneeBack: [0.7, 0.7, 0.8], kneeFront: fwdF, prop: [0.82, RAIL, -0.3], grip: [-0.42, 3.7, 1.1], shaft: [0.38, -0.35, 0.86] },
    { t: 0.8, at: 1.5, hip: 2.72, pelvis: [0.28, 0], trunk: [0, 0.65, 0], look: [0, 0.2], back: [0.5, 2.45, 0.95, 0.05, 0.75], front: [-0.36, ICE, 1.75, -0.05, 0], kneeBack: [0.4, 0, 1], kneeFront: fwdF, prop: [0.75, 3.7, 0.3], grip: [-0.4, 3.2, 1.2], shaft: [0.4, -0.45, 0.8] },
    { t: 0.95, at: 2.6, hip: 2.55, pelvis: [0.3, 0], trunk: [0, 0.65, 0], look: [0, 0.15], back: [0.46, ICE + 0.1, 2.05, 0.05, 0.1], front: [-0.4, ICE, 2.95, -0.05, 0], kneeBack: fwd, kneeFront: fwdF, prop: [0.5, 3.0, 3.4], grip: [-0.38, 3.0, 1.35], shaft: [0.45, -0.55, 0.7] },
    SKATES,
  ],
  both: [
    WAIT,
    { t: 0.2, at: -2.05, hip: 3.05, pelvis: [0.3, 0], trunk: [0, 0.75, 0], look: [0, 0.25], back: [0.38, FLOOR, -2.05, 0.05, 0], front: [-0.38, FLOOR, -1.8, -0.05, 0], kneeBack: [0.8, 0, 0.8], kneeFront: [-0.8, 0, 0.8], prop: [0.85, RAIL, -0.4], grip: [-0.45, 4.2, 1.0], shaft: [0.35, 0.3, 0.85] },
    // up off both skates
    { t: 0.34, at: -1.45, hip: 4.1, pelvis: [0.2, 0.08], trunk: [0, 0.9, 0.05], look: [0, 0.3], back: [0.2, 2.9, -1.85, 0, 0.8], front: [-0.5, 3.0, -1.85, -0.05, 0.8], kneeBack: [0.8, 0.2, 0.5], kneeFront: [-0.8, 0.2, 0.5], prop: [0.9, RAIL, -0.38], grip: [-0.5, 4.8, 0.95], shaft: [0.35, 0.3, 0.85] },
    { t: 0.44, at: -0.9, hip: 4.4, pelvis: [0.05, 0.12], trunk: [0, 1.05, 0.08], look: [0, 0.35], back: [0, 4.45, -1.5, 0, 0.3], front: [-0.75, 4.55, -1.4, -0.1, 0.3], kneeBack: [-0.1, 1, 0.6], kneeFront: [-0.5, 1, 0.5], prop: [0.9, RAIL, -0.37], grip: [-0.5, 5.0, 0.95], shaft: [0.35, 0.2, 0.9] },
    // sitting on the rail, both legs over
    { t: 0.55, at: -0.3, hip: 4.3, pelvis: [-0.05, 0.08], trunk: [0, 1.15, 0.08], look: [0, 0.4], back: [0.1, 4.45, 0.1, 0, 0], front: [-0.65, 4.5, 0.2, -0.05, 0], kneeBack: [0, 1, 0.5], kneeFront: [-0.4, 1, 0.4], prop: [0.88, RAIL, -0.36], grip: [-0.5, 4.8, 1.0], shaft: [0.35, 0, 0.95] },
    { t: 0.67, at: 0.42, hip: 3.78, pelvis: [0.05, 0.02], trunk: [0, 0.95, 0], look: [0, 0.35], back: [0.32, 2.7, 1.15, 0, 0.1], front: [-0.42, 2.7, 1.25, -0.05, 0.1], kneeBack: [0.1, 0.4, 1], kneeFront: [-0.2, 0.4, 1], prop: [0.85, RAIL, -0.35], grip: [-0.45, 4.1, 1.05], shaft: [0.35, -0.25, 0.92] },
    // down on both skates, the knees take it
    { t: 0.8, at: 1.35, hip: 2.62, pelvis: [0.32, 0], trunk: [0, 0.65, 0], look: [0, 0.2], back: [0.44, ICE, 1.1, 0.05, 0], front: [-0.42, ICE, 1.7, -0.05, 0], kneeBack: fwd, kneeFront: fwdF, prop: [0.7, 3.5, 0.6], grip: [-0.4, 3.1, 1.25], shaft: [0.4, -0.5, 0.75] },
    SKATES,
  ],
}

const flat = (k: Key): number[] => [k.at, k.hip, ...k.pelvis, ...k.trunk, ...k.look, ...k.back, ...k.front, ...k.kneeBack, ...k.kneeFront, ...k.prop, ...k.grip, ...k.shaft]
const table = (keys: Key[]): KeyTable => keyTable(keys.map((k) => k.t), keys.map(flat))
const TABLE: Record<ClimbWay, Record<ClimbMove, KeyTable>> = { off: { step: table(OFF.step), both: table(OFF.both) }, on: { step: table(ON.step), both: table(ON.both) } }

/**
 * `startFt` before the boards he begins to climb off. `downS`: his skates are on the bench's floor (off) or on the ice (on).
 * `leadS`: how long before the play has him on the ice he starts over: he lands as it does. `inS`, `outS`: the skating hands over to it and back.
 */
export const CLIMB = { startFt: 2.7, downS: { off: 0.98, on: 0.8 }, leadS: 0.75, inS: 0.3, outS: 0.28 } as const

/** Which way he goes over this time (about two in three step over). */
export function climbMove(id: string, t: number): ClimbMove {
  let h = Math.round(t * 10) | 0
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 0x01000193)
  return ((h ^ (h >>> 15)) >>> 0) % 3 === 0 ? 'both' : 'step'
}

/** Where his middle is `t` seconds into it (ft past the face of the boards, the way he goes), and how fast it goes. */
export function climbAt(way: ClimbWay, move: ClimbMove, t: number): { at: number; v: number } {
  const z = (s: number): number => sampleKeys(TABLE[way][move], s)[0]!
  const e = 0.005
  return { at: z(t), v: (z(t + e) - z(t - e)) / (2 * e) }
}

/** 0..1: his glove is on the rail. */
const holds = (way: ClimbWay, t: number): number => {
  const ramp = (a: number, b: number): number => { const x = Math.min(1, Math.max(0, (t - a) / (b - a))); return x * x * (3 - 2 * x) }
  return way === 'off' ? ramp(0.02, 0.18) * (1 - ramp(0.74, 0.92)) : 1 - ramp(0.66, 0.8)
}

/** His pose `t` seconds into it, or null once he is over. `at`: where his middle really is (ft past the boards): the rail stays where it is. */
export function climbPose(way: ClimbWay, move: ClimbMove, t: number, at?: number): GetupPose | null {
  if (t < 0 || t >= CLIMB.downS[way] + (way === 'on' ? CLIMB.outS : 0)) return null
  const f = sampleKeys(TABLE[way][move], t)
  let i = 0
  const take = (n: number): number[] => f.slice(i, (i += n))
  const own = take(1)[0]!
  // (his skates are his own again once they are on the ice)
  const from = way === 'on' && t >= CLIMB.downS.on ? own : at ?? own
  const near = (p: number[]): number[] => { p[2]! -= from; return p }
  const hip = [0, take(1)[0]!, 0, 0]
  const x = way === 'off' ? Math.min(1, t / CLIMB.inS) : Math.min(1, (CLIMB.downS.on + CLIMB.outS - t) / CLIMB.outS)
  return {
    hip, pelvis: take(2), trunk: take(3), look: take(2), back: near(take(5)), front: near(take(5)), kneeBack: take(3), kneeFront: take(3),
    prop: near(take(3)), grip: take(3), shaft: take(3), toe: [0.85, 0.5, 0],
    // (the hand leaves the rail for the shaft again as he skates off)
    both: way === 'on' ? Math.min(1, Math.max(0, (t - CLIMB.downS.on) / 0.14)) : 0,
    w: x * x * (3 - 2 * x),
    rail: holds(way, t),
  }
}
