import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { playAbsT } from '@domain/streamTime'
import { loadModDatabase, validateModDatabase } from '@data'
import { generateLeague } from '@data/generate'
import { judgeOffsideStream } from '@engine/analysis/offside'
import { agentSimGame } from '@engine/agent/agentSim'
import { BACKHAND_CARRY } from '@engine/agent/puckSway'
import { HALF_X, HALF_Y } from '@engine/agent/rink'
import { MatchTimeline } from './timeline'

/**
 * A backhand is drawn off his backhand side (src/engine/agent/puckSway.ts, carryToBackhand). Two games here; many, with the numbers to
 * `.cache/back-*.txt`: SWAY_GAMES=24 [SWAY_FROM=0] [SWAY_DB=<a mod's database.json>] npx vitest run src/render2d/backhandRelease.test.ts
 */
const games = Number(process.env.SWAY_GAMES ?? 2)
const from = Number(process.env.SWAY_FROM ?? 0)
const data = process.env.SWAY_DB ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.SWAY_DB, 'utf8'))), { seed: 2029 }) : generateLeague({ seed: 99 })
const res = (id: PlayerId): Player => data.players.get(id)!
const team = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
const play = (g: number, on: boolean): ReturnType<typeof agentSimGame> => {
  BACKHAND_CARRY.on = on
  return agentSimGame(team(g), team(g + 1), res, { seed: 4100 + g })
}
/** A Map or Set in the outcome would read as {} and hide a difference. */
const plain = (_k: string, v: unknown): unknown => (v instanceof Map ? { map: [...v.entries()] } : v instanceof Set ? { set: [...v] } : v)
const bare = (o: ReturnType<typeof agentSimGame>): string => JSON.stringify({ ...o, stream: o.stream.map((e) => (e.type === 'frame' ? { ...e, puck: 0, puckSway: 0 } : 'drawnFrom' in e ? { ...e, drawnFrom: undefined } : e)) }, plain)

describe('the backhand release', () => {
  afterAll(() => { BACKHAND_CARRY.on = true })
  it('a backhand leaves his backhand side: same game, and no jump from the carry into the flight', () => {
    const q = (v: number[], p: number): number => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(p * v.length))]!
    const n = { backhands: 0, moved: 0 }
    const side = { off: [] as number[], on: [] as number[] }
    const ahead: number[] = []
    const early: number[] = []
    const across = { off: [] as number[], on: [] as number[] }
    const step: number[] = []
    const flight = { off: [] as number[], on: [] as number[] }
    for (let g = from; g < from + games; g++) {
      const a = play(g, false)
      const b = play(g, true)
      expect(bare(b) === bare(a), `seed ${4100 + g}: the same box score and the same events`).toBe(true)
      expect(judgeOffsideStream(b.stream)).toEqual(judgeOffsideStream(a.stream))
      const ids = new Set(a.stream.flatMap((e) => (e.type === 'frame' ? [...e.home.map((s) => s.player), e.homeGoalie.player] : [])))
      const home = (id: PlayerId): boolean => ids.has(id)
      const ta = new MatchTimeline(a.stream, home)
      const tb = new MatchTimeline(b.stream, home)
      a.stream.forEach((e, i) => {
        const f = b.stream[i]!
        if ((e.type !== 'shot' && e.type !== 'missedShot') || (f.type !== 'shot' && f.type !== 'missedShot') || e.shotType !== 'backhand') return
        n.backhands++
        if (!f.drawnFrom) return
        n.moved++
        const T = playAbsT(e)
        const hand = res(e.shooter).handedness === 'R' ? -1 : 1
        /** The drawn puck in the shooter's frame: ft to his forehand side, ft ahead. */
        const local = (tl: MatchTimeline, t: number, puck?: { x: number; y: number }): [number, number] => {
          const s = tl.sampleAt(t)!
          const h = s.homeIds!.indexOf(e.shooter)
          const k = h >= 0 ? h : s.awayIds!.indexOf(e.shooter)
          const m = (h >= 0 ? s.home : s.away)[k]!
          const face = (h >= 0 ? s.homeFacing! : s.awayFacing!)[k]!
          const p = puck ?? s.puck
          const dx = (p.x - m.x) * HALF_X
          const dy = (p.y - m.y) * HALF_Y
          return [(dx * Math.sin(face) - dy * Math.cos(face)) * hand, dx * Math.cos(face) + dy * Math.sin(face)]
        }
        side.off.push(local(ta, T, e.from)[0])
        const at = local(tb, T, f.drawnFrom)
        side.on.push(at[0])
        ahead.push(at[1])
        early.push(local(tb, T - 0.3)[0])
        for (const [tl, k] of [[ta, 'off'], [tb, 'on']] as const) {
          let hands = 0
          let fly = 0
          for (let t = T - 0.75; t < T + 0.3; t += 1 / 120) {
            const u = t + 1 / 120
            if (u < T) {
              const p = local(tl, t)
              const r = local(tl, u)
              hands = Math.max(hands, Math.hypot(r[0] - p[0], r[1] - p[1]) * 120)
            } else if (t > T) {
              const p = tl.sampleAt(t)!.puck
              const r = tl.sampleAt(u)!.puck
              fly = Math.max(fly, Math.hypot((r.x - p.x) * HALF_X, (r.y - p.y) * HALF_Y) * 120)
            }
          }
          across[k].push(hands)
          flight[k].push(fly)
        }
        // the drawn puck either side of the release is at the release
        for (const t of [T - 0.004, T + 0.004]) {
          const p = tb.sampleAt(t)!.puck
          step.push(Math.hypot((p.x - f.drawnFrom.x) * HALF_X, (p.y - f.drawnFrom.y) * HALF_Y))
        }
      })
    }
    const r = (v: number[]): string => [0.1, 0.5, 0.9, 1].map((p) => q(v, p).toFixed(2)).join(' / ')
    if (process.env.SWAY_GAMES) {
      mkdirSync('.cache', { recursive: true })
      writeFileSync(`.cache/back-${process.env.SWAY_DB ? 'db' : 'f'}${from}.txt`, [
        `${games} games from seed ${4100 + from}: ${JSON.stringify(n)}; p10 / p50 / p90 / max`,
        `ft to his forehand at the release: off ${r(side.off)}; on ${r(side.on)}; 0.3 s before, on ${r(early)}`,
        `ft ahead at the release, on ${r(ahead)}`,
        `fastest puck against the man in the last 0.75 s (ft/s): off ${r(across.off)}; on ${r(across.on)}`,
        `fastest in the first 0.3 s of flight (ft/s): off ${r(flight.off)}; on ${r(flight.on)}`,
        `drawn puck off the release spot 4 ms either side (ft): ${r(step)}`
      ].join('\n') + '\n')
    }
    expect(n.moved).toBeGreaterThan(0)
    expect(q(side.on, 0.5)).toBeLessThan(0)
    expect(q(step, 1)).toBeLessThan(1)
  }, 3_600_000)
})
