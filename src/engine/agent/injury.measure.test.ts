/**
 * In-game injuries measure (dev only, skipped unless INJ_MEASURE=1): over INJ_SEEDS seeds, how many games have one,
 * how it happened, and the seconds from the fall to the whistle, getting up and leaving the ice. Games whose plan
 * (shared/inGameInjury.ts) has none are counted, not played (INJ_ALL=1 plays them too).
 *
 *   INJ_MEASURE=1 INJ_SEEDS=240 npx vitest run src/engine/agent/injury.measure.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { rollInGameInjury } from '@engine/shared/inGameInjury'
import { agentSimGame } from './agentSim'

it.skipIf(!process.env.INJ_MEASURE)('in-game injuries: rate, causes, timing', () => {
  const seeds = Number(process.env.INJ_SEEDS ?? 240)
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  let planned = 0
  let left = 0
  const rows: string[] = []
  const causes = new Map<string, number>()
  const bad: string[] = []
  const nums = { wait: [] as number[], whistle: [] as number[], off: [] as number[] }
  let fights = 0
  for (let i = 0; i < seeds; i++) {
    const seed = 5000 + i
    const plan = rollInGameInjury(seed)
    if (plan) planned++
    else if (!process.env.INJ_ALL) continue
    const out = agentSimGame(team(i), team(i + 1), res, { seed })
    const evs = out.stream.filter((e) => e.type === 'injury')
    const own = evs.filter((e) => e.cause !== 'fight')
    fights += evs.length - own.length
    for (const e of evs) if (e.cause === 'fight') rows.push(`seed ${seed} P${e.period} ${e.t} play ${e.playT} FIGHT ${e.severity} whistle ${e.whistleS} up ${e.riseS} go ${e.goS} off ${e.offS} helpers ${e.helpers?.length}`)
    if (own.length > 0) left++
    if (own.length > 1) bad.push(`${seed}: ${own.length} injuries`)
    for (const e of own) {
      causes.set(`${e.cause}/${e.severity}`, (causes.get(`${e.cause}/${e.severity}`) ?? 0) + 1)
      nums.wait.push((e.period - 1) * 1200 + e.t - plan!.atSecond)
      if (e.whistleS !== undefined) nums.whistle.push(e.whistleS)
      if (e.offS !== undefined) nums.off.push(e.offS)
      const gone = e.playT! + (e.offS ?? Infinity) + 0.6
      const next = out.stream.find((f) => f.type === 'periodEnd' && f.playT! >= e.playT!)?.playT ?? Infinity
      for (const f of out.stream) {
        if (f.type !== 'frame' || f.playT! < Math.min(gone, next + 1)) continue
        if ([...f.home, ...f.away].some((s) => s.player === e.player)) { bad.push(`${seed}: back on the ice at ${f.playT}`); break }
      }
      const men = out.playerStats.get(e.player)
      if (!men?.leftGame) bad.push(`${seed}: not marked leftGame`)
      const fo = out.stream.find((f) => f.type === 'faceoff' && f.playT! > e.playT!)
      rows.push(`seed ${seed} P${e.period} ${e.t} play ${e.playT} ${e.cause} ${e.severity} at ${Math.round(e.pos.x * 100)},${Math.round(e.pos.y * 42.5)} whistle ${e.whistleS} up ${e.riseS} go ${e.goS} off ${e.offS} drop ${(fo!.playT! - e.playT!).toFixed(1)} helpers ${e.helpers?.length}`)
    }
    if (plan && own.length === 0) rows.push(`seed ${seed}: planned at ${plan.atSecond}, none`)
  }
  const q = (a: number[], p: number): string => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]!.toFixed(1) : '-')
  const lines = [
    `${seeds} seeds: planned ${planned}, happened ${left} (${((100 * left) / seeds).toFixed(1)}% of games); fight injuries in the games played ${fights}`,
    `causes ${[...causes].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`,
    `after the plan's second p50 ${q(nums.wait, 0.5)} p90 ${q(nums.wait, 0.9)} s; whistle p50 ${q(nums.whistle, 0.5)} p90 ${q(nums.whistle, 0.9)} s; off the ice p50 ${q(nums.off, 0.5)} p90 ${q(nums.off, 0.9)} s`,
    `problems: ${bad.length ? bad.join(' | ') : 'none'}`,
    ...rows
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync('.cache/injuries.txt', lines.join('\n'))
  console.log(lines.slice(0, 4).join('\n'))
}, 3600000)
