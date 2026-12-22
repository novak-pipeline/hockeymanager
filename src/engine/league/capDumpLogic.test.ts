import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { dumpPrice, isDumpable } from './aiMarket'
import { fairSalaryFor, perriPickValue, playerValue } from './trades'
import { ratedOverall } from '@engine/ratings/composites'

const sample = (): Player[] => [...generateLeague({ seed: 7 }).players.values()].filter((p) => p.position !== 'G')

const withDeal = (p: Player, age: number, overBy: number, years: number): Player => ({
  ...p,
  age,
  contract: { ...p.contract, salary: fairSalaryFor(ratedOverall(p)) + overBy, yearsRemaining: years, noTradeClause: false },
})

describe('cap dumps (owner, 2026-11-05: a 1st paid to give away a 26-year-old scorer)', () => {
  it('never lists a prime-age top-line player on a rich long deal', () => {
    const scorers = sample().filter((p) => ratedOverall(p) >= 78)
    expect(scorers.length).toBeGreaterThan(5)
    for (const p of scorers) {
      const deal = withDeal(p, 26, 4e6, 7)
      expect(isDumpable(deal), `${ratedOverall(p)} value ${playerValue(deal).toFixed(1)}`).toBe(false)
    }
  })

  it('never gives away a man under 26, whatever the deal (a 23-year-old went for nothing, 2026-12-22)', () => {
    for (const p of sample()) for (const age of [19, 23, 25]) expect(isDumpable(withDeal(p, age, 5e6, 4))).toBe(false)
  })

  it('still lists an ageing depth player whose deal outweighs him', () => {
    const depth = sample().filter((p) => ratedOverall(p) <= 62)
    expect(depth.length).toBeGreaterThan(5)
    const listed = depth.filter((p) => isDumpable(withDeal(p, 34, 3e6, 3))).length
    expect(listed / depth.length).toBeGreaterThan(0.8)
  })
})

describe('the price of a cap dump (the 2026-12-21 leftovers pass)', () => {
  const cap = 100_000_000
  const base = { cap, takerUnderFloor: false, takerHoarding: 0.5 }
  const depth = (): Player => sample().filter((p) => ratedOverall(p) <= 58)[0]!

  it('charges less for a man who can still play than for one who cannot, on the same dead money', () => {
    const good = sample().filter((p) => ratedOverall(p) >= 70)[0]!
    const at = (p: Player): number => dumpPrice({ ...base, used: cap, player: withDeal(p, 31, 3e6, 3) }).want
    expect(at(good)).toBeLessThan(at(depth()))
  })

  it('asks for something back when he is worth more than his dead money', () => {
    const good = sample().filter((p) => ratedOverall(p) >= 74)[0]!
    expect(dumpPrice({ ...base, used: cap, player: withDeal(good, 29, 5e5, 1) }).want).toBeLessThan(0)
  })

  it('lets a club over the ceiling pay a 1st and one with room pay no more than a mid-round pick', () => {
    const player = withDeal(depth(), 33, 3e6, 3)
    const over = dumpPrice({ ...base, used: cap * 1.01, player }).most
    const tight = dumpPrice({ ...base, used: cap * 0.99, player }).most
    const roomy = dumpPrice({ ...base, used: cap * 0.95, player }).most
    expect(over).toBeGreaterThan(tight)
    expect(tight).toBeGreaterThan(roomy)
    expect(roomy).toBeLessThan(perriPickValue(45))
  })
})
