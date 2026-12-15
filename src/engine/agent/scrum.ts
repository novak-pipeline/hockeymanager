/**
 * The men in a post-whistle scrum stay in it (owner, 2026-12-14): opponents pair off at arm's length beside the net,
 * hold on, drift and turn slowly, and only go to the next faceoff once it breaks up. Dead time: the clock is stopped
 * and nothing here draws dice. agentSim.ts picks the moment (AFTER_WHISTLE) and holds the line changes.
 */
import type { Body, MoveCmd } from './physics'
import { GOAL_X, NET_HALF_W, boardsClamp, routeRoundNet } from './rink'

/**
 * gapFt       a pair's gap, centre to centre (bodies touch at 2.7)
 * leadS       where each man is carried to before he can turn in: the spot is the middle of those points
 * second/thirdFt  another pair joins if they are this close to each other; an odd man if this close to a pair
 * driftFtS    the pair drifts this fast, away from the net; turnS: and turns (rad/s)
 * apartFt     two pairs' middles are at least this far apart
 * speed       closing on each other: base + k x distance, at most max (ft/s)
 */
export const SCRUM = { gapFt: 3, leadS: 0.45, secondFt: 13, thirdFt: 11, driftFtS: 0.7, turnS: 0.22, apartFt: 6.5, speedBase: 4, speedK: 1.8, speedMax: 16 } as const

type At = Pick<Body, 'x' | 'y' | 'vx' | 'vy' | 'radius'>
interface Knot<B> {
  /** The man alone on his side of it, and the one or two against him (left place first). */
  one: B
  others: B[]
  x: number
  y: number
  /** Bearing from the middle to `one`, and which way the knot turns. */
  ang: number
  turn: 1 | -1
}
export interface ScrumPlan<B> { since: number; until: number; men: Set<B>; knots: Knot<B>[] }

const lead = (b: At): { x: number; y: number } => ({ x: b.x + b.vx * SCRUM.leadS, y: b.y + b.vy * SCRUM.leadS })

/** Beside or in front of the net, never in the cage or on the goalie. */
function clearOfNet(x: number, y: number): { x: number; y: number } {
  const sx = x < 0 ? -1 : 1
  const side = NET_HALF_W + 5
  let ax = x * sx
  let ay = y
  if (Math.abs(ay) < side) {
    if (ax > GOAL_X - 3) ay = (ay < 0 ? -1 : 1) * side
    else ax = Math.min(ax, GOAL_X - 3 - 5 * (1 - Math.abs(ay) / side))
  }
  const h = boardsClamp(ax * sx, ay, 3.4)
  return { x: h.x, y: h.y }
}

/** Who is in it and with whom: the nearest opponents pair off (two pairs at most), an odd man piles in on a lone pair. */
export function planScrum<B extends At>(atk: readonly B[], dfn: readonly B[], now: number, secs: number): ScrumPlan<B> {
  const cand: { a: B; d: B; ft: number }[] = []
  for (const a of atk) for (const d of dfn) {
    const p = lead(a)
    const q = lead(d)
    // (a man on the far side of the cage has to come round it)
    cand.push({ a, d, ft: Math.hypot(p.x - q.x, p.y - q.y) + (routeRoundNet(a.x, a.y, d.x, d.y, a.radius) ? 8 : 0) })
  }
  cand.sort((p, q) => p.ft - q.ft)
  const men = new Set<B>()
  const knots: Knot<B>[] = []
  for (const c of cand) {
    if (men.has(c.a) || men.has(c.d) || knots.length >= 2 || (knots.length === 1 && c.ft > SCRUM.secondFt)) continue
    men.add(c.a)
    men.add(c.d)
    knots.push(knot(c.a, [c.d]))
  }
  if (knots.length === 1) {
    const k = knots[0]!
    let best: B | null = null
    let bd: number = SCRUM.thirdFt
    for (const b of [...atk, ...dfn]) {
      if (men.has(b)) continue
      const p = lead(b)
      const d = Math.hypot(p.x - k.x, p.y - k.y) + (routeRoundNet(b.x, b.y, k.x, k.y, b.radius) ? 8 : 0)
      if (d < bd) {
        bd = d
        best = b
      }
    }
    if (best) {
      men.add(best)
      const attacker = atk.includes(best)
      const a = k.one
      const d = k.others[0]!
      knots[0] = attacker ? knot(d, [a, best]) : knot(a, [d, best])
    }
  }
  if (knots.length === 2) {
    const [p, q] = knots as [Knot<B>, Knot<B>]
    const dx = q.x - p.x
    const dy = q.y - p.y
    const d = Math.hypot(dx, dy)
    if (d < SCRUM.apartFt) {
      // (stacked on one spot: one either side of it, across the ice)
      const ux = d > 0.1 ? dx / d : 0
      const uy = d > 0.1 ? dy / d : 1
      const k = (SCRUM.apartFt - d) / 2
      Object.assign(p, clearOfNet(p.x - ux * k, p.y - uy * k))
      Object.assign(q, clearOfNet(q.x + ux * k, q.y + uy * k))
    }
  }
  return { since: now, until: now + secs, men, knots }
}

function knot<B extends At>(one: B, others: B[]): Knot<B> {
  const p = lead(one)
  const qs = others.map(lead)
  const qx = qs.reduce((a, q) => a + q.x, 0) / qs.length
  const qy = qs.reduce((a, q) => a + q.y, 0) / qs.length
  const m = clearOfNet((p.x + qx) / 2, (p.y + qy) / 2)
  // (turning the way they already pass each other, so nobody has to check up and come back)
  const spin = (p.x - qx) * (one.vy - others[0]!.vy) - (p.y - qy) * (one.vx - others[0]!.vx)
  const ang = Math.atan2(p.y - qy, p.x - qx)
  // (two against one: the left place to the man already on that side, so they never cross)
  const left = (b: B): number => -(b.x - p.x) * Math.sin(ang) + (b.y - p.y) * Math.cos(ang)
  return { one, others: [...others].sort((a, b) => left(b) - left(a)), x: m.x, y: m.y, ang, turn: spin >= 0 ? 1 : -1 }
}

/** Where each man in it goes now: his place in the knot, facing his man. */
export function scrumCmds<B extends At>(plan: ScrumPlan<B>, now: number): Map<B, MoveCmd> {
  const out = new Map<B, MoveCmd>()
  const u = now - plan.since
  for (const k of plan.knots) {
    const away = Math.hypot(k.x - Math.sign(k.x) * GOAL_X, k.y) || 1
    const c = boardsClamp(k.x + ((k.x - Math.sign(k.x) * GOAL_X) / away) * SCRUM.driftFtS * u, k.y + (k.y / away) * SCRUM.driftFtS * u, 3.2)
    const ang = k.ang + k.turn * SCRUM.turnS * u
    const ux = Math.cos(ang)
    const uy = Math.sin(ang)
    const half = SCRUM.gapFt / 2
    const go = (b: B, x: number, y: number, face: At): void => {
      const wp = routeRoundNet(b.x, b.y, x, y, b.radius)
      const tx = wp?.x ?? x
      const ty = wp?.y ?? y
      const d = Math.hypot(tx - b.x, ty - b.y)
      out.set(b, { tx, ty, speed: Math.min(SCRUM.speedMax, SCRUM.speedBase + SCRUM.speedK * d), arrive: !wp, urgency: 0.94, faceX: face.x, faceY: face.y })
    }
    go(k.one, c.x + ux * half, c.y + uy * half, k.others[0]!)
    const two = k.others.length > 1
    k.others.forEach((b, i) => {
      // two on one: side by side against him, each within his reach
      const back = two ? half * 0.8 : half
      const side = two ? (i === 0 ? 1.5 : -1.5) : 0
      go(b, c.x - ux * back - uy * side, c.y - uy * back + ux * side, k.one)
    })
  }
  return out
}
