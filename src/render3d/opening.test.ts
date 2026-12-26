import { describe, expect, it } from 'vitest'
import { openingShare, programsReady, type OpeningStep } from './opening'

describe('opening the match', () => {
  it('the bar only ever moves forward, from nothing to full', () => {
    const steps: OpeningStep[] = ['models', 'building', 'programs', 'players']
    const all = steps.flatMap((s) => [0, 0.5, 1].map((p) => openingShare(s, p)))
    expect(all[0]).toBe(0)
    expect(all[all.length - 1]).toBe(1)
    for (let i = 1; i < all.length; i++) expect(all[i]!).toBeGreaterThanOrEqual(all[i - 1]!)
    expect(openingShare('programs', 7)).toBe(openingShare('programs', 1))
  })

  it('waits for every program, giving the page a turn each time it looks', async () => {
    let looks = 0
    const list = [1, 2, 3].map((n) => ({ isReady: () => looks >= n })), told: number[] = []
    expect(await programsReady(() => list, async (p) => { looks++; told.push(p) }, 0)).toBe(3)
    expect(told).toEqual([0, 1 / 3, 2 / 3, 1])
  })

  it('stops as soon as the match is left, and does not wait for ever on a driver that never answers', async () => {
    let turns = 0
    await expect(programsReady(() => [{ isReady: () => false }], async () => { if (++turns === 3) throw new Error('left') }, 0)).rejects.toThrow('left')
    expect(turns).toBe(3)
    expect(await programsReady(() => [{ isReady: () => false }], async () => {}, 1, 20)).toBe(1)
  })
})
