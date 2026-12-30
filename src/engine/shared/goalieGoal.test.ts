/** A goalie's goal: as rare as the NHL's in both engines, a real goal on the sheet, and said truthfully. */
import { afterEach, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { quickSimGame } from '@engine/quick/quickSim'
import { goalieGoalNews } from '@engine/story/goalieGoalNews'
import { byLeadForIt, GOALIE_GOAL, handsForIt } from './goalieGoal'

const d = generateLeague({ seed: 11 }), ids = d.league.teams
const get = (id: PlayerId): Player => d.players.get(id)!
const team = (i: number) => d.teams.get(ids[i % ids.length]!)!
const was = { ...GOALIE_GOAL }
afterEach(() => { Object.assign(GOALIE_GOAL, was) })

describe('a goalie scores', () => {
  it('about once a season over the league in simulated games', () => {
    // at a hundred times the odds, so that a few thousand games settle it
    GOALIE_GOAL.quickShare = was.quickShare * 100
    const N = 6000
    let his = 0, into = 0
    for (let g = 0; g < N; g++) {
      const r = quickSimGame(team(g), team(g + 1 + (g % 31)), get, { seed: 9000 + g })
      for (const e of r.stream) if (e.type === 'goal' && e.strength === 'en') {
        into++
        if (get(e.scorer).position !== 'G') continue
        his++
        expect(e.assists).toEqual([])
        expect(r.playerStats.get(e.scorer)!.goals).toBeGreaterThan(0)
      }
      expect(r.stream.filter((e) => e.type === 'goal').length).toBeGreaterThanOrEqual(r.homeGoals + r.awayGoals - 1)
    }
    const aSeason = (his / N / 100) * 1312
    console.log(`into an empty net ${(into / N).toFixed(3)} a game; goalies ${aSeason.toFixed(2)} a season`)
    expect(aSeason).toBeGreaterThan(0.7)
    expect(aSeason).toBeLessThan(1.4)
  }, 300_000)

  it('leaves every other game as it was', () => {
    const play = (on: boolean) => { GOALIE_GOAL.on = on; return JSON.stringify([...Array(12)].map((_, g) => quickSimGame(team(g), team(g + 5), get, { seed: 77 + g }).stream)) }
    expect(play(true)).toBe(play(false))
  })

  it('a watched goalie can shoot it the length of the ice, in or wide', () => {
    Object.assign(GOALIE_GOAL, { tries: 99, goesIn: 1, byLead: [0, 1, 1, 1] })
    let goal: unknown
    for (let g = 0; g < 60 && !goal; g++) {
      const r = agentSimGame(team(g), team(g + 7), get, { seed: 4000 + g })
      const e = r.stream.find((x) => x.type === 'goal' && get(x.scorer).position === 'G')
      if (e?.type !== 'goal') continue
      goal = e
      expect(e.strength).toBe('en')
      expect(Math.abs(e.pos.x)).toBeGreaterThan(0.7)
      expect(r.playerStats.get(e.scorer)!.goals).toBe(1)
      const shot = [...r.stream].reverse().find((x) => x.type === 'shot' && x.t <= e.t && x.shooter === e.scorer)
      expect(shot).toBeTruthy()
      console.log(`game ${g} period ${e.period} ${Math.round(e.t)}s`)
    }
    expect(goal).toBeTruthy()
  }, 600_000)

  it('nobody tries with the lead gone, and good hands try more', () => {
    expect(byLeadForIt(0)).toBe(0)
    expect(byLeadForIt(1)).toBeLessThan(byLeadForIt(2))
    expect(handsForIt(75)).toBeGreaterThan(handsForIt(40))
  })

  it('is told as it was', () => {
    const f = { name: 'Al Moss', club: 'Boston Harbour', opp: 'Utah Peaks', us: 5, them: 3, leftS: 71, side: 'mine' as const, key: 4 }
    for (let key = 0; key < 6; key++) for (const side of ['mine', 'against', 'league'] as const) {
      const n = goalieGoalNews({ ...f, side, key })
      expect(n.body).toContain('1:11')
      expect(n.body).toContain('5-3')
      expect(n.headline + n.body).not.toMatch(/undefined|\{|the the/)
    }
    expect(goalieGoalNews({ ...f, last: { name: 'Bo Reid', club: 'Utah Peaks', date: 'January 3, 2030', same: false } }).body).toContain('Bo Reid of the Utah Peaks')
  })
})
