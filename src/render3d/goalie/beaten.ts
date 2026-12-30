/**
 * THE BEATEN GOALIE'S BODY: the reactions of goalieReact.ts as a shape (shapes.ts), so that they go through the same rig as all he does, with
 * a neck, wrists and elbows that end where a man's do. (They were turned onto his bones afterwards: bent over with his trunk twisted, his
 * catching glove came out folded up over his own shoulder.) The bottle has its own file, drink.ts.
 */
import { goalieReactPose, type GoalieReaction } from '../goalieReact'
import { eased } from './after'
import { blend, withPart, type Shape, type V } from './shapes'

/** The net's line and its bar, and how far along it from the middle he pats it (ft). */
const NET = { line: 89, back: 2.2, bar: 4.27, at: 1.95, in: 0.2 } as const
/** How far round his head and shoulders go between them for each (rad). */
const MOST = { board: 0.6, net: 1.25, post: 0.8, bottle: 0, ahead: 0, circle: 0 } as const
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const mix = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

export interface Spot { x: number; z: number; yaw: number }
const endOf = (x: number): 1 | -1 => (x >= 0 ? 1 : -1)
/** What he turns to: the clock over centre ice, the puck in his net, the post. */
function targetOf(kind: GoalieReaction, x: number, side: number): { x: number; z: number } { // (staring ahead or going round: up the ice)
  const e = endOf(x)
  return kind === 'board' || kind === 'ahead' || kind === 'circle' ? { x: 0, z: 0 } : kind === 'net' ? { x: e * (NET.line + NET.back), z: side * 0.6 } : { x: e * NET.line, z: e * 3 }
}
/** How far he comes round on his skates for it (rad), short of square to it: his glove side leads for the post. */
export function beatenTurn(kind: GoalieReaction, s: Spot): number {
  const to = targetOf(kind, s.x, s.z >= 0 ? 1 : -1), yaw = wrap(Math.atan2(to.x - s.x, to.z - s.z) - s.yaw)
  return Math.sign(yaw) * Math.max(0, Math.min(1.5, Math.abs(yaw) - (kind === 'net' ? 1.45 : kind === 'post' ? 0.75 : 0.4)))
}

/** The loop he skates: how far out of his crease and to either side (ft), and when (s after the goal). */
export const LOOP = { out: 5, side: 2.4, from: 2.3, secs: 6.6 } as const

/** Where he stands to pat it, off the line and the middle of his net (ft), and how far the bar is round from straight ahead (rad). */
const BY_POST = { out: 1.95, side: 0.85, round: 0.75 } as const
/** The post: he glides over to the one that is on his glove side with his back to the net (his other hand has the stick). */
export function postStand(s: Spot): { x: number; z: number; yaw: number } {
  const e = endOf(s.x), x = e * (NET.line - BY_POST.out), z = e * BY_POST.side
  return { x, z, yaw: wrap(Math.atan2(e * BY_POST.out, e * (NET.at - BY_POST.side)) - BY_POST.round - s.yaw) }
}

/** His shape `s` seconds after the goal, standing at `at`; `side` = the side of his net he came round to (settled once, so nothing changes under him). */
export function beatenShape(from: Shape, kind: GoalieReaction, s: number, at: Spot, side: 1 | -1 = at.z >= 0 ? 1 : -1): Shape {
  const p = goalieReactPose(kind, s), b = eased(from, p.tall, p.rest)
  if (kind === 'bottle') return b
  const to = targetOf(kind, at.x, side), look = Math.max(-MOST[kind], Math.min(MOST[kind], wrap(Math.atan2(to.x - at.x, to.z - at.z) - at.yaw)))
  const trunk = look * p.trunkTurn
  const out: Shape = {
    ...b, back: [b.back[0] + p.spine + p.chest, b.back[1] + trunk, b.back[2] + p.sway],
    look: [b.look[0] + trunk + look * p.headTurn * 0.7 + p.shake, b.look[1] + p.headPitch],
  }
  if (p.at !== 'post' || p.hand <= 0) return out
  // the glove goes to the bar by way of in front of him
  const e = endOf(at.x), c = Math.cos(at.yaw), n = Math.sin(at.yaw), dx = e * (NET.line - NET.in) - at.x, dz = e * NET.at - at.z
  const bar: V = [dx * c - dz * n, NET.bar + p.pat, dx * n + dz * c], k = p.hand
  const way: V = [bar[0] * 0.5 + 0.45, 3.1, Math.max(1.1, bar[2] * 0.5)], flat = Math.hypot(bar[0], bar[2]) || 1
  const hold = withPart(out, { glove: { p: mix(mix(b.glove.p, way, k), mix(way, bar, k), k), c: 1, g: [bar[0] / flat, -0.15, bar[2] / flat], n: [0, -1, 0], e: [0.9, -0.9, 0] } })
  return blend(out, hold, 0, 0, Math.min(1, k * 1.6))
}
