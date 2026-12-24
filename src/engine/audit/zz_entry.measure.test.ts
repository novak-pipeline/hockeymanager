import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { analyzeGame } from '@engine/analysis/analyze'
import * as sim from '@engine/agent/agentSim'
import * as brain from '@engine/agent/brain'
import * as constraints from '@engine/agent/constraints'
it.skipIf(!process.env.EN)('entries', () => {
  for (const kv of (process.env.RL_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...constraints } as unknown as Record<string, Record<string, number | boolean>>)[tn]!
    if (!t || !(k in t)) throw new Error(path)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const c: Record<string, number> = {}
  const inc = (k: string, n = 1): void => { c[k] = (c[k] ?? 0) + n }
  const from = Number(process.env.RL_FROM ?? 0), games = Number(process.env.RL_GAMES ?? 8)
  let min = 0
  for (let g = from; g < from + games; g++) {
    const home = data.teams.get(teams[g % teams.length]!)!, away = data.teams.get(teams[(g + 1) % teams.length]!)!
    const out = sim.agentSimGame(home, away, res, { seed: 830_000 + g })
    const H = new Set<string>(home.roster as string[])
    const s = out.stream
    const ents: Array<{ p: number; t: number; side: string; kind: string }> = []
    const m = analyzeGame(s, { onEntry: (e) => ents.push({ p: e.period, t: e.t, side: e.side, kind: e.kind }) })
    min += m.minutes
    for (const e of ents) {
      // back from the entry: the last whistle/draw, the last carrier of the other side and where, the last clear/dump
      const a = (e.side === 'home' ? 1 : -1) * (e.p % 2 === 1 ? 1 : -1)
      let k = s.findIndex((q) => q.period === e.p && q.t >= e.t)
      let src = '', oppFt = 0
      let t0 = e.t
      let lastZone = ''
      for (; k >= 0; k--) {
        const q = s[k]!
        if (q.period !== e.p) { src = 'period'; break }
        t0 = q.t
        if (q.type === 'faceoff') { src = 'draw ' + (q.pos.x * a * 100 > 25 ? 'oz' : q.pos.x * a * 100 < -25 ? 'dz' : 'nz'); break }
        if (q.type === 'dump' as string) { const d = q as unknown as { by?: string; player?: string; play?: string }; const id = (d.by ?? d.player) as string; if (H.has(id) !== (e.side === 'home')) { src = 'their ' + (d.play ?? 'dump'); break } }
        if (q.type === 'frame' && q.puckCarrier && H.has(q.puckCarrier as string) !== (e.side === 'home')) {
          const x = q.puck.x * a * 100
          src = 'their carry ' + (x > 25 ? 'own end' : x > 0 ? 'nz own half' : x > -25 ? 'nz our half' : 'our end'); break
        }
        if (q.type === 'frame') { const x = q.puck.x * a * 100; lastZone = x < -25 ? 'dz' : lastZone; oppFt = Math.min(oppFt, x) }
      }
      inc('n'); inc('kind ' + e.kind)
      // the entering side's last touch: where he let it go
      let j = s.findIndex((q) => q.period === e.p && q.t >= e.t) - 1
      let where = '?'
      for (; j >= 0; j--) { const q = s[j]!; if (q.period !== e.p) break; if (q.type === 'frame' && q.puckCarrier && H.has(q.puckCarrier as string) === (e.side === 'home')) { const x = q.puck.x * a * 100; where = x < -25 ? 'own end' : x < 0 ? 'own half nz' : 'past red'; break } }
      inc('last touch ' + e.kind + ' ' + where)
      const next = s.slice(s.findIndex((q) => q.period === e.p && q.t >= e.t)).find((q) => q.type === 'icing' as string || q.type === 'faceoff' || (q.type === 'frame' && q.puckCarrier))
      if (e.kind === 'dump') inc('dump then ' + (next?.type === 'frame' ? (H.has(next.puckCarrier as string) === (e.side === 'home') ? 'ours' : 'theirs') : next?.type))
      inc('from ' + src + (oppFt < -25 ? ' | back to our end' : oppFt < 0 ? ' | our half' : ' | past red'))
      inc('dt ' + (e.t - t0 < 3 ? '<3' : e.t - t0 < 6 ? '3-6' : e.t - t0 < 10 ? '6-10' : e.t - t0 < 15 ? '10-15' : '15+'))
    }
    // zone visits: how long each stay lasts
    for (const side of ['home', 'away']) {
      let pe: { p: number; t: number } | null = null
      for (const e of ents) { if (e.side !== side) continue; if (pe && pe.p === e.p) { const d = e.t - pe.t; inc('same side gap ' + (d < 5 ? '<5' : d < 10 ? '5-10' : d < 20 ? '10-20' : d < 40 ? '20-40' : '40+')) } pe = e }
    }
    for (const q of s) if (q.type as string === 'dump') inc('dump ' + (q as unknown as { play?: string }).play)
  }
  const tm = (2 * min) / 60
  writeFileSync(process.env.RL_OUT!, Object.entries(c).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k}: ${(v / tm).toFixed(1)}`).join('\n') + '\n')
}, 3_600_000)
