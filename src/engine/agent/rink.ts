/**
 * Rink geometry for the agent engine, in real FEET (origin at center ice,
 * x goal-to-goal ±100, y boards-to-boards ±42.5) — the same orientation as the
 * normalized stream coordinates (x/100, y/42.5), so conversion is a scale.
 *
 * The sheet is a rounded rectangle (28-ft corner radius, NHL); nets sit on the
 * goal lines at x = ±89 (6 ft mouth, ~3.3 ft deep, extending toward the end
 * boards). Faceoff dots are the 3D sheet's painted ones (NHL geometry, W3 S3)
 * so a whistle comes back to a dot the viewer can see.
 */
import type { XY } from '@domain'

export const HALF_X = 100
export const HALF_Y = 42.5
export const CORNER_R = 28
export const GOAL_X = 89
export const NET_HALF_W = 3
export const NET_DEPTH = 3.4
/** Offensive blue line, feet from center. */
export const BLUE_X = 25
/** Crease radius (semi-circle), feet. */
export const CREASE_R = 6
/** Half the crease's width at the goal line: a foot outside each post. */
export const CREASE_HALF_W = 4

/**
 * Faceoff dots (feet): center, four neutral-zone, four end-zone — the NHL
 * sheet the 3D renderer draws (iceCanvas: end dots 20 ft out from the goal
 * line, 44 ft apart; neutral dots 5 ft outside the blue line). They were the
 * old 2D engine's normalized dots (0.6 / 0.55 → 60 ft, 23.4 ft), which put
 * every end-zone faceoff 9 ft up the slot from the drawn dot (owner, reel S2:
 * "they're not dropping on the faceoff dot"; W3 S3).
 */
export const DOT_EZ_X = 69
export const DOT_NZ_X = 20
export const DOT_Y = 22
export const CENTER: XY = { x: 0, y: 0 }
export const ALL_DOTS_FT: XY[] = [
  CENTER,
  { x: -DOT_NZ_X, y: -DOT_Y },
  { x: -DOT_NZ_X, y: DOT_Y },
  { x: DOT_NZ_X, y: -DOT_Y },
  { x: DOT_NZ_X, y: DOT_Y },
  { x: -DOT_EZ_X, y: -DOT_Y },
  { x: -DOT_EZ_X, y: DOT_Y },
  { x: DOT_EZ_X, y: -DOT_Y },
  { x: DOT_EZ_X, y: DOT_Y }
]

export const toNorm = (p: XY): XY => ({ x: p.x / HALF_X, y: p.y / HALF_Y })
export const toFt = (p: XY): XY => ({ x: p.x * HALF_X, y: p.y * HALF_Y })

export interface BoardHit {
  /** True when the point was outside the (inset) boards and was projected back. */
  hit: boolean
  x: number
  y: number
  /** Outward unit normal of the boards at the contact point. */
  nx: number
  ny: number
}

/**
 * Keep a point `margin` feet inside the boards. Returns the projected point
 * and the outward normal where it touched (hit=false → unchanged).
 */
export function boardsClamp(x: number, y: number, margin: number): BoardHit {
  const hx = HALF_X - margin
  const hy = HALF_Y - margin
  const r = Math.max(1, CORNER_R - margin)
  const cx = hx - r
  const cy = hy - r
  const sx = x < 0 ? -1 : 1
  const sy = y < 0 ? -1 : 1
  const ax = Math.abs(x)
  const ay = Math.abs(y)
  if (ax > cx && ay > cy) {
    const dx = ax - cx
    const dy = ay - cy
    const d = Math.hypot(dx, dy)
    if (d <= r) return { hit: false, x, y, nx: 0, ny: 0 }
    const ux = dx / d
    const uy = dy / d
    return { hit: true, x: sx * (cx + ux * r), y: sy * (cy + uy * r), nx: sx * ux, ny: sy * uy }
  }
  if (ax > hx) return { hit: true, x: sx * hx, y, nx: sx, ny: 0 }
  if (ay > hy) return { hit: true, x, y: sy * hy, nx: 0, ny: sy }
  return { hit: false, x, y, nx: 0, ny: 0 }
}

/** Does the segment a-b pass through the box [x0,x1] x [-hy,hy]? (Liang-Barsky) */
function segHitsBox(ax: number, ay: number, bx: number, by: number, x0: number, x1: number, hy: number): boolean {
  let t0 = 0
  let t1 = 1
  const dx = bx - ax
  const dy = by - ay
  const edges: [number, number][] = [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay + hy], [dy, hy - ay]]
  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return false
      continue
    }
    const r = q / p
    if (p < 0) {
      if (r > t1) return false
      if (r > t0) t0 = r
    } else {
      if (r < t0) return false
      if (r < t1) t1 = r
    }
  }
  return t1 - t0 > 1e-6
}

/**
 * The way round a net. A skater at (x, y) whose straight line to (tx, ty) runs
 * through a cage (a man behind the net going to the slot, a checker in the
 * crease going at a carrier behind it) is given the corner of the cage to skate
 * to first; null when the line is clear. `pad` is his radius. Without it two
 * men stood pushing on opposite sides of the cage (flow.measure: a carrier
 * behind the net and his checker in front of it, up to 99 s of game clock).
 */
export function routeRoundNet(x: number, y: number, tx: number, ty: number, pad: number): { x: number; y: number } | null {
  for (const sign of [1, -1]) {
    const x0 = GOAL_X - pad + 0.1
    const x1 = GOAL_X + NET_DEPTH + pad - 0.1
    const hy = NET_HALF_W + 0.4 + pad - 0.1
    const ax = x * sign
    const bx = tx * sign
    if (Math.min(ax, bx) > x1 || Math.max(ax, bx) < x0) continue
    // a target inside the cage's box is not routed (the crease rule moves it)
    if (bx > x0 && bx < x1 && Math.abs(ty) < hy) continue
    if (!segHitsBox(ax, y, bx, ty, x0, x1, hy)) continue
    const m = 1.6
    const cs = [
      { x: x0 - m, y: hy + m },
      { x: x0 - m, y: -hy - m },
      { x: x1 + m, y: hy + m },
      { x: x1 + m, y: -hy - m },
    ]
    const clear = (p: { x: number; y: number }, q: { x: number; y: number }): boolean => !segHitsBox(p.x, p.y, q.x, q.y, x0, x1, hy)
    const dist = (p: { x: number; y: number }, q: { x: number; y: number }): number => Math.hypot(p.x - q.x, p.y - q.y)
    const from = { x: ax, y }
    const to = { x: bx, y: ty }
    let best: { x: number; y: number } | null = null
    let bestCost = Infinity
    for (const c1 of cs) {
      if (!clear(from, c1)) continue
      let rest = Infinity
      if (clear(c1, to)) rest = dist(c1, to)
      else for (const c2 of cs) if (c2 !== c1 && clear(c1, c2) && clear(c2, to)) rest = Math.min(rest, dist(c1, c2) + dist(c2, to))
      const cost = dist(from, c1) + rest
      if (cost < bestCost) {
        bestCost = cost
        best = c1
      }
    }
    if (best) return { x: best.x * sign, y: best.y }
  }
  return null
}

/**
 * THE SLOT (the danger area, the same shape in front of both nets): from just
 * off the goal line out to the top of the circles, a stick outside the posts
 * widening to the dots. `netSign` is the side of the net (+1 / -1). The same
 * lines as the stream detector (analysis/danger.ts inSlot).
 */
export const SLOT = { minD: 3, maxD: 30, innerY: 5, widen: 0.85, maxY: 20 }
export function inSlotFt(x: number, y: number, netSign: number): boolean {
  const d = GOAL_X - x * netSign
  if (d < SLOT.minD || d > SLOT.maxD) return false
  return Math.abs(y) <= Math.min(SLOT.maxY, SLOT.innerY + d * SLOT.widen)
}

/** Distance (ft) from a point to the nearest boards (0 at the boards). */
export function distToBoards(x: number, y: number): number {
  const ax = Math.abs(x)
  const ay = Math.abs(y)
  const cx = HALF_X - CORNER_R
  const cy = HALF_Y - CORNER_R
  if (ax > cx && ay > cy) return CORNER_R - Math.hypot(ax - cx, ay - cy)
  return Math.min(HALF_X - ax, HALF_Y - ay)
}

/**
 * The net behind goal line `sign` as an obstacle box (ft): skaters and the
 * puck can't pass through it. Returns the pushed-out point, or null if clear.
 */
export function netPush(x: number, y: number, sign: number, pad: number): { x: number; y: number; nx: number; ny: number } | null {
  const x0 = GOAL_X - pad
  const x1 = GOAL_X + NET_DEPTH + pad
  const hy = NET_HALF_W + 0.4 + pad
  const ax = x * sign
  if (ax < x0 || ax > x1 || Math.abs(y) > hy) return null
  // Push out along the shallowest axis.
  const dFront = ax - x0
  const dBack = x1 - ax
  const dSide = hy - Math.abs(y)
  if (dSide <= dFront && dSide <= dBack) {
    const sy = y < 0 ? -1 : 1
    return { x, y: sy * hy, nx: 0, ny: sy }
  }
  if (dFront <= dBack) return { x: sign * x0, y, nx: -sign, ny: 0 }
  return { x: sign * x1, y, nx: sign, ny: 0 }
}

/**
 * HIS OWN CREASE (Max, 2026-12-25: a defenceman "literally skates the puck past the goal line"). The blue paint in front of net `sign`
 * (8 ft wide, its front an arc 6 ft off the middle of the goal line), grown by `front` and `side` ft. Behind the goal line it is not
 * the crease: a man may carry the puck round the back of his own net. Returns the nearest way out, or null when (x, y) is clear.
 */
export function creasePush(x: number, y: number, sign: number, front: number, side: number): { x: number; y: number; nx: number; ny: number; d: number } | null {
  const u = GOAL_X - x * sign
  const hy = CREASE_HALF_W + side
  const r = Math.hypot(u, y)
  if (u < 0 || Math.abs(y) >= hy || r >= CREASE_R + front) return null
  const dSide = hy - Math.abs(y)
  const dFront = CREASE_R + front - r
  const sy = y < 0 ? -1 : 1
  if (dSide <= dFront || r < 0.01) return { x, y: sy * hy, nx: 0, ny: sy, d: dSide }
  return { x: sign * (GOAL_X - (u / r) * (CREASE_R + front)), y: (y / r) * (CREASE_R + front), nx: (-sign * u) / r, ny: y / r, d: dFront }
}

/**
 * The way round the front of net `sign` for a man whose straight line runs through its crease: the point to skate at instead, `off` ft
 * from the middle of the goal line, on the side of it his line passes. Null when the line is clear.
 */
export function routeRoundCrease(x: number, y: number, tx: number, ty: number, sign: number, off: number): { x: number; y: number } | null {
  const u = GOAL_X - x * sign
  const tu = GOAL_X - tx * sign
  if (u < 0 && tu < 0) return null
  const dx = tu - u
  const dy = ty - y
  const l2 = dx * dx + dy * dy
  const k = l2 < 1e-6 ? 0 : Math.max(0, Math.min(1, -(u * dx + y * dy) / l2))
  const nu = u + dx * k
  const ny = y + dy * k
  // (nearest the net where he stands: he is leaving it; behind the goal line: the cage's own business)
  if (k === 0 || nu < -0.5 || Math.hypot(nu, ny) >= off - 0.5) return null
  const pu = Math.max(nu, 0.5)
  const r = Math.max(Math.hypot(pu, ny), 0.01)
  return { x: sign * (GOAL_X - (pu / r) * off), y: (ny / r) * off }
}
