/**
 * The fictional league scores like the real one (docs/WORLD-AUDIT.md, 2026-12-23). Quick sim, the whole opening schedule. Before
 * BIG_LEAGUE_LEVEL had a shape it read 2.84-2.88 goals a team-game (NHL about 3.05, the import 3.21-3.24).
 */
import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateFictionalWorld } from './fictionalWorld'
import { quickSimGame } from '@engine/quick/quickSim'

describe('scoring in the fictional league', () => {
  it('is 3.0 to 3.25 goals a team-game, and a defenceman does not shoot like a forward', () => {
    for (const seed of [2029, 77]) {
      const d = generateFictionalWorld({ seed })
      const res = (id: PlayerId): Player => d.players.get(id)!
      let goals = 0
      d.league.schedule.forEach((m, i) => {
        const r = quickSimGame(d.teams.get(m.homeTeamId)!, d.teams.get(m.awayTeamId)!, res, { seed: seed * 1000 + i })
        goals += r.homeGoals + r.awayGoals
      })
      const perTeam = goals / d.league.schedule.length / 2
      expect(perTeam, `seed ${seed}`).toBeGreaterThan(3.0)
      expect(perTeam, `seed ${seed}`).toBeLessThan(3.25)
      const men = d.league.teams.flatMap((t) => d.teams.get(t)!.roster.map(res))
      const mean = (ps: Player[]): number => ps.reduce((n, p) => n + p.composites.scoring, 0) / ps.length
      expect(mean(men.filter((p) => p.position === 'C' || p.position === 'W'))).toBeGreaterThan(mean(men.filter((p) => p.position === 'D')) + 6)
    }
  }, 300_000)
})
