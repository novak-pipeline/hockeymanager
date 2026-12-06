/**
 * Game-flow measurement harness (dev only, skipped unless FLOW_MEASURE=1): the
 * owner's "lull" complaint as a headless number, with the watchability measures
 * around it and the league calibration rows a flow change must not move out of
 * their bands (the bands agentSim.test asserts).
 *
 *   FLOW_MEASURE=1 FLOW_GAMES=24 npx vitest run src/engine/agent/flow.measure.test.ts
 *
 * Games: the two render-harness games the browser lull meter was read on
 * (generateLeague({seed}) teams 0 v 1, sim seed*7, seeds 3 and 7: printed on
 * their own line so the headless meter can be checked against the browser one),
 * then FLOW_GAMES games of agentSim.test's NHL-band sample (league 99, team i
 * v i+1, seed 5000+i). FLOW_TAG names the output (.cache/flow-<tag>.txt),
 * FLOW_TRACE=1 adds the cause table (what the carrier chose and what the
 * nearest checker was doing on every lull sample) and the worst lulls, sample
 * by sample. FLOW_SET=FLOW_PLAY.x=1,... tries a value without editing source.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { CALIBRATION_TARGETS } from '@calibrate'
import { areaOf, emptyFlow, flowRows, judgeFlow, FLOW } from '@engine/analysis/flow'
import { judgeSpecialTeams, specialTeamsLine, sumSpecialTeams, type SpecialTeamsReport } from '@engine/analysis/specialTeams'
import { emptyDanger, judgeDanger, type DangerKey } from '@engine/analysis/danger'
import { judgeOffsideStream } from '@engine/analysis/offside'
import { judgeFaceoffDots, judgeFaceoffSet } from '@engine/analysis/faceoffRule'
import { judgeGoalGeometry } from '@engine/analysis/goalGeometry'
import { passShape } from '@engine/full/passShape'
import { judgeContacts } from '@engine/analysis/actions'
import { framesFromStream, judgeTeamPlay, SIM_GATES } from '@engine/analysis/teamPlay'
import { judgeSystems, systemFramesFromStream, type SeqCase } from '@engine/analysis/systemPlay'
import { tacticsForSystem, type CoachSystemId } from '@engine/league/coachProfile'
import { AGENT_TUNING, agentSimGame, emptyAgentTelemetry } from './agentSim'
import { BACK_SENSE, DANGER_PLAY, DEKE_PLAY, FLOW_PLAY } from './brain'
import type { CarrierTrace } from './telemetry'
import { HIT_PHYS } from './physical'

it.skipIf(!process.env.FLOW_MEASURE)('game flow + calibration measurement', () => {
  const games = Number(process.env.FLOW_GAMES ?? 24)
  for (const kv of (process.env.FLOW_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [obj, key] = path.split('.') as [string, string]
    const tbl = ({ FLOW_PLAY, AGENT_TUNING, BACK_SENSE, DANGER_PLAY, DEKE_PLAY, HIT_PHYS } as unknown as Record<string, Record<string, number | boolean>>)[obj]
    if (tbl && key in tbl) tbl[key] = typeof tbl[key] === 'boolean' ? v === '1' || v === 'true' : Number(v)
  }
  const lines: string[] = []
  const trace: CarrierTrace[] = []
  const wantTrace = !!process.env.FLOW_TRACE

  // ---- the two browser-meter games ----
  for (const seed of [3, 7]) {
    const d = generateLeague({ seed })
    const res = (id: PlayerId): Player => d.players.get(id)!
    const out = agentSimGame(d.teams.get(d.league.teams[0]!)!, d.teams.get(d.league.teams[1]!)!, res, { seed: seed * 7 })
    const r = judgeFlow(out.stream)
    const top = [...r.lulls].sort((a, b) => b.s - a.s).slice(0, 6)
    lines.push(`harness seed ${seed}: lulls ${r.lulls.length} lullS ${r.lullS.toFixed(0)} carriedS ${r.carriedS.toFixed(0)} slow corner/boards/open ${r.slowS.corner.toFixed(0)}/${r.slowS.boards.toFixed(0)}/${r.slowS.open.toFixed(0)} longest ${top.map((l) => `t=${l.at.toFixed(0)} ${l.s.toFixed(2)}s ${l.area}`).join(', ')}`)
  }

  // ---- the band sample ----
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const flow = emptyFlow()
  const counts: Record<string, number> = {}
  const sts: SpecialTeamsReport[] = []
  const tm = emptyAgentTelemetry()
  if (wantTrace) tm.trace = (r) => trace.push(r)
  let enGoals = 0
  let saucers = 0
  const dekeZone: Record<string, number> = {}
  const dekeKind: Record<string, number> = {}
  let rimPasses = 0
  const lullGame: number[] = []
  const danger = emptyDanger()
  let bandHits = 0
  let bandAgainst = 0
  let ozPasses = 0
  let ozBack = 0
  const rules = { entries: 0, offWhistles: 0, offMissed: 0, foJudged: 0, foWrong: 0, foUnset: 0, goals: 0, goalsBad: 0, liveFrames: 0, tooMany: 0, goalieFar: 0, goalieMax: 0, ex: [] as string[] }
  const backGame: number[] = []
  const g0 = Number(process.env.FLOW_G0 ?? 0)
  for (let i = g0; i < g0 + games; i++) {
    tm.traceGame = i
    const out = agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i, agentTelemetry: tm })
    const n0 = flow.lulls.length
    const b0 = flow.backEx.length
    judgeFlow(out.stream, flow)
    for (let k = b0; k < flow.backEx.length; k++) backGame.push(i)
    for (let k = n0; k < flow.lulls.length; k++) lullGame.push(i)
    sts.push(judgeSpecialTeams(out.stream))
    judgeDanger(out.stream, danger, `g${i} seed ${5000 + i}`)
    {
      const ct = judgeContacts(out.stream)
      bandHits += ct.hits
      bandAgainst += ct.against.length
    }
    {
      const ps = passShape(out.stream)
      ozPasses += ps.ozPasses
      ozBack += ps.ozBackward
    }
    // the rules, as far as the stream shows them (the repo's own judges, plus men on the ice and the goalie's range)
    {
      const off = judgeOffsideStream(out.stream)
      rules.entries += off.entries
      rules.offWhistles += off.whistles
      rules.offMissed += off.missed.length
      for (const m of off.missed) rules.ex.push(`g${i} seed ${5000 + i} OFFSIDE MISSED ${m.what}`)
      const fd = judgeFaceoffDots(out.stream)
      rules.foJudged += fd.judged.length
      rules.foWrong += fd.wrong.length
      for (const m of fd.wrong) rules.ex.push(`g${i} seed ${5000 + i} FACEOFF DOT ${m.what}`)
      const fs = judgeFaceoffSet(out.stream)
      rules.foUnset += fs.unset.length
      for (const m of fs.unset.slice(0, 2)) rules.ex.push(`g${i} seed ${5000 + i} FACEOFF NOT SET ${m}`)
      const gg = judgeGoalGeometry(out.stream)
      rules.goals += gg.goals
      rules.goalsBad += gg.bad.length
      for (const m of gg.bad) rules.ex.push(`g${i} seed ${5000 + i} GOAL GEOMETRY ${m.what}`)
      let prevT = -1
      let prevP = 0
      let manyRun = 0
      for (const e of out.stream) {
        if (e.type !== 'frame') continue
        const live = e.period === prevP && e.t > prevT + 1e-6
        prevT = e.t
        prevP = e.period
        if (!live) {
          manyRun = 0
          continue
        }
        rules.liveFrames++
        let many = false
        for (const [sk, gk] of [[e.home, e.homeGoalie], [e.away, e.awayGoalie]] as const) {
          const gx = gk.pos.x * 100
          const gy = gk.pos.y * 42.5
          const fromNet = Math.hypot(Math.abs(gx) - 89, gy)
          const inNet = fromNet < 12
          // six skaters with the goalie still in his net, or seven at all
          if (sk.length > 6 || (sk.length > 5 && inNet)) many = true
          // a goalie out past the hash marks who is not on his way to the bench (his side has no extra man)
          if (fromNet > 28 && sk.length <= 5) {
            rules.goalieFar++
            if (rules.goalieFar <= 3) rules.ex.push(`g${i} seed ${5000 + i} GOALIE ${fromNet.toFixed(0)} ft from his net p${e.period} t=${e.t.toFixed(1)}`)
          }
          rules.goalieMax = Math.max(rules.goalieMax, sk.length <= 5 ? fromNet : 0)
        }
        if (many) {
          manyRun++
          // (a change on the fly has both men on for a moment near the bench: count only a second or more of it)
          if (manyRun === 5) {
            rules.tooMany++
            if (rules.tooMany <= 4) rules.ex.push(`g${i} seed ${5000 + i} SIX SKATERS AND A GOALIE for 1 s+ p${e.period} t=${e.t.toFixed(1)}`)
          }
        } else manyRun = 0
      }
    }
    for (const e of out.stream) {
      counts[e.type] = (counts[e.type] ?? 0) + 1
      if (e.type === 'pass' && e.kind === 'saucer') saucers++
      if (e.type === 'deke' && Math.abs(e.pos.x) < 0.93) {
        const ax = Math.abs(e.pos.x * 100)
        const z = ax < 20 ? 'NZ' : ax < 40 ? 'line' : 'zone'
        dekeZone[z] = (dekeZone[z] ?? 0) + 1
        dekeKind[e.kind] = (dekeKind[e.kind] ?? 0) + 1
      }
      if (e.type === 'pass' && e.kind === 'rim') rimPasses++
      if (e.type === 'goal' && e.strength === 'en') enGoals++
    }
  }
  const g2 = games * 2
  const per = (t: string): number => (counts[t] ?? 0) / g2
  const R = CALIBRATION_TARGETS.perTeamPerGame
  const band = (name: string, got: number, target: number, tol: number): string => {
    const lo = target * (1 - tol)
    const hi = target * (1 + tol)
    return `${name} ${got.toFixed(2)} [${lo.toFixed(2)}..${hi.toFixed(2)}] ${got > lo && got < hi ? 'ok' : 'OUT'}`
  }
  const rows = flowRows(flow)
  lines.push(`band sample: ${games} games (league 99, team i v i+1, seeds 5000-${5000 + games - 1})`)
  lines.push('FLOW ' + Object.entries(rows).map(([k, v]) => `${k}=${v}`).join(' | '))
  lines.push(
    'CALIBRATION per team-game (agentSim.test bands): ' +
      [
        band('goals', per('goal'), R.goals, 0.25),
        band('shots', per('shot'), R.shotsOnGoal, 0.2),
        band('hits', per('hit'), R.hits, 0.3),
        band('penalties', per('penalty'), R.penalties, 0.35),
        band('faceoffs', per('faceoff'), R.faceoffs, 0.3),
        `blocked ${per('blockedShot').toFixed(2)} [>${(R.blockedShots * 0.5).toFixed(2)}] ${per('blockedShot') > R.blockedShots * 0.5 ? 'ok' : 'OUT'}`,
        `missed ${(tm.missed / g2).toFixed(2)} [>6] ${tm.missed / g2 > 6 ? 'ok' : 'OUT'}`
      ].join(' | ')
  )
  lines.push(
    `CALIBRATION other (no gate; NHL ref): save% ${(1 - ((counts['goal'] ?? 0) - enGoals) / Math.max(1, counts['shot'] ?? 0)).toFixed(4)} (NHL ${CALIBRATION_TARGETS.shooting.savePct.toFixed(4)}) takeaways ${per('takeaway').toFixed(2)} (${R.takeaways.toFixed(2)}) giveaways ${per('giveaway').toFixed(2)} (${R.giveaways.toFixed(2)}) passes ${per('pass').toFixed(0)} ` +
      `dumps ${(tm.dumps / g2).toFixed(1)} entries carry/dump/pass ${(tm.entriesCarry / g2).toFixed(1)}/${(tm.entriesDump / g2).toFixed(1)}/${(tm.entriesPass / g2).toFixed(1)} rushShots ${(tm.rushShots / g2).toFixed(2)} oneTimers ${(tm.oneTimers / g2).toFixed(2)} ` +
      `pokes ${(tm.pokeAttempts / g2).toFixed(1)} won ${(tm.pokeSuccess / g2).toFixed(1)} fumbles ${(tm.fumbles / g2).toFixed(1)} protects/carrierThinks ${(tm.protects / Math.max(1, tm.carrierThinks)).toFixed(3)} pinWhistles ${(tm.pinWhistles / games).toFixed(2)}/game hitsBoards ${(tm.hitsBoards / Math.max(1, tm.hits)).toFixed(2)} icings ${(tm.icings / g2).toFixed(2)} offsides ${(tm.offsides / g2).toFixed(2)}`
  )
  lines.push(specialTeamsLine(sumSpecialTeams(sts), g2))
  lines.push('DANGER per game: ' + (Object.keys(danger.n) as DangerKey[]).map((k) => `${k}=${(danger.n[k] / games).toFixed(2)}`).join(' | '))
  lines.push('BOARDS per game (carrier decisions): ' + Object.entries(tm.boards).map(([k, v]) => `${k}=${(v / games).toFixed(1)}`).join(' | ') + ` | all dump releases ${(tm.dumps / games).toFixed(1)} | saucer passes ${(saucers / games).toFixed(1)} rim-kind passes ${(rimPasses / games).toFixed(1)}`)
  for (const k of Object.keys(danger.ex) as DangerKey[]) for (const x of danger.ex[k].slice(0, 4)) lines.push(`DANGER ${k}: ${x}`)
  lines.push(`SWARM per game: 3+ defenders within 12 ft of the carrier ${(danger.swarm.crowdS / games).toFixed(1)} s; with an attacker unmarked in a scoring area ${(danger.swarm.s / games).toFixed(1)} s (in the slot ${(danger.swarm.slotS / games).toFixed(1)} s), spells >= 1 s ${(danger.swarm.spells / games).toFixed(1)}; loose puck in their own end 3+ of them on it ${(danger.swarm.looseCrowdS / games).toFixed(1)} s, with a man open in their slot ${(danger.swarm.looseS / games).toFixed(1)} s; by zone ${JSON.stringify(Object.fromEntries(Object.entries(danger.swarm.byZone).map(([k, v]) => [k, +(v / games).toFixed(1)])))}; jobs of the men converged (s/game) ${JSON.stringify(Object.fromEntries(Object.entries(danger.swarm.jobs).sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, +(v / games).toFixed(1)])))}`)
  lines.push('SWARM the open slot man (s/game): ' + Object.entries(danger.swarm.why).sort((x, y) => y[1] - x[1]).slice(0, 10).map(([k, v]) => `${k} = ${(v / games).toFixed(2)}`).join(' | '))
  for (const x of danger.swarm.ex) lines.push('SWARM ' + x)
  lines.push(`DEKES per game: on a skater ${((tm.dekes - tm.dekesOnGoalie) / games).toFixed(1)} (won ${(100 * (tm.dekesWon - tm.dekesOnGoalieWon) / Math.max(1, tm.dekes - tm.dekesOnGoalie)).toFixed(0)}%) by zone ${JSON.stringify(dekeZone)} kinds ${JSON.stringify(dekeKind)} | on the goalie ${(tm.dekesOnGoalie / games).toFixed(1)} (won ${(100 * tm.dekesOnGoalieWon / Math.max(1, tm.dekesOnGoalie)).toFixed(0)}%)`)
  lines.push(`AGAINST-THE-PUSH over the band sample (the VT12 measure on ${games} games): ${bandAgainst}/${bandHits} = ${((100 * bandAgainst) / Math.max(1, bandHits)).toFixed(2)}%`)
  lines.push(`GATE ozBack share ${(ozBack / Math.max(1, ozPasses)).toFixed(4)} [<0.40] (agentSim.test NHL-band test; exact at 96 games)`)
  // FLOW_GATES=1: the two small-sample agentSim.test gates a flow change moved (same games as the test)
  if (process.env.FLOW_GATES) {
    let hits = 0
    const against: string[] = []
    const againstDump: string[] = []
    for (let i = 0; i < 16; i++) {
      const out = agentSimGame(team(i), team(i + 6), res, { seed: 970 + i })
      const ct = judgeContacts(out.stream)
      hits += ct.hits
      for (const c of ct.against) {
        against.push(`g${i} ${c.what}`)
        // FLOW_AGAINST=1: the pair around the hit, frame by frame
        if (process.env.FLOW_AGAINST && againstDump.length < 400) {
          const m = / hit (\S+) on (\S+?)[ :(]/.exec(c.what)
          againstDump.push(`AGAINST g${i} ${c.what}`)
          for (const e of out.stream) {
            if (e.type !== 'frame' || e.playT === undefined || e.playT < c.t - 0.55 || e.playT > c.t + 0.8) continue
            const all = [...e.home, ...e.away]
            const h = all.find((q) => q.player === m?.[1])
            const v = all.find((q) => q.player === m?.[2])
            if (h && v) againstDump.push(`   ${(e.playT - c.t).toFixed(2)} hitter (${(h.pos.x * 100).toFixed(1)},${(h.pos.y * 42.5).toFixed(1)}) ${h.job ?? ''}/${h.act ?? '-'} victim (${(v.pos.x * 100).toFixed(1)},${(v.pos.y * 42.5).toFixed(1)}) ${v.job ?? ''}/${v.act ?? '-'} carrier ${e.puckCarrier === v.player ? 'VICTIM' : e.puckCarrier === h.player ? 'hitter' : e.puckCarrier ? 'other' : 'none'}`)
          }
        }
      }
    }
    lines.push(`GATE VT12 against-the-push ${against.length}/${hits} = ${(against.length / hits).toFixed(4)} [<0.03] ${against.slice(0, 8).join(' ; ')}`)
    lines.push(...againstDump)
    {
      // W3 S1 coverage (agentSim.test: doubles + far side + ignored per 60 live minutes, 12 games)
      let liveMin = 0
      const n = { doubles: 0, farSide: 0, ignored: 0, aimless: 0 }
      const ex: string[] = []
      for (let i = 0; i < 12; i++) {
        const out = agentSimGame(team(i), team(i + 3), res, { seed: 900 + i })
        const r = judgeTeamPlay(framesFromStream(out.stream), { gates: SIM_GATES })
        liveMin += r.liveMin
        n.doubles += r.doubles.length
        n.farSide += r.farSide.length
        n.ignored += r.ignored.length
        n.aimless += r.aimless.length
        for (const c of [...r.doubles.slice(0, 1), ...r.farSide.slice(0, 1), ...r.ignored.slice(0, 1)]) if (ex.length < 9) ex.push(`g${i} ${c.what}`)
      }
      const p = (k: number): string => ((k / liveMin) * 60).toFixed(2)
      lines.push(`GATE S1 coverage ${p(n.doubles + n.farSide + n.ignored)} [<5] doubles ${p(n.doubles)} farSide ${p(n.farSide)} ignored ${p(n.ignored)} | aimless ${p(n.aimless)} [<30] | ${ex.join(' ; ')}`)
    }
    const pairs: Array<[CoachSystemId, CoachSystemId]> = [['aggressiveForecheck', 'defensiveShell'], ['lowEventTrap', 'structuredTwoWay']]
    const dz = new Map<CoachSystemId, SeqCase<string>[]>()
    for (const [k, [A, B]] of pairs.entries()) {
      for (let i = 0; i < 3; i++) {
        const [hs, as] = i % 2 === 0 ? [A, B] : [B, A]
        const h0 = team(k * 3 + i)
        const a0 = team(k * 3 + i + 8)
        const out = agentSimGame({ ...h0, coachSystem: hs, tactics: tacticsForSystem(hs, h0.tactics) }, { ...a0, coachSystem: as, tactics: tacticsForSystem(as, a0.tactics) }, res, { seed: 6100 + k * 10 + i })
        const { frames, passes } = systemFramesFromStream(out.stream)
        const r = judgeSystems(frames, passes)
        for (const [side, sys] of [['home', hs], ['away', as]] as const) dz.set(sys, [...(dz.get(sys) ?? []), ...r[side].dzone])
      }
    }
    const share = (s: CoachSystemId, cls: string): string => {
      const cs = (dz.get(s) ?? []).filter((c) => c.declared)
      return `${cs.filter((c) => c.classified === cls).length}/${cs.length}`
    }
    const num = (x: string): number => Number(x.split('/')[0]) / Math.max(1, Number(x.split('/')[1]))
    const sh = share('defensiveShell', 'collapse')
    const st = share('structuredTwoWay', 'collapse')
    lines.push(`GATE VT15 collapse lead ${(num(sh) - num(st)).toFixed(4)} [>0.12] shell ${sh} structured ${st}`)
  }
  lines.push('STREAM longest lulls: ' + flow.lulls.map((l, k) => ({ l, g: lullGame[k]! })).sort((x, y) => y.l.s - x.l.s).slice(0, 12).map(({ l, g }) => `g${g} p${l.period} t=${l.t.toFixed(2)} ${l.s.toFixed(2)}s ${l.area}`).join(', '))

  lines.push(`RULES over ${games} games: offside missed ${rules.offMissed} (entries ${rules.entries}, whistles ${rules.offWhistles}) | faceoffs off the right dot ${rules.foWrong}/${rules.foJudged}, dropped with a man not set ${rules.foUnset} | goals not through the mouth ${rules.goalsBad}/${rules.goals} | six skaters with a goalie in net 1 s+ ${rules.tooMany} | goalie beyond 28 ft of his net ${rules.goalieFar} frames (furthest ${rules.goalieMax.toFixed(0)} ft) | icings ${(tm.icings / g2).toFixed(2)} offsides ${(tm.offsides / g2).toFixed(2)} a team-game`)
  for (const x of rules.ex.slice(0, 30)) lines.push('RULES ' + x)
  lines.push('BAD back passes (first 12): ' + flow.backEx.slice(0, 12).map((b, k) => `g${backGame[k]} p${b.period} t=${b.t.toFixed(1)} ${b.what}`).join(' ; '))
  // ---- the cause table: every sample of a lull, what he chose and what the checker did ----
  if (wantTrace) {
    type Run = { recs: CarrierTrace[] }
    const runs: Run[] = []
    let cur: CarrierTrace[] = []
    let prev: CarrierTrace | null = null
    const close = (): void => {
      if (cur.length * FLOW.frameS >= FLOW.minS - 1e-9) runs.push({ recs: cur })
      cur = []
    }
    for (const r of trace) {
      const same = prev !== null && prev.game === r.game && prev.id === r.id && Math.abs(r.t - prev.t - FLOW.frameS) < 1e-3
      const v = same ? Math.hypot(r.x - prev!.x, r.y - prev!.y) / FLOW.frameS : 99
      if (v < FLOW.slowFtS && r.oppD < FLOW.nearFt) cur.push(r)
      else close()
      prev = r
    }
    close()
    const tally = (key: (r: CarrierTrace) => string, recs: CarrierTrace[]): string => {
      const m: Record<string, number> = {}
      for (const r of recs) m[key(r)] = (m[key(r)] ?? 0) + 1
      return Object.entries(m).sort((x, y) => y[1] - x[1]).slice(0, 14).map(([k, v]) => `${k} ${((100 * v) / Math.max(1, recs.length)).toFixed(1)}%`).join(', ')
    }
    const all = runs.flatMap((r) => r.recs)
    const cmdBucket = (r: CarrierTrace): string => (r.cmdV < 0 ? 'none' : r.cmdV < 3 ? 'cmd<3' : r.cmdV < 10 ? 'cmd3-10' : r.cmdV < 18 ? 'cmd10-18' : 'cmd18+')
    lines.push(`TRACE lulls ${runs.length} (${(runs.length / games).toFixed(1)}/game), samples ${all.length}`)
    lines.push('TRACE carrier state on lull samples: ' + tally((r) => r.why || 'none', all))
    lines.push('TRACE carrier state x commanded speed: ' + tally((r) => `${r.why || 'none'}/${cmdBucket(r)}${r.cmdArrive ? '/arrive' : ''}`, all))
    lines.push('TRACE carrier state at the START of a lull: ' + tally((r) => r.why || 'none', runs.map((r) => r.recs[0]!)))
    lines.push('TRACE lulls by the state that fills most of them: ' + tally((r) => r.why, runs.map((ru) => {
      const m: Record<string, number> = {}
      for (const r of ru.recs) m[r.why || 'none'] = (m[r.why || 'none'] ?? 0) + 1
      const top = Object.entries(m).sort((x, y) => y[1] - x[1])[0]![0]
      return { ...ru.recs[0]!, why: top }
    })))
    lines.push('TRACE nearest checker job: ' + tally((r) => r.oppJob.replace(/:.*/, ''), all))
    lines.push('TRACE nearest checker act: ' + tally((r) => r.oppAct || 'free', all))
    lines.push('TRACE nearest checker: ' + tally((r) => `${r.oppD < 3 ? 'd<3' : r.oppD < 5 ? 'd3-5' : 'd5-8'} ${r.oppV < 3 ? 'still' : r.oppV < 8 ? 'slow' : 'skating'} ${r.oppHit ? 'hitIntent' : ''} ${r.oppStun > 0 ? 'stunned' : ''}`, all))
    lines.push('TRACE area: ' + tally((r) => areaOf(r.x, r.y), all) + ' | zone (attack frame): ' + tally((r) => (r.x * r.a > 25 ? 'OZ' : r.x * r.a < -25 ? 'DZ' : 'NZ'), all))
    lines.push('TRACE lull length (s, floor): ' + tally((r) => `${Math.min(6, Math.floor(r.cmdV))}`, runs.map((ru) => ({ ...ru.recs[0]!, cmdV: ru.recs.length * FLOW.frameS }))))
    // two more things a real player would not do, over every carried sample:
    // standing on the puck with nobody near (>= 1.5 s under 5 ft/s, no checker inside 8 ft), and a
    // checker standing off a stopped carrier (the nearest man 8-15 ft away and himself under 3 ft/s)
    {
      const tallyRuns = (name: string, ok: (r: CarrierTrace, v: number) => boolean): void => {
        const by: Record<string, number> = {}
        const ex: string[] = []
        const detail: string[] = []
        let n = 0
        let s = 0
        let len = 0
        let first: CarrierTrace | null = null
        let p: CarrierTrace | null = null
        const end = (): void => {
          if (first && len * FLOW.frameS >= FLOW.minS - 1e-9) {
            n++
            s += len * FLOW.frameS
            const z = first.x * first.a > 25 ? 'OZ' : first.x * first.a < -25 ? 'DZ' : 'NZ'
            by[z] = (by[z] ?? 0) + 1
            if (ex.length < 5 && len * FLOW.frameS >= 2.5) ex.push(`g${first.game} seed ${5000 + first.game} simT=${first.t.toFixed(1)} ${(len * FLOW.frameS).toFixed(1)}s ${z} adv=${(first.x * first.a).toFixed(0)} y=${first.y.toFixed(0)} why=${first.why}`)
          }
          len = 0
          first = null
        }
        for (const r of trace) {
          const same = p !== null && p.game === r.game && p.id === r.id && Math.abs(r.t - p.t - FLOW.frameS) < 1e-3
          const v = same ? Math.hypot(r.x - p!.x, r.y - p!.y) / FLOW.frameS : 99
          if (ok(r, v)) {
            if (!first) first = r
            len++
            if (detail.length < 14 && first.why === 'protect' && Math.abs(first.x) < 25) detail.push(`   ${name.slice(0, 8)} g${r.game} ${r.t.toFixed(2)} (${(r.x * r.a).toFixed(1)},${r.y.toFixed(1)}) v=${r.v.toFixed(1)} why=${r.why} cmdV=${r.cmdV.toFixed(1)} cmdD=${r.cmdD.toFixed(1)}${r.cmdArrive ? ' arrive' : ''} stun=${r.stun.toFixed(2)} | opp d=${r.oppD.toFixed(1)} v=${r.oppV.toFixed(1)} job=${r.oppJob}`)
          } else end()
          p = r
        }
        end()
        lines.push(...detail)
        lines.push(`TRACE ${name}: ${(n / games).toFixed(1)}/game, ${(s / games).toFixed(1)} s/game, by zone ${JSON.stringify(by)} e.g. ${ex.join(' ; ')}`)
      }
      tallyRuns('standing on the puck with nobody near', (r, v) => v < FLOW.slowFtS && r.oppD >= FLOW.nearFt)
      tallyRuns('checker standing off a stopped carrier', (r, v) => v < FLOW.slowFtS && r.oppD >= FLOW.nearFt && r.oppD < 15 && r.oppV < 3)
    }
    // the zone carried back out with nobody on him: what the carrier was doing as he crossed
    {
      const m: Record<string, number> = {}
      const ex: string[] = []
      let p: CarrierTrace | null = null
      for (const r of trace) {
        if (p && p.game === r.game && p.id === r.id && Math.abs(r.t - p.t - FLOW.frameS) < 1e-3 && p.x * p.a > 26 && r.x * r.a <= 25 && r.oppD > 10) {
          const k = `${p.why}/${p.cmdV < 3 ? 'slow' : 'go'}${p.cmdArrive ? '/arrive' : ''}`
          m[k] = (m[k] ?? 0) + 1
          if (ex.length < 6) ex.push(`g${r.game} seed ${5000 + r.game} simT=${r.t.toFixed(1)} y=${r.y.toFixed(0)} why=${p.why} cmdV=${p.cmdV.toFixed(0)} cmdD=${p.cmdD.toFixed(0)} v=${p.v.toFixed(0)} oppD=${r.oppD.toFixed(0)}`)
        }
        p = r
      }
      lines.push(`TRACE zone carried out unpressed: ${JSON.stringify(m)} e.g. ${ex.join(' ; ')}`)
    }
    const worst = [...runs].sort((x, y) => y.recs.length - x.recs.length)
    for (const ru of [...worst.slice(0, 6), ...worst.filter((_, i) => i % Math.max(1, Math.floor(worst.length / 10)) === 3).slice(0, 10)]) {
      const r0 = ru.recs[0]!
      lines.push(`--- game ${r0.game} t=${r0.t.toFixed(2)} ${(ru.recs.length * FLOW.frameS).toFixed(2)}s ${areaOf(r0.x, r0.y)} adv=${(r0.x * r0.a).toFixed(0)} y=${r0.y.toFixed(0)}`)
      for (const r of ru.recs) lines.push(`   ${r.t.toFixed(2)} v=${r.v.toFixed(1)} why=${r.why || '-'} cmdV=${r.cmdV.toFixed(1)} cmdD=${r.cmdD.toFixed(1)}${r.cmdArrive ? ' arrive' : ''} stun=${r.stun.toFixed(2)} | opp d=${r.oppD.toFixed(1)} v=${r.oppV.toFixed(1)} job=${r.oppJob} act=${r.oppAct || '-'} hit=${r.oppHit ? 1 : 0} cmdV=${r.oppCmdV.toFixed(1)} cmdD=${r.oppCmdD.toFixed(1)} stun=${r.oppStun.toFixed(2)}`)
    }
  }
  mkdirSync('.cache', { recursive: true })
  writeFileSync(join('.cache', `flow${process.env.FLOW_TAG ? '-' + process.env.FLOW_TAG : ''}.txt`), lines.join('\n') + '\n')
  // eslint-disable-next-line no-console
  console.log(lines.slice(0, 4).join('\n'))
}, 3_600_000)
