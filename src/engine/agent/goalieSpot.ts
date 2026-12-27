/**
 * Where a goalie sets up for a puck: on its line to the middle of his net, out as far as the play lets him, and never
 * outside his own posts - from a sharp angle he is on the post, with the puck behind the net on the post it is nearer.
 * Pure geometry in rink feet (goalieJudge.ts judges it; agentSim.ts skates him there).
 */
import type { XY } from '@domain'

const GOAL_X = 89
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v)
const ease = (u: number): number => { const t = clamp(u, 0, 1); return t * t * (3 - 2 * t) }

/** `on: false` = the old spot (5 ft out along the puck's line whatever the angle). `tol`: how far off his spot he lets the play get before he pushes (ft, close / far). `front`: how far in front of his middle the puck meets him; `arm`: his body stops this far short of it, the rest is reach (ft). `round`: how much further out he aims per foot still to go across. */
export const GOALIE_SPOT = { on: true, post: 2.05, tight: 1.7, base: 3.1, perFt: 0.1, most: 5.4, rush: 1.3, aggr: 0.7, wideSharp: 2.1, wideOpen: 4.2, tol: [0.18, 0.9] as const, front: 1, arm: 1.3, round: 0.28 }

/**
 * `own`: the end his net is at (-1 / +1). `rush` 0..1: they are coming at him with speed. `aggr` 0..1: how far out he
 * plays (his positioning). `at`: where he is now (the post he is on with the puck straight behind).
 */
export function goalieSpot(own: number, x: number, y: number, rush: number, aggr: number, at?: XY): XY {
  const S = GOALIE_SPOT, fwd = GOAL_X - x * own
  if (fwd <= 0.5) {
    const side = Math.abs(y) < 1.5 && at && Math.abs(at.y) > 0.8 ? Math.sign(at.y) : y >= 0 ? 1 : -1
    return { x: own * (GOAL_X - 0.7), y: side * S.post }
  }
  const d = Math.max(Math.hypot(fwd, y), 0.1), sin = Math.abs(y) / d, ang = Math.atan2(Math.abs(y), fwd)
  // out to the top of his crease and past it on a rush, backing in with it; in the paint when it is close
  let depth = d < 10 ? S.tight + (S.base - S.tight) * ease((d - 3) / 7) : clamp(S.base + (d - 10) * S.perFt, S.base, S.most)
  depth += (S.rush * rush + S.aggr * (aggr - 0.5)) * ease((d - 14) / 22)
  // never outside his posts: the sharper the angle, the nearer the post
  const wide = S.wideSharp + (S.wideOpen - S.wideSharp) * ease((1.1 - ang) / 0.5)
  if (sin * depth > wide) depth = wide / sin
  return { x: own * (GOAL_X - Math.max(0.6, (fwd / d) * depth)), y: (y / d) * depth }
}
