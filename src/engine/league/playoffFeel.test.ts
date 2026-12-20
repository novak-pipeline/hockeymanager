/**
 * Playoff feel (docs/PLAYOFFS.md §3): the inputs a playoff game adds on top of
 * the rules flag. The goalie run is mean-neutral (league scoring unchanged),
 * the watched game's intensity edge grows with the stakes, and the quick sim's
 * playoff branch leaves the regular season byte-for-byte alone.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { goalieRunFactor } from '@engine/shared/goalieNight'
import { quickSimGame } from '@engine/quick/quickSim'
import { playoffIntensityBump, playoffSimOptions, seriesStakes, springSeed } from './playoffFeel'

describe('playoff feel', () => {
  it('reads the stakes from the series score', () => {
    expect(seriesStakes({ homeWins: 0, awayWins: 0, toWin: 4 })).toEqual({ elimination: false, game7: false })
    expect(seriesStakes({ homeWins: 3, awayWins: 1, toWin: 4 })).toEqual({ elimination: true, game7: false })
    expect(seriesStakes({ homeWins: 3, awayWins: 3, toWin: 4 })).toEqual({ elimination: true, game7: true })
  })

  it('the watched game gets louder with the stakes; the quick sim keeps the rivalry heat', () => {
    const g1 = playoffIntensityBump({ gameNumber: 1, homeWins: 0, awayWins: 0, toWin: 4, round: 1, rivalryIntensity: 0 })
    const g7 = playoffIntensityBump({ gameNumber: 7, homeWins: 3, awayWins: 3, toWin: 4, round: 4, rivalryIntensity: 0 })
    expect(g1).toBeCloseTo(0.1)
    expect(g7).toBeGreaterThan(g1)
    expect(g7).toBeLessThanOrEqual(0.35)
    const base = { gameNumber: 7, homeWins: 3, awayWins: 3, toWin: 4, round: 2, rivalryIntensity: 0.4, springSeed: 1 }
    expect(playoffSimOptions({ ...base, watched: false }).intensity).toBe(0.4)
    expect(playoffSimOptions({ ...base, watched: true }).intensity).toBeGreaterThan(0.4)
  })

  it('a goalie run is the same all spring, differs by spring, and averages 1', () => {
    expect(goalieRunFactor(7, 'g1')).toBe(goalieRunFactor(7, 'g1'))
    const ids = Array.from({ length: 2000 }, (_, i) => `g${i}`)
    const vals = ids.map((id) => goalieRunFactor(springSeed(99, 2026), id))
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length
    expect(mean).toBeGreaterThan(0.995)
    expect(mean).toBeLessThan(1.005)
    expect(Math.min(...vals)).toBeGreaterThanOrEqual(0.88)
    expect(Math.max(...vals)).toBeLessThanOrEqual(1.12)
    expect(vals.some((v, i) => v !== goalieRunFactor(springSeed(99, 2027), ids[i]!))).toBe(true)
  })

  it('the quick sim ignores a goalie run outside the playoffs', () => {
    const data = generateLeague({ seed: 41 })
    const resolve = (id: PlayerId): Player => data.players.get(id)!
    const [a, b] = data.league.teams
    const home = data.teams.get(a!)!
    const away = data.teams.get(b!)!
    const plain = quickSimGame(home, away, resolve, { seed: 1234 })
    const withRun = quickSimGame(home, away, resolve, { seed: 1234, goalieRun: () => 0.5 })
    expect(withRun.homeGoals).toBe(plain.homeGoals)
    expect(withRun.awayGoals).toBe(plain.awayGoals)
    expect(withRun.stream.length).toBe(plain.stream.length)
  })
})
