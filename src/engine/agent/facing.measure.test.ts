/**
 * Facing measure (dev only, skipped unless FACE_MEASURE=1; owner 2026-12-14: "a defenseman will go retrieve the puck with
 * his face to the boards and pass it backwards, a no-look pass... the player receiving won't be facing the puck"). From
 * the stream's skater `facing` (body chest direction) on the frame at or before each event:
 *   - the passer's chest against the pass direction at the release: share over 90 deg (over 120: a true no-look);
 *   - the receiver at the catch (first frame he carries it): chest within 90 deg of the puck's line in, or his blade side
 *     open to it (within 135 deg on his forehand side - a left shot's blade is on his left);
 *   - one-timer feeds: the shooter's chest within 90 deg of the passer at the release;
 *   - D retrievals (a D picks up a loose puck in his own end) whose next pass, within 5 s, leaves over 110 deg off his chest.
 * Plus pass completion, giveaways and goals per game for calibration.
 *
 *   FACE_MEASURE=1 FACE_GAMES=2 [FACE_TAG=x] npx vitest run src/engine/agent/facing.measure.test.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { FrameEvent, Player, PlayerId } from '@domain'
import { playAbsT } from '@domain'
import { generateLeague } from '@data/generate'
import { agentSimGame } from './agentSim'
import { FACE_PLAY, RUSH_GAP, WIDE_SHOT, SLOT_SHOOT, SLOT_D, D_SAFETY, VAL } from './brain'
import { AGENT_TUNING } from './agentSim'

const HX = 100
const HY = 42.5
const ang = (ax: number, ay: number, bx: number, by: number): number => {
  const d = Math.hypot(ax, ay) * Math.hypot(bx, by)
  return d < 1e-9 ? 0 : Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / d)))
}

it.skipIf(!process.env.FACE_MEASURE)('facing: passer, receiver, one-timer, D retrieval', () => {
  const games = Number(process.env.FACE_GAMES ?? 2)
  // FACE_SET=bladePick=0,foreRad=2 tries FACE_PLAY values without editing source
  for (const kv of (process.env.FACE_SET ?? '').split(',').filter(Boolean)) {
    const [k0, v] = kv.split('=') as [string, string]
    const [tn, k] = k0.includes('.') ? (k0.split('.') as [string, string]) : ['FACE_PLAY', k0]
    const t = ({ FACE_PLAY, SLOT_SHOOT, SLOT_D, D_SAFETY, VAL, AGENT_TUNING, RUSH_GAP, WIDE_SHOT } as unknown as Record<string, Record<string, number | boolean>>)[tn]!
    t[k] = typeof t[k] === 'boolean' ? v === '1' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const deg = 180 / Math.PI
  let passes = 0
  let over90 = 0
  let over120 = 0
  let completed = 0
  let recv = 0
  let recvOk = 0
  let recvChest = 0
  let ot = 0
  let otOk = 0
  let retr = 0
  let retrBlind = 0
  let goals = 0
  let shots = 0
  let shotN = 0
  const zones: Record<string, [number, number]> = {}
  const boardsWhy: Record<string, number> = {}
  const blindBy: Record<string, number> = {}
  const byType: Record<string, [number, number]> = {}
  let backPasses = 0
  let shot90 = 0
  let shot90fh = 0
  // SLOT: high-danger possessions (a man gets it within 35 ft of the net, inside the dots) and how they end
  const hdEnd: Record<string, number> = {}
  let hdQuick = 0
  let hdN = 0
  let longBack = 0
  // RUSH: the nearest defending D when the carrier crosses the blue line in, and D turnarounds
  const entryGap: number[] = []
  let dTurnBeaten = 0
  let dTurnFront = 0
  const gaps: number[] = []
  let give = 0
  for (let g = 0; g < games; g++) {
    const out = agentSimGame(team(g), team(g + 1), res, { seed: 5000 + g })
    let last: FrameEvent | null = null
    let lastFrame0: FrameEvent | null = null
    const relQ: Array<{ who: string; dx: number; dy: number; t: number; tPrev: number; aPrev: number; kind: string; st?: string }> = []
    let hd: { id: string; t: number } | null = null
    let prevCarrier: string | null = null
    const pendingRecv: Array<{ to: string; ax: number; ay: number; t: number }> = []
    const retrieval = new Map<string, number>()
    for (const e of out.stream) {
      if (e.type === 'goal') goals++
      if (e.type === 'giveaway') give++
      if (e.type === 'shot') shots++
      if ((e.type === 'shot' || e.type === 'missedShot' || e.type === 'blockedShot') && hd && hd.id === (e as { shooter: string }).shooter) {
        hdEnd['shot'] = (hdEnd['shot'] ?? 0) + 1
        if (playAbsT(e) - hd.t <= 1.5) hdQuick++
        hd = null
      }
      if (e.type === 'frame' && relQ.length > 0) {
        const tN = playAbsT(e)
        for (const r of relQ) {
          const q = [...e.home, ...e.away].find((z) => z.player === r.who)
          const aN = q && q.facing !== undefined && tN - r.t < r.t - r.tPrev ? ang(Math.cos(q.facing), Math.sin(q.facing), r.dx, r.dy) : r.aPrev
          if (r.kind === 'pass') {
            if (aN > Math.PI / 2) over90++
            if (aN > (120 / deg)) {
              over120++
              blindBy[r.st ?? '?'] = (blindBy[r.st ?? '?'] ?? 0) + 1
            }
          } else {
            shotN++
            if (aN > Math.PI / 2) shot90++
            if (aN > Math.PI / 2 && r.kind !== 'backhand') shot90fh++
            const k = r.st ?? '?'
            byType[k] = byType[k] ?? [0, 0]
            byType[k]![0]++
            if (aN > Math.PI / 2) byType[k]![1]++
          }
        }
        relQ.length = 0
      }
      if (e.type === 'frame') {
        const c = e.puckCarrier as string | null
        const homeA = Math.sign(e.awayGoalie.pos.x || 1)
        const aOf = (id: string): number => (e.home.some((q) => q.player === id) ? homeA : -homeA)
        const all0 = [...e.home, ...e.away]
        const inHd = (x: number, y: number, a: number): boolean => Math.hypot(89 * a - x, y) < 35 && Math.abs(y) < 22 && x * a < 87
        // high-danger possession start / carry-out
        if (c !== null) {
          const me0 = all0.find((q) => q.player === c)
          if (me0) {
            const a = aOf(c)
            const x = me0.pos.x * HX
            const y = me0.pos.y * HY
            if (c !== prevCarrier && inHd(x, y, a)) {
              if (hd) hdEnd['lost'] = (hdEnd['lost'] ?? 0) + 1
              hd = { id: c, t: playAbsT(e) }
              hdN++
            } else if (hd && hd.id === c && !inHd(x, y, a) && Math.hypot(89 * a - x, y) > 38) {
              hdEnd['carry out'] = (hdEnd['carry out'] ?? 0) + 1
              hd = null
            }
            // the carrier crosses the blue line in: the nearest defending D
            const pm = lastFrame0 ? [...lastFrame0.home, ...lastFrame0.away].find((q) => q.player === c) : undefined
            if (pm && pm.pos.x * HX * a < 25 && x * a >= 25 && lastFrame0?.puckCarrier === c) {
              let nd = Infinity
              for (const q of (e.home.some((z) => z.player === c) ? e.away : e.home)) if (res(q.player as PlayerId)?.position === 'D') nd = Math.min(nd, Math.hypot(q.pos.x * HX - x, q.pos.y * HY - y))
              if (nd < Infinity) entryGap.push(nd)
            }
          }
          // D turnarounds: a D skating backward (chest against his travel) who turns forward while their carrier comes at him
          if (lastFrame0 && Math.abs(playAbsT(e) - playAbsT(lastFrame0)) < 0.3) {
            const cm = all0.find((q) => q.player === c)
            const dt0 = playAbsT(e) - playAbsT(lastFrame0)
            for (const q of e.home.some((z) => z.player === c) ? e.away : e.home) {
              if (res(q.player as PlayerId)?.position !== 'D' || q.facing === undefined || !cm) continue
              const pq = [...lastFrame0.home, ...lastFrame0.away].find((z) => z.player === q.player)
              if (!pq || pq.facing === undefined || dt0 <= 0) continue
              const vx = ((q.pos.x - pq.pos.x) * HX) / dt0
              const vy = ((q.pos.y - pq.pos.y) * HY) / dt0
              const sp = Math.hypot(vx, vy)
              if (sp < 6) continue
              const was = (Math.cos(pq.facing) * vx + Math.sin(pq.facing) * vy) / sp
              const now = (Math.cos(q.facing) * vx + Math.sin(q.facing) * vy) / sp
              if (was < -0.34 && now > 0.5) {
                // (beaten: the carrier is already nearer the D's net than the D is)
                const own = -aOf(c) * 89
                if (Math.abs(cm.pos.x * HX - own) < Math.abs(q.pos.x * HX - own)) dTurnBeaten++
                else dTurnFront++
              }
            }
          }
        }
        lastFrame0 = e
        if (c !== null && c !== prevCarrier) {
          const all = [...e.home, ...e.away]
          const me = all.find((s) => s.player === c)
          // a pass caught: facing at the catch against the puck's line in
          const k = pendingRecv.findIndex((p) => p.to === c)
          if (me && me.facing !== undefined && k >= 0) {
            const p = pendingRecv[k]!
            pendingRecv.splice(k, 1)
            const fx = Math.cos(me.facing)
            const fy = Math.sin(me.facing)
            const dx = p.ax - me.pos.x * HX
            const dy = p.ay - me.pos.y * HY
            const a = ang(fx, fy, dx, dy)
            const left = fx * dy - fy * dx > 0
            const hand = res(c as PlayerId)?.handedness ?? 'L'
            const forehand = hand === 'L' ? left : !left
            recv++
            if (a < Math.PI / 2) recvChest++
            if (a < Math.PI / 2 || (forehand && a < (135 / deg))) recvOk++
          }
          // the pickup snap: how far the puck was from his blade (ahead 2.6 ft, 0.9 ft to his forehand) on the frame
          // before he had it - the distance the drawn puck has to slide onto the blade
          if (k < 0 && me && me.facing !== undefined && last && last.puckCarrier === null && Math.hypot((e.puck.x - last.puck.x) * HX, (e.puck.y - last.puck.y) * HY) < 5) {
            const fx = Math.cos(me.facing)
            const fy = Math.sin(me.facing)
            const side = (res(c as PlayerId)?.handedness === 'R' ? -1 : 1) * 0.9
            const bx = me.pos.x * HX + fx * 2.6 + fy * side
            const by = me.pos.y * HY + fy * 2.6 - fx * side
            gaps.push(Math.hypot(last.puck.x * HX - bx, last.puck.y * HY - by))
          }
          // a D picks up a loose puck in his own end
          if (me && prevCarrier === null && res(c as PlayerId)?.position === 'D') {
            const homeA = Math.sign(e.awayGoalie.pos.x || 1)
            const a = e.home.some((s) => s.player === c) ? homeA : -homeA
            if (me.pos.x * HX * a < -25) retrieval.set(c, playAbsT(e))
          }
        }
        prevCarrier = c
        last = e
        // shots / shots on goal for calibration
        continue
      }
      // SHOT ZONES: where shots on goal and goals come from (attacking frame, feet from the net)
      if (e.type === 'shot' || e.type === 'goal') {
        const pos = e.type === 'shot' ? e.from : e.pos
        const tgt = e.type === 'shot' ? Math.sign(e.target.x || 1) : Math.sign(e.pos.x || 1)
        const ax = Math.abs(tgt * 89 - pos.x * HX)
        const ay = Math.abs(pos.y * HY)
        const behind = pos.x * HX * tgt > 89
        const dist = Math.hypot(ax, ay)
        const angDeg = (Math.atan2(ay, Math.max(ax, 0.01)) * 180) / Math.PI
        const z = behind ? 'below the goal line' : dist > 50 ? 'point / blue line' : dist <= 25 && angDeg <= 45 ? 'slot' : angDeg > 55 || ay > 30 ? 'sharp angle / boards' : dist <= 45 && ay < 15 ? 'high slot' : 'circles / mid'
        const zz = (zones[z] ??= [0, 0])
        if (e.type === 'shot') {
          zz[0]++
          if (z === 'sharp angle / boards') {
            const k = `${(e as { origin?: string }).origin ?? '?'}/${e.shotType ?? '?'}/${Math.round(dist / 10) * 10}ft`
            boardsWhy[k] = (boardsWhy[k] ?? 0) + 1
          }
        }
        else if (!(e as { emptyNet?: boolean }).emptyNet && (e as { strength?: string }).strength !== 'en') zz[1]++
      }
      if ((e.type === 'shot' || e.type === 'missedShot') && last) {
        // the shooter's chest against the shot line (from his release point to the net he shoots at) on the frame before
        const sh = [...last.home, ...last.away].find((q) => q.player === e.shooter)
        if (sh && sh.facing !== undefined) {
          const st = (e as { shotType?: string }).shotType
          const a = ang(Math.cos(sh.facing), Math.sin(sh.facing), (e.target.x - e.from.x) * HX, (e.target.y - e.from.y) * HY)
          relQ.push({ who: e.shooter as string, dx: (e.target.x - e.from.x) * HX, dy: (e.target.y - e.from.y) * HY, t: playAbsT(e), tPrev: playAbsT(last), aPrev: a, kind: st === 'backhand' ? 'backhand' : 'shot', st: st ?? '?' })
        }
      }
      if (e.type !== 'pass' || !last) continue
      const all = [...last.home, ...last.away]
      const me = all.find((s) => s.player === e.from)
      if (!me || me.facing === undefined) continue
      const dx = (e.b.x - e.a.x) * HX
      const dy = (e.b.y - e.a.y) * HY
      const a = ang(Math.cos(me.facing), Math.sin(me.facing), dx, dy)
      passes++
      if (e.completed) completed++
      {
        const a = (last.home.some((q) => q.player === e.from) ? 1 : -1) * Math.sign(last.awayGoalie.pos.x || 1)
        const back = dx * a
        if (Math.hypot(dx, dy) > 40 && back < -20 && e.a.x * HX * a > 25) longBack++
        if (back < -10) backPasses++
        if (hd && hd.id === e.from) {
          const k2 = back < -3 ? 'pass back' : 'pass forward/across'
          hdEnd[k2] = (hdEnd[k2] ?? 0) + 1
          hd = null
        }
      }
      // (release facing: on the frame nearer the release - the one before, or the next one, judged when it comes)
      relQ.push({ who: e.from as string, dx, dy, t: playAbsT(e), tPrev: playAbsT(last), aPrev: a, kind: 'pass', st: e.kind ?? '?' })
      pendingRecv.push({ to: e.to as string, ax: e.a.x * HX, ay: e.a.y * HY, t: playAbsT(e) })
      if (pendingRecv.length > 4) pendingRecv.shift()
      if (e.kind === 'oneTimerFeed') {
        const r = all.find((s) => s.player === e.to)
        if (r && r.facing !== undefined) {
          ot++
          if (ang(Math.cos(r.facing), Math.sin(r.facing), e.a.x * HX - r.pos.x * HX, e.a.y * HY - r.pos.y * HY) < Math.PI / 2) otOk++
        }
      }
      const rt = retrieval.get(e.from as string)
      if (rt !== undefined) {
        retrieval.delete(e.from as string)
        if (playAbsT(e) - rt < 5) {
          retr++
          if (a > (110 / deg)) retrBlind++
        }
      }
    }
  }
  const q = (p: number): string => ([...gaps].sort((a, b) => a - b)[Math.floor(p * (gaps.length - 1))] ?? 0).toFixed(1)
  const qq = (a: number[], p: number): string => ([...a].sort((x, y) => x - y)[Math.floor(p * (a.length - 1))] ?? 0).toFixed(1)
  const pc = (n: number, d: number): string => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`
  const lines = [
    `FACE_PLAY ${JSON.stringify(FACE_PLAY)}`,
    `games ${games}: passes ${passes} (completed ${pc(completed, passes)}), goals ${(goals / games).toFixed(2)} shots ${(shots / games).toFixed(1)} giveaways ${(give / games).toFixed(1)} a game`,
    `SHOOTER chest off the shot line at release (the frame nearer it; ${shotN}): over 90 deg ${pc(shot90, shotN)} (${(shot90 / games).toFixed(1)} a game; not a backhand: ${pc(shot90fh, shotN)}, ${(shot90fh / games).toFixed(1)} a game) | by type (shots, over 90): ${Object.entries(byType).map(([k, v]) => `${k} ${v[0]}/${v[1]}`).join(', ')}`,
    `SHOT ZONES (shots on goal / goals, not empty net; share of all; sh%): ${(() => { const S0 = Object.values(zones).reduce((a, v) => a + v[0], 0); const G0 = Object.values(zones).reduce((a, v) => a + v[1], 0); return Object.entries(zones).sort((a, b) => b[1][0] - a[1][0]).map(([k, v]) => `${k} ${pc(v[0], S0)} of shots, ${pc(v[1], G0)} of goals, sh% ${pc(v[1], v[0])}`).join(' | ') })()}`,
    `BOARDS SHOTS by origin/type/distance: ${Object.entries(boardsWhy).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k} ${(n / games).toFixed(1)}`).join(', ')}`,
    `PASSER chest off the pass line at release (the frame nearer it): over 90 deg ${pc(over90, passes)}, over 120 deg ${pc(over120, passes)} (${(over120 / games).toFixed(1)} a game; by kind ${Object.entries(blindBy).map(([k, n]) => `${k} ${(n / games).toFixed(1)}`).join(', ')}) | passes back toward his own goal (10+ ft) ${(backPasses / games).toFixed(1)} a game (${pc(backPasses, passes)})`,
    `RECEIVER at the catch (${recv}): chest within 90 deg of the puck ${pc(recvChest, recv)}, chest or blade side open ${pc(recvOk, recv)}`,
    `ONE-TIMER feeds (${ot}): shooter's chest within 90 deg of the passer at the release ${pc(otOk, ot)}`,
    `PICKUP SNAP (${gaps.length} loose pucks, not passes): puck to his blade on the frame before he has it, ft: p50 ${q(0.5)} p75 ${q(0.75)} p90 ${q(0.9)} | over 3 ft ${pc(gaps.filter((g) => g > 3).length, gaps.length)}`,
    `SLOT / HIGH SLOT possessions (${hdN}, within 35 ft and inside the dots): ${Object.entries(hdEnd).map(([k, n]) => `${k} ${pc(n, hdN)}`).join(', ')} | shot within 1.5 s ${pc(hdQuick, hdN)} | long (40+ ft) backward passes in their end ${(longBack / games).toFixed(2)} a game`,
    `RUSH ENTRIES (${entryGap.length}): nearest defending D when the carrier crosses the blue line, ft: p50 ${qq(entryGap, 0.5)} p90 ${qq(entryGap, 0.9)} | within 15 ft ${pc(entryGap.filter((g) => g <= 15).length, entryGap.length)} | D turnarounds from backward skating a game: with the carrier still in front ${(dTurnFront / games).toFixed(1)}, beaten ${(dTurnBeaten / games).toFixed(1)}`,
    `D RETRIEVALS in his own end passed within 5 s (${retr}): blind backward (over 110 deg off his chest) ${pc(retrBlind, retr)}`
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync(`.cache/facing${process.env.FACE_TAG ? '-' + process.env.FACE_TAG : ''}.txt`, lines.join('\n') + '\n')
}, 1_800_000)
