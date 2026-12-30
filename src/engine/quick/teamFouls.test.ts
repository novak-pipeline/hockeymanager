/** A rough style costs penalties in a simmed game too (quickSim.ts TEAM_FOULS), and an even club's rate is untouched. */
import { describe, expect, it } from 'vitest'
import type { PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { quickSimGame, TEAM_FOULS } from './quickSim'

const minors = (aggressiveness: number, games = 500): number => {
  const d = generateLeague({ seed: 99 }), h = d.teams.get(d.league.teams[0]!)!, a = d.teams.get(d.league.teams[1]!)!
  h.tactics = { ...h.tactics, aggressiveness }
  let n = 0
  for (let g = 0; g < games; g++) {
    for (const e of quickSimGame(h, a, (id: PlayerId) => d.players.get(id)!, { seed: 900 + g }).stream) if (e.type === 'penalty' && e.minutes === 2 && h.roster.includes(e.player)) n++
  }
  return n / games
}

describe('team fouls', () => {
  it('a club at a hard forecheck\'s aggression takes clearly more minors, a passive one fewer', () => {
    const even = minors(0.5), hard = minors(0.86), soft = minors(0.38)
    expect(hard / even).toBeGreaterThan(1.12)
    expect(hard / even).toBeLessThan(1.5)
    expect(soft).toBeLessThan(even)
  })
  it('an even club plays the same game with the rule on or off', () => {
    const on = minors(0.5, 40)
    TEAM_FOULS.on = false
    const off = minors(0.5, 40)
    TEAM_FOULS.on = true
    expect(on).toBe(off)
  })
})
