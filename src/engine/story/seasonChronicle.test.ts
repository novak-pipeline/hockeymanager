import { describe, expect, it } from 'vitest'
import { buildSeasonStory, type FactGame, type SeasonFacts } from './seasonChronicle'
import type { ChronicleEvent } from './chronicle'

const names = {
  teamName: (id: string) => ({ FLA: 'Florida Panthers', BOS: 'Boston Bruins', TOR: 'Toronto Maple Leafs' } as Record<string, string>)[id] ?? id,
  teamAbbr: (id: string) => id,
  playerName: (id: string) => ({ p1: 'Sam Reinhart', p2: 'Kid Rookie', p3: 'Dan Jones' } as Record<string, string>)[id] ?? null,
}
// Day 1 = Oct 1, one game a day.
const dateOf = (day: number): string => {
  const d = new Date(Date.UTC(2026, 9, 1 + day - 1))
  return d.toISOString().slice(0, 10)
}
function game(day: number, gf: number, ga: number, extra?: 'ot' | 'so'): FactGame {
  return { day, date: dateOf(day), oppId: day % 2 ? 'BOS' : 'TOR', home: true, gf, ga, ...(extra ? { extra } : {}) }
}
function ev(id: string, day: number, kind: ChronicleEvent['kind'], over: Partial<ChronicleEvent> = {}): ChronicleEvent {
  return { id, year: 2026, day, kind, teamIds: ['FLA'], playerIds: [], headline: '', userInvolved: true, ...over }
}

describe('buildSeasonStory', () => {
  // 1-0 opener, five straight wins (days 2-6), four straight losses (7-10), a 7-1 rout on day 11.
  const games = [game(1, 3, 2, 'ot'), game(2, 4, 1), game(3, 2, 1), game(4, 5, 3), game(5, 3, 0), game(6, 2, 1),
    game(7, 1, 3), game(8, 0, 2), game(9, 2, 3, 'ot'), game(10, 1, 4), game(11, 7, 1)]
  const facts: SeasonFacts = {
    year: 2026, teamId: 'FLA', games,
    leaders: [{ playerId: 'p1', name: 'Sam Reinhart', position: 'C', gp: 82, goals: 41, assists: 45, wins: 0 },
      { playerId: 'g1', name: 'Sergei Bobrovsky', position: 'G', gp: 55, goals: 0, assists: 1, wins: 33 }],
    debuts: [{ playerId: 'p2', name: 'Kid Rookie', position: 'D', gp: 40, goals: 2, assists: 9, wins: 0 }],
    rank: 4, teams: 32, points: 104, wins: 49, losses: 27, otl: 6, playoff: 'round2',
  }
  const events: ChronicleEvent[] = [
    ev('t1', 5, 'trade', { teamIds: ['BOS', 'FLA'], headline: 'x', details: { assetsOut: [{ kind: 'player', playerId: 'p3', label: 'D Dan Jones' }], assetsIn: [{ kind: 'pick', pickRef: '2027-R2-FLA', label: '2027 R2 (FLA)' }] } }),
    ev('m1', 8, 'milestone', { headline: 'Sam Reinhart scores his 300th career goal', playerIds: ['p1'] }),
    ev('s1', 200, 'playoffSeries', { teamIds: ['FLA', 'TOR'], headline: 'FLA defeat TOR 4–2', details: { result: 'FLA 4–2 TOR' } }),
    ev('s2', 210, 'playoffSeries', { teamIds: ['BOS', 'FLA'], headline: 'BOS defeat FLA 4–3', details: { result: 'BOS 4–3 FLA' } }),
    ev('o1', 9, 'milestone', { teamIds: ['TOR'], userInvolved: false, headline: 'not ours' }),
  ]
  const story = buildSeasonStory({ facts, events, names, dateOf, live: false, lastRegularDay: 100 })
  const texts = story.beats.map((b) => `${b.when}: ${b.text}`)

  it('tells the season in order, every line from the facts', () => {
    expect(story.label).toBe('2026–27')
    expect(story.headline).toBe('104 points, out in the second round')
    expect(story.summary).toBe('The Florida Panthers finished 4th of 32 at 49-27-6 and out in the second round. Sam Reinhart led the club with 86 points (41 goals). Sergei Bobrovsky won 33 of his 55 games in goal.')
    expect(texts[0]).toBe('Oct 1: Opened with a 3-2 overtime win over the Boston Bruins.')
    expect(texts).toContain('Oct 6: Won six straight, Oct 1 to Oct 6.')
    expect(texts).toContain('Oct 10: Went four games without a win, Oct 7 to Oct 10.')
    expect(texts).toContain('Oct 11: Beat the Boston Bruins 7-1, the biggest win of the season.')
    expect(texts).toContain("Oct 5: Sent FLA's 2027 second-round pick to the Boston Bruins for Dan Jones.")
    expect(texts).toContain('Oct 8: Sam Reinhart scored his 300th career goal.')
    expect(texts).toContain('Playoffs: Beat the Toronto Maple Leafs in six.')
    expect(texts).toContain('Playoffs: Lost to the Boston Bruins in seven.')
    expect(texts).toContain('Season: First NHL seasons: Kid Rookie (11 points in 40 games).')
    expect(texts[texts.length - 1]).toBe('Final: Finished 4th in the league with 104 points (49-27-6).')
    expect(texts.join(' ')).not.toContain('not ours')
    const orders = story.beats.map((b) => b.order)
    expect([...orders].sort((a, b) => a - b)).toEqual(orders)
    expect(texts.join(' ')).not.toMatch(/undefined|NaN|\{/)
  })

  it('reads as "so far" while the season is live', () => {
    const live = buildSeasonStory({ facts: (({ rank: _r, playoff: _p, ...rest }) => rest)(facts), events: [], names, dateOf, live: true, lastRegularDay: 100 })
    expect(live.headline).toBe('7-3-1 so far')
    expect(live.summary.startsWith('The Florida Panthers are 7-3-1 through 11 games.')).toBe(true)
    expect(live.beats.some((b) => b.kind === 'finish')).toBe(false)
  })
})

describe('the season page reads in the past', () => {
  it('puts the first news verb of a line in the past, and leaves the rest alone', async () => {
    const { pastTense } = await import('./seasonChronicle')
    expect(pastTense('Simas Ignatavicius scores his first career goal vs OTT')).toBe('Simas Ignatavicius scored his first career goal vs OTT')
    expect(pastTense('Tyler Toffoli retires (FLA)')).toBe('Tyler Toffoli retired (FLA)')
    expect(pastTense('Panthers fire head coach Paul Maurice; Andrew Brunette takes over')).toBe('Panthers fired head coach Paul Maurice; Andrew Brunette takes over')
    expect(pastTense('Went eight games without a win')).toBe('Went eight games without a win')
  })
})
