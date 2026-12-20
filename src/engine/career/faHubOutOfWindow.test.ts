/**
 * Out of the July market nobody signs on the AI bids by himself, so the Free
 * Agents screen must not show a "leaning" read with a clock that never runs
 * down. A save sat from September into October with "decides ~1d, Leaning
 * COL" on the same men (bug hunt 2026-12-13).
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'
import { runAutopilot } from './autopilot/autopilot'

describe('free agents out of the July window', () => {
  it('no row says who he is leaning to once the market has closed', () => {
    const data = generateLeague({ seed: 2029 })
    const c = new Career(data, 2029, data.league.teams[3]!)
    runAutopilot(c, { seasons: 1, source: 'test' }) // through a summer: the leftovers of the July class
    for (let i = 0; i < 400 && !(c.getDashboard().phase === 'regularSeason' && c.getDashboard().day >= 10); i++) {
      if (c.getDashboard().captainsPending) c.nameCaptainByCoach()
      c.step()
    }
    // The July market now clears the useful men (money leads, 2026-12-14), so
    // put one regular back on the board: a club would still bid on him.
    { const cc = c as any; const t = cc.data.teams.get(cc.data.league.teams[7]); const id = t.roster.find((x: any) => cc.resolve(x).position !== 'G'); t.roster = t.roster.filter((x: any) => x !== id); cc.resolve(id).contract.yearsRemaining = 0; cc.faPool.push(id) }
    const hub = c.getFaHub()
    expect(hub.windowOpen).toBe(false)
    expect(hub.rows.length).toBeGreaterThan(0)
    expect(hub.rows.some((r) => (r.bids?.length ?? 0) > 0)).toBe(true) // the would-bid clubs are still shown
    expect(hub.rows.filter((r) => r.lean).map((r) => `${r.name}: ${r.lean}`)).toEqual([])
  }, 300_000)
})
