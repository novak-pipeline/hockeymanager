/**
 * Where and when a blocked shot left its shooter. The event is stamped at the block, and at the blocker: a swing timed off it came
 * a tenth of a second and up to fifty feet after the puck had gone. The frames before it have the puck on its way: back along its
 * flight to the last place it was at his stick.
 */
import type { GameStream } from '../domain/events'
import { playAbsT } from '../domain/streamTime'

/** The puck is still his this near (ft), looked for this far back (s); a flight is no slower than this (ft/s). */
const AT_HIM_FT = 5.5, BACK_S = 1.6, SLOW_FTS = 40

export interface BlockedRelease { t: number; x: number; y: number }
type Spot = { t: number; x: number; y: number; near: boolean; man?: { x: number; y: number } }

/** Release of every blocked shot whose frames show one (play clock, normalised rink spot), by event. */
export function blockedReleases(stream: GameStream): Map<unknown, BlockedRelease> {
  const out = new Map<unknown, BlockedRelease>()
  for (let i = 0; i < stream.length; i++) {
    const ev = stream[i]!
    if (ev.type !== 'blockedShot') continue
    const T = playAbsT(ev)
    let after: Spot = { t: T, x: ev.pos.x, y: ev.pos.y, near: false }, from: Spot | null = null
    for (let j = i - 1; j >= 0; j--) {
      const f = stream[j]!
      if (f.type === 'whistle' || f.type === 'faceoff') break
      if (f.type !== 'frame') continue
      const t = playAbsT(f)
      if (T - t > BACK_S) break
      const m = f.home.find((s) => s.player === ev.shooter) ?? f.away.find((s) => s.player === ev.shooter)
      if (!m) break
      const at: Spot = { t, x: f.puck.x, y: f.puck.y, near: f.puckCarrier === ev.shooter || ft(f.puck, m.pos) < AT_HIM_FT, man: m.pos }
      if (at.near) { from = at; break }
      after = at
    }
    if (!from) continue
    // the flight's own speed, from the first frame of it to the block (or, blocked inside one frame, what it has to be at the least)
    const seen = T - after.t, v = seen > 0.02 ? Math.max(SLOW_FTS, ft(after, ev.pos) / seen) : 100
    // (up to a quarter second lies between the two frames: he carries it on, and lets it go when the flight just makes the next one)
    const span = after.t - from.t, go = from.man && after.man ? { x: after.man.x - from.man.x, y: after.man.y - from.man.y } : { x: 0, y: 0 }
    const at = (k: number): { x: number; y: number } => ({ x: from!.x + go.x * k, y: from!.y + go.y * k })
    let lo = 0, hi = 1
    for (let n = 0; n < 12; n++) { const k = (lo + hi) / 2; if (ft(at(k), after) > v * span * (1 - k)) hi = k; else lo = k }
    out.set(ev, { t: from.t + span * lo, ...at(lo) })
  }
  return out
}
const ft = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot((a.x - b.x) * 100, (a.y - b.y) * 42.5)
