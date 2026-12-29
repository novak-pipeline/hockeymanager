import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'
import { FOUL_COST } from './constraints'

describe('a stick foul costs the man fouled', () => {
  it('he loses speed while he is held, and the puck where the stick took it', () => {
    const data = generateLeague({ seed: 5 })
    const t = data.league.teams
    let slowed = 0, held = 0, kept = 0, stripped = 0
    // (24 games since 2026-12-29, the bounds unchanged: six give 13 fouls, and one more or less is 0.08. Over 60 games 0.94, the rules of that day on or off)
    for (let seed = 40; seed < 64; seed++) {
      const { stream } = agentSimGame(data.teams.get(t[0]!)!, data.teams.get(t[1]!)!, (id: PlayerId): Player => data.players.get(id)!, { seed })
      const frames = stream.filter((e) => e.type === 'frame')
      for (const p of stream) {
        if (p.type !== 'penalty' || !p.fouled || !p.drawnBy) continue
        const cost = FOUL_COST.kinds[p.infraction]
        if (!cost) continue
        const at = p.fouled.playT, v0 = Math.hypot(p.fouled.vel.x, p.fouled.vel.y)
        const near = frames.filter((f) => f.playT !== undefined && f.playT > at + 1e-6 && f.playT <= at + cost.s)
        const path = near.flatMap((f) => [...f.home, ...f.away].filter((q) => q.player === p.drawnBy).map((q) => ({ t: f.playT!, x: q.pos.x * 100, y: q.pos.y * 42.5 })))
        const a = path.at(-2), b = path.at(-1)
        // (a whistle or a hit in the same breath: another matter)
        if (!a || !b || b.t - a.t < 0.05 || b.t < at + cost.s - 0.25 || v0 < 12) continue
        held++
        // (against what this foul costs, by the middle of that step: a slash takes 1.6 ft/s in all, a hook eight)
        if (Math.hypot(b.x - a.x, b.y - a.y) / (b.t - a.t) < v0 - 0.7 * cost.drag * ((a.t + b.t) / 2 - at)) slowed++
        if (cost.puck === undefined) continue
        if (near.slice(1).some((f) => f.puckCarrier === p.drawnBy)) kept++
        else stripped++
      }
    }
    expect(held).toBeGreaterThan(3)
    expect(slowed / held).toBeGreaterThan(0.8)
    expect(kept).toBeLessThanOrEqual(stripped * 0.1)
  }, 600_000)
})
