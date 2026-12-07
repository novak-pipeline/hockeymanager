/**
 * The dashboard's team-leaders panel. Found by reading a mid-season dashboard
 * against the stats (logic audit, 2026-12-07): both of a club's goalies read
 * ".910", because the save percentage was rounded to two places before the
 * panel rounded it to three.
 */
import { describe, expect, it } from 'vitest'
import { teamLeaders, type TeamLeadersRowInput } from './playerRating'

const row = (over: Partial<TeamLeadersRowInput> & Pick<TeamLeadersRowInput, 'playerId' | 'position'>): TeamLeadersRowInput => ({
  name: over.playerId, teamAbbr: 'FLA', goals: 0, assists: 0, points: 0, plusMinus: 0, gamesPlayed: 20, avgRating: 6.5, ...over,
})

describe('team leaders', () => {
  it('keeps a save percentage to three places, so two goalies do not read the same', () => {
    const view = teamLeaders({
      entries: [
        row({ playerId: 'starter', position: 'G', savePct: 0.9143, goalsAgainst: 50, toi: 20 * 3600 }),
        row({ playerId: 'backup', position: 'G', savePct: 0.9056, goalsAgainst: 58, toi: 20 * 3600 }),
      ],
    })
    expect(view.savePct.entries.map((e) => [e.playerId, e.value])).toEqual([['starter', 0.914], ['backup', 0.906]])
    // Goals against average: lower is better, two places.
    expect(view.goalsAgainstAvg.entries.map((e) => [e.playerId, e.value])).toEqual([['starter', 2.5], ['backup', 2.9]])
  })

  it('ranks skaters by the stat and reports whole numbers as they are', () => {
    const view = teamLeaders({
      entries: [
        row({ playerId: 'a', position: 'C', goals: 17, assists: 8, points: 25, plusMinus: 15, avgRating: 8.8 }),
        row({ playerId: 'b', position: 'D', goals: 7, assists: 19, points: 26, plusMinus: -3, avgRating: 8.46 }),
      ],
    })
    expect(view.points.entries[0]).toMatchObject({ playerId: 'b', value: 26 })
    expect(view.goals.entries[0]).toMatchObject({ playerId: 'a', value: 17 })
    expect(view.avgRating.entries.map((e) => e.value)).toEqual([8.8, 8.46])
  })
})
