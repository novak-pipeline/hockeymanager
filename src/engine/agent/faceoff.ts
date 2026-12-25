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
  /** The own-zone winger in the slot, beside the D on the hash (ft off the dot down the rink / toward the middle): a stride behind the line of the hash men. */
  slotFt: 6.5,
  slotInFt: 22.5,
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
 * the points in the offensive zone, back off the circle in the neutral zone. In their own end, as Max drew it (2026-12-25): one
 * defenceman straight behind the centre, the other on the slot-side hash against their inside winger, and the winger from
 * there a stride further in, in the slot, free to go out to the point; nobody at the far post. With one defenceman he takes
 * the hash when a winger is missing, else the spot behind the centre. `a` = the team's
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
  const defence: XY[] = []
  if (inDz) {
    const behind = at(dx - 16.5, dot.y - sy * 2)
    const onHash = at(dx - L.wingFt, hash[1]!)
    // (a man on the slot hash already: he is the second winger)
    const dOnHash = nD >= 2 || nF < 2
    for (let i = 0; i < nF; i++) forwards.push(i === 0 ? at(dx - L.wingFt, hash[0]!) : i === 1 && !dOnHash ? onHash : i === (dOnHash ? 1 : 2) ? at(dx - L.slotFt, dot.y - sy * L.slotInFt) : at(dx - 10, dot.y - sy * 14))
    for (let i = 0; i < nD; i++) defence.push(i === 0 && nD === 1 && dOnHash ? onHash : i === 0 ? behind : onHash)
    return { centre: at(dx - L.centreFt, dot.y), forwards, defence }
  }
  for (let i = 0; i < nF; i++) forwards.push(i < 2 ? at(dx - L.wingFt, hash[i]!) : at(dx - 16, dot.y - sy * 8))
  for (let i = 0; i < nD; i++) defence.push(inOz ? at(32, i === 0 ? sy * 20 : -sy * 12) : at(dx - 28, i === 0 ? sy * 12 : -sy * 16))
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
