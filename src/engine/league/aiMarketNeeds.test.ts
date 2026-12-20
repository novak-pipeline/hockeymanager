/**
 * The league market acts on needs and surpluses (owner, 2026-12-07: "why did
 * ai trades go down"). Volume comes from clubs doing what a front office does:
 * a seller shops the men it has a reason to move, a club with no job for a man
 * moves him, and a club with a real need goes and gets the man who answers it.
 * No acceptance rule is looser: every deal still passes both clubs' own
 * evaluation (the same `evaluateProposal` the GM faces).
 */
import { describe, expect, it } from 'vitest'
import type { DraftPick, Player, PlayerId, Team, TeamId } from '@domain'
import { Rng } from '@engine/shared/rng'
import { generateLeagueDeal, marketLens, marketNeeds, SURPLUS_REASONS, type LeagueDeal, type MarketClub, type MarketWindow } from './aiMarket'
import { needMetBy } from './clubNeeds'
import { buildGmPersona, type GmPersona } from './gmPersona'
import { blockReasonOf, MIN_SHOP_VALUE } from './trades'
import { makePick, makePlayer, makeTeam } from './trades.test.fixtures'

const persona = (teamId: string, over: Partial<GmPersona> = {}): GmPersona => ({
  ...buildGmPersona({ seed: 1, teamId, year: 2026 }),
  aggression: 0.5, patience: 0.5, riskTolerance: 0.5, pickHoarding: 0.5, loyalty: 0.5, capDiscipline: 0.5, analyticsLean: 0.5,
  ...over,
})

/** A lineup at a given quality: `c` centres, `w` wingers, 7 D (four left, three right), 2 G. */
function lineup(prefix: string, v: number, c = 5, w = 8): Player[] {
  const out: Player[] = []
  for (let i = 0; i < c; i++) out.push(makePlayer(`${prefix}c${i}`, v - i, { position: 'C', salary: 2_000_000 }))
  for (let i = 0; i < w; i++) out.push(makePlayer(`${prefix}w${i}`, v - (i >> 1), { position: 'W', salary: 2_000_000 }))
  for (let i = 0; i < 7; i++) {
    const d = makePlayer(`${prefix}d${i}`, v - (i >> 1), { position: 'D', salary: 2_000_000 })
    d.handedness = i % 2 ? 'R' : 'L'
    out.push(d)
  }
  for (let i = 0; i < 2; i++) out.push(makePlayer(`${prefix}g${i}`, v - i * 3, { position: 'G', salary: 2_000_000 }))
  return out
}
const picksOf = (id: string): DraftPick[] => [1, 2, 3, 4, 5, 6, 7].flatMap((r) => [makePick(2031, r, id), makePick(2032, r, id)])
function world(teams: Team[], players: Player[]): { teams: Map<TeamId, Team>; players: Map<PlayerId, Player> } {
  return { teams: new Map(teams.map((t) => [t.id, t])), players: new Map(players.map((p) => [p.id, p])) }
}
function run(w: ReturnType<typeof world>, clubs: MarketClub[], picks: DraftPick[], window: MarketWindow, proximity: number, tries: number): LeagueDeal[] {
  const out: LeagueDeal[] = []
  for (let i = 0; i < tries; i++) {
    const d = generateLeagueDeal({ window, deadlineProximity: proximity, ...w, clubs, picks, rng: new Rng(i + 1), floorOf: () => 0, prospectsOf: () => [] })
    if (d) out.push(d)
  }
  return out
}

describe('the league market acts on needs and surpluses', () => {
  it('a club chasing a Cup moves the forward it has no job for to a club short at his spot, and nobody else', () => {
    // A deep contender with a fourteenth forward; a retooling club with two centres.
    const deep = lineup('k', 80)
    const spare = makePlayer('spare', 74, { position: 'C', age: 27, years: 2, salary: 1_500_000 })
    const contender = makeTeam('con', [...deep, spare])
    const thin = lineup('r', 66, 2, 9)
    const retooler = makeTeam('ret', thin)
    const w = world([contender, retooler], [...deep, spare, ...thin])
    const clubs: MarketClub[] = [
      { team: contender, persona: persona('con', { aggression: 0.9 }), posture: 'contend', strengthRank: 1 },
      { team: retooler, persona: persona('ret', { aggression: 0.9 }), posture: 'retool', strengthRank: 9 },
    ]
    // The facts the market reads: he is a logjam on one roster and a need on the other.
    const reason = blockReasonOf(spare, contender, w.players, marketLens(clubs[0]!, w.players, 0.2), { minValue: MIN_SHOP_VALUE * 0.5 })
    expect(reason).toBe('logjam')
    expect(SURPLUS_REASONS.has(reason!)).toBe(true)
    const need = needMetBy(spare, marketNeeds(clubs[1]!, w.players, 0.2))
    expect(need?.spot).toBe('C')
    expect(need!.urgency).toBeGreaterThanOrEqual(0.33)

    const made = run(w, clubs, [...picksOf('con'), ...picksOf('ret')], 'inSeason', 0.2, 80)
      .filter((d) => d.shape === 'rental' || d.shape === 'prospectFor')
    if (made.length === 0) {
      const whys: Record<string, number> = {}
      for (let i = 0; i < 80; i++) generateLeagueDeal({ window: 'inSeason', deadlineProximity: 0.2, ...w, clubs, picks: [...picksOf('con'), ...picksOf('ret')], rng: new Rng(i + 1), floorOf: () => 0, prospectsOf: () => [], why: (r) => { whys[r] = (whys[r] ?? 0) + 1 } })
      expect(whys).toEqual({})
    }
    expect(made.length).toBeGreaterThan(0)
    for (const d of made) {
      // In October a contender is not a seller: the only man it moves is the spare one.
      expect(d.sellerTeamId).toBe(contender.id)
      expect(d.playerIds).toEqual([spare.id])
      expect(d.buyerTeamId).toBe(retooler.id)
    }
  })

  it('a retooling club does not buy in season a man who answers no real need of its own', () => {
    // The same spare forward, but the retooling club is full down the middle.
    const deep = lineup('k', 80)
    const spare = makePlayer('spare', 74, { position: 'C', age: 27, years: 2, salary: 1_500_000 })
    const contender = makeTeam('con', [...deep, spare])
    const full = lineup('r', 74, 5, 8)
    const retooler = makeTeam('ret', full)
    const w = world([contender, retooler], [...deep, spare, ...full])
    const clubs: MarketClub[] = [
      { team: contender, persona: persona('con'), posture: 'contend', strengthRank: 1 },
      { team: retooler, persona: persona('ret'), posture: 'retool', strengthRank: 9 },
    ]
    expect(needMetBy(spare, marketNeeds(clubs[1]!, w.players, 0.2).filter((n) => n.urgency >= 0.33))).toBeNull()
    const made = run(w, clubs, [...picksOf('con'), ...picksOf('ret')], 'inSeason', 0.2, 80)
    expect(made.filter((d) => d.playerIds.includes(spare.id))).toEqual([])
  })

  it('a seller shops the man it has a reason to move before the men it would rather keep', () => {
    // A rebuilder with four strong forwards on two-year deals, in their prime
    // (no reason to sell any of them), and a 31-year-old pending free agent.
    const base = lineup('s', 64)
    const keepers = [0, 1, 2, 3].map((i) => makePlayer(`keep${i}`, 80 - i, { position: i % 2 ? 'W' : 'C', age: 27, years: 2, salary: 4_000_000 }))
    const walker = makePlayer('walker', 74, { position: 'W', age: 31, years: 1, salary: 2_500_000 })
    const seller = makeTeam('sel', [...base, ...keepers, walker])
    const buyerMen = lineup('b', 70)
    const buyer = makeTeam('buy', buyerMen)
    const w = world([seller, buyer], [...base, ...keepers, walker, ...buyerMen])
    const clubs: MarketClub[] = [
      { team: seller, persona: persona('sel', { aggression: 0.8 }), posture: 'rebuild', strengthRank: 9 },
      { team: buyer, persona: persona('buy', { aggression: 0.8 }), posture: 'contend', strengthRank: 1 },
    ]
    const lens = marketLens(clubs[0]!, w.players, 1)
    expect(blockReasonOf(walker, seller, w.players, lens, { minValue: MIN_SHOP_VALUE * 0.5 })).toBe('expiring')
    for (const k of keepers) expect(blockReasonOf(k, seller, w.players, lens, { minValue: MIN_SHOP_VALUE * 0.5 })).toBeNull()
    // By value alone he is the fifth name on the list and was never called about.
    const made = run(w, clubs, [...picksOf('sel'), ...picksOf('buy')], 'deadline', 1, 60).filter((d) => d.shape === 'rental')
    expect(made.some((d) => d.playerIds.includes(walker.id))).toBe(true)
  })
})
