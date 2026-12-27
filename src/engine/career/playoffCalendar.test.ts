/**
 * The playoff calendar (Max, 2026-12-21: "why are all of the playoff games on back to back nights"): a series is
 * played every other night, like the NHL, and a round's game 1 comes after two clear days.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career, buildTeamList } from './career'

describe('the playoff calendar', () => {
  it('plays every other night, with two days off before a new round', () => {
    const data = generateLeague({ seed: 5, teamCount: 16 })
    // (the strongest club: the check needs one that is in the playoffs, whatever the dice of the season)
    const best = buildTeamList(data).sort((a, b) => b.strength - a.strength)[0]!.teamId
    const career = new Career(data, 5, data.league.teams.find((t) => t === best)!)
    while (career.advanceDay()) { /* the regular season */ }
    expect(career.getDashboard().phase).toBe('playoffs')
    const c = career as unknown as { currentDay: number }
    const gaps: number[] = []
    let last = c.currentDay, named = 0
    for (let i = 0; i < 200 && career.getDashboard().phase === 'playoffs'; i++) {
      const before = c.currentDay
      const d = career.getDashboard()
      const cal = career.getCalendarView().entries.flatMap((e) => (e.kind === 'game' && e.isNext ? [e] : []))[0]
      career.step()
      // The next game is named on the night it is then played (Max, 2026-12-27: it always said tomorrow).
      if (c.currentDay !== before && d.nextGame) {
        named++
        expect(d.nextGame.day).toBe(c.currentDay)
        expect(cal?.day).toBe(c.currentDay)
        expect(cal?.dateISO).toBe(d.nextGame.date)
      }
      if (c.currentDay !== before) { gaps.push(c.currentDay - last); last = c.currentDay }
    }
    expect(gaps.length).toBeGreaterThan(8)
    expect(named).toBeGreaterThan(3)
    // no back-to-backs anywhere in the bracket
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2)
    // and the round breaks are there (game 1 of rounds 1 to 4 at least)
    expect(gaps.filter((g) => g === 3).length).toBeGreaterThanOrEqual(3)
  })
})
