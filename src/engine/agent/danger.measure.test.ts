/**
 * Danger measure (dev only, skipped unless DANGER_MEASURE=1; owner 2026-12-14: "they'll get into the slot, but wont shoot until
 * they're closer to the corner" / "still a lot of dumb going offsides"):
 *   - every shot set: where it was decided, where it left (or that it never did), and the chance (xG) at both;
 *   - every time a man has the puck in the slot (inside 35 ft and 22 ft of the middle): what he did with it, lane open or not;
 *   - shots and goals by area; offsides and what made them.
 *
 *   DANGER_MEASURE=1 DANGER_GAMES=10 [DANGER_TAG=x] [DANGER_SET=TABLE.key=v,...] npx vitest run src/engine/agent/danger.measure.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import * as sim from './agentSim'
import * as brain from './brain'
import * as physics from './physics'
import { emptyAgentTelemetry } from './telemetry'

const inSlot = (dx: number, dy: number): boolean => dx > 2 && Math.hypot(dx, dy) < 35 && Math.abs(dy) < 22
const xg = (dx: number, dy: number): number => brain.xgAt(89 - dx, dy, 1)

it.skipIf(!process.env.DANGER_MEASURE)('danger areas: shots decided and released, offsides', () => {
  const games = Number(process.env.DANGER_GAMES ?? 8)
  for (const kv of (process.env.DANGER_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...physics } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const inc = (r: Record<string, number>, k: string, n = 1): void => void (r[k] = (r[k] ?? 0) + n)
  const tm = emptyAgentTelemetry()
  const N: Record<string, number> = {}
  const how: Record<string, number> = {}
  const area: Record<string, [number, number, number]> = {}
  const good: string[] = []
  for (let g = 0; g < games; g++) {
    const out = sim.agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g, agentTelemetry: tm })
    let live = false
    let f: FrameEvent | null = null
    let v: { id: string; t0: number; n: number; open: number; home: boolean; xg: number; p: number; gt: number } | null = null
    let lastPass = -9
    let prevC: string | null = null
    let leftSlot: { id: string; t: number } | null = null
    const end = (k: string): void => {
      if (v) {
        inc(N, 'visits')
        inc(N, 'visit s', v.n / 4)
        inc(N, 'visit open s', v.open / 4)
        inc(how, k)
        if (v.open > 0) inc(N, 'open visits')
        if (v.open > 0 && k === 'shot') inc(N, 'open visits shot')
      }
      v = null
    }
    let lastShot: { area: string; t: number } | null = null
    for (const e of out.stream as any[]) {
      if (e.type === 'faceoff') live = true
      if (e.type === 'whistle' || e.type === 'periodEnd') live = false
      if (e.type === 'goal' && lastShot && playAbsT(e) - lastShot.t < 3) {
        ;(area[lastShot.area] ??= [0, 0, 0])[2]++
        if (lastShot.area === 'slot' && good.length < 12) good.push(`seed ${5000 + g} P${e.period} ${(e.t - 6).toFixed(0)}-${(e.t + 1).toFixed(0)} s`)
      }
      if ((e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') && f) {
        const s = [...f.home, ...f.away].find((q) => q.player === e.shooter)
        if (s) {
          const a = (f.home.includes(s) ? 1 : -1) * Math.sign(f.awayGoalie.pos.x || 1)
          const dx = 89 - s.pos.x * 100 * a
          const dy = s.pos.y * 42.5
          const d = Math.hypot(dx, dy)
          const k = inSlot(dx, dy) ? 'slot' : Math.abs(dy) > 30 || Math.atan2(Math.abs(dy), Math.max(dx, 0.1)) > 0.96 ? 'boards / sharp angle' : d < 45 ? 'circles / mid' : 'point / far'
          const r = (area[k] ??= [0, 0, 0])
          r[0]++
          if (e.type === 'shot' && res(e.shooter as PlayerId)?.position === 'D') inc(N, 'D shots')
          if (e.type === 'shot') {
            r[1]++
            lastShot = { area: k, t: playAbsT(e) }
          }
          if (v && v.id === e.shooter) end('shot')
          else if (leftSlot && leftSlot.id === e.shooter && playAbsT(e) - leftSlot.t < 2.5) inc(N, 'shot after leaving')
          leftSlot = null
        }
      }
      if (e.type === 'pass') lastPass = playAbsT(e)
      if (e.type === 'pass' && v && v.id === e.from) {
        const a = (v.home ? 1 : -1) * Math.sign(f!.awayGoalie.pos.x || 1)
        end((e.b.x - e.a.x) * 100 * a < -3 ? 'pass back' : 'pass forward / across')
      }
      if (e.type !== 'frame') continue
      f = e as FrameEvent
      const c = f.puckCarrier as string | null
      const home = f.home.some((s) => s.player === c)
      const a = (home ? 1 : -1) * Math.sign(f.awayGoalie.pos.x || 1)
      const s = c === null ? null : (home ? f.home : f.away).find((q) => q.player === c)
      if (v && (!live || !s || v.id !== c)) end('lost')
      if (!live || !s) continue
      const dx = 89 - s.pos.x * 100 * a
      const dy = s.pos.y * 42.5
      if (inSlot(dx, dy)) {
        if (!v) inc(N, prevC === c ? 'in carried' : playAbsT(e) - lastPass < 1.6 ? 'in passed' : 'in loose')
        if (!v) v = { id: c!, t0: playAbsT(e), n: 0, open: 0, home, xg: 0, p: f.period, gt: f.t }
        v.n++
        const L = Math.max(1, Math.hypot(dx, dy))
        const shut = (home ? f.away : f.home).some((o) => {
          const ox = 89 - o.pos.x * 100 * a
          const oy = o.pos.y * 42.5
          const u = ((dx - ox) * dx + (dy - oy) * dy) / L
          return u > 2 && u < L - 4 && Math.abs((dx - ox) * dy - (dy - oy) * dx) / L < 2.5
        })
        if (!shut) v.open++
      } else if (v) {
        leftSlot = { id: c!, t: playAbsT(e) }
        end('skated out of it')
      }
      prevC = c
    }
  }
  const n = (k: string): number => N[k] ?? 0
  const pc = (x: number, y: number): string => `${((100 * x) / Math.max(1, y)).toFixed(1)}%`
  const pg = (x: number): string => (x / games).toFixed(1)
  const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)
  const ins = tm.sets.filter((s) => inSlot(s.dx, s.dy))
  const shot = ins.filter((s) => s.end === 'shot')
  const tot = Object.values(area).reduce((x, r) => [x[0] + r[0], x[1] + r[1], x[2] + r[2]] as [number, number, number], [0, 0, 0] as [number, number, number])
  const offs = Object.entries(tm.dbg).filter(([k]) => k.startsWith('off')).sort((x, y) => y[1] - x[1])
  const lines = [
    `games ${games} ${process.env.DANGER_SET ?? ''}`,
    `SETS decided in the slot ${pg(ins.length)} a game: released from inside it ${pc(shot.filter((s) => inSlot(s.rx, s.ry)).length, ins.length)}, released outside it ${pc(shot.filter((s) => !inSlot(s.rx, s.ry)).length, ins.length)}, called off ${pc(ins.filter((s) => s.end === 'off').length, ins.length)}, lost ${pc(ins.filter((s) => s.end === 'lost').length, ins.length)} | xG decided ${mean(ins.map((s) => xg(s.dx, s.dy))).toFixed(3)}, at the release ${mean(shot.map((s) => xg(s.rx, s.ry))).toFixed(3)} | set ${mean(shot.map((s) => s.wait)).toFixed(2)} s | distance ${mean(shot.map((s) => Math.hypot(s.dx, s.dy))).toFixed(1)} -> ${mean(shot.map((s) => Math.hypot(s.rx, s.ry))).toFixed(1)} ft, off the middle ${mean(shot.map((s) => Math.abs(s.dy))).toFixed(1)} -> ${mean(shot.map((s) => Math.abs(s.ry))).toFixed(1)} ft`,
    `ALL SETS ${pg(tm.sets.length)} a game: called off ${pc(tm.sets.filter((s) => s.end === 'off').length, tm.sets.length)}, pulled ${pc(tm.sets.filter((s) => s.end === 'pulled').length, tm.sets.length)}`,
    `PUCK IN THE SLOT ${pg(n('visits'))} times a game, ${(n('visit s') / Math.max(1, n('visits'))).toFixed(2)} s each (${pg(n('visit s'))} s a game, ${pc(n('visit open s'), n('visit s'))} with a clear lane; came by pass ${pc(n('in passed'), n('visits'))}, carried in ${pc(n('in carried'), n('visits'))}, loose ${pc(n('in loose'), n('visits'))}): ${Object.entries(how).sort((x, y) => y[1] - x[1]).map(([k, q]) => `${k} ${pc(q, n('visits'))}`).join(', ')} | with a clear lane at some point: shot ${pc(n('open visits shot'), n('open visits'))} | skated out, then shot within 2.5 s ${pg(n('shot after leaving'))} a game`,
    `ATTEMPTS / on goal / goals by area: ${Object.entries(area).sort((x, y) => y[1][0] - x[1][0]).map(([k, r]) => `${k} ${pc(r[0], tot[0])} / ${pc(r[1], tot[1])} / ${pc(r[2], tot[2])}`).join(' | ')} (D take ${pc(n('D shots'), tot[1])} of them; shots on goal ${pg(tot[1])}, goals ${pg(tot[2])} a game)`,
    `OFFSIDES ${pg(tm.offsides)} a game, delayed ${pg(tm.delayedOffsides)} | ${offs.slice(0, 16).map(([k, q]) => `${k} ${pg(q)}`).join(', ')}`,
    `SLOT GOALS: ${good.join('; ')}`
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/danger${process.env.DANGER_TAG ? '-' + process.env.DANGER_TAG : ''}.txt`, lines.join('\n') + '\n')
}, 3_600_000)
