/**
 * DEV ONLY (VT30, owner 2026-11: "some shots where the puck isnt near the
 * player who shoots and it goes into the net"): over generated-league agent
 * games, at every shot / missed shot / goal release, how far the SIM's puck
 * (the event's `from`) is from the credited shooter's body (his frame position
 * at the release), and whether a goal's scorer is the man whose shot it was.
 *
 *   SHOT_MEASURE=1 SM_GAMES=96 npx vitest run src/engine/agent/shotAtPuck.measure.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { GameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'

type Frame = Extract<GameEvent, { type: 'frame' }>
const W = (p: { x: number; y: number }) => ({ x: p.x * 100, z: p.y * 42.5 })

it.skipIf(!process.env.SHOT_MEASURE)('shot origin vs shooter (sim stream)', () => {
  const n = Number(process.env.SM_GAMES ?? 12)
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const rows: Array<{ kind: string; d: number; shotType: string; goal: boolean }> = []
  let goals = 0
  let goalNoShot = 0
  let goalOther = 0
  const worst: string[] = []
  for (let k = 0; k < n; k++) {
    const out = agentSimGame(data.teams.get(teams[k % teams.length])!, data.teams.get(teams[(k + 5) % teams.length])!, res, { seed: 940 + k })
    const frames: Array<{ t: number; f: Frame }> = []
    for (const e of out.stream) if (e.type === 'frame') frames.push({ t: playAbsT(e), f: e })
    const at = (id: string, t: number, blade = false): { x: number; z: number } | null => {
      let i = frames.findIndex((x) => x.t > t)
      if (i <= 0) i = frames.length - 1
      const a = frames[i - 1]!
      const b = frames[i]!
      const find = (f: Frame) => [...f.home, ...f.away, f.homeGoalie, f.awayGoalie].find((s) => (s.player as string) === id)
      const pa = find(a.f)
      const pb = find(b.f)
      if (!pa || !pb) return pa ? W(pa.pos) : pb ? W(pb.pos) : null
      const u = Math.max(0, Math.min(1, (t - a.t) / Math.max(1e-6, b.t - a.t)))
      const A = W(pa.pos)
      const B = W(pb.pos)
      const f = (u < 0.5 ? pa : pb).facing
      const x = A.x + (B.x - A.x) * u
      const z = A.z + (B.z - A.z) * u
      return blade && f !== undefined ? { x: x + Math.cos(f) * 2.3, z: z + Math.sin(f) * 2.3 } : { x, z }
    }
    let lastShot: { t: number; shooter: string; from: { x: number; z: number } } | null = null
    for (const e of out.stream) {
      if (e.type === 'shot' || e.type === 'missedShot') {
        const t = playAbsT(e)
        const sh = e.shooter as string
        const from = W(e.from)
        const p = at(sh, t)
        if (p) {
          const d = Math.hypot(from.x - p.x, from.z - p.z)
          rows.push({ kind: e.type, d, shotType: (e as { shotType?: string }).shotType ?? '-', goal: false })
          const pb = at(sh, t, true)
          if (pb) rows.push({ kind: `${e.type}@blade`, d: Math.hypot(from.x - pb.x, from.z - pb.z), shotType: (e as { shotType?: string }).shotType ?? '-', goal: false })
          if (e.type === 'shot') lastShot = { t, shooter: sh, from }
          if (d > 5 && worst.length < 12) worst.push(`g${k} ${e.type} ${sh} ${(e as { shotType?: string }).shotType ?? ''} at ${t.toFixed(2)}: from ${from.x.toFixed(1)},${from.z.toFixed(1)} body ${p.x.toFixed(1)},${p.z.toFixed(1)} = ${d.toFixed(1)} ft`)
        }
      }
      if (e.type === 'goal') {
        goals++
        const t = playAbsT(e)
        const sc = e.scorer as string
        if (!lastShot || t - lastShot.t > 3) { goalNoShot++; continue }
        if (lastShot.shooter !== sc) {
          goalOther++
          if (worst.length < 24) worst.push(`g${k} GOAL credited ${sc} but the shot was ${lastShot.shooter} (${(t - lastShot.t).toFixed(2)} s before)`)
        }
        const p = at(lastShot.shooter, lastShot.t)
        if (p) rows.push({ kind: 'goal', d: Math.hypot(lastShot.from.x - p.x, lastShot.from.z - p.z), shotType: '-', goal: true })
      }
    }
  }
  const lines: string[] = []
  const log = (x: string): void => { lines.push(x); console.log(x) }
  const q = (xs: number[], f: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(f * s.length))] ?? NaN }
  for (const kind of ['shot', 'missedShot', 'goal', 'shot@blade', 'missedShot@blade']) {
    const ds = rows.filter((r) => r.kind === kind).map((r) => r.d)
    log(`${kind}: n ${ds.length} median ${q(ds, 0.5)?.toFixed(2)} p90 ${q(ds, 0.9)?.toFixed(2)} p99 ${q(ds, 0.99)?.toFixed(2)} max ${Math.max(...ds).toFixed(2)} >3ft ${ds.filter((d) => d > 3).length} >5ft ${ds.filter((d) => d > 5).length}`)
  }
  const byType = new Map<string, number[]>()
  for (const r of rows) if (r.kind === 'shot@blade' || r.kind === 'missedShot@blade') byType.set(r.shotType, [...(byType.get(r.shotType) ?? []), r.d])
  for (const [k, ds] of byType) log(`  @blade ${k}: n ${ds.length} median ${q(ds, 0.5)?.toFixed(2)} p90 ${q(ds, 0.9)?.toFixed(2)} max ${Math.max(...ds).toFixed(2)}`)
  log(`goals ${goals}: no shot within 3 s before ${goalNoShot}; credited to someone other than the shooter ${goalOther}`)
  log(worst.join('\n'))
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/shot-measure${process.env.SM_TAG ? '-' + process.env.SM_TAG : ''}.txt`, lines.join('\n') + '\n')
}, 1_800_000)
