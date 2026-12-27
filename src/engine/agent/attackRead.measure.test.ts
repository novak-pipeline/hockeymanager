/**
 * Why the attack did what Max saw (docs/handoff/MAX-REEL-1225.md, part A): each open look in the box he drew, and what the carrier's own reads
 * (AgentTelemetry.read) had on offer when it was not shot; and the passes nobody got. Counts are in analysis/attackRead.ts.
 *
 *   AR_MEASURE=1 AR_GAMES=6 [AR_SET=TABLE.key=v,...] AR_OUT=<file> npx vitest run src/engine/agent/attackRead.measure.test.ts
 */
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { type BoxEnd, attackRead } from '@engine/analysis/attackRead'
import * as sim from './agentSim'
import * as brain from './brain'
import { emptyAgentTelemetry } from './telemetry'
import type { CarrierRead } from './world'

it.skipIf(!process.env.AR_MEASURE)('open in the box: why it was not shot', () => {
  for (const kv of (process.env.AR_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const team = (i: number) => data.teams.get(data.league.teams[i % data.league.teams.length]!)!
  const games = Number(process.env.AR_GAMES ?? 6)
  const why: Record<string, { n: number; c: Record<string, number> }> = {}
  const nobody: string[] = []
  const lost: Record<string, number> = {}
  const feed: Record<string, { n: number; ok: number }> = {}
  for (let g = 0; g < games; g++) {
    const tm = emptyAgentTelemetry()
    const reads: CarrierRead[] = []
    tm.read = (r) => void reads.push(r)
    const seed = Number(process.env.AR_FROM ?? 700) + g
    const r = attackRead(sim.agentSimGame(team(seed), team(seed + 1), res, { seed, agentTelemetry: tm }).stream)
    for (const l of r.box) {
      const mine = reads.filter((q) => q.id === l.id && q.t >= l.playT - 0.3 && q.t <= l.playT + l.holdS + 0.01)
      const q = mine[mine.length - 1]
      const key = (e: BoxEnd): string => `${l.high ? 'above 35 ft' : 'inside 35 ft'}, ${l.clear ? 'clear' : 'body in the lane'}, ${e}${l.back ? ' BACK' : ''}`
      const w = (why[key(l.end)] ??= { n: 0, c: {} })
      const add = (k: string): void => void (w.c[k] = (w.c[k] ?? 0) + 1)
      w.n++
      if (l.pp) add('pp')
      add(l.holdS < 0.3 ? 'held <0.3 s' : l.holdS < 0.8 ? 'held <0.8 s' : 'held more')
      if (!q) { add('no read'); continue }
      add(q.strict ? 'rule on' : 'rule off')
      if (!q.strict && q.lane < 0.6) add('rule off, lane under 0.6')
      if (!q.evs.some((e) => e.kind === 'shoot')) add('no shot on offer')
      add('chose ' + q.chosen)
    }
    for (const h of r.wall) if (!h.pp && (h.to === 'slot' || h.to === 'back door')) {
      const k = `${h.to}, lane ${h.lane < 2 ? 'under 2 ft' : h.lane < 4 ? '2-4 ft' : h.lane < 7 ? '4-7 ft' : 'open'}, man ${h.room < 5 ? 'covered (<5 ft)' : h.room < 9 ? '5-9 ft open' : 'alone (9+ ft)'}`
      const f = (feed[k] ??= { n: 0, ok: 0 })
      f.n++
      if (h.ok) f.ok++
    }
    for (const p of r.nobody) {
      lost[`${p.zone}${p.past ? ' past him' : ' loose'}`] = (lost[`${p.zone}${p.past ? ' past him' : ' loose'}`] ?? 0) + 1
      if (nobody.length < 30) nobody.push(`seed ${seed} ${p.playT.toFixed(1)} ${p.by} ${p.zone}${p.past ? ' past' : ''}`)
    }
  }
  const lines = Object.entries(why).sort().map(([k, w]) => `${k.padEnd(48)} ${(w.n / games).toFixed(1).padStart(5)} a game | ${Object.entries(w.c).sort((x, y) => y[1] - x[1]).map(([q, n]) => `${q} ${((100 * n) / w.n).toFixed(0)}%`).join(', ')}`)
  lines.push(...Object.entries(feed).sort((x, y) => y[1].n - x[1].n).map(([k, f]) => `FEED ${k.padEnd(52)} ${(f.n / games).toFixed(1).padStart(5)} a game, completed ${((100 * f.ok) / f.n).toFixed(0)}%`))
  lines.push(`PASSES NOBODY GOT, a game: ${Object.entries(lost).map(([k, n]) => `${k} ${(n / games).toFixed(1)}`).join(', ')}`, ...nobody)
  if (process.env.AR_OUT) writeFileSync(process.env.AR_OUT, lines.join('\n') + '\n')
  else console.log(lines.join('\n'))
}, 3_600_000)
