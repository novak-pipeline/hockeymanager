/**
 * Where an NHL goalie would stand, as a judge (goalie.measure.test.ts): the situation read off the puck, and whether a
 * goalie's spot is right for it. Pure geometry in rink feet; the engine's own choice lives in goalieSpot.ts, and is
 * judged by this, never the other way round.
 *
 * The bands are standard goaltending, not this engine's numbers: on the line from the puck to the middle of his net;
 * at or just past the top of the crease for a rush, in the paint for a play in his zone, on the post from a sharp angle
 * or with the puck behind the net, and relaxed out front with the puck at the other end.
 */
export type GoalieSituation = 'far' | 'neutral' | 'rush' | 'point' | 'zone' | 'tight' | 'sharp' | 'behind'

const GOAL_X = 89
const NET_HALF_W = 3

export interface Pt { x: number; y: number }

/** `own`: the end his net is at (-1 / +1). `theirs`: an attacker has the puck; `loose`: nobody does. */
export function situationOf(p: Pt, v: Pt, own: number, theirs: boolean, loose: boolean): GoalieSituation {
  const fwd = GOAL_X - p.x * own
  if (fwd <= 0.5) return 'behind'
  const d = Math.hypot(fwd, p.y)
  if (fwd > 114) return 'far'
  if (fwd > 64) return theirs && v.x * own > 12 ? 'rush' : 'neutral'
  const ang = Math.atan2(Math.abs(p.y), fwd)
  if (ang > (62 * Math.PI) / 180) return 'sharp'
  if (theirs && !loose && v.x * own > 14 && d > 28) return 'rush'
  if (d > 42) return 'point'
  return d < 14 ? 'tight' : 'zone'
}

/** Depth that is right for each, ft: out along the puck's line from the middle of his net (from the goal line when he is on a post): [least, most]. */
export const DEPTH_BAND: Record<GoalieSituation, [number, number]> = {
  far: [3, 14], neutral: [3.5, 11], rush: [4.2, 9], point: [3.4, 6.8], zone: [2.6, 6], tight: [1.4, 4.6], sharp: [0.3, 2.6], behind: [0.2, 1.8],
}
/** How far off the puck's line is still square (ft). */
const OFF_BAND: Record<GoalieSituation, number> = { far: 3, neutral: 1.4, rush: 0.8, point: 0.8, zone: 0.8, tight: 0.9, sharp: 1, behind: 1.1 }

export function judgeSpot(p: Pt, g: Pt, sit: GoalieSituation): { off: number; depth: number; ok: boolean } {
  const own = Math.sign(g.x)
  const out = GOAL_X - g.x * own, depth = sit === 'behind' || sit === 'sharp' ? out : Math.hypot(out, g.y)
  let off: number
  if (sit === 'behind') {
    // on the post the puck is nearer (either, with it straight behind)
    const post = NET_HALF_W - 0.7
    off = Math.abs(p.y) < 1.5 ? Math.max(0, Math.abs(g.y) - post) : Math.abs(g.y - Math.sign(p.y) * post)
  } else if (sit === 'sharp') {
    // sealed to the near post: anywhere from the line's own spot out to the post
    const s = Math.sign(p.y)
    off = Math.max(0, 1.5 - g.y * s, g.y * s - (NET_HALF_W + 0.2))
  } else {
    const fx = GOAL_X - p.x * own, fy = -p.y, L = Math.hypot(fx, fy) || 1
    const rx = (g.x - p.x) * own, ry = g.y - p.y
    off = Math.abs(rx * fy - ry * fx) / L
  }
  const hi = DEPTH_BAND[sit][1], ang = Math.atan2(Math.abs(p.y), Math.max(0.1, GOAL_X - p.x * own))
  // (nobody is asked to stand outside his own posts to be far enough out: from a wide angle the post is as far as he goes)
  const lo = Math.min(DEPTH_BAND[sit][0], (NET_HALF_W - 0.3) / Math.max(0.01, Math.sin(ang)))
  return { off, depth, ok: off <= OFF_BAND[sit] && depth >= lo && depth <= hi }
}
