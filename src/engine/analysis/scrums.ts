/**
 * Post-whistle scrums read back from a stream (`StoppageEvent.scrum`): for each man in one, his distance to the
 * nearest man of the other side in it and how far he skates while it is on. Used by scrum.measure.test.ts and the
 * gate in agentSim's tests.
 */
import type { GameStream } from '@domain'

/** Seconds a pair gets to close on each other before the hold is judged. */
export const SCRUM_SETTLE_S = 0.75

export interface ScrumMan {
  id: string
  /** Distance to the nearest opponent in the scrum, ft, one per frame. */
  gaps: number[]
  /** The same from SCRUM_SETTLE_S in. */
  settled: number[]
  /** Distance skated while it was on (all of it / from SCRUM_SETTLE_S in), ft. */
  path: number
  settledPath: number
  /** He was off the ice before it ended. */
  gone: boolean
}
export interface ScrumReading { t: number; s: number; men: ScrumMan[] }

export function judgeScrums(stream: GameStream): ScrumReading[] {
  const out: ScrumReading[] = []
  let live: (ScrumReading & { last: Map<string, { x: number; y: number }> }) | null = null
  for (const e of stream) {
    if (e.type === 'whistle' && e.scrum && e.playT !== undefined) {
      live = { t: e.playT, s: e.scrum.s, men: e.scrum.players.map((p) => ({ id: p as string, gaps: [], settled: [], path: 0, settledPath: 0, gone: false })), last: new Map() }
      out.push(live)
      continue
    }
    if (!live || e.type !== 'frame' || e.playT === undefined) continue
    const u = e.playT - live.t
    if (u > live.s + 1e-6) { live = null; continue }
    const at = new Map<string, { x: number; y: number; home: boolean }>()
    for (const [side, home] of [[e.home, true], [e.away, false]] as const) for (const p of side) at.set(p.player as string, { x: p.pos.x * 100, y: p.pos.y * 42.5, home })
    for (const m of live.men) {
      const me = at.get(m.id)
      if (!me) { m.gone = true; continue }
      let d = Infinity
      for (const o of live.men) {
        const q = at.get(o.id)
        if (q && q.home !== me.home) d = Math.min(d, Math.hypot(q.x - me.x, q.y - me.y))
      }
      const l = live.last.get(m.id)
      const step = l ? Math.hypot(me.x - l.x, me.y - l.y) : 0
      live.last.set(m.id, me)
      m.path += step
      if (d < Infinity) m.gaps.push(d)
      if (u >= SCRUM_SETTLE_S) {
        if (d < Infinity) m.settled.push(d)
        m.settledPath += step
      }
    }
  }
  return out
}
