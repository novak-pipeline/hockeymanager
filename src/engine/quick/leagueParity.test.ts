/** Season parity (QuickSimOptions.parity): the gap between two clubs shrinks, the scoring and the shots don't. */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { PlayerId, Team } from '@domain'
import { quickSimGame } from './quickSim'

const { players, teams, league } = generateLeague({ seed: 2029 })
const resolve = (id: PlayerId) => players.get(id)!
const skill = (t: Team): number => t.lines.forwards.flat().reduce((s, id) => s + resolve(id).composites.scoring, 0)
const ranked = league.teams.map((id) => teams.get(id)!).sort((a, b) => skill(b) - skill(a))
const best = ranked[0]!, worst = ranked.at(-1)!

function series(parity: number | undefined, n = 5000) {
  let gd = 0, goals = 0, shots = 0
  for (let i = 0; i < n; i++) {
    const [h, a] = i % 2 ? [best, worst] : [worst, best]
    const r = quickSimGame(h, a, resolve, { seed: 9000 + i, ...(parity !== undefined ? { parity } : {}) })
    gd += (r.homeGoals - r.awayGoals) * (i % 2 ? 1 : -1)
    goals += r.homeGoals + r.awayGoals
    for (const s of r.playerStats.values()) shots += s.shots
  }
  return { gd: gd / n, goals: goals / n, shots: shots / n }
}

describe('league parity', () => {
  // (0.3 was LEAGUE_PARITY until 2026-12-29, when watched and simulated games got one rule and it went to 0; the option is still tested at it)
  // (5000 games since 2026-12-24, the bounds unchanged: at 600 the gap is known to a tenth of a goal, as much as parity takes)
  it('takes some of the gap between the best and the worst club and leaves goals and shots alone', () => {
    const off = series(undefined), on = series(0.3)
    expect(off.gd).toBeGreaterThan(0.5)
    expect(on.gd).toBeGreaterThan(0.25)
    expect(on.gd).toBeLessThan(off.gd * 0.9)
    expect(Math.abs(on.goals - off.goals)).toBeLessThan(0.25)
    expect(Math.abs(on.shots - off.shots)).toBeLessThan(1.5)
  }, 240_000)
  it('is off unless asked for', () => {
    const a = quickSimGame(best, worst, resolve, { seed: 5 }), b = quickSimGame(best, worst, resolve, { seed: 5, parity: 0 })
    expect(b.stream).toEqual(a.stream)
  })
})
