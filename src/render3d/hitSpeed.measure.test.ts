/**
 * Does a hit's force follow the two men's speeds, and how wide is the spread of skating speeds (off unless HS_MEASURE=1)?
 * Speeds are read from the stream's own positions 0.6-0.2 s before contact. Writes HS_OUT.
 */
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { agentSimGame } from '@engine/agent/agentSim'
import { generateLeague } from '@data/generate'
import { MatchTimeline } from '@render2d/timeline'

it.skipIf(!process.env.HS_MEASURE)('hits: force against speed', () => {
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const T = data.league.teams
  const games = Number(process.env.HS_GAMES ?? 4)
  const hits: { force: number; closing: number; by: number; on: number; kind: string; down: boolean; pinned: boolean }[] = []
  const speeds: number[] = []
  const tops: number[] = []
  for (let g = 0; g < games; g++) {
    const home = data.teams.get(T[(g * 7) % T.length]!)!
    const away = data.teams.get(T[(g * 7 + 3) % T.length]!)!
    const out = agentSimGame(home, away, res, { seed: 7100 + g })
    const mine = new Set(home.roster.map((r) => r as string))
    const tl = new MatchTimeline(out.stream, (id) => mine.has(id as string))
    const at = (t: number): Map<string, { x: number; z: number }> => {
      const s = tl.sampleAt(t)
      const m = new Map<string, { x: number; z: number }>()
      if (s) for (const [ids, pos] of [[s.homeIds, s.home], [s.awayIds, s.away]] as const) (ids ?? []).forEach((id, k) => { if (id && pos[k]) m.set(id as string, { x: pos[k]!.x * 100, z: pos[k]!.y * 42.5 }) })
      return m
    }
    const best = new Map<string, number>()
    for (let t = 5; t < 3590; t += 2) {
      const a = at(t), b = at(t + 0.5)
      for (const [id, p] of a) {
        const q = b.get(id)
        const v = q ? Math.hypot(q.x - p.x, q.z - p.z) / 0.5 : 0
        if (!q || v > 36) continue
        speeds.push(v)
        best.set(id, Math.max(best.get(id) ?? 0, v))
      }
    }
    tops.push(...best.values())
    for (const e of out.stream) {
      if (e.type !== 'hit' || e.force === undefined) continue
      const t = playAbsT(e)
      const a = at(t - 0.6), b = at(t - 0.2)
      const h0 = a.get(e.by as string), h1 = b.get(e.by as string), v0 = a.get(e.on as string), v1 = b.get(e.on as string)
      if (!h0 || !h1 || !v0 || !v1) continue
      const hv = [(h1.x - h0.x) / 0.4, (h1.z - h0.z) / 0.4], vv = [(v1.x - v0.x) / 0.4, (v1.z - v0.z) / 0.4]
      hits.push({ force: e.force, closing: Math.hypot(hv[0]! - vv[0]!, hv[1]! - vv[1]!), by: Math.hypot(hv[0]!, hv[1]!), on: Math.hypot(vv[0]!, vv[1]!), kind: e.kind ?? '', down: !!e.knockdown, pinned: !!e.pinned })
    }
  }
  const q = (v: number[], k: number): number => +[...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * k))]!.toFixed(2)
  const Q = (v: number[]): number[] => [0.1, 0.25, 0.5, 0.75, 0.9, 0.98].map((k) => q(v, k))
  const corr = (a: number[], b: number[]): number => {
    const ma = a.reduce((x, y) => x + y, 0) / a.length, mb = b.reduce((x, y) => x + y, 0) / b.length
    let ab = 0, aa = 0, bb = 0
    a.forEach((x, i) => { ab += (x - ma) * (b[i]! - mb); aa += (x - ma) ** 2; bb += (b[i]! - mb) ** 2 })
    return +(ab / Math.sqrt(aa * bb)).toFixed(2)
  }
  const F = hits.map((h) => h.force)
  const third = (lo: number, hi: number): object => {
    const c = hits.filter((h) => h.closing >= lo && h.closing < hi)
    return { closing: `${lo}-${hi} ft/s`, n: c.length, force: c.length ? q(c.map((h) => h.force), 0.5) : 0, down: +(c.filter((h) => h.down).length / Math.max(1, c.length)).toFixed(2) }
  }
  writeFileSync(process.env.HS_OUT!, JSON.stringify({
    hitsAGame: hits.length / games, force: Q(F), corrClosing: corr(F, hits.map((h) => h.closing)), corrHitterSpeed: corr(F, hits.map((h) => h.by)), corrTargetSpeed: corr(F, hits.map((h) => h.on)),
    byClosing: [third(0, 8), third(8, 14), third(14, 20), third(20, 28), third(28, 60)],
    speedFt: Q(speeds), bestOfEachMan: Q(tops)
  }, null, 1))
  expect(hits.length).toBeGreaterThan(10)
})
