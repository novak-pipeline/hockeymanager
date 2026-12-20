/**
 * How a free agent answers an offer (faDecision.ts): the wait, the four
 * answers, and the AI market running on the same rule.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId, Team, TeamId } from '@domain'
import { Rng } from '@engine/shared/rng'
import { ratedOverall } from '@engine/ratings/composites'
import {
  aiFreeAgencyDay, askTerms, capFloorFor, faMoneyWeight, rankOffers,
  type FaChoice, type FaMarketBid, type FaMarketContext, type FaMarketMemo,
} from './contracts'
import {
  CLEAR_MARGIN, LITTLE_MORE, MAX_WAIT_DAYS, answerOffer, answerWaitDays, faStature, rivalRaise, salaryToLead,
} from './faDecision'

const choice = (utility: number, salary = 5_000_000, user = false): FaChoice => ({
  bid: { teamId: (user ? 'me' : `t${utility}`) as TeamId, salary, years: 3, upgrade: 2, want: 3, ...(user ? { user: true } : {}) },
  utility,
  reason: 'the money',
})
const base = { stature: 'middle' as const, openingDays: false, extended: false, leveraged: false, moneyWeight: 0.45, askSalary: 5_000_000 }

describe('how long his camp sits on an offer', () => {
  it('a depth man nobody else wants answers the same day', () => {
    expect(answerWaitDays({ stature: 'depth', rivals: 0, daysToMarketDay: 5 })).toBe(0)
    expect(answerWaitDays({ stature: 'depth', rivals: 0, daysToMarketDay: null })).toBe(0)
  })

  it('a name hears his market first, even with no other offer yet', () => {
    expect(answerWaitDays({ stature: 'top', rivals: 0, daysToMarketDay: 1 })).toBe(1)
    expect(answerWaitDays({ stature: 'top', rivals: 0, daysToMarketDay: 0 })).toBe(0)
    expect(answerWaitDays({ stature: 'top', rivals: 0, daysToMarketDay: null })).toBe(0)
  })

  it('with other clubs in on him it is never the same day, and never past the cap for his class', () => {
    for (const stature of ['top', 'middle', 'depth'] as const) {
      for (const rivals of [1, 4]) {
        for (const toMarket of [null, 0, 1, 2, 9]) {
          const w = answerWaitDays({ stature, rivals, daysToMarketDay: toMarket })
          expect(w).toBeGreaterThanOrEqual(1)
          expect(w).toBeLessThanOrEqual(MAX_WAIT_DAYS[stature])
        }
      }
    }
  })

  it('stature is the ask against the ceiling', () => {
    expect(faStature(6e6, 104e6)).toBe('top')
    expect(faStature(2e6, 104e6)).toBe('middle')
    expect(faStature(900_000, 104e6)).toBe('depth')
  })
})

describe('the four answers', () => {
  it('nobody else in: he signs', () => {
    expect(answerOffer({ ...base, mine: choice(1, 5e6, true), field: [] })).toEqual({ kind: 'sign', rivals: 0 })
  })

  it('the clearly best offer wins, whatever else is true', () => {
    for (const stature of ['top', 'middle', 'depth'] as const) {
      for (const openingDays of [true, false]) {
        const a = answerOffer({ ...base, stature, openingDays, mine: choice(1.2, 5e6, true), field: [choice(1.2 - CLEAR_MARGIN - 0.001), choice(0.9)] })
        expect(a).toEqual({ kind: 'sign', rivals: 2 })
      }
    }
  })

  it('a top name in a close race in the opening days takes one more day, once', () => {
    const args = { ...base, stature: 'top' as const, openingDays: true, mine: choice(1.01, 5e6, true), field: [choice(1.0)] }
    expect(answerOffer(args).kind).toBe('moreTime')
    expect(answerOffer({ ...args, extended: true })).toEqual({ kind: 'sign', rivals: 1 })
    // Not a top name, or not the opening days: no stalling.
    expect(answerOffer({ ...args, stature: 'middle' }).kind).toBe('sign')
    expect(answerOffer({ ...args, openingDays: false }).kind).toBe('sign')
  })

  it('a rival a little ahead: his agent names the salary that wins him, once, and it does win him', () => {
    const mine = choice(1.0, 5e6, true)
    const rival = choice(1.03)
    const a = answerOffer({ ...base, mine, field: [rival] })
    expect(a.kind).toBe('leverage')
    if (a.kind !== 'leverage') return
    expect(a.salary).toBeGreaterThan(5e6)
    expect(a.salary).toBeLessThanOrEqual(5e6 * (1 + LITTLE_MORE))
    // The named number puts the offer in front: money moves utility by weight x salary / ask.
    const gained = base.moneyWeight * (a.salary - 5e6) / base.askSalary
    expect(mine.utility + gained).toBeGreaterThan(rival.utility)
    // Asked once. Not met, he goes.
    expect(answerOffer({ ...base, leveraged: true, mine, field: [rival] })).toEqual({ kind: 'elsewhere', rival })
  })

  it('a rival far ahead: he signs there, no haggling', () => {
    const rival = choice(1.4)
    expect(answerOffer({ ...base, mine: choice(1.0, 5e6, true), field: [rival] })).toEqual({ kind: 'elsewhere', rival })
    expect(salaryToLead({ mine: choice(1.0, 5e6, true), rival, moneyWeight: 0.45, askSalary: 5e6 })).toBeNull()
  })

  it('no dice: the same offers get the same answer', () => {
    const args = { ...base, mine: choice(1.0, 5e6, true), field: [choice(1.02), choice(0.8)] }
    expect(answerOffer(args)).toEqual(answerOffer(args))
  })

  it('a rival GM adds a little only when he is aggressive, the gap is small and he has the room', () => {
    const bid: FaMarketBid = { teamId: 'r' as TeamId, salary: 5e6, years: 3, upgrade: 3, want: 4 }
    expect(rivalRaise({ bid, need: 5.2e6, aggression: 0.9, room: 9e6 })).toBe(5.2e6)
    expect(rivalRaise({ bid, need: 5.2e6, aggression: 0.3, room: 9e6 })).toBeNull()
    expect(rivalRaise({ bid, need: 5.9e6, aggression: 0.9, room: 9e6 })).toBeNull()
    expect(rivalRaise({ bid, need: 5.2e6, aggression: 0.9, room: 5.1e6 })).toBeNull()
  })
})

describe('the AI clubs sign by the same rule', () => {
  /** A generated league with one of its best skaters put on the open market. */
  function marketWithAStar(seed: number): {
    teams: Map<TeamId, Team>; players: Map<PlayerId, Player>; star: Player; user: TeamId; market: FaMarketContext; year: number
  } {
    // A fifteen-club field: the rule is about one race, and the share of coin
    // flips depends on how far apart in the table the bidders stand (thirty-one
    // clubs sit 1/31 apart, so only the daily jitter separates the top two). A
    // real 32-club summer still settles most races on the day (measured
    // 2026-12-20: two to five extra nights a summer).
    const data = generateLeague({ seed, teamCount: 16 })
    const nhl = data.league.teams.map((id) => data.teams.get(id)!)
    const user = nhl[0]!.id
    const star = nhl
      .slice(1)
      .flatMap((t) => t.roster.map((id) => data.players.get(id)!))
      .filter((p) => p.position !== 'G' && p.age >= 27 && p.age <= 30)
      .sort((a, b) => ratedOverall(b) - ratedOverall(a))[3]!
    for (const t of nhl) t.roster = t.roster.filter((id) => id !== star.id)
    star.contract.yearsRemaining = 0
    // The man this test means: a 30-year-old top name who weighs a winner (the
    // old 16-club generator happened to hand over exactly him). A young man who
    // shrugs at the standings sees thirty clubs as one offer and the daily jitter
    // decides every race, which is a different test.
    star.age = 30
    star.personality.ambition = 18
    const rank = new Map(nhl.map((t, i) => [t.id as string, i + 1]))
    const market: FaMarketContext = {
      personaOf: () => ({ aggression: 0.5, capDiscipline: 0.5, name: 'GM' }),
      postureOf: () => 'retool',
      strengthRankOf: (tid) => rank.get(tid as string) ?? 16,
      floorOf: (t) => capFloorFor(t.finances.salaryCap),
    }
    // Every club has the room to bid: the race is about the offers, not the cap.
    // (The GM's own ceiling is left alone: stature is read against it.)
    for (const t of nhl.slice(1)) t.finances.salaryCap = 400e6
    return { teams: data.teams, players: data.players, star, user, market, year: data.league.season.year }
  }

  it('a top name in a coin-flip race takes his one extra night, then signs the next day; an ordinary race signs on the day', () => {
    // The same man and the same clubs on 24 different mornings (the daily jitter
    // in how hard each club sells): on some the top two offers are a coin flip.
    let nights = 0
    let sameDay = 0
    for (let morning = 1; morning <= 24; morning++) {
      const w = marketWithAStar(31)
      expect(faStature(askTerms(w.star, w.year).salary, w.teams.get(w.user)!.finances.salaryCap)).toBe('top')
      const memo: FaMarketMemo = {}
      const day = (faDay: number, decisionDay: number): number => aiFreeAgencyDay({
        teams: w.teams, players: w.players, freeAgentIds: [w.star.id], userTeamId: w.user, year: w.year,
        rng: new Rng(morning * 100 + faDay), faDay, market: w.market, decisionDayOf: () => decisionDay, memo,
      }).signings.length
      if (day(1, 1) === 1) { sameDay++; continue }
      nights++
      expect(memo[w.star.id as string]).toEqual({ leveraged: true, extended: true })
      // The career moves his day on by one; the same memo means no second night.
      expect(day(2, 2)).toBe(1)
    }
    expect(nights).toBeGreaterThan(0)
    // July 1 stays a frenzy: most races are settled on the day.
    expect(sameDay).toBeGreaterThan(nights)
  })

  it('without a memo (older callers) he signs the best offer on his day, as before', () => {
    const w = marketWithAStar(31)
    const res = aiFreeAgencyDay({
      teams: w.teams, players: w.players, freeAgentIds: [w.star.id], userTeamId: w.user, year: w.year,
      rng: new Rng(1), faDay: 1, market: w.market, decisionDayOf: () => 1,
    })
    expect(res.signings).toHaveLength(1)
    expect(res.signings[0]!.suitors).toBeGreaterThan(1)
  })

  it('the money weight the agent prices a comeback with is the one the ranking uses', () => {
    const w = marketWithAStar(31)
    const ask = askTerms(w.star, w.year)
    const bid = (salary: number): FaMarketBid => ({ teamId: w.user, salary, years: ask.years, upgrade: 2, want: 3 })
    const u = (salary: number): number => rankOffers({ player: w.star, bids: [bid(salary)], year: w.year, strengthRankOf: () => 10, nTeams: 32 })[0]!.utility
    expect(u(ask.salary * 1.1) - u(ask.salary)).toBeCloseTo(faMoneyWeight(w.star) * 0.1, 6)
  })
})
