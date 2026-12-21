/**
 * The nightly playoff mail for a GM whose club is out (playoffNight.ts).
 */
import { describe, expect, it } from 'vitest'
import { playoffNight, scoreLine, seriesLine, type PlayoffNightGame } from './playoffNight'

const g = (over: Partial<PlayoffNightGame>): PlayoffNightGame => ({
  home: 'Boston', away: 'Toronto', homeGoals: 3, awayGoals: 2, overtime: false, homeWins: 2, awayWins: 1, toWin: 4, ...over,
})

describe('one night of the playoffs', () => {
  it('the score names the winner first, and overtime when it took it', () => {
    expect(scoreLine(g({}))).toBe('Boston 3, Toronto 2')
    expect(scoreLine(g({ homeGoals: 1, awayGoals: 2, overtime: true }))).toBe('Toronto 2, Boston 1 in overtime')
  })

  it('where the series stands', () => {
    // Told several ways, each true to what tonight did to the series.
    expect(seriesLine(g({}))).toMatch(/^Boston (lead the series|go up|take a|are|move to) 2-1/)
    expect(seriesLine(g({ homeWins: 2, awayWins: 2 }))).toMatch(/2-2$/)
    expect(seriesLine(g({ homeWins: 2, awayWins: 2 }))).not.toMatch(/Toronto (even|draw)/)
    // Toronto won tonight but still trail: never "Toronto go up".
    expect(seriesLine(g({ homeGoals: 1, awayGoals: 3, homeWins: 3, awayWins: 1 }))).toMatch(/Boston still lead|Toronto (cut|pull)|Boston's lead/)
    // Over a few series states the line is not one sentence.
    const forms = new Set(['Boston', 'Dallas', 'Vegas', 'Ottawa', 'Calgary', 'Seattle'].map((h) => seriesLine(g({ home: h })).replace(h, 'X')))
    expect(forms.size).toBeGreaterThan(1)
    expect(seriesLine(g({ homeWins: 2, awayWins: 4 }))).toBe('Toronto win the series in six')
    expect(seriesLine(g({ homeWins: 4, awayWins: 0 }))).toBe('Boston sweep the series')
    expect(seriesLine(g({ homeWins: 4, awayWins: 3 }))).toBe('Boston win the series in seven')
  })

  it('the headline is the biggest thing that happened', () => {
    expect(playoffNight({ round: 'First Round', games: [] })).toBeNull()
    expect(playoffNight({ round: 'First Round', games: [g({})] })!.headline).toBe('First Round: Boston 3, Toronto 2')
    expect(playoffNight({ round: 'First Round', games: [g({}), g({ home: 'Dallas', away: 'Colorado' })] })!.headline).toBe('First Round: two games last night')
    expect(playoffNight({ round: 'First Round', games: [g({ homeWins: 4, awayWins: 2 }), g({ home: 'Dallas', away: 'Colorado' })] })!.headline)
      .toBe('First Round: Boston put out Toronto')
    const two = playoffNight({ round: 'First Round', games: [g({ homeWins: 4, awayWins: 2 }), g({ home: 'Dallas', away: 'Colorado', homeWins: 1, awayWins: 4 })] })!
    expect(two.headline).toBe('First Round: Boston and Colorado go through')
    expect(two.body.split('\n')).toHaveLength(2)
    expect(two.body).toContain('Boston 3, Toronto 2. Boston win the series in six.')
  })
})
