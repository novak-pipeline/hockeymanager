/** A goalie's goal: as rare as the NHL's in both engines, a real goal on the sheet, and said truthfully. */
import { afterEach, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { playAbsT, type Player, type PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { quickSimGame } from '@engine/quick/quickSim'
import { goalieGoalNews } from '@engine/story/goalieGoalNews'
import { GOALIE_HOOK } from './goalieHook'
import { byLeadForIt, GOALIE_GOAL, handsForIt } from './goalieGoal'

const d = generateLeague({ seed: 11 }), ids = d.league.teams
const get = (id: PlayerId): Player => d.players.get(id)!
const team = (i: number) => d.teams.get(ids[i % ids.length]!)!
const was = { ...GOALIE_GOAL }, hook = { ...GOALIE_HOOK }
afterEach(() => { Object.assign(GOALIE_GOAL, was); Object.assign(GOALIE_HOOK, hook) })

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
      expect(r.playerStats.get(e.scorer)!.goals).toBe(r.stream.filter((x) => x.type === 'goal' && x.scorer === e.scorer).length)
      const shot = [...r.stream].reverse().find((x) => x.type === 'shot' && x.t <= e.t && x.shooter === e.scorer)
      expect(shot).toBeTruthy()
      console.log(`game ${g} period ${e.period} ${Math.round(e.t)}s`)
    }
    expect(goal).toBeTruthy()
  }, 600_000)

  it('he stops it, has room to shoot it, and his team-mates come to him when it goes in', () => {
    // (the first game from 9 on in which a goalie shoots, with nobody's starter pulled: any change to the engine moves which one that is)
    GOALIE_HOOK.on = false
    let first = 9
    for (const goesIn of [1, 0]) {
      Object.assign(GOALIE_GOAL, { tries: 99, goesIn, byLead: [0, 1, 1, 1] })
      const game = (g: number) => {
        const { stream } = agentSimGame(team(g), team(g + 7), get, { seed: 4000 + g })
        return { stream, k: stream.find((e) => (e.type === 'shot' || e.type === 'missedShot') && get(e.shooter).position === 'G') }
      }
      let played = game(first)
      while (!played.k && first < 60) played = game(++first)
      const { stream, k } = played
      if (k?.type !== 'shot' && k?.type !== 'missedShot') throw new Error('nobody shot')
      const t = playAbsT(k), feet = (q: { x: number; y: number }) => ({ x: q.x * 100, y: q.y * 42.5 }), apart = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(feet(p).x - feet(q).x, feet(p).y - feet(q).y)
      const near = stream.flatMap((e) => {
        if (e.type !== 'frame') return []
        const home = e.homeGoalie.player === k.shooter, g = home ? e.homeGoalie : e.awayGoalie
        return [{ s: playAbsT(e) - t, g: g.pos, puck: e.puck, men: (home ? e.home : e.away).map((m) => apart(m.pos, g.pos)) }]
      }).filter((f) => f.s > -0.4 && f.s < 9)
      const before = near.filter((f) => f.s <= 0.01), after = near.filter((f) => f.s > 0 && f.s < 0.8)
      expect(before.length).toBeGreaterThan(0)
      for (const f of before) { expect(apart(f.puck, k.from)).toBeLessThan(1); expect(apart(f.puck, f.g)).toBeLessThan(3.5) }
      for (const f of [...before, ...after]) expect(Math.min(...f.men), `a team-mate on him at ${f.s.toFixed(2)}`).toBeGreaterThan(4.5)
      const goal = stream.find((e) => e.type === 'goal' && e.scorer === k.shooter)
      expect(!!goal).toBe(goesIn === 1)
      if (!goal) { expect(stream.some((e) => e.type === 'whistle' && e.reason === 'icing' && playAbsT(e) > t && playAbsT(e) < t + 5)).toBe(true); continue }
      const last = near.at(-1)!
      expect(last.men.filter((m) => m < 8).length).toBeGreaterThanOrEqual(4)
      for (const f of near) expect(Math.min(...f.men), `a team-mate in him at ${f.s.toFixed(2)}`).toBeGreaterThan(3)
    }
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
