/**
 * AI clubs and the ceiling (docs/CONTRACTS-AUDIT.md, the leftovers pass): a club
 * over it gets under it by the day's lineups, by LTIR or by sending money down,
 * whatever road took it over. And AI clubs use the June hearing room.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import type { Player, Team } from '@domain'
import { generateLeague } from '@data/generate'
import { arbitrationEligible, capFloorFor, capUsedFor, contractStatus, ownClubAsk } from '@engine/league/contracts'
import { ratedOverall } from '@engine/ratings/composites'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
let c: any
let club: Team
const men = (t: Team): Player[] => t.roster.map((id) => c.data.players.get(id)).filter(Boolean)
const weakest = (): Player[] => men(club).filter((p) => p.position !== 'G').sort((a, b) => ratedOverall(a) - ratedOverall(b))
/** Set the club's ceiling so it is `by` dollars over it. */
const putOver = (by: number): void => { club.finances.salaryCap = capUsedFor(club, c.data.players) - by }

beforeEach(() => {
  const data = generateLeague({ seed: 41 })
  c = new Career(data, 41, data.league.teams[0]!)
  club = data.teams.get(data.league.teams[5]!)!
  c.prepareTeamsForDay()
  for (const p of men(club)) { p.injuryStatus = null; delete p.ltir }
})

describe('an AI club over the ceiling', () => {
  it('sends a man who needs no waivers down the same day, with no call-up in sight', () => {
    const p = weakest()[0]!
    p.age = 21
    p.contract = { ...p.contract, salary: 2_500_000, twoWay: true, noTradeClause: false }
    putOver(400_000)
    expect(c.capComplianceUsed(club)).toBeGreaterThan(club.finances.salaryCap)
    c.prepareTeamsForDay()
    expect(c.capComplianceUsed(club)).toBeLessThanOrEqual(club.finances.salaryCap)
  })

  it('puts a man out for months on LTIR before it moves anyone', () => {
    const hurt = weakest()[2]!
    hurt.injuryStatus = { description: 'knee', gamesRemaining: 40 } as never
    hurt.contract = { ...hurt.contract, salary: 3_000_000 }
    putOver(1_000_000)
    const before = new Set(club.roster)
    const ahl = c.data.teams.get(club.affiliateId)
    expect(c.fitUnderCeiling(club, ahl, true)).toBe(false)
    expect(hurt.ltir).toBe(true)
    expect(c.capComplianceUsed(club)).toBeLessThanOrEqual(club.finances.salaryCap)
    expect(new Set(club.roster)).toEqual(before)
  })

  it('never farms one of its nine best or a man with a no-move clause, and stays able to dress a team', () => {
    const best = men(club).sort((a, b) => ratedOverall(b) - ratedOverall(a)).slice(0, 9).map((p) => p.id)
    const pinned = weakest()[0]!
    pinned.contract = { ...pinned.contract, clause: 'full', noTradeClause: true } as never
    putOver(1_500_000)
    const ahl = c.data.teams.get(club.affiliateId)
    c.fitUnderCeiling(club, ahl, false)
    for (const id of [...best, pinned.id]) expect(club.roster).toContain(id)
    const n = (pos: string[]): number => men(club).filter((p) => pos.includes(p.position)).length
    expect(n(['C', 'W'])).toBeGreaterThanOrEqual(12)
    expect(n(['D'])).toBeGreaterThanOrEqual(6)
    expect(n(['G'])).toBeGreaterThanOrEqual(2)
  })

  it('leaves a club that is under it alone', () => {
    putOver(-1)
    const before = [...club.roster]
    expect(c.fitUnderCeiling(club, c.data.teams.get(club.affiliateId), true)).toBe(false)
    expect(club.roster).toEqual(before)
  })
})

describe('AI clubs in the hearing room', () => {
  /** A 24-year-old restricted man, with every comparable man paid this share of his ask. */
  const restricted = (share = 0.8): Player => {
    const p = men(club).filter((m) => m.position !== 'G').sort((a, b) => ratedOverall(b) - ratedOverall(a))[5]!
    p.age = 24
    p.stats = []
    const { entryLevel: _e, ...deal } = p.contract
    p.contract = { ...deal, salary: 1_000_000, yearsRemaining: 0 }
    const going = Math.round(ownClubAsk(p, c.year).salary * share)
    for (const q of c.data.players.values()) if (q.id !== p.id) q.contract = { ...q.contract, salary: going }
    expect(contractStatus(p)).toBe('RFA')
    expect(arbitrationEligible(p)).toBe(true)
    return p
  }

  it('files on a man whose ask does not fit, for less than he asks and no longer than it controls him', () => {
    const p = restricted()
    const ask = ownClubAsk(p, c.year)
    const deal = c.aiElectArbitration(club, p, ask, false)
    expect(deal).not.toBeNull()
    expect(deal.salary).toBeLessThan(ask.salary)
    expect(deal.salary).toBeGreaterThanOrEqual(c.arbitrationAward(p) * 0.98)
    expect(deal.years).toBeGreaterThanOrEqual(1)
    expect(deal.years).toBeLessThanOrEqual(2)
  })

  it('never takes a man in for half of what he is worth', () => {
    const p = restricted(0.45)
    expect(c.arbitrationAward(p)).toBeLessThan(ownClubAsk(p, c.year).salary * 0.6)
    expect(c.aiElectArbitration(club, p, ownClubAsk(p, c.year), false)).toBeNull()
  })

  it('pays a man who asks about what a hearing would give him', () => {
    const p = restricted()
    const award = c.arbitrationAward(p)
    expect(c.aiElectArbitration(club, p, { salary: award * 1.05, years: 3 }, false)).toBeNull()
  })
})

describe('an AI club at the floor', () => {
  /** Set the ceiling so the club stands `by` dollars over (or under) the floor. */
  const stand = (by: number): void => {
    const used = capUsedFor(club, c.data.players)
    club.finances.salaryCap = Math.round((used - by) / (capFloorFor(100_000_000) / 100_000_000))
  }

  it('does not cut a man for free when that would put it under', () => {
    for (const p of men(club)) { p.age = 30; p.contract = { ...p.contract, twoWay: false, noTradeClause: false } }
    const extra = [...c.data.players.values()].filter((p: Player) => c.data.teams.get(club.affiliateId).roster.includes(p.id)).slice(0, 4) as Player[]
    for (const p of extra) { p.age = 30; p.injuryStatus = null; p.contract = { ...p.contract, twoWay: false, salary: 1_500_000, yearsRemaining: 1, noTradeClause: false }; club.roster.push(p.id) }
    // The market has opened before (an empty one is a brand-new world's first).
    const ahl = c.data.teams.get(club.affiliateId)
    ahl.roster = ahl.roster.filter((id: string) => !extra.some((p) => p.id === id))
    c.faPool = [ahl.roster.pop()]
    stand(100_000)
    const before = [...club.roster]
    c.stockFreeAgentMarket()
    expect(club.roster).toEqual(before)
    // Well clear of the floor the same surplus goes.
    club.finances.salaryCap = capUsedFor(club, c.data.players)
    c.stockFreeAgentMarket()
    expect(club.roster.length).toBeLessThan(before.length)
  })

  it('does not cut a good regular loose at camp because everybody else is young', () => {
    const ahl = c.data.teams.get(club.affiliateId)
    const extra = (ahl.roster as string[]).slice(0, 5).map((id) => c.data.players.get(id)) as Player[]
    ahl.roster = ahl.roster.filter((id: string) => !extra.some((p) => p.id === id))
    for (const p of extra) { p.injuryStatus = null; club.roster.push(p.id) }
    // One man may be cut by his age and his deal: the club's best defenceman, then its worst.
    const only = (who: Player): void => { for (const p of men(club)) { p.age = p === who ? 30 : 22; if (p === who) p.contract = { ...p.contract, salary: 1_500_000, twoWay: false, noTradeClause: false, clause: 'none' } } }
    const d = men(club).filter((p) => p.position === 'D').sort((a, b) => ratedOverall(b) - ratedOverall(a))
    c.faPool = [ahl.roster.pop()]
    club.finances.salaryCap = capUsedFor(club, c.data.players)
    only(d[0]!)
    c.stockFreeAgentMarket()
    expect(club.roster).toContain(d[0]!.id)
    only(d.at(-1)!)
    c.stockFreeAgentMarket()
    expect(club.roster).not.toContain(d.at(-1)!.id)
  })

  it('brings the money it has on its farm up before it buys any', () => {
    const ahl = c.data.teams.get(club.affiliateId)
    const paid = (ahl.roster as string[]).map((id) => c.data.players.get(id)).find((p: Player) => p.position !== 'G')
    paid.injuryStatus = null
    paid.contract = { ...paid.contract, salary: 3_000_000, yearsRemaining: 1, twoWay: false }
    stand(-1_500_000)
    const before = capUsedFor(club, c.data.players)
    c.aiFloorRecalls(true)
    expect(club.roster).toContain(paid.id)
    expect(capUsedFor(club, c.data.players)).toBeGreaterThan(before)
  })
})

describe('a no-trade man between two AI clubs', () => {
  it('waives to leave a club out of the race for one chasing a Cup, and not the other way', () => {
    const nhl = c.data.league.teams.map((t: string) => c.data.teams.get(t)) as Team[]
    const by = (posture: string): Team => nhl.find((t) => c.clubPostureFor(t.id).posture === posture)!
    const seller = by('rebuild')
    const contender = by('contend')
    const p = men(seller).find((m) => m.position !== 'G')!
    p.age = 32
    p.morale = 50
    p.personality.loyalty = 10
    p.contract = { ...p.contract, noTradeClause: true, clause: 'full' }
    expect(c.waivesBetween(p, seller, contender)).toBe(true)
    expect(c.waivesBetween(p, contender, seller)).toBe(false)
  })
})
