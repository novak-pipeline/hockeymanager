/**
 * When trades are shut, the screen says why. On 20 December the Trade Centre read "Deadline passed" for the
 * holiday roster freeze (look-around, 2026-12-22), which told a new GM his season's trading was over.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { OffseasonNeedsView } from './views'
import { Career } from './career'

interface Inner {
  phase: string; currentDay: number; deadlineDay: number; deadlineClock: { closed: boolean } | null
  inTradeFreeze(day: number): boolean; tradingOpen(): boolean; tradeClosedReason(): string | undefined
  getOffseasonNeeds(): OffseasonNeedsView
}

const data = generateLeague({ seed: 424242 })

describe('why trades are shut', () => {
  const c = new Career(data, 424242, data.league.teams[12]!) as unknown as Inner

  it('names the holiday freeze, the deadline, or the playoffs, and says nothing when open', () => {
    c.phase = 'regularSeason'
    let freeze = -1
    for (let d = 1; d < c.deadlineDay; d++) if (c.inTradeFreeze(d + 1)) { freeze = d; break }
    expect(freeze).toBeGreaterThan(0)
    c.currentDay = freeze - 1
    expect(c.tradingOpen()).toBe(true)
    expect(c.tradeClosedReason()).toBeUndefined()
    c.currentDay = freeze
    expect(c.tradeClosedReason()).toMatch(/holiday roster freeze.*Dec 28/i)
    c.currentDay = c.deadlineDay + 1
    expect(c.tradeClosedReason()).toMatch(/deadline has passed/)
    c.currentDay = c.deadlineDay
    c.deadlineClock = { closed: true }
    expect(c.tradeClosedReason()).toMatch(/deadline has passed/)
    c.deadlineClock = null
    c.phase = 'playoffs'
    expect(c.tradeClosedReason()).toMatch(/playoffs/)
  })

  it('"Your needs" says so too, with when trading reopens, and nothing while it is open', () => {
    c.phase = 'regularSeason'
    c.deadlineClock = null
    c.currentDay = 1
    expect(c.getOffseasonNeeds().tradesClosed).toBeUndefined()
    c.currentDay = c.deadlineDay + 1
    expect(c.getOffseasonNeeds().tradesClosed).toBe('The trade deadline has passed. Trading reopens once the Cup is won.')
    c.phase = 'playoffs'
    expect(c.getOffseasonNeeds().tradesClosed).toBe('Trades are frozen through the playoffs. Trading reopens once the Cup is won.')
    c.phase = 'regularSeason'
    for (let d = 1; d < c.deadlineDay; d++) if (c.inTradeFreeze(d + 1)) { c.currentDay = d; break }
    expect(c.getOffseasonNeeds().tradesClosed).toBe('Holiday roster freeze: no trades until Dec 28.')
  })
})

describe('the staff room', () => {
  it('is not seven calm men: no demeanour covers half the league\'s scouts, coaches and physios', () => {
    const career = new Career(data, 424242, data.league.teams[12]!)
    const count: Record<string, number> = {}
    let n = 0
    for (const id of data.league.teams) {
      const s = career.getTeamStaff(id as string)
      for (const m of [...s.scouts, ...s.assistantCoaches, ...s.physios]) { count[m.demeanor ?? 'none'] = (count[m.demeanor ?? 'none'] ?? 0) + 1; n++ }
    }
    expect(n).toBeGreaterThan(150)
    expect(Object.keys(count).length).toBeGreaterThanOrEqual(4)
    for (const [k, v] of Object.entries(count)) expect(v / n, k).toBeLessThan(0.5)
  })
})
