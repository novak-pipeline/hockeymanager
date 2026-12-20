/**
 * Where each man is about to go, read off the stream (?mc=1). The sim's next second is already there, so a turn, a stop
 * or a push starts when he would start it and not once the drawn body has already changed. A grid of snapshots GRID_S
 * apart is kept, so a frame costs one new sample every few frames whatever the number of men.
 */
import type { PosSnapshot } from '../render2d/timeline'
import type { SkateInput } from './captureSkating'

const GRID_S = 0.1
type XZ = readonly [number, number]
type Vel = { x: number; z: number; s: number }

export class SkateAhead {
  private readonly grid = new Map<number, Map<string, XZ>>()

  constructor(private readonly sample: (t: number) => PosSnapshot | null | undefined, private readonly toX: (n: number) => number, private readonly toZ: (n: number) => number) {}

  private at(k: number): Map<string, XZ> {
    let m = this.grid.get(k)
    if (!m) {
      m = new Map()
      const s = this.sample(k * GRID_S)
      if (s) for (const [ids, men] of [[s.homeIds, s.home], [s.awayIds, s.away]] as const) ids?.forEach((id, i) => { const p = men[i]; if (id && p) m!.set(id as string, [this.toX(p.x), this.toZ(p.y)]) })
      if (this.grid.size > 40) for (const j of this.grid.keys()) if (j < k - 25 || j > k + 25) this.grid.delete(j)
      this.grid.set(k, m)
    }
    return m
  }

  /** His velocity at time t (ft/s), null when he is not on the ice there. */
  velocity(id: string, t: number): Vel | null {
    const u = t / GRID_S
    const k = Math.floor(u)
    const a = this.at(k - 1).get(id), b = this.at(k).get(id), c = this.at(k + 1).get(id), d = this.at(k + 2).get(id)
    if (!a || !b || !c || !d) return null
    const f = u - k
    const v = (i: 0 | 1) => ((c[i] - a[i]) * (1 - f) + (d[i] - b[i]) * f) / (2 * GRID_S)
    const x = v(0), z = v(1), s = Math.hypot(x, z)
    return s > 50 ? null : { x, z, s }
  }

  /** The skating he is doing and about to do, `heading` = the way he faces (atan2(x, z)). Null off the stream's map. */
  read(id: string, t: number, heading: number): SkateInput | null {
    const v: Vel[] = []
    for (let i = 0; i <= 10; i++) {
      const q = this.velocity(id, t + i * 0.1)
      if (!q) break
      v.push(q)
    }
    if (v.length < 4) return null
    const n = v[0]!, soon = v[3]!
    const bend = (a: Vel, b: Vel) => (a.s > 1.5 && b.s > 1.5 ? Math.atan2(b.x * a.z - b.z * a.x, a.x * b.x + a.z * b.z) : 0)
    let swing = 0
    for (let i = 1; i < Math.min(8, v.length); i++) swing += bend(v[i - 1]!, v[i]!)
    let turn = 0
    for (let i = 1; i <= 3; i++) turn += bend(v[i - 1]!, v[i]!) / 0.3
    let stopIn: number | null = null
    let reverse = false
    if (n.s > 7) {
      let m = 0
      v.forEach((q, i) => { if (q.s < v[m]!.s) m = i })
      const out = v[Math.min(v.length - 1, m + 4)]!
      reverse = out.s > 2.5 && out.x * n.x + out.z * n.z < -0.2 * out.s * n.s
      // back the other way, or brakes on harder than a glide could explain
      if (m > 0 && (reverse ? v[m]!.s < 0.45 * n.s : v[m]!.s < 7.5 && (n.s - v[Math.min(m, 4)]!.s) / (Math.min(m, 4) * 0.1) > 13)) stopIn = m * 0.1
    }
    return { speed: n.s, forward: n.x * Math.sin(heading) + n.z * Math.cos(heading), turn, accel: (soon.s - n.s) / 0.3, swing, stopIn, reverse }
  }
}
