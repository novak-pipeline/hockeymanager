/**
 * Wall-press measure (dev only, skipped unless WALL_MEASURE=1): why a man skates the puck along their
 * wall or round their net for seconds (pace.measure.test.ts: ~104 wall carries over 2 s a game). Read
 * off the carrier flow trace (one record per think): every spell one man has it settled in their zone
 * on the wall (|y| > 30) or behind their net, how long it lasts, how it ends, and - on each think of a
 * spell past 1 s - how far the nearest checker is, whether he is goal-side (between the carrier and the
 * net), what job he has and how fast the carrier is going.
 *
 *   WALL_MEASURE=1 WALL_GAMES=12 npx vitest run src/engine/agent/wallPress.measure.test.ts
 *
 * Games: agentSim.test's NHL-band sample (league 99, team i v i+1, seed 5000+i). WALL_TAG names the output
 * (.cache/wallpress-<tag>.txt); WALL_SET=WALL_PRESS.on=0,... tries a value without editing source.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { AGENT_TUNING, agentSimGame, emptyAgentTelemetry } from './agentSim'
import { PRESS_CLOSE, SLOT_D, SUPPORT_PLAY, WALL_PRESS } from './brain'
import { SPRINT } from './physics'
import type { CarrierTrace } from './telemetry'

const pct = (a: number[], p: number): number => {
  if (a.length === 0) return 0
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!
}

it.skipIf(!process.env.WALL_MEASURE)('wall carries: who is on the carrier', () => {
  const games = Number(process.env.WALL_GAMES ?? 12)
  for (const kv of (process.env.WALL_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [obj, key] = path.split('.') as [string, string]
    const tbl = ({ WALL_PRESS, SUPPORT_PLAY, AGENT_TUNING, PRESS_CLOSE, SPRINT, SLOT_D } as unknown as Record<string, Record<string, number | boolean>>)[obj]
    if (tbl && key in tbl) tbl[key] = typeof tbl[key] === 'boolean' ? v === '1' || v === 'true' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const tr: CarrierTrace[] = []
  const tm = emptyAgentTelemetry()
  tm.trace = (r) => tr.push(r)
  let goals = 0
  let shots = 0
  for (let g = 0; g < games; g++) {
    tm.traceGame = g
    const out = agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g, agentTelemetry: tm })
    for (const e of out.stream) {
      if (e.type === 'goal') goals++
      if (e.type === 'shot') shots++
    }
  }
  const wallArea = (r: CarrierTrace): string | null => {
    const adv = r.x * r.a
    if (adv < 30) return null
    if (adv > 89) return 'behind'
    if (Math.abs(r.y) > 30) return 'wall'
    return null
  }
  // spells: consecutive records, same game and carrier, in a wall area
  type Spell = { area: string; recs: CarrierTrace[] }
  const spells: Spell[] = []
  let cur: Spell | null = null
  for (const r of tr) {
    const ar = wallArea(r)
    const last = cur?.recs[cur.recs.length - 1]
    if (cur && last && (r.game !== last.game || r.id !== last.id || r.t - last.t > 0.35 || ar === null)) {
      spells.push(cur)
      cur = null
    }
    if (ar === null) continue
    if (!cur) cur = { area: ar, recs: [] }
    cur.recs.push(r)
  }
  if (cur) spells.push(cur)
  const lines: string[] = []
  for (const area of ['wall', 'behind']) {
    const sp = spells.filter((s) => s.area === area)
    const lens = sp.map((s) => s.recs[s.recs.length - 1]!.t - s.recs[0]!.t)
    const long = sp.filter((_, i) => lens[i]! > 2)
    const ends: Record<string, number> = {}
    for (const s of long) {
      const w = s.recs[s.recs.length - 1]!.why
      ends[w] = (ends[w] ?? 0) + 1
    }
    const oppD: number[] = []
    const cv: number[] = []
    const ov: number[] = []
    const ocd: number[] = []
    const ocv: number[] = []
    const acts: Record<string, number> = {}
    let goalSide = 0
    let within6 = 0
    let n = 0
    const job: Record<string, number> = {}
    for (const s of sp) {
      const t0 = s.recs[0]!.t
      for (const r of s.recs) {
        if (r.t - t0 < 1) continue
        n++
        oppD.push(r.oppD)
        cv.push(r.v)
        ov.push(r.oppV)
        ocd.push(r.oppCmdD)
        ocv.push(r.oppCmdV)
        const ak = (r.oppAct || '-') + (r.oppStun > 0 ? '+stun' : '') + (r.oppHit ? '+hit' : '')
        acts[ak] = (acts[ak] ?? 0) + 1
        if (r.oppD < 6) within6++
        // goal-side: nearer their net along the line from the carrier to it
        const nx = r.a * 89
        const dC = Math.hypot(nx - r.x, r.y)
        const dO = Math.hypot(nx - (r.oppX ?? 0), r.oppY ?? 0)
        if (dO < dC - 1) goalSide++
        job[r.oppJob] = (job[r.oppJob] ?? 0) + 1
      }
    }
    lines.push(
      `${area.toUpperCase()} spells ${(sp.length / games).toFixed(1)} a game, over 2 s ${(long.length / games).toFixed(1)} (mean ${(lens.filter((l) => l > 2).reduce((a, b) => a + b, 0) / Math.max(1, long.length)).toFixed(2)} s), length p50 ${pct(lens, 0.5).toFixed(2)} p90 ${pct(lens, 0.9).toFixed(2)}`,
      `  long spells end on: ${Object.entries(ends).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / games).toFixed(1)}`).join(', ')}`,
      `  thinks past 1 s (${n}): nearest checker ft p25 ${pct(oppD, 0.25).toFixed(1)} p50 ${pct(oppD, 0.5).toFixed(1)} p75 ${pct(oppD, 0.75).toFixed(1)} | within 6 ft ${((100 * within6) / Math.max(1, n)).toFixed(0)}% | goal-side ${((100 * goalSide) / Math.max(1, n)).toFixed(0)}% | carrier ft/s p50 ${pct(cv, 0.5).toFixed(1)}`,
      `  checker ft/s p50 ${pct(ov, 0.5).toFixed(1)} | his target is ft from the carrier p50 ${pct(ocd, 0.5).toFixed(1)} p75 ${pct(ocd, 0.75).toFixed(1)} | told ft/s p50 ${pct(ocv, 0.5).toFixed(1)} | his act: ${Object.entries(acts).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${((100 * v) / Math.max(1, n)).toFixed(0)}%`).join(', ')}`,
      `  checker's job: ${Object.entries(job).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${((100 * v) / Math.max(1, n)).toFixed(0)}%`).join(', ')}`,
    )
  }
  lines.push(`per game: goals ${(goals / games).toFixed(2)} shots ${(shots / games).toFixed(1)} | WALL_PRESS ${JSON.stringify(WALL_PRESS)}`)
  mkdirSync('.cache', { recursive: true })
  writeFileSync(join('.cache', `wallpress${process.env.WALL_TAG ? '-' + process.env.WALL_TAG : ''}.txt`), lines.join('\n') + '\n')
  // eslint-disable-next-line no-console
  console.log(lines.join('\n'))
}, 3_600_000)
