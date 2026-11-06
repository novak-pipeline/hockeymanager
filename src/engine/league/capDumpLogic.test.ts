import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player } from '@domain'
import { isDumpable } from './aiMarket'
import { fairSalaryFor, playerValue } from './trades'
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

  it('still lists an ageing depth player whose deal outweighs him', () => {
    const depth = sample().filter((p) => ratedOverall(p) <= 62)
    expect(depth.length).toBeGreaterThan(5)
    const listed = depth.filter((p) => isDumpable(withDeal(p, 34, 3e6, 3))).length
    expect(listed / depth.length).toBeGreaterThan(0.8)
  })
})
