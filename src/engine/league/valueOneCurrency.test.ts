/**
 * ONE VALUE (docs/VALUE.md, owner 2026-12-20: "value determination needs to be
 * a lot better ... as a whole for everything").
 *
 *  - production moves value within a bounded shift, weighted by sample size;
 *  - a rental keeps most of its worth and a veteran's age is priced on the
 *    seasons actually bought;
 *  - picks carry slot words, and a 1st never reads as a roster player;
 *  - a prospect is priced and worded as a prospect.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { buildProductionReads, type ProductionInput } from './productionValue'
import {
  assetValueTier,
  effectiveOverall,
  isProspect,
  pickTierLabel,
  playerValue,
  productionWeight,
  PRODUCTION_MAX_SHIFT,
  setNhlGamesRead,
  setProductionRead,
} from './trades'

afterEach(() => {
  setProductionRead(null)
  setNhlGamesRead(null)
})

const league = generateLeague({ seed: 4417 })
const skaters = [...league.players.values()].filter((p) => p.position !== 'G')
const nearest = (ovr: number, age: [number, number]): Player =>
  [...skaters].filter((p) => p.age >= age[0] && p.age <= age[1])
    .sort((a, b) => Math.abs(ratedOverall(a) - ovr) - Math.abs(ratedOverall(b) - ovr))[0]!
const withDeal = (p: Player, age: number, salary: number, years: number): Player => ({
  ...p, age, injuryStatus: null, contract: { ...p.contract, salary, yearsRemaining: years, noTradeClause: false },
})

describe('production in the value', () => {
  it('a big year lifts a middling winger, bounded and sample-weighted', () => {
    const w = withDeal(nearest(70, [26, 28]), 27, 2_950_000, 1)
    const base = playerValue(w)
    const ovr = ratedOverall(w)
    setProductionRead((p) => (p.id === w.id ? { prodOvr: ovr + 20, games: 46 } : null))
    const lifted = playerValue(w)
    expect(lifted).toBeGreaterThan(base * 1.3)
    // The shift never exceeds the cap, however hot the season.
    expect(effectiveOverall(w, ovr) - ovr).toBeLessThanOrEqual(PRODUCTION_MAX_SHIFT * productionWeight(46) + 1e-9)
    // Five games say little: the same pace moves him far less.
    setProductionRead((p) => (p.id === w.id ? { prodOvr: ovr + 20, games: 5 } : null))
    expect(playerValue(w)).toBeLessThan(lifted)
    expect(playerValue(w)).toBeGreaterThan(base)
  })

  it('a cold year costs a rated man value, symmetrically', () => {
    const w = withDeal(nearest(78, [26, 29]), 27, 5_000_000, 3)
    const base = playerValue(w)
    setProductionRead((p) => (p.id === w.id ? { prodOvr: ratedOverall(w) - 15, games: 60 } : null))
    expect(playerValue(w)).toBeLessThan(base)
  })

  it('the read ranks pace within position against the league\'s regulars', () => {
    const inputs: ProductionInput[] = []
    for (let i = 0; i < 40; i++) {
      inputs.push({ id: `f${i}`, position: 'W', ovr: 60 + i * 0.5, teamId: `t${i % 4}`, now: { gp: 40, pts: 5 + i, toi: 40 * 900, ppToi: 0, pkToi: 0, saves: 0, shotsAgainst: 0 }, last: null })
    }
    const reads = buildProductionReads(inputs)
    const top = reads.get('f39')!
    const bottom = reads.get('f0')!
    expect(top.prodOvr).toBeGreaterThan(bottom.prodOvr)
  })
})

describe('tier words', () => {
  it('a 1st never reads as a roster player or below', () => {
    for (const slot of [1, 8, 16, 24, 32]) {
      const label = assetValueTier(20, { pick: { round: 1, slot } }).label
      expect(label).toBe(pickTierLabel(1, slot))
      expect(label).not.toMatch(/Roster|Depth|Fringe/)
    }
    expect(pickTierLabel(1, 30)).toBe('Late 1st')
    expect(pickTierLabel(1, 16)).toBe('Mid 1st')
    expect(pickTierLabel(2, 40)).toBe('Early 2nd')
  })

  it('a prospect reads in prospect words, not as a top-liner', () => {
    const kid = [...league.players.values()].find((p) => p.age === 18 && p.position !== 'G')!
    setNhlGamesRead(() => 0)
    expect(isProspect(kid)).toBe(true)
    const label = assetValueTier(40, { prospect: true }).label
    expect(label).toMatch(/prospect/i)
    expect(label).not.toBe('Top-line')
    // An established man is not a prospect, whatever his age.
    setNhlGamesRead(() => 300)
    expect(isProspect(kid)).toBe(false)
  })
})

describe('rentals and veterans', () => {
  it('an expiring veteran is not docked for seasons nobody is buying', () => {
    const vet = nearest(84, [30, 33])
    const rental = playerValue(withDeal(vet, 36, 4_000_000, 1))
    const termed = playerValue(withDeal(vet, 36, 4_000_000, 3))
    expect(rental).toBeGreaterThan(0)
    // Three years of a 36-year-old carry the decline; one year does not.
    expect(rental).toBeGreaterThan(termed * 0.6)
  })
})
