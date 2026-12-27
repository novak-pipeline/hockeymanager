/**
 * Carrier sway (dev only, skipped unless CS=1; Max, 2026-12-25: with a defender near him the puck carrier "sort of undulates ... rocking
 * back and forth in a pattern"). For every carry, off the stream only: when his path, his speed, his body and the puck across him turn
 * back on themselves, how often three such turns follow each other within a second apiece (a ROCK), with a man near and without, and what
 * he had been told to do at each turn (the carrier trace).
 *
 *   CS=1 [CS_GAMES=8] [CS_FROM=0] [CS_SET=TABLE.key=v,...] [CS_LIST=1] npx vitest run src/engine/agent/carrierSway.measure.test.ts
 */
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import * as sim from './agentSim'
import * as brain from './brain'
import * as physics from './physics'
import * as sway from './puckSway'
import type { CarrierTrace } from './telemetry'

/** Turning points of a series: it has to come back by `amp` to count. */
function turns(v: readonly number[], amp: number): number[] {
  const out: number[] = []
  let hi = 0, lo = 0, dir = 0
  for (let i = 1; i < v.length; i++) {
    if (v[i]! > v[hi]!) hi = i
    if (v[i]! < v[lo]!) lo = i
    if (dir >= 0 && v[hi]! - v[i]! >= amp) { if (dir > 0) out.push(hi); dir = -1; lo = i; hi = i }
    else if (dir <= 0 && v[i]! - v[lo]! >= amp) { if (dir < 0) out.push(lo); dir = 1; hi = i; lo = i }
  }
  return out
}
const wrap = (x: number): number => Math.atan2(Math.sin(x), Math.cos(x))
const unwrap = (v: number[]): number[] => { const o = [v[0]!]; for (let i = 1; i < v.length; i++) o.push(o[i - 1]! + wrap(v[i]! - v[i - 1]!)); return o }

it.skipIf(!process.env.CS)('carrier sway', () => {
  for (const kv of (process.env.CS_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...physics, ...sway } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const from = Number(process.env.CS_FROM ?? 0), games = Number(process.env.CS_GAMES ?? 8)
  const kinds = ['path', 'speed', 'body', 'puck'] as const
  // [near, open]
  const secs = [0, 0], n: Record<string, [number, number]> = {}, rocks: Record<string, [number, number]> = {}, rockS: Record<string, [number, number]> = {}
  for (const k of kinds) { n[k] = [0, 0]; rocks[k] = [0, 0]; rockS[k] = [0, 0] }
  const flips = [0, 0], thinks = [0, 0], why: Record<string, number> = {}, speedWhy: Record<string, number> = {}, list: string[] = []
  const spellLen: number[] = []
  let games60 = 0
  for (let g = from; g < from + games; g++) {
    const tr: CarrierTrace[] = []
    const tm = sim.emptyAgentTelemetry()
    tm.trace = (r) => tr.push(r)
    const out = sim.agentSimGame(data.teams.get(teams[g % teams.length]!)!, data.teams.get(teams[(g + 1) % teams.length]!)!, res, { seed: 5000 + g, agentTelemetry: tm })
    games60++
    // the sim's own track, one record a think (0.25 s), cut where he, the time or the puck breaks
    const carries: CarrierTrace[][] = []
    for (const r of tr) {
      const c = carries[carries.length - 1], p = c?.[c.length - 1]
      if (p && p.id === r.id && r.t - p.t > 0 && r.t - p.t < 0.3) c!.push(r)
      else carries.push([r])
    }
    for (const c of carries) {
      if (c.length < 5) continue
      spellLen.push(c.length / 4)
      // velocity between records
      const vx = c.slice(1).map((r, i) => (r.x - c[i]!.x) * 4), vy = c.slice(1).map((r, i) => (r.y - c[i]!.y) * 4)
      const head = unwrap(vx.map((x, i) => Math.atan2(vy[i]!, x)))
      const near = c.map((r) => (r.oppD < 12 ? 0 : 1))
      for (let i = 1; i < c.length; i++) secs[near[i]!]! += 0.25
      const ser: Record<string, { t: number[]; at: number[] }> = {
        path: { t: turns(head.map((h, i) => (Math.hypot(vx[i]!, vy[i]!) < 3 ? NaN : h)).map((h, i, a) => (Number.isNaN(h) ? a.slice(0, i).reverse().find((q) => !Number.isNaN(q)) ?? head[i]! : h)), 0.21), at: [] },
        speed: { t: turns(c.map((r) => r.v), 3), at: [] },
      }
      for (const k of ['path', 'speed'] as const) {
        const ts = ser[k]!.t
        for (const i of ts) n[k]![near[i]!]!++
        // runs of turns no more than a second apart
        for (let i = 0; i < ts.length;) {
          let j = i
          while (j + 1 < ts.length && ts[j + 1]! - ts[j]! <= 4) j++
          if (j - i >= 2) {
            const w = near[ts[i]!]!
            rocks[k]![w]!++
            rockS[k]![w]! += (ts[j]! - ts[i]!) / 4
            for (let q = i; q <= j; q++) {
              const a = c[Math.max(0, ts[q]! - 1)]!, b = c[Math.min(c.length - 1, ts[q]!)]!
              const key = `${a.why}>${b.why}`
              const into = k === 'path' ? why : speedWhy
              into[key] = (into[key] ?? 0) + 1
            }
            if (process.env.CS_LIST && w === 0) list.push(`${k} g${g} t${c[ts[i]!]!.t.toFixed(2)} ${c[0]!.id}\n` + c.slice(Math.max(0, ts[i]! - 3), ts[j]! + 4).map((r) => `   ${r.t.toFixed(2)} x${(r.x * r.a).toFixed(0)} y${(r.y * r.a).toFixed(0)} v${r.v.toFixed(0)} ${r.why} to ${((Math.atan2(((r.cmdY ?? 0) - r.y) * r.a, ((r.cmdX ?? 0) - r.x) * r.a) * 57.3)).toFixed(0)}deg at ${r.cmdV.toFixed(0)}  opp ${r.oppD.toFixed(1)} ${(((r.oppX ?? 0) - r.x) * r.a).toFixed(0)},${(((r.oppY ?? 0) - r.y) * r.a).toFixed(0)} v${r.oppV.toFixed(0)} ${r.oppJob}`).join('\n'))
          }
          i = j + 1
        }
      }
      for (let i = 1; i < c.length; i++) {
        const p = c[i - 1]!, r = c[i]!
        if (!/^(carry|protect)$/.test(p.why) || !/^(carry|protect)$/.test(r.why)) continue
        thinks[near[i]!]!++
        const d = Math.abs(wrap(Math.atan2((r.cmdY ?? 0) - r.y, (r.cmdX ?? 0) - r.x) - Math.atan2((p.cmdY ?? 0) - p.y, (p.cmdX ?? 0) - p.x)))
        if (d > 0.44) flips[near[i]!]!++
      }
    }
    // the drawn man: facing and the puck across him, off the frames
    let cur: { id: string; t: number; f: number; lat: number; near: number }[] = []
    const flush = (): void => {
      if (cur.length >= 5) for (const [k, s, amp] of [['body', unwrap(cur.map((q) => q.f)), 0.21], ['puck', cur.map((q) => q.lat), 0.8]] as const) {
        const ts = turns(s, amp)
        for (const i of ts) n[k]![cur[i]!.near]!++
        for (let i = 0; i < ts.length;) {
          let j = i
          while (j + 1 < ts.length && cur[ts[j + 1]!]!.t - cur[ts[j]!]!.t <= 1.01) j++
          if (j - i >= 2) { rocks[k]![cur[ts[i]!]!.near]!++; rockS[k]![cur[ts[i]!]!.near]! += cur[ts[j]!]!.t - cur[ts[i]!]!.t }
          i = j + 1
        }
      }
      cur = []
    }
    for (const e of out.stream) {
      if (e.type === 'whistle' || e.type === 'faceoff' || e.type === 'goal') flush()
      if (e.type !== 'frame') continue
      const all = [...e.home.map((s) => ({ s, h: true })), ...e.away.map((s) => ({ s, h: false }))]
      const m = all.find((q) => q.s.player === e.puckCarrier)
      if (!m || m.s.facing === undefined) { flush(); continue }
      if (cur.length && (cur[0]!.id !== (e.puckCarrier as string) || e.t - cur[cur.length - 1]!.t > 0.3 || e.t <= cur[cur.length - 1]!.t)) flush()
      const X = (s: { pos: { x: number; y: number } }): [number, number] => [s.pos.x * 100, s.pos.y * 42.5]
      const [x, y] = X(m.s)
      let near = Infinity
      for (const q of all) if (q.h !== m.h) near = Math.min(near, Math.hypot(X(q.s)[0] - x, X(q.s)[1] - y))
      const hx = Math.cos(m.s.facing), hy = Math.sin(m.s.facing)
      cur.push({ id: e.puckCarrier as string, t: e.t, f: m.s.facing, lat: (e.puck.x * 100 - x) * hy - (e.puck.y * 42.5 - y) * hx, near: near < 12 ? 0 : 1 })
    }
    flush()
  }
  const L = [`${games60} games; carry seconds a game: man within 12 ft ${(secs[0]! / games60).toFixed(0)}, open ${(secs[1]! / games60).toFixed(0)}; mean carry over 1 s ${(spellLen.reduce((a, b) => a + b, 0) / spellLen.length).toFixed(2)} s`]
  L.push('            turns back a minute   rocks a game        seconds a game in a rock   share of carry')
  for (const k of kinds) L.push(`${k.padEnd(8)} near/open  ${n[k]!.map((v, i) => ((v / secs[i]!) * 60).toFixed(1)).join(' / ').padEnd(20)} ${rocks[k]!.map((v) => (v / games60).toFixed(1)).join(' / ').padEnd(20)} ${rockS[k]!.map((v) => (v / games60).toFixed(1)).join(' / ').padEnd(22)} ${rockS[k]!.map((v, i) => ((100 * v) / secs[i]!).toFixed(1) + '%').join(' / ')}`)
  L.push(`new heading (over 25 deg off the last) per look at the ice while carrying: near ${((100 * flips[0]!) / thinks[0]!).toFixed(0)}%, open ${((100 * flips[1]!) / thinks[1]!).toFixed(0)}%`)
  const top = (o: Record<string, number>): string => { const s = Object.values(o).reduce((a, b) => a + b, 0); return Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => `${k} ${((100 * v) / s).toFixed(0)}%`).join(', ') }
  L.push('path rocks, choice before > at each turn: ' + top(why), 'speed rocks: ' + top(speedWhy))
  const text = L.join('\n') + '\n' + list.slice(0, 40).join('\n')
  if (process.env.CS_OUT) writeFileSync(process.env.CS_OUT, text)
  console.log(text)
}, 3_600_000)
