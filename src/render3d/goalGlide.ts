/**
 * Where the scorer goes after a goal. A scorer does not stop: he keeps the speed he shot with and
 * glides (or slides on a knee) round to open ice with the boards behind him, losing speed slowly.
 * One path is planned when he starts (from his own drawn position and velocity) and read by time,
 * so his skates, his facing and the goal camera all follow the same curve. The engine's stream is
 * untouched: this is an offset on the drawn man, handed back to the stream at the end.
 */
import { nearestBoards } from './rinkShape'

export interface GlidePoint { x: number; z: number; heading: number; speed: number }
export type GlideKind = 'knee' | 'upright' | 'glass'

/** Seconds after the goal: the path starts, he is down / into it, he is up again, he is back with the stream. */
export const GLIDE = { from: 0.3, set: 1.45, up: 3.9, end: 8.2 } as const
const DT = 1 / 60
/** ft/s: a man who tipped one in from a standstill takes a stride or two; nobody celebrates at a full sprint. */
const SPEED = { min: 13, max: 20, push: 11, slow: 5 } as const
/** ft/s lost a second: skates on ice, a knee pad on ice, and coming round to his team-mates. */
const DRAG = { upright: 2.2, knee: 4.6, glass: 0, settle: 5 } as const
/** rad/s he can curl at: on his edges before the celebration, and during it. */
const TURN = { before: 2.1, during: 0.42 } as const
/** Heading into a corner with no ice left: he digs in, then comes round tighter at the lower speed. */
const DIG = { drag: 16, to: 9, turn: 1.6, cost: 13 } as const
/** Into the boards: when his chest meets the glass (celly.py GLASS_HIT on the clip), how far his skates stay off them, when he turns away. */
export const GLASS = { hit: 2.47, off: 1.5, turn: 4.1 } as const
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

/** Two strides and up into the nearest good piece of glass, then off along the boards with the others. Null: none he can reach. */
function intoGlass(s: { x: number; z: number }, heading: number, v: number, traffic: ReadonlyArray<{ x: number; z: number }>): GlidePoint[] | null {
  const T = GLASS.hit - GLIDE.from, v0 = Math.max(v, 8)
  let best: { x: number; z: number; nx: number; nz: number } | null = null
  let low = Infinity
  for (let k = 0; k < 72; k++) {
    const b = nearestBoards(s.x + Math.sin((k * Math.PI) / 36) * 34, s.z + Math.cos((k * Math.PI) / 36) * 34)
    const x = b.x - b.nx * GLASS.off, z = b.z - b.nz * GLASS.off
    const dx = x - s.x, dz = z - s.z, d = Math.hypot(dx, dz)
    // (no glass in front of the benches and the boxes; nobody jumps at the end boards behind the net)
    if (d < 11 || d > 38 || Math.abs(b.x) < 48 && Math.abs(b.z) > 40 || Math.abs(b.z) < 12) continue
    const off = Math.abs(((Math.atan2(dx, dz) - heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)
    let cost = off * 5 + Math.abs(d - 25) * 0.35
    for (let i = 1; i < 10; i++) {
      const px = s.x + (dx * i) / 10, pz = s.z + (dz * i) / 10
      if (Math.abs(Math.abs(px) - NET.x - 1) < 5 && Math.abs(pz) < 6) cost += 8
      for (const o of traffic) if (Math.hypot(o.x - px, o.z - pz) < 4) cost += 1.5
    }
    if (off < 2.2 && cost < low) { low = cost; best = { x, z, nx: b.nx, nz: b.nz } }
  }
  if (!best || low > 14) return null
  const out: GlidePoint[] = []
  const m0x = Math.sin(heading) * v0 * T, m0z = Math.cos(heading) * v0 * T, m1x = best.nx * 9 * T, m1z = best.nz * 9 * T
  const face = Math.atan2(best.nx, best.nz)
  // off along the boards toward centre ice, curling away from them
  const along = Math.atan2(-Math.sign(best.x) * Math.abs(best.nz) - best.nx * 0.35, -Math.sign(best.z) * Math.abs(best.nx) - best.nz * 0.35)
  const turn = ((along - face + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
  let x = best.x, z = best.z
  for (let t = GLIDE.from; t <= GLIDE.end + 1e-6; t += DT) {
    if (t <= GLASS.hit) {
      const u = (t - GLIDE.from) / T, u2 = u * u, u3 = u2 * u
      const at = (a: number, b: number, ma: number, mb: number) => (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b + (u3 - u2) * mb
      const px = at(s.x, best.x, m0x, m1x), pz = at(s.z, best.z, m0z, m1z), was = out[out.length - 1]
      const dx = was ? px - was.x : Math.sin(heading) * v0 * DT, dz = was ? pz - was.z : Math.cos(heading) * v0 * DT
      out.push({ x: px, z: pz, heading: Math.atan2(dx, dz), speed: Math.hypot(dx, dz) / DT })
    } else {
      // pressed on it, dropping off it a step back, then round and away
      const back = 2.2 * smooth((t - 2.95) / 0.45) * (1 - smooth((t - 3.5) / 0.6))
      const go = smooth((t - GLASS.turn) / 1.2), sp = 5 * go
      const heading2 = face + turn * go
      x += (-best.nx * back + Math.sin(heading2) * sp) * DT
      z += (-best.nz * back + Math.cos(heading2) * sp) * DT
      out.push({ x, z, heading: heading2, speed: Math.max(back, sp) })
    }
  }
  // one run of headings, without a jump through the half turn
  for (let i = 1; i < out.length; i++) out[i]!.heading = out[i - 1]!.heading + ((out[i]!.heading - out[i - 1]!.heading + 3 * Math.PI) % (2 * Math.PI)) - Math.PI
  return out
}

export class GoalGlide {
  private readonly path: GlidePoint[]
  /** What it came out as: 'glass' only when there was some to reach. */
  readonly kind: GlideKind
  constructor(start: { x: number; z: number; vx: number; vz: number; face: number }, kind: GlideKind, traffic: ReadonlyArray<{ x: number; z: number; vx: number; vz: number }> = [], lensSide: 1 | -1 = -1) {
    const v = Math.hypot(start.vx, start.vz)
    // (nearly stopped: he sets off the way he faces)
    const heading = v > 3 ? Math.atan2(start.vx, start.vz) : start.face
    const jump = kind === 'glass' ? intoGlass(start, heading, v, traffic) : null
    if (jump) { this.path = jump; this.kind = 'glass'; return }
    this.kind = kind === 'glass' ? 'upright' : kind
    let best: GlidePoint[] | null = null
    let low = Infinity
    for (let n = 0; n < 56; n++) {
      const dig = n > 24
      const turn = (dig ? n - 40 : n - 12) * 0.2
      const p = walk(start.x, start.z, heading, Math.max(v, 3), this.kind, turn, dig)
      let cost = Math.abs(turn) * 1.1 + (dig ? DIG.cost : 0)
      for (let i = 6; i < p.length; i += 6) {
        const q = p[i]!, t = GLIDE.from + i * DT
        if (t > 6.4) break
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

  /** How much of the drawn man is the path's, not the stream's, as it takes him over (goalGather.ts skates him back). */
  share(t: number): number {
    return smooth((t - GLIDE.from) / 0.35)
  }
}
