/**
 * What opens a goalie who is in the right place: the puck has just crossed him, his legs are still going, there are bodies in
 * his eyes, the shot is tipped, he has been pushing for a minute, or the shooter has time to pick his spot. Pure arithmetic;
 * agentSim.ts multiplies the chance of a goal by it. Every goalie is opened alike: how good he is stays in the finish.
 *
 * Set, rested, seeing it, with a man on the shooter: 1. (2026-12-24: with better positions the league saved .922, NHL .900 to
 * .904: a goalie on his spot was treated as set, however he had got there.)
 */
export const GOALIE_BEAT = {
  on: true,
  /** The puck's bearing from the net swung this far (degrees, from / full) within `crossS` s of the shot: across the slot. */
  crossK: 0.33, crossFrom: 18, crossFull: 70, crossS: 0.9,
  /** Pushing across at the release (ft/s, from / full): the five-hole and the short side are open. */
  pushK: 0.35, pushFrom: 2, pushFull: 11,
  /** Per body in his sight line, two at most. */
  screenK: 0.2,
  /** On top of what a tip already had (x1.4). */
  tipK: 0.2,
  /** Tired legs: feet he has pushed lately (falls off with `legsS` s), from / full. */
  legsK: 0.1, legsS: 25, legsFrom: 20, legsFull: 60,
  /** Nobody within `roomFrom` ft of the shooter (full at `roomFull`), closer in than `roomFt`. */
  roomK: 0.12, roomFrom: 6, roomFull: 14, roomFt: 45,
  /** His side a man short: the pass across, the push and the bodies in front count this much more (nobody takes the far man or clears his eyes). */
  shortK: 1.75,
  /** On a push with next to no daylight beside him, this much more of what goes in goes between his legs. */
  fiveHole: 0.13,
}

export interface Opened {
  /** Degrees the puck's bearing swung just before the shot. */
  swing: number
  /** His speed across the shot's line, ft/s. */
  push: number
  screens: number
  tipped: boolean
  /** Feet pushed lately. */
  work: number
  /** Ft from the shooter to the nearest man against him; and from the net. */
  room: number
  dist: number
  /** His side is killing a penalty. */
  short: boolean
}

const ramp = (v: number, from: number, full: number): number => Math.min(1, Math.max(0, (v - from) / (full - from)))

/** Each reason's share, and the whole as a multiplier (1 = nothing opens him). */
export function opened(o: Opened): { k: number; cross: number; push: number; screen: number; tip: number; legs: number; room: number } {
  const B = GOALIE_BEAT
  if (!B.on) return { k: 1, cross: 0, push: 0, screen: 0, tip: 0, legs: 0, room: 0 }
  const m = o.short ? B.shortK : 1
  const cross = m * B.crossK * ramp(o.swing, B.crossFrom, B.crossFull)
  const push = m * B.pushK * ramp(o.push, B.pushFrom, B.pushFull)
  const screen = m * B.screenK * Math.min(o.screens, 2)
  const tip = o.tipped ? B.tipK : 0
  const legs = B.legsK * ramp(o.work, B.legsFrom, B.legsFull)
  const room = o.dist < B.roomFt ? B.roomK * ramp(o.room, B.roomFrom, B.roomFull) : 0
  return { k: 1 + cross + push + screen + tip + legs + room, cross, push, screen, tip, legs, room }
}

/** The puck's bearing from the middle of the net (radians, 0 = straight out). `own`: the end the net is at. */
export const bearing = (own: number, x: number, y: number): number => Math.atan2(y, Math.max(0.5, 89 - x * own))
