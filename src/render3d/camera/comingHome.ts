/**
 * The scorer on his way to his bench after the hug: a long lens standing by the boards at the bench side, ahead of him, so he
 * comes to it with his face to us and grows, the rink soft behind him. (From the broadcast side the same three seconds were
 * four men's backs, bent over, and opponents skating home past the lens.) Pure; world feet, seconds.
 */
import { boardsRoom } from '../rinkShape'
import { inTheWay, nearLens, whereIn, type Mover, type Spot } from './clearLine'

/**
 * `y` lens height, `z` how near the boards it may stand; `ftFrom`..`ftTo`: how much of him the picture is high, as he sets off
 * and `inS` later (chest up); `nearFt`: he never comes nearer the lens than this; `headUp`: the look, under his head;
 * `opening`: the lens's (ft): wide, or at this length the first rows behind him are as sharp as he is.
 * `packAt`: with a place no better than this (cost) he is in the middle of them, and the picture is of all of them coming, `pack`
 * times as high from a little higher (`packY`).
 */
export const COMING_HOME = { y: 6, z: [38, 32, 25], ftFrom: 6, ftTo: 4.6, inS: 3, nearFt: 16, minFov: 3.5, maxFov: 24, headUp: 1.05, opening: 1.3, packAt: 0.9, pack: 1.5, packY: 8.5 } as const

/** The moments of the shot looked at (s): as far as the tape gives him (LATER_S), then on as he goes (he went by the lens in the last half second). */
const MOMENTS: readonly number[] = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8, 3.2]
function at(m: Mover, s: number): Spot {
  if (s <= 2.4 || !m.later) return whereIn(m, s)
  const [a, b] = [whereIn(m, 2), whereIn(m, 2.4)]
  const k = (s - 2.4) / 0.4
  return { x: b.x + (b.x - a.x) * k, z: Math.min(41, b.z + (b.z - a.z) * k) }
}

/** Where the lens stands for all of the shot, and how good a place it is (under 1: his face, and nobody in front of it). */
export function comingStand(him: Mover, men: readonly Mover[]): { x: number; z: number; cost: number } {
  const way = MOMENTS.map((s) => at(him, s))
  const all = MOMENTS.map((s) => men.map((m) => at(m, s)))
  const last = way[way.length - 1]!
  const dir = Math.sign(last.x - him.x) || 1
  let best = { x: last.x + dir * 20, z: COMING_HOME.z[0] as number, cost: Infinity }
  for (const z of COMING_HOME.z) for (const on of [10, 16, 22, 28, 36, 46, 0, -10]) {
    const c: Spot = { x: last.x + dir * on, z }
    if (Math.abs(c.x) > 80 || boardsRoom(c.x, c.z) < 2) continue
    let cost = 0.004 * Math.abs(on - 22) + 0.01 * (COMING_HOME.z[0] - z)
    way.forEach((p, i) => {
      const d = Math.hypot(c.x - p.x, c.z - p.z)
      if (d < COMING_HOME.nearFt) cost += 1 + (COMING_HOME.nearFt - d) / 4
      const n = way[i + 1]
      const go = n ? Math.hypot(n.x - p.x, n.z - p.z) : 0
      // (his face: he comes at the lens, not across in front of it)
      if (n && go > 0.5) cost += 0.35 * Math.max(0, 0.93 - ((n.x - p.x) * (c.x - p.x) + (n.z - p.z) * (c.z - p.z)) / (go * d || 1))
      cost += (Math.max(inTheWay(c, p, all[i]!, 1.5), nearLens(c, p, all[i]!, 1.5)) * 2) / MOMENTS.length
    })
    if (cost < best.cost) best = { x: c.x, z: c.z, cost }
  }
  return best
}

/** The lens (deg) that holds him this high in the picture from `dist` ft, `s` into the shot. */
export function comingFov(dist: number, s: number, pack = false): number {
  const C = COMING_HOME
  const u = Math.max(0, Math.min(1, s / C.inS))
  const ft = (C.ftFrom + (C.ftTo - C.ftFrom) * u * u * (3 - 2 * u)) * (pack ? C.pack : 1)
  return Math.max(C.minFov, Math.min(C.maxFov, (2 * Math.atan(ft / 2 / Math.max(4, dist)) * 180) / Math.PI))
}
