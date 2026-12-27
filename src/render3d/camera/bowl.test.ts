import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { BOWL_SHOT, Director, GOAL_SHOTS } from './director'
import { BOWL, bowlPose, bowlX } from './directorCams'
import { projectNdc } from './project'

describe('after a home goal: up into the crowd', () => {
  it('the far stand fills the picture from the glass up, with the ice along the bottom, at either end', () => {
    for (const end of [1, -1] as const) {
      const p = bowlPose(end)
      const rows = projectNdc(p, 16 / 9, end * 62, 22, 62)
      expect(rows.front && Math.abs(rows.x) < 0.6 && Math.abs(rows.y) < 0.6).toBe(true)
      const ice = projectNdc(p, 16 / 9, end * 45, 0, 10)
      expect(ice.front && ice.y > -1 && ice.y < -0.2).toBe(true)
    }
  })

  it('steps along the ice from a man at the lens', () => {
    expect(bowlX(1, [[]])).toBe(0)
    const x = bowlX(1, [[{ x: 6, z: -22 }]])
    expect(x).not.toBe(0)
    expect(BOWL.XS).toContain(x)
  })

  it('home goals only, once the scorer has been seen, over before the show fades, and the same in every plan of the game', () => {
    let seen = 0
    for (const seed of [3, 11]) {
      const data = generateLeague({ seed })
      const g = agentSimGame(data.teams.get(data.league.teams[0]!)!, data.teams.get(data.league.teams[1]!)!, (id: PlayerId): Player => data.players.get(id)!, { seed: seed * 7 }).stream
      const d = new Director(g, 'normal')
      const shots = d.shots.filter((s) => s.view.cam === 'bowl')
      const goals = (d as unknown as { game: { goals: { t: number; side: string }[] } }).game.goals
      for (const s of shots) {
        const goal = goals.find((q) => Math.abs(q.t + BOWL_SHOT.from - s.from) < 0.01)
        expect(goal?.side).toBe('home')
        // (his name card is about whoever the picture is of: it blinked off for these two seconds)
        expect((s.view as { who?: string }).who).toBe((goal as unknown as { scorer: string }).scorer)
        expect(s.from - goal!.t).toBeGreaterThan(3)
        // (goalShow.ts: full to 5.7 s; and straight into the next shot, no blink of the wide camera)
        expect(s.to - goal!.t).toBeLessThan(GOAL_SHOTS.first + 1e-6)
        seen++
      }
      expect(new Director(g, 'normal').shots).toEqual(d.shots)
    }
    expect(seen).toBeGreaterThan(1)
  }, 90_000)
})
