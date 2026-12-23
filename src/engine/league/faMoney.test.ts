/**
 * Playtest 2026-12-14 #1: free agency ignored money. The tester outbid the
 * leader on seven top free agents (one by 20%) and lost all seven to "a chance
 * to win", and one club signed every top name two summers running. Money now
 * leads the choice; a contender, the term and the role are real but bounded;
 * a club that has already landed big names pulls less; and the reason a man
 * gives is true of the offers it compares.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId, Team, TeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { MAX_CONTRACT_SHARE, maxContract, setCeiling } from './economy'
import {
  askTerms, capFloorFor, clubMarketState, faMoneyWeight, faSideWeights, floorPremium, FLOOR_PAY_MAX, marketBidsFor, rankOffers, reasonAhead,
  BIG_FA_SHARE, MAX_BIG_FA_PER_SUMMER, type FaMarketBid, type FaMarketContext,
} from './contracts'

function veteran(): Player {
  const data = generateLeague({ seed: 515 })
  const p = [...data.players.values()].find((x) => x.position !== 'G' && x.age >= 30)!
  // A ring-chaser at his most: old and ambitious, the man the contender term pulls hardest.
  p.personality.ambition = 20
  p.age = 33
  return p
}

const bid = (teamId: string, salary: number, years: number, upgrade = 5): FaMarketBid => ({ teamId: teamId as TeamId, salary, years, upgrade, want: 5 })

describe('free agency: money leads (playtest #1)', () => {
  it('an offer 20% richer beats the best contender in the league, even for a ring-chasing veteran', () => {
    const p = veteran()
    const ask = askTerms(p, 2026)
    const ranks: Record<string, number> = { champ: 1, mine: 16 }
    const out = rankOffers({
      player: p, year: 2026, nTeams: 32, strengthRankOf: (t) => ranks[t as string] ?? 16,
      bids: [bid('champ', ask.salary, ask.years), bid('mine', Math.round(ask.salary * 1.2), ask.years)],
    })
    expect(out[0]!.bid.teamId).toBe('mine')
    expect(out[0]!.reason).toBe('the money')
  })

  it('on equal money the contender wins, and says so', () => {
    const p = veteran()
    const ask = askTerms(p, 2026)
    const ranks: Record<string, number> = { champ: 1, mine: 16 }
    const out = rankOffers({
      player: p, year: 2026, nTeams: 32, strengthRankOf: (t) => ranks[t as string] ?? 16,
      bids: [bid('mine', ask.salary, ask.years), bid('champ', ask.salary, ask.years)],
    })
    expect(out[0]!.bid.teamId).toBe('champ')
    expect(out[0]!.reason).toBe('a chance to win')
  })

  it('the whole non-money spread is bounded: under 12% of his salary at his weight on a dollar', () => {
    const p = veteran()
    const w = faSideWeights(p)
    // Contender (first vs last), term (full vs none), role (full vs least): the most they can add up to.
    const spread = w.win * 1 + w.term * 1 + w.role * 0.75 + 0.01 /* pitch */
    expect(spread / faMoneyWeight(p)).toBeLessThan(0.2)
    expect((w.win + w.role * 0.75) / faMoneyWeight(p)).toBeLessThan(0.12)
  })

  it('the reason is true: a man never names "the money" for the lower offer', () => {
    const p = veteran()
    const ask = askTerms(p, 2026)
    for (const [richRank, champRank] of [[30, 1], [5, 1], [16, 2]] as const) {
      const ranks: Record<string, number> = { rich: richRank, champ: champRank }
      const out = rankOffers({
        player: p, year: 2026, nTeams: 32, strengthRankOf: (t) => ranks[t as string] ?? 16,
        bids: [bid('rich', Math.round(ask.salary * 1.04), ask.years), bid('champ', ask.salary, ask.years)],
      })
      const winner = out[0]!
      const loser = out[1]!
      const why = reasonAhead(winner, loser)
      if (winner.bid.salary < loser.bid.salary) expect(why).not.toBe('the money')
      if (winner.bid.teamId === 'rich' && richRank > champRank) expect(why).not.toBe('a chance to win')
    }
  })
})

describe('free agency: no club hoards the top of the market (playtest #1)', () => {
  function market(landed: number): { clubs: ReturnType<typeof clubMarketState>[]; star: Player; year: number } {
    const data = generateLeague({ seed: 31 })
    const nhl = data.league.teams.map((id) => data.teams.get(id)!)
    const star = nhl.flatMap((t) => t.roster.map((id) => data.players.get(id)!))
      .filter((p) => p.position !== 'G' && p.age >= 26 && p.age <= 29)
      .sort((a, b) => ratedOverall(b) - ratedOverall(a))[0]!
    for (const t of nhl) t.roster = t.roster.filter((id) => id !== star.id)
    // Room to bid: the race is about appetite, not the cap.
    for (const t of nhl) t.roster = t.roster.filter((id) => (data.players.get(id)!.contract.salary < 3e6))
    const year = data.league.season.year
    const ctx: FaMarketContext = {
      personaOf: () => ({ aggression: 0.5, capDiscipline: 0.5, name: 'GM' }),
      postureOf: () => 'contend',
      strengthRankOf: () => 1,
      floorOf: (t: Team) => capFloorFor(t.finances.salaryCap),
      landedOf: (tid) => (tid === nhl[1]!.id ? landed : 0),
    }
    const clubs = nhl.slice(1).map((t) => clubMarketState(t, data.players as Map<PlayerId, Player>, ctx))
    return { clubs, star, year }
  }

  it('a club that has landed big names this summer wants the next one less, and past the limit stops bidding', () => {
    const fresh = market(0)
    expect(askTerms(fresh.star, fresh.year).salary).toBeGreaterThanOrEqual(BIG_FA_SHARE * 88e6)
    const club = fresh.clubs[0]!.team.id
    const want = (m: ReturnType<typeof market>): number | undefined =>
      marketBidsFor({ player: m.star, clubs: m.clubs, year: m.year, faDay: 1, decisionDay: 1 }).find((b) => b.teamId === club)?.want
    const w0 = want(fresh)!
    const w1 = want(market(1))!
    expect(w0).toBeGreaterThan(0)
    expect(w1).toBeLessThan(w0 * 0.7)
    expect(want(market(MAX_BIG_FA_PER_SUMMER))).toBeUndefined()
  })

  it('no club bids a star more than one man may earn, however keen or far under the floor it is', () => {
    const m = market(0)
    const open = marketBidsFor({ player: m.star, clubs: m.clubs, year: m.year, faDay: 1, decisionDay: 1 })
    const ask = askTerms(m.star, m.year).salary
    expect(open.some((b) => b.salary > ask)).toBe(true)
    setCeiling(ask / MAX_CONTRACT_SHARE)
    try {
      const max = maxContract()
      const bids = marketBidsFor({ player: m.star, clubs: m.clubs, year: m.year, faDay: 1, decisionDay: 1 })
      expect(bids.length).toBeGreaterThan(0)
      for (const b of bids) expect(b.salary).toBeLessThanOrEqual(max)
    } finally {
      setCeiling(0)
    }
  })
})

describe('what a club under the floor bids', () => {
  const at = (usedPct: number, rosterSize = 23): number => floorPremium({ used: usedPct * 1e6, floor: 74e6, cap: 100e6, rosterSize })

  it('is nothing over the floor, a little just under it, and never more than the limit', () => {
    expect(at(75)).toBe(0)
    expect(at(73.5)).toBeGreaterThan(0)
    expect(at(73.5)).toBeLessThan(0.1)
    expect(at(62)).toBeCloseTo(FLOOR_PAY_MAX)
    expect(at(30)).toBeCloseTo(FLOOR_PAY_MAX)
  })

  it('counts the depth men who fill the empty seats: half a roster in July is not a floor problem', () => {
    expect(at(68, 23)).toBeGreaterThan(0)
    expect(at(68, 16)).toBe(0)
  })
})
