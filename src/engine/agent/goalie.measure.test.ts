/**
 * Goalie measure (dev only, skipped unless GOALIE_MEASURE=1): where the goalie is, by situation, against where an NHL
 * goalie would be (goalieSpot.ts judges it the same way before and after a change).
 *
 *   GOALIE_MEASURE=1 G_GAMES=8 G_TAG=before node node_modules/vitest/vitest.mjs run src/engine/agent/goalie.measure.test.ts   (G_OLD=1: the old spots)
 *
 * Output: .cache/goalie-<tag>.txt. Live play only.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain/streamTime'
import { generateLeague } from '@data/generate'
import { agentSimGame, emptyAgentTelemetry, GOALIE_PLAY, GOALIE_READ } from './agentSim'
import { GOALIE_PUCK } from './goaliePuck'
import { GOALIE_SPOT } from './goalieSpot'
import { DEPTH_BAND, judgeSpot, situationOf, type GoalieSituation } from './goalieJudge'

const pct = (a: number[], p: number): number => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(p * a.length))]! : 0)

type Prev = { x: number; y: number; t: number; vx: number; vy: number }
it.skipIf(!process.env.GOALIE_MEASURE)('goalie positions by situation', () => {
  if (process.env.G_OLD) GOALIE_SPOT.on = false
  // G_SET='{"rush":0}': one knob changed, to see what it does
  if (process.env.G_SET) Object.assign(GOALIE_SPOT, JSON.parse(process.env.G_SET))
  if (process.env.G_READ) Object.assign(GOALIE_READ, JSON.parse(process.env.G_READ))
  if (process.env.G_PUCK === '0') GOALIE_PUCK.on = false
  if (process.env.G_PLAY) Object.assign(GOALIE_PLAY, JSON.parse(process.env.G_PLAY))
  const kinds: Record<string, number> = {}, how: Record<string, number> = {}
  const games = Number(process.env.G_GAMES ?? 8)
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const by: Partial<Record<GoalieSituation, { off: number[]; depth: number[]; ok: number; n: number; wide: number }>> = {}
  let tips = 0, trips = 0, stops = 0, caught = 0, wander = 0
  let slow = 0, moving = 0, still = 0, dist = 0, live = 0, sog = 0, goals = 0, saves = 0, reversals = 0
  // why a goalie was not right at the release: by situation, by which way he was off, and by what led to it
  const miss: Record<string, number> = {}, bySit: Record<string, [number, number]> = {}, ages: number[] = []
  const shot = { n: 0, ok: 0, off: [] as number[], depth: [] as number[] }
  for (let i = 0; i < games; i++) {
    const tm = emptyAgentTelemetry()
    const out = agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i, agentTelemetry: tm })
    trips += tm.dbg['goalieOut'] ?? 0; stops += tm.dbg['goalieStop'] ?? 0
    let dead = true
    const prev: { home?: Prev | undefined; away?: Prev | undefined } = {}
    let last: FrameEvent | null = null, before: FrameEvent | null = null
    let lastPass: { t: number; dy: number } | null = null, lastSave = -9
    let lastPx: { x: number; y: number; t: number } | null = null
    let vel = { x: 0, y: 0 }
    for (const e of out.stream) {
      if (e.type === 'faceoff') { dead = false; prev.home = prev.away = undefined; lastPx = null }
      else if (e.type === 'whistle' || e.type === 'periodEnd') dead = true
      else if (e.type === 'save') { saves++; lastSave = playAbsT(e) }
      else if (e.type === 'goal') { goals++; { const g = last && (e.pos.x > 0 === last.homeGoalie.pos.x > 0 ? last.homeGoalie : last.awayGoalie); if (g && Math.hypot(89 - Math.abs(g.pos.x * 100), g.pos.y * 42.5) > 8 && e.beat?.how !== 'emptyNet') caught++ }; const k = e.beat?.how ?? '?'; how[k] = (how[k] ?? 0) + 1 }
      if (e.type === 'shot') { const k = e.origin ?? '?'; kinds[k] = (kinds[k] ?? 0) + 1 }
      if (e.type === 'shot' && last && e.goalieOffFt !== undefined) {
        sog++
        // (a tip: `from` is where it was tipped, the moment is the point man's release - he cannot be set for both, so it is not judged)
        if (e.tipAfterS !== undefined) { tips++; continue }
        const def = e.target.x > 0 ? (last.homeGoalie.pos.x > 0 ? last.homeGoalie : last.awayGoalie) : last.homeGoalie.pos.x < 0 ? last.homeGoalie : last.awayGoalie
        // (a rush is a MAN coming at him: a pass to a man standing still is fast too, and read as one)
        const now0 = [...last.home, ...last.away].find((q) => q.player === e.shooter), was0 = before && [...before.home, ...before.away].find((q) => q.player === e.shooter)
        const dt0 = before ? playAbsT(last) - playAbsT(before) : 0
        const sv = now0 && was0 && dt0 > 0 ? { x: ((now0.pos.x - was0.pos.x) * 100) / dt0, y: ((now0.pos.y - was0.pos.y) * 42.5) / dt0 } : { x: 0, y: 0 }
        const j = judgeSpot({ x: e.from.x * 100, y: e.from.y * 42.5 }, { x: def.pos.x * 100, y: def.pos.y * 42.5 }, situationOf({ x: e.from.x * 100, y: e.from.y * 42.5 }, sv, Math.sign(def.pos.x), true, false))
        const at = playAbsT(e), sit = situationOf({ x: e.from.x * 100, y: e.from.y * 42.5 }, sv, Math.sign(def.pos.x), true, false)
        ages.push(at - playAbsT(last))
        const b = (bySit[sit] ??= [0, 0])
        b[1]++
        if (j.ok) b[0]++
        else {
          const led = at - lastSave < 2 ? 'after a save' : lastPass && at - lastPass.t < 1.6 ? `${e.origin === 'oneTimer' ? '1T ' : ''}pass ${Math.abs(lastPass.dy) > 30 ? '30+' : Math.abs(lastPass.dy) > 14 ? '14-30' : '<14'} ft` : `${e.origin ?? '?'}`
          const band = DEPTH_BAND[sit], why = j.depth < band[0] ? 'too deep' : j.depth > band[1] ? 'too far out' : `off ${j.off < 1.2 ? '<1.2' : j.off < 2 ? '<2' : '2+'}`
          const k = `${sit} / ${led} / ${why}`
          miss[k] = (miss[k] ?? 0) + 1
        }
        shot.n++
        if (j.ok) shot.ok++
        shot.off.push(j.off)
        shot.depth.push(j.depth)
      }
      if (e.type === 'pass') lastPass = { t: playAbsT(e), dy: (e.b.y - e.a.y) * 42.5 }
      if (e.type !== 'frame') continue
      if (!last || playAbsT(e) - playAbsT(last) > 0.05) before = last
      last = e
      const t = playAbsT(e)
      const p = { x: e.puck.x * 100, y: e.puck.y * 42.5 }
      if (lastPx && t > lastPx.t) vel = { x: (p.x - lastPx.x) / (t - lastPx.t), y: (p.y - lastPx.y) / (t - lastPx.t) }
      lastPx = { ...p, t }
      if (dead) continue
      for (const side of ['home', 'away'] as const) {
        const g = side === 'home' ? e.homeGoalie : e.awayGoalie
        const q = { x: g.pos.x * 100, y: g.pos.y * 42.5 }
        if (Math.abs(q.x) < 70) continue
        const opp = side === 'home' ? e.away : e.home
        const own = Math.sign(q.x)
        const theirs = e.puckCarrier !== null && opp.some((s) => s.player === e.puckCarrier)
        const sit = situationOf(p, vel, own, theirs, e.puckCarrier === null)
        const was = prev[side]
        if (was && t > was.t && p.x * own > 0) {
          const dt = t - was.t
          const vx = (q.x - was.x) / dt, vy = (q.y - was.y) / dt, v = Math.hypot(vx, vy)
          live += dt
          dist += v * dt
          if (v < 0.4) still += dt
          else if (v < 3) slow += dt
          else moving += dt
          if (v > 1 && Math.hypot(was.vx, was.vy) > 1 && vx * was.vx + vy * was.vy < 0) reversals++
          prev[side] = { ...q, t, vx, vy }
        } else prev[side] = { ...q, t, vx: 0, vy: 0 }
        const r = (by[sit] ??= { off: [], depth: [], ok: 0, n: 0, wide: 0 })
        if (Math.abs(q.x) > 89.6 || Math.abs(q.y) > 5.5) wander++
        const j = judgeSpot(p, q, sit)
        r.n++
        r.off.push(j.off)
        r.depth.push(j.depth)
        if (j.ok) r.ok++
        if (Math.abs(q.y) > 3.6) r.wide++
      }
    }
  }
  const L: string[] = [`games ${games}: goals ${(goals / games).toFixed(2)} SOG ${(sog / games).toFixed(1)} save% ${((100 * saves) / Math.max(1, saves + goals)).toFixed(1)}`]
  for (const [k, r] of Object.entries(by)) L.push(`${k.padEnd(8)} frames ${String(r.n).padStart(6)} | right place ${((100 * r.ok) / r.n).toFixed(0)}% | off the line ft p50 ${pct(r.off, 0.5).toFixed(2)} p90 ${pct(r.off, 0.9).toFixed(2)} | depth ft p10 ${pct(r.depth, 0.1).toFixed(1)} p50 ${pct(r.depth, 0.5).toFixed(1)} p90 ${pct(r.depth, 0.9).toFixed(1)} | outside his posts ${((100 * r.wide) / r.n).toFixed(0)}%`)
  L.push(`AT THE SHOT n ${shot.n}: right place ${((100 * shot.ok) / shot.n).toFixed(0)}% off p50 ${pct(shot.off, 0.5).toFixed(2)} p90 ${pct(shot.off, 0.9).toFixed(2)} depth p10 ${pct(shot.depth, 0.1).toFixed(1)} p50 ${pct(shot.depth, 0.5).toFixed(1)} p90 ${pct(shot.depth, 0.9).toFixed(1)}`)
  L.push(`MOVING (puck in his half): still ${((100 * still) / live).toFixed(0)}% creeping (0.4-3 ft/s) ${((100 * slow) / live).toFixed(0)}% pushing ${((100 * moving) / live).toFixed(0)}% | ${(dist / (live / 60)).toFixed(0)} ft a minute, ${(reversals / (live / 60)).toFixed(1)} turn-backs a minute`)
  L.push(`  (tips not judged: ${tips}) frame behind the release: p50 ${pct(ages, 0.5).toFixed(2)} s p90 ${pct(ages, 0.9).toFixed(2)} s; ` + Object.entries(bySit).map(([k, v]) => `${k} ${((100 * v[0]) / v[1]).toFixed(0)}% of ${v[1]}`).join(', '))
  L.push('  misses: ' + Object.entries(miss).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, v]) => `${k} ${v}`).join('; '))
  L.push(`PLAYS THE PUCK a game: goes out ${(trips / games).toFixed(1)}, stops it ${(stops / games).toFixed(1)}; frames out ${(wander / games).toFixed(0)}; goals with him out ${caught} in ${games} games`)
  const per = (r: Record<string, number>): string => Object.entries(r).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k} ${(v / games).toFixed(2)}`).join(', ')
  L.push(`shots a game: ${per(kinds)}`, `goals a game: ${per(how)}`)
  mkdirSync('.cache', { recursive: true })
  writeFileSync(join('.cache', `goalie-${process.env.G_TAG ?? 'now'}.txt`), L.join('\n') + '\n')
  console.log(L.join('\n'))
}, 900000)
