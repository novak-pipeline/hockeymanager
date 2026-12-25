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
  kneeBack?: number[] // the way a knee points
  kneeFront?: number[]
  turns?: number[] // ... or both knees as turns about their own legs from the way they bend by themselves (minus is out for the stick side's, plus for the other)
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
    { t: 0.2, at: -1.6, hip: 2.91, pelvis: [0.3, 0], trunk: [0, 0.75, 0.05], look: [0, 0.2], back: [1.09, 1.76, -1.85, 0.05, 0.5], front: [-0.39, 0.77, -1.37, -0.05, 0], turns: [-0.62, 0.68], prop: [0.85, RAIL, 0.35], grip: [-0.45, 4.0, 1.0], shaft: [0.5, 0.3, 0.75] },
    { t: 0.33, at: -1.15, hip: 3.37, pelvis: [0.25, -0.1], trunk: [0.05, 0.85, 0.1], look: [0, 0.25], back: [1.49, 3.61, -1.2, 0.15, 0.2], front: [-0.34, 1.12, -1.28, 0, 0.4], turns: [-0.43, 1.36], prop: [0.88, RAIL, 0.35], grip: [-0.5, 4.3, 0.85], shaft: [0.5, 0.45, 0.65] },
    // the stick side's leg goes up and over
    { t: 0.44, at: -0.55, hip: 3.78, pelvis: [0.2, -0.12], trunk: [0.05, 0.95, 0.1], look: [0, 0.25], back: [1.2, 4.64, -0.01, 0.2, 0.1], front: [-0.43, 2.04, -1.36, 0, 0.8], turns: [0.35, 1.78], prop: [0.88, RAIL, 0.35], grip: [-0.55, 4.6, 0.8], shaft: [0.5, 0.45, 0.65] },
    // his seat on the rail
    { t: 0.6, at: 0.35, hip: 4.19, pelvis: [0.12, -0.03], trunk: [0.05, 1.1, 0.08], look: [0, 0.3], back: [0.72, 3.71, 1.52, 0.1, 0.2], front: [-0.7, 3.91, -0.88, 0, 0.7], turns: [1.09, 1.89], prop: [0.88, RAIL, 0.35], grip: [-0.55, 4.9, 0.8], shaft: [0.45, 0.4, 0.7] },
    // the other leg after it
    { t: 0.76, at: 1.0, hip: 4.06, pelvis: [0.12, 0.1], trunk: [0, 1.1, 0.05], look: [0, 0.3], back: [0.5, 2.28, 1.82, 0.05, 0.15], front: [-0.94, 4.68, 0.51, -0.15, 0.15], turns: [0.88, 1.2], prop: [0.82, RAIL, 0.4], grip: [-0.5, 4.7, 0.9], shaft: [0.45, 0.35, 0.75] },
    { t: 0.92, at: 1.75, hip: 3.48, pelvis: [0.18, 0], trunk: [0, 0.7, 0], look: [0, 0.2], back: [0.42, 1.43, 1.87, 0.05, 0], front: [-0.78, 3.12, 1.94, -0.05, 0.1], turns: [0.26, -0.09], prop: [0.72, RAIL, 0.7], grip: [-0.45, 4.2, 0.95], shaft: [0.4, 0.35, 0.8] },
    { ...BENCH, t: 1.05, at: 2.4, back: [0.4, FLOOR, 2.3, 0.05, 0], front: [-0.4, FLOOR, 2.5, -0.05, 0], prop: [0.6, 3.8, 1.9] },
  ],
  both: [
    ...COME,
    { t: 0.2, at: -1.65, hip: 2.8, pelvis: [0.35, 0], trunk: [0, 0.8, 0.05], look: [0, 0.2], back: [0.39, 0.93, -1.7, 0.05, 0], front: [-0.47, 1.03, -1.47, -0.05, 0], turns: [0.79, 0.72], prop: [0.85, RAIL, 0.35], grip: [-0.45, 4.0, 1.0], shaft: [0.5, 0.3, 0.75] },
    // off both skates, his weight on the hand
    { t: 0.36, at: -0.95, hip: 3.56, pelvis: [0.3, 0.1], trunk: [0.05, 0.95, 0.15], look: [0, 0.25], back: [0.03, 2.66, -1.5, -0.1, 0.9], front: [-0.73, 2.98, -1.23, -0.1, 0.9], turns: [1.21, 0.96], prop: [0.9, RAIL, 0.35], grip: [-0.5, 4.5, 0.85], shaft: [0.45, 0.45, 0.65] },
    { t: 0.47, at: -0.1, hip: 4.2, pelvis: [0.3, 0.2], trunk: [0.05, 1.15, 0.15], look: [0, 0.3], back: [-0.23, 4.08, -0.82, -0.2, 0.3], front: [-0.91, 4.34, -0.51, -0.2, 0.3], turns: [1.2, 0.9], prop: [0.9, RAIL, 0.35], grip: [-0.55, 5.1, 0.8], shaft: [0.45, 0.45, 0.65] },
    // both legs over beside him
    { t: 0.6, at: 0.5, hip: 4.49, pelvis: [0.2, 0.2], trunk: [0, 1.3, 0.15], look: [0, 0.3], back: [-0.41, 4.61, 0.39, -0.1, 0.1], front: [-1.07, 4.68, 0.62, -0.15, 0.1], turns: [0.57, 0.14], prop: [0.88, RAIL, 0.4], grip: [-0.5, 5.1, 0.85], shaft: [0.45, 0.4, 0.7] },
    { t: 0.73, at: 1.15, hip: 4.01, pelvis: [0.15, 0.08], trunk: [0, 1.2, 0.1], look: [0, 0.25], back: [0, 3.44, 1.62, 0, 0.15], front: [-0.78, 3.47, 1.7, -0.05, 0.15], turns: [-0.19, -0.43], prop: [0.82, RAIL, 0.45], grip: [-0.5, 4.7, 0.9], shaft: [0.42, 0.35, 0.75] },
    { t: 0.88, at: 1.85, hip: 3.14, pelvis: [0.25, 0], trunk: [0, 0.65, 0], look: [0, 0.2], back: [0.45, 1.82, 2.08, 0.05, 0], front: [-0.45, 1.8, 2.24, -0.05, 0], turns: [-0.41, -0.2], prop: [0.72, RAIL, 0.7], grip: [-0.45, 4.0, 0.95], shaft: [0.4, 0.35, 0.8] },
    { ...BENCH, t: 1.05, at: 2.4, back: [0.4, FLOOR, 2.3, 0.05, 0], front: [-0.4, FLOOR, 2.5, -0.05, 0], prop: [0.6, 3.8, 1.9] },
  ],
}

const WAIT: Key = { ...BENCH, t: 0, at: -2.4, back: [0.4, FLOOR, -2.5, 0.05, 0], front: [-0.4, FLOOR, -2.3, -0.05, 0], prop: [0.7, RAIL, -0.75] }
const SKATES: Key = { t: 1.1, at: 3.7, hip: 2.7, pelvis: [0.28, 0], trunk: [0, 0.6, 0], look: [0, 0.1], back: [0.42, ICE, 3.4, 0.05, 0], front: [-0.42, ICE, 4.0, -0.05, 0], kneeBack: fwd, kneeFront: fwdF, prop: [0.3, 2.3, 5.0], grip: [-0.36, 2.95, 1.45], shaft: [0.5, -0.6, 0.6] }

const ON: Record<ClimbMove, Key[]> = {
  step: [
    WAIT,
    { t: 0.17, at: -2.0, hip: 3.79, pelvis: [0.2, 0.05], trunk: [0, 0.65, 0], look: [0, 0.25], back: [0.38, 1.41, -2.06, 0.05, 0.1], front: [-0.48, 3.64, -1.66, -0.1, 0.2], turns: [-0.73, 1.49], prop: [0.82, RAIL, -0.4], grip: [-0.5, 4.3, 0.95], shaft: [0.35, 0.3, 0.85] },
    // the far leg up and over
    { t: 0.32, at: -1.4, hip: 4.18, pelvis: [0.15, 0.12], trunk: [0, 0.85, -0.05], look: [0, 0.3], back: [0.59, 2.29, -1.9, 0, 0.6], front: [-0.62, 4.91, -0.43, -0.2, 0.1], turns: [-1.16, 0.76], prop: [0.88, RAIL, -0.38], grip: [-0.55, 4.7, 0.9], shaft: [0.35, 0.25, 0.9] },
    // his seat on the rail
    { t: 0.47, at: -0.5, hip: 4.16, pelvis: [0.1, 0.03], trunk: [0, 1.0, 0], look: [0, 0.35], back: [0.9, 4.05, -1.57, 0.1, 0.7], front: [-0.76, 3.77, 0.82, -0.05, 0.2], turns: [-1.15, 0.3], prop: [0.9, RAIL, -0.36], grip: [-0.5, 4.8, 0.95], shaft: [0.35, 0.05, 0.95] },
    { t: 0.62, at: 0.35, hip: 3.9, pelvis: [0.12, -0.1], trunk: [0, 1.0, 0.05], look: [0, 0.3], back: [0.77, 4.64, -0.32, 0.15, 0.15], front: [-0.51, 2.13, 1.12, -0.05, 0.1], turns: [-0.67, 0.14], prop: [0.88, RAIL, -0.35], grip: [-0.45, 4.2, 1.0], shaft: [0.35, -0.2, 0.92] },
    // down on one skate, the knee takes it, the other comes down behind
    { t: 0.71, at: 0.95, hip: 3.36, pelvis: [0.2, -0.05], trunk: [0, 0.9, 0], look: [0, 0.25], back: [0.65, 3.92, 0.59, 0.1, 0.4], front: [-0.41, 1.29, 1.4, -0.05, 0.05], turns: [-0.43, 0.12], prop: [0.82, RAIL, -0.3], grip: [-0.42, 3.7, 1.1], shaft: [0.38, -0.35, 0.86] },
    { t: 0.8, at: 1.5, hip: 2.77, pelvis: [0.28, 0], trunk: [0, 0.65, 0], look: [0, 0.2], back: [0.61, 2.55, 1.09, 0.05, 0.75], front: [-0.36, 0.88, 1.79, -0.05, 0], turns: [-0.76, 0.16], prop: [0.75, 3.7, 0.3], grip: [-0.4, 3.2, 1.2], shaft: [0.4, -0.45, 0.8] },
    { t: 0.95, at: 2.6, hip: 2.55, pelvis: [0.3, 0], trunk: [0, 0.65, 0], look: [0, 0.15], back: [0.46, 0.87, 2.05, 0.05, 0.1], front: [-0.4, 0.77, 2.95, -0.05, 0], turns: [-0.22, 0.2], prop: [0.5, 3.0, 3.4], grip: [-0.38, 3.0, 1.35], shaft: [0.45, -0.55, 0.7] },
    SKATES,
  ],
  both: [
    WAIT,
    { t: 0.2, at: -2.05, hip: 3.25, pelvis: [0.3, 0], trunk: [0, 0.75, 0], look: [0, 0.25], back: [0.11, 1.98, -2.21, 0.05, 0], front: [-0.62, 2, -2.07, -0.05, 0], turns: [0.94, 1.01], prop: [0.85, RAIL, -0.4], grip: [-0.45, 4.2, 1.0], shaft: [0.35, 0.3, 0.85] },
    // up off both skates
    { t: 0.34, at: -1.45, hip: 3.99, pelvis: [0.2, 0.08], trunk: [0, 0.9, 0.05], look: [0, 0.3], back: [-0.04, 3.69, -1.87, 0, 0.8], front: [-0.74, 3.74, -1.79, -0.05, 0.8], turns: [1.27, 1.19], prop: [0.9, RAIL, -0.38], grip: [-0.5, 4.8, 0.95], shaft: [0.35, 0.3, 0.85] },
    { t: 0.44, at: -0.9, hip: 4.59, pelvis: [0.05, 0.12], trunk: [0, 1.05, 0.08], look: [0, 0.35], back: [-0.09, 4.53, -1.12, 0, 0.3], front: [-0.8, 4.62, -1.22, -0.1, 0.3], turns: [1.1, 1.23], prop: [0.9, RAIL, -0.37], grip: [-0.5, 5.0, 0.95], shaft: [0.35, 0.2, 0.9] },
    // sitting on the rail, both legs over
    { t: 0.55, at: -0.3, hip: 4.67, pelvis: [-0.05, 0.08], trunk: [0, 1.15, 0.08], look: [0, 0.4], back: [0.08, 4.17, 0.31, 0, 0], front: [-0.75, 4.26, 0.1, -0.05, 0], turns: [0.2, 0.4], prop: [0.88, RAIL, -0.36], grip: [-0.5, 4.8, 1.0], shaft: [0.35, 0, 0.95] },
    { t: 0.67, at: 0.42, hip: 3.63, pelvis: [0.05, 0.02], trunk: [0, 0.95, 0], look: [0, 0.35], back: [0.33, 2.42, 1.1, 0, 0.1], front: [-0.55, 2.42, 1.38, -0.05, 0.1], turns: [-0.17, 0.08], prop: [0.85, RAIL, -0.35], grip: [-0.45, 4.1, 1.05], shaft: [0.35, -0.25, 0.92] },
    // down on both skates, the knees take it
    { t: 0.8, at: 1.35, hip: 2.62, pelvis: [0.32, 0], trunk: [0, 0.65, 0], look: [0, 0.2], back: [0.44, 0.77, 1.1, 0.05, 0], front: [-0.42, 0.77, 1.7, -0.05, 0], turns: [-0.2, 0.2], prop: [0.7, 3.5, 0.6], grip: [-0.4, 3.1, 1.25], shaft: [0.4, -0.5, 0.75] },
    SKATES,
  ],
}

/**
 * Which way a knee points, as a turn about its own leg from the way it bends by itself (forward under him, up when the leg is out in
 * front). Blended as plain directions between the keys, a knee swapped sides in one picture whenever the leg swung through that direction.
 */
const HIP_X = 0.35
const legWay = (x: number, hip: number, at: number, foot: number[]): { u: number[]; f: number[]; s: number[] } => {
  const d = [foot[0]! - x, foot[1]! - hip, foot[2]! - at], l = Math.hypot(d[0]!, d[1]!, d[2]!) || 1, u = d.map((v) => v / l)
  // (straight ahead, carried along as the leg swings from hanging down to where it is)
  const k = u[2]! / Math.max(0.15, 1 - u[1]!)
  const f = [-u[0]! * k, k * (1 - u[1]!), 1 - u[2]! * k], n = Math.hypot(f[0]!, f[1]!, f[2]!) || 1
  for (let i = 0; i < 3; i++) f[i]! /= n
  return { u, f, s: [u[1]! * f[2]! - u[2]! * f[1]!, u[2]! * f[0]! - u[0]! * f[2]!, u[0]! * f[1]! - u[1]! * f[0]!] }
}
const kneeTurn = (x: number, k: Key, foot: number[], way: number[] = fwd): number => {
  if (k.turns) return k.turns[x > 0 ? 0 : 1]!
  const L = legWay(x, k.hip, k.at, foot), dot = (a: number[]): number => a[0]! * way[0]! + a[1]! * way[1]! + a[2]! * way[2]!
  return Math.atan2(dot(L.s), dot(L.f))
}
const kneeWay = (x: number, hip: number, foot: number[], turn: number): number[] => {
  const L = legWay(x, hip, 0, foot), c = Math.cos(turn), s = Math.sin(turn)
  return L.f.map((v, i) => v * c + L.s[i]! * s)
}
const flat = (k: Key): number[] => [k.at, k.hip, ...k.pelvis, ...k.trunk, ...k.look, ...k.back, ...k.front, kneeTurn(HIP_X, k, k.back, k.kneeBack), kneeTurn(-HIP_X, k, k.front, k.kneeFront), ...k.prop, ...k.grip, ...k.shaft]
const table = (keys: Key[]): KeyTable => keyTable(keys.map((k) => k.t), keys.map(flat))
const TABLE: Record<ClimbWay, Record<ClimbMove, KeyTable>> = { off: { step: table(OFF.step), both: table(OFF.both) }, on: { step: table(ON.step), both: table(ON.both) } }

/**
 * `startFt` before the boards he begins to climb off. `downS`: his skates are on the bench's floor (off) or on the ice (on).
 * `leadS`: how long before the play has him on the ice he starts over: he lands as it does. `inS`, `outS`: the skating hands over to it and back.
 */
export const CLIMB = { startFt: 2.7, downS: { off: 0.98, on: 0.8 }, leadS: 0.75, inS: 0.3, outS: 0.4 } as const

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

const ease01 = (v: number): number => { const x = Math.min(1, Math.max(0, v)); return x * x * x * (x * (6 * x - 15) + 10) }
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
  const pelvis = take(2), trunk = take(3), look = take(2), back = near(take(5)), front = near(take(5)), knees = take(2)
  return {
    hip, pelvis, trunk, look, back, front, kneeBack: kneeWay(HIP_X, hip[1]!, back, knees[0]!), kneeFront: kneeWay(-HIP_X, hip[1]!, front, knees[1]!),
    prop: near(take(3)), grip: take(3), shaft: take(3), toe: [0.85, 0.5, 0],
    // (the hand leaves the rail for the shaft again as he skates off)
    both: way === 'on' ? ease01((t - 0.74) / 0.4) : 0,
    w: ease01(x),
    rail: holds(way, t),
  }
}
