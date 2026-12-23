/**
 * Where the shot attempts come from and what became of them (WORK-QUEUE 4c2: too many never reach the net), next to the NHL's.
 *
 *   ATTEMPTS=1 [ATT_GAMES=48] [ATT_SEED=5000] [ATT_LEAGUE=99 | ATT_DB=<a mod's database.json>] [ATT_TAG=x] [ATT_SET=TABLE.key=v,...] npx vitest run src/engine/agent/attempts.measure.test.ts
 *
 * Writes .cache/attempts-<tag>.txt. NHL columns: 64 games of 2023-24 play-by-play, per team-game, shootouts out. Both sides count an
 * attempt once: on goal (goals included), missed (wide, high, iron) or blocked; the share blocked is blocked over all three.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { loadModDatabase, validateModDatabase } from '@data'
import { lookSplit, slotLooks, type SlotLook } from '@engine/analysis/slotLook'
import * as sim from './agentSim'
import * as brain from './brain'
import * as constraints from './constraints'
import { emptyAgentTelemetry, type AgentTelemetry } from './telemetry'

/** NHL, the same 64 games: attempts a team-game by seconds since the draw / since the last attempt (the bins of SINCE). */
const NHL_DRAW = [0.5, 2.2, 1.5, 2.8, 7.1, 12.8, 33.9]
const NHL_PREV = [2.2, 3.7, 3.5, 7.3, 12.5, 15.1, 15.0]

type Log = AgentTelemetry['shotLog'][number]

it.skipIf(!process.env.ATTEMPTS)('shot attempts by where, how pressed, what was in the lane, and outcome', () => {
  const games = Number(process.env.ATT_GAMES ?? 48)
  const seed = Number(process.env.ATT_SEED ?? 5000)
  for (const kv of (process.env.ATT_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...constraints } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = process.env.ATT_DB
    ? loadModDatabase(validateModDatabase(JSON.parse(readFileSync(process.env.ATT_DB, 'utf8'))), { seed: 2029 })
    : generateLeague({ seed: Number(process.env.ATT_LEAGUE ?? 99) })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const logs: Log[] = []
  const looks: SlotLook[] = []
  /** Seconds since the draw, and since the last attempt by either side. */
  const SINCE = [0, 2, 4, 6, 10, 20, 40]
  const sinceDraw = SINCE.map(() => 0)
  const sincePrev = SINCE.map(() => 0)
  const after: Record<string, number> = {}
  const per: Record<string, number[]> = {}
  for (let g = 0; g < games; g++) {
    const tm = emptyAgentTelemetry()
    const out = sim.agentSimGame(team(seed + g), team(seed + g + 1 + (g % 5)), res, { seed: seed + g, agentTelemetry: tm })
    const n: Record<string, number> = { goal: 0, shot: 0, missedShot: 0, blockedShot: 0, pass: 0, hit: 0, penalty: 0, ppGoal: 0, en: 0, takeaway: 0, faceoff: 0, icing: 0 }
    let draw = -99
    let prev = -99
    let lastMine = false
    let lastEnd = ''
    for (const e of out.stream) {
      if (e.type === 'faceoff') draw = e.t
      if (e.type === 'periodEnd') prev = -99
      if (e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') {
        const at = (x: number): number => SINCE.reduce((k, v, i) => (x >= v ? i : k), 0)
        sinceDraw[at(e.t - draw)]!++
        if (prev >= 0) sincePrev[at(e.t - prev)]!++
        const mine = data.teams.get(team(seed + g).id)!.roster.includes(e.shooter as PlayerId)
        if (prev >= 0 && e.t - prev < 4.5) after[`${lastEnd}${mine === lastMine ? '' : ', other end'}`] = (after[`${lastEnd}${mine === lastMine ? '' : ', other end'}`] ?? 0) + 1
        prev = e.t
        lastMine = mine
        lastEnd = e.type === 'shot' ? 'on goal' : e.type === 'missedShot' ? 'missed' : 'blocked'
      }
      if (e.type in n) n[e.type]!++
      if (e.type === 'goal' && e.strength === 'pp') n.ppGoal!++
      if (e.type === 'goal' && e.strength === 'en') n.en!++
    }
    n.icing = tm.icings
    n.attempts = n.shot! + n.missedShot! + n.blockedShot!
    const ls = slotLooks(out.stream)
    n.looks = ls.length
    looks.push(...ls)
    logs.push(...tm.shotLog)
    for (const k in n) (per[k] ??= []).push(n[k]! / (k === 'looks' || k === 'faceoff' || k === 'icing' ? 1 : 2))
  }
  const mean = (a: number[]): number => a.reduce((p, q) => p + q, 0) / a.length
  const se = (a: number[]): number => Math.sqrt(a.reduce((p, q) => p + (q - mean(a)) ** 2, 0) / Math.max(1, a.length - 1) / a.length)
  const pc = (x: number, y: number): string => `${((100 * x) / Math.max(1, y)).toFixed(1)}%`
  const lines = [`games ${games} seeds ${seed}+ league ${process.env.ATT_LEAGUE ?? 99} ${process.env.ATT_SET ?? ''}`]
  lines.push('PER TEAM-GAME (+/- 95%): ' + Object.entries(per).map(([k, a]) => `${k} ${mean(a).toFixed(2)} +/-${(1.96 * se(a)).toFixed(2)}`).join(', '))
  const tot = (k: string): number => mean(per[k]!)
  lines.push(`blocked share ${pc(tot('blockedShot'), tot('attempts'))}, missed share of unblocked ${pc(tot('missedShot'), tot('attempts') - tot('blockedShot'))}, save% ${(1 - (tot('goal') - tot('en')) / (tot('shot') - tot('en'))).toFixed(3)}`)
  const s = lookSplit(looks)
  lines.push(`SLOT LOOKS: ${(s.n / games).toFixed(1)} a game, shot ${pc(s.by.shot, s.n)}, passed back ${pc(s.by['pass back'], s.n)}, wasted ${pc(s.wasted, s.n)}, lost ${pc(s.by.lost, s.n)}`)
  const split = (name: string, f: (l: SlotLook) => string): void => {
    const c: Record<string, number> = {}
    for (const l of looks) c[f(l)] = (c[f(l)] ?? 0) + 1
    lines.push(`  looks by ${name}: ${Object.entries(c).sort((p, q) => q[1] - p[1]).map(([k, v]) => `${k} ${(v / games).toFixed(1)}`).join(', ')}`)
  }
  const bin = (x: number, e: number[]): string => { const i = e.findIndex((v) => x < v); return i < 0 ? `${e[e.length - 1]}+` : `${i ? e[i - 1] : 0}-${e[i]}` }
  split('how', (l) => l.how)
  split('ft out', (l) => bin(l.dist, [12, 20, 28, 35]))
  split('nearest man, ft', (l) => bin(l.room, [6, 8, 10, 14, 20]))
  split('strength', (l) => (l.pp ? 'pp' : 'even'))
  const g2 = games * 2
  const row = (name: string, ls: Log[], nhl = ''): void => {
    const c = (o: Log['out']): number => ls.filter((l) => l.out === o).length
    const on = c('save') + c('goal')
    lines.push(`${name.padEnd(24)} att ${(ls.length / g2).toFixed(1).padStart(5)} | on ${(on / g2).toFixed(1).padStart(5)} miss ${(c('miss') / g2).toFixed(1).padStart(5)} block ${(c('block') / g2).toFixed(1).padStart(5)} goal ${(c('goal') / g2).toFixed(2)} | unblocked that miss ${pc(c('miss'), on + c('miss'))}, press ${(ls.reduce((p, l) => p + l.press, 0) / Math.max(1, ls.length)).toFixed(2)}, lane ${(ls.reduce((p, l) => p + l.lane, 0) / Math.max(1, ls.length)).toFixed(2)}${nhl}`)
  }
  const cut = (name: string, f: (l: Log) => number, edges: number[], nhl?: string[]): void => {
    lines.push(`-- ${name}`)
    for (let i = 0; i + 1 < edges.length; i++) row(`${edges[i]}-${edges[i + 1]}`, logs.filter((l) => f(l) >= edges[i]! && f(l) < edges[i + 1]!), nhl ? ` | ${nhl[i]}` : '')
  }
  const each = (a: number[], nhl: number[]): string => a.map((v, i) => `${SINCE[i]}+ s ${(v / g2).toFixed(1)} (${nhl[i]})`).join(', ')
  lines.push(`ATTEMPTS SINCE THE DRAW, ours (NHL): ${each(sinceDraw, NHL_DRAW)}`)
  lines.push(`ATTEMPTS SINCE THE LAST ONE, ours (NHL): ${each(sincePrev, NHL_PREV)}`)
  lines.push(`WITHIN 4.5 s OF ANOTHER, by what became of that one (NHL on goal 3.5, blocked 1.9, missed 1.3): ${Object.entries(after).map(([k, v]) => `${k} ${(v / g2).toFixed(1)}`).join(', ')}`)
  row('ALL', logs)
  row('even / short', logs.filter((l) => !l.pp))
  row('power play', logs.filter((l) => l.pp))
  row('by a D', logs.filter((l) => l.d))
  row('one-timer', logs.filter((l) => l.ot))
  // (the NHL writes a block where it was blocked, not where it was shot, so its blocks are not split by distance here)
  cut('distance (ft)', (l) => l.dist, [0, 8, 15, 22, 30, 40, 55, 75, 999], ['2.3 0.8', '4.6 2.1', '3.0 1.9', '3.8 1.8', '5.1 2.4', '6.0 2.6', '4.1 2.3', '0.8 0.1'].map((x) => `NHL on, miss ${x}`))
  cut('angle (deg)', (l) => l.ang, [0, 20, 40, 50, 60, 91])
  cut('pressure', (l) => l.press, [0, 0.2, 0.4, 0.6, 0.8, 1.01])
  cut('nearest man (ft)', (l) => l.nearest, [0, 3, 5, 8, 12, 99])
  cut('bodies within 2.5 ft of the lane', (l) => l.bodies, [0, 1, 2, 3, 9])
  cut('lane (share through)', (l) => l.lane, [0, 0.2, 0.4, 0.6, 0.8, 1.01])
  cut('since they won it (s)', (l) => l.poss, [0, 2, 5, 10, 20, 999])
  for (const k of [...new Set(logs.map((l) => l.src))]) row('off ' + k, logs.filter((l) => l.src === k))
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/attempts${process.env.ATT_TAG ? '-' + process.env.ATT_TAG : ''}.txt`, lines.join('\n') + '\n')
}, 3_600_000)
