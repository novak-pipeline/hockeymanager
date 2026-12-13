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
import { AGENT_TUNING, CHANGE_PLAY, GOALIE_PLAY, NET_FRONT, SHOT_CONTEST, agentSimGame, emptyAgentTelemetry } from './agentSim'
import { BREAKAWAY_DEKE, DEKE, RUSH_PLAY, SUPPORT_PLAY, WALL_PRESS } from './brain'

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
    const tbl = ({ GOALIE_PLAY, AGENT_TUNING, CHANGE_PLAY, NET_FRONT, SUPPORT_PLAY, DEKE, RUSH_PLAY, WALL_PRESS, SHOT_CONTEST, BREAKAWAY_DEKE } as unknown as Record<string, Record<string, number | boolean>>)[obj]
    if (tbl && key in tbl) tbl[key] = typeof tbl[key] === 'boolean' ? v === '1' || v === 'true' : Number(v)
  }
  const data = generateLeague({ seed: 99 })
  const res = (id: PlayerId): Player => data.players.get(id)!
  const teams = data.league.teams
  const team = (i: number) => data.teams.get(teams[i % teams.length]!)!
  const isD = (id: string): boolean => res(id as PlayerId)?.position === 'D'
  const gl = emptyGoalie()
  const nf = emptyNetFront()
  const cr = emptyChangeRush()
  const od = emptyOdd()
  let shots = 0
  let goals = 0
  const tm = emptyAgentTelemetry()
  let ppGoals = 0
  let en = 0
  for (let i = 0; i < games; i++) {
    const out = agentSimGame(team(i), team(i + 1), res, { seed: 5000 + i, agentTelemetry: tm })
    judgeGoalie(out.stream, gl)
    judgeNetFront(out.stream, nf, `g${i}`)
    judgeChangeRush(out.stream, cr, isD, `g${i} seed ${5000 + i}`)
    judgeOdd(out.stream, od, `g${i}`)
    for (const e of out.stream) {
      if (e.type === 'shot') shots++
      if (e.type === 'goal') {
        goals++
        if (e.strength === 'pp') ppGoals++
        if (e.strength === 'en') en++
      }
    }
  }
  const f2 = (x: number): string => x.toFixed(2)
  const share = (n: number, d: number): string => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`
  const lines = [
    `games ${games}: goals ${f2(goals / games)} a game (pp ${f2(ppGoals / games)}, empty net ${f2(en / games)}), shots ${f2(shots / games)}, save% ${(1 - (goals - en) / Math.max(1, shots)).toFixed(4)} | GOALIE_PLAY ${JSON.stringify(GOALIE_PLAY)} finishK ${AGENT_TUNING.finishK}`,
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
    `SLOW APPROACH (inside ${ODD.nearFt} ft, under ${ODD.slowFtS} ft/s over the last ${ODD.windowS} s, nobody within ${ODD.checkFt} ft): shots ${f2(od.slowUncheckedShots / games)} a game of ${f2(od.shotsNear / games)} close shots (slow at all ${f2(od.slowShots / games)}), GOALS ${f2(od.slowUncheckedGoals / games)} a game of ${f2(od.goalsNear / games)} close goals | all slow close shots by nearest checker under 3.5 / 3.5-6 / over 6 ft: ${od.slowByCheck.map((n) => f2(n / games)).join(' / ')} a game, goals ${od.slowGoalsByCheck.map((n) => f2(n / games)).join(' / ')} (slow close goals ${f2(od.slowGoals / games)} of ${f2(od.goalsNear / games)})`,
    `SLOW CARRY-IN (had it ${ODD.carryS}+ s of the window): shots by nearest checker under 3.5 / 3.5-6 / over 6 ft ${od.carryByCheck.map((n) => f2(n / games)).join(' / ')} a game, goals ${od.carryGoalsByCheck.map((n) => f2(n / games)).join(' / ')} | origin ${Object.entries(od.carryOrigin).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${f2(n / games)}`).join(', ')}`,
    `GOALIE 2.5 s after a goal (${od.goalieChecked}): still down or in a save ${share(od.goalieDown, od.goalieChecked)}, more than 6 ft from his crease ${share(od.goalieAway, od.goalieChecked)} | BREAKAWAY_DEKE ${JSON.stringify(BREAKAWAY_DEKE)}`,
    `ODDITIES per game: stood ${ODD.standS} s beside a loose puck ${f2(od.standByPuck / games)} | idle ${ODD.idleS} s in live play ${f2(od.idle / games)} | free carrier skating back out of their zone ${f2(od.turnBack / games)}`,
    ...od.ex.slice(0, 16).map((x) => 'ODD ' + x),
  ]
  mkdirSync('.cache', { recursive: true })
  writeFileSync(join('.cache', `matchlogic${process.env.ML_TAG ? '-' + process.env.ML_TAG : ''}.txt`), lines.join('\n') + '\n')
  // eslint-disable-next-line no-console
  console.log(lines.filter((l) => !l.startsWith('NET FRONT g') && !l.startsWith('RUSH g') && !l.startsWith('ODD g')).join('\n'))
}, 3_600_000)
