/**
 * How the side without the puck defends (dev only, skipped unless DF=1; Max's recorded notes of 2026-12-25, part B): off the event stream,
 * the carries through a man's own crease, the stick checks and what came of them, the fouls they cost, how many men go at one carrier.
 *
 *   DF=1 [DF_GAMES=30] [DF_FROM=0] [DF_SET=TABLE.key=v,...] [DF_LIST=<file.txt>] DF_OUT=<file.jsonl> npx vitest run src/engine/agent/defending.measure.test.ts
 *   DF=read DF_IN=<a.jsonl,b.jsonl;c.jsonl> npx vitest run ...: one column per ';' group, mean of a game
 */
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { playAbsT } from '@domain/streamTime'
import { generateLeague } from '@data/generate'
import * as sim from './agentSim'
import * as brain from './brain'
import * as constraints from './constraints'
import * as physics from './physics'

type Rec = Record<string, number>

it.skipIf(!process.env.DF || process.env.DF === 'read')('defending', () => {
  for (const kv of (process.env.DF_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [tn, k] = path.split('.') as [string, string]
    const t = ({ ...sim, ...brain, ...physics, ...constraints } as unknown as Record<string, Record<string, number | boolean>>)[tn]
    if (!t || !(k in t)) throw new Error(`unknown ${path}`)
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const from = Number(process.env.DF_FROM ?? 0), games = Number(process.env.DF_GAMES ?? 30)
  for (let g = from; g < from + games; g++) {
    const home = data.teams.get(teams[g % teams.length]!)!, away = data.teams.get(teams[(g + 1) % teams.length]!)!
    const tm = sim.emptyAgentTelemetry()
    const out = sim.agentSimGame(home, away, res, { seed: 810_000 + g, agentTelemetry: tm })
    const r: Rec = { g }
    const inc = (k: string, n = 1): void => { r[k] = Math.round(((r[k] ?? 0) + n) * 1000) / 1000 }
    const homeIds = new Set<string>(home.roster as string[])
    const pos = new Map<string, string>([...data.players].map(([id, p]) => [id as string, p.position]))
    let draw: { t: number; period: number; defHome: boolean } | null = null
    const along = new Map<string, number>()
    let lastC: { id: string; x: number; y: number } | null = null, counted = false
    let inCrease = '', prevId: string | null = null, prevT = -1, prevP = 0
    for (const e of out.stream) {
      if (e.type === 'penalty') {
        inc('pen:' + e.infraction)
        // a foul on a man: how long the play went on
        const f = (e as { fouled?: { playT: number } }).fouled
        if (f) { const s0 = playAbsT(e) - f.playT; inc('fouls on a man'); if (s0 < 0.3) inc('fouls whistled at once'); inc('fouls: play went on, s', s0) }
      }
      if (e.type === 'pokeCheck') { inc('stick'); inc('stick:' + ((e as { move?: string }).move ?? 'poke')); if (e.success) inc('stickWon') }
      if (e.type === 'takeaway' || e.type === 'hit' || e.type === 'goal' || e.type === 'shot' || e.type === 'faceoff' || e.type === 'giveaway') inc(e.type)
      if (e.type === 'pass') prevId = null
      if (e.type === 'faceoff') {
        const ax = e.pos.x * 100 * (e.period % 2 === 1 ? 1 : -1)
        // the side whose own end it is lost it: who has gone out to their points 2.5 s on
        const defHome = ax < 0
        draw = Math.abs(ax) > 30 && homeIds.has(e.loser as string) === defHome ? { t: e.t, period: e.period, defHome } : null
      }
      if (e.type === 'whistle' || e.type === 'periodEnd' || e.type === 'goal') draw = null
      if (e.type !== 'frame') continue
      if (draw && e.period === draw.period && e.t >= draw.t + 2.5) {
        const D = draw.defHome ? e.home : e.away, O = draw.defHome ? e.away : e.home
        const sgn = (draw.defHome ? -1 : 1) * (e.period % 2 === 1 ? 1 : -1)
        draw = null
        if (D.length === O.length && D.length === 5) {
          inc('lostDraw')
          const pts = O.filter((b) => b.pos.x * 100 * sgn > 22).sort((p, q) => p.pos.x * sgn - q.pos.x * sgn).slice(0, 2)
          for (const p of pts) {
            const near = [...D].sort((q, w) => Math.hypot((q.pos.x - p.pos.x) * 100, (q.pos.y - p.pos.y) * 42.5) - Math.hypot((w.pos.x - p.pos.x) * 100, (w.pos.y - p.pos.y) * 42.5))[0]!
            inc('ptMen')
            inc('ptGapFt', Math.hypot((near.pos.x - p.pos.x) * 100, (near.pos.y - p.pos.y) * 42.5))
            if (pos.get(near.player as string) === 'D') inc('ptByD')
          }
          for (const b of D) if (pos.get(b.player as string) === 'D') inc('dManDepthFt', Math.hypot(b.pos.x * 100 * sgn - 89, b.pos.y * 42.5) / 2)
        }
      }
      const dt = e.period === prevP ? Math.min(0.3, Math.max(0, e.t - prevT)) : 0
      prevT = e.t
      prevP = e.period
      const id = e.puckCarrier as string | null
      const isHome = id !== null && homeIds.has(id)
      const me = isHome ? e.home : e.away, opp = isHome ? e.away : e.home
      const heldBefore = prevId
      prevId = id
      const c = id === null ? undefined : me.find((b) => (b.player as string) === id)
      if (!c) { inCrease = ''; continue }
      const a = (isHome ? 1 : -1) * (e.period % 2 === 1 ? 1 : -1)
      const cx = c.pos.x * 100 * a, cy = c.pos.y * 42.5, px = e.puck.x * 100 * a, py = e.puck.y * 42.5
      const inside = (x: number, y: number): boolean => x > -89 && Math.abs(y) < 4 && Math.hypot(x + 89, y) < 6
      const bodyIn = inside(cx, cy), puckIn = inside(px, py), mouth = px < -89 && px > -92.4 && Math.abs(py) < 3
      if (bodyIn || puckIn || mouth) {
        if (bodyIn) inc('creaseBodyS', dt)
        if (puckIn) inc('creasePuckS', dt)
        if (inCrease !== id) {
          inc('creaseCarries')
          if (heldBefore === id) inc('creaseCarriedIn')
          if (process.env.DF_LIST) appendFileSync(process.env.DF_LIST, `${heldBefore === id ? 'IN ' : ''}g${g} P${e.period} ${e.t.toFixed(2)} ${c.role ?? ''} body ${cx.toFixed(1)},${cy.toFixed(1)} puck ${px.toFixed(1)},${py.toFixed(1)}\n`)
        }
        if (mouth) inc('mouth')
        inCrease = id!
      } else inCrease = ''
      // --- the men on him (his own half of the ice apart from ours)
      if (me.length !== opp.length) continue
      // DRAGGED: two men (or more) have both gone along with the same skating carrier for `dragS` and more
      const v = lastC && lastC.id === id && dt > 0 ? Math.hypot(cx - lastC.x, cy - lastC.y) / dt : 0
      if (!lastC || lastC.id !== id) { along.clear(); counted = false }
      if (dt > 0 || !lastC || lastC.id !== id) lastC = { id: id!, x: cx, y: cy }
      if (dt > 0) {
        for (const b of opp) {
          const k = b.player as string
          const dd = Math.hypot(b.pos.x * 100 * a - cx, b.pos.y * 42.5 - cy)
          if (dd < 11) along.set(k, (along.get(k) ?? 0) + (v > 6 ? dt : 0))
          else along.delete(k)
        }
        for (const k of [...along.keys()]) if (!opp.some((b) => (b.player as string) === k)) along.delete(k)
        const both = [...along].filter(([, s0]) => s0 >= 1.25)
        if (both.length >= 2) {
          const zn = cx > 25 ? 'dz' : cx < -25 ? 'fc' : 'nz'
          inc('draggedS:' + zn, dt)
          if (!counted) {
            counted = true
            inc('dragged:' + zn)
            if (zn === 'dz') for (const [k] of both) { const b = opp.find((q) => (q.player as string) === k)!; inc('drag ' + (b.role ?? '-') + ' ' + (b.job ?? '-').replace(/:.*/, ''), 1) }
            if (process.env.DF_LIST) appendFileSync(process.env.DF_LIST, `drag g${g} P${e.period} ${e.t.toFixed(2)} ${zn} v${v.toFixed(0)} at ${cx.toFixed(0)},${cy.toFixed(0)} | ${both.map(([k]) => { const b = opp.find((q) => (q.player as string) === k)!; return `${pos.get(k)} ${b.role}/${(b.job ?? '').replace(/:.*/, '')} ${(b.pos.x * 100 * a - cx).toFixed(0)},${(b.pos.y * 42.5 - cy).toFixed(0)}` }).join(' ')}\n`)
          }
        }
      }
      // THE HOUSE: their men without the puck in the box (46 to 85 ft up ice, 22 ft either side), settled at even strength; how far the nearest of ours is
      if (cx > 30 && opp.length === 5) {
        const pz = cx > 80 ? 'behind' : Math.abs(cy) > 27 ? (cx > 48 ? 'half wall' : 'point') : cx < 50 ? 'point' : 'middle'
        for (const b of me) {
          if (b === c) continue
          const bx = b.pos.x * 100 * a, by = b.pos.y * 42.5
          if (bx < 46 || bx > 85 || Math.abs(by) > 22) continue
          const n = opp.map((o) => ({ o, d: Math.hypot(o.pos.x * 100 * a - bx, o.pos.y * 42.5 - by) })).sort((p, q) => p.d - q.d)[0]!
          const band = Math.hypot(89 - bx, by) < 20 ? 'low' : Math.hypot(89 - bx, by) < 33 ? 'mid' : 'high'
          inc('box s, ' + band, dt)
          inc('box s, puck ' + pz, dt)
          if (n.d > 9) {
            inc('box free s, ' + band, dt)
            inc('box free s, puck ' + pz, dt)
            const m = opp.find((o) => o.job === 'mark:' + (b.player as string))
            inc('box free s by ' + (m ? 'his man ' + m.role : 'nobody has him'), dt)
          }
        }
      }
      const zone = cx > 25 ? 'dz' : cx < -25 ? 'fc' : 'nz'
      inc('carS:' + zone, dt)
      const d = opp.map((b) => Math.hypot(b.pos.x * 100 * a - cx, b.pos.y * 42.5 - cy)).sort((p, q) => p - q)
      if (d[0]! < 6) inc('closeS:' + zone, dt)
      if (d[1]! < 10) {
        inc('twoS:' + zone, dt)
        // two on him and one of his mates in the same end with nobody near
        const w2 = opp.map((b) => ({ b, d: Math.hypot(b.pos.x * 100 * a - cx, b.pos.y * 42.5 - cy) })).sort((p, q) => p.d - q.d)[1]!.b
        // (the second one has nobody of his own there: not marking a man, not the man on the puck)
        if (!/^(mark|puck|chase)/.test(w2.job ?? '')) inc('secondNoManS:' + zone, dt)
        if (me.some((b) => b !== c && b.pos.x * 100 * a > 25 && !opp.some((o) => Math.hypot((o.pos.x - b.pos.x) * 100, (o.pos.y - b.pos.y) * 42.5) < 12))) {
          inc('twoFreeS:' + zone, dt)
          const two = opp.map((b) => ({ b, d: Math.hypot(b.pos.x * 100 * a - cx, b.pos.y * 42.5 - cy) })).sort((p, q) => p.d - q.d)[1]!.b
          if (zone === 'dz') inc('2nd ' + (two.role ?? '-') + ' ' + (two.job ?? '-').replace(/:.*/, two.job === 'mark:' + id ? ':him' : ''), dt)
        }
      }
    }
    inc('delay:calls', tm.delayedCalls)
    for (const [k, v] of Object.entries(tm.dbg)) if (k.startsWith('delay:')) inc(k, v)
    appendFileSync(process.env.DF_OUT!, JSON.stringify(r) + '\n')
  }
}, 3_600_000)

it.skipIf(process.env.DF !== 'read')('defending, read', () => {
  const groups = process.env.DF_IN!.split(';').map((g) => g.split(',').flatMap((f) => readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Rec)))
  const keys = [...new Set(groups.flat().flatMap((r) => Object.keys(r)))].filter((k) => k !== 'g').sort()
  const lines = [`${'a game, both teams'.padEnd(26)}${groups.map((g) => String(g.length).padEnd(18)).join('')}`]
  for (const k of keys.filter((q) => !q.startsWith('2nd') || groups.some((g) => g.reduce((p, r) => p + (r[q] ?? 0), 0) > g.length * 0.8))) lines.push(k.padEnd(26) + groups.map((g) => {
    const v = g.map((r) => r[k] ?? 0), m = v.reduce((p, q) => p + q, 0) / v.length
    const se = Math.sqrt(v.reduce((p, q) => p + (q - m) ** 2, 0) / Math.max(1, v.length - 1) / v.length)
    return `${m.toFixed(2)} +/-${(1.96 * se).toFixed(2)}`.padEnd(18)
  }).join(''))
  if (process.env.DF_OUT) writeFileSync(process.env.DF_OUT, lines.join('\n') + '\n')
  else console.log(lines.join('\n'))
})
