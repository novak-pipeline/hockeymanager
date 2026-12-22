/**
 * The playoff calendar (Max, 2026-12-21: "why are all of the playoff games on back to back nights"): a series is
 * played every other night, like the NHL, and a round's game 1 comes after two clear days.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

describe('the playoff calendar', () => {
  it('plays every other night, with two days off before a new round', () => {
    const data = generateLeague({ seed: 5, teamCount: 16 })
    const career = new Career(data, 5, data.league.teams[0])
    while (career.advanceDay()) { /* the regular season */ }
    expect(career.getDashboard().phase).toBe('playoffs')
    const c = career as unknown as { currentDay: number }
    const gaps: number[] = []
    let last = c.currentDay
    for (let i = 0; i < 200 && career.getDashboard().phase === 'playoffs'; i++) {
      const before = c.currentDay
      career.step()
      if (c.currentDay !== before) { gaps.push(c.currentDay - last); last = c.currentDay }
    }
    expect(gaps.length).toBeGreaterThan(8)
    // no back-to-backs anywhere in the bracket
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2)
    // and the round breaks are there (game 1 of rounds 1 to 4 at least)
    expect(gaps.filter((g) => g === 3).length).toBeGreaterThanOrEqual(3)
  })
})
