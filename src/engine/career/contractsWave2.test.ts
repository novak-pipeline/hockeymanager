/**
 * Contracts, second wave: AI deals written by the same structure rules as the
 * GM's, no-move clauses that hold on every automatic move, one contract
 * calendar for every screen, and trade value that only counts the rights a
 * club actually gets.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, TeamId } from '@domain'
import {
  aavOf, aiDealTerms, contractExpiryYear, lastSeasonLabel, seasonLabel, validateStructure,
} from '@engine/league/contractStructure'
import { holdsNoMove } from '@engine/league/contracts'
import { executeTrade, playerValue } from '@engine/league/trades'
import { ratedOverall } from '@engine/ratings/composites'
import { farmSplit } from './farmReassign'
import { Career } from './career'

const SEED = 9191
const c = (career: Career): any => career

function fresh(): { career: Career; data: ReturnType<typeof generateLeague>; user: TeamId; ai: TeamId } {
  const data = generateLeague({ seed: SEED })
  const user = data.league.teams[0]!
  const ai = data.league.teams[1]!
  return { career: new Career(data, SEED, user), data, user, ai }
}

describe('AI deals have shape', () => {
  const CAP = 88_000_000
  it('keep the agreed cap hit exactly and always pass the structure rules', () => {
    for (let i = 0; i < 400; i++) {
      const salary = 750_000 + ((i * 337_211) % 12_000_000)
      const years = 1 + (i % 8)
      const t = aiDealTerms({ salary, years, age: 20 + (i % 16), cap: CAP, noTradeClause: i % 3 === 0, seed: `p${i}` })
      if (t.payYears) {
        expect(aavOf(t.payYears)).toBe(salary)
        expect(t.payYears).toHaveLength(years)
        expect(validateStructure(t.payYears).ok).toBe(true)
      }
    }
  })

  it('leave depth and one-year deals flat, and never grant protection on their own', () => {
    const cheap = aiDealTerms({ salary: 1_000_000, years: 3, age: 27, cap: CAP, noTradeClause: false, seed: 'x' })
    expect(cheap.shape).toBe('flat')
    expect(cheap.payYears).toBeUndefined()
    const oneYear = aiDealTerms({ salary: 9_000_000, years: 1, age: 30, cap: CAP, noTradeClause: true, seed: 'y' })
    expect(oneYear.payYears).toBeUndefined()
    for (let i = 0; i < 50; i++) {
      expect(aiDealTerms({ salary: 11_000_000, years: 7, age: 28, cap: CAP, noTradeClause: false, seed: `s${i}` }).clause).toBeUndefined()
    }
  })

  it('lean star money forward with bonus, and hand the top of the market no-moves', () => {
    const stars = Array.from({ length: 200 }, (_, i) => aiDealTerms({ salary: 10_500_000, years: 7, age: 27, cap: CAP, noTradeClause: true, seed: `star${i}` }))
    const front = stars.filter((s) => s.shape === 'front').length
    expect(front).toBeGreaterThan(80)
    expect(stars.every((s) => s.signingBonusPct >= 10)).toBe(true)
    const noMove = stars.filter((s) => s.clause === 'full').length
    expect(noMove).toBeGreaterThan(80)
    expect(noMove).toBeLessThan(200)
  })

  it('are written onto AI signings and nowhere else', () => {
    const { career, data, user, ai } = fresh()
    const team = data.teams.get(ai)!
    const p = data.players.get(team.roster[0]!)!
    p.age = 28
    p.contract = { salary: 9_500_000, yearsRemaining: 7, expiryYear: 0, noTradeClause: true, twoWay: false }
    const mine = data.players.get(data.teams.get(user)!.roster[0]!)!
    mine.contract = { salary: 9_500_000, yearsRemaining: 7, expiryYear: 0, noTradeClause: true, twoWay: false }
    c(career).shapeAiDeals([{ playerId: p.id, teamId: ai }, { playerId: mine.id, teamId: user }])
    expect(p.contract.salary).toBe(9_500_000)
    expect(p.contract.clause === 'full' || p.contract.clause === 'modified').toBe(true)
    if (p.contract.clause === 'modified') expect(p.contract.noTradeList?.includes(ai as string)).toBe(false)
    expect(mine.contract.payYears).toBeUndefined()
    expect(mine.contract.clause).toBeUndefined()
  })
})

describe('a no-move holds on automatic moves', () => {
  const noMove = (p: Player): void => {
    p.contract.noTradeClause = true
    p.contract.clause = 'full'
  }

  it('holdsNoMove reads the clause and the waiver', () => {
    const p = { contract: { clause: 'full' as const }, ntcWaived: false } as unknown as Player
    expect(holdsNoMove(p)).toBe(true)
    p.ntcWaived = true
    expect(holdsNoMove(p)).toBe(false)
  })

  it('the offseason farm split keeps him up whatever his score', () => {
    const { data, ai } = fresh()
    const team = data.teams.get(ai)!
    const farm = data.teams.get(team.affiliateId!)!
    const worst = team.roster.map((id) => data.players.get(id)!).filter((p) => p.position !== 'G')
      .sort((a, b) => ratedOverall(a) - ratedOverall(b))[0]!
    const score = (p: Player): number => (p.id === worst.id ? -1e9 : ratedOverall(p))
    const plain = farmSplit({ nhlRoster: team.roster, ahlRoster: farm.roster, resolve: (id) => data.players.get(id), score })
    expect(plain.demoted).toContain(worst.id)
    noMove(worst)
    const held = farmSplit({ nhlRoster: team.roster, ahlRoster: farm.roster, resolve: (id) => data.players.get(id), score, pinned: holdsNoMove })
    expect(held.nhl).toContain(worst.id)
  })

  it('the roster trim and the AI waiver wire pass over him', () => {
    const { career, data, ai } = fresh()
    const team = data.teams.get(ai)!
    const farm = data.teams.get(team.affiliateId!)!
    // Bloat the big club from its farm so the trim has to send men down.
    while (team.roster.length < 27 && farm.roster.length > 0) team.roster.push(farm.roster.shift()!)
    const skaters = team.roster.map((id) => data.players.get(id)!).filter((p) => p.position !== 'G')
    const worst = skaters.sort((a, b) => ratedOverall(a) - ratedOverall(b))[0]!
    noMove(worst)
    worst.contract.twoWay = false
    worst.age = 30
    c(career).assignRosters()
    expect(team.roster).toContain(worst.id)
    // Waivers: make him the obvious candidate, then let the wire run for weeks.
    for (let day = 1; day <= 60; day++) c(career).generateWaiverPlacements(day)
    expect((c(career).waiverWire as Array<{ playerId: string }>).some((w) => w.playerId === (worst.id as string))).toBe(false)
  })

  it('a waived clause covers the trade, not the next club', () => {
    const { career, data, user, ai } = fresh()
    const p = data.players.get(data.teams.get(user)!.roster[0]!)!
    noMove(p)
    p.ntcWaived = true
    executeTrade({
      teams: data.teams, players: data.players, teamA: user, teamB: ai,
      aGivesPlayerIds: [p.id], aGivesPicks: [], bGivesPlayerIds: [], bGivesPicks: [], allPicks: c(career).picks,
    })
    expect(p.ntcWaived).toBeUndefined()
    expect(holdsNoMove(p)).toBe(true)
  })
})

describe('one contract calendar', () => {
  it('summer and in-season signings stamp the summer the deal ends, and every screen reads the same last season', () => {
    const { career, data, user } = fresh()
    const team = data.teams.get(user)!
    const p = data.players.get(team.roster[3]!)!
    const year: number = c(career).year
    c(career).signOwn(p, p.contract.salary, 3, false)
    expect(p.contract.expiryYear).toBe(year + 3)
    // A summer re-signing (contracts have ticked; this.year is the season just played).
    c(career).phase = 'offseason'
    c(career).offseason = { year, stage: 'resign', draft: null, faDay: 0, resignDay: 0 }
    c(career).signOwn(p, p.contract.salary, 3, false)
    expect(p.contract.expiryYear).toBe(year + 4)
    const detail = c(career).contractDetailFor(p)
    expect(detail.years[0].season).toBe(seasonLabel(year + 1))
    expect(detail.years[detail.years.length - 1].season).toBe(lastSeasonLabel(p.contract.expiryYear))
    const row = career.getSquad().rows.find((r) => r.playerId === (p.id as string))!
    expect(lastSeasonLabel(row.contract.expiryYear)).toBe(detail.years[detail.years.length - 1].season)
    // A deal stamped under the old one-year-early rule still reads right.
    p.contract.expiryYear -= 1
    expect(contractExpiryYear(p.contract, year + 1)).toBe(year + 4)
  })
})

describe('trade value counts the rights a club actually gets', () => {
  it('a summer UFA whose deal is done is worth his talks, not a season; the market is unchanged', () => {
    const { career, data, ai } = fresh()
    const team = data.teams.get(ai)!
    const p = data.players.get(team.roster.find((id) => data.players.get(id)!.position !== 'G')!)!
    p.age = 31
    p.contract.yearsRemaining = 0
    const inSeason = playerValue(p)
    c(career).phase = 'offseason'
    c(career).offseason = { year: c(career).year, stage: 'resign', draft: null, faDay: 0, resignDay: 0 }
    const summer = playerValue(p)
    expect(summer).toBeLessThan(inSeason * 0.2)
    expect(summer).toBeGreaterThan(0)
    // Same man, off every roster: the open market isn't a trade asset.
    team.roster = team.roster.filter((id) => id !== p.id)
    c(career).faPool.push(p.id)
    expect(playerValue(p)).toBeCloseTo(inSeason, 6)
  })
})
