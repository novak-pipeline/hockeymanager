import { describe, expect, it } from 'vitest'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { faStature } from '@engine/league/faDecision'
import { askTerms } from '@engine/league/contracts'
import { Career } from './career'

describe('who calls on 1 July', () => {
  it('a star draws a crowd, a middling man a few, and many depth men nobody', () => {
    const data = generateFictionalWorld({ seed: 7 })
    const career = new Career(data, 7, data.league.teams[3]!)
    career.startAtOffseason()
    const c = career as any
    for (let i = 0; i < 60 && c.offseason?.stage !== 'freeAgency'; i++) {
      if (career.getDashboard().draftPending) career.autoDraft()
      else career.advanceOffseason()
    }
    expect(c.offseason?.stage).toBe('freeAgency')
    const book = c.faBook()
    const men = c.faPool.map((id: any) => c.data.players.get(id)).map((p: any) => {
      const ask = askTerms(p, c.year).salary
      return { ask, tier: faStature(ask, c.userTeam.finances.salaryCap), bids: c.faRivalBids(p, book).length as number }
    }).sort((a: any, b: any) => b.ask - a.ask)
    const median = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0
    const star = men.slice(0, 4).map((m: any) => m.bids)
    const middle = men.filter((m: any) => m.tier === 'middle').map((m: any) => m.bids)
    const depth = men.filter((m: any) => m.tier === 'depth').map((m: any) => m.bids)
    // Before: 18 to 31 clubs on nearly every man in the class.
    expect(Math.max(...men.map((m: any) => m.bids))).toBeLessThanOrEqual(16)
    expect(median(star)).toBeGreaterThanOrEqual(6)
    expect(median(middle)).toBeGreaterThanOrEqual(1)
    expect(median(middle)).toBeLessThanOrEqual(6)
    expect(median(depth)).toBeLessThanOrEqual(3)
    expect(depth.some((n: number) => n === 0)).toBe(true)
    // The same list however often it is read: a bid does not come and go when the GM opens the page.
    const again = c.faBook()
    for (const id of c.faPool.slice(0, 20)) {
      const p = c.data.players.get(id)
      expect(c.faRivalBids(p, again)).toEqual(c.faRivalBids(p, book))
    }
  }, 300_000)
})
