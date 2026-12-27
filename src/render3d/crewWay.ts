/**
 * How an official keeps out of the play: he sees it coming. He knows where everybody will be over the next second and a half, tries the ways
 * he could skate from here (no harder than he can push, the boards where they are) and takes the one nearest to what he wanted that leaves
 * everybody room and stays off the puck. One look along a straight line did not know the boards: he dodged into them and was skated through.
 * Pure math.
 */
import { clampToRink } from './math'
import type { OnIce } from './wayRound'

export const CREW_WAY = {
  /** The moments he looks at (s from now). */
  at: [0.12, 0.25, 0.4, 0.55, 0.7, 0.9, 1.1, 1.3, 1.5],
  /** Room to a player (ft, middle to middle), and what he never gives up while there is another way. */
  roomFt: 5, leastFt: 3.2,
  /** Room to the puck (ft). */
  puckFt: 7,
  /** How hard he pushes to get out of the way (ft/s²), and the fastest he goes for it (ft/s). */
  push: 26, top: 23,
  /** Still in front of a man at the last moment (up to so many ft) is no way out: what it costs him. */
  aheadFt: 24, ahead: 12,
  /** Off the boards (ft): right up against them. */
  boardsFt: 1.5,
} as const

/** Where everybody is at each of those moments, worked out once a picture for the whole crew. */
export interface Ahead { x: number[]; z: number[]; room: number; least: number; worth: number }
export function lookAhead(o: OnIce, room: number = o.room ?? CREW_WAY.roomFt, least: number = CREW_WAY.leastFt, worth = 1): Ahead {
  const pts = [{ t: 0, x: o.x, z: o.z }, ...(o.path ?? []).filter((p) => p.t > 0.01)]
  const last = pts[pts.length - 1]!, before = pts[pts.length - 2]
  const vx = before ? (last.x - before.x) / (last.t - before.t) : o.vx, vz = before ? (last.z - before.z) / (last.t - before.t) : o.vz
  const x: number[] = [], z: number[] = []
  for (const t of CREW_WAY.at) {
    let i = 1
    while (i < pts.length && pts[i]!.t < t) i++
    const a = pts[i - 1]!, b = pts[i]
    if (b) { const k = (t - a.t) / (b.t - a.t); x.push(a.x + (b.x - a.x) * k); z.push(a.z + (b.z - a.z) * k) }
    else { x.push(last.x + vx * (t - last.t)); z.push(last.z + vz * (t - last.t)) }
  }
  return { x, z, room, least, worth }
}

/** What it costs him to skate at (cx, cz) from here: how near he comes to whom, and how soon. Given up once it is over `most`. */
function crowding(w: OnIce, cx: number, cz: number, all: readonly Ahead[], most: number): number {
  let x = w.x, z = w.z, vx = w.vx, vz = w.vz, t0 = 0, cost = 0
  worst.fill(0, 0, all.length)
  for (let i = 0; i < CREW_WAY.at.length; i++) {
    const t = CREW_WAY.at[i]!, dt = t - t0, ax = cx - vx, az = cz - vz, k = Math.min(1, (CREW_WAY.push * dt) / Math.max(1e-6, Math.sqrt(ax * ax + az * az)))
    t0 = t
    vx += ax * k; vz += az * k
    x += vx * dt; z += vz * dt
    // (only by the boards does it take the rink's own shape)
    if (Math.abs(z) > 40 || Math.abs(x) > 70) { const c = clampToRink(x, z, CREW_WAY.boardsFt); x = c.x; z = c.z }
    for (let j = 0; j < all.length; j++) {
      const o = all[j]!, dx = x - o.x[i]!, dz = z - o.z[i]!, dd = dx * dx + dz * dz
      if (dd >= o.room * o.room) continue
      const d = Math.sqrt(dd), c = (1 - t * 0.35) * o.worth * (4 * (o.room - d) + 30 * Math.max(0, o.least - d))
      if (c > worst[j]!) { cost += c - worst[j]!; worst[j] = c }
    }
    if (cost > most) return cost
  }
  // (he lets them by: running on ahead of a carrier, faster than he, was a clear way, the length of the boards)
  const n = CREW_WAY.at.length - 1, dt = CREW_WAY.at[n]! - CREW_WAY.at[n - 1]!
  for (const o of all) {
    const ux = (o.x[n]! - o.x[n - 1]!) / dt, uz = (o.z[n]! - o.z[n - 1]!) / dt, u = Math.hypot(ux, uz)
    if (u < 6) continue
    const dx = x - o.x[n]!, dz = z - o.z[n]!, on = (dx * ux + dz * uz) / u, side = Math.abs(dx * uz - dz * ux) / u
    if (on > 0 && on < CREW_WAY.aheadFt && side < o.room) cost += CREW_WAY.ahead * o.worth * (1 - side / o.room) * (1 - on / CREW_WAY.aheadFt)
  }
  return cost
}
const worst = new Float64Array(64)

/** The ways he tries: standing, and sixteen ways round at four speeds. */
const WAYS = [[0, 0] as const, ...[6, 12, 18, CREW_WAY.top].flatMap((v) => Array.from({ length: 16 }, (_, a) => [Math.cos((a * Math.PI) / 8) * v, Math.sin((a * Math.PI) / 8) * v] as const))]

/** The way he skates instead of (wx, wz), or null: that way is clear. `was` = the way he chose last, kept while it is nearly as good. */
export function crewWay(w: OnIce, wx: number, wz: number, everybody: readonly Ahead[], was?: { x: number; z: number } | null): { x: number; z: number } | null {
  // (only those he could get near at all)
  const all = everybody.filter((o) => CREW_WAY.at.some((t, i) => Math.hypot(w.x - o.x[i]!, w.z - o.z[i]!) < o.room + CREW_WAY.top * t)).slice(0, worst.length)
  const own = crowding(w, wx, wz, all, Infinity)
  if (own < 0.5) return null
  let best = { x: wx, z: wz }, least = own
  const weigh = (x: number, z: number, kept: number): void => {
    const other = 0.35 * Math.hypot(x - wx, z - wz) + 0.2 * Math.hypot(x - w.vx, z - w.vz) - kept
    if (other >= least) return
    const cost = other + crowding(w, x, z, all, least - other)
    if (cost < least) { least = cost; best = { x, z } }
  }
  if (was) weigh(was.x, was.z, 2.5)
  for (const [x, z] of WAYS) weigh(x, z, 0)
  return best
}
