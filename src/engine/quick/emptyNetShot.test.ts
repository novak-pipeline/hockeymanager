/**
 * Every goal is a shot. The late empty-net phase of the quick sim used to
 * credit the empty-net goal (and the rare late tying goal) to a scorer without
 * crediting him a shot or putting a shot in the stream, so the stats table
 * could show a forward with 1 G on 0 S, box-score shots came up short of the
 * goals that went in, and the tying goal gave the goalie a shot against that
 * no skater had taken (bug hunt 2026-12-13).
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { quickSimGame } from './quickSim'

describe('quick sim: every goal is credited as a shot', () => {
  it('no scorer has more goals than shots, and every goal follows a shot by the scorer', () => {
    const data = generateLeague({ seed: 5150 })
    const [a, b] = data.league.teams
    const resolve = (id: PlayerId): Player => data.players.get(id)!
    let enGoals = 0
    for (let seed = 1; seed <= 400; seed++) {
      const res = quickSimGame(data.teams.get(a!)!, data.teams.get(b!)!, resolve, { seed, leagueAvg: 70 })
      for (const [, s] of res.playerStats) expect(s.goals).toBeLessThanOrEqual(s.shots)
      const shotsBy = new Map<string, number>()
      for (const ev of res.stream) {
        if (ev.type === 'shot') shotsBy.set(ev.shooter as string, (shotsBy.get(ev.shooter as string) ?? 0) + 1)
        if (ev.type === 'goal') {
          if (ev.strength === 'en') enGoals++
          expect(shotsBy.get(ev.scorer as string) ?? 0).toBeGreaterThan(0)
          shotsBy.set(ev.scorer as string, (shotsBy.get(ev.scorer as string) ?? 0) - 1)
        }
      }
    }
    expect(enGoals).toBeGreaterThan(0) // the empty-net path was exercised
  })
})
