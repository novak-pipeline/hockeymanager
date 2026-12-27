/** A Cup moves a champion's price, a bit (Max, 2026-12-27). The ask and the market's read move together. */
import { afterEach, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { askTerms } from './contracts'
import { cupFade, cupLift, cupLiftFor, MAX_CUP_LIFT, setCupLift } from './economy'
import { contractBurden, playerValue } from './trades'

const run = { games: 24, clubGames: 24, points: 10, rankInClub: 9, goalie: false, mvp: false }
afterEach(() => setCupLift(null))

describe('what a Cup does to a price', () => {
  it('more for the men who carried it, little for a depth man, gone in three summers', () => {
    const mvp = cupLift({ ...run, mvp: true })
    const top = cupLift({ ...run, points: 24, rankInClub: 2 })
    const regular = cupLift(run)
    const spare = cupLift({ ...run, games: 3, points: 0 })
    expect(mvp).toBeGreaterThan(top)
    expect(top).toBeGreaterThan(regular)
    expect(regular).toBeGreaterThan(spare)
    expect(mvp).toBeLessThanOrEqual(MAX_CUP_LIFT)
    expect(cupLift({ ...run, goalie: true })).toBeGreaterThan(cupLift({ ...run, goalie: true, games: 2 }))
    expect([0, 1, 2, 3].map(cupFade)).toEqual([1, 0.6, 0.25, 0])
  })
  it('the ask and the value rise by the same read, and paying the new ask is no overpay', () => {
    const data = generateLeague({ seed: 11 })
    const p = [...data.players.values()].filter((x) => x.position === 'C' && x.age === 28).sort((a, b) => b.contract.salary - a.contract.salary)[0]!
    const ask = askTerms(p, 2030).salary
    p.contract = { ...p.contract, salary: Math.round(ask * 1.4), yearsRemaining: 4 }
    const value = playerValue(p)
    const burden = contractBurden(p)
    setCupLift((x) => (x.id === p.id ? 0.1 : 0))
    expect(cupLiftFor(p)).toBeCloseTo(1.1)
    expect(askTerms(p, 2030).salary / ask).toBeGreaterThan(1.07)
    expect(askTerms(p, 2030).salary / ask).toBeLessThan(1.13)
    expect(playerValue(p)).toBeGreaterThan(value)
    expect(contractBurden(p)).toBeLessThanOrEqual(burden)
  })
})
