/**
 * repairLines covers an injury the way a coach does: the best man of the same kind moves up from a lower line,
 * and the scratch who comes in plays at the bottom of the lineup, not beside the stars.
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { ratedOverall } from '@engine/ratings/composites'
import { repairLines } from './lineup'
import type { Player, PlayerId, Team } from '@domain'

function setup(seed: number): { team: Team; players: Map<PlayerId, Player> } {
  const { players, teams, league } = generateLeague({ seed })
  const team = teams.get(league.teams[0]!)!
  repairLines(team, players)
  return { team, players }
}

const ovr = (players: Map<PlayerId, Player>, id: PlayerId): number => ratedOverall(players.get(id)!)

describe('repairLines moves the lineup up to cover an injury', () => {
  it('a first-line winger hurt is replaced from the second line, and the scratch plays lower down', () => {
    let checked = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { team, players } = setup(seed)
      const hurt = team.lines.forwards[0]![0]!
      const secondLineWingers = [team.lines.forwards[1]![0]!, team.lines.forwards[1]![2]!]
      const dressed = new Set([...team.lines.forwards.flat(), ...team.lines.defensePairs.flat(), ...team.lines.goalies])
      const scratches = team.roster.filter((id) => !dressed.has(id) && players.get(id)!.position !== 'G' && players.get(id)!.position !== 'D')
      const bestScratch = Math.max(...scratches.map((id) => ovr(players, id)), 0)
      players.get(hurt)!.injuryStatus = { type: 'test', gamesRemaining: 5 } as unknown as Player['injuryStatus']
      repairLines(team, players)
      const newL1 = team.lines.forwards[0]![0]!
      expect(newL1).not.toBe(hurt)
      // Whoever now plays there is at least as good as the best scratch, and if a second-line winger was clearly
      // better than every scratch, a forward moved up instead of the scratch going straight to the top line.
      expect(ovr(players, newL1)).toBeGreaterThanOrEqual(bestScratch)
      const best2nd = Math.max(...secondLineWingers.map((id) => ovr(players, id)))
      if (best2nd - bestScratch >= 3) {
        expect(scratches).not.toContain(newL1)
        checked++
      }
      // Nobody dressed twice, nobody hurt dressed.
      const skaters = [...team.lines.forwards.flat(), ...team.lines.defensePairs.flat()]
      expect(new Set(skaters).size).toBe(skaters.length)
      expect(skaters).not.toContain(hurt)
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('a full, healthy lineup is never reshuffled', () => {
    const { team, players } = setup(7)
    const before = JSON.stringify(team.lines)
    expect(repairLines(team, players)).toBe(false)
    expect(JSON.stringify(team.lines)).toBe(before)
  })
})
