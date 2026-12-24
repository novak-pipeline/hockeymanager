import { describe, expect, it } from 'vitest'
import type { PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { quickSimGame } from '@engine/quick/quickSim'
import { Legs } from './legs'

describe('a night on the bench: nobody plays every shift', () => {
  const noD = (): boolean => false

  it('leaves a rested unit alone and holds back one that carries too much', () => {
    const legs = new Legs()
    expect(legs.weigh([0.5, 0.5], [['a'], ['b']], noD)).toEqual([0.5, 0.5])
    for (let i = 0; i < 40; i++) legs.skated([i % 2 === 0 ? 'a' : 'c'], 30)
    const [tired, rested] = legs.weigh([0.5, 0.5], [['a'], ['b']], noD)
    expect(tired!).toBeLessThan(rested! * 0.5)
    expect(tired!).toBeGreaterThan(0)
  })

  it('a unit is as tired as its busiest man, and a defenceman may carry more', () => {
    const legs = new Legs()
    for (let i = 0; i < 100; i++) legs.skated(i % 5 < 2 ? ['a'] : ['x'], 30)
    expect(legs.fresh(['b', 'a'], noD)).toBeLessThan(1)
    expect(legs.fresh(['b', 'a'], () => true)).toBe(1)
  })
})

describe('ice time over a season of quick games', () => {
  it('the busiest forward averages like a real star, and the fourth line still plays', () => {
    const data = generateLeague({ seed: 7 })
    const resolve = (id: PlayerId): NonNullable<ReturnType<typeof data.players.get>> => data.players.get(id)!
    const toi = new Map<string, { gp: number; s: number }>()
    data.league.schedule.slice(0, 640).forEach((g, i) => {
      const res = quickSimGame(data.teams.get(g.homeTeamId)!, data.teams.get(g.awayTeamId)!, resolve, { seed: 700 + i })
      for (const [id, st] of res.playerStats) {
        if (st.toi <= 0) continue
        const t = toi.get(id as string) ?? { gp: 0, s: 0 }
        t.gp++; t.s += st.toi
        toi.set(id as string, t)
      }
    })
    const per = (id: string): number => { const t = toi.get(id); return t ? t.s / t.gp / 60 : 0 }
    const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length
    const fwds = [...toi.keys()].filter((id) => !['G', 'D'].includes(resolve(id as PlayerId).position)).map(per)
    // Real: the busiest forward in the league averages about 23 minutes. It was 28 here.
    expect(Math.max(...fwds)).toBeLessThan(24.5)
    const line = (n: number): number => mean([...data.teams.values()].filter((t) => t.lines.forwards.length === 4 && toi.has(t.roster[0] as string)).flatMap((t) => t.lines.forwards[n]!.map((id) => per(id as string))))
    expect(line(0)).toBeGreaterThan(17.5)
    expect(line(0)).toBeLessThan(21.5)
    expect(line(3)).toBeGreaterThan(8)
  }, 300_000)
})
