/** Free agency to July 8 in one press: the same days as pressing Continue, and it stops for what is his to answer. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const c = (x: Career): any => x
function atJulyFirst(seed: number): Career {
  const data = generateLeague({ seed })
  const career = new Career(data, seed, data.league.teams[0]!)
  career.startAtOffseason()
  for (let i = 0; i < 80 && c(career).offseason?.stage !== 'freeAgency'; i++) {
    if (career.getDashboard().julyFirstPrompt) career.answerJulyFirstPrompt()
    career.advanceOffseason()
  }
  expect(c(career).offseason.stage).toBe('freeAgency')
  return career
}

describe('skip to July 8', () => {
  it('plays the market to its close, one market day per step, as Continue would', () => {
    const a = atJulyFirst(31)
    c(a).tradeOffers = []
    // Nothing of his lands in this run, so the skip runs the whole window.
    const raised = c(a).interactions
    Object.defineProperty(c(a), 'interactions', { get: () => raised, set: () => {} })
    const inner = c(a)
    const step = inner.advanceOffseason.bind(inner)
    const days: number[] = []
    inner.advanceOffseason = () => { const r = step(); days.push(inner.offseason.faDay); return r }
    expect(a.skipFreeAgency().ok).toBe(true)
    expect(days).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(inner.offseason.stage !== 'freeAgency' || inner.offseason.marketClosed).toBe(true)
    expect(a.skipFreeAgency().ok).toBe(false)
  })

  it('stops on the day a trade offer reaches him', () => {
    const a = atJulyFirst(31)
    const inner = c(a)
    const step = inner.advanceOffseason.bind(inner)
    let n = 0
    inner.advanceOffseason = () => { const r = step(); if (++n === 2) inner.tradeOffers.push({ offerId: 'x', partnerTeamId: inner.data.league.teams[1] }); return r }
    a.skipFreeAgency()
    expect(n).toBe(2)
    expect(inner.offseason.stage).toBe('freeAgency')
    expect(inner.offseason.marketClosed).toBeFalsy()
  })

  it('is refused outside free agency', () => {
    const data = generateLeague({ seed: 5 })
    const career = new Career(data, 5, data.league.teams[0]!)
    expect(career.skipFreeAgency().ok).toBe(false)
  })
})
