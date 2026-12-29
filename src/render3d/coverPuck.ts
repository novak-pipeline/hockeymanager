/**
 * The man with the puck answers a man who comes at him: he turns his back to that side and leans his weight into him.
 *
 * Asked of the motion core as one more thing for his body (plugs.ts BodyAsk): his legs, his speed and his hands on the puck stay as they
 * are. Slow on purpose: a carrier who turned after every step of the man beside him was seen as rocking (Max, 2026-12-25).
 * Pure (no THREE): unit-tested in coverPuck.test.ts.
 */
import { followStep, type Spring } from './springs'

export const COVER = {
  /** A man this near and he starts / this far and he stops (ft). */
  ft: [5, 7.5],
  /** How it comes and goes, and how the way he turns follows the man round him (half-lives, s; most per s²). */
  hl: 0.22,
  /** The man gone, he holds it this long (s) and then comes out of it slowly: straight back was half a rock (chest over and back 8.8 a minute against 6.4). */
  holdS: 1.2,
  outHl: 0.6,
  sideHl: 0.4,
  /** The man this far off his line (sine) before that side counts. */
  sideAt: 0.6,
  push: 25,
  sidePush: 8,
  /** With the man square beside him: chest away from him (rad), weight into him (ft); wherever he is: a touch lower (ft) and
   * further forward (rad): more, and the shaft with the puck on it stood through his own thigh. */
  turn: 0.4,
  into: 0.22,
  drop: 0.05,
  lean: 0.04,
} as const

export interface CoverState { on: boolean; w: Spring; side: Spring; to: number; hold: number }
export const newCover = (): CoverState => ({ on: false, w: [0, 0], side: [0, 0], to: 0, hold: 0 })

/** One step. `can`: he has the puck, play is live and nothing else has his body; the nearest man `foeFt` off at `foe` rad from his nose (+ = his blade side). */
export function stepCover(s: CoverState, i: { can: boolean; foeFt: number; foe: number }, dt: number): CoverState {
  s.hold = i.foeFt < COVER.ft[s.on ? 1 : 0]! ? COVER.holdS : Math.max(0, s.hold - dt)
  const near = s.hold === COVER.holdS
  s.on = i.can && (near || (s.on && s.hold > 0))
  // He turns once, away from the side the man came on, and stays there until the man is well round on the other: following every step
  // of him was a rock of its own (counted, seed 610: chest over and back 9.6 a minute against 6.4). Straight ahead or behind: no side.
  const at = Math.sin(i.foe)
  if (s.on && s.w[0] < 0.02) s.to = 0
  if (near && Math.abs(at) > COVER.sideAt && Math.sign(at) !== s.to) s.to = Math.sign(at)
  const side = s.to
  if (dt <= 0) { s.w = [s.on ? 1 : 0, 0]; s.side = [side, 0]; return s }
  if (s.on && s.w[0] < 0.02) s.side = [side, 0]
  else if (s.on) followStep(s.side, side, COVER.sideHl, dt, COVER.sidePush)
  followStep(s.w, s.on ? 1 : 0, s.on ? COVER.hl : i.can ? COVER.outHl : 0.2, dt, COVER.push)
  return s
}

/** What it asks of his body in full. */
export const coverBody = (side: number): { turn: number; side: number; drop: number; lean: number } =>
  ({ turn: -COVER.turn * side, side: COVER.into * side, drop: COVER.drop, lean: COVER.lean })
