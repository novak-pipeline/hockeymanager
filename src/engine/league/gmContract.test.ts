import { describe, expect, it } from 'vitest'
import {
  baseOffer, bonusSchedule, negotiateContract, paySeason, closeContract, emptyGMMoney, totalEarnings, earningsByClub,
  legacyScore, journeymanTrack, noteSeasonForTrack, approachesFor, askAllowance,
} from './gmContract'

describe('GM contract', () => {
  it('a rich club and a big name pay more', () => {
    const small = baseOffer({ reputation: 45, budgetRank: 30, teamsInLeague: 32 })
    const rich = baseOffer({ reputation: 45, budgetRank: 1, teamsInLeague: 32 })
    const star = baseOffer({ reputation: 85, budgetRank: 1, teamsInLeague: 32, legacy: 150 })
    expect(rich.salary).toBeGreaterThan(small.salary)
    expect(star.salary).toBeGreaterThan(rich.salary)
    expect(small.salary).toBeGreaterThanOrEqual(900_000)
    expect(star.salary).toBeLessThanOrEqual(4_600_000)
    expect(star.years).toBeGreaterThan(small.years)
  })

  it('reputation decides how hard the GM can push', () => {
    const offer = { salary: 2_000_000, years: 3 }
    const ask = { salaryMult: 1.2, years: 4, coachFinalSay: true, budgetFloor: false, noMeddling: true }
    expect(negotiateContract({ offer, ask, reputation: 40, ownerName: 'O' }).accepted).toBe(false)
    const legend = negotiateContract({ offer, ask, reputation: 90, legacy: 200, ownerName: 'O' })
    expect(legend.accepted).toBe(true)
    expect(legend.contract!.clauses.noMeddling).toBe(true)
    expect(negotiateContract({ offer, ask: { salaryMult: 0.9, years: 3, coachFinalSay: false, budgetFloor: false, noMeddling: false }, reputation: 10, ownerName: 'O' }).accepted).toBe(true)
    expect(askAllowance(90)).toBeGreaterThan(askAllowance(40))
  })

  it('pays salary and bonuses, pays out a firing, and forfeits a walkout', () => {
    const m = emptyGMMoney()
    m.contract = { teamId: 'a', teamAbbr: 'AAA', salary: 2_000_000, years: 3, signedYear: 2026, yearsLeft: 3, clauses: { coachFinalSay: false, budgetFloor: null, noMeddling: false } }
    paySeason(m, { year: 2026, madePlayoffs: true, roundsWon: 2, wonCup: false, mandateExceeded: true })
    const b = bonusSchedule(2_000_000)
    expect(totalEarnings(m)).toBe(2_000_000 + b.playoffs + 2 * b.perRound + b.exceeded)
    const payout = closeContract(m, 2026, 'fired')
    expect(payout?.amount).toBe(4_000_000)
    m.contract = { teamId: 'b', teamAbbr: 'BBB', salary: 1_000_000, years: 2, signedYear: 2027, yearsLeft: 2, clauses: { coachFinalSay: false, budgetFloor: null, noMeddling: false } }
    expect(closeContract(m, 2027, 'resigned')).toBeNull()
    expect(m.walkedOut).toEqual([{ teamId: 'b', year: 2027 }])
    expect(earningsByClub(m).map((r) => r.teamAbbr)).toEqual(['AAA'])
  })

  it('legacy, turnarounds and the journeyman track', () => {
    const m = emptyGMMoney()
    m.inheritedRank.a = 30
    expect(noteSeasonForTrack(m, { teamId: 'a', wins: 45, losses: 37, madePlayoffs: true, wonCup: false, teamsInLeague: 32 }).turnaround).toBe(true)
    expect(noteSeasonForTrack(m, { teamId: 'a', wins: 45, losses: 37, madePlayoffs: true, wonCup: false, teamsInLeague: 32 }).turnaround).toBe(false)
    const track = journeymanTrack({ clubsManaged: 3, turnarounds: 1, winningClubs: 1, cupClubs: 0 })
    expect(track.find((t) => t.id === 'clubs-3')?.done).toBe(true)
    expect(track.find((t) => t.id === 'clubs-5')?.done).toBe(false)
    expect(legacyScore({ cupWins: 1, deepRuns: 2, playoffApps: 4, seasons: 6, turnarounds: 1, draftWins: 0, rebuildsDone: 0 })).toBe(30 + 16 + 12 + 15 + 6)
  })

  it('only a GM with a name gets approached', () => {
    const vacancies = [{ teamId: 'x', teamName: 'X', teamAbbr: 'XXX', projectedRank: 20, budgetRank: 10 }]
    expect(approachesFor({ reputation: 45, madePlayoffs: false, legacy: 0, vacancies, teamsInLeague: 32, year: 2027 })).toHaveLength(0)
    expect(approachesFor({ reputation: 65, madePlayoffs: true, legacy: 30, vacancies, teamsInLeague: 32, year: 2027 })).toHaveLength(1)
  })
})
