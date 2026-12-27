import { describe, expect, it } from 'vitest'
import type { PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { quickSimGame } from './quickSim'

describe('overtime ends at the first goal', () => {
  it('no overtime game is ever won by two', () => {
    const data = generateLeague({ seed: 33 })
    const resolve = (id: PlayerId): NonNullable<ReturnType<typeof data.players.get>> => data.players.get(id)!
    let overtime = 0
    const wrong: string[] = []
    data.league.schedule.slice(0, 1200).forEach((g, i) => {
      const res = quickSimGame(data.teams.get(g.homeTeamId)!, data.teams.get(g.awayTeamId)!, resolve, { seed: 3300 + i })
      if (res.decidedBy !== 'overtime') return
      overtime++
      const margin = Math.abs(res.homeGoals - res.awayGoals)
      // And the winner is the last thing on the sheet: nobody scores or sits after it.
      const goals = res.stream.filter((e) => e.type === 'goal' && e.period > 3)
      if (margin !== 1 || goals.length !== 1) wrong.push(`game ${i}: ${res.homeGoals}-${res.awayGoals}`)
    })
    expect(overtime).toBeGreaterThan(60)
    expect(wrong).toEqual([])
  }, 300_000)
})
