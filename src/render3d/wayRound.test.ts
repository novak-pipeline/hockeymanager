import { describe, expect, it } from 'vitest'
import { doorSpot } from './wayRound'

describe('the way round other people', () => {
  it('two men coming on together climb over side by side', () => {
    expect(doorSpot(20, [], 2.8)).toBe(20)
    expect(doorSpot(20, [20], 2.8)).toBeCloseTo(17.2)
    const all: number[] = []
    for (const x of [20, 20, 20.5, 19]) all.push(doorSpot(x, all, 2.8))
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) expect(Math.abs(all[i]! - all[j]!)).toBeGreaterThanOrEqual(2.8 - 1e-6)
  })
})
