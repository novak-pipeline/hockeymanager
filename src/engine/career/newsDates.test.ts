/**
 * Playtest 2026-12-14 #5: inbox items dated 15 Sep 2028 on 2 Oct 2027. The
 * rollover moved the year on while the phase was still the summer, so the news
 * written inside it read the NEXT summer's calendar. No item is ever dated
 * after the day the GM is standing on.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('news is never dated in the future', () => {
  it('through a summer and into the season, every item is dated on or before today', () => {
    const data = generateLeague({ seed: 2412 })
    const career = new Career(data, 2412, data.league.teams[2]!)
    career.startAtOffseason()
    const c = career as any
    // The world renewal writes its news inside the rollover (junior moves,
    // undrafted men turning pro). A generated league has no junior world, so
    // stand in for it with one wire item written at the same moment.
    c.data.league.competitions ??= []
    const renew = c.renewWorld.bind(c)
    c.renewWorld = (): void => { renew(); c.pushNews('contract', 'Rollover probe', 'Written inside the rollover.', { channel: 'wire' }) }
    for (let i = 0; i < 300 && c.phase === 'offseason'; i++) {
      const g = career.offerSheetGate()
      if (g) career.declineOfferSheet(g.playerId)
      const moved = career.advanceOffseason()
      if (!moved && career.rosterStop()) career.signEmergencyRoster()
    }
    expect(c.phase).toBe('regularSeason')
    const today = c.todayISO() as string
    const late = (c.news as Array<{ dateISO?: string; headline: string }>).filter((n) => n.dateISO && n.dateISO > today)
    expect(late.map((n) => `${n.dateISO} ${n.headline}`)).toEqual([])
    expect((c.news as Array<{ headline: string }>).some((n) => n.headline === 'Rollover probe')).toBe(true)
  }, 300_000)
})
