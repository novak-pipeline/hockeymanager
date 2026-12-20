/**
 * Shot coverage rules for the live broadcast camera (owner, 2026-10-31:
 * "weird angles for shots"; docs/3D-JANK-RUBRIC.md line 7).
 *
 *  - From SHOT_PRE_S before a release to SHOT_POST_S after it, the frame holds
 *    the SHOOTER and the NET he shoots at (the camera starts working toward the
 *    net before the puck leaves, like a TV operator who reads the play).
 *  - No cut lands inside that window in live play (the director's cuts are
 *    already stoppage-only; VT25 judges the drawn picture).
 *  - Live play is shot from the broadcast side only (the camera on −z, looking
 *    toward +z): never across the 180° line (VT27).
 *
 * Pure (no THREE): the renderer and the detectors share the numbers.
 */

/** The window around a release (game s): the frame holds shooter + net, and no live cut lands in it. */
export const SHOT_PRE_S = 1.5
export const SHOT_POST_S = 0.5
/** Where the camera aims at a net: the goal mouth, crossbar height (world ft; the goal line is at ±89). */
export const NET_X_FT = 89
export const NET_AIM_Y_FT = 2
/**
 * A shot from farther than this from the net (an empty-netter from his own
 * end, a clear on net) cannot hold both in one broadcast frame: the camera
 * holds the shooter and the play carries the frame to the net.
 */
export const LONG_SHOT_FT = 100

export interface ShotMark {
  /** Release, absolute game s. */
  t: number
  /** World x sign of the net it is aimed at. */
  net: 1 | -1
  /** The shooter (player id). */
  by: string
}

/** The release whose window covers `t` (the nearest one ahead when two overlap), or null. */
export function shotWindowAt(shots: readonly ShotMark[], t: number): ShotMark | null {
  let best: ShotMark | null = null
  for (const s of shots) {
    if (t < s.t - SHOT_PRE_S || t > s.t + SHOT_POST_S) continue
    if (!best || Math.abs(s.t - t) < Math.abs(best.t - t)) best = s
  }
  return best
}

/** The goal mouth a shot is aimed at (world ft). */
export function netPoint(net: 1 | -1): { x: number; y: number; z: number } {
  return { x: net * NET_X_FT, y: NET_AIM_Y_FT, z: 0 }
}
