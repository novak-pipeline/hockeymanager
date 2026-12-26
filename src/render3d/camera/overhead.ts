/**
 * The Overhead preset (owner, 2026-12: "doesn't show the player properly"): over the play and leaning in a little from the near
 * side, so a man has a body, arms and legs and not only a helmet with a stick. It is read off the finished tape: where the puck is on
 * average over the moments either side of now, so it neither trails a clear nor jumps at one, and when the puck runs away from
 * that average it goes up for a moment and has it still. Pure; world feet, seconds.
 */
import type { MatchTimeline } from '../../render2d/timeline'
import { normXtoWorld, normYtoWorld } from '../math'
import type { DeadWindow } from './stoppages'

export interface Spot { x: number; z: number }

/**
 * `windowS`: the average is taken this long either side of now; `stepS`: read off the tape so often. `whistleS`: this long after a
 * whistle it is still there, then goes to the next dot. `goal`: from and until when after a goal it is with the scorer.
 * `free`: how far off the middle the puck may be (ft) before the picture widens, by `wider` ft a foot.
 */
export const OVERHEAD = { windowS: 1.8, stepS: 0.15, whistleS: 2, goal: [1, 11], free: 16, wider: 1.1 } as const

export class OverheadPath {
  private readonly spots = new Map<number, Spot>()
  constructor(private readonly tape: MatchTimeline, private readonly dead: readonly DeadWindow[], private readonly goals: ReadonlyArray<{ t: number; scorer?: string }>) {}

  /** What the picture is about at `t`: the puck, the scorer after a goal, the next dot in a stoppage. */
  spot(t: number): Spot {
    const O = OVERHEAD
    const at = Math.max(0, Math.min(this.tape.duration - 0.01, t))
    const g = this.goals.find((q) => at >= q.t && at < q.t + O.goal[1])
    const d = this.dead.find((q) => at >= q.from && at < q.to)
    if (d && at > d.from + O.whistleS && !g) return { x: d.x, z: d.z }
    if (g && at >= g.t + O.goal[0]) {
      const s = this.tape.sampleAt(at)
      const h = s?.homeIds?.findIndex((k) => (k as string) === g.scorer) ?? -1
      const a = s?.awayIds?.findIndex((k) => (k as string) === g.scorer) ?? -1
      const p = h >= 0 ? s?.home[h] : a >= 0 ? s?.away[a] : undefined
      if (p) return { x: normXtoWorld(p.x), z: normYtoWorld(p.y) }
    }
    const s = this.tape.sampleAt(d ? Math.max(0, d.from - 0.05) : g ? Math.max(0, g.t - 0.02) : at)
    return s ? { x: normXtoWorld(s.puck.x), z: normYtoWorld(s.puck.y) } : { x: 0, z: 0 }
  }

  private kept(i: number): Spot {
    let s = this.spots.get(i)
    if (!s) this.spots.set(i, (s = this.spot(i * OVERHEAD.stepS)))
    return s
  }

  /** Where the middle of the picture is, and how much further than usual it must see (ft). */
  at(t: number): Spot & { more: number } {
    const { windowS: W, stepS } = OVERHEAD
    const mean = (now: number): Spot => {
      let x = 0, z = 0, sum = 0
      for (let i = Math.ceil((now - W) / stepS); i * stepS < now + W; i++) {
        const w = 1 + Math.cos((Math.PI * (i * stepS - now)) / W), s = this.kept(i)
        x += s.x * w
        z += s.z * w
        sum += w
      }
      return { x: x / sum, z: z / sum }
    }
    const m = mean(t)
    // (how far the puck gets from that over the same moments, evened out the same way)
    let more = 0, sum = 0
    for (let i = Math.ceil((t - W) / stepS); i * stepS < t + W; i++) {
      const w = 1 + Math.cos((Math.PI * (i * stepS - t)) / W)
      more += Math.max(0, Math.abs(this.kept(i).x - m.x) - OVERHEAD.free) * w
      sum += w
    }
    return { ...m, more: (OVERHEAD.wider * more) / sum }
  }
}
