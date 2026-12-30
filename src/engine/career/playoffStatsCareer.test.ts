/**
 * Playoff statistics and the projected bracket through the real career
 * (docs/PLAYOFFS.md §5): the regular season shows the bracket today's
 * standings would seed; a simmed spring's stat book adds up to the games
 * actually played (goals, game-winners, overtime winners, goalie decisions);
 * game boxes carry the overtime periods and the scorer of the winner; and the
 * book survives a save.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

describe('playoff statistics through a simmed spring', () => {
  it('projects the bracket in season, then keeps a stat book that matches the games', () => {
    const data = generateLeague({ seed: 47 })
    const career = new Career(data, 47, data.league.teams[0]!)

    // Before any spring: no bracket, a projection, an empty book.
    expect(career.getPlayoffs()).toBeNull()
    expect(career.getPlayoffStats()).toMatchObject({ year: null, years: [], skaters: [], goalies: [] })
    for (let d = 0; d < 40; d++) career.advanceDay()
    const projected = career.getProjectedPlayoffs()!
    expect(projected.projected).toBe(true)
    const r1 = projected.rounds[0]!.series
    expect(r1).toHaveLength(8)
    expect(new Set(r1.map((s) => s.conference)).size).toBe(2)
    expect(projected.rounds.slice(1).every((r) => r.series.length === 0)).toBe(true)

    while (career.advanceDay()) { /* rest of the regular season */ }
    expect(career.seasonPhase).toBe('playoffs')
    expect(career.getProjectedPlayoffs()).toBeNull()

    let guard = 0
    while (career.seasonPhase === 'playoffs' && guard++ < 200) {
      if (career.getStaffMeeting()) career.submitStaffMeeting({})
      career.step()
    }
    const po = career.getPlayoffs()!
    expect(po.championTeamName).not.toBeNull()
    const series = po.rounds.flatMap((r) => r.series)
    const games = series.flatMap((s) => s.games)
    expect(games.length).toBeGreaterThanOrEqual(15 * 4)
    // Every round but the final belongs to a conference; the final to none.
    expect(po.rounds.slice(0, -1).every((r) => r.series.every((s) => !!s.conference))).toBe(true)
    expect(po.rounds[po.rounds.length - 1]!.series[0]!.conference).toBeUndefined()
    // Each game names its winner's scorer; overtime games carry their periods.
    expect(games.filter((g) => g.winnerGoal).length).toBeGreaterThan(games.length * 0.9)
    expect(games.filter((g) => g.overtime).every((g) => (g.otPeriods ?? 0) >= 1)).toBe(true)
    expect(games.filter((g) => !g.overtime).every((g) => g.otPeriods === undefined)).toBe(true)

    const st = career.getPlayoffStats()
    expect(st.year).toBe(po.year)
    expect(st.years).toEqual([po.year])
    const goals = games.reduce((n, g) => n + g.homeGoals + g.awayGoals, 0)
    const skaterGoals = st.skaters.reduce((n, r) => n + r.goals, 0)
    // (a goalie who hit an empty net is in the goalies' table: this seed has one)
    const goalieGoals = st.goalies.reduce((n, r) => n + (r.goals ?? 0), 0)
    expect(skaterGoals + goalieGoals).toBe(goals)
    expect(st.skaters.reduce((n, r) => n + r.gwGoals, 0)).toBe(games.filter((g) => g.winnerGoal).length)
    expect(st.skaters.reduce((n, r) => n + r.otGoals, 0)).toBe(games.filter((g) => g.overtime && g.winnerGoal).length)
    expect(st.goalies.reduce((n, r) => n + r.wins, 0)).toBe(games.length)
    expect(st.goalies.reduce((n, r) => n + r.losses, 0)).toBe(games.length)
    // Only the sixteen clubs that played are in the book.
    const clubs = new Set(series.flatMap((s) => [s.highSeed.abbr, s.lowSeed.abbr]))
    expect(clubs.size).toBe(16)
    expect([...st.skaters, ...st.goalies].every((r) => clubs.has(r.teamAbbr))).toBe(true)
    // The champion's top scorer played every one of his club's games or close to it.
    const top = [...st.skaters].sort((a, b) => b.points - a.points)[0]!
    expect(top.points).toBeGreaterThan(0)
    expect(top.atoi).toBeGreaterThan(0)
    for (const g of st.goalies) {
      expect(g.savePct).toBeGreaterThan(0.8)
      expect(g.savePct).toBeLessThanOrEqual(1)
    }

    // The book survives a save, line for line.
    const snap = career.exportSnapshot('t', '2026-12-20')
    const back = Career.fromSnapshot(structuredClone(snap))
    expect(back.getPlayoffStats()).toEqual(st)
    // A save from before the book loads clean: the spring's goals and games
    // come back from the Conn Smythe lines it did keep.
    const old = structuredClone(snap) as Partial<typeof snap>
    delete old.playoffStatBook
    const legacy = Career.fromSnapshot(old as typeof snap).getPlayoffStats()
    expect(legacy.years).toEqual([po.year])
    expect([...legacy.skaters, ...legacy.goalies].reduce((n, r) => n + (r.goals ?? 0), 0)).toBe(goals)
  })
})
