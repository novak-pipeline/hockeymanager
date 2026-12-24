/**
 * How often a watched game shows something a fan would laugh at (src/engine/analysis/oddPlay.ts), with a few to look up.
 *   ODD=1 ODD_GAMES=24 [ODD_TAG=x] [ODD_SET=TABLE.key=v,...] npx vitest run src/engine/agent/oddPlay.measure.test.ts
 * Writes .cache/odd-<tag>.txt.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { type OddPlay, oddPlay } from '@engine/analysis/oddPlay'
import * as sim from './agentSim'
import * as brain from './brain'

it.skipIf(!process.env.ODD)('things a fan would laugh at', () => {
  const games = Number(process.env.ODD_GAMES ?? 24)
  for (const kv of (process.env.ODD_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const all: (OddPlay & { g: number })[] = []
  for (let g = 0; g < games; g++) all.push({ g, ...oddPlay(sim.agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g }).stream) })
  const count = <T>(xs: readonly T[], key: (x: T) => string): string => {
    const c: Record<string, number> = {}
    for (const x of xs) c[key(x)] = (c[key(x)] ?? 0) + 1
    return Object.entries(c).sort((p, q) => q[1] - p[1]).map(([k, n]) => `${k} ${(n / games).toFixed(1)}`).join(', ')
  }
  const blind = all.flatMap((r) => r.blind.map((b) => ({ ...b, g: r.g })))
  const loops = all.flatMap((r) => r.loops.map((b) => ({ ...b, g: r.g })))
  const points = all.flatMap((r) => r.points.map((b) => ({ ...b, g: r.g })))
  const reads = (id: string): number => { const m = res(id as PlayerId)?.ratings.mental; return m ? (m.vision + m.composure) / 2 : 0 }
  const long = points.filter((p) => p.s >= 1)
  const by = [...points].sort((p, q) => reads(p.by) - reads(q.by))
  const third = Math.floor(by.length / 3)
  const found = (ps: typeof points): string => `found ${((100 * ps.filter((p) => p.end === 'passed to him').length) / Math.max(1, ps.length)).toFixed(0)}%, lost ${((100 * ps.filter((p) => p.end === 'lost').length) / Math.max(1, ps.length)).toFixed(0)}%`
  const pos = (id: string): string => (res(id as PlayerId)?.position === 'D' ? 'D' : 'F')
  const where = (adv: number): string => (adv > 25 ? 'their end' : adv < -25 ? 'own end' : 'middle')
  const eg = (xs: readonly { g: number; period: number; t: number }[]): string => xs.filter((_, i) => i % Math.max(1, Math.floor(xs.length / 8)) === 0).slice(0, 8).map((x) => `${5000 + x.g} P${x.period} ${x.t.toFixed(1)}`).join('; ')
  const odd = blind.filter((b) => !b.trueDrop)
  const lines = [
    `games ${games} ${process.env.ODD_SET ?? ''}   (all a game, both teams)`,
    `BLIND PASSES ${(blind.length / games).toFixed(1)}: true drops ${((blind.length - odd.length) / games).toFixed(1)}, the rest ${(odd.length / games).toFixed(1)}: ${count(odd, (b) => b.kind)}`,
    `  the rest, where: ${count(odd, (b) => where(b.adv))}; length ${count(odd, (b) => (b.ft < 10 ? '<10' : b.ft < 15 ? '10-15' : b.ft < 20 ? '15-20' : '20+'))}; skating ${count(odd, (b) => (b.up > 6 ? 'up ice' : b.up < -6 ? 'back' : 'slow or across'))}`,
    `  ${eg(odd)}`,
    `LOOPS ${(loops.length / games).toFixed(1)}: ${count(loops, (l) => `${l.attacking ? 'with' : 'without'} the puck ${pos(l.id)} ${where(l.adv)}`)}; puck ${count(loops, (l) => (l.puckFt < 20 ? '<20 ft' : l.puckFt < 50 ? '20-50' : '50+'))}`,
    `  ${eg(loops)}`,
    ...[points, long].map((ps, i) => `OPEN POINT MAN${i ? ', a second or more' : ''} ${(ps.length / games).toFixed(1)}: ${found(ps)}; ${count(ps, (p) => p.end)}; mean ${(ps.reduce((q, p) => q + p.s, 0) / Math.max(1, ps.length)).toFixed(2)} s`),
    `  by vision and composure: worst third ${found(by.slice(0, third))}; middle ${found(by.slice(third, 2 * third))}; best ${found(by.slice(2 * third))}`,
    `  lost: ${eg(points.filter((p) => p.end === 'lost'))}`,
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/odd${process.env.ODD_TAG ? '-' + process.env.ODD_TAG : ''}.txt`, lines.join('\n') + '\n')
}, 3_600_000)
