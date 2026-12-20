/**
 * The default league became 32 clubs / 82 games (2026-12-20). Saves embed their
 * own LeagueData, so a career started in the old 16-club, 60-game league must
 * load and keep playing as a 16-club league — no new clubs, no identity data
 * required, no schedule rebuild.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

describe('legacy 16-club saves', () => {
  it('a pre-32-club snapshot (no identity, no tertiary colour) loads and plays on as 16 clubs', () => {
    const data = generateLeague({ seed: 404, teamCount: 16 })
    const career = new Career(data, 404, data.league.teams[3]!)
    career.advance(3)
    const snap = JSON.parse(JSON.stringify(career.exportSnapshot('legacy16', '2026-06-10T00:00:00.000Z')))
    // Strip the fields an old save never had.
    for (const [, team] of snap.leagueData.teams as Array<[string, Record<string, unknown>]>) {
      delete team.identity
      delete (team.colors as Record<string, unknown>).tertiary
    }
    const restored = Career.fromSnapshot(snap)
    expect(restored.getStandings().overall).toHaveLength(16)
    const per = new Map<string, number>()
    for (const g of snap.leagueData.league.schedule as Array<{ homeTeamId: string; awayTeamId: string }>) {
      per.set(g.homeTeamId, (per.get(g.homeTeamId) ?? 0) + 1)
      per.set(g.awayTeamId, (per.get(g.awayTeamId) ?? 0) + 1)
    }
    expect(per.size).toBe(16)
    for (const n of per.values()) expect(n).toBe(60)
    restored.advance(5)
    const rows = restored.getStandings().overall
    expect(rows).toHaveLength(16)
    expect(rows.reduce((s, r) => s + r.gamesPlayed, 0)).toBeGreaterThan(0)
  })
})
