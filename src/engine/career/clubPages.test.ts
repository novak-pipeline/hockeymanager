/** The honours on a club's page: titles, lost Finals and the year they carry. */
import { describe, expect, it } from 'vitest'
import { honoursOf } from './clubPages'
import type { SeasonArchive } from '@engine/story/records'
import type { ClubSeasonRow } from '@engine/story/clubStatus'

const leaders = { points: null, goals: null, wins: null }
const past = (year: number, champion: string, runnerUpName?: string): SeasonArchive => ({
  year, championTeamId: null, championName: champion, presidentsTeamName: null, userTeamRank: 0, leaders,
  ...(runnerUpName ? { runnerUpName } : {}),
})

describe('club honours', () => {
  it('counts the Finals a club lost, not only the ones it won', () => {
    const h = honoursOf('a', 'Alpha', [], [past(2002, 'Alpha', 'Beta'), past(2009, 'Beta', 'Alpha'), past(2011, 'Beta', 'Gamma')])
    expect(h.cups).toEqual([2002])
    expect(h.finals).toEqual([2009, 2002])
  })

  it('a title won in the save carries the spring, like the ones before it, and is counted once', () => {
    const row: ClubSeasonRow = { year: 2026, rank: 3, divRank: 1, points: 104, wins: 50, losses: 28, otl: 4, playoff: 'champion' }
    const played: SeasonArchive = { ...past(2026, 'Alpha'), championTeamId: 'a', userTeamRank: 12 }
    const h = honoursOf('a', 'Alpha', [row], [past(2008, 'Alpha'), played])
    expect(h.cups).toEqual([2027, 2008])
    expect(h.divisions).toEqual([2027])
  })
})
