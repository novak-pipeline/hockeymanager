import { describe, expect, it } from 'vitest'
import { penaltyStart, releaseEarliest, running, type PenaltyClock } from './penaltyClock'

const give = (list: PenaltyClock[], now: number): PenaltyClock[] => { const from = penaltyStart(list, now); return [...list, { from, expiresAt: from + 120 }] }

describe('penalty clocks', () => {
  it('two run side by side, a third waits for the first to be over', () => {
    const l = give(give(give([], 100), 130), 150)
    expect(l.map((p) => [p.from, p.expiresAt])).toEqual([[100, 220], [130, 250], [220, 340]])
    expect([140, 160, 225, 260, 341].map((t) => running(l, t))).toEqual([2, 2, 2, 1, 0])
  })
  it('a fourth waits for the second', () => {
    const l = give(give(give(give([], 100), 130), 150), 160)
    expect(l[3]).toEqual({ from: 250, expiresAt: 370 })
  })
  it('a power-play goal ends the one with the least left, and the waiting man starts', () => {
    const l = releaseEarliest(give(give(give([], 100), 130), 150), 180)
    expect(l.map((p) => [p.from, p.expiresAt])).toEqual([[130, 250], [180, 300]])
    expect(running(l, 181)).toBe(2)
  })
  it('one goal against one penalty leaves nobody short', () => {
    expect(running(releaseEarliest(give([], 0), 40), 40)).toBe(0)
  })
})
