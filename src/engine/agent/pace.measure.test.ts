/**
 * Pace measure (dev only, skipped unless PACE_MEASURE=1): how fast the game moves while the puck is in
 * an end zone, in the terms a viewer feels and a broadcast clip can be read in: how fast the ten skaters
 * are moving, how long one man has the puck before it moves on, and how often the puck changes sticks.
 *
 *   PACE_MEASURE=1 PACE_GAMES=8 npx vitest run src/engine/agent/pace.measure.test.ts
 *
 * Writes .cache/pace.txt. Speeds are from consecutive stream frames (4 a second).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import { AGENT_TUNING, BURST, MOMENTUM_PUSH, agentSimGame } from './agentSim'
import { PHYS, SPRINT, capsFor } from './physics'
import { PERSONA, PRESS_CLOSE, SLOT_D, SURGE, TEMPO, WALL_PRESS } from './brain'

const pct = (a: number[], p: number): number => {
  if (a.length === 0) return 0
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!
}

it.skipIf(!process.env.PACE_MEASURE)('pace of play in the end zones', () => {
  const games = Number(process.env.PACE_GAMES ?? 8)
  // PACE_SET=k=0.01,afterS=1 tries tempo values without editing source
  for (const kv of (process.env.PACE_SET ?? '').split(',').filter(Boolean)) {
    const [k, v] = kv.split('=')
    // (TABLE.key=v reaches the wall press and the finish too: PACE_SET=WALL_PRESS.passK=0.06,AGENT_TUNING.finishK=1)
    const [tn, tk] = k!.includes('.') ? k!.split('.') : ['TEMPO', k!]
    const tbl = ({ TEMPO, WALL_PRESS, AGENT_TUNING, BURST, MOMENTUM_PUSH, PERSONA, SPRINT, SLOT_D, SURGE, PRESS_CLOSE, PHYS } as unknown as Record<string, Record<string, number | boolean>>)[tn!]
    if (tbl) tbl[tk!] = tk === 'on' ? v === '1' : Number(v)
  }
  let goals = 0
  let allShots = 0
  let give = 0
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const speeds: number[] = []
  const speedsNear: number[] = []
  const carrierSpeeds: number[] = []
  const touches: number[] = []
  const looseSpeeds: number[] = []
  const nearOpp: number[] = []
  let ozS = 0
  // long touches (over 2 s): where, and how fast the man was going
  const longBy: Record<string, { n: number; s: number; v: number }> = {}
  let heldS = 0
  let changes = 0
  let passes = 0
  let shots = 0
  // speed changes, all live ice: share of skater time at 85%+ of his top speed, bursts (from under half his top to
  // 80%+ of it within 2 s; one per man per 3 s) per skater-minute
  const topOf = new Map<string, number>()
  const top = (id: string): number => {
    let t = topOf.get(id)
    if (t === undefined) topOf.set(id, (t = capsFor(res(id as PlayerId)).top))
    return t
  }
  let skS = 0
  let atTopS = 0
  let ozSkS = 0
  let ozTopS = 0
  let bursts = 0
  // accelerations (a gain of 8+ ft/s within 1 s; one per man per 2 s), 20+ / 22+ mph bursts (the scorecard's
  // hysteresis: a new one after dropping under 18 / 20 mph), and the skater-games they are counted over
  let accels = 0
  let b20 = 0
  let b22 = 0
  let skaterGames = 0
  const accSamples: number[] = []
  const accUp: number[] = []
  const accDown: number[] = []
  const latSamples: number[] = []
  for (let g = 0; g < games; g++) {
    const hist = new Map<string, number[]>()
    const lastBurst = new Map<string, number>()
    const lastAcc = new Map<string, number>()
    const in20 = new Set<string>()
    const in22 = new Set<string>()
    const lastV = new Map<string, number>()
    const lastVec = new Map<string, { x: number; y: number }>()
    const seen = new Set<string>()
    let pf: FrameEvent | null = null
    const out = agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g })
    let prev: FrameEvent | null = null
    let holder: string | null = null
    let since = 0
    let vSum = 0
    let vN = 0
    let area = ''
    let lastOzT = -1
    for (const e of out.stream) {
      if (e.type === 'goal') goals++
      if (e.type === 'shot') allShots++
      if (e.type === 'giveaway') give++
      if (e.type === 'pass' || e.type === 'shot') {
        if (playAbsT(e) - lastOzT < 0.6) {
          if (e.type === 'pass') passes++
          else shots++
        }
        continue
      }
      if (e.type !== 'frame') continue
      const t = playAbsT(e)
      const dt = prev ? t - playAbsT(prev) : 0
      if (pf && t - playAbsT(pf) > 0.2 && t - playAbsT(pf) < 0.3) {
        const d2 = t - playAbsT(pf)
        for (const [now, was] of [[e.home, pf.home], [e.away, pf.away]] as const) {
          for (const s of now) {
            const w = was.find((q) => q.player === s.player)
            if (!w) continue
            const v = Math.hypot((s.pos.x - w.pos.x) * 100, (s.pos.y - w.pos.y) * 42.5) / d2
            if (v > 45) continue
            const id = s.player as string
            const tp = top(id)
            skS += d2
            if (v >= 0.85 * tp) atTopS += d2
            // (in an end zone, puck and man, as the rink-lab tracking was)
            if (Math.abs(e.puck.x * 100) > 25 && Math.abs(s.pos.x * 100) > 25 && Math.sign(e.puck.x) === Math.sign(s.pos.x)) {
              ozSkS += d2
              if (v >= 0.85 * tp) ozTopS += d2
            }
            const h = hist.get(id) ?? []
            if (h.length > 0 && v >= 0.8 * tp && Math.min(...h) < 0.5 * tp && t - (lastBurst.get(id) ?? -99) > 3) {
              bursts++
              lastBurst.set(id, t)
            }
            if (h.length >= 4 && v - Math.min(...h.slice(-4)) >= 8 && t - (lastAcc.get(id) ?? -99) > 2) {
              accels++
              lastAcc.set(id, t)
            }
            const lv = lastV.get(id)
            if (lv !== undefined) {
              accSamples.push(Math.abs(v - lv) / d2)
              if (v > lv) accUp.push((v - lv) / d2)
              else accDown.push((lv - v) / d2)
            }
            lastV.set(id, v)
            // lateral (turning) acceleration: speed x the heading's turn rate, both legs over 2 ft/s... measured above 8 ft/s
            {
              const vx = ((s.pos.x - w.pos.x) * 100) / d2
              const vy = ((s.pos.y - w.pos.y) * 42.5) / d2
              const pv = lastVec.get(id)
              if (pv && v > 8 && Math.hypot(pv.x, pv.y) > 8) {
                let dA = Math.atan2(vy, vx) - Math.atan2(pv.y, pv.x)
                while (dA > Math.PI) dA -= 2 * Math.PI
                while (dA < -Math.PI) dA += 2 * Math.PI
                latSamples.push((v * Math.abs(dA)) / d2)
              }
              lastVec.set(id, { x: vx, y: vy })
            }
            seen.add(id)
            const mph = v / 1.4667
            if (mph >= 20 && !in20.has(id)) {
              b20++
              in20.add(id)
            } else if (mph < 18) in20.delete(id)
            if (mph >= 22 && !in22.has(id)) {
              b22++
              in22.add(id)
            } else if (mph < 20) in22.delete(id)
            h.push(v)
            if (h.length > 8) h.shift()
            hist.set(id, h)
          }
        }
      } else if (pf) {
        hist.clear()
        lastV.clear()
        lastVec.clear()
      }
      pf = e
      const oz = Math.abs(e.puck.x * 100) > 30
      // live play only: consecutive frames a quarter second apart
      if (prev && dt > 0.2 && dt < 0.3 && oz) {
        ozS += dt
        lastOzT = t
        const px = e.puck.x * 100
        const py = e.puck.y * 42.5
        for (const [now, was] of [[e.home, prev.home], [e.away, prev.away]] as const) {
          for (const s of now) {
            const w = was.find((q) => q.player === s.player)
            if (!w) continue
            const v = Math.hypot((s.pos.x - w.pos.x) * 100, (s.pos.y - w.pos.y) * 42.5) / dt
            if (v > 45) continue
            speeds.push(v)
            if (Math.hypot(s.pos.x * 100 - px, s.pos.y * 42.5 - py) < 25) speedsNear.push(v)
            // spacing (rink-lab tracking of 8 NHL games: nearest other skater p10 7.5, p50 17.3, p90 33.8 ft)
            {
              const opp = now === e.home ? e.away : e.home
              let nd = Infinity
              for (const o of opp) nd = Math.min(nd, Math.hypot((o.pos.x - s.pos.x) * 100, (o.pos.y - s.pos.y) * 42.5))
              if (nd < Infinity) nearOpp.push(nd)
            }
            if (e.puckCarrier === s.player) {
              carrierSpeeds.push(v)
              vSum += v
              vN++
              const ax = Math.abs(s.pos.x * 100)
              const ay = Math.abs(s.pos.y * 42.5)
              area = ax > 89 ? 'behind the net' : ay > 33 ? 'on the wall' : ax < 62 ? 'at the point' : ay < 16 ? 'slot' : 'circles'
              // (which end: his own or theirs - home attacks toward the away goalie)
              const atk = (now === e.home ? 1 : -1) * Math.sign(e.awayGoalie.pos.x || 1)
              area += s.pos.x * atk > 0 ? ' (their end)' : ' (own end)'
            }
          }
        }
        if (e.puckCarrier === null && prev.puckCarrier === null) {
          const v = Math.hypot((e.puck.x - prev.puck.x) * 100, (e.puck.y - prev.puck.y) * 42.5) / dt
          if (v > 3 && v < 160) looseSpeeds.push(v)
        }
        const c = (e.puckCarrier as string | null) ?? null
        if (c !== holder) {
          if (holder !== null) {
            const len = t - since
            touches.push(len)
            heldS += len
            if (len > 2 && vN > 0) {
              const b = (longBy[area] ??= { n: 0, s: 0, v: 0 })
              b.n++
              b.s += len
              b.v += vSum / vN
            }
          }
          vSum = 0
          vN = 0
          if (c !== null) changes++
          holder = c
          since = t
        }
      } else if (!oz || !prev || dt >= 0.3) {
        holder = null
      }
      prev = e
    }
    skaterGames += seen.size
  }
  const f1 = (x: number): string => x.toFixed(1)
  const lines = [
    `games ${games}: end-zone live play ${(ozS / games / 60).toFixed(1)} min a game`,
    `all skaters ft/s: p25 ${f1(pct(speeds, 0.25))} median ${f1(pct(speeds, 0.5))} p75 ${f1(pct(speeds, 0.75))} p90 ${f1(pct(speeds, 0.9))} mean ${f1(speeds.reduce((a, b) => a + b, 0) / Math.max(1, speeds.length))} | under 5: ${(100 * speeds.filter((v) => v < 5).length / Math.max(1, speeds.length)).toFixed(0)}% over 15: ${(100 * speeds.filter((v) => v > 15).length / Math.max(1, speeds.length)).toFixed(0)}% over 20: ${(100 * speeds.filter((v) => v > 20).length / Math.max(1, speeds.length)).toFixed(0)}%`,
    `skaters within 25 ft of the puck ft/s: p25 ${f1(pct(speedsNear, 0.25))} median ${f1(pct(speedsNear, 0.5))} p75 ${f1(pct(speedsNear, 0.75))} p90 ${f1(pct(speedsNear, 0.9))} | under 5: ${(100 * speedsNear.filter((v) => v < 5).length / Math.max(1, speedsNear.length)).toFixed(0)}%`,
    `the carrier ft/s: p25 ${f1(pct(carrierSpeeds, 0.25))} median ${f1(pct(carrierSpeeds, 0.5))} p75 ${f1(pct(carrierSpeeds, 0.75))} | under 5: ${(100 * carrierSpeeds.filter((v) => v < 5).length / Math.max(1, carrierSpeeds.length)).toFixed(0)}%`,
    `one man's touch s: p25 ${pct(touches, 0.25).toFixed(2)} median ${pct(touches, 0.5).toFixed(2)} p75 ${pct(touches, 0.75).toFixed(2)} p90 ${pct(touches, 0.9).toFixed(2)}`,
    `per 10 s of end-zone play: new carriers ${f1(changes / ozS * 10)} passes ${f1(passes / ozS * 10)} shots ${f1(shots / ozS * 10)}`,
    `long touches (over 2 s) by where: ${Object.entries(longBy).sort((a, b) => b[1].s - a[1].s).map(([k, b]) => `${k} ${(b.n / games).toFixed(0)} a game, ${(100 * b.s / Math.max(1, heldS)).toFixed(0)}% of held time, mean ${(b.s / b.n).toFixed(1)} s at ${(b.v / b.n).toFixed(0)} ft/s`).join(' | ')}`,
    `per game: goals ${(goals / games).toFixed(2)} shots ${(allShots / games).toFixed(1)} giveaways ${(give / games).toFixed(1)} | TEMPO ${JSON.stringify(TEMPO)} | WALL_PRESS ${JSON.stringify(WALL_PRESS)} finishK ${AGENT_TUNING.finishK}`,
    `SPEED CHANGES (all live ice): at 85%+ of his top ${(100 * atTopS / Math.max(1, skS)).toFixed(1)}% of skater time (in an end zone ${(100 * ozTopS / Math.max(1, ozSkS)).toFixed(1)}%; rink-lab NHL 7.6% of time at 85%+ of own top) | bursts ${(bursts / Math.max(1, skS / 60)).toFixed(2)} per skater-minute | accelerations (8+ ft/s gained within 1 s) ${(accels / Math.max(1, skS / 60)).toFixed(2)} per skater-minute | accel ft/s2 (frame to frame) p50 ${pct(accSamples, 0.5).toFixed(1)} p90 ${pct(accSamples, 0.9).toFixed(1)}, speeding up p90 ${pct(accUp, 0.9).toFixed(1)}, slowing p90 ${pct(accDown, 0.9).toFixed(1)} p99 ${pct(accDown, 0.99).toFixed(1)}, lateral (over 8 ft/s) p90 ${pct(latSamples, 0.9).toFixed(1)} p99 ${pct(latSamples, 0.99).toFixed(1)} (rink-lab NHL, 8 games: best 1 s gain p90 15 ft/s, loss p90 15.5 ft/s, turns 27-30 typical, p90 39-43) | 20+ mph bursts ${(b20 / Math.max(1, skaterGames)).toFixed(2)} / 22+ ${(b22 / Math.max(1, skaterGames)).toFixed(2)} per skater-game (scorecard bands 0.3-3 / 0.02-0.6) | BURST ${JSON.stringify(BURST)} SPRINT ${JSON.stringify(SPRINT)}`,
    `end-zone spacing, nearest opponent ft: p10 ${f1(pct(nearOpp, 0.1))} p50 ${f1(pct(nearOpp, 0.5))} p90 ${f1(pct(nearOpp, 0.9))} (rink-lab NHL, nearest other skater: 7.5 / 17.3 / 33.8)`,
    `loose puck ft/s: median ${f1(pct(looseSpeeds, 0.5))} p75 ${f1(pct(looseSpeeds, 0.75))} p90 ${f1(pct(looseSpeeds, 0.9))}`,
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync(process.env.PACE_TAG ? `.cache/pace-${process.env.PACE_TAG}.txt` : '.cache/pace.txt', lines.join(String.fromCharCode(10)) + String.fromCharCode(10))
}, 3_600_000)
