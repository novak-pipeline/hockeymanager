import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

describe('Career — profile action facts + recent game log', () => {
  it('logs each game a player plays and exposes it, plus action facts, on the profile', () => {
    const data = generateLeague({ seed: 8 })
    const userId = data.league.teams[2]!
    const career = new Career(data, 8, userId)
    for (let i = 0; i < 5; i++) career.advanceDay()

    const team = data.teams.get(userId)!
    const skaterId = team.roster.find((id) => data.players.get(id)?.position !== 'G')!
    const prof = career.getPlayer(skaterId as string)
    expect(prof.recentGames?.length ?? 0).toBeGreaterThan(0)
    const g = prof.recentGames![prof.recentGames!.length - 1]!
    expect(g.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(g.opponentId).not.toBe(userId as string)
    expect(g.rating).toBeGreaterThan(0)
    // The user club's box scores are on file, so the latest game links to one.
    expect(g.hasBoxScore).toBe(true)

    const f = prof.actionFacts!
    expect(f.onNhlRoster).toBe(true)
    expect(f.onFarm).toBe(false)
    expect(f.freeAgent).toBe(false)
    expect(f.phase).toBe('regularSeason')
    expect(f.tradingOpen).toBe(true)
    expect(f.tradePartnerId).toBeUndefined()

    // Another club's man: the trade partner is his NHL club.
    const otherId = data.league.teams.find((t) => t !== userId)!
    const other = data.teams.get(otherId)!.roster[0]!
    const op = career.getPlayer(other as string)
    expect(op.actionFacts?.tradePartnerId).toBe(otherId as string)
    expect(op.actionFacts?.onNhlRoster).toBe(false)

    // The log survives a save.
    const restored = Career.fromSnapshot(JSON.parse(JSON.stringify(career.exportSnapshot('t', '2026-01-01'))))
    expect(restored.getPlayer(skaterId as string).recentGames).toEqual(
      prof.recentGames!.map((e) => ({ ...e })),
    )
  })
})
