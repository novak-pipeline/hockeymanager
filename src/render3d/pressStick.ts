/**
 * A defender near the man with the puck plays it with his stick: the blade goes toward the puck and stays on it, across his body too.
 *
 * Measured as drawn (2026-12-28, seeds 602 605 607, 191 s with a defender within 10 ft of the carrier): half the time there was no stick
 * near the puck and no body on the man, and in three quarters of that the puck was right in front of him. His blade lay on his forehand
 * side whatever the puck did (skaterHabits.ts bladeAim). In NHL footage, by eye, the same was so in about one picture in seven.
 *
 * Drawn only. The blade stops short of the puck: nothing here wins it, the engine's stick tries do (PokeCheckEvent).
 * Pure (no THREE): unit-tested in pressStick.test.ts.
 */
import { followStep, type Spring } from './springs'

export const PRESS = {
  /** The carrier this near and he starts / this far and he stops (ft); backing up in front of him he starts sooner. */
  ft: [10, 12],
  backFt: [15, 18],
  /** The puck this far round from his nose and he starts / stops (rad): behind him he has to turn first. */
  rad: [1.8, 2.2],
  /** How the stick comes to it and goes back (half-life s, most force per s²): about 0.3 s, never a snap. */
  hl: 0.12,
  push: 45,
  /** His body gets down to it slower than the stick goes: at the stick's pace, on top of a hard start, it was a lurch. */
  bodyHl: 0.3,
  bodyPush: 9,
  /** Up again he comes with the stick: still down with it home in front of him, it stood through his own raised thigh. */
  upHl: 0.14,
  upPush: 16,
  /** How the blade follows a puck that is being handled (half-life s, most ft/s²). */
  followHl: 0.06,
  followPush: 400,
  /** The blade stops this short of the puck (ft). */
  shortFt: 0.7,
  /** He digs after a man further off than the first, in full from the second (ft): on him he rides with him. */
  chaseFt: [3, 4.5],
} as const

/**
 * The jab: now and then he lets go with the low hand and pokes at the puck, one hand, and has both on it again. It stops short of the puck
 * like the rest: only the engine's poke takes one away.
 */
export const JAB = {
  /** The puck this far from him (ft) and no further round than this (rad). */
  ft: [3.8, 10.5],
  rad: 1.2,
  /** After this long on the puck the first one (s), and this long from one to the next. */
  firstS: [0.3, 0.8],
  everyS: [1.1, 2.1],
  /** Out for this long (s), and how it goes out and comes back (half-life s, most force per s²). */
  outS: 0.34,
  hl: 0.075,
  push: 140,
} as const

export interface PressState { on: boolean; w: Spring; x: Spring; z: Spring; chase: number; jab: Spring; wait: number; out: number; n: number; past: number; near: Spring; body: Spring }
export const newPress = (): PressState => ({ on: false, w: [0, 0], x: [0, 0], z: [0, 0], chase: 0, jab: [0, 0], wait: 0, out: 0, n: 0, past: 0, near: [0, 0], body: [0, 0] })

export interface PressInput {
  /** He may: play is live, the other side has the puck, nothing else has his body. */
  can: boolean
  /** To the man with the puck (ft), and the puck in his own frame (ft; + = his forehand side, and ahead). */
  manFt: number
  x: number
  z: number
  /** The man with the puck himself, in the same frame (left out: nobody in the way). */
  manX?: number
  manZ?: number
  /** 0..1 skating backward. */
  backward: number
}

/**
 * Where the stick goes when the man himself is between it and the puck: past him on the side the puck is, `CLEAR` ft off his middle, never through
 * him or round behind him. Gives the puck's spot turned about the defender, and whether he was in the way. `side`: the side it went last.
 */
export const CLEAR = 1.9
export function pastHim(x: number, z: number, manX: number, manZ: number, side: number): { x: number; z: number; side: number } {
  const d = Math.hypot(x, z), man = Math.hypot(manX, manZ)
  const off = Math.atan2(Math.sin(Math.atan2(x, z) - Math.atan2(manX, manZ)), Math.cos(Math.atan2(x, z) - Math.atan2(manX, manZ)))
  if (man < 0.5 || d < man * 0.8) return { x, z, side: 0 }
  // (the nearer he is the wider he is seen; the side only changes when the puck is well over on the other one)
  const need = Math.asin(Math.min(1, CLEAR / man))
  if (Math.abs(off) >= need) return { x, z, side: 0 }
  const way = side !== 0 && side * off > -0.15 ? side : off < 0 ? -1 : 1
  const to = Math.atan2(manX, manZ) + way * need, far = Math.min(d, man + 1.8)
  return { x: Math.sin(to) * far, z: Math.cos(to) * far, side: way }
}

export function stepPress(s: PressState, i: PressInput, dt: number): PressState {
  const k = s.on ? 1 : 0
  const far = PRESS.ft[k]! + (PRESS.backFt[k]! - PRESS.ft[k]!) * Math.min(1, Math.max(0, (i.backward - 0.5) / 0.3))
  s.on = i.can && i.manFt < far && Math.abs(Math.atan2(i.x, i.z)) < PRESS.rad[k]!
  const at = i.manX === undefined ? { x: i.x, z: i.z, side: 0 } : pastHim(i.x, i.z, i.manX, i.manZ!, s.past)
  s.past = at.side
  const d = Math.hypot(at.x, at.z)
  const short = d > 1e-3 ? Math.max(0, 1 - PRESS.shortFt / d) : 0
  const x = at.x * short, z = at.z * short
  // (still on his way to him he bends the way he skates; the chest comes round as he gets there)
  const n = Math.min(1, Math.max(0, (PRESS_BODY.nearFt[1] - i.manFt) / (PRESS_BODY.nearFt[1] - PRESS_BODY.nearFt[0])))
  if (dt <= 0) { s.w = [s.on ? 1 : 0, 0]; s.x = [x, 0]; s.z = [z, 0]; s.near = [n, 0]; s.body = [s.on ? 1 : 0, 0]; return s }
  followStep(s.body, s.on ? 1 : 0, s.on ? PRESS.bodyHl : PRESS.upHl, dt, s.on ? PRESS.bodyPush : PRESS.upPush)
  followStep(s.near, n, 0.15, dt, 30)
  // (coming to it from nothing the blade starts on the puck: only how much he does it eases)
  if (s.on && s.w[0] < 0.02) { s.x = [x, 0]; s.z = [z, 0] }
  else if (s.on) { followStep(s.x, x, PRESS.followHl, dt, PRESS.followPush); followStep(s.z, z, PRESS.followHl, dt, PRESS.followPush) }
  followStep(s.w, s.on ? 1 : 0, PRESS.hl, dt, PRESS.push)
  return s
}

/** One step of the jab, after stepPress. `can`: his hands are his own (no clip on them); `own` 0..1 is the man himself. */
export function stepJab(s: PressState, i: { can: boolean; own: number }, dt: number): number {
  const pick = (r: readonly [number, number]): number => r[0] + (r[1] - r[0]) * ((i.own * 7.13 + s.n * 0.618) % 1)
  if (dt <= 0 || !s.on) { s.wait = pick(JAB.firstS); s.out = 0 }
  if (dt <= 0) { s.jab = [0, 0]; return 0 }
  const d = Math.hypot(s.x[0], s.z[0]) + PRESS.shortFt
  const may = s.on && i.can && s.w[0] > 0.6 && d > JAB.ft[0] && d < JAB.ft[1] && Math.abs(Math.atan2(s.x[0], s.z[0])) < JAB.rad
  if (s.on) s.wait -= dt
  s.out = may ? s.out - dt : 0
  if (may && s.wait <= 0) { s.out = JAB.outS; s.n++; s.wait = pick(JAB.everyS) }
  followStep(s.jab, s.out > 0 ? 1 : 0, JAB.hl, dt, JAB.push)
  return Math.min(1, Math.max(0, s.jab[0]))
}

/** How hard he goes after him (0..1): facing the way he skates, the man not beside him yet. */
export function pressChase(s: PressState, i: { manFt: number; backward: number }): number {
  const k = Math.min(1, Math.max(0, (i.manFt - PRESS.chaseFt[0]) / (PRESS.chaseFt[1] - PRESS.chaseFt[0])))
  return Math.min(1, Math.max(0, s.w[0])) * k * (3 - 2 * k) * k * (1 - Math.min(1, i.backward * 2))
}

/**
 * How his body goes with the stick: chest, hips and weight round toward the puck, counted from `mid` (rad) to his forehand. For a puck
 * straight ahead or across him the low shoulder has to come forward: with both hands on it the low arm was a foot too short otherwise.
 * No more than this: at 1.3 rad he chased with his back to his man (looked at, 2026-12-28).
 */
const PRESS_BODY = { turn: 0.9, hips: 0.5, side: 0.2, mid: 0.8, lean: 0.45, drop: 0.3, far: 0.3, nearFt: [6, 9.5] } as const

/** What it asks of his body (motion core, his own frame): the chest round to the puck, so the low arm goes with the stick, and down over it. */
export function pressBody(to: { x: number; z: number }, near = 1): { turn: number; lean: number; drop: number; hips: number; side: number } {
  const k = Math.max(-1, Math.min(1, (Math.atan2(to.x, to.z) - PRESS_BODY.mid) / 0.8)) * (PRESS_BODY.far + (1 - PRESS_BODY.far) * Math.min(1, Math.max(0, near)))
  return { turn: PRESS_BODY.turn * k, hips: PRESS_BODY.hips * k, side: PRESS_BODY.side * k, lean: PRESS_BODY.lean, drop: PRESS_BODY.drop }
}
