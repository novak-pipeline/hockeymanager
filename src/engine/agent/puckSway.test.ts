import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain/streamTime'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateLeague } from '@data/generate'
import { judgeOffsideStream } from '@engine/analysis/offside'
import { agentSimGame } from './agentSim'
import { BACKHAND_CARRY, LINES, PUCK_SWAY } from './puckSway'
import { HALF_X, HALF_Y, boardsClamp } from './rink'

/**
 * Two games here; many, with the numbers to `.cache/sway.txt`:
 *   SWAY_GAMES=24 [SWAY_FROM=0] [SWAY_DB=<a mod's database.json>] npx vitest run src/engine/agent/puckSway.test.ts
 */
const games = Number(process.env.SWAY_GAMES ?? 2)
const from = Number(process.env.SWAY_FROM ?? 0)
const data = process.env.SWAY_DB ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.SWAY_DB, 'utf8'))), { seed: 2029 }) : generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const team = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
const play = (g: number, on: boolean): ReturnType<typeof agentSimGame> => {
  PUCK_SWAY.on = on
  BACKHAND_CARRY.on = false
  return agentSimGame(team(g), team(g + 1), res, { seed: 4100 + g })
}
/** A Map or Set in the outcome would read as {} and hide a difference. */
const plain = (_k: string, v: unknown): unknown => (v instanceof Map ? { map: [...v.entries()] } : v instanceof Set ? { set: [...v] } : v)
const bare = (o: ReturnType<typeof agentSimGame>): string => JSON.stringify({ ...o, stream: o.stream.map((e) => (e.type === 'frame' ? { ...e, puck: 0, puckSway: undefined, puckHeld: undefined } : 'drawnFrom' in e ? { ...e, drawnFrom: undefined } : e)) }, plain)

describe('the carried puck side to side', () => {
  afterAll(() => { PUCK_SWAY.on = BACKHAND_CARRY.on = true })
  it('changes nothing but where the carried puck is drawn, and never where it matters', () => {
    const n = { carried: 0, moved: 0, max: 0, vMax: 0, goals: 0, events: 0 }
    for (let g = from; g < from + games; g++) {
      const a = play(g, false)
      const b = play(g, true)
      expect(bare(b) === bare(a), `seed ${4100 + g}: the same box score and the same events`).toBe(true)
      n.goals += a.homeGoals + a.awayGoals
      n.events += a.stream.length
      expect(judgeOffsideStream(b.stream)).toEqual(judgeOffsideStream(a.stream))
      let last = null as { c: string; t: number; s: number; f: FrameEvent } | null
      a.stream.forEach((e, i) => {
        const f = b.stream[i]!
        if (e.type !== 'frame' || f.type !== 'frame') {
          // on the sim's spot when he lets it go
          if ((e.type === 'pass' || e.type === 'shot') && last && playAbsT(e) - last.t < 0.05 && (e.type === 'pass' ? e.from : e.shooter) === last.c) expect(Math.abs(last.s)).toBeLessThan(0.42)
          return
        }
        const s = f.puckSway ?? 0
        if (e.puckCarrier === null) {
          expect(f.puck).toEqual(e.puck)
          expect(s).toBe(0)
          last = null
          return
        }
        n.carried++
        const x0 = e.puck.x * HALF_X
        const x1 = f.puck.x * HALF_X
        const y1 = f.puck.y * HALF_Y
        const d = Math.hypot(x1 - x0, y1 - e.puck.y * HALF_Y)
        expect(Math.abs(d - Math.abs(s))).toBeLessThan(0.03)
        if (s === 0) expect(f.puck).toEqual(e.puck)
        else {
          n.moved++
          for (const l of LINES) expect(Math.sign(x1 - l)).toBe(Math.sign(x0 - l))
          expect(boardsClamp(x1, y1, PUCK_SWAY.boardsFt - 0.05).hit).toBe(false)
        }
        n.max = Math.max(n.max, d)
        const t = playAbsT(e)
        if (last && last.c === e.puckCarrier && t - last.t > 0.2) n.vMax = Math.max(n.vMax, Math.abs(s - last.s) / (t - last.t))
        last = { c: e.puckCarrier as string, t, s, f }
      })
    }
    expect(n.moved / n.carried).toBeGreaterThan(0.2)
    expect(n.max).toBeLessThan(3.6)
    if (process.env.SWAY_GAMES) {
      mkdirSync('.cache', { recursive: true })
      writeFileSync(`.cache/sway-${process.env.SWAY_DB ? 'db' : 'f'}${from}.txt`, `${games} games from seed ${4100 + from}: identical outcomes and events; ${JSON.stringify(n)}\n`)
    }
  }, 3_600_000)
  it('is held to one side with a man near: he picks it once, he does not go from side to side with the distance', () => {
    const s = play(from, true).stream
    let near = 0
    let changes = 0
    let last = null as { c: string; t: number; side: number } | null
    for (const e of s) {
      if (e.type !== 'frame') continue
      const m = [...e.home, ...e.away].find((q) => q.player === e.puckCarrier)
      if (!m || m.facing === undefined || e.puckHeld !== 1 || m.act !== undefined || Math.abs(e.puckSway ?? 0) < 0.2) continue
      const hand = res(m.player).handedness === 'R' ? -1 : 1
      const lat = ((e.puck.x - m.pos.x) * HALF_X * Math.sin(m.facing) - (e.puck.y - m.pos.y) * HALF_Y * Math.cos(m.facing)) * hand
      const t = playAbsT(e)
      near++
      // (well over to either side; in between he is on his way)
      const side = lat > 1.5 ? 1 : lat < 0.3 ? -1 : 0
      if (side === 0) continue
      if (last && last.c === (m.player as string) && t - last.t < 1.05 && side !== last.side) changes++
      last = { c: m.player as string, t, side }
    }
    expect(near).toBeGreaterThan(400)
    // (0.25 s a frame)
    expect(changes / ((near * 0.25) / 60)).toBeLessThan(12)
  }, 60_000)
})
