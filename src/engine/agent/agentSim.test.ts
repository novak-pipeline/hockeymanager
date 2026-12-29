/**
 * Agent engine gates (src/engine/agent): the same contract as the director
 * engine — deterministic, renderer-safe, NHL-calibrated — plus the owner's
 * play-logic rules (no aimless backward passes on the rush, breakaways end in
 * an attempt) and the physical game (hits happen along the boards, penalties
 * come in real infraction types).
 */
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import type { ForecheckSystem, FrameEvent, Player, PlayerId } from '@domain'
import { isEvent } from '@domain'
import { CALIBRATION_TARGETS } from '@calibrate'
import { agentSimGame, emptyAgentTelemetry } from './agentSim'
import { MAX_TOP_FT } from './physics'
import { histPct } from './telemetry'
import { passShape } from '@engine/full/passShape'
import { analyzeGame } from '@engine/analysis'
import { framesFromStream, judgeTeamPlay, SIM_GATES } from '@engine/analysis/teamPlay'
import { judgeOffsideStream } from '@engine/analysis/offside'
import { judgeActionFloor, judgeContacts } from '@engine/analysis/actions'
import { ACTION_FLOOR, PUCK_SPEED, PUCK_SURFACE } from './constraints'
import { goalPath, shotGeometry } from './agentSim'
import { DOT_EZ_X, DOT_NZ_X, DOT_Y } from './rink'
import { DRAWN_DOTS, judgeFaceoffDots, judgeFaceoffSet } from '@engine/analysis/faceoffRule'
import { judgeGoalGeometry } from '@engine/analysis/goalGeometry'
import { streamPeriodBases } from '@domain'
import { judgeSystems, legibility, systemFramesFromStream, type SeqCase } from '@engine/analysis/systemPlay'
import { tacticsForSystem, type CoachSystemId } from '@engine/league/coachProfile'
import { carrierPlayLine, judgeCarrierPlay, sumCarrierPlay } from '@engine/analysis/carrierPlay'
import { judgePuckPlayStream } from '@engine/analysis/puckPlay'
import { judgeSpecialTeams, specialTeamsLine, sumSpecialTeams } from '@engine/analysis/specialTeams'
import type { PenaltyKillFormation, PowerPlayFormation, Team } from '@domain'

/** W3 S4 VT15 gate (design band, measured on the S4 engine: see W3-LOG S4). */
const VT15_GATE = { forecheckFamily: 0.5, collapseLead: 0.12, pressureLead: 0.3 }

/** W3 S5 carrier gate (design band; before/after in W3-LOG S5). */
// W3 S9: games 8 -> 14, bounds unchanged (W3-LOG S9): on 8 games the ping-pong share read
// 10.3% against its 10% bound (one case); 14 and 20 games read 9.5%, and the 480-game
// imported runs 9.4-9.6% (pre-S9 9.8-10.1%). The S9 rush defence also leaves fewer
// breakaways in the sample, so one case moved the net-attack share ~4 points.
// W3 S10: 14 -> 40 games, bounds unchanged: on 14 the ping-pong share read 10.2%, on 20 the
// corner share 10/66 (0.152); on 40 it reads 0.090 with the S10 parts and 0.093 without them.
const CARRIER_GATE = { games: 40, pingShare: 0.1, netAttack: 0.9, corner: 0.12, caught: 0.33 }

/**
 * W3 S8 special-teams gate (design band; before/after in W3-LOG S8): the PP
 * set-up read off the five bodies is the declared one (or its next of kin),
 * the kill's shape and pressure separate the teams that run them, and the
 * stream's PP% is a power play's, not a 5-on-5's.
 */
const S8_GATE = { ppFamily: 0.55, overloadLead: 0.12, boxShare: 0.6, diamondLead: 0.15, pressureLead: 0.15, ppPct: [0.12, 0.32] as const }

/**
 * W3 S10 faceoff-set gate (design: an unset drop is the rare stuck man, 1 in
 * 100 at most; before/after in W3-LOG S10), and the stream gates' samples.
 * W3 S10: samples enlarged, bounds unchanged (W3-LOG S10, owner please check):
 * S1 4 -> 12 games, VT12 12 -> 16, VT8 4 -> 12, S8 one round of the three kits
 * (6 games) -> two (12). On the old samples any change to the sim's random
 * path flipped one to four of them across their bounds (S10 ablations).
 * WORK-QUEUE W (2026-12-22, shot height): S8 two rounds (12 games) -> six (36), bounds unchanged (owner please
 * check). Saves now end by what made them (a glove save held, a pad save kicked out), which moves the random path:
 * on 12 games the box kill's pressure share read 0.63 (0.45 before) and the PK pressure lead 0.08 against its 0.15;
 * on 36 games it reads 0.50 and the lead 0.21 (0.28 with the change switched off), well clear. docs/SHOT-HEIGHT.md.
 */
// (s8Rounds: 6 until 29 December; 36 games read the aggressive kill's lead anywhere from .13 to .25, 72 of them .20)
const S10_GATE = { unsetShare: 0.01, s1Games: 12, vt12Games: 16, vt8Games: 12, s8Rounds: 18 }

/** W3 S6 puck gate (design band; before/after in W3-LOG S6). */
const S6_GATE = { games: 6, reboundFast: 2, gainedPer60: 1.5, throughPer60: 5, ignoredPer60: 1, raceWon: 0.45 }

/** W3 S1 design band for the stream gates (per 60 live minutes / per player-minute). */
// W3 S6: flipsPerPlayerMin 26 -> 28 (OWNER DECISION, see W3-LOG S6): the S6 puck
// changes hands more often (pickups through a man's reach, pucks dying at feet and
// off the boards, races to the predicted spot), and every possession change
// re-plans the shape - 25.3 -> 27.0 on this sample (imported league 25.4 -> 27.7);
// no single S6 part carries it (ablations: 26.1-27.4 with any one or two off).
// Match logic 3: flipsPerPlayerMin 28 -> 33 (OWNER DECISION 2026-12-14, "raise the limit, ship pace"): the skating caps
// now follow real NHL tracking (physics.ts PHYS: harder starts, stops and turns, see the rink-lab report) and a quicker
// game re-plans more per minute - possession changes and races come faster. Measured 32.3 on this sample with the first
// (stronger) rink-lab caps, 27.88 before; each cap alone took it over 28 (start thrust 29.1, stop 28.6, grip 28.6).
// The re-plan flicker itself was cut first (brain.ts JOB_HOLD, plans.ts markHoldS / chaseKeepS).
const TEAM_PLAY_BAND = { aimlessPer60: 30, coveragePer60: 5, flipsPerPlayerMin: 33 }

const data = generateLeague({ seed: 99 })
const resolve = (id: PlayerId): Player => {
  const p = data.players.get(id)
  if (!p) throw new Error(`unknown player ${id}`)
  return p
}
const teams = data.league.teams
const team = (i: number) => data.teams.get(teams[i % teams.length])!

describe('agent engine', () => {
  it('is deterministic for a given seed', () => {
    const a = agentSimGame(team(0), team(1), resolve, { seed: 42 })
    const b = agentSimGame(team(0), team(1), resolve, { seed: 42 })
    expect(a.homeGoals).toBe(b.homeGoals)
    expect(a.awayGoals).toBe(b.awayGoals)
    expect(a.stream.length).toBe(b.stream.length)
    expect(JSON.stringify(a.stream.slice(-400))).toBe(JSON.stringify(b.stream.slice(-400)))
  }, 300000)

  it('emits a renderer-compatible stream: dense frames, legal positions, no skater faster than his legs', () => {
    const t0 = Date.now()
    const out = agentSimGame(team(2), team(3), resolve, { seed: 7 })
    const ms = Date.now() - t0
    // eslint-disable-next-line no-console
    console.log(`agent game simulated in ${ms} ms`)
    expect(out.homeGoals).not.toBe(out.awayGoals)
    const frames = out.stream.filter((e): e is FrameEvent => isEvent(e, 'frame'))
    expect(frames.length).toBeGreaterThan(14000)
    const cap = MAX_TOP_FT * 0.25 + 0.6 // top speed per 0.25 s frame + contact/fp slack
    let prev: FrameEvent | null = null
    let maxStep = 0
    for (const f of frames) {
      expect(f.home.length).toBeGreaterThanOrEqual(3)
      expect(f.home.length).toBeLessThanOrEqual(6)
      for (const s of [...f.home, ...f.away]) {
        expect(Math.abs(s.pos.x)).toBeLessThanOrEqual(1)
        expect(Math.abs(s.pos.y)).toBeLessThanOrEqual(1)
      }
      if (prev && prev.period === f.period && f.t - prev.t < 0.3) {
        for (const side of ['home', 'away'] as const) {
          for (const s of f[side]) {
            const was = prev[side].find((q) => q.player === s.player)
            if (!was) continue
            const d = Math.hypot((s.pos.x - was.pos.x) * 100, (s.pos.y - was.pos.y) * 42.5)
            maxStep = Math.max(maxStep, d)
          }
        }
      }
      prev = f
    }
    expect(maxStep).toBeGreaterThan(0)
    expect(maxStep).toBeLessThanOrEqual(cap)
  }, 300000)

  it('keeps the stream consistent for the renderers: the carried puck on the blade, a downed man in the picture', () => {
    // While puckCarrier is X the puck is on X's blade (a reception names the
    // new carrier only once the puck has arrived), and a man knocked down or
    // pinned is never swapped off the ice mid-fall by a whistle's line change.
    let carried = 0
    let off = 0
    let downs = 0
    let vanish = 0
    for (let i = 0; i < 4; i++) {
      const out = agentSimGame(team(i), team(i + 5), resolve, { seed: 300 + i })
      const m = analyzeGame(out.stream)
      carried += m.counts['motion.carriedFrames'] ?? 0
      off += m.counts['motion.puckOffBlade'] ?? 0
      downs += m.counts['hit.downs'] ?? 0
      vanish += m.counts['motion.downVanish'] ?? 0
    }
    expect(carried).toBeGreaterThan(10000)
    expect(off / carried).toBeLessThanOrEqual(0.01)
    expect(downs).toBeGreaterThan(20)
    expect(vanish).toBe(0)
  }, 400000)

  it('plays with intent (W3 S1): nobody idles in the house, one man per attacker, jobs persist', () => {
    // The team-play detectors on the sim stream (src/engine/analysis/teamPlay.ts),
    // per 60 live minutes. Limits are the design band (docs/gameplan-2026-09-28/W3-DESIGN.md
    // item 2): the engine before S1 measured ~36 aimless, ~6 coverage cases and ~29 job
    // changes per player-minute on the imported league.
    let liveMin = 0
    let aimless = 0
    let coverage = 0
    let flips = 0
    let jobMin = 0
    let jobsSeen = 0
    let newMen = 0
    let newMenWithJob = 0
    for (let i = 0; i < S10_GATE.s1Games; i++) {
      const out = agentSimGame(team(i), team(i + 3), resolve, { seed: 900 + i })
      const onIce = new Set<string>()
      for (const e of out.stream) {
        if (e.type !== 'frame') continue
        const here = [...e.home, ...e.away]
        for (const s of here) {
          if (s.role !== undefined && s.job !== undefined) jobsSeen++
          // A man fresh off the bench in live play has a role and a job on his first frame.
          if (!onIce.has(s.player as string) && onIce.size > 0 && e.puckCarrier !== null) {
            newMen++
            if (s.role !== undefined && s.job !== undefined) newMenWithJob++
          }
        }
        onIce.clear()
        for (const s of here) onIce.add(s.player as string)
      }
      const r = judgeTeamPlay(framesFromStream(out.stream), { gates: SIM_GATES })
      liveMin += r.liveMin
      aimless += r.aimless.length
      coverage += r.doubles.length + r.farSide.length + r.ignored.length
      flips += r.jobFlips
      jobMin += r.jobPlayerMin
    }
    const p60 = (n: number): number => (n / liveMin) * 60
    // eslint-disable-next-line no-console
    console.log(`team play /60 live min: aimless ${p60(aimless).toFixed(1)} coverage ${p60(coverage).toFixed(1)}; job flips ${(flips / jobMin).toFixed(1)}/player-min`)
    expect(jobsSeen).toBeGreaterThan(10000)
    expect(newMen).toBeGreaterThan(50)
    expect(newMenWithJob / newMen).toBeGreaterThan(0.95)
    expect(p60(aimless)).toBeLessThan(TEAM_PLAY_BAND.aimlessPer60)
    expect(p60(coverage)).toBeLessThan(TEAM_PLAY_BAND.coveragePer60)
    expect(flips / jobMin).toBeLessThan(TEAM_PLAY_BAND.flipsPerPlayerMin)
  }, 400000)

  it('blows every offside (owner, reel S1: "he was offside"): carried, passed, shot, chipped or bounced in', () => {
    // The offside judge (src/engine/analysis/offside.ts, also VT18 on the drawn
    // screen) on the sim stream. Before the fix the engine judged only carries
    // and passes / dumps: a shot, a chip, a poke or a block that took the puck
    // over the line was never looked at, the puck was "in" at the line's centre
    // (so a puck riding the line re-entered every substep), and on a delayed
    // offside the man touching the puck was not counted. Imported league: 6.6
    // missed calls a game; generated league below: see W3-LOG S2.
    let entries = 0
    let offsideEntries = 0
    let whistles = 0
    const missed: string[] = []
    for (let i = 0; i < 6; i++) {
      const out = agentSimGame(team(i), team(i + 5), resolve, { seed: 940 + i })
      const r = judgeOffsideStream(out.stream)
      entries += r.entries
      offsideEntries += r.offsideEntries
      whistles += r.whistles
      for (const m of r.missed) missed.push(`g${i} ${m.what}`)
    }
    // eslint-disable-next-line no-console
    console.log(`offside: ${entries} entries, ${offsideEntries} with a man over the line, ${whistles} whistles, ${missed.length} missed`)
    expect(entries).toBeGreaterThan(500)
    expect(offsideEntries).toBeGreaterThan(20)
    expect(whistles).toBeGreaterThan(5)
    expect(missed).toEqual([])
  }, 400000)

  it('holds every action to its floor and every contact to a pair in range (W3 S2, VT12)', () => {
    // constraints.ts: no shot, pass, check, tie-up, stick or goalie action
    // completes faster than its row, and a hit or a tie-up only happens with
    // both bodies in reach. Judged on the stream by @engine/analysis/actions.
    const short: string[] = []
    const apart: string[] = []
    const against: string[] = []
    const byAct: Record<string, number> = {}
    let shots = 0
    let passes = 0
    let hits = 0
    let tieUps = 0
    let hitsWithReceiver = 0
    let streamHits = 0
    let passesTimed = 0
    // (8 games, W3 S6: the against-the-push share is a ~2.5% rate; on 4 games one
    // case either way moved it across the 3% bound with no engine change.
    // 12 since fights: a fight re-rolls the rest of its game, and on 8 games one
    // extra case read 3.04% with nothing hit-related changed. Same bound; over
    // these seeds 12 games give 2.6% with fights vs 2.5% without, 16 give 2.6 / 2.2.)
    for (let i = 0; i < S10_GATE.vt12Games; i++) {
      const out = agentSimGame(team(i), team(i + 6), resolve, { seed: 970 + i })
      const fl = judgeActionFloor(out.stream)
      const ct = judgeContacts(out.stream)
      shots += fl.shots
      passes += fl.passes
      hits += ct.hits
      tieUps += ct.tieUps
      for (const [k, v] of Object.entries(fl.byAct)) byAct[k] = (byAct[k] ?? 0) + v
      for (const c of fl.short) short.push(`g${i} ${c.what}`)
      for (const c of ct.apart) apart.push(`g${i} ${c.what}`)
      for (const c of ct.against) against.push(`g${i} ${c.what}`)
      for (const e of out.stream) {
        if (e.type === 'hit') streamHits++
        if (e.type === 'hit' && e.receiverS !== undefined && e.receiverS > 0) hitsWithReceiver++
        if (e.type === 'pass' && e.releaseS !== undefined && e.releaseS >= ACTION_FLOOR.pass.release.drop - 0.06) passesTimed++
      }
    }
    // eslint-disable-next-line no-console
    console.log(`action floor: ${shots} shots, ${passes} passes, acts ${JSON.stringify(byAct)}; contact pairs: ${hits} hits, ${tieUps} tie-ups`)
    expect(shots).toBeGreaterThan(100)
    expect(passes).toBeGreaterThan(1000)
    expect(passesTimed).toBe(passes)
    for (const a of ['windup', 'release', 'receive', 'tieUp', 'hit', 'stagger', 'save', 'set', 'deke', 'lifted']) expect(byAct[a] ?? 0).toBeGreaterThan(0)
    expect(hits).toBeGreaterThan(100)
    expect(hitsWithReceiver).toBe(streamHits)
    expect(tieUps).toBeGreaterThan(50)
    expect(short).toEqual([])
    expect(apart).toEqual([])
    // W3 S4 (VT11 on the stream): the man hit does not carry on into the
    // check. Before S4 (a 'hit' scored when he skated into the back of the
    // hitter, and a stagger as short as 0.15 s): 3.7% of hits (generated
    // league, 8 games) / 3.8% (imported, 12); after 2.4% / 1.7% (what is
    // left: head-on glancing collisions that slide past each other).
    expect(against.length / hits, against.slice(0, 5).join('\n')).toBeLessThan(0.03)
  }, 400000)

  it('drops every faceoff on the dot its stoppage calls for (W3 S3, owner reel S2: "not dropping on the faceoff dot")', () => {
    // NHL rule 76 by the whistle's detail (faceoffRule.ts), in the painted
    // geometry the 3D sheet uses. Before S3 the engine's end dots were 9 ft up
    // the slot from the painted ones (60 vs 69 ft) and "nearest dot" sent a
    // stoppage inside the zone out to the neutral zone.
    const wrong: string[] = []
    let judged = 0
    const kinds: Record<string, number> = {}
    // W3 S10 (VT7): and SET at the drop - centres on the dot, nobody else in the
    // circle (before S10 on these 4 games: every opening draw and ~1 in 4
    // end-zone draws unset; see W3-LOG S10)
    const unset: string[] = []
    let setJudged = 0
    // 8 games, not 4: with fewer offsides 4 games gave exactly 10 neutral draws. Bounds unchanged.
    for (let i = 0; i < 8; i++) {
      const out = agentSimGame(team(i), team(i + 2), resolve, { seed: 1100 + i })
      const fs = judgeFaceoffSet(out.stream)
      setJudged += fs.judged
      for (const u of fs.unset) unset.push(`g${i} ${u}`)
      const r = judgeFaceoffDots(out.stream, { endX: DOT_EZ_X, neutralX: DOT_NZ_X, y: DOT_Y })
      judged += r.judged.length
      for (const j of r.judged) kinds[j.expected.kind] = (kinds[j.expected.kind] ?? 0) + 1
      for (const w of r.wrong) wrong.push(`g${i} ${w.what}`)
      for (const e of out.stream) if (e.type === 'whistle') expect(e.detail).toBeDefined()
    }
    expect({ endX: DOT_EZ_X, neutralX: DOT_NZ_X, y: DOT_Y }).toEqual(DRAWN_DOTS)
    expect(judged).toBeGreaterThan(150)
    expect(kinds['end'] ?? 0).toBeGreaterThan(50)
    expect(kinds['neutral'] ?? 0).toBeGreaterThan(10)
    expect(wrong).toEqual([])
    expect(setJudged).toBeGreaterThan(150)
    expect(unset.length / setJudged, unset.slice(0, 6).join('\n')).toBeLessThan(S10_GATE.unsetShare)
  }, 600000)

  it('scores only through the mouth: no goal from behind the goal line or at no angle (W3 S3, owner reel S2 breakaway)', () => {
    const bad: string[] = []
    let goals = 0
    for (let i = 0; i < 8; i++) {
      const out = agentSimGame(team(i), team(i + 4), resolve, { seed: 1200 + i })
      const r = judgeGoalGeometry(out.stream)
      goals += r.goals
      for (const b of r.bad) bad.push(`g${i} ${b.what}`)
    }
    expect(goals).toBeGreaterThan(20)
    expect(bad).toEqual([])
    // the geometry rule itself: behind the line no shot; the goal line extended no angle; the slot on net
    expect(shotGeometry({ x: 92, y: 2 }, 1).behind).toBe(true)
    expect(shotGeometry({ x: 88, y: 12 }, 1).onNet).toBe(false)
    expect(shotGeometry({ x: 70, y: 5 }, 1).onNet).toBe(true)
    // a goal's path enters between the posts, from the front, and stays inside the net
    for (const [x, y, ye] of [[80, 20, 2.6], [86, -10, -2.6], [60, 0, 0], [88, 6, 2.5]] as const) {
      const p = goalPath({ x, y }, 1, ye)
      expect(p.x).toBeGreaterThan(89)
      expect(Math.abs(p.y)).toBeLessThan(3)
    }
  }, 600000)

  it('stops the period clock at the whistle and plays 20 minutes of live time a period (W3 S3)', () => {
    const out = agentSimGame(team(1), team(2), resolve, { seed: 77 })
    const frames = out.stream.filter((e): e is FrameEvent => isEvent(e, 'frame'))
    let dead = 0
    let prev: FrameEvent | null = null
    for (const f of frames) {
      expect(f.playT).toBeDefined()
      if (prev && prev.period === f.period) {
        // playback time always runs; the clock never runs faster than it
        expect(f.playT!).toBeGreaterThan(prev.playT!)
        expect(f.t - prev.t).toBeLessThanOrEqual(f.playT! - prev.playT! + 1e-6)
        if (f.t === prev.t) dead++
      }
      prev = f
    }
    // a good share of the frames are dead time (line-ups, changes, celebrations)
    expect(dead / frames.length).toBeGreaterThan(0.05)
    // every regulation period ends at 20:00 of CLOCK, and lasts longer than that on screen
    const ends = out.stream.filter((e) => e.type === 'periodEnd' && e.period <= 3)
    expect(ends.map((e) => e.t)).toEqual([1200, 1200, 1200])
    const bases = streamPeriodBases(out.stream)
    expect(bases.get(2)!).toBeGreaterThan(1250)
    // every stoppage's whistle and its faceoff share one clock reading
    let whistleT: number | null = null
    for (const e of out.stream) {
      if (e.type === 'whistle' && e.reason !== 'goal') whistleT = e.t
      else if (e.type === 'faceoff' && whistleT !== null) {
        expect(e.t).toBeCloseTo(whistleT, 5)
        whistleT = null
      } else if (e.type === 'periodEnd') whistleT = null
    }
  }, 300000)

  it('makes tactic changes only at stop points, and replays them exactly (W3 S3)', () => {
    const hash = (s: unknown[]): string => {
      // FNV-1a over the JSON: cheap and order-sensitive
      const str = JSON.stringify(s)
      let h = 0x811c9dc5
      for (let k = 0; k < str.length; k++) h = Math.imul(h ^ str.charCodeAt(k), 0x01000193) >>> 0
      return h.toString(16)
    }
    const h0 = team(3)
    const a0 = team(4)
    const straight = agentSimGame(h0, a0, resolve, { seed: 31 })
    // an empty list, and no-op records at many stop points: the very same game
    const noop = agentSimGame(h0, a0, resolve, { seed: 31, changes: [] })
    const noops = agentSimGame(h0, a0, resolve, {
      seed: 31,
      changes: [0, 5, 17, 40].map((index) => ({ team: 'home' as const, at: { kind: 'stop' as const, index }, what: 'tactics' as const, tactics: { forecheck: h0.tactics.forecheck } })),
    })
    expect(hash(noop.stream)).toBe(hash(straight.stream))
    expect(hash(noops.stream)).toBe(hash(straight.stream))
    // a real change at the 10th stoppage: identical up to that whistle, then it takes effect there
    const forecheck: ForecheckSystem = h0.tactics.forecheck === '1-2-2' ? '2-1-2' : '1-2-2'
    const changes = [{ team: 'home' as const, at: { kind: 'stop' as const, index: 10 }, what: 'tactics' as const, tactics: { forecheck, hitting: 0.9 } }]
    const changed = agentSimGame(h0, a0, resolve, { seed: 31, changes })
    const tc = changed.stream.findIndex((e) => e.type === 'tacticChange')
    expect(tc).toBeGreaterThan(0)
    const tcEv = changed.stream[tc]!
    expect(tcEv.type === 'tacticChange' && tcEv.at.kind === 'stop' && tcEv.at.index === 10).toBe(true)
    // it comes right after the 10th (0-based) whistle, while play is stopped
    let whistles = 0
    for (let k = 0; k < tc; k++) if (changed.stream[k]!.type === 'whistle') whistles++
    expect(whistles).toBe(11)
    expect(changed.stream[tc - 1]!.type).toBe('whistle')
    expect(hash(changed.stream.slice(0, tc))).toBe(hash(straight.stream.slice(0, tc)))
    // the replay of input + change list: the same stream, event for event
    const replay = agentSimGame(h0, a0, resolve, { seed: 31, changes })
    expect(hash(replay.stream)).toBe(hash(changed.stream))
    // a period-start change: emitted at the intermission, before the period's first faceoff
    const p2 = agentSimGame(h0, a0, resolve, { seed: 31, changes: [{ team: 'away', at: { kind: 'period', period: 2 }, what: 'tactics', tactics: { hitting: 0.95 } }] })
    const k2 = p2.stream.findIndex((e) => e.type === 'tacticChange')
    expect(p2.stream[k2]!.period).toBe(2)
    expect(p2.stream[k2]!.t).toBe(0)
  }, 400000)

  it('takes a strength change in live play through the bench door, never in place mid-ice (W3 S3, VT8)', () => {
    // A man leaves the frames only near his bench door (or in dead time, when
    // the renderer walks him off), and a new man first appears there.
    const gates = [{ x: -22, y: 41 }, { x: 22, y: 41 }]
    const nearGate = (p: { x: number; y: number }): boolean => gates.some((g) => Math.hypot(p.x * 100 - g.x, p.y * 42.5 - g.y) < 10)
    const bad: string[] = []
    let liveSwaps = 0
    let deadSwaps = 0
    let deadMid = 0
    for (let i = 0; i < S10_GATE.vt8Games; i++) {
      const out = agentSimGame(team(i), team(i + 1), resolve, { seed: 1300 + i })
      let prev: FrameEvent | null = null
      let stopped = false
      for (const f of out.stream) {
        if (f.type === 'whistle' || f.type === 'goal' || f.type === 'periodEnd') stopped = true
        if (f.type !== 'frame') continue
        const live = prev && prev.period === f.period && f.t > prev.t && !stopped
        stopped = false
        if (!live && prev && prev.period === f.period) {
          // dead time: a change at the whistle also goes through the door
          // (whistleChange); only a strength change (a penalty, the extra
          // attacker) still redeploys - the count on the ice moves
          if (f.home.length === prev.home.length && f.away.length === prev.away.length) {
            for (const side of ['home', 'away'] as const) {
              const now = new Set(f[side].map((s) => s.player))
              for (const s of prev[side]) if (!now.has(s.player)) { deadSwaps++; if (!nearGate(s.pos)) deadMid++ }
            }
          }
        }
        if (live && prev) {
          // both frames live (the clock moved): changes on the fly only
          for (const side of ['home', 'away'] as const) {
            const now = new Map(f[side].map((s) => [s.player, s.pos]))
            const was = new Map(prev[side].map((s) => [s.player, s.pos]))
            for (const [id, pos] of was) if (!now.has(id)) { liveSwaps++; if (!nearGate(pos)) bad.push(`g${i} P${f.period} ${f.t} ${id} left mid-ice at (${(pos.x * 100).toFixed(0)}, ${(pos.y * 42.5).toFixed(0)})`) }
            for (const [id, pos] of now) if (!was.has(id) && !nearGate(pos)) bad.push(`g${i} P${f.period} ${f.t} ${id} appeared mid-ice at (${(pos.x * 100).toFixed(0)}, ${(pos.y * 42.5).toFixed(0)})`)
          }
        }
        prev = f
      }
    }
    // eslint-disable-next-line no-console
    console.log(`changes: ${liveSwaps} men off on the fly; in dead time ${deadSwaps}, ${deadMid} of them away from the door`)
    expect(liveSwaps).toBeGreaterThan(100)
    expect(bad).toEqual([])
    expect(deadSwaps).toBeGreaterThan(100)
    expect(deadMid / deadSwaps).toBeLessThan(0.1)
  }, 400000)

  it('lands in the NHL band and keeps its play logic over many games', () => {
    const tm = emptyAgentTelemetry()
    const counts: Record<string, number> = {}
    const infractions = new Set<string>()
    let rushBack = 0
    let ozPasses = 0
    let ozBack = 0
    // 96 games: the generated league scores ~2.5 goals per team-game against
    // a lower bound of 2.30, and a 16-game sample swung +-0.4 with any
    // reshuffle of the dice (the engine before W3 S1 read 3.00 on the old
    // 16 seeds and 2.49 over 192 games). The bound is unchanged; the sample
    // is big enough to measure the engine rather than the seeds.
    const games = 96
    for (let i = 0; i < games; i++) {
      const out = agentSimGame(team(i), team(i + 1), resolve, { seed: 5000 + i, agentTelemetry: tm })
      for (const e of out.stream) {
        counts[e.type] = (counts[e.type] ?? 0) + 1
        if (e.type === 'penalty') infractions.add(e.infraction)
      }
      const ps = passShape(out.stream)
      ozPasses += ps.ozPasses
      ozBack += ps.ozBackward
    }
    void rushBack
    const per = (t: string): number => (counts[t] ?? 0) / (games * 2)
    const R = CALIBRATION_TARGETS.perTeamPerGame
    const g2 = games * 2
    // eslint-disable-next-line no-console
    console.log(
      `agent rates/team/game: goal=${per('goal').toFixed(2)} shot=${per('shot').toFixed(1)} blocked=${per('blockedShot').toFixed(1)} ` +
        `hit=${per('hit').toFixed(1)} penalty=${per('penalty').toFixed(2)} takeaway=${per('takeaway').toFixed(1)} giveaway=${per('giveaway').toFixed(1)} ` +
        `faceoff=${per('faceoff').toFixed(1)} pass=${per('pass').toFixed(0)} hitsOnBoards=${(tm.hitsBoards / Math.max(1, tm.hits)).toFixed(2)} ` +
        `accel p50=${histPct(tm.accelHist, 0.5)} speed p50=${histPct(tm.speedHist, 0.5)} ozBack=${(ozBack / Math.max(1, ozPasses)).toFixed(3)} ` +
        `infractions=${[...infractions].join('|')} misses=${(tm.missed / g2).toFixed(1)}`
    )
    const band = (got: number, target: number, tol: number): void => {
      expect(got).toBeGreaterThan(target * (1 - tol))
      expect(got).toBeLessThan(target * (1 + tol))
    }
    band(per('goal'), R.goals, 0.25)
    band(per('shot'), R.shotsOnGoal, 0.2)
    band(per('hit'), R.hits, 0.3)
    band(per('penalty'), R.penalties, 0.35)
    band(per('faceoff'), R.faceoffs, 0.3)
    expect(per('blockedShot')).toBeGreaterThan(R.blockedShots * 0.5)
    // Shots miss the net now and then (the director engine never does).
    expect(tm.missed / g2).toBeGreaterThan(6)
    // Real infraction names, several kinds.
    expect(infractions.size).toBeGreaterThanOrEqual(6)
    // Smooth movement: calm cruising, not max-accel steering.
    expect(histPct(tm.accelHist, 0.5)).toBeLessThan(10)
    // Offensive-zone back passes stay in the NHL band (low-to-high in a
    // settled cycle is hockey; on the rush it isn't — see the scorecard).
    expect(ozBack / Math.max(1, ozPasses)).toBeLessThan(0.4)
  }, 2700000)

  it('the carrier makes plays (W3 S5, owner: "pass ping-pong", "breakaway skated into the corner")', () => {
    // src/engine/analysis/carrierPlay.ts on the sim stream. Bounds are the
    // design band (W3-LOG S5 has the before/after on both leagues).
    const rs = []
    let liveMin = 0
    let camping = 0
    for (let i = 0; i < CARRIER_GATE.games; i++) {
      const out = agentSimGame(team(i), team(i + 3), resolve, { seed: 1200 + i })
      rs.push(judgeCarrierPlay(out.stream))
      const tp = judgeTeamPlay(framesFromStream(out.stream), { gates: SIM_GATES })
      liveMin += tp.liveMin
      camping += tp.camping.length
    }
    const t = sumCarrierPlay(rs)
    // eslint-disable-next-line no-console
    console.log(carrierPlayLine(t, liveMin) + ` | VT16 camping ${camping}`)
    expect(t.passes).toBeGreaterThan(1000)
    expect(t.pingPong / t.passes).toBeLessThan(CARRIER_GATE.pingShare)
    expect(t.breakaways).toBeGreaterThan(10)
    expect((t.attacked + t.fed) / t.breakaways).toBeGreaterThan(CARRIER_GATE.netAttack)
    expect(t.corner / t.breakaways).toBeLessThan(CARRIER_GATE.corner)
    // a breakaway that slows or drifts wide is caught from behind before it ends in anything
    expect(t.caught / (t.caught + t.breakaways)).toBeLessThan(CARRIER_GATE.caught)
    expect(camping).toBe(0)
  }, 900000)

  it('VT15: the coach system is legible on the ice (W3 S4)', () => {
    // Contrasting coaches (the heavy forecheck against the shell, the trap
    // against the structured 1-2-2): what the classifier reads off the
    // positions has to be the system each team declared, and the systems have
    // to look different from each other. Before S4 every team played the same
    // shapes and nothing was declared.
    const pairs: Array<[CoachSystemId, CoachSystemId]> = [['aggressiveForecheck', 'defensiveShell'], ['lowEventTrap', 'structuredTwoWay']]
    const fc = new Map<CoachSystemId, SeqCase<string>[]>()
    const dz = new Map<CoachSystemId, SeqCase<string>[]>()
    let labelled = 0
    for (const [k, [A, B]] of pairs.entries()) {
      // (4 -> 12 games a pair, bounds unchanged: on 4 the trap read 33 of 71 against its 0.5; on 12 it reads 108 of 205, and 121 of 208 before TURN)
      // (12 -> 24, bounds unchanged: the collapse lead read 0.118 on 12 with the units by position, 0.174 on 36)
      for (let i = 0; i < 24; i++) {
        const [hs, as] = i % 2 === 0 ? [A, B] : [B, A]
        const h0 = team(k * 4 + i)
        const a0 = team(k * 4 + i + 8)
        const out = agentSimGame({ ...h0, coachSystem: hs, tactics: tacticsForSystem(hs, h0.tactics) }, { ...a0, coachSystem: as, tactics: tacticsForSystem(as, a0.tactics) }, resolve, { seed: 6100 + k * 10 + i })
        const { frames, passes } = systemFramesFromStream(out.stream)
        labelled += frames.filter((f) => f.homeSystem && f.awaySystem).length
        const r = judgeSystems(frames, passes)
        for (const [side, sys] of [['home', hs], ['away', as]] as const) {
          fc.set(sys, [...(fc.get(sys) ?? []), ...r[side].forecheck])
          dz.set(sys, [...(dz.get(sys) ?? []), ...r[side].dzone])
        }
      }
    }
    const lines: string[] = []
    const share = (m: Map<CoachSystemId, SeqCase<string>[]>, s: CoachSystemId, cls: string): number => {
      const cs = (m.get(s) ?? []).filter((c) => c.declared)
      return cs.length ? cs.filter((c) => c.classified === cls).length / cs.length : 0
    }
    for (const s of ['aggressiveForecheck', 'defensiveShell', 'lowEventTrap', 'structuredTwoWay'] as CoachSystemId[]) {
      const l = legibility(fc.get(s) ?? [])
      const d = legibility(dz.get(s) ?? [])
      lines.push(`${s}: forecheck ${l.matched}/${l.judged} (exact ${l.exact}) ${JSON.stringify(l.table)}; D zone ${d.matched}/${d.judged} ${JSON.stringify(d.table)}`)
    }
    // eslint-disable-next-line no-console
    console.log(`VT15 system legibility:\n  ${lines.join('\n  ')}`)
    expect(labelled).toBeGreaterThan(1000)
    // forecheck: pressure (2-1-2 / 1-2-2) vs sitting back (1-3-1 / 1-4), read off the bodies
    for (const s of ['aggressiveForecheck', 'defensiveShell', 'lowEventTrap', 'structuredTwoWay'] as CoachSystemId[]) {
      const l = legibility(fc.get(s) ?? [])
      expect(l.judged, s).toBeGreaterThan(20)
      expect(l.share, `${s} ${lines.join(' | ')}`).toBeGreaterThan(VT15_GATE.forecheckFamily)
    }
    // the shell sits back further than the trap's F1 (1-4 vs 1-3-1); the heavy forecheck presses where the shell sits back
    expect(share(fc, 'defensiveShell', '1-4')).toBeGreaterThan(share(fc, 'lowEventTrap', '1-4'))
    const pressure = (s: CoachSystemId): number => share(fc, s, '2-1-2') + share(fc, s, '1-2-2')
    expect(pressure('aggressiveForecheck') - pressure('defensiveShell')).toBeGreaterThan(VT15_GATE.pressureLead)
    // D zone: the shell's collapse reads as a collapse far more often than a box team's coverage
    expect(share(dz, 'defensiveShell', 'collapse') - share(dz, 'structuredTwoWay', 'collapse')).toBeGreaterThan(VT15_GATE.collapseLead)
  }, 1_200_000)

  it('VT15 special teams: the power play and the kill are legible, the PP scores like one (W3 S8)', () => {
    // Three special-teams set-ups against each other, home and away: the
    // umbrella with a passive box, the 1-3-1 with the aggressive (pressure)
    // box, the overload with a passive diamond. Before S8 nothing was
    // declared and the kill had one shape and one pressure (W3-LOG S8).
    const kits: Array<[PowerPlayFormation, PenaltyKillFormation]> = [['umbrella', 'box'], ['1-3-1', 'aggressive'], ['overload', 'diamond']]
    const withKit = (t: Team, k: [PowerPlayFormation, PenaltyKillFormation]): Team => ({ ...t, tactics: { ...t.tactics, specialTeams: { powerPlay: k[0], penaltyKill: k[1] } } })
    const pp = new Map<string, SeqCase<string>[]>()
    const pk = new Map<string, SeqCase<string>[]>()
    const press = new Map<string, SeqCase<string>[]>()
    const sts = []
    let g = 0
    for (let r = 0; r < S10_GATE.s8Rounds; r++) for (let i = 0; i < kits.length; i++) {
      for (const swap of [false, true]) {
        const [hk, ak] = swap ? [kits[(i + 1) % 3]!, kits[i]!] : [kits[i]!, kits[(i + 1) % 3]!]
        const out = agentSimGame(withKit(team(g), hk), withKit(team(g + 7), ak), resolve, { seed: 6400 + g })
        g++
        sts.push(judgeSpecialTeams(out.stream))
        const { frames, passes } = systemFramesFromStream(out.stream)
        const r = judgeSystems(frames, passes)
        for (const [side, k] of [['home', hk], ['away', ak]] as const) {
          pp.set(k[0], [...(pp.get(k[0]) ?? []), ...r[side].pp])
          pk.set(k[1], [...(pk.get(k[1]) ?? []), ...r[side].pk])
          press.set(k[1], [...(press.get(k[1]) ?? []), ...r[side].pkPress])
        }
      }
    }
    const share = (m: Map<string, SeqCase<string>[]>, k: string, cls: string): number => {
      const cs = (m.get(k) ?? []).filter((c) => c.declared)
      return cs.length ? cs.filter((c) => c.classified === cls).length / cs.length : 0
    }
    const st = sumSpecialTeams(sts)
    const lines = [...pp.keys()].map((k) => { const l = legibility(pp.get(k) ?? []); return `PP ${k}: ${l.exact}/${l.judged} ${JSON.stringify(l.table)}` })
    for (const k of pk.keys()) lines.push(`PK ${k}: box ${share(pk, k, 'box').toFixed(2)} diamond ${share(pk, k, 'diamond').toFixed(2)} aggressive ${share(press, k, 'aggressive').toFixed(2)} (${(press.get(k) ?? []).length})`)
    // eslint-disable-next-line no-console
    console.log(`VT15 special teams:\n  ${lines.join('\n  ')}\n${specialTeamsLine(st, g * 2)}`)
    for (const k of ['umbrella', '1-3-1', 'overload']) expect(legibility(pp.get(k) ?? []).judged, k).toBeGreaterThan(15)
    // the umbrella and the 1-3-1 read as themselves; the overload (its strong-side
    // triangle reads as an umbrella's flank and low man whenever the puck swings
    // to the weak side) only stands out from the other two set-ups
    for (const k of ['umbrella', '1-3-1']) expect(legibility(pp.get(k) ?? []).exactShare, `${k} ${lines.join(' | ')}`).toBeGreaterThan(S8_GATE.ppFamily)
    expect(share(pp, 'overload', 'overload') - Math.max(share(pp, 'umbrella', 'overload'), share(pp, '1-3-1', 'overload')), lines.join(' | ')).toBeGreaterThan(S8_GATE.overloadLead)
    expect(share(pk, 'box', 'box')).toBeGreaterThan(S8_GATE.boxShare)
    expect(share(pk, 'diamond', 'diamond') - share(pk, 'box', 'diamond')).toBeGreaterThan(S8_GATE.diamondLead)
    expect(share(press, 'aggressive', 'aggressive') - share(press, 'box', 'aggressive')).toBeGreaterThan(S8_GATE.pressureLead)
    const opps = st.opps.home + st.opps.away
    expect(opps).toBeGreaterThan(20)
    expect(st.ppGoals / opps).toBeGreaterThan(S8_GATE.ppPct[0])
    expect(st.ppGoals / opps).toBeLessThan(S8_GATE.ppPct[1])
  }, 1_800_000)

  it('plays the puck: a plausible speed, real bounces, nobody skates through it (W3 S6, VT20 / VT21)', () => {
    // src/engine/analysis/puckPlay.ts on the sim stream, plus the sim's own
    // puck telemetry. Before S6 (generated league, these 6 games): rebounds
    // leaving faster than half the shot 22, skated through 168 (27.6 / 60 live
    // min), passes and dumps up to 100 ft/s, the man with the best predicted
    // intercept winning the race 0.33. See W3-LOG S6.
    let live = 0
    let overCap = 0
    let gained = 0
    let reboundFast = 0
    let through = 0
    let ignored = 0
    let races = 0
    let won = 0
    let contactGain = 0
    const maxS: Record<string, number> = {}
    for (let i = 0; i < S6_GATE.games; i++) {
      const tm = emptyAgentTelemetry()
      const out = agentSimGame(team(i), team(i + 4), resolve, { seed: 1300 + i, agentTelemetry: tm })
      const r = judgePuckPlayStream(out.stream)
      live += r.liveMin
      overCap += r.overCap.length
      gained += r.gained.length
      reboundFast += r.reboundFast.length
      through += r.skateThrough.length
      ignored += r.ignored.length
      races += tm.puck.races
      won += tm.puck.raceWonPredicted
      contactGain += tm.puck.gained
      for (const [k, v] of Object.entries(tm.puck.maxSpeed)) maxS[k] = Math.max(maxS[k] ?? 0, v)
    }
    const p60 = (n: number): number => (n / live) * 60
    // eslint-disable-next-line no-console
    console.log(`puck /60 live min: over cap ${p60(overCap).toFixed(2)} sped up ${p60(gained).toFixed(2)} fast rebounds ${reboundFast} skated through ${p60(through).toFixed(2)} ignored ${p60(ignored).toFixed(2)}; races won by the predicted man ${(won / races).toFixed(3)}; max ${JSON.stringify(maxS)}`)
    expect(overCap).toBe(0)
    expect(contactGain).toBe(0)
    expect(reboundFast).toBeLessThanOrEqual(S6_GATE.reboundFast)
    expect(p60(gained)).toBeLessThan(S6_GATE.gainedPer60)
    expect(p60(through)).toBeLessThan(S6_GATE.throughPer60)
    expect(p60(ignored)).toBeLessThan(S6_GATE.ignoredPer60)
    expect(won / races).toBeGreaterThan(S6_GATE.raceWon)
    expect(maxS['pass'] ?? 0).toBeLessThanOrEqual(PUCK_SPEED.pass + 1e-6)
    expect(maxS['dump'] ?? 0).toBeLessThanOrEqual(PUCK_SPEED.pass + 1e-6)
    expect(maxS['rebound'] ?? 0).toBeLessThanOrEqual(PUCK_SURFACE.blocker.cap)
  }, 600000)
})
