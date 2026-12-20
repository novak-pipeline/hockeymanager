import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('a draft-eligible profile shows his draft ranking (owner, 2026-11-05)', () => {
  const setup = (seen: boolean) => {
    const data = generateLeague({ seed: 77 })
    const career: any = new Career(data, 77, data.league.teams[0]!)
    const kid: any = [...data.players.values()].find((p) => p.position !== 'G')
    kid.age = 18
    kid.nhlDrafted = false
    const id = kid.id as string
    // The generated league has no amateur pool, so the board is stubbed to hold him.
    const real = career.getDraftRankings()
    career.getDraftRankings = () => ({
      ...real,
      draftYear: 2027,
      fullRankById: { [id]: 12 },
      scoutBoard: [{ playerId: id, rank: 7, seen }],
    })
    return career.getPlayer(id)
  }

  it('carries the public rank and the class year', () => {
    const profile = setup(true)
    expect(profile.analystRank).toBe(12)
    expect(profile.analystDraftLabel).toContain('#12')
    expect(profile.draftClassYear).toBe(2027)
  })

  it('shows our own number only once our staff have seen him', () => {
    expect(setup(true).ourDraftRank).toBe(7)
    expect(setup(false).ourDraftRank).toBeUndefined()
  })
})
