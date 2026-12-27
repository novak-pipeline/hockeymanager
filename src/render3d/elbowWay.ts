/**
 * Which way round an elbow goes. With shoulder and glove where they are it can only run on a circle, and part of that circle is his chest.
 * Angles (rad) are about the middle of the free part, which reaches `limit` either way.
 *
 * It used to go the shortest way. From one end of the free part to a place near the other end that led through his chest, where the limit
 * put it back every picture: the elbow stayed at the wrong end for seconds and the wrist bent to make up for it.
 */

/** A place inside his chest counts for the end he is at, until the other end is nearer by this much (rad): or he would swing to and fro. */
const KEEP = 0.5

/** Off: the short way, whatever is in it (the renderer's `armSwing` turns it on). */
export const ELBOW_WAY = { on: false }
/** The turn (rad, signed) that takes his elbow from `from` to `goal`, or to the end of the free part that stands for it. */
export function elbowTurn(from: number, goal: number, limit: number): number {
  if (!ELBOW_WAY.on) return Math.atan2(Math.sin(goal - from), Math.cos(goal - from))
  if (limit >= Math.PI - 1e-3) return Math.atan2(Math.sin(goal - from), Math.cos(goal - from))
  let to = goal
  if (Math.abs(goal) > limit) {
    const own = from < 0 ? -1 : 1, side = goal < 0 ? -1 : 1
    const other = side !== own && 2 * (Math.PI - Math.abs(goal)) > KEEP
    to = (other ? -own : own) * limit
  }
  // (both are inside ±limit: straight from one to the other never crosses his chest)
  return to - from
}
