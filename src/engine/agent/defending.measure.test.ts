/**
 * How the side without the puck defends (dev only, skipped unless DF=1; Max's recorded notes of 2026-12-25, part B): off the event stream,
 * the carries through a man's own crease, the stick checks and what came of them, the fouls they cost, how many men go at one carrier.
 *
 *   DF=1 [DF_GAMES=30] [DF_FROM=0] [DF_SET=TABLE.key=v,...] [DF_LIST=<file.txt>] DF_OUT=<file.jsonl> npx vitest run src/engine/agent/defending.measure.test.ts
 *   DF=read DF_IN=<a.jsonl,b.jsonl;c.jsonl> npx vitest run ...: one column per ';' group, mean of a game
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import * as sim from './agentSim'
import * as brain from './brain'
import * as constraints from './constraints'
import * as physics from './physics'

type Rec = Record<string, number>

it.skipIf(!process.env.DF || process.env.DF === 'read')('defending', () => {
  for (const kv of (process.env.DF_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...physics, ...constraints } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const from = Number(process.env.DF_FROM ?? 0), games = Number(process.env.DF_GAMES ?? 30)
  for (let g = from; g < from + games; g++) {
    const home = data.teams.get(teams[g % teams.length]!)!, away = data.teams.get(teams[(g + 1) % teams.length]!)!
    const tm = sim.emptyAgentTelemetry()
    const out = sim.agentSimGame(home, away, res, { seed: 810_000 + g, agentTelemetry: tm })
    const r: Rec = { g }
    const inc = (k: string, n = 1): void => { r[k] = Math.round(((r[k] ?? 0) + n) * 1000) / 1000 }
    const homeIds = new Set<string>(home.roster as string[])
    let inCrease = '', prevId: string | null = null, prevT = -1, prevP = 0
    for (const e of out.stream) {
      if (e.type === 'penalty') inc('pen:' + e.infraction)
      if (e.type === 'pokeCheck') { inc('stick'); inc('stick:' + ((e as { move?: string }).move ?? 'poke')); if (e.success) inc('stickWon') }
      if (e.type === 'takeaway' || e.type === 'hit' || e.type === 'goal' || e.type === 'shot' || e.type === 'faceoff' || e.type === 'giveaway') inc(e.type)
      if (e.type !== 'frame') continue
      const dt = e.period === prevP ? Math.min(0.3, Math.max(0, e.t - prevT)) : 0
      prevT = e.t
      prevP = e.period
      const id = e.puckCarrier as string | null
      const isHome = id !== null && homeIds.has(id)
      const me = isHome ? e.home : e.away, opp = isHome ? e.away : e.home
      const heldBefore = prevId
      prevId = id
      const c = id === null ? undefined : me.find((b) => (b.player as string) === id)
      if (!c) { inCrease = ''; continue }
      const a = (isHome ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
      const cx = c.pos.x * 100 * a, cy = c.pos.y * 42.5, px = e.puck.x * 100 * a, py = e.puck.y * 42.5
      const inside = (x: number, y: number): boolean => x > -89 && Math.abs(y) < 4 && Math.hypot(x + 89, y) < 6
      const bodyIn = inside(cx, cy), puckIn = inside(px, py), mouth = px < -89 && px > -92.4 && Math.abs(py) < 3
      if (bodyIn || puckIn || mouth) {
        if (bodyIn) inc('creaseBodyS', dt)
        if (puckIn) inc('creasePuckS', dt)
        if (inCrease !== id) {
          inc('creaseCarries')
          if (heldBefore === id) inc('creaseCarriedIn')
          if (process.env.DF_LIST) appendFileSync(process.env.DF_LIST, `g${g} P${e.period} ${e.t.toFixed(2)} ${c.role ?? ''} body ${cx.toFixed(1)},${cy.toFixed(1)} puck ${px.toFixed(1)},${py.toFixed(1)}\n`)
        }
        if (mouth) inc('mouth')
        inCrease = id!
      } else inCrease = ''
      // --- the men on him (his own half of the ice apart from ours)
      if (me.length !== opp.length) continue
      const zone = cx > 25 ? 'dz' : cx < -25 ? 'fc' : 'nz'
      inc('carS:' + zone, dt)
      const d = opp.map((b) => Math.hypot(b.pos.x * 100 * a - cx, b.pos.y * 42.5 - cy)).sort((p, q) => p - q)
      if (d[0]! < 6) inc('closeS:' + zone, dt)
      if (d[1]! < 10) {
        inc('twoS:' + zone, dt)
        // two on him and one of his mates in the same end with nobody near
        if (me.some((b) => b !== c && b.pos.x * 100 * a > 25 && !opp.some((o) => Math.hypot((o.pos.x - b.pos.x) * 100, (o.pos.y - b.pos.y) * 42.5) < 12))) inc('twoFreeS:' + zone, dt)
      }
    }
    appendFileSync(process.env.DF_OUT!, JSON.stringify(r) + '\n')
  }
}, 3_600_000)

it.skipIf(process.env.DF !== 'read')('defending, read', () => {
  const groups = process.env.DF_IN!.split(';').map((g) => g.split(',').flatMap((f) => readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Rec)))
  const keys = [...new Set(groups.flat().flatMap((r) => Object.keys(r)))].filter((k) => k !== 'g').sort()
  const lines = [`${'a game, both teams'.padEnd(26)}${groups.map((g) => String(g.length).padEnd(18)).join('')}`]
  for (const k of keys) lines.push(k.padEnd(26) + groups.map((g) => {
    const v = g.map((r) => r[k] ?? 0), m = v.reduce((p, q) => p + q, 0) / v.length
    const se = Math.sqrt(v.reduce((p, q) => p + (q - m) ** 2, 0) / Math.max(1, v.length - 1) / v.length)
    return `${m.toFixed(2)} +/-${(1.96 * se).toFixed(2)}`.padEnd(18)
  }).join(''))
  if (process.env.DF_OUT) writeFileSync(process.env.DF_OUT, lines.join('\n') + '\n')
  else console.log(lines.join('\n'))
})
