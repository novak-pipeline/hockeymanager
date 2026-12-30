/**
 * THE MAN WITH THE PUCK AND ICE IN FRONT OF HIM (Max, 29 December 2026: "i'm noticing players with the puck will glide too much
 * instead of doing a fast break they skate upright the whole time").
 *
 * The legs ride between two pushes unless the sim speeds a man up almost as hard as he can, and nobody with a puck is sped up so.
 * Over 60 % of his top speed with open ice ahead he stood on both skates 47 % of the time, a man without the puck 26 %. So a carrier
 * on a rush is one who digs: he does not ride between his pushes, he gets down to it and his back goes further over.
 * He rides again when a man is in front of him, when he is about to give the puck up or make a move, before a hard turn, and when the
 * sim is about to slow him.
 */
import { followStep, type Spring } from './springs'

export const RUSH = {
  /** Skating this fast (ft/s): not at all, and in full. */
  speedFt: [13, 17],
  /** Nobody in front of him nearer than this (ft): not at all, and in full; "in front" is within this of the way he goes (cosine). */
  frontFt: [9, 17],
  ahead: 0.77,
  /** Nor the boards or the net's end (ft). */
  wallFt: [10, 20],
  /** What he does over the next moments (s) decides too: losing this much of his speed by then (ft/s), he rides. */
  aheadS: 0.6,
  losesFt: [2.6, 1],
  /** ...and so does going off to a side by then (rad from the way he goes now): a rush goes ahead. A man digging through a hard turn had his thigh in his own stick. */
  bend: [0.42, 0.2],
  /** He is on one from the first, and off it below the second; how slowly it takes him and lets him go (half-life, s). */
  latch: [0.6, 0.3],
  hl: [0.16, 0.14],
} as const

export interface Rush { on: boolean; w: Spring }
export const newRush = (): Rush => ({ on: false, w: [0, 0] })

export interface RushInput {
  /** The puck is his and stays his, he goes forward, nothing else has his body. */
  can: boolean
  speedFt: number
  /** His speed over the next RUSH.aheadS (ft/s). */
  laterFt: number
  /** How far to a side of the way he goes now he will be by then (rad). */
  bend: number
  frontFt: number
  wallFt: number
}

const ramp = (r: readonly [number, number], x: number): number => {
  const t = Math.min(1, Math.max(0, (x - r[0]) / (r[1] - r[0])))
  return t * t * (3 - 2 * t)
}

/** 0 = he skates as anybody, 1 = he is on a rush. */
export function stepRush(s: Rush, i: RushInput, dt: number): number {
  const lost = i.speedFt - i.laterFt
  const w = i.can ? ramp(RUSH.speedFt, i.speedFt) * ramp(RUSH.frontFt, i.frontFt) * ramp(RUSH.wallFt, i.wallFt) * (1 - ramp([RUSH.losesFt[1], RUSH.losesFt[0]], lost)) * (1 - ramp([RUSH.bend[1], RUSH.bend[0]], i.bend)) : 0
  s.on = w > (s.on ? RUSH.latch[1] : RUSH.latch[0])
  if (dt > 0) followStep(s.w, s.on ? 1 : 0, s.on ? RUSH.hl[0] : RUSH.hl[1], dt)
  return Math.min(1, Math.max(0, s.w[0]))
}
