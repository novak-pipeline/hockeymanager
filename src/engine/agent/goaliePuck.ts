/**
 * The goalie playing the puck: when he leaves his net for a dump or a rim, the way round the post, stopping it for his
 * defenceman, and the way home. Pure decisions in rink feet; agentSim.ts (stepGoalie) skates him and stops the puck.
 *
 * He goes only for a puck he is at well before any of theirs, only where he may play it (in front of his goal line, or
 * behind it inside the trapezoid), and a poor puck handler stays home more.
 */
import type { XY } from '@domain'

const GOAL_X = 89

/**
 * `within`: how far ahead he reads the puck (s). `v`: what he covers going out (ft/s) and `start` s to get going. `spare`: how long
 * before their first man he must be there (s), less for a good puck handler (`spareHands`). `reach`: his stick (ft). `hold`: how
 * long he stands over it (s). `giveUp`: he comes home if their first man is this near the puck (s).
 */
export const GOALIE_PUCK = { on: true, within: 2.6, v: 13, start: 0.25, spare: 2.0, spareHands: 0.8, reach: 3.2, hold: 0.35, giveUp: 0.9, vMax: 16, frontFt: 14 }

export interface Out { phase: 'go' | 'hold' | 'home'; at: XY; side: 1 | -1; since: number }

/** May he play it here? In front of the goal line near his net, or behind it inside the trapezoid (11 ft either side at the line, 14 at the boards). */
export function mayPlay(own: number, q: XY): boolean {
  const back = q.x * own - GOAL_X
  if (back > 0.5) return back < 10.2 && Math.abs(q.y) < 11 + 0.3 * back - 0.5
  return back > -GOALIE_PUCK.frontFt && Math.abs(q.y) < 14 && Math.abs(q.y) > 3.5
}

/** The way from his net to `at`: round the post on `side` when it is behind the goal line. */
export function wayTo(own: number, g: XY, at: XY, side: 1 | -1): XY {
  const back = at.x * own > GOAL_X, gBack = g.x * own > GOAL_X + 1.2
  if (back === gBack) return at
  // (his hip clears the iron by a foot, going and coming)
  const post = { x: own * (GOAL_X - 0.6), y: side * 5.1 }, past = { x: own * (GOAL_X + 2.6), y: side * 5.1 }
  if (back) return g.y * side > 4.4 ? past : post
  return g.x * own > GOAL_X + 3 || g.y * side < 4.2 ? past : post
}
const far = (a: XY, b: XY): number => Math.hypot(a.x - b.x, a.y - b.y)
/** Feet to skate from `g` to `at`. */
export function wayFt(own: number, g: XY, at: XY, side: 1 | -1): number {
  if (at.x * own <= GOAL_X) return far(g, at)
  const post = { x: own * GOAL_X, y: side * 5.1 }
  return far(g, post) + far(post, at)
}

/**
 * The spot he goes out to, or null: the first place on the puck's way where he is in time and they are not.
 * `theirs(q)`: seconds until their first man is at q. `hands` 0..1: his puck handling.
 */
export function goesOut(own: number, g: XY, pathAt: (t: number) => XY, theirs: (q: XY) => number, hands: number): Out | null {
  const P = GOALIE_PUCK
  for (let t = 0.3; t <= P.within; t += 0.1) {
    const at = pathAt(t)
    if (!mayPlay(own, at)) continue
    // (off the boards by the width of him)
    const q = { x: Math.min(97.2, at.x * own) * own, y: at.y }
    const side: 1 | -1 = Math.abs(q.y) < 1 ? (g.y >= 0 ? 1 : -1) : q.y > 0 ? 1 : -1
    if (P.start + wayFt(own, g, q, side) / P.v > t + 0.05) continue
    if (theirs(q) < t + P.spare - P.spareHands * hands) return null
    return { phase: 'go', at: q, side, since: 0 }
  }
  return null
}
