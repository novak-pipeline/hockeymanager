import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { synthesiseAttributes } from '@data/modSchema'
import type { Player, PlayerRole, Position } from '@domain'
import { analystRank, type RankInput } from '@engine/league/draftRankings'
import { buildDraftClassFromPlayers, juniorParPoints } from '@engine/league/offseason'
import { Rng } from '@engine/shared/rng'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
function prospect(rng: Rng, id: string, position: Position, ceiling: number): Player {
  const role: PlayerRole = position === 'G' ? 'starter' : position === 'D' ? 'shutdownD' : 'twoWay'
  return { id, position, role, potential: synthesiseAttributes(rng, ceiling, position, {}) } as unknown as Player
}

describe('the class order reads every position on one scale', () => {
  const rng = new Rng(4)
  const pool: Player[] = []
  for (let i = 0; i < 300; i++) {
    const position: Position = i < 36 ? 'G' : i < 132 ? 'D' : i % 2 ? 'C' : 'W'
    pool.push(prospect(rng, `p${i}`, position, 45 + (i % 30)))
  }
  // A normal junior year reads negative, and a defenceman's par sits lower.
  const productionOf = (p: Player): number => (p.position === 'D' ? 2 : -12) + (Number((p.id as string).slice(1)) % 7)
  const cls = buildDraftClassFromPlayers({ year: 2030, eligible: pool, count: 100, rng: new Rng(9), productionOf })
  const byId = new Map(pool.map((p) => [p.id as string, p]))
  const share = (pos: Position): number => cls.prospects.filter((x) => byId.get(x.playerId as string)!.position === pos).length / cls.prospects.length

  it('a goalie with no scoring line does not outrank skaters for it', () => {
    expect(share('G')).toBeLessThan(0.12)
  })

  it('defencemen take about their share of the pool, not the top of it', () => {
    expect(share('D')).toBeLessThan(0.42)
  })
})

describe('the public board reads goalies the same way', () => {
  it('a goalie is not lifted over skaters who had a normal junior year', () => {
    const field: RankInput[] = Array.from({ length: 60 }, (_, i) => ({ id: `s${i}`, ceiling: 62, current: 45, position: 'W', production: -10 + (i % 5) }))
    field.push({ id: 'g', ceiling: 62, current: 45, position: 'G' })
    expect(analystRank(field, 'final').indexOf('g')).toBeGreaterThan(30)
  })
})

describe('par for a man playing junior', () => {
  it('a good junior season in the CHL no longer reads as failing', () => {
    // Rated 58, a point a game in the OHL (NHLe 0.30).
    expect(0.3 / juniorParPoints(58, 'W')).toBeGreaterThan(0.7)
  })

  it('a 16-year-old at the median of his rating reads par, not failing', () => {
    // The world sim's median junior forward rated 30 scores 0.046 NHLe a game; the
    // NHL line read him at 0.41 of it.
    expect(0.046 / juniorParPoints(30, 'C')).toBeCloseTo(1, 1)
  })

  it('judges a defenceman against what junior defencemen score, not a fixed half', () => {
    expect(juniorParPoints(50, 'D') / juniorParPoints(50, 'W')).toBeCloseTo(0.72, 2)
    expect(juniorParPoints(60, 'W')).toBeGreaterThan(juniorParPoints(50, 'W'))
  })
})

describe('an AI club opens the season with its best men', () => {
  function setup(seed: number): { c: any; club: any; farm: any } {
    const data = generateLeague({ seed })
    const c: any = new Career(data, seed, data.league.teams[0]!)
    const club = c.data.teams.get(data.league.teams[5]!)
    c.openTrainingCamp = (): void => undefined // the GM's camp is not what's under test
    return { c, club, farm: c.data.teams.get(club.affiliateId) }
  }
  const rate = (p: any, v: number): void => {
    for (const k of Object.keys(p.composites)) p.composites[k] = v
    delete p.baseOverall
  }
  /** Every forward at the club rated 72, a 30-year-old one-way man at `vet` and a kid on the farm at `kid`. */
  function chart(c: any, club: any, farm: any, vet: number, kid: number): { veteran: any; youngster: any } {
    const fwd = (t: any): any[] => t.roster.map((id: string) => c.data.players.get(id)).filter((p: any) => p.position === 'C' || p.position === 'W')
    while (fwd(club).length > 14) { const p = fwd(club).pop(); club.roster = club.roster.filter((id: string) => id !== p.id); farm.roster.push(p.id) }
    while (fwd(club).length < 14) { const p = fwd(farm).pop(); farm.roster = farm.roster.filter((id: string) => id !== p.id); club.roster.push(p.id) }
    for (const p of fwd(club)) rate(p, 72)
    for (const p of fwd(farm)) rate(p, 40)
    const veteran = fwd(club)[0]
    Object.assign(veteran, { age: 30 })
    Object.assign(veteran.contract, { twoWay: false, salary: 1_500_000 })
    rate(veteran, vet)
    const youngster = fwd(farm)[0]
    Object.assign(youngster, { age: 21 })
    Object.assign(youngster.contract, { twoWay: true })
    rate(youngster, kid)
    return { veteran, youngster }
  }

  it('a clearly better kid takes a fading one-way veteran\'s job', () => {
    const { c, club, farm } = setup(77)
    const { veteran, youngster } = chart(c, club, farm, 60, 68)
    c.reassignFarmSystems()
    expect(club.roster).toContain(youngster.id)
    expect(farm.roster).toContain(veteran.id)
  })

  it('a kid only a point ahead does not: the pro keeps a small lean', () => {
    const { c, club, farm } = setup(78)
    const { veteran, youngster } = chart(c, club, farm, 60, 61)
    c.reassignFarmSystems()
    expect(club.roster).toContain(veteran.id)
    expect(farm.roster).toContain(youngster.id)
  })
})
