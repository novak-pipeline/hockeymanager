/** The hook: as rare as in the NHL, only for a goalie who is being shelled, and the win and loss go to the right men. */
import { afterEach, describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { Player, PlayerId } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { fullSimGame } from '@engine/full/fullSim'
import { quickSimGame } from '@engine/quick/quickSim'
import { decisionOf, GOALIE_HOOK, hookOdds, type HookSpot } from './goalieHook'
import type { GameOutcome } from './outcome'

const d = generateLeague({ seed: 11 }), ids = d.league.teams
const get = (id: PlayerId): Player => d.players.get(id)!
const team = (i: number) => d.teams.get(ids[i % ids.length]!)!
const was = structuredClone(GOALIE_HOOK)
afterEach(() => { Object.assign(GOALIE_HOOK, structuredClone(was)) })
const spot = (o: Partial<HookSpot>): HookSpot => ({ goalsAgainst: 4, shotsAgainst: 12, behind: 3, period: 1, t: 900, playoffs: false, ...o })

/** Both goalies' lines add up, and the man taken out stops counting when he leaves. */
function books(r: GameOutcome): void {
  for (const h of r.hooks ?? []) {
    const out = r.playerStats.get(h.out)!, inn = r.playerStats.get(h.in)!
    expect(out.toi).toBeGreaterThan(0)
    expect(inn.toi).toBeGreaterThan(0)
    expect(out.goalsAgainst).toBeGreaterThanOrEqual(h.goalsAgainst)
    for (const s of [out, inn]) expect(s.saves + s.goalsAgainst).toBe(s.shotsAgainst)
    // (between them the whole game, less an empty net)
    expect(out.toi + inn.toi).toBeGreaterThan(3300)
    expect(out.toi + inn.toi).toBeLessThan(3601 + (r.decidedBy === 'regulation' ? 0 : 6000))
  }
  expect(r.decision!.win).not.toBe(r.decision!.loss)
}

describe('a goalie is taken out', () => {
  it('for goals he should have stopped, sooner early and when his side is behind', () => {
    expect(hookOdds(spot({}))).toBeGreaterThan(0.2)
    expect(hookOdds(spot({ goalsAgainst: 2, shotsAgainst: 4 }))).toBe(0)
    expect(hookOdds(spot({ goalsAgainst: 4, shotsAgainst: 38 }))).toBe(0)
    expect(hookOdds(spot({ goalsAgainst: 5 }))).toBeGreaterThan(hookOdds(spot({})))
    expect(hookOdds(spot({ period: 3 }))).toBeLessThan(hookOdds(spot({})))
    expect(hookOdds(spot({ behind: 0 }))).toBeLessThan(hookOdds(spot({})))
    expect(hookOdds(spot({ playoffs: true }))).toBeLessThan(hookOdds(spot({})))
    expect(hookOdds(spot({ period: 3, t: 1100 }))).toBe(0)
    expect(hookOdds(spot({ period: 4 }))).toBe(0)
  })

  it('in about one start in seventeen', () => {
    const N = 4000
    let n = 0, ga = 0, second = 0
    const by = [0, 0, 0, 0]
    for (let g = 0; g < N; g++) {
      const r = quickSimGame(team(g), team(g + 1 + (g % 31)), get, { seed: 41000 + g })
      books(r)
      for (const h of r.hooks ?? []) { n++; by[h.period]!++; ga += h.goalsAgainst; if (r.decision!.loss === h.out) second++ }
    }
    const rate = n / (2 * N)
    console.log(`taken out in ${(100 * rate).toFixed(1)} % of starts, by period ${by.slice(1).join('/')}, after ${(ga / n).toFixed(1)} goals; ${(100 * second / n).toFixed(0)} % of them take the loss`)
    // NHL: 6.1, 6.7 and 5.3 % in 2022-23 to 2024-25, injuries among them
    expect(rate).toBeGreaterThan(0.045)
    expect(rate).toBeLessThan(0.067)
  }, 300_000)

  it('leaves every game without one as it was', () => {
    const play = (g: number) => quickSimGame(team(g), team(g + 5), get, { seed: 77 + g })
    const on = [...Array(80)].map((_, g) => play(g))
    GOALIE_HOOK.on = false
    const same = on.filter((r) => !r.hooks)
    expect(same.length).toBeGreaterThan(40)
    on.forEach((r, g) => { if (!r.hooks) expect(JSON.stringify(play(g).stream)).toBe(JSON.stringify(r.stream)) })
  })

  it('in watched games too: he skates off, the other man is in net for the draw', () => {
    Object.assign(GOALIE_HOOK, { byGoals: [0, 9, 9, 9, 9, 9, 9, 9], overFrom: 0, overFull: 0.1, byDeficit: [1, 1, 1, 1, 1] })
    for (const [name, sim] of [['agent', agentSimGame], ['director', fullSimGame]] as const) {
      let seen = 0
      for (let k = 0; k < 3 && !seen; k++) {
        const r = sim(team(k), team(k + 3), get, { seed: 500 + k })
        books(r)
        for (const h of r.hooks ?? []) {
          seen++
          const key = h.side === 'home' ? 'homeGoalie' : 'awayGoalie'
          const frames = r.stream.flatMap((e) => (e.type === 'frame' ? [{ e, id: e[key].player }] : []))
          const at = frames.findIndex((f) => f.id === h.in)
          expect(at, name).toBeGreaterThan(0)
          expect(frames.slice(0, at).every((f) => f.id === h.out)).toBe(true)
          expect(frames.slice(at).every((f) => f.id === h.in)).toBe(true)
          if (name !== 'agent') continue
          const change = r.stream.find((e) => e.type === 'tacticChange' && e.what === 'goalie' && e.goalies?.out === h.out)!
          const i = r.stream.indexOf(change)
          expect(i).toBeGreaterThan(0)
          const before = r.stream.slice(0, i).reverse().find((e) => e.type === 'frame')!, draw = r.stream.slice(i).findIndex((e) => e.type === 'faceoff')
          const inNet = r.stream.slice(i, i + draw).reverse().find((e) => e.type === 'frame')!
          if (before.type !== 'frame' || inNet.type !== 'frame') throw new Error('no frame')
          // at the bench when he is relieved, and nobody drops the puck before the other man is home
          expect(Math.abs(before[key].pos.y)).toBeGreaterThan(0.75)
          expect(Math.abs(inNet[key].pos.x)).toBeGreaterThan(0.78)
          expect((inNet.playT ?? 0) - (before.playT ?? 0)).toBeLessThan(26)
        }
      }
      expect(seen, name).toBeGreaterThan(0)
    }
  }, 600_000)

  it('the loss goes to the man in net for the winning goal', () => {
    const [h1, h2, a1] = ['h1', 'h2', 'a1'] as unknown as PlayerId[]
    const goal = (at: number, home: boolean, homeNet = h1!) => ({ at, home, homeNet, awayNet: a1! })
    // 5-3: the fourth goal won it, let in by the starter
    const log = [goal(1, false), goal(2, false), goal(3, false), goal(4, false), goal(5, true, h2), goal(6, true, h2), goal(7, true, h2), goal(8, false, h2)]
    expect(decisionOf(log, 3, 5, { homeNet: h2!, awayNet: a1! })).toEqual({ win: a1, loss: h1 })
    // the backup lets in the one that wins it
    expect(decisionOf([...log.slice(0, 7), goal(8, true, h2), goal(9, false, h2)], 4, 5, { homeNet: h2!, awayNet: a1! })).toEqual({ win: a1, loss: h2 })
    // a comeback, won by the backup
    expect(decisionOf([...log.slice(0, 3), goal(4, true, h2), goal(5, true, h2), goal(6, true, h2), goal(7, true, h2)], 4, 3, { homeNet: h2!, awayNet: a1! })).toEqual({ win: h2, loss: a1 })
  })
})
