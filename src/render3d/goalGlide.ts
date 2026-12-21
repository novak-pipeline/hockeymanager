/**
 * Where the scorer goes after a goal. A scorer does not stop: he keeps the speed he shot with and
 * glides (or slides on a knee) round to open ice with the boards behind him, losing speed slowly.
 * One path is planned when he starts (from his own drawn position and velocity) and read by time,
 * so his skates, his facing and the goal camera all follow the same curve. The engine's stream is
 * untouched: this is an offset on the drawn man, handed back to the stream at the end.
 */
import { nearestBoards } from './rinkShape'

export interface GlidePoint { x: number; z: number; heading: number; speed: number }
export type GlideKind = 'knee' | 'upright'

/** Seconds after the goal: the path starts, he is down / into it, he is up again, he is back with the stream. */
export const GLIDE = { from: 0.3, set: 1.45, up: 3.9, end: 6.6 } as const
const DT = 1 / 60
/** ft/s: a man who tipped one in from a standstill takes a stride or two; nobody celebrates at a full sprint. */
const SPEED = { min: 13, max: 20, push: 11, slow: 5 } as const
/** ft/s lost a second: skates on ice, a knee pad on ice, and coming round to his team-mates. */
const DRAG = { upright: 2.2, knee: 4.6, settle: 5 } as const
/** rad/s he can curl at: on his edges before the celebration, and during it. */
const TURN = { before: 2.1, during: 0.42 } as const
/** Heading into a corner with no ice left: he digs in, then comes round tighter at the lower speed. */
const DIG = { drag: 16, to: 9, turn: 1.6, cost: 13 } as const
const NET = { x: 89, half: 8 } as const

const smooth = (x: number) => { const u = Math.max(0, Math.min(1, x)); return u * u * (3 - 2 * u) }

function walk(x: number, z: number, heading: number, speed: number, kind: GlideKind, turn: number, dig: boolean): GlidePoint[] {
  const out: GlidePoint[] = [{ x, z, heading, speed }]
  // the curl eases in and out; what is left over runs on slowly through the celebration
  const early = Math.sign(turn) * Math.min(Math.abs(turn), (dig ? DIG.turn : 1) * TURN.before * (GLIDE.set - GLIDE.from) * 0.62)
  const late = Math.max(-TURN.during, Math.min(TURN.during, (turn - early) / 2))
  for (let t = GLIDE.from + DT; t <= GLIDE.end + 1e-6; t += DT) {
    const u = (t - GLIDE.from) / (GLIDE.set - GLIDE.from)
    const bump = u < 1 ? (30 * u * u * (1 - u) * (1 - u)) / (GLIDE.set - GLIDE.from) : 0
    heading += (early * bump + late * smooth((t - 1) / 0.6) * (1 - smooth((t - GLIDE.up) / 0.8))) * DT
    const floor = dig ? DIG.to : SPEED.min
    if (t < GLIDE.set && speed < floor) speed = Math.min(floor, speed + SPEED.push * DT)
    else if (dig && t < GLIDE.set) speed = Math.max(floor, speed - DIG.drag * DT)
    else {
      const drag = t < GLIDE.set ? DRAG.upright : t < GLIDE.up - 0.5 ? DRAG[kind] : DRAG.settle
      speed = Math.max(Math.min(speed, SPEED.slow), speed - (speed > SPEED.max ? 9 : drag) * DT)
    }
    x += Math.sin(heading) * speed * DT
    z += Math.cos(heading) * speed * DT
    out.push({ x, z, heading, speed })
  }
  return out
}

export class GoalGlide {
  private readonly path: GlidePoint[]
  constructor(start: { x: number; z: number; vx: number; vz: number; face: number }, kind: GlideKind, traffic: ReadonlyArray<{ x: number; z: number; vx: number; vz: number }> = [], lensSide: 1 | -1 = -1) {
    const v = Math.hypot(start.vx, start.vz)
    // (nearly stopped: he sets off the way he faces)
    const heading = v > 3 ? Math.atan2(start.vx, start.vz) : start.face
    let best: GlidePoint[] | null = null
    let low = Infinity
    for (let n = 0; n < 56; n++) {
      const dig = n > 24
      const turn = (dig ? n - 40 : n - 12) * 0.2
      const p = walk(start.x, start.z, heading, Math.max(v, 3), kind, turn, dig)
      let cost = Math.abs(turn) * 1.1 + (dig ? DIG.cost : 0)
      for (let i = 6; i < p.length; i += 6) {
        const q = p[i]!, t = GLIDE.from + i * DT
        if (t > GLIDE.up + 0.4) break
        // clear ice: the boards (a man's length and the room his team-mates need), the net
        const wall = nearestBoards(q.x, q.z).dist
        if (wall < 9 || Math.abs(q.x) > 97 || Math.abs(q.z) > 40) cost += (9 - Math.min(9, wall)) * 1.4 + Math.max(0, 5 - wall) * 12 + (Math.abs(q.x) > 97 || Math.abs(q.z) > 40 ? 30 : 0)
        const nx = Math.abs(q.x) - NET.x
        const net = Math.hypot(Math.max(0, Math.abs(nx) - 3), Math.max(0, Math.abs(q.z) - 3))
        if (net < NET.half) cost += (NET.half - net) * 3 + Math.max(0, 3 - net) * 15
        for (const o of traffic) {
          const reach = Math.min(t, 1.2)
          const d = Math.hypot(o.x + o.vx * reach - q.x, o.z + o.vz * reach - q.z)
          if (d < 5) cost += (5 - d) * 1.1
        }
      }
      // room ahead of him for a lens that looks back at his face from his stick side, the boards and the crowd behind him
      for (const t of [1.2, 2.4, 3.6]) {
        const q = p[Math.round((t - GLIDE.from) / DT)]!, a = p[Math.round((2.2 - GLIDE.from) / DT)]!.heading + 0.3 * lensSide
        const lx = q.x + Math.sin(a) * 19, lz = q.z + Math.cos(a) * 19
        if (Math.abs(lz) > 40 || Math.abs(lx) > 97 || nearestBoards(lx, lz).dist < 3) cost += 4
      }
      if (cost < low) { low = cost; best = p }
    }
    this.path = best!
  }

  at(t: number): GlidePoint {
    const f = Math.max(0, Math.min(this.path.length - 1, (t - GLIDE.from) / DT))
    const i = Math.floor(f), a = this.path[i]!, b = this.path[Math.min(i + 1, this.path.length - 1)]!, k = f - i
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: a.heading + (b.heading - a.heading) * k, speed: a.speed + (b.speed - a.speed) * k }
  }

  /** How much of the drawn man is the path's, not the stream's. `back`: when he starts back to the stream (earlier when he
   *  takes it to the bench); the hand-back always ends by GLIDE.end. */
  share(t: number, back = 4.92): number {
    return smooth((t - GLIDE.from) / 0.35) * (1 - smooth((t - back) / (GLIDE.end - back)))
  }
}
