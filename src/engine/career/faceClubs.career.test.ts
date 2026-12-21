/** Who wears which sweater: the portrait lookup follows a player through a trade and lets go of a man without a club. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { executeTrade } from '@engine/league/trades'
import { Career } from './career'

describe('portrait clubs', () => {
  it('a traded player is on his new club at once; a released one is on none; faceless players are left out', () => {
    const data = generateLeague({ seed: 11 })
    const [a, b] = [data.teams.get(data.league.teams[0]!)!, data.teams.get(data.league.teams[1]!)!]
    const man = data.players.get(a.roster[0]!)!
    const back = data.players.get(b.roster[0]!)!
    man.faceId = 'gen-1'
    const career = new Career(data, 11, a.id)
    expect(career.getFaceClubs()).toEqual({ 'gen-1': a.id })

    executeTrade({ teams: data.teams, players: data.players, teamA: a.id, teamB: b.id, aGivesPlayerIds: [man.id], aGivesPicks: [], bGivesPlayerIds: [back.id], bGivesPicks: [], allPicks: [] })
    expect(career.getFaceClubs()).toEqual({ 'gen-1': b.id })

    b.roster = b.roster.filter((id) => id !== man.id)
    expect(career.getFaceClubs()).toEqual({})
  })
})
