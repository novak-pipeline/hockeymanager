import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { extractActionCues } from './choreo'
import { agentSimGame } from '@engine/agent/agentSim'

describe('a tripped man goes down', () => {
  it('says when and where he fell, he loses the puck, slides on and stops, and the 3D view shows it then', () => {
    const data = generateLeague({ seed: 5 })
    const t = data.league.teams
    const { stream } = agentSimGame(data.teams.get(t[0]!)!, data.teams.get(t[1]!)!, (id: PlayerId): Player => data.players.get(id)!, { seed: 35 })
    const trips = stream.filter((e) => e.type === 'penalty').filter((e) => e.infraction === 'tripping' && e.drawnBy)
    const fell = trips.filter((e) => e.fell)
    expect(fell.length).toBeGreaterThan(0)
    const frames = stream.filter((e) => e.type === 'frame')
    const cues = extractActionCues(stream)
    for (const p of fell) {
      const at = p.fell!.playT
      const near = frames.filter((f) => f.playT !== undefined && f.playT >= at - 0.05 && f.playT <= at + 1.8)
      const path = near.flatMap((f) => [...f.home, ...f.away].filter((q) => q.player === p.drawnBy).map((q) => ({ t: f.playT!, x: q.pos.x * 100, y: q.pos.y * 42.5 })))
      expect(path.length).toBeGreaterThan(3)
      const v = (a: (typeof path)[0], b: (typeof path)[0]): number => Math.hypot(b.x - a.x, b.y - a.y) / Math.max(0.01, b.t - a.t)
      const v0 = Math.hypot(p.fell!.vel.x, p.fell!.vel.y)
      expect(v(path[0]!, path[1]!)).toBeLessThan(v0 + 4) // no shove
      expect(v(path.at(-2)!, path.at(-1)!)).toBeLessThan(v0 * 0.6 + 1)
      expect(near.filter((f) => f.playT! > at + 0.3).every((f) => f.puckCarrier !== p.drawnBy)).toBe(true)
      expect(cues.some((c) => c.kind === 'hit' && c.trip && c.knockdown && c.targetId === p.drawnBy && Math.abs(c.absT - at) < 1e-6)).toBe(true)
    }
  })
})
