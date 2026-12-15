/**
 * Gap measure (dev only, skipped unless GAP_MEASURE=1; owner 2026-12-14: "fix the defensive gap as well so defensman arent
 * miles away"). Nearest defending D to the puck carrier, off the stream only (any version of the engine):
 * the rush as the carrier reaches the red line, their blue line and the top of the circles (and how much faster he is going
 * than the D); settled coverage by where the puck is; neutral-zone regroups; D to the nearest attacker in settled coverage.
 *
 *   GAP_MEASURE=1 GAP_GAMES=10 [GAP_TAG=x] [GAP_SET=TABLE.key=v,...] npx vitest run src/engine/agent/gap.measure.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import { emptyChangeRush, judgeChangeRush } from '@engine/analysis/matchLogic'
import { judgeCarrierPlay } from '@engine/analysis/carrierPlay'
import * as sim from './agentSim'
import * as brain from './brain'
import * as physics from './physics'

it.skipIf(!process.env.GAP_MEASURE)('gap: D to the carrier and to his check', () => {
  const games = Number(process.env.GAP_GAMES ?? 8)
  for (const kv of (process.env.GAP_SET ?? '').split(',').filter(Boolean)) {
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
  const G: Record<string, number[]> = {}
  const closing: number[] = []
  const add = (k: string, v: number): void => void (G[k] ??= []).push(v)
  let free = 0
  let freeOdd = 0
  let entries = 0
  let deep = 0
  let dots = 0
  let dotsFree = 0
  let dotsWide = 0
  const why: Record<string, number> = {}
  const good: string[] = []
  const cr = emptyChangeRush()
  let clear = 0
  for (let g = 0; g < games; g++) {
    const out = sim.agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g })
    judgeChangeRush(out.stream, cr, (id) => res(id as PlayerId)?.position === 'D')
    clear += judgeCarrierPlay(out.stream).breakaways
    let p: FrameEvent | null = null
    let live = false
    let gainT = 0
    let side: boolean | null = null
    let red = -1
    let came: string | null = null
    for (const e of out.stream) {
      if (e.type === 'faceoff') live = true
      if (e.type === 'whistle' || e.type === 'goal' || e.type === 'periodEnd') live = false
      if (e.type !== 'frame') continue
      const q = p
      p = e
      if (!live || !q || playAbsT(e) - playAbsT(q) > 0.3 || e.home.length !== 5 || e.away.length !== 5 || e.puckCarrier === null) continue
      const home = e.home.some((s) => s.player === e.puckCarrier)
      if (home !== side) {
        side = home
        gainT = playAbsT(e)
        red = -1
        came = null
      }
      const a = (home ? 1 : -1) * Math.sign(e.awayGoalie.pos.x || 1)
      const me = (home ? e.home : e.away).find((s) => s.player === e.puckCarrier)
      if (!me) continue
      const was = [...q.home, ...q.away]
      const X = (s: { pos: { x: number; y: number } }): [number, number] => [s.pos.x * 100 * a, s.pos.y * 42.5]
      const [cx, cy] = X(me)
      const V = (s: (typeof was)[number]): number => {
        const w = was.find((z) => z.player === s.player)
        return w ? ((s.pos.x - w.pos.x) * 100 * a) / 0.25 : 0
      }
      const ds = (home ? e.away : e.home).filter((s) => res(s.player as PlayerId)?.position === 'D')
      let nd = Infinity
      let nD = ds[0]
      for (const s of ds) {
        const [x, y] = X(s)
        const d = Math.hypot(x - cx, y - cy)
        if (d < nd) {
          nd = d
          nD = s
        }
      }
      if (!nD) continue
      const any = Math.min(...(home ? e.away : e.home).map((s) => Math.hypot(X(s)[0] - cx, X(s)[1] - cy)))
      const wm = was.find((s) => s.player === me.player)
      const px = wm ? X(wm)[0] : cx
      const cross = (line: number): boolean => q.puckCarrier === me.player && px < line && cx >= line
      const t = playAbsT(e)
      if (cross(0)) {
        add('rush: red line', nd)
        red = nd
      }
      if (cross(25)) {
        entries++
        came = e.puckCarrier as string
        add('rush: blue line', nd)
        closing.push(V(me) - V(nD))
        if (any > 15) free++
        const beaten = ds.filter((s) => X(s)[0] < cx).length
        const atk = (home ? e.home : e.away).filter((s) => X(s)[0] > cx - 15).length
        const def = (home ? e.away : e.home).filter((s) => X(s)[0] > cx - 3).length
        if (any > 15 && atk > def) freeOdd++
        if (nd > 25) {
          deep++
          const k = t - gainT < 4 ? 'turnover under 4 s before' : beaten === 2 ? 'both D up ice of him' : X(nD)[0] - cx > 25 ? 'backed in' : Math.abs(X(nD)[1] - cy) > 22 ? 'other side of the ice' : 'other'
          why[k] = (why[k] ?? 0) + 1
        }
        if (nd < 11 && red > 0 && red < 22 && V(me) > 16 && V(nD) > 10 && good.length < 8) good.push(`seed ${5000 + g} P${e.period} ${(e.t - 4).toFixed(0)}-${(e.t + 4).toFixed(0)} s (gap ${red.toFixed(0)} ft at the red line, ${nd.toFixed(0)} at the blue, carrier ${V(me).toFixed(0)} ft/s, D ${V(nD).toFixed(0)})`)
      }
      if (came !== null && came !== e.puckCarrier) came = null
      if (came !== null && cross(69)) {
        dots++
        came = null
        if (any > 8) dotsFree++
        if (any > 8 && Math.abs(cy) < 24) dotsWide++
      }
      if (cross(54)) add('rush / entry: top of the circles', nd)
      const dNet = Math.hypot(89 - cx, cy)
      if (cx > 27 && t - gainT > 4) {
        const k = Math.abs(cy) > 30 && cx > 45 ? 'settled: carrier on the wall' : cx < 50 ? 'settled: carrier at the point' : cx > 69 || dNet < 25 ? 'settled: carrier low' : ''
        if (k) {
          add(k, nd)
          add(k + ' (nearest of any)', any)
        }
        for (const s of ds) {
          const [x, y] = X(s)
          add('settled: D to the nearest attacker', Math.min(...(home ? e.home : e.away).map((z) => Math.hypot(X(z)[0] - x, X(z)[1] - y))))
        }
      }
      if (Math.abs(cx) < 25 && V(me) < 6) add('neutral-zone regroup', nd)
    }
  }
  const q = (a: number[], u: number): string => ([...a].sort((x, y) => x - y)[Math.floor(u * (a.length - 1))] ?? 0).toFixed(1)
  const lines = [
    `games ${games} ${process.env.GAP_SET ?? ''}: carrier with nobody goal-side (level men beside him included) ${(cr.breakaways / games).toFixed(1)}, clear breakaways ${(clear / games).toFixed(1)}, odd-man rushes ${(cr.oddMan / games).toFixed(1)} a game`,
    `GAP ft, nearest D to the carrier, median / p90: ${Object.keys(G).sort().map((k) => `${k} ${q(G[k]!, 0.5)} / ${q(G[k]!, 0.9)}`).join(' | ')}`,
    `ENTRIES carried in ${(entries / games).toFixed(1)} a game: nobody at all within 15 ft ${((100 * free) / Math.max(1, entries)).toFixed(1)}% (${((100 * freeOdd) / Math.max(1, entries)).toFixed(1)}% with the numbers); the carrier himself gets to the dots on ${((100 * dots) / Math.max(1, entries)).toFixed(0)}%, there with nobody within 8 ft ${((100 * dotsFree) / Math.max(1, dots)).toFixed(0)}% (inside the dots' width ${((100 * dotsWide) / Math.max(1, dots)).toFixed(0)}%); nearest D over 25 ft ${((100 * deep) / Math.max(1, entries)).toFixed(1)}%; carrier faster than the D by ft/s p50 ${q(closing, 0.5)} p90 ${q(closing, 0.9)} | over 25 ft because: ${Object.entries(why).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${((100 * n) / Math.max(1, deep)).toFixed(0)}%`).join(', ')}`,
    ...good.map((s) => '  ' + s)
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/gap${process.env.GAP_TAG ? '-' + process.env.GAP_TAG : ''}.txt`, lines.join('\n') + '\n')
}, 3_600_000)
