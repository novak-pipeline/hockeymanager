/**
 * Shot-spot measure (dev only, skipped unless SPOT_MEASURE=1; WORK-QUEUE W, 2026-12-22): where shots on goal go
 * on the net (ShotSpot), the save % by spot, the goal mix by spot, the save type, and the league totals the
 * calibration gate reads (goals, shots, save %, rebound-shot share, freezes). Same league and seeds as the
 * agentSim.test.ts NHL-band gate, so before/after numbers compare like for like. Numbers and sources:
 * docs/SHOT-HEIGHT.md.
 *
 *   SPOT_MEASURE=1 SPOT_GAMES=96 [SPOT_TAG=after] npx vitest run src/engine/agent/shotSpot.measure.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame, emptyAgentTelemetry } from './agentSim'
import { SHOT_SPOT } from './shotSpot'

it.skipIf(!process.env.SPOT_MEASURE)('shot spots: shares, save % by spot, league totals', () => {
  const games = Number(process.env.SPOT_GAMES ?? 96)
  // SPOT_OFF=1: the engine before WORK-QUEUE W (flat shots, the old save surfaces and freeze rate)
  if (process.env.SPOT_OFF) SHOT_SPOT.on = false
  for (const kv of (process.env.SPOT_SET ?? '').split(',').filter(Boolean)) {
    const [k, v] = kv.split('=') as [string, string]
    ;(SHOT_SPOT as unknown as Record<string, number>)[k] = Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const tm = emptyAgentTelemetry()
  const inc = (r: Record<string, number>, k: string, n = 1): void => void (r[k] = (r[k] ?? 0) + n)
  const N: Record<string, number> = {}
  const spotShots: Record<string, number> = {}
  const spotGoals: Record<string, number> = {}
  const spotEv: Record<string, number> = {}
  const spotEvGoals: Record<string, number> = {}
  const saveWith: Record<string, number> = {}
  const freezeBy: Record<string, [number, number]> = {}
  const byType: Record<string, Record<string, number>> = {}
  let zMax = 0
  let zSum = 0
  let zN = 0
  for (let i = 0; i < games; i++) {
    const out = agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i, agentTelemetry: tm })
    let lastSave = -99
    let lastShotT = -99
    let shotSpot: string | undefined
    let shotStrength = 'ev'
    for (const e of out.stream) {
      if (e.type === 'frame') {
        if (e.puckZ !== undefined) {
          zMax = Math.max(zMax, e.puckZ)
          zSum += e.puckZ
          zN++
        }
        continue
      }
      if (e.type === 'shot') {
        inc(N, 'shots')
        // (the NHL event proxy, analyze.ts: a shot on goal within 3 s of the previous one)
        if (playAbsT(e) - lastShotT <= 3) inc(N, 'reboundShots')
        lastShotT = playAbsT(e)
        shotSpot = e.spot
        const k = e.spot ?? 'none'
        inc(spotShots, k)
        const ty = e.shotType ?? '?'
        byType[ty] ??= {}
        inc(byType[ty]!, k)
        shotStrength = 'ev'
      } else if (e.type === 'goal') {
        inc(N, 'goals')
        if (e.strength === 'en') inc(N, 'enGoals')
        shotStrength = e.strength
        const k = e.spot ?? shotSpot ?? 'none'
        inc(spotGoals, k)
        if (e.strength === 'ev') {
          inc(spotEvGoals, k)
        }
      } else if (e.type === 'save') {
        inc(N, 'saves')
        lastSave = playAbsT(e)
        void lastSave
        if (!e.rebound) inc(N, 'freezes')
        const k = e.spot ?? shotSpot ?? 'none'
        inc(saveWith, e.saveWith ?? 'none')
        freezeBy[k] ??= [0, 0]
        freezeBy[k]![0]++
        if (!e.rebound) freezeBy[k]![1]++
      } else if (e.type === 'missedShot') inc(N, 'missed')
      else if (e.type === 'blockedShot') inc(N, 'blocked')
      void spotEv
      void shotStrength
    }
  }
  const g2 = games * 2
  const lines: string[] = []
  const shots = N['shots'] ?? 0
  const goals = N['goals'] ?? 0
  const en = N['enGoals'] ?? 0
  lines.push(`games ${games}: goals/team-game ${(goals / g2).toFixed(2)}, shots/team-game ${(shots / g2).toFixed(1)}, sh% ${((100 * goals) / shots).toFixed(1)}, sv% ${(1 - (goals - en) / Math.max(1, shots - en)).toFixed(3)} (no EN)`)
  lines.push(`missed/team-game ${((N['missed'] ?? 0) / g2).toFixed(1)}, blocked/team-game ${((N['blocked'] ?? 0) / g2).toFixed(1)}, rebound-shot share ${((N['reboundShots'] ?? 0) / shots).toFixed(3)}, freeze share of saves ${((N['freezes'] ?? 0) / Math.max(1, N['saves'] ?? 0)).toFixed(3)}`)
  lines.push(`frames with puckZ: ${zN}, mean z ${(zSum / Math.max(1, zN)).toFixed(2)} ft, max ${zMax.toFixed(1)} ft`)
  lines.push('')
  lines.push('| spot | share of shots on goal | goals | share of goals | save % | freeze share of its saves |')
  lines.push('|---|---|---|---|---|---|')
  const keys = ['topGlove', 'topBlocker', 'midGlove', 'midBlocker', 'lowGlove', 'fiveHole', 'lowPad', 'ice', 'none']
  for (const k of keys) {
    const s = spotShots[k] ?? 0
    const g = spotGoals[k] ?? 0
    if (!s && !g) continue
    const fz = freezeBy[k]
    lines.push(`| ${k} | ${((100 * s) / shots).toFixed(1)}% | ${g} | ${((100 * g) / Math.max(1, goals)).toFixed(1)}% | ${s ? (1 - g / s).toFixed(3) : '-'} | ${fz ? (fz[1] / Math.max(1, fz[0])).toFixed(2) : '-'} |`)
  }
  const evG = Object.values(spotEvGoals).reduce((a, b) => a + b, 0)
  const high = ['topGlove', 'topBlocker', 'midGlove', 'midBlocker'].reduce((a, k) => a + (spotEvGoals[k] ?? 0), 0)
  lines.push('')
  lines.push(`5v5-ish (ev) goals above the pads: ${((100 * high) / Math.max(1, evG)).toFixed(1)}% of ${evG}; top glove ${((100 * (spotEvGoals['topGlove'] ?? 0)) / Math.max(1, evG)).toFixed(1)}%, top blocker ${((100 * (spotEvGoals['topBlocker'] ?? 0)) / Math.max(1, evG)).toFixed(1)}%`)
  lines.push(`save type: ${Object.entries(saveWith).map(([k, v]) => `${k} ${((100 * v) / Math.max(1, N['saves'] ?? 0)).toFixed(1)}%`).join(', ')}`)
  lines.push(`rebound surfaces (telemetry): ${Object.entries(tm.dbg).filter(([k]) => k.startsWith('rebound:')).map(([k, v]) => `${k.slice(8)} ${v}`).join(', ')}`)
  lines.push('')
  lines.push('spot mix by shot type (share of that type\'s shots on goal):')
  for (const [ty, r] of Object.entries(byType)) {
    const tot = Object.values(r).reduce((a, b) => a + b, 0)
    lines.push(`  ${ty} (${tot}): ${keys.filter((k) => r[k]).map((k) => `${k} ${((100 * r[k]!) / tot).toFixed(0)}%`).join(', ')}`)
  }
  const txt = lines.join('\n')
  // eslint-disable-next-line no-console
  console.log(txt)
  const dir = process.env.SPOT_OUT ?? 'scratch'
  mkdirSync(dir, { recursive: true })
  writeFileSync(`${dir}/shot-spot-${process.env.SPOT_TAG ?? 'run'}.txt`, txt + '\n')
}, 3_600_000)
