import { describe, expect, it } from 'vitest'
import { boardKey, periodLabel, screenColour } from './scoreboard'

describe('centre-hung scoreboard', () => {
  const s = { homeScore: 2, awayScore: 1, period: 2, clock: '12:34', goalFlash: 0 }
  it('repaints when the score or the clock changes, and only shouts for the home club', () => {
    expect(boardKey(s)).toBe(boardKey({ ...s }))
    expect(boardKey({ ...s, clock: '12:33' })).not.toBe(boardKey(s))
    expect(boardKey({ ...s, homeScore: 3 })).not.toBe(boardKey(s))
    expect(boardKey({ ...s, goalFlash: 3, goalSide: 'away' })).toBe(boardKey(s))
    expect(boardKey({ ...s, goalFlash: 3, goalSide: 'home' })).not.toBe(boardKey(s))
  })
  it('names overtime', () => {
    expect([1, 2, 3, 4, 5].map(periodLabel)).toEqual(['1st', '2nd', '3rd', 'OT', '2OT'])
  })
  it('a white or a black club still gets a panel white figures read on', () => {
    const level = (c: string): number => parseInt(c.slice(3, 5), 16)
    expect(level(screenColour(0xffffff))).toBeLessThan(140)
    expect(level(screenColour(0x000000))).toBeGreaterThan(30)
  })
})
