/** A man in the last year of his deal is judged as he will stand in July, not as he stands in January. */
import { describe, expect, it } from 'vitest'
import type { Player } from '@domain'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { askTerms, atDealStart, contractStatus, ownClubAsk, rightsLabelOf, rightsWhenUp } from './contracts'

const base = [...generateFictionalWorld({ seed: 5 }).players.values()].find((p) => p.position === 'C' && p.contract.salary > 3_000_000 && p.stats.length <= 5)!
const man = (age: number, yearsRemaining: number, seasons = 4): Player => ({
  ...base, age, stats: Array.from({ length: seasons }, () => base.stats[0]!), contract: { ...base.contract, yearsRemaining },
})

describe('rights when a deal runs out', () => {
  it('26 in his last season walks free in July, and asks his own club for the market price', () => {
    const p = man(26, 1)
    expect(contractStatus(p)).toBe('RFA')
    expect(rightsWhenUp(p)).toBe('UFA')
    expect(rightsLabelOf(p)).toBe('UFA')
    expect(ownClubAsk(p, 2026)).toEqual(askTerms(p, 2026))
  })
  it('25 in his last season is still restricted, one year from free', () => {
    const p = man(25, 1)
    expect(rightsWhenUp(p)).toBe('RFA')
    expect(ownClubAsk(p, 2026).salary).toBeLessThanOrEqual(askTerms(p, 2026).salary)
  })
  it('counts service as well as age, and a longer deal by all its years', () => {
    expect(rightsWhenUp(man(24, 1, 6))).toBe('UFA')
    expect(rightsWhenUp(man(24, 3))).toBe('UFA')
    expect(rightsWhenUp(man(24, 2))).toBe('RFA')
  })
  it('leaves a man whose deal is already up as he is', () => {
    const p = man(26, 0)
    expect(atDealStart(p)).toBe(p)
    expect(rightsWhenUp(p)).toBe('RFA')
  })
})
