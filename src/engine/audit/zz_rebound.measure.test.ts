import { appendFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import * as sim from '@engine/agent/agentSim'
import * as brain from '@engine/agent/brain'
import * as constraints from '@engine/agent/constraints'
import * as shotSpot from '@engine/agent/shotSpot'
it.skipIf(!process.env.RB)('rebounds', () => {
  for (const kv of (process.env.RL_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...constraints, ...shotSpot } as unknown as Record<string, Record<string, number | boolean>>)[tn]!
    if (!t || !(k in t)) throw new Error(path)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const from = Number(process.env.RL_FROM ?? 0), games = Number(process.env.RL_GAMES ?? 8)
  for (let g = from; g < from + games; g++) {
    const home = data.teams.get(teams[g % teams.length]!)!, away = data.teams.get(teams[(g + 1) % teams.length]!)!
    const out = sim.agentSimGame(home, away, res, { seed: 820_000 + g })
    const H = new Set<string>(home.roster as string[])
    const s = out.stream
    // the empty net: every attempt with a side six men up
    let six: 'h' | 'a' | null = null
    const sc = { h: 0, a: 0 }
    for (const e of s) {
      if (e.type === 'frame' && e.period === 3) six = e.home.length >= 6 && sc.h < sc.a ? 'h' : e.away.length >= 6 && sc.a < sc.h ? 'a' : null
      if (e.type === 'goal') { if (H.has(e.scorer as string)) sc.h++; else sc.a++; if (e.strength === 'en') appendFileSync(process.env.RL_OUT!, JSON.stringify({ en: 'goal', t: 1200 - e.t }) + '\n') }
      if (six && (e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot')) {
        const by = H.has(e.shooter as string) ? 'h' : 'a'
        const a = by === 'h' ? 1 : -1
        const p = 'from' in e ? e.from : e.pos
        appendFileSync(process.env.RL_OUT!, JSON.stringify({ en: by === six ? 'six' : 'into', k: e.type, d: Math.round(Math.hypot(89 - a * p.x * 100, p.y * 42.5)), t: Math.round(1200 - e.t) }) + '\n')
      }
    }
    for (let i = 0; i < s.length; i++) {
      const e = s[i]!
      if (e.type !== 'save') continue
      const att = !H.has(e.goalie as string)
      const gx = e.pos!.x > 0 ? 89 : -89
      const r: Record<string, unknown> = { g, frz: !e.rebound, w: e.saveWith }
      // the shot
      for (let j = i; j > Math.max(0, i - 60); j--) { const q = s[j]!; if (q.type === 'shot') { r.dist = Math.hypot(q.from.x * 100 - gx, q.from.y * 42.5); r.org = q.origin; break } }
      let first: string | null = null
      for (let j = i + 1; j < s.length; j++) {
        const q = s[j]!
        if (q.t > e.t + 4.5 || q.period !== e.period) break
        if (q.type === 'whistle') { r.end = 'whistle:' + q.reason; r.dt = q.t - e.t; break }
        if (q.type === 'frame') {
          if (!r.f0) {
            r.f0 = 1
            const mine = att ? q.home : q.away, theirs = att ? q.away : q.home
            r.near = mine.filter((p) => Math.hypot(p.pos.x * 100 - gx, p.pos.y * 42.5) < 15).length
            r.nearD = theirs.filter((p) => Math.hypot(p.pos.x * 100 - gx, p.pos.y * 42.5) < 15).length
          }
          if (!first && q.puckCarrier) { first = H.has(q.puckCarrier as string) === att ? 'att' : 'def'; r.first = first; r.fdt = q.t - e.t; r.fd = Math.hypot(q.puck.x * 100 - gx, q.puck.y * 42.5) }
        }
        if (q.type === 'shot' || q.type === 'missedShot' || q.type === 'blockedShot') {
          if (H.has(q.shooter as string) === att) { r.end = 'second'; r.dt = q.t - e.t; r.k = q.type; r.o2 = (q as { origin?: string }).origin; if ('from' in q) r.d2 = Math.hypot(q.from.x * 100 - gx, q.from.y * 42.5); r.goal = s.slice(j, j + 12).some((z) => z.type === 'goal' && z.scorer === q.shooter); r.how = (q as { shotType?: string }).shotType; break }
        }
      }
      appendFileSync(process.env.RL_OUT!, JSON.stringify(r) + '\n')
    }
  }
}, 3_600_000)
