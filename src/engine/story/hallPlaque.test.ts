/** The plaque says what the record says, and the older saves' placeholder Hall is put right. */
import { describe, expect, it } from 'vitest'
import { buildBookPlaque, buildPlaque, type PlaqueFacts } from './hallPlaque'
import { clubSpells, sumSeasons, type CareerSeason } from './careerRecord'
import { healPlaceholderHall } from './hall'
import { emptyRecords } from './records'

const row = (year: number, club: string, goals: number, assists: number): CareerSeason => ({
  year, top: true, source: 'save', club, gamesPlayed: 80, goals, assists, points: goals + assists, plusMinus: 0, penaltyMinutes: 0,
  wins: 0, losses: 0, shutouts: 0, saves: 0, shotsAgainst: 0, goalsAgainst: 0,
})

describe('the plaque', () => {
  const rows = Array.from({ length: 15 }, (_, i) => row(2010 + i, i < 10 ? 'Harbor Gulls' : 'Mill City Saws', 35, 45 + i))
  const facts = (over: Partial<PlaqueFacts> = {}): PlaqueFacts => ({
    id: 'p1', position: 'C', rows, totals: sumSeasons(rows), clubs: clubSpells(rows, () => undefined),
    honours: [{ award: 'Scoring Title', year: 2024 }], mvps: 0, cups: 1, cupYears: [2019], recordsHeld: [], yearsOnBallot: 0, classYear: 2030, ...over,
  })
  it('adds up, names the clubs in order and says why', () => {
    const p = buildPlaque(facts())!
    const t = sumSeasons(rows)
    expect(p.numbers.find((x) => x.label === 'P')!.value).toBe(t.points.toLocaleString('en-US'))
    expect(p.clubs.map((c) => c.club)).toEqual(['Harbor Gulls', 'Mill City Saws'])
    expect(p.why).toContain(t.points.toLocaleString('en-US'))
    expect(p.honours).toEqual(['Cup (2019)', 'Scoring Title (2024)'])
    expect(p.best).toContain('2024')
    expect(p.why).not.toMatch(/\{|undefined/)
  })
  it('tells a man from before the save out of the club books, and nothing more', () => {
    const p = buildBookPlaque([
      { club: 'Harbor Gulls', type: 'Most career points', year: 1900, value: 1641, player: 'X' },
      { club: 'Harbor Gulls', type: 'Most career games', year: 1900, value: 1378, player: 'X' },
      { club: 'Harbor Gulls', type: 'Most goals in a season', year: 1981, value: 92, player: 'X' },
    ])!
    expect(p.why).toBe('When this save began he held the Harbor Gulls career records for points (1,641) and games (1,378).')
    expect(p.numbers).toEqual([{ label: 'GP', value: '1,378' }, { label: 'P', value: '1,641' }])
    expect(p.honours).toEqual(['Harbor Gulls: 92 goals in 1981-82, a club record'])
    expect(buildBookPlaque([])).toBeNull()
  })
  it('has no page for a man with no seasons', () => {
    expect(buildPlaque(facts({ rows: [] }))).toBeNull()
  })
})

describe('the placeholder Hall of an older save', () => {
  it('lets go of the men the save knows and stops dating the others to 1904', () => {
    const s = emptyRecords()
    const legend = (playerId: string, name: string) => ({ playerId, name, retiredYear: 1900, careerGoals: 0, careerPoints: 900, careerGames: 0, hallOfFame: true })
    s.retiredLegends = [legend('hist-legend-a', 'Still Playing'), legend('hist-legend-b', 'Long Gone')]
    s.hall = {
      members: [
        { id: 'hist-legend-a', name: 'Still Playing', category: 'player', classYear: 1904, line: '0 GP, 0 G, 900 PTS' },
        { id: 'hist-legend-b', name: 'Long Gone', category: 'player', classYear: 1904, line: '0 GP, 0 G, 900 PTS' },
      ],
      classes: [], builders: [],
    }
    healPlaceholderHall(s, new Set(['Still Playing']))
    healPlaceholderHall(s, new Set(['Still Playing']))
    expect(s.hall.members.map((m) => [m.name, m.classYear, m.line])).toEqual([['Long Gone', 0, '900 points for one club']])
    expect(s.retiredLegends.map((l) => l.name)).toEqual(['Long Gone'])
  })
})
