/**
 * Playtest 2026-12-14 #6: salary dumps never cleared, even with a pick
 * attached. A rebuilding club with real cap room takes money for assets; a
 * contender with none still won't. Measured with the real evaluation.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Rng } from '@engine/shared/rng'
import { ratedOverall } from '@engine/ratings/composites'
import { evaluateProposal, roomToBurn, rosterCapUsed } from './trades'

describe('the cap-dump market', () => {
  it('room to burn: a rebuilder with a fifth of the cap empty feels half the dead money; a full contender all of it', () => {
    expect(roomToBurn('rebuild', 100e6, 80e6)).toBeCloseTo(0.5, 5)
    expect(roomToBurn('contend', 100e6, 98e6)).toBe(1)
    expect(roomToBurn('retool', 100e6, 90e6)).toBeGreaterThan(0.8)
    expect(roomToBurn('rebuild', 100e6, 40e6)).toBeGreaterThanOrEqual(0.5)
  })

  it('a bad contract with a first attached clears to a rebuilder with room, not to a contender at the cap', () => {
    const data = generateLeague({ seed: 8181 })
    const [userId, partnerId] = [data.league.teams[0]!, data.league.teams[6]!]
    const partner = data.teams.get(partnerId)!
    const dump = data.teams.get(userId)!.roster.map((id) => data.players.get(id)!)
      .filter((p) => p.position !== 'G').sort((a, b) => Math.abs(ratedOverall(a) - 70) - Math.abs(ratedOverall(b) - 70))[0]!
    // A depth regular on a deal well past his worth for five more years.
    dump.contract.salary = 6_500_000
    dump.contract.yearsRemaining = 5
    dump.contract.noTradeClause = false
    dump.age = 31
    const first = { year: 2026, round: 1, originalTeamId: userId, ownerTeamId: userId }
    const ask = (posture: 'rebuild' | 'contend'): string => evaluateProposal({
      give: { players: [dump], picks: [first] }, receive: { players: [], picks: [] },
      partnerTeam: partner, partnerPlayers: data.players, rng: new Rng(3), year: 2025, mood: 0,
      context: { posture, deadlineProximity: 0 },
    }).verdict
    // Room: the partner carries a fifth of its cap empty.
    partner.finances.salaryCap = Math.round(rosterCapUsed(partner, data.players) / 0.78)
    expect(ask('rebuild')).toBe('accept')
    // At the cap, nobody takes it.
    partner.finances.salaryCap = rosterCapUsed(partner, data.players) + 6_500_000
    expect(ask('contend')).not.toBe('accept')
  })
})
