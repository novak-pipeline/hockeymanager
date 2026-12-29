/**
 * The side without the puck, from Max's recorded notes of 2026-12-25 (docs/handoff/MAX-REEL-1225.md, part B): nobody carries the puck through his own
 * crease or goal mouth, and the man on the carrier uses his stick.
 */
import { beforeAll, describe, expect, it } from 'vitest'
import type { GameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain/streamTime'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'
import { HOUSE, houseRead } from './brain'
import { CREASE_HALF_W, CREASE_R, GOAL_X, creasePush, routeRoundCrease } from './rink'

describe('own crease, the geometry', () => {
  it('pushes out of the paint in front of the line, and leaves the ice behind the net alone', () => {
    for (const s of [1, -1]) {
      for (let u = 0; u < 6; u += 0.5) for (let y = -3.9; y < 4; y += 0.6) {
        const p = creasePush(s * (GOAL_X - u), y, s, 0, 0)
        if (Math.hypot(u, y) >= CREASE_R) { expect(p).toBeNull(); continue }
        expect(p).not.toBeNull()
        expect(creasePush(p!.x + p!.nx * 0.01, p!.y + p!.ny * 0.01, s, 0, 0)).toBeNull()
        // never out through the goal line
        expect(p!.x * s).toBeLessThanOrEqual(GOAL_X)
      }
      expect(creasePush(s * (GOAL_X + 5), 0, s, 2, 2)).toBeNull()
      expect(creasePush(s * (GOAL_X - 3), CREASE_HALF_W + 0.1, s, 0, 0)).toBeNull()
    }
  })

  it('sends a line across the goal mouth round the front of the crease, and leaves a clear one and one behind the net', () => {
    const w = routeRoundCrease(-86, 12, -86, -12, -1, 9)!
    expect(w.x).toBeGreaterThan(-81)
    expect(routeRoundCrease(-70, 12, -70, -12, -1, 9)).toBeNull()
    expect(routeRoundCrease(-94, 12, -94, -12, -1, 9)).toBeNull()
    // a man already beside it, leaving
    expect(routeRoundCrease(-82, 2, -60, 10, -1, 9)).toBeNull()
  })
})

describe('defending, whole games', () => {
  const games: Array<{ stream: GameEvent[]; home: Set<string>; goalies: Set<string> }> = []
  beforeAll(() => {
    const data = generateLeague({ seed: 99 })
    const res = (id: PlayerId): Player => data.players.get(id)!
    const goalies = new Set([...data.players].filter(([, p]) => p.position === 'G').map(([id]) => id as string))
    for (const g of [3, 11]) {
      const home = data.teams.get(data.league.teams[g]!)!
      const out = agentSimGame(home, data.teams.get(data.league.teams[g + 1]!)!, res, { seed: 810_000 + g })
      games.push({ stream: out.stream, home: new Set(home.roster as string[]), goalies })
    }
  }, 120_000)

  it('nobody carries the puck into his own crease or goal mouth; one found there comes straight out', () => {
    let frames = 0
    const bad: string[] = []
    for (const { stream, home, goalies } of games) {
      let last: string | null = null, wasIn = false, inside = 0, t0 = 0
      for (const e of stream) {
        // (a pass of his own he gets back is not a carry)
        if (e.type === 'pass') last = null
        if (e.type !== 'frame') continue
        const id = e.puckCarrier as string | null
        if (id === null || goalies.has(id)) { last = null; wasIn = false; continue }
        frames++
        const isHome = home.has(id)
        const a = (isHome ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
        const c = (isHome ? e.home : e.away).find((b) => (b.player as string) === id)
        if (!c) continue
        const u = (x: number): number => x * 100 * a + GOAL_X
        const at = `P${e.period} ${e.t.toFixed(2)}`
        const px = u(e.puck.x), py = e.puck.y * 42.5
        if (px < 0 && px > -3.4 && Math.abs(py) < 3) bad.push(`${at}: in his own net`)
        const now = [[px, py], [u(c.pos.x), c.pos.y * 42.5]].some(([x, y]) => x! > 0.05 && Math.abs(y!) < CREASE_HALF_W - 0.05 && Math.hypot(x!, y!) < CREASE_R - 0.05)
        if (now && !wasIn && last === id) bad.push(`${at}: carried in`)
        if (now && !wasIn) { t0 = e.t; inside++ }
        if (now && e.t - t0 > 1.5) bad.push(`${at}: still in there after ${(e.t - t0).toFixed(1)} s`)
        wasIn = now
        last = id
      }
      void inside
    }
    expect(frames).toBeGreaterThan(5000)
    expect(bad).toEqual([])
  })

  it('the man on the carrier uses his stick, three ways, and mostly misses', () => {
    // (the share won is a rate: over eight games. One game alone read .206 round a mean of .15 over forty)
    const data = generateLeague({ seed: 99 })
    let tries = 0, won = 0
    const each: number[] = []
    for (let g = 0; g < 8; g++) {
      const team = (i: number) => data.teams.get(data.league.teams[(3 + i) % data.league.teams.length]!)!
      const { stream } = agentSimGame(team(g), team(g + 1), (id) => data.players.get(id)!, { seed: 810_003 + g })
      const sticks = stream.filter((e): e is Extract<GameEvent, { type: 'pokeCheck' }> => e.type === 'pokeCheck')
      expect(sticks.length).toBeGreaterThan(200)
      for (const m of ['poke', 'lift', 'whack']) expect(sticks.filter((e) => e.move === m).length).toBeGreaterThan(15)
      const w = sticks.filter((e) => e.success).length
      each.push(w / sticks.length)
      tries += sticks.length
      won += w
    }
    // eslint-disable-next-line no-console
    console.log(`stick tries won ${(won / tries).toFixed(3)} over ${each.length} games, highest single game ${Math.max(...each).toFixed(3)}`)
    expect(won / tries).toBeGreaterThan(0.04)
    expect(won / tries).toBeLessThan(0.2)
  }, 600_000)

  it('a foul on a side that has the puck is never whistled in the same instant: play goes on till the others control it', () => {
    let withPuck = 0
    const bad: string[] = []
    for (const { stream, home } of games) {
      let side: boolean | null = null
      // who has the puck at each foul: the last frame before it
      const held: Array<[number, boolean | null]> = []
      for (const e of stream) {
        if (e.type === 'frame') { side = e.puckCarrier === null ? null : home.has(e.puckCarrier as string); held.push([playAbsT(e), side]) }
        if (e.type !== 'penalty' || !e.fouled || !e.drawnBy) continue
        const at = e.fouled.playT
        const was = [...held].reverse().find(([t]) => t <= at)?.[1] ?? null
        if (was === null || was !== home.has(e.drawnBy as string)) continue
        withPuck++
        if (playAbsT(e) - at < 0.04) bad.push(`P${e.period} ${e.t.toFixed(2)} ${e.infraction}`)
      }
    }
    expect(withPuck).toBeGreaterThan(3)
    expect(bad).toEqual([])
  })

  it('a man of theirs in front of our net has somebody on him sooner with the house covered than without', () => {
    const data = generateLeague({ seed: 99 })
    const free = (on: boolean): number => {
      HOUSE.on = on
      let all = 0, open = 0
      for (const g of [3, 11, 17]) {
        const home = data.teams.get(data.league.teams[g]!)!
        const ids = new Set(home.roster as string[])
        for (const e of agentSimGame(home, data.teams.get(data.league.teams[g + 1]!)!, (id) => data.players.get(id)!, { seed: 810_000 + g }).stream) {
          if (e.type !== 'frame' || e.puckCarrier === null || e.home.length !== 5 || e.away.length !== 5) continue
          const isHome = ids.has(e.puckCarrier as string)
          const a = (isHome ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
          if (e.puck.x * 100 * a < 30) continue
          for (const b of isHome ? e.home : e.away) {
            const x = b.pos.x * 100 * a, y = b.pos.y * 42.5
            if (b.player === e.puckCarrier || x < 54 || x > 85 || Math.abs(y) > 20) continue
            all++
            if ((isHome ? e.away : e.home).every((o) => Math.hypot(o.pos.x * 100 * a - x, o.pos.y * 42.5 - y) > 9)) open++
          }
        }
      }
      return open / all
    }
    try {
      const without = free(false), covered = free(true)
      expect(covered).toBeLessThan(without * 0.85)
      // (and it is not a wall: tired men and poor readers still leave one)
      expect(covered).toBeGreaterThan(0.05)
    } finally {
      HOUSE.on = true
    }
  }, 240_000)

  it('a tired man, and a poor reader, sees him later', () => {
    const data = generateLeague({ seed: 99 })
    const men = [...data.players.values()].filter((p) => p.position === 'D').sort((p, q) => q.ratings.mental.positioning - p.ratings.mental.positioning)
    const body = (player: Player, energy: number): Parameters<typeof houseRead>[0] => ({ player, energy }) as Parameters<typeof houseRead>[0]
    expect(houseRead(body(men[0]!, 1))).toBeGreaterThan(houseRead(body(men[0]!, 0.3)))
    expect(houseRead(body(men[0]!, 1))).toBeGreaterThan(houseRead(body(men[men.length - 1]!, 1)))
  })
})
