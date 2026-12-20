/**
 * Match-logic measure (dev only, skipped unless ML_MEASURE=1): the owner's four
 * notes of 2026-12-07 as numbers (src/engine/analysis/matchLogic.ts) - how goals
 * beat the goalie, bodies in front of the net, rushes against a line change.
 *
 *   ML_MEASURE=1 ML_GAMES=24 npx vitest run src/engine/agent/matchLogic.measure.test.ts
 *
 * Games: agentSim.test's NHL-band sample (league 99, team i v i+1, seed 5000+i).
 * ML_TAG names the output (.cache/matchlogic-<tag>.txt). ML_SET=GOALIE_PLAY.on=0,...
 * tries a value without editing source.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { it } from 'vitest'
import type { Player, PlayerId } from '@domain'
import { generateLeague } from '@data/generate'
import { ODD, emptyChangeRush, emptyGoalie, emptyNetFront, emptyOdd, judgeChangeRush, judgeGoalie, judgeNetFront, judgeOdd } from '@engine/analysis/matchLogic'
import { judgeSpecialTeams, sumSpecialTeams, type SpecialTeamsReport } from '@engine/analysis/specialTeams'
import { AFTER_WHISTLE, AGENT_TUNING, BURST, CHANGE_PLAY, GOALIE_PLAY, MOMENTUM_PUSH, NET_FRONT, SHOT_CONTEST, agentSimGame, emptyAgentTelemetry } from './agentSim'
import { BREAKAWAY_DEKE, DEKE, GAP_PLAY, KEEP_IN, PASS_PLAY, ZONE_PLAY, VAL, JOB_HOLD, PERSONA, PRESS_CLOSE, RUSH_PLAY, SLOT_D, SUPPORT_PLAY, SURGE, WALL_PRESS } from './brain'
import { PHYS, SPRINT } from './physics'

const pct = (a: number[], p: number): number => {
  if (a.length === 0) return 0
  const s = [...a].sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]!
}
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)

it.skipIf(!process.env.ML_MEASURE)('match logic: goalie, net front, changes', () => {
  const games = Number(process.env.ML_GAMES ?? 24)
  for (const kv of (process.env.ML_SET ?? '').split(',').filter(Boolean)) {
    const [path, v] = kv.split('=') as [string, string]
    const [obj, key] = path.split('.') as [string, string]
    const tbl = ({ GOALIE_PLAY, AGENT_TUNING, CHANGE_PLAY, NET_FRONT, SUPPORT_PLAY, DEKE, RUSH_PLAY, WALL_PRESS, SHOT_CONTEST, BREAKAWAY_DEKE, BURST, MOMENTUM_PUSH, AFTER_WHISTLE, PERSONA, SPRINT, SURGE, SLOT_D, PRESS_CLOSE, JOB_HOLD, PHYS, VAL, GAP_PLAY, KEEP_IN, PASS_PLAY, ZONE_PLAY } as unknown as Record<string, Record<string, number | boolean>>)[obj]
    if (!tbl || !(key in tbl)) throw new Error(`unknown ${path}`)
    tbl[key] = typeof tbl[key] === 'boolean' ? v === '1' || v === 'true' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const isD = (id: string): boolean => res(id as PlayerId)?.position === 'D'
  const gl = emptyGoalie()
  const sts: SpecialTeamsReport[] = []
  const nf = emptyNetFront()
  const cr = emptyChangeRush()
  const od = emptyOdd()
  let shots = 0
  let goals = 0
  const tm = emptyAgentTelemetry()
  const aw = { scrums: 0, scrumMen: 0, scrumS: 0, jaws: 0, jawS: 0, freezes: 0, pens: 0 }
  let surgeFrames = 0
  let frames = 0
  const surgeGoals = { surging: 0, other: 0 }
  let curSurge: string | undefined
  const nm = { post: 0, bar: 0, slide: 0, saves: 0, dive: 0, blocks: 0, lift: 0, liftWon: 0 }
  let ppGoals = 0
  let en = 0
  for (let i = 0; i < games; i++) {
    const out = agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i, agentTelemetry: tm })
    judgeGoalie(out.stream, gl)
    sts.push(judgeSpecialTeams(out.stream))
    judgeNetFront(out.stream, nf, `g${i}`)
    judgeChangeRush(out.stream, cr, isD, `g${i} seed ${5000 + i}`)
    judgeOdd(out.stream, od, `g${i}`)
    for (const e of out.stream) {
      if (e.type === 'shot') shots++
      if (e.type === 'frame') {
        frames++
        if (e.surge) surgeFrames++
        curSurge = e.surge
      }
      if (e.type === 'goal' && curSurge) {
        const home = out.stream.find((f) => f.type === 'frame' && f.home.some((q) => q.player === e.scorer)) !== undefined
        if ((curSurge === 'home') === home) surgeGoals.surging++
        else surgeGoals.other++
      }
      if (e.type === 'whistle') {
        if (e.detail === 'goalieFreeze') aw.freezes++
        if (e.detail === 'penalty') aw.pens++
        if (e.scrum) {
          aw.scrums++
          aw.scrumMen += e.scrum.players.length
          aw.scrumS += e.scrum.s
        }
        if (e.jaw) {
          aw.jaws++
          aw.jawS += e.jaw.s
        }
      }
      if (e.type === 'missedShot' && e.result === 'post') {
        if (e.iron === 'crossbar') nm.bar++
        else nm.post++
      }
      if (e.type === 'save') {
        nm.saves++
        if ((e.across ?? 0) >= 3) nm.slide++
      }
      if (e.type === 'blockedShot') {
        nm.blocks++
        if (e.dive) nm.dive++
      }
      if (e.type === 'pokeCheck' && e.fromBehind) {
        nm.lift++
        if (e.success) nm.liftWon++
      }
      if (e.type === 'goal') {
        goals++
        if (e.strength === 'pp') ppGoals++
        if (e.strength === 'en') en++
      }
    }
  }
  const f2 = (x: number): string => x.toFixed(2)
  const share = (n: number, d: number): string => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`
  const st = sumSpecialTeams(sts)
  const lines = [
    `games ${games}: goals ${f2(goals / games)} a game (pp ${f2(ppGoals / games)}, PP% ${((100 * st.ppGoals) / Math.max(1, st.opps.home + st.opps.away)).toFixed(1)} of ${f2((st.opps.home + st.opps.away) / games)}, empty net ${f2(en / games)}), shots ${f2(shots / games)}, save% ${(1 - (goals - en) / Math.max(1, shots)).toFixed(4)} | GOALIE_PLAY ${JSON.stringify(GOALIE_PLAY)} finishK ${AGENT_TUNING.finishK}`,
    `GOALS by how the goalie was beaten: ${Object.entries(gl.by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n} (${share(n, gl.goals)}, he was ${f2((gl.offBy[k] ?? 0) / n)} ft off his spot)`).join(' | ')}`,
    `GOALIE off his set spot at the release (ft): all shots on goal median ${f2(pct(gl.offAll, 0.5))} p90 ${f2(pct(gl.offAll, 0.9))} | one-timers (${gl.offOneT.length}) median ${f2(pct(gl.offOneT, 0.5))} p90 ${f2(pct(gl.offOneT, 0.9))} | one-timers off a pass across the slot (${gl.offCross.length}, ${f2(gl.offCross.length / games)} a game) median ${f2(pct(gl.offCross, 0.5))} mean ${f2(mean(gl.offCross))} p90 ${f2(pct(gl.offCross, 0.9))}, scored ${gl.crossGoals} (${share(gl.crossGoals, gl.offCross.length)})`,
    `SHOOTING % by the extra net he had left open (none / up to 10% / 10-30% / over 30%): ${gl.gapShots.map((n, k) => `${share(gl.gapGoals[k]!, n)} of ${n}`).join(' | ')}`,
    `DEKES on the goalie per game: ${f2(tm.dekesOnGoalie / games)} tried, ${f2(tm.dekesOnGoalieWon / games)} won; what the finish was: ${Object.entries(tm.dbg).filter(([k]) => k.startsWith('dekeG:')).map(([k, n]) => `${k.slice(6)} ${f2(n / games)}`).join(', ')}`,
    `GOALIE with the puck behind his goal line: ${gl.behindFrames} frames, chest turned away from the ice in ${gl.backTurned} (${share(gl.backTurned, gl.behindFrames)})`,
    `NET FRONT per game: both sides in the box ${f2(nf.busyS / games)} s | opponents standing in each other ${f2(nf.overlapS / games)} pair-s (${share(nf.overlapS, nf.manS)} of man-s) | sliding sideways over 9 ft/s ${f2(nf.slideS / games)} man-s (${share(nf.slideS, nf.manS)}) | skated through each other ${f2(nf.through / games)} | NET_FRONT ${JSON.stringify(NET_FRONT)}`,
    ...nf.ex.map((x) => 'NET FRONT ' + x),
    `RUSHES per game: breakaways ${f2(cr.breakaways / games)} (against a change ${f2(cr.breakawaysVsChange / games)}, 3+ changing ${f2(cr.breakawaysVsBig / games)}) | odd-man ${f2(cr.oddMan / games)} (against a change ${f2(cr.oddManVsChange / games)}, 3+ changing ${f2(cr.oddManVsBig / games)}) | with a man actually going off: breakaways ${f2(cr.breakawaysVsGoing / games)}, odd-man ${f2(cr.oddManVsGoing / games)} | goals within 8 s of one against a change ${f2(cr.goalsVsChange / games)} | CHANGE_PLAY ${JSON.stringify(CHANGE_PLAY)}`,
    `CHANGES per game: spells ${f2(cr.spells / games)}, by the most men going off at once 1/2/3/4/5+: ${cr.wave.slice(1, 5).map((n) => f2(n / games)).join(' / ')} / ${f2((cr.wave[5]! + cr.wave[6]!) / games)} | both defencemen at once ${f2(cr.bothD / games)} | started when: ${Object.entries(cr.startState).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${f2(n / games)}`).join(', ')}`,
    `SHIFTS (s): forwards median ${f2(pct(cr.shiftF, 0.5))} mean ${f2(mean(cr.shiftF))} p90 ${f2(pct(cr.shiftF, 0.9))} | defence median ${f2(pct(cr.shiftD, 0.5))} mean ${f2(mean(cr.shiftD))} p90 ${f2(pct(cr.shiftD, 0.9))}`,
    ...cr.ex.map((x) => 'RUSH ' + x),
    `SLOW APPROACH (inside ${ODD.nearFt} ft, under ${ODD.slowFtS} ft/s over the last ${ODD.windowS} s, nobody within ${ODD.checkFt} ft): shots ${f2(od.slowUncheckedShots / games)} a game of ${f2(od.shotsNear / games)} close shots (slow at all ${f2(od.slowShots / games)}), GOALS ${f2(od.slowUncheckedGoals / games)} a game of ${f2(od.goalsNear / games)} close goals (released within 0.15 s of the catch - one-timers: ${f2(od.slowUncheckedQuick / games)} shots, ${f2(od.slowUncheckedQuickGoals / games)} goals) | all slow close shots by nearest checker under 3.5 / 3.5-6 / over 6 ft: ${od.slowByCheck.map((n) => f2(n / games)).join(' / ')} a game, goals ${od.slowGoalsByCheck.map((n) => f2(n / games)).join(' / ')} (slow close goals ${f2(od.slowGoals / games)} of ${f2(od.goalsNear / games)})`,
    `SLOW CARRY-IN (had it ${ODD.carryS}+ s of the window): shots by nearest checker under 3.5 / 3.5-6 / over 6 ft ${od.carryByCheck.map((n) => f2(n / games)).join(' / ')} a game, goals ${od.carryGoalsByCheck.map((n) => f2(n / games)).join(' / ')} | origin ${Object.entries(od.carryOrigin).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${f2(n / games)}`).join(', ')}`,
    `GOALIE 2.5 s after a goal (${od.goalieChecked}): still down or in a save ${share(od.goalieDown, od.goalieChecked)}, more than 6 ft from his crease ${share(od.goalieAway, od.goalieChecked)} | BREAKAWAY_DEKE ${JSON.stringify(BREAKAWAY_DEKE)}`,
    `NEAR MISSES per game: off the post ${f2(nm.post / games)}, crossbar ${f2(nm.bar / games)} | sliding saves (3+ ft across) ${f2(nm.slide / games)} of ${f2(nm.saves / games)} saves | diving blocks ${f2(nm.dive / games)} of ${f2(nm.blocks / games)} | stick checks from behind on a man alone ${f2(nm.lift / games)}, won ${f2(nm.liftWon / games)}`,
    `MOMENTUM: a side surging ${share(surgeFrames, frames)} of frames | goals while a side surges: by it ${f2(surgeGoals.surging / games)}, against it ${f2(surgeGoals.other / games)} a game | MOMENTUM_PUSH ${JSON.stringify(MOMENTUM_PUSH)}`,
    `AFTER THE WHISTLE per game: freeze scrums ${f2(aw.scrums / games)} of ${f2(aw.freezes / games)} freezes (${f2(aw.scrumMen / Math.max(1, aw.scrums))} men, ${f2(aw.scrumS / Math.max(1, aw.scrums))} s) | a word with the ref ${f2(aw.jaws / games)} of ${f2(aw.pens / games)} penalty whistles (${f2(aw.jawS / Math.max(1, aw.jaws))} s) | BURST ${JSON.stringify(BURST)} AFTER_WHISTLE.on ${AFTER_WHISTLE.on} PERSONA.on ${PERSONA.on}`,
    `ODDITIES per game: stood ${ODD.standS} s beside a loose puck ${f2(od.standByPuck / games)} | idle ${ODD.idleS} s in live play ${f2(od.idle / games)} | free carrier skating back out of their zone ${f2(od.turnBack / games)} | idle by job (puck near = within 60 ft): ${Object.entries(od.idleBy).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${f2(n / games)}`).join(', ')}`,
    ...od.ex.slice(0, 16).map((x) => 'ODD ' + x),
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync(join('.cache', `matchlogic${process.env.ML_TAG ? '-' + process.env.ML_TAG : ''}.txt`), lines.join('\n') + '\n')
  // eslint-disable-next-line no-console
  console.log(lines.filter((l) => !l.startsWith('NET FRONT g') && !l.startsWith('RUSH g') && !l.startsWith('ODD g')).join('\n'))
}, 3_600_000)
