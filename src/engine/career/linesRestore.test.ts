/**
 * Playtest 2026-12-14 #5: in 'fill gaps' mode the GM's lines drifted after
 * injuries (a top-line centre on the fourth line, a depth defenceman on the
 * top pair) and nothing put them back. A man the injuries moved returns to
 * the slot the GM gave him the day he is healthy.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { Career } from './career'

/* eslint-disable @typescript-eslint/no-explicit-any */
describe('fill-gaps lines come back to the GM board', () => {
  it('a top-line centre hurt for a game is back on the top line when he is healthy', () => {
    const data = generateLeague({ seed: 3303 })
    const career = new Career(data, 3303, data.league.teams[0]!)
    const c = career as any
    career.setLineManagementMode('fillGaps')
    const t = c.userTeam
    const lines = t.lines
    const toStr = (l: any): any => ({
      forwards: l.forwards.map((x: any) => x.map(String)), defensePairs: l.defensePairs.map((x: any) => x.map(String)),
      goalies: l.goalies.map(String), powerPlayUnits: l.powerPlayUnits.map((x: any) => x.map(String)), penaltyKillUnits: l.penaltyKillUnits.map((x: any) => x.map(String)),
    })
    career.setLines(toStr(lines))
    const star = t.lines.forwards[0][1]
    const p = c.data.players.get(star)
    p.injuryStatus = { kind: 'upperBody', gamesRemaining: 1, description: 'upper-body', totalGames: 1 }
    // Run days until he has missed his game and is healthy again.
    for (let i = 0; i < 12 && (p.injuryStatus !== null || t.lines.forwards[0][1] !== star); i++) career.advance(1)
    expect(p.injuryStatus).toBeNull()
    expect(t.lines.forwards[0][1]).toBe(star)
  }, 120_000)
})
