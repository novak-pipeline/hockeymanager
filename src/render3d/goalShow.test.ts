import { describe, expect, it } from 'vitest'
import { GOAL_SHOW, goalShow } from './goalShow'
import { boardScene } from './scoreboard'

describe('the building after a goal', () => {
  const end = GOAL_SHOW.inS + GOAL_SHOW.holdS + GOAL_SHOW.outS
  it('goes over to the club for a few seconds, for a home goal only', () => {
    expect(goalShow(2, true).on).toBe(1)
    expect(goalShow(2, false).on).toBe(0)
    expect(goalShow(Infinity, true).on).toBe(0)
    expect(goalShow(end + 0.01, true).on).toBe(0)
    expect(end).toBeLessThan(9)
  })
  it('never flashes: it comes and goes once, and smoothly', () => {
    let was = 0, turns = 0, up = true
    for (let s = 0; s <= end + 0.5; s += 1 / 60) {
      const on = goalShow(s, true).on
      expect(Math.abs(on - was)).toBeLessThan(0.08)
      if (on !== was && on > was !== up) { up = !up; turns++ }
      was = on
    }
    expect(turns).toBe(1)
  })
  it('the board shouts, then shows the man who scored, then goes back to the score', () => {
    const s = { homeScore: 1, awayScore: 0, period: 1, clock: '10:00', goalSide: 'home' as const, scorer: { name: 'Berg', number: 9 } }
    expect(boardScene({ ...s, goalFlash: 3, sinceGoal: 0.5 })).toMatch(/^goal/)
    expect(boardScene({ ...s, goalFlash: 0, sinceGoal: 6 })).toMatch(/^card/)
    expect(boardScene({ ...s, goalFlash: 0, sinceGoal: 20 })).toBe('-')
    expect(boardScene({ ...s, goalSide: 'away', goalFlash: 3, sinceGoal: 0.5 })).toBe('-')
    // a man nobody has a name for: straight back to the score
    const { scorer: _, ...nobody } = s
    expect(boardScene({ ...nobody, goalFlash: 0, sinceGoal: 6 })).toBe('-')
  })
})
