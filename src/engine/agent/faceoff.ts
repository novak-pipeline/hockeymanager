/**
 * Where ten men line up for a faceoff (NHL rule 76), in feet, and which way each one faces. Pure geometry against the
 * marks painted on the ice (render3d iceCanvas, NHL sheet): the L-marks' front is 2 ft off the dot's middle, an end
 * circle's hash marks are 5 ft 11 in apart, the circle is 15 ft. Each body's spot is his hips: set for the draw his
 * skates' toes are a foot ahead of them, so a centre stands 3.1 ft back with his toes just behind the L.
 *
 * Owner, 2026-12-15: "fix faceoffs, the players clip into each other and don't align / square up properly". The centres
 * stood 1.3 ft off the dot (2.6 ft apart, heads and arms through each other) and everyone turned to face the dot, so
 * the wingers stood side-on to the men they were lined up against.
 */
import type { XY } from '@domain'

export const FACEOFF_LINEUP = {
  /** A centre's hips off the dot (ft, down the rink, his own side). */
  centreFt: 3.1,
  /** A winger's hips off the dot's line: skates behind his own hash mark (2.96 ft). */
  wingFt: 3.6,
  /** A winger off the dot toward the boards / the middle (ft): outside the 15 ft circle, between the hash marks. */
  hashFt: 16.5,
  /** A winger (or the D on the hash) stands square up the ice, turned in to the dot by this much (rad). */
  wingIn: 0.42,
} as const

/** What the lineup needs to know: the spots of `nF` wingers / extra forwards and `nD` defencemen (attack direction `a`). */
export interface FaceoffLineup {
  centre: XY
  forwards: XY[]
  defence: XY[]
}

/**
 * Centres over the dot; a man of each side on either hash mark, shoulder to shoulder with his opposite; the defence at
 * the points in the offensive zone, low behind the circle and at the far post in their own, back off the circle in the
 * neutral zone. Short a winger in his own end (a kill), a defenceman takes the hash on the slot side. `a` = the team's
 * attack direction (1 or -1); the end boards, side boards and net are the caller's clamp.
 */
export function faceoffLineup(a: number, dot: XY, nF: number, nD: number): FaceoffLineup {
  const L = FACEOFF_LINEUP
  const dx = dot.x * a
  const sy = dot.y >= 0 ? 1 : -1
  const inOz = dx > 30
  const inDz = dx < -30
  const at = (x: number, y: number): XY => ({ x: a * x, y })
  const hash = [dot.y + sy * L.hashFt, dot.y - sy * L.hashFt]
  const forwards: XY[] = []
  for (let i = 0; i < nF; i++) {
    if (i < 2) forwards.push(at(dx - L.wingFt, hash[i]!))
    else if (inDz) forwards.push(at(dx - 8, dot.y - sy * 22))
    else forwards.push(at(dx - 16, dot.y - sy * 8))
  }
  const defence: XY[] = []
  for (let i = 0; i < nD; i++) {
    if (inOz) defence.push(at(32, i === 0 ? sy * 20 : -sy * 12))
    else if (inDz) defence.push(i === 0 && nF < 2 ? at(dx - L.wingFt, hash[1]!) : i === 0 ? at(dx - 16, dot.y - sy * 7) : at(-84, -sy * 4))
    else defence.push(at(dx - 28, i === 0 ? sy * 12 : -sy * 16))
  }
  return { centre: at(dx - L.centreFt, dot.y), forwards, defence }
}

/**
 * The point a man on `spot` squares up to: a centre straight down the rink at the other end, a man on the hash marks
 * the same way turned in a little to the dot, everyone else the dot itself.
 */
export function faceoffFacing(a: number, dot: XY, spot: XY, centre: boolean): XY {
  if (centre) return { x: spot.x + a * 40, y: spot.y }
  if (Math.abs(spot.x - dot.x) < 6) {
    const s = Math.sign(dot.y - spot.y) || 1
    return { x: spot.x + a * 40 * Math.cos(FACEOFF_LINEUP.wingIn), y: spot.y + s * 40 * Math.sin(FACEOFF_LINEUP.wingIn) }
  }
  return dot
}
