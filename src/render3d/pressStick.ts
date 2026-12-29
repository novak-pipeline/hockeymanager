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
  ft: [4.5, 10.5],
  rad: 1.2,
  /** After this long on the puck the first one (s), and this long from one to the next. */
  firstS: [0.3, 0.8],
  everyS: [1.1, 2.1],
  /** Out for this long (s), and how it goes out and comes back (half-life s, most force per s²). */
  outS: 0.34,
  hl: 0.075,
  push: 140,
} as const

export interface PressState { on: boolean; w: Spring; x: Spring; z: Spring; chase: number; jab: Spring; wait: number; out: number; n: number }
export const newPress = (): PressState => ({ on: false, w: [0, 0], x: [0, 0], z: [0, 0], chase: 0, jab: [0, 0], wait: 0, out: 0, n: 0 })

export interface PressInput {
  /** He may: play is live, the other side has the puck, nothing else has his body. */
  can: boolean
  /** To the man with the puck (ft), and the puck in his own frame (ft; + = his forehand side, and ahead). */
  manFt: number
  x: number
  z: number
  /** 0..1 skating backward. */
  backward: number
}

export function stepPress(s: PressState, i: PressInput, dt: number): PressState {
  const k = s.on ? 1 : 0
  const far = PRESS.ft[k]! + (PRESS.backFt[k]! - PRESS.ft[k]!) * Math.min(1, Math.max(0, (i.backward - 0.5) / 0.3))
  s.on = i.can && i.manFt < far && Math.abs(Math.atan2(i.x, i.z)) < PRESS.rad[k]!
  const d = Math.hypot(i.x, i.z)
  const short = d > 1e-3 ? Math.max(0, 1 - PRESS.shortFt / d) : 0
  const x = i.x * short, z = i.z * short
  if (dt <= 0) { s.w = [s.on ? 1 : 0, 0]; s.x = [x, 0]; s.z = [z, 0]; return s }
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
const PRESS_BODY = { turn: 0.9, hips: 0.5, side: 0.2, mid: 0.8, lean: 0.35, drop: 0.25 } as const

/** What it asks of his body (motion core, his own frame): the chest round to the puck, so the low arm goes with the stick, and down over it. */
export function pressBody(to: { x: number; z: number }): { turn: number; lean: number; drop: number; hips: number; side: number } {
  const k = Math.max(-1, Math.min(1, (Math.atan2(to.x, to.z) - PRESS_BODY.mid) / 0.8))
  return { turn: PRESS_BODY.turn * k, hips: PRESS_BODY.hips * k, side: PRESS_BODY.side * k, lean: PRESS_BODY.lean, drop: PRESS_BODY.drop }
}
