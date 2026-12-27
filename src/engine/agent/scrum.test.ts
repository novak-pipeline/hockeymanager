import { describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { judgeScrums } from '@engine/analysis/scrums'
import { agentSimGame } from './agentSim'
import { SCRUM, planScrum, scrumCmds } from './scrum'

const at = (x: number, y: number, vx = 0, vy = 0) => ({ x, y, vx, vy, radius: 1.35 })

describe('post-whistle scrums', () => {
  it('pairs the nearest opponents, two pairs at most, an odd man in on a lone pair', () => {
    const a = [at(82, 6), at(84, -8)]
    const d = [at(84, 8), at(82, -6), at(80, 0)]
    const two = planScrum(a, d, 0, 2)
    expect(two.knots.map((k) => [k.one, ...k.others])).toEqual(expect.arrayContaining([[a[0], d[0]], [a[1], d[1]]]))
    expect(two.men.has(d[2]!)).toBe(false)
    const three = planScrum([a[0]!], [d[0]!, d[2]!], 0, 2)
    expect(three.men.size).toBe(3)
    expect(three.knots[0]!.one).toBe(a[0])
  })

  it("puts every man within arm's length of his own, clear of the cage", () => {
    for (const [x, y] of [[88, 1], [93, 3], [80, -4], [70, 12]] as const) {
      const a = at(x, y)
      const c = scrumCmds(planScrum([a], [at(x - 3, y + 2), at(x - 2, y - 4)], 10, 2), 11)
      const mine = c.get(a)!
      expect(c.size).toBeGreaterThanOrEqual(2)
      for (const [q, cmd] of c) {
        expect(Math.abs(cmd.tx) > 88 && Math.abs(cmd.ty) < 4).toBe(false)
        // (from beside or behind the cage the target is its corner first)
        if (q !== a && x < 85) expect(Math.abs(Math.hypot(mine.tx - cmd.tx, mine.ty - cmd.ty) - SCRUM.gapFt)).toBeLessThan(0.5)
      }
    }
  })

  it('in a game the men stay together, on the ice, until it breaks up', () => {
    const data = generateLeague({ seed: 99 })
    const res = (id: PlayerId): Player => data.players.get(id)!
    const t = data.league.teams
    // (twelve games, no picking: four gave ~130 men-frames, where one pair caught on either side of the cage moved the share by 0.1)
    const all = Array.from({ length: 12 }, (_, i) => i).flatMap((i) => judgeScrums(agentSimGame(data.teams.get(t[i]!)!, data.teams.get(t[i + 1]!)!, res, { seed: 5000 + i }).stream))
    const men = all.flatMap((s) => s.men)
    expect(all.length).toBeGreaterThan(5)
    expect(men.filter((m) => m.gone).length).toBe(0)
    const gaps = men.flatMap((m) => m.settled)
    expect(gaps.filter((g) => g >= 2 && g <= 4.05).length / gaps.length).toBeGreaterThan(0.85)
    const path = men.map((m) => m.settledPath).sort((p, q) => p - q)
    expect(path[path.length >> 1]!).toBeLessThan(5)
  }, 900000)
})
