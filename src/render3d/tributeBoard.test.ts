import { describe, expect, it } from 'vitest'
import { tributeLines, tributeScene } from './tributeBoard'

describe('the tribute on the scoreboard', () => {
  const man = { name: 'Aksel Ruud', games: 1012, goals: 1, assists: 240, goalie: false }
  it('says what he did there, a goalie his games only', () => {
    expect(tributeLines(man)).toEqual([['1,012', 'GAMES'], ['1', 'GOAL'], ['240', 'ASSISTS']])
    expect(tributeLines({ ...man, goalie: true })).toEqual([['1,012', 'GAMES']])
  })
  it('shows the man first, then the record, once each', () => {
    expect([0, 4000, 4500, 8000].map((t) => tributeScene(t, 8000))).toEqual([0, 0, 1, 1])
  })
})
