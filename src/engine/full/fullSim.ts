/**
 * Full-fidelity match engine (docs/ARCHITECTURE.md §5, build step #3) —
 * DIRECTOR / CHOREOGRAPHER architecture.
 *
 * Where the quick-sim aggregates a game into 40-second shifts, this engine
 * steps play forward every FRAME_DT seconds and emits a positional `frame` on
 * each step — the dense GameStream a renderer animates. Discrete events (shot,
 * save, goal, hit, penalty, faceoff) are layered on top at the tick they occur.
 *
 * Play is no longer emergent soup. It is DIRECTED:
 *
 *   - THE DIRECTOR (director.ts) is a seeded semi-Markov sampler over BEATS —
 *     breakout, regroup, entryCarry, entryDump, entryFailedOffside,
 *     cyclePossession, pointShot, seamOneTimer, rushShot, wraparound,
 *     reboundScramble, turnoverCounter, dzClear, icingWhistle, offsideWhistle,
 *     goalieFreeze, penaltyWhistle, lineChange, faceoff. Transition weights and
 *     hazard rates derive from CALIBRATION_TARGETS.sequences (real NHL
 *     play-by-play rhythm: stoppages per game, zone-time shares, entry and
 *     rush-shot rates, whistle cadence), with NHL-shaped fallbacks until that
 *     optional field lands. Team strength, tactics, and the strength state
 *     modulate the weights — better teams sample more offensive-zone beats, a
 *     trap team suppresses opponent carries, a PP shoots more eagerly.
 *
 *   - THE CHOREOGRAPHER (playbook.ts) renders each beat as an authored play —
 *     BREAKOUT_WHEEL / BREAKOUT_RIM, NZ_REGROUP, ENTRY_CARRY_WIDE (trailers
 *     hard-clamped ONSIDE), ENTRY_DUMP_CHASE, OZ_CYCLE, POINT_SHOT_SCREEN,
 *     SEAM_ONE_TIMER, RUSH_2v1/3v2, WRAPAROUND_JAM, REBOUND_CRASH — while the
 *     defending side simultaneously runs its counter-template from
 *     formations.ts (1-2-2 / 2-1-2 / trap forechecks, box+1 or man D-zone
 *     coverage, rush gap control, PK box/diamond vs PP umbrella/1-3-1/overload,
 *     faceoff lineups at the correct nine dots).
 *
 *   - OFFSIDES are real: at the data-driven rate an entry dies offside — a
 *     winger visibly beats the puck across the line, the whistle goes, and the
 *     faceoff comes back to the neutral-zone dot nearest the blue line.
 *
 * Shot OUTCOMES keep the calibrated machinery: every attempt's danger comes
 * from the real NHL xG surface at the true origin (lookupXg), blocks split off
 * via ON_GOAL_SHARE, finishing is reconciled by FINISH_K against the goalie's
 * composite, and rebounds become live pucks both teams crash.
 *
 * Skating uses per-player top speed (~24–34 ft/s from composites.skating) with
 * finite acceleration, so no skater ever moves more than topSpeed × dt in one
 * tick. The puck flies at real speeds (passes ~60–90 ft/s, shots ~90–130 ft/s)
 * and dump-ins/clears/rebounds become LOOSE pucks that both teams race to.
 *
 * Stoppages — goals, goalie freezes, icings, offsides, penalties, and "other"
 * (puck out of play) — all stop play at NHL cadence; both teams then SKATE to
 * the proper one of the nine dots and a real faceoff is conducted.
 *
 * Strength states are REAL, not just rate multipliers:
 *   - A penalized team ices 4 skaters (3 if two minors overlap; never fewer)
 *     drawn from its penaltyKillUnits; the opponent deploys a powerPlayUnit.
 *   - Penalty expiry is tracked on the ABSOLUTE game clock so a minor taken
 *     late in a period is still being killed after the intermission.
 *   - Regular-season overtime is 3-on-3 (5 minutes, sudden death) followed by a
 *     shootout; `rules: 'playoff'` instead plays repeated 20-minute 5v5
 *     sudden-death periods until somebody scores — never a shootout.
 *   - A team down 1–2 in the last stretch of regulation pulls its goalie for a
 *     6th skater (the goalie snapshot parks at the bench); goals into the empty
 *     net carry strength 'en'.
 */
import type {
  GoalStrength,
  Player,
  PlayerId,
  SkaterSnapshot,
  Team,
  XY,
  Zone
} from '@domain'
import { Rng } from '@engine/shared/rng'
import { type GameRules, type OvertimeFormat, overtimeFormat, playoffScoringMult } from '@engine/shared/rules'
import { penaltyStart, releaseEarliest } from '@engine/shared/penaltyClock'
import { emptyStat, type GameOutcome, type GamePlayerStat } from '@engine/shared/outcome'
import { scoreEffectMult, benchTilt, tiltedWeights } from '@engine/shared/scoreEffects'
import { goaliePullWindow } from '@engine/shared/goaliePull'
import { goalieNightFactor } from '@engine/shared/goalieNight'
import { decisionOf, hooked } from '@engine/shared/goalieHook'
import { shooterPlan, shootoutOrder, shootoutSkill, shootoutGoalChance } from '@engine/shared/shootout'
import { rollFightPlan, fightRngFor, FIGHT_MAJOR_SECONDS } from '@engine/shared/fights'
import { rollInGameInjury, inGameInjuryRngFor, fragilityWeight } from '@engine/shared/inGameInjury'
import { CALIBRATION_TARGETS, lookupXg, SAMPLE_RATES } from '@calibrate'
import {
  FRAME_DT,
  LEAGUE_AVG,
  O_BLUE,
  X_FT,
  Y_FT,
  clamp,
  distFt,
  isBackwardPass,
  nearestIdx,
  type BeatKind,
  type Ctx,
  type FullSimTelemetry,
  type RSkater,
  type ShotKind,
  type StoppageCounts,
  type Unit
} from './types'
import { steer, type MoveOrder } from './movement'
import { defenderOrders, faceoffOrders, faceoffSpot } from './formations'
import { attackPlayOrders, phaseForPlay, type PlayId } from './playbook'
import { Director } from './director'
import { coachFitMultiplier } from '@engine/league/coachProfile'
import { gameLevelAvg as sharedGameLevelAvg } from '@engine/shared/ratingLevel'
import { Legs } from '@engine/shared/legs'

const PERIOD_SECONDS = 1200
const REGULATION_PERIODS = 3
const OT_SECONDS = 300
const SHIFT_SECONDS = 40

const PENALTY_SECONDS = 120
// PP/PK shot-rate multipliers. With a REAL man advantage on the ice (5v4 units)
// part of the historical 1.6×/0.7× imbalance now emerges from the extra/missing
// skater itself, so the explicit multipliers are retuned smaller.
const PP_SHOT_MULT = 2.0
/** Power-play finishing edge over even strength (see tryShoot). */
const PP_FINISH_MULT = 2.05
const PK_SHOT_MULT = 0.75
// A 6th attacker (goalie pulled) tilts the ice without a penalty.
const EXTRA_ATTACKER_SHOT_MULT = 1.25

// Home last-change matching: how often a matching home bench answers the
// opponent's top line with its checking line at even strength.
const FULL_LINE_MATCH_P = 0.65
const BENCH_X = 0.97
const BENCH_Y = -0.85
/** P(goal) for an unblocked shot at an empty net. */
const EN_GOAL_P = 0.85

// --- Data-driven calibration (src/calibrate/targets.json, from real NHL PBP) ---
//
// Event rates and shot danger come from real play-by-play, not feel. Per-tick
// probabilities are the per-game NHL targets spread over the number of
// "decision" ticks a game produces (a tick where the puck is settled on a
// carrier — not in flight, not loose, not waiting for a faceoff).
// DECISION_TICKS_PER_GAME was measured from the engine itself (see the
// calibration snapshot in calibration.test.ts).
const RATES = SAMPLE_RATES
const XG = CALIBRATION_TARGETS.xgSurface
const FENWICK_FALLBACK = CALIBRATION_TARGETS.shooting.fenwickShootingPct

const DECISION_TICKS_PER_GAME = 8700

/** What fraction of shot attempts reach the net (the rest are blocked). */
const ON_GOAL_SHARE = RATES.shotsOnGoal / (RATES.shotsOnGoal + RATES.blockedShots)

// Correction applied to the empirical xG so that GOALS/game match the target:
// the director's shot mix is structure-weighted (screens, seams, rushes), so it
// is higher-quality than a flat league average; this scalar reconciles the two.
// Measured against the engine, then frozen. (0.6 → 0.53 with step 0 of the
// match-engine plan: carriers with a clear lane now attack the slot instead of
// passing back to the point, so the average attempt is more dangerous; goals
// landed 3.54 → 3.81/team/game at 0.6, re-reconciled here.)
const FINISH_K = 0.52

/** Share of director-offered (non-rebound, non-one-timer) shot chances actually taken. */
const SHOT_VOLUME = 0.8

// Non-shot events: per-game target → per-decision-tick probability. Hits and
// takeaways are gated on the pressuring defender actually being near the puck
// (a check from across the rink would look absurd), so their constants carry a
// measured boost for the fraction of ticks that pass the proximity gate.
const HIT_P = ((2 * RATES.hits) / DECISION_TICKS_PER_GAME) * 1.78
const TAKEAWAY_P = ((2 * RATES.takeaways) / DECISION_TICKS_PER_GAME) * 2.25
const GIVEAWAY_P = (2 * RATES.giveaways) / DECISION_TICKS_PER_GAME
const PENALTY_P = RATES.penalties / DECISION_TICKS_PER_GAME

// ---------------------------------------------------------------------------
// EHM-depth tactics multiplier helpers.
// Each new optional field defaults to 0.5 → multiplier 1.0, so generated
// teams (tactics = defaults / undefined) produce byte-identical simulation
// output and the calibration tests remain green.
// ---------------------------------------------------------------------------

/**
 * Map a 0–1 slider centred at 0.5 to a multiplier in [lowEnd, highEnd].
 * At 0.5 the result is exactly 1.0 (neutral).
 */
/**
 * A team's shot appetite from its tactics: the mean of tempo.shotEagerness and
 * the shooting slider, mapped to 0.7–1.3 (neutral 0.5 → 1.0). Bounded so no
 * slider combination can blow up shot volume.
 */
export function shotAppetite(team: { tactics: { tempo: { shotEagerness: number }; shooting?: number } }): number {
  const v = (team.tactics.tempo.shotEagerness + (team.tactics.shooting ?? 0.5)) / 2
  return Math.max(0.7, Math.min(1.3, 1 + (v - 0.5) * 0.6))
}

export function sliderMult(val: number | undefined, lowEnd: number, highEnd: number): number {
  const v = val ?? 0.5
  if (v <= 0.5) return 1 + (v - 0.5) * 2 * (1 - lowEnd)
  return 1 + (v - 0.5) * 2 * (highEnd - 1)
}

export { goaliePullWindow } from '@engine/shared/goaliePull'

// Passing tempo: base per-tick chance, raised by defensive pressure and pace.
/**
 * How far the `passing` slider may move pass frequency (#154).
 *
 * MEASURED DEFECT: this band used to be 0.6 … 1.5, and the lever audit priced
 * that span at **−66 standings points over 82 games** with a 24-shot-per-game
 * collapse. That is not a stylistic tradeoff, it is a self-destruct button — and
 * it was live, because coach profiles set `passing` from their offence and risk
 * axes, so hiring a puck-movement coach quietly cost a club ~26 points.
 *
 * The cause is one-sidedness: the model charges the COST of passing more (ticks
 * burned, turnover exposure) and pays none of the BENEFIT (real puck movement
 * buys shot quality, not just fewer shots). Until the danger model pays that
 * benefit — a modelling change, not an audit fix — the honest move is to keep
 * the slider a stylistic nudge rather than a season-ending one. See
 * docs/LEVER-AUDIT.md §3.
 *
 * Neutral-preserving: at the default 0.5 the multiplier is exactly 1.0, so a
 * club that never touches the slider sims byte-identically to before.
 */
const PASS_SLIDER_LOW = 0.9
const PASS_SLIDER_HIGH = 1.12

const PASS_BASE = 0.06
// Force the carrier to move the puck if he holds it longer than this (ticks).
const MAX_HOLD_TICKS = 20

// Puck speeds in real ft/s.
const SHOT_SPEED_MIN = 90
const SHOT_SPEED_RANGE = 40
const DUMP_SPEED = 95
const CLEAR_SPEED = 102
/** Per-tick decay of a loose puck's velocity (ice friction). */
const LOOSE_FRICTION = 0.93
/** A skater this close (ft) to a loose puck can pick it up. */
const RECOVER_FT = 5.5

// Dead-time tuning: a faceoff is conducted once both centers reach the dot.
const FACEOFF_MIN_WAIT = 6
const FACEOFF_MAX_WAIT = 48
const FACEOFF_READY_FT = 8
/**
 * Goal celebration: ticks where the scoring team skates to the scorer.
 * 16 ticks = 4.0 s at 0.25 s/tick.
 */
const GOAL_CELEBRATION_TICKS = 16
/**
 * Faceoff-staging ticks added on top of celebration (skaters travel to dots).
 * The existing FACEOFF_MIN_WAIT / FACEOFF_READY_FT gate finishes the job;
 * this gives them an extended dead window to travel from the celebration cluster.
 */
const GOAL_EXTRA_STAGING_TICKS = 14

/** The nine faceoff dots, matching the dots the renderer draws. */
const CENTER_DOT: XY = { x: 0, y: 0 }
const EZ_X = 0.6
const NZ_DOT_X = 0.2
const DOT_Y = 0.55

const ALL_DOTS: XY[] = [
  CENTER_DOT,
  { x: -NZ_DOT_X, y: -DOT_Y },
  { x: -NZ_DOT_X, y: DOT_Y },
  { x: NZ_DOT_X, y: -DOT_Y },
  { x: NZ_DOT_X, y: DOT_Y },
  { x: -EZ_X, y: -DOT_Y },
  { x: -EZ_X, y: DOT_Y },
  { x: EZ_X, y: -DOT_Y },
  { x: EZ_X, y: DOT_Y }
]

/** Empirical xG for a shot from normalized rink position toward the attacked net. */
export function shotXg(puck: XY, attackSign: number): number {
  const dxFt = Math.abs(attackSign * 89 - puck.x * 100) // along-ice ft to that net
  const yFt = Math.abs(puck.y * 42.5)
  const dist = Math.hypot(dxFt, yFt)
  const angle = (Math.atan2(yFt, Math.max(dxFt, 0.0001)) * 180) / Math.PI
  return lookupXg(XG, dist, angle, FENWICK_FALLBACK)
}

const FWD_LINE_WEIGHTS = [0.3, 0.27, 0.24, 0.19]
const DEF_PAIR_WEIGHTS = [0.38, 0.34, 0.28]
const SPECIAL_UNIT_WEIGHTS = [0.62, 0.38]
/** How many men a coach trusts in 3v3 overtime. */
const OT_ROTATION = 8

/** Formation slots by on-ice skater count. 5v5 keeps [LW, C, RW, LD, RD]. */
const SLOTS_BY_COUNT: Record<number, number[]> = {
  3: [1, 3, 4],
  4: [0, 2, 3, 4],
  5: [0, 1, 2, 3, 4],
  6: [0, 1, 2, 3, 4, 1]
}

export function stat(ctx: Ctx, id: PlayerId): GamePlayerStat {
  let s = ctx.stats.get(id)
  if (!s) {
    s = emptyStat(id)
    ctx.stats.set(id, s)
  }
  return s
}

export function weightedIndex(rng: Rng, weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0)
  let r = rng.float(0, total)
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]
    if (r <= 0) return i
  }
  return weights.length - 1
}

/** An active minor. Expiry is on the ABSOLUTE game clock, not period-local —
 * a penalty taken at 19:10 of the 2nd is still being killed at 0:30 of the 3rd. */
interface BoxedPenalty {
  /** When the clock starts, if he had to wait for one (shared/penaltyClock.ts). */
  from?: number
  expiresAt: number
  playerId: PlayerId
}

export type DeployKind = 'ev' | 'pp' | 'pk' | 'ot'

export class TeamSim {
  readonly team: Team
  readonly resolve: (id: PlayerId) => Player
  /** Mean lineup quality (≈ league avg 50) — the director's strength input. */
  readonly strength: number
  /** Who has carried how much tonight (shared/legs.ts). */
  readonly legs = new Legs()
  private readonly isDefence = (id: string): boolean => this.resolve(id as PlayerId)?.position === 'D'
  /** Whether this side defends the +x or -x net this period (set per period). */
  defendsPositive = false
  goals = 0
  unit!: Unit
  penalties: BoxedPenalty[] = []
  /** Net empty for an extra attacker (trailing late in regulation). */
  pulled = false
  /** "<kind>:<count>" of the current deployment, so strength changes redeploy. */
  deployKey = ''
  /** Multiplier on goals this goalie concedes tonight (mean 1.0; <1 = hot, >1 =
   *  leaking) — the "hot goalie / off night" lever, rolled once per game. */
  goalieNight = 1
  /** The night of any of his goalies (set once per game), for the man who comes in. */
  nightOf: (id: PlayerId) => number = () => 1
  /** The man coming in for a goalie who has been shelled, until he is in the net (shared/goalieHook.ts). Once a game. */
  relief: PlayerId | null = null
  relieved = false
  /** Tonight's goalie: the starter, then the man who relieved him. */
  netman(): PlayerId { return this.unit?.goalie.player.id ?? this.team.lines.goalies[0] }
  /** Whether this side has the last change (set once by fullSimGame). */
  isHome = false
  /** Combatants serving fighting majors — off the ice until expiry, but no
   *  strength-state effect (coincidental majors substitute). */
  sidelined: BoxedPenalty[] = []
  /** A goal re-created as a point shot (highlights/reenact.ts): this defenceman shoots whenever he has it out at the
   *  point. Never set in a real game. */
  pointShooter?: string

  constructor(team: Team, resolve: (id: PlayerId) => Player) {
    this.team = team
    this.resolve = resolve
    const ids = [...team.lines.forwards.flat(), ...team.lines.defensePairs.flat()]
    let s = 0
    let n = 0
    for (const id of ids) {
      const p = resolve(id)
      s +=
        (p.composites.scoring +
          p.composites.playmaking +
          p.composites.skating +
          p.composites.defensiveZone) /
        4
      n++
    }
    this.strength = n > 0 ? s / n : LEAGUE_AVG
  }

  /** Net this side defends (+1 / -1). */
  ownSign(): number {
    return this.defendsPositive ? 1 : -1
  }

  /** Net this side attacks (+1 / -1). */
  attackSign(): number {
    return this.defendsPositive ? -1 : 1
  }

  /**
   * Put a unit on the ice for the given strength state. When `inherit` is given
   * the incoming skaters take the outgoing skaters' slot positions, so the
   * change is seamless on screen; otherwise they fan out in their own end.
   */
  deploy(rng: Rng, kind: DeployKind, count: number, inherit?: XY[], opp?: TeamSim, tilt = 0): void {
    const ids = this.deployIds(rng, kind, count, opp, tilt)
    const slots = SLOTS_BY_COUNT[ids.length] ?? SLOTS_BY_COUNT[5]
    const sign = this.ownSign()
    const skaters: RSkater[] = ids.map((id, i) => ({
      player: this.resolve(id),
      pos: inherit?.[i]
        ? { x: inherit[i].x, y: inherit[i].y }
        : { x: sign * 0.35, y: FORMATION_Y[slots[i]] },
      vel: { x: 0, y: 0 }
    }))
    const goalie: RSkater = this.unit?.goalie ?? {
      player: this.resolve(this.team.lines.goalies[0]),
      pos: { x: sign * 0.93, y: 0 },
      vel: { x: 0, y: 0 }
    }
    this.unit = { skaters, slots, goalie }
    this.deployKey = `${kind}:${count}`
  }

  /** Choose the player ids for a unit, skipping anyone sitting in the box. */
  private deployIds(rng: Rng, kind: DeployKind, count: number, opp?: TeamSim, tilt = 0): PlayerId[] {
    const lines = this.team.lines
    const boxed = new Set(this.penalties.map((p) => p.playerId))
    for (const f of this.sidelined) boxed.add(f.playerId)
    let base: PlayerId[]
    if (kind === 'pp' || kind === 'pk') {
      const units = kind === 'pp' ? lines.powerPlayUnits : lines.penaltyKillUnits
      base =
        units.length > 0
          ? units[weightedIndex(rng, kind === 'pk' ? this.legs.weigh(units.map((_, i) => SPECIAL_UNIT_WEIGHTS[i] ?? 0.2), units, this.isDefence) : units.map((_, i) => SPECIAL_UNIT_WEIGHTS[i] ?? 0.2))]
          : []
    } else if (kind === 'ot') {
      base = this.bestSkaters(count, boxed)
    } else {
      const matched = this.matchedLine(rng, opp)
      // A won matchup is a five-man answer: checking line + shutdown pair.
      // Otherwise the rotation rolls — tilted late in a tight game (bench
      // shortens toward the top lines) or a blowout (depth rolls). tilt 0 →
      // the exact base weights, byte-identical.
      const fwd = matched ?? lines.forwards[weightedIndex(rng, this.legs.weigh(tiltedWeights(FWD_LINE_WEIGHTS, tilt), lines.forwards, this.isDefence))]
      const pair = matched
        ? this.shutdownPair() ?? lines.defensePairs[weightedIndex(rng, DEF_PAIR_WEIGHTS)]
        : lines.defensePairs[weightedIndex(rng, this.legs.weigh(tiltedWeights(DEF_PAIR_WEIGHTS, tilt), lines.defensePairs, this.isDefence))]
      base = [...fwd, ...pair]
    }
    const out: PlayerId[] = []
    for (const id of base) if (!boxed.has(id) && !out.includes(id)) out.push(id)
    // A 3-man kill keeps one forward + both defensemen of the [F,F,D,D] unit.
    if (kind === 'pk' && count === 3 && out.length === 4) out.splice(1, 1)
    // Four on four, four on three: a forward sits, not the only defenceman; three on three is two forwards and one.
    if ((kind === 'ev' || kind === 'pp') && count < 5 && out.length === 5) out.splice(2, 1)
    // The 6th skater (goalie pulled) is the best finisher off the bench.
    if (count === 6 && out.length === 5) {
      const extra = this.bestExtraAttacker(out, boxed)
      if (extra) out.push(extra)
    }
    // Fill any shortfall (boxed unit members) from the even-strength lines.
    for (const id of [...lines.forwards.flat(), ...lines.defensePairs.flat()]) {
      if (out.length >= count) break
      if (!boxed.has(id) && !out.includes(id)) out.push(id)
    }
    return out.slice(0, count)
  }

  private readonly otTurns = new Map<string, number>()

  /** 3v3 overtime: the best skaters go first, then the next ones; nobody plays all five minutes. Forwards listed first. */
  private bestSkaters(n: number, boxed: Set<PlayerId>): PlayerId[] {
    const lines = this.team.lines
    const seen = new Set<PlayerId>()
    const candidates: Player[] = []
    for (const id of [...lines.forwards.flat(), ...lines.defensePairs.flat()]) {
      if (boxed.has(id) || seen.has(id)) continue
      seen.add(id)
      candidates.push(this.resolve(id))
    }
    const overall = (p: Player): number =>
      p.composites.scoring + p.composites.playmaking + p.composites.skating + p.composites.defensiveZone
    candidates.sort((a, b) => overall(b) - overall(a) || (a.id < b.id ? -1 : 1))
    const turns = (p: Player): number => this.otTurns.get(p.id as string) ?? 0
    const order = candidates.slice(0, OT_ROTATION).sort((a, b) => turns(a) - turns(b) || overall(b) - overall(a) || (a.id < b.id ? -1 : 1))
    // Two forwards at least, whoever is due: three defencemen came out for a turn, and one of them took the draw.
    const isD = (p: Player): boolean => p.position === 'D'
    const backs = order.filter(isD).slice(0, Math.max(1, n - 2))
    let picked = order.filter((p) => !isD(p) || backs.includes(p)).slice(0, n)
    if (picked.length < n) picked = [...picked, ...candidates.filter((p) => !isD(p) && !picked.includes(p))].slice(0, n)
    for (const p of picked) this.otTurns.set(p.id as string, turns(p) + 1)
    picked.sort((a, b) => (a.position === 'D' ? 1 : 0) - (b.position === 'D' ? 1 : 0))
    return picked.map((p) => p.id)
  }

  /**
   * Home last change: when this bench matches lines, the opponent's top line is
   * currently out at even strength, and the matchup roll lands, answer with the
   * checking line (best defensive forward unit). Returns null to fall through to
   * the normal rotation. Gated hard on the tactic (false by default) and on
   * isHome, so ordinary games consume zero extra rng and replay byte-for-byte.
   * deployBoth rotates the away bench FIRST when home matches (last change), so
   * the counter targets the unit actually taking the ice.
   */
  private matchedLine(rng: Rng, opp?: TeamSim): PlayerId[] | null {
    if (!this.isHome || this.team.tactics.lineMatching !== true) return null
    if (!opp || opp.deployKey !== 'ev:5' || !opp.unit) return null
    const offense = (p: Player): number => p.composites.scoring * 0.6 + p.composites.playmaking * 0.4
    const oppFwds = opp.unit.skaters.filter((r) => r.player.position !== 'D')
    if (oppFwds.length === 0) return null
    const onIceAvg = oppFwds.reduce((s, r) => s + offense(r.player), 0) / oppFwds.length
    if (onIceAvg < opp.topLineAvg() - 1) return null // not their big line
    if (!rng.chance(FULL_LINE_MATCH_P)) return null // even at home you don't win every change
    const checking = this.checkingLine()
    return checking && checking.length > 0 ? checking : null
  }

  private _topLineAvg: number | undefined
  /** Best forward line's average offense — the bar for "their top line is out". */
  topLineAvg(): number {
    if (this._topLineAvg === undefined) {
      const offense = (p: Player): number => p.composites.scoring * 0.6 + p.composites.playmaking * 0.4
      let best = 0
      // Lines can be short or empty at runtime (domain/team.ts), whatever the tuple type says.
      const lines: ReadonlyArray<readonly PlayerId[]> = this.team.lines.forwards
      for (const line of lines) {
        if (line.length === 0) continue
        const a = line.reduce((s, id) => s + offense(this.resolve(id)), 0) / line.length
        if (a > best) best = a
      }
      this._topLineAvg = best
    }
    return this._topLineAvg
  }

  private _checkingLine: PlayerId[] | null | undefined
  /** The matchup line: best defensive read among lines that can still hold
   *  their own (within 6 overall of the best line) — a coach matches with his
   *  best CREDIBLE checkers, never a badly overmatched fourth line. */
  private checkingLine(): PlayerId[] | null {
    if (this._checkingLine === undefined) {
      const lines = this.team.lines.forwards
      const ovr = (line: readonly PlayerId[]): number =>
        line.reduce((s, id) => {
          const c = this.resolve(id).composites
          return s + (c.scoring + c.playmaking + c.skating + c.defensiveZone) / 4
        }, 0) / line.length
      const populated = lines.filter((l) => l.length > 0)
      const best = populated.length > 0 ? Math.max(...populated.map(ovr)) : 0
      this._checkingLine = this.bestDefensiveUnit(populated.filter((l) => ovr(l) >= best - 6))
    }
    return this._checkingLine
  }

  private _shutdownPair: PlayerId[] | null | undefined
  /** The defense pair with the best defensive read — the shutdown pair. */
  private shutdownPair(): PlayerId[] | null {
    if (this._shutdownPair === undefined) {
      this._shutdownPair = this.bestDefensiveUnit(this.team.lines.defensePairs)
    }
    return this._shutdownPair
  }

  private bestDefensiveUnit(units: readonly (readonly PlayerId[])[]): PlayerId[] | null {
    const defense = (p: Player): number => p.composites.defensiveZone * 0.6 + p.composites.takeaway * 0.4
    let best: PlayerId[] | null = null
    let bestAvg = -1
    for (const unit of units) {
      if (unit.length === 0) continue
      const a = unit.reduce((s, id) => s + defense(this.resolve(id)), 0) / unit.length
      if (a > bestAvg) { bestAvg = a; best = [...unit] }
    }
    return best
  }

  private bestExtraAttacker(onIce: PlayerId[], boxed: Set<PlayerId>): PlayerId | null {
    let best: Player | null = null
    for (const id of this.team.lines.forwards.flat()) {
      if (boxed.has(id) || onIce.includes(id)) continue
      const p = this.resolve(id)
      if (!best || p.composites.scoring > best.composites.scoring) best = p
    }
    return best ? best.id : null
  }

  /** Men short on the ice for penalties (never more than two, however many sit). */
  menShort(): number {
    return Math.min(2, this.penalties.length)
  }

  /** Fewer men out there than the other side: a man each in the box is four on four, not two penalty kills. */
  shorthanded(opp: TeamSim): boolean {
    return this.menShort() > opp.menShort()
  }

  /** Drop minors (and served fighting majors) as of absolute game-clock `absT`. */
  prunePenalties(absT: number): void {
    if (this.penalties.length > 0) this.penalties = this.penalties.filter((p) => p.expiresAt > absT)
    if (this.sidelined.length > 0) this.sidelined = this.sidelined.filter((p) => p.expiresAt > absT)
  }

  clearEarliestPenalty(absT: number): void {
    this.penalties = releaseEarliest(this.penalties, absT)
  }

  /** A man sent off for `seconds`: his clock runs at once, or when one of two running ones is over. Returns the seconds he waits. */
  sendOff(playerId: PlayerId, absT: number, seconds: number): number {
    const from = penaltyStart(this.penalties, absT)
    this.penalties.push({ from, expiresAt: from + seconds, playerId })
    return from - absT
  }
}

/** Resting y-offsets for slots [LW, C, RW, LD, RD] when fanning out. */
const FORMATION_Y = [-0.42, 0, 0.42, -0.28, 0.28]

export function avg(skaters: RSkater[], pick: (p: Player) => number): number {
  if (skaters.length === 0) return LEAGUE_AVG
  let s = 0
  for (const r of skaters) s += pick(r.player)
  return s / skaters.length
}

function snapshot(unit: Unit): SkaterSnapshot[] {
  return unit.skaters.map((r) => ({ player: r.player.id, pos: { x: r.pos.x, y: r.pos.y } }))
}

export function pushFrame(
  ctx: Ctx,
  t: number,
  period: number,
  home: TeamSim,
  away: TeamSim,
  puck: XY,
  carrier: PlayerId | null
): void {
  ctx.stream.push({
    t,
    period,
    type: 'frame',
    home: snapshot(home.unit),
    away: snapshot(away.unit),
    homeGoalie: { player: home.unit.goalie.player.id, pos: { ...home.unit.goalie.pos } },
    awayGoalie: { player: away.unit.goalie.player.id, pos: { ...away.unit.goalie.pos } },
    puck: { x: puck.x, y: puck.y },
    puckCarrier: carrier
  })
}

export function pickAssists(rng: Rng, skaters: RSkater[], scorerId: PlayerId): PlayerId[] {
  const mates = skaters.filter((r) => r.player.id !== scorerId)
  if (mates.length === 0) return []
  // Forward bias: defencemen pick up point assists but forwards drive most of
  // the playmaking, so D contribute at a reduced share (mirrors quickSim). Total
  // assists per goal are unchanged.
  const weights = mates.map((r) => {
    const base = 1 + r.player.composites.playmaking
    return r.player.position === 'D' ? base * 0.6 : base
  })
  const assists: PlayerId[] = []
  if (rng.chance(0.85)) {
    const primary = weightedIndex(rng, weights)
    assists.push(mates[primary].player.id)
    if (rng.chance(0.6) && mates.length > 1) {
      let sec = weightedIndex(rng, weights)
      if (sec === primary) sec = (sec + 1) % mates.length
      assists.push(mates[sec].player.id)
    }
  }
  return assists
}

/**
 * Index of the skater who takes the draw. Real hockey: the centre takes it —
 * always, even when a defenceman on the unit has a better faceoff rating (which
 * happens with synthesized/imported ratings). Prefer an actual centreman (the
 * best faceoff man among them if a line dresses two), then whoever sits in the
 * centre slot if he is a forward, then the best faceoff man among the forwards;
 * a defenceman only when there is no forward out there at all.
 */
export function takerIdxOf(unit: Unit): number {
  let best = -1
  for (let i = 0; i < unit.skaters.length; i++) {
    if (unit.skaters[i].player.position !== 'C') continue
    if (
      best < 0 ||
      unit.skaters[i].player.composites.faceoffWin > unit.skaters[best].player.composites.faceoffWin
    )
      best = i
  }
  if (best >= 0) return best
  const fwd = (i: number): boolean => unit.skaters[i]?.player.position !== 'D'
  const centreSlot = unit.slots.indexOf(1)
  if (centreSlot >= 0 && centreSlot < unit.skaters.length && fwd(centreSlot)) return centreSlot
  best = 0
  for (let i = 1; i < unit.skaters.length; i++) {
    if (fwd(i) !== fwd(best) ? fwd(i) : unit.skaters[i].player.composites.faceoffWin > unit.skaters[best].player.composites.faceoffWin)
      best = i
  }
  return best
}

function countNear(skaters: RSkater[], p: XY, ft: number): number {
  let n = 0
  for (const r of skaters) if (distFt(r.pos, p) < ft) n++
  return n
}

/** Feet from point p to the segment a→b (all normalized rink coords). */
function segDistFt(p: XY, a: XY, b: XY): number {
  const ax = a.x * X_FT
  const ay = a.y * Y_FT
  const dx = b.x * X_FT - ax
  const dy = b.y * Y_FT - ay
  const px = p.x * X_FT - ax
  const py = p.y * Y_FT - ay
  const len2 = dx * dx + dy * dy
  const t = len2 > 1e-9 ? clamp((px * dx + py * dy) / len2, 0, 1) : 0
  return Math.hypot(px - dx * t, py - dy * t)
}

/** Closest defender (feet) to the passing lane a→b, ignoring the ends' last 3 ft. */
export function laneClearanceFt(from: XY, to: XY, defenders: readonly RSkater[]): number {
  let best = 99
  for (const r of defenders) {
    // A defender standing ON the passer (checking him) doesn't block the lane.
    if (distFt(r.pos, from) < 3) continue
    best = Math.min(best, segDistFt(r.pos, from, to))
  }
  return best
}

/**
 * Where a pass to `to` should be aimed: lead the receiver to where he will be
 * when the puck arrives (speed in ft/s).
 */
function leadPoint(from: XY, to: RSkater, speedFt: number): XY {
  const tEst = distFt(from, to.pos) / speedFt
  return {
    x: clamp(to.pos.x + (to.vel.x * tEst) / X_FT, -0.95, 0.95),
    y: clamp(to.pos.y + (to.vel.y * tEst) / Y_FT, -0.92, 0.92)
  }
}

/** Feet of open ice around p (distance to the nearest defender). */
function openIceFt(p: XY, defenders: readonly RSkater[]): number {
  let best = 99
  for (const r of defenders) best = Math.min(best, distFt(r.pos, p))
  return best
}

/**
 * Real pressure on the carrier: a defender inside stick reach (~8 ft) who is
 * closing on him (or already on top of him). The only situation in which a
 * backward pass in the offensive half is a hockey play rather than a bail-out
 * for no reason.
 */
function underRealPressure(cs: RSkater, defenders: readonly RSkater[]): boolean {
  for (const r of defenders) {
    const d = distFt(r.pos, cs.pos)
    if (d >= 8) continue
    if (d < 5) return true
    // Closing speed: defender velocity relative to the carrier, along the line to him.
    const ux = ((cs.pos.x - r.pos.x) * X_FT) / d
    const uy = ((cs.pos.y - r.pos.y) * Y_FT) / d
    const closing = (r.vel.x - cs.vel.x) * ux + (r.vel.y - cs.vel.y) * uy
    if (closing > 1) return true
  }
  return false
}

/**
 * A clear lane to the net: attacking half-slot range and no defending skater
 * inside a 6-ft corridor between the carrier and the goal mouth.
 */
function laneToNet(cs: RSkater, a: number, defenders: readonly RSkater[]): boolean {
  const adv = cs.pos.x * a
  if (adv < 0.5 || adv > 0.87) return false
  const net: XY = { x: a * 0.89, y: 0 }
  if (distFt(cs.pos, net) > 36) return false
  for (const r of defenders) {
    // A man draped on him (within a stride) takes the lane away too.
    if (distFt(r.pos, cs.pos) < 9) return false
    if ((r.pos.x - cs.pos.x) * a < -0.02) continue // beaten: behind the carrier
    if (segDistFt(r.pos, cs.pos, net) < 8) return false
  }
  return true
}

export interface PeriodOutcome {
  /** True if a sudden-death period ended on a goal. */
  ended: boolean
}

export interface PeriodSpec {
  period: number
  lengthSeconds: number
  /** Sudden death: the first goal ends the period (and the game). */
  suddenDeath: boolean
  /** Absolute game-clock seconds elapsed before this period started. */
  absBase: number
  /** Even-strength skater count: 5, or 3 for regular-season overtime. */
  baseSkaters: 3 | 5
}

/** A stoppage waiting on a faceoff: both teams skate to the dot, then drop it. */
interface PendingFaceoff {
  dot: XY
  zone: Zone
  /** Ticks waited (can start negative for goal-celebration dead time). */
  wait: number
}

/** A beat in progress: the director's pick plus the choreography it runs. */
interface ActiveBeat {
  kind: BeatKind
  play: PlayId
  team: TeamSim
  /** Ticks elapsed within this beat. */
  ticks: number
  /** Ticks before the director re-samples (or the beat self-resolves). */
  dwell: number
  /** Strong side (sign of puck.y) frozen at beat start. */
  side: number
  /** Counterattack with the defenders genuinely beat. */
  oddMan: boolean
  /** Carrier clean past EVERY defender — drives the net, never passes. */
  breakaway: boolean
  /** One-shot flag (set-play pass thrown, rush entry credited, …). */
  passMade: boolean
  /** Featured skater index (offside winger, seam receiver, dump chaser). */
  targetIdx: number
  /** The carrier has a clear lane to the net and is attacking it (no pass). */
  attack: boolean
}

function simPeriod(
  ctx: Ctx,
  home: TeamSim,
  away: TeamSim,
  spec: PeriodSpec,
  director: Director
): PeriodOutcome {
  const { rng } = ctx
  const { period, lengthSeconds, suddenDeath, absBase, baseSkaters } = spec
  home.defendsPositive = period % 2 === 0 // home attacks +x on odd periods
  away.defendsPositive = !home.defendsPositive

  const clk = { t: 0 }
  const puck: XY = { x: 0, y: 0 }
  /** Loose-puck velocity in ft/s (only meaningful when the puck is loose). */
  const looseV = { x: 0, y: 0 }
  let possession: TeamSim = home
  let carrier: PlayerId | null = null
  let beat: ActiveBeat | null = null
  let pending: PendingFaceoff | null = null
  /** Ticks remaining of a live-rebound window (quick put-back chances). */
  let reboundTicks = 0
  /** Game-clock second of each side's last completed zone entry (rush window). */
  const entryAt = new Map<TeamSim, number>()
  let lastShift = 0
  let endedSuddenDeath = false
  let heldBy: PlayerId | null = null
  let heldTicks = 0
  /** Open breakaway episode (telemetry only — never read by the sim). */
  let bkEp: { team: TeamSim; id: PlayerId } | null = null
  const closeBreakaway = (how: 'shot' | 'forwardPass' | 'backPass' | 'lost'): void => {
    if (bkEp && ctx.telemetry) ctx.telemetry.breakaways[how]++
    bkEp = null
  }

  // A puck in flight (pass/shot/dump): advances by (vx,vy) per tick until it lands.
  // (`as`: only the closures below assign it, which the compiler's flow analysis cannot see.)
  let flight = null as { vx: number; vy: number; ticks: number; onLand: () => void } | null

  /**
   * When non-null the puck is DEAD at this position — it does not move and
   * every frame emits it here.  The dead position is cleared only when the
   * faceoff event fires and the puck is placed at the dot.  This guarantees:
   *   - No frame ever shows the puck sliding from net to dot between a
   *     whistle and the faceoff (renderers may interpolate frames but they
   *     MUST NOT interpolate across the whistle/faceoff boundary — that snap
   *     is explicitly documented as legal in the stream contract).
   *   - The displacement invariant for the puck only needs to be enforced
   *     between frames that do NOT have a whistle/faceoff between them.
   */
  let deadPuckPos = null as XY | null

  /**
   * Goal-celebration phase: runs for GOAL_CELEBRATION_TICKS before the engine
   * switches into the normal faceoff-staging (pending) state.
   *
   *   - Scoring team's skaters converge toward the scorer's position.
   *   - Conceding team's skaters peel away toward their own bench/blue-line.
   *   - Puck stays pinned at the net (deadPuckPos).
   */
  let celebration = null as {
    scoringTeam: TeamSim
    defTeam: TeamSim
    scorerPos: XY
    ticks: number
  } | null

  const otherOf = (team: TeamSim): TeamSim => (team === home ? away : home)
  const carrierSkater = (): RSkater | undefined =>
    possession.unit.skaters.find((r) => r.player.id === carrier)

  const noteBeat = (k: BeatKind): void => {
    if (ctx.telemetry) ctx.telemetry.beats[k]++
  }
  const noteStop = (k: keyof StoppageCounts): void => {
    if (ctx.telemetry) ctx.telemetry.stoppages[k]++
  }

  /** What strength state a team should be deployed at right now. */
  const desiredFor = (team: TeamSim, opp: TeamSim): { kind: DeployKind; count: number } => {
    if (baseSkaters === 3) {
      // 3-on-3 OT: a penalty gives the OTHER side a 4th skater; nobody drops below 3.
      const adv = clamp(opp.penalties.length - team.penalties.length, 0, 1)
      return { kind: 'ot', count: 3 + adv }
    }
    const extra = team.pulled ? 1 : 0
    return { kind: team.shorthanded(opp) ? 'pk' : opp.shorthanded(team) ? 'pp' : 'ev', count: 5 - team.menShort() + extra }
  }

  /** Credit time-on-ice for the shift just completed. #175: also split each
   *  skater's ice time into pp/pk buckets from the strength state he was deployed
   *  at (deployKey is set at deploy() and reflects the shift now ending, since a
   *  strength change credits BEFORE redeploying). */
  const creditShift = (upTo: number): void => {
    const dur = upTo - lastShift
    for (const team of [home, away]) {
      const kind = team.deployKey.split(':')[0] // 'ev' | 'pp' | 'pk' | 'ot'
      for (const r of team.unit.skaters) {
        const s = stat(ctx, r.player.id)
        s.toi += dur
        if (kind === 'pp') s.ppToi = (s.ppToi ?? 0) + dur
        else if (kind === 'pk') s.pkToi = (s.pkToi ?? 0) + dur
      }
      stat(ctx, team.unit.goalie.player.id).toi += dur
      team.legs.skated(team.unit.skaters.map((r) => r.player.id as string), dur)
    }
    lastShift = upTo
  }

  /** Deploy `team` at its desired strength, optionally announcing a lineChange. */
  const deployTeam = (team: TeamSim, opp: TeamSim, inherit?: XY[], announce = true): void => {
    const d = desiredFor(team, opp)
    // Bench shortening: score + clock tilt this side's even-strength rotation.
    const tilt = benchTilt(team.goals - opp.goals, (period - 1 + clk.t / lengthSeconds) / 3)
    team.deploy(rng, d.kind, d.count, inherit, opp, tilt)
    if (announce) {
      noteBeat('lineChange')
      ctx.stream.push({
        t: clk.t,
        period,
        type: 'lineChange',
        team: team.team.id,
        onIce: team.unit.skaters.map((r) => r.player.id)
      })
    }
  }

  /** Redeploy any side whose strength state changed (penalty start/expiry, pull). */
  const syncStrength = (): void => {
    for (const [team, opp] of [
      [home, away],
      [away, home]
    ] as const) {
      const d = desiredFor(team, opp)
      if (`${d.kind}:${d.count}` !== team.deployKey) {
        creditShift(clk.t)
        deployTeam(team, opp, team.unit.skaters.map((r) => r.pos))
      }
    }
  }

  /** Pull (or re-insert) the goalie: trailing late in regulation. The window
   *  widens with the deficit and with the coach's aggressiveness; a team that
   *  scores to erase the gap (or that goes down 4+) gets its goalie back. */
  const updatePull = (team: TeamSim, opp: TeamSim): void => {
    if (period !== REGULATION_PERIODS) {
      team.pulled = false
      return
    }
    const deficit = opp.goals - team.goals
    const window = goaliePullWindow(deficit, team.team.tactics.aggressiveness)
    if (window <= 0) {
      team.pulled = false
      return
    }
    team.pulled = lengthSeconds - clk.t <= window
  }

  /** Park every skater exactly on his faceoff spot (period start only). */
  const lineUp = (team: TeamSim, dot: XY): void => {
    const tk = takerIdxOf(team.unit)
    team.unit.skaters.forEach((r, i) => {
      const s = faceoffSpot(team.unit, i, team.attackSign(), dot, tk)
      r.pos.x = s.x
      r.pos.y = s.y
      r.vel.x = 0
      r.vel.y = 0
    })
    const g = team.unit.goalie
    g.pos.x = team.ownSign() * 0.93
    g.pos.y = 0
  }

  /** The puck comes off the carrier's stick and is live on the ice. */
  const dropLoose = (vxFt: number, vyFt: number): void => {
    carrier = null
    looseV.x = vxFt
    looseV.y = vyFt
  }

  /** Launch the puck on a straight flight at a real speed; resolve on landing. */
  const launchFlight = (to: XY, speedFt: number, onLand: () => void): void => {
    const ticks = Math.max(1, Math.round(distFt(puck, to) / (speedFt * FRAME_DT)))
    flight = {
      vx: (to.x - puck.x) / ticks,
      vy: (to.y - puck.y) / ticks,
      ticks,
      onLand
    }
    carrier = null
  }

  /**
   * Stop play and queue a faceoff at `dot`.
   *
   * `extraDead` gives the faceoff staging extra dead ticks before it begins
   * counting toward the FACEOFF_MIN_WAIT gate.  The puck is frozen at its
   * current position (deadPuckPos) for the whole staging window — it only
   * jumps to the dot when the faceoff event fires (a legal snap boundary).
   */
  const stopPlay = (dot: XY, zone: Zone, extraDead = 0): void => {
    if (bkEp) closeBreakaway('lost')
    pending = { dot, zone, wait: -extraDead }
    // Freeze the puck where it is right now; it will snap to dot at faceoff.
    if (deadPuckPos === null) {
      deadPuckPos = { x: puck.x, y: puck.y }
    }
    carrier = null
    flight = null
    looseV.x = 0
    looseV.y = 0
    beat = null
    reboundTicks = 0
  }

  /** Roster-strength edge of `team` over its opponent, ≈ −0.5..0.5. */
  const edgeOf = (team: TeamSim): number =>
    clamp((team.strength - otherOf(team).strength) / 30, -0.5, 0.5)

  /** The base play to run when no beat is active (positional default). */
  const defaultPlay = (advLike: number): PlayId =>
    advLike < -0.18 ? 'BREAKOUT_WHEEL' : advLike < O_BLUE ? 'NZ_REGROUP' : 'OZ_CYCLE'

  /** Create a beat (and count it in telemetry). */
  const mkBeat = (kind: BeatKind, play: PlayId, team: TeamSim, dwell: number): ActiveBeat => {
    noteBeat(kind)
    return {
      kind,
      play,
      team,
      ticks: 0,
      dwell,
      side: puck.y >= 0 ? 1 : -1,
      oddMan: false,
      breakaway: false,
      passMade: false,
      targetIdx: -1,
      attack: false
    }
  }

  /** The nine dots: which one a neutral whistle comes back to. */
  const nearestDot = (p: XY): XY => {
    let best = ALL_DOTS[0]
    let bd = Infinity
    for (const d of ALL_DOTS) {
      const dd = distFt(d, p)
      if (dd < bd) {
        bd = dd
        best = d
      }
    }
    return best
  }

  const dotZone = (dot: XY, team: TeamSim): Zone => {
    if (Math.abs(dot.x) <= 0.25) return 'neutral'
    return dot.x * team.attackSign() > 0 ? 'offensive' : 'defensive'
  }

  /** Strength a goal right now would be recorded at. */
  const goalStrengthNow = (atk: TeamSim, def: TeamSim): GoalStrength => {
    if (def.pulled) return 'en'
    const atkSH = atk.shorthanded(def)
    const defSH = def.shorthanded(atk)
    if (defSH && !atkSH) return 'pp'
    if (atkSH && !defSH) return 'sh'
    return 'ev'
  }

  // ---------------------------------------------------------------------------
  // Shooting — every shot comes from a directed beat (point/seam/rush/...) and
  // its danger comes from the real xG surface at the true origin.
  // ---------------------------------------------------------------------------
  const tryShoot = (shooterSk: RSkater, kind: ShotKind, oneTimer: boolean, oddMan: boolean): void => {
    // Volume reconciliation: the beat sources together over-produce attempts
    // (~36 SOG a team-game on both leagues); a share of the chances the
    // director offers is passed up (the carrier keeps working it).
    // (Never on a breakaway or an odd-man rush: those shots are always taken.)
    if (kind !== 'rebound' && kind !== 'onetimer' && !oddMan && !(bkEp && bkEp.team === possession) && goalStrengthNow(possession, otherOf(possession)) !== 'pp' && !ctx.rng.chance(Math.min(1, SHOT_VOLUME * scoreEffectMult(possession.goals - otherOf(possession).goals, (period - 1 + clk.t / lengthSeconds) / 3)))) return
    const atk = possession
    const def = otherOf(atk)
    const a = atk.attackSign()
    const from: XY = { x: puck.x, y: puck.y }
    if (bkEp && bkEp.team === atk) closeBreakaway('shot')

    // Some attempts are blocked before they ever reach the net.
    if (rng.chance(1 - ON_GOAL_SHARE)) {
      const bIdx = nearestIdx(def.unit.skaters, puck)
      const blocker = def.unit.skaters[bIdx]
      ctx.stream.push({
        t: clk.t,
        period,
        type: 'blockedShot',
        shooter: shooterSk.player.id,
        blocker: blocker.player.id,
        pos: { x: from.x, y: from.y }
      })
      // The puck caroms off the shin pads back up ice — live and contested.
      dropLoose(-a * rng.float(10, 30), rng.float(-16, 16))
      return
    }

    const xg = shotXg(from, a)
    const screened =
      kind === 'point' && countNear(atk.unit.skaters, { x: a * 0.89, y: 0 }, 12) > 0
    let eff = xg
    if (oneTimer) eff *= 1.35 // across the royal road, goalie moving
    if (oddMan && (kind === 'rush' || kind === 'onetimer')) eff *= 1.45 // odd-man rushes
    if (screened) eff *= 1.15 // point shot through a net-front screen
    if (kind === 'rebound') eff *= 1.3 // goalie down, net open
    const danger = clamp(eff / 0.25, 0, 1)

    ctx.stream.push({
      t: clk.t,
      period,
      type: 'shot',
      shooter: shooterSk.player.id,
      from,
      target: { x: a, y: 0 },
      danger
    })
    // Telemetry tags rush shots by the data definition: within 6s of the entry.
    const sinceEntry = clk.t - (entryAt.get(atk) ?? -999)
    const recordKind: ShotKind =
      kind === 'rebound' ? 'rebound' : sinceEntry >= 0 && sinceEntry <= 6 ? 'rush' : kind
    ctx.telemetry?.shots.push({ kind: recordKind, danger, oddMan })
    const sStat = stat(ctx, shooterSk.player.id)
    sStat.shots++
    // Credit shooter's xG from the empirical surface value (already computed above).
    sStat.xg = (sStat.xg ?? 0) + xg

    // Expected primary assist (xA): credit the chance CREATED, on every shot,
    // to the most likely setup man on the ice (highest playmaking, ≠ shooter).
    // Chosen deterministically — no rng draw — so the event stream stays
    // byte-identical. xA used to accrue only on GOALS, which made it ≈ real
    // assists (sparse) while xG accrued on every shot, collapsing the Data Hub
    // scatter to the low-creation edge. Now both axes are "expected per chance".
    {
      let feeder: (typeof atk.unit.skaters)[number] | null = null
      for (const r of atk.unit.skaters) {
        if (r.player.id === shooterSk.player.id) continue
        if (!feeder || r.player.composites.playmaking > feeder.player.composites.playmaking) feeder = r
      }
      if (feeder) {
        const fStat = stat(ctx, feeder.player.id)
        fStat.xA = (fStat.xA ?? 0) + xg
      }
    }

    const goalie = def.unit.goalie
    const netEmpty = def.pulled
    // No goalie stats accrue against an empty net (NHL convention).
    const gStat = netEmpty ? null : stat(ctx, goalie.player.id)
    if (gStat) {
      gStat.shotsAgainst++
      // Credit goalie's xG-against from the same empirical value.
      gStat.xgAgainst = (gStat.xgAgainst ?? 0) + xg
    }

    const lvl = ctx.levelAvg ?? LEAGUE_AVG
    // (Square-rooted: a star finishes better, but a league with a wider talent
    // spread — the imported NHL rosters — must not out-score the calibration
    // league just because its best shooters take the most shots.)
    const finish = Math.sqrt(shooterSk.player.composites.scoring / lvl)
    const goalieEdge = (goalie.player.composites.goaltending - lvl) / 220
    // Small coach roster-fit edge on finishing (neutral 1.0 when unset).
    const cf = atk.team.coachFit === undefined ? 1 : coachFitMultiplier(atk.team.coachFit)
    // def.goalieNight (mean 1.0) is the goalie's night: a hot one eats goals, an
    // off night coughs them up. Empty net is nobody's fault, so it's exempt.
    const gs = goalStrengthNow(atk, def)
    // A power play finishes better than even strength (NHL: ~13% vs ~8.5% of
    // shots) — the passing lanes are open and the goalie is moving side to side.
    const ppFinish = gs === 'pp' ? PP_FINISH_MULT : 1
    const pGoal = netEmpty
      ? EN_GOAL_P
      : clamp(eff * FINISH_K * finish * (1 - goalieEdge) * cf * def.goalieNight * (ctx.scoringMult ?? 1) * ppFinish, 0.004, 0.9)
    const isGoal = rng.chance(pGoal)
    const assists = isGoal ? pickAssists(rng, atk.unit.skaters, shooterSk.player.id) : []

    const net: XY = { x: a * 0.89, y: rng.float(-0.045, 0.045) }
    const speed = SHOT_SPEED_MIN + (clamp(shooterSk.player.composites.scoring, 0, 100) / 100) * SHOT_SPEED_RANGE
    launchFlight(net, speed, () => {
      if (isGoal) {
        atk.goals++
        if (gStat) gStat.goalsAgainst++
        netAtGoal(ctx, atk, def, period, clk.t)
        stat(ctx, shooterSk.player.id).goals++
        for (const as of assists) stat(ctx, as).assists++
        // Plus/minus: on-ice skaters get ±1 on EV/SH goals (NHL rule excludes PP).
        if (gs !== 'pp') {
          for (const r of atk.unit.skaters) stat(ctx, r.player.id).plusMinus += 1
          for (const r of def.unit.skaters) stat(ctx, r.player.id).plusMinus -= 1
        }
        // Puck stays IN/AT the net for the whole celebration — pin it here.
        puck.x = a * 0.91
        puck.y = 0
        ctx.stream.push({
          t: clk.t,
          period,
          type: 'goal',
          scorer: shooterSk.player.id,
          assists,
          strength: gs,
          pos: { x: from.x, y: from.y }
        })
        // Whistle(reason:'goal') marks the start of the dead-puck window.
        // The renderer uses this boundary: the puck is dead here — do NOT
        // interpolate its position across this event until the 'faceoff' fires.
        ctx.stream.push({ t: clk.t, period, type: 'whistle', reason: 'goal', pos: { x: puck.x, y: puck.y } })
        noteStop('goal')
        if (gs === 'pp') def.clearEarliestPenalty(absBase + clk.t)
        if (suddenDeath) {
          endedSuddenDeath = true
          return
        }
        // Pin the dead puck at the net; the celebration phase will advance
        // skaters before the engine transitions to faceoff staging.
        deadPuckPos = { x: puck.x, y: puck.y }
        carrier = null
        flight = null
        looseV.x = 0
        looseV.y = 0
        beat = null
        reboundTicks = 0
        celebration = {
          scoringTeam: atk,
          defTeam: def,
          scorerPos: { x: shooterSk.pos.x, y: shooterSk.pos.y },
          ticks: 0
        }
        return
      }
      if (netEmpty) {
        // Wide of the empty cage — live puck behind the net.
        dropLoose(-a * 10, rng.float(-14, 14))
        return
      }
      gStat!.saves++
      // Net-front pressure makes the goalie eat the puck rather than play it —
      // at the data-driven freeze rate (goalieFreeze stoppages per game).
      const netFront = clamp(countNear(atk.unit.skaters, { x: a * 0.89, y: 0 }, 13) / 2, 0, 1)
      const freeze = rng.chance(director.pFreeze(netFront, kind === 'rebound'))
      ctx.stream.push({
        t: clk.t,
        period,
        type: 'save',
        goalie: goalie.player.id,
        rebound: !freeze,
        pos: { x: goalie.pos.x, y: goalie.pos.y }
      })
      if (freeze) {
        ctx.stream.push({ t: clk.t, period, type: 'whistle', pos: { ...goalie.pos } })
        noteBeat('goalieFreeze')
        noteStop('goalieFreeze')
        stopPlay({ x: a * EZ_X, y: from.y >= 0 ? DOT_Y : -DOT_Y }, 'offensive')
        return
      }
      if (rng.chance(0.5)) {
        // Kicked into the slot — a juicy rebound both teams crash for.
        puck.x = a * 0.8
        puck.y = rng.float(-0.18, 0.18)
        dropLoose(-a * rng.float(18, 30), rng.float(-10, 10))
        reboundTicks = 12
      } else {
        // Steered into the corner.
        const side = rng.chance(0.5) ? 1 : -1
        puck.x = a * 0.88
        puck.y = side * 0.45
        dropLoose(-a * 4, side * 26)
      }
    })
  }

  /** Counterattack check after a live turnover — the new side may have a rush. */
  const startCounter = (): void => {
    heldTicks = 0
    beat = null
    const a = possession.attackSign()
    const adv = puck.x * a
    if (adv < -0.1) return // stolen in our half: settle it, that's a breakout
    const def = otherOf(possession)
    let back = 0
    for (const r of def.unit.skaters) if (r.pos.x * a > adv + 0.02) back++
    let up = 0
    for (const r of possession.unit.skaters) if (r.pos.x * a > adv - 0.08) up++
    const oddMan = up > back && back <= 2
    const pace = possession.team.tactics.tempo.pace
    if ((oddMan && rng.chance(0.75)) || rng.chance(0.06 + pace * 0.08)) {
      const nb = mkBeat('turnoverCounter', 'RUSH_ODDMAN', possession, 34)
      nb.oddMan = oddMan
      beat = nb
    }
  }

  // ---------------------------------------------------------------------------
  // Passing.
  // ---------------------------------------------------------------------------

  /** The phase the possession team is choreographing right now. */
  const currentPhase = (team: TeamSim) =>
    phaseForPlay(beat && beat.team === team ? beat.play : defaultPlay(puck.x * team.attackSign()))

  /** Telemetry: classify a pass by direction / zone / rush context. */
  const notePass = (cs: RSkater, to: XY): void => {
    const atk = possession
    const a = atk.attackSign()
    const back = isBackwardPass(puck, to, a)
    if (bkEp && bkEp.id === cs.player.id) closeBreakaway(back ? 'backPass' : 'forwardPass')
    const tm = ctx.telemetry
    if (!tm) return
    const def = otherOf(atk)
    const pressed = underRealPressure(cs, def.unit.skaters)
    tm.passes.total++
    if (back) tm.passes.back++
    if (puck.x * a > 0) {
      tm.passes.ozTotal++
      if (back) {
        tm.passes.ozBack++
        if (pressed) tm.passes.ozBackPressured++
      }
    }
    const k = beat && beat.team === atk ? beat.kind : null
    if (k === 'rushShot' || k === 'turnoverCounter' || k === 'entryCarry') {
      tm.passes.rushTotal++
      if (back) tm.passes.rushBack++
    }
  }

  /**
   * A DIRECTED pass — the choreographer's set-play feed (low-to-high to the
   * point, the royal-road seam, the trailer dish, the 2-on-1 pass across).
   * Same physics and interception risk as organic passing.
   */
  const passTo = (cs: RSkater, toSk: RSkater, oneTimer: boolean, oddMan: boolean): void => {
    const atk = possession
    const def = otherOf(atk)
    const a = atk.attackSign()
    // Breakaway tripwire (same definition as the loop's): a clean-in-alone
    // carrier must never be routed here. Counted so tests can assert zero.
    if (
      ctx.telemetry &&
      puck.x * a > 0.1 &&
      def.unit.skaters.every((r) => r.pos.x * a < cs.pos.x * a - 0.08)
    ) {
      const pIdx = nearestIdx(def.unit.skaters, puck)
      const pd = pIdx >= 0 ? distFt(def.unit.skaters[pIdx].pos, puck) : 99
      if (pd > 14) ctx.telemetry.breakawayPasses++
    }
    const d0 = distFt(cs.pos, toSk.pos)
    const speed = clamp(62 + d0 * 0.3, 60, 92)
    const b = leadPoint(cs.pos, toSk, speed)
    const completed = rng.chance(clamp(0.93 - d0 / 400 - (oneTimer ? 0.06 : 0), 0.55, 0.95))
    notePass(cs, b)
    ctx.stream.push({
      t: clk.t,
      period,
      type: 'pass',
      from: cs.player.id,
      to: toSk.player.id,
      a: { x: puck.x, y: puck.y },
      b,
      completed
    })
    const interceptorIdx = nearestIdx(def.unit.skaters, b)
    launchFlight(b, speed, () => {
      if (completed) {
        carrier = toSk.player.id
        heldBy = carrier
        heldTicks = 0
        if (oneTimer) {
          puck.x = toSk.pos.x
          puck.y = toSk.pos.y
          tryShoot(toSk, 'onetimer', true, oddMan)
        }
      } else {
        const ic = def.unit.skaters[interceptorIdx]
        possession = def
        carrier = ic.player.id
        heldBy = carrier
        puck.x = ic.pos.x
        puck.y = ic.pos.y
        startCounter()
      }
    })
  }

  /**
   * Organic puck movement inside flowing beats (breakout outlets, regroup
   * D-to-D, cycle station-to-station) — phase-aware target weights.
   */
  const doPass = (cs: RSkater, pressure: number): boolean => {
    const atk = possession
    const def = otherOf(atk)
    const a = atk.attackSign()
    const tempo = atk.team.tactics.tempo
    const phase = currentPhase(atk)
    const csIdx = atk.unit.skaters.indexOf(cs)
    const csSlot = atk.unit.slots[csIdx] ?? 1
    const puckAdv = puck.x * a

    // Tripwire: the beat machine must never route a breakaway here (same
    // definition as the loop's: clearly past everyone, nobody in contact).
    // Counted so tests can assert it stays zero.
    if (
      ctx.telemetry &&
      puckAdv > 0.1 &&
      pressure < 0.22 &&
      def.unit.skaters.every((r) => r.pos.x * a < cs.pos.x * a - 0.08)
    ) {
      ctx.telemetry.breakawayPasses++
    }

    const mates: { r: RSkater; slot: number }[] = []
    atk.unit.skaters.forEach((r, i) => {
      if (r !== cs) mates.push({ r, slot: atk.unit.slots[i] })
    })
    if (mates.length === 0) return false

    // WHEN may the puck go backwards? (Step 0 of the match-engine plan.)
    //  - in our own half (incl. our half of the neutral zone): breakout
    //    support, the D-to-D regroup, reverses — normal hockey;
    //  - past the red line only as a BAIL-OUT: a defender in stick reach and
    //    closing, and no open forward/across option to move it to instead.
    // Everything else attacks: forward or across to a better-placed mate, or
    // the carrier keeps it and makes a play himself (returns false).
    // The deliberate regroup — D-to-D, a reverse — lives in our half of the
    // neutral zone, which ownHalf covers; past the red line a team that has
    // the puck going forward keeps going forward.
    const ownHalf = puckAdv <= 0
    const bail = underRealPressure(cs, def.unit.skaters)
    const passSpeed = (r: RSkater): number => clamp(60 + tempo.passRisk * 18 + distFt(cs.pos, r.pos) * 0.25, 60, 90)
    const info = mates.map((m) => {
      const back = isBackwardPass(puck, leadPoint(cs.pos, m.r, passSpeed(m.r)), a)
      const open = openIceFt(m.r.pos, def.unit.skaters)
      const lane = laneClearanceFt(puck, m.r.pos, def.unit.skaters)
      return { back, open, lane }
    })
    // A forward/across option is REAL if the receiver has a stride of room
    // and the lane isn't sealed (a cycle pass down the wall to a covered-but-
    // not-smothered man is still the right play).
    const hasForwardOption = info.some((f) => !f.back && f.open > 6 && f.lane > 3.5)
    const backOk = ownHalf || (bail && !hasForwardOption)

    const seam: boolean[] = new Array(mates.length).fill(false)
    const weights = mates.map((m, i) => {
      const r = m.r
      const rAdv = r.pos.x * a
      // Never feed a teammate camped beyond the blue line ahead of the puck —
      // that pass would be offside.
      if (rAdv > O_BLUE && puckAdv < O_BLUE - 0.02) return 0
      const f = info[i]
      if (f.back && !backOk) return 0
      const d = distFt(cs.pos, r.pos)
      const prox = clamp(1.45 - d / 60, 0.25, 1.45)
      const ahead = (r.pos.x - cs.pos.x) * a
      // An allowed back pass is still the lesser option (a regroup tool).
      let w = (f.back ? 0.35 : 1) + r.player.composites.playmaking * 0.004
      if (phase === 'breakout') {
        // Outlet chains: D→winger on the wall, D→C in the middle, D-to-D.
        if (m.slot <= 2 && Math.abs(r.pos.y) > 0.45) w += 1.7
        if (m.slot === 1) w += 1.2
        if (m.slot >= 3 && csSlot >= 3) w += 1.5
      } else if (phase === 'neutral' || phase === 'rush' || phase === 'entry') {
        // Fill lanes with speed; cross-ice and stretch feeds when risk allows.
        w += Math.max(0, ahead) * 6
        if (Math.abs(r.pos.y - cs.pos.y) > 0.5) w += tempo.passRisk * 1.2
      } else {
        // Cycle: wall→corner→net-front→seam. The low-to-high to the point
        // survives only as the pressured bail-out (backOk above); the seam
        // feed across the royal road sets up the one-timer.
        if (m.slot >= 3 && rAdv < 0.48) w += bail ? 1.1 : 0
        const royal =
          rAdv > 0.55 &&
          Math.abs(r.pos.y) < 0.32 &&
          Math.sign(r.pos.y || 1) !== Math.sign(puck.y || 1) &&
          Math.abs(puck.y) > 0.18
        if (royal) {
          seam[i] = true
          w += 1.2 + tempo.passRisk * 1.6
        }
        // Better-placed: a mate in a more dangerous spot than the carrier.
        w += clamp((shotXg(r.pos, a) - shotXg(cs.pos, a)) * 6, 0, 0.8)
      }
      // Open receivers through clear lanes — a covered man is not an option.
      const openF = clamp(f.open / 14, 0.15, 1.25)
      const laneF = clamp(f.lane / 7, 0.2, 1.15)
      return w * prox * openF * laneF
    })
    if (!weights.some((w) => w > 0)) return false

    const pick = weightedIndex(rng, weights)
    // Pressured past the red line and the read says "back": most carriers
    // protect the puck along the wall and keep working it instead (strong
    // puck handlers more so) — the low-to-high bail is the minority play.
    if (info[pick].back && !ownHalf) {
      const keep = clamp(0.8 + (cs.player.composites.puckControl - (ctx.levelAvg ?? LEAGUE_AVG)) / 250, 0.65, 0.92)
      if (rng.chance(keep)) return false
    }
    const toSk = mates[pick].r
    const oneTimer = seam[pick] && rng.chance(0.7)
    const d0 = distFt(cs.pos, toSk.pos)
    const speed = passSpeed(toSk)
    // Lead the receiver: aim where he will be when the puck arrives.
    const b = leadPoint(cs.pos, toSk, speed)
    const completed = rng.chance(
      clamp(0.95 - pressure * 0.18 - d0 / 420 - (oneTimer ? 0.05 : 0), 0.55, 0.96)
    )
    notePass(cs, b)
    ctx.stream.push({
      t: clk.t,
      period,
      type: 'pass',
      from: cs.player.id,
      to: toSk.player.id,
      a: { x: puck.x, y: puck.y },
      b,
      completed
    })
    const interceptorIdx = nearestIdx(def.unit.skaters, b)
    launchFlight(b, speed, () => {
      if (completed) {
        carrier = toSk.player.id
        heldBy = carrier
        heldTicks = 0
        if (oneTimer && toSk.pos.x * a > 0.4) {
          puck.x = toSk.pos.x
          puck.y = toSk.pos.y
          tryShoot(toSk, 'onetimer', true, false)
        }
      } else {
        const ic = def.unit.skaters[interceptorIdx]
        possession = def
        carrier = ic.player.id
        heldBy = carrier
        puck.x = ic.pos.x
        puck.y = ic.pos.y
        startCounter()
      }
    })
    return true
  }

  /** Rim/chip the puck out of the defensive zone under forecheck pressure. */
  const clearPuck = (_atk: TeamSim, a: number, shorthanded: boolean): void => {
    if (shorthanded) {
      // A PK clear goes the length of the ice — legal while shorthanded.
      const to: XY = { x: a * 0.8, y: rng.float(-0.5, 0.5) }
      launchFlight(to, CLEAR_SPEED, () => dropLoose(a * 20, rng.float(-8, 8)))
      return
    }
    // Chip off the glass to the neutral-zone boards — a contested 50/50 puck.
    const side = puck.y >= 0 ? 1 : -1
    const to: XY = { x: a * 0.08, y: side * 0.85 }
    launchFlight(to, 80, () => dropLoose(a * 14, side * 6))
  }

  /** Hurried clear the length of the ice: ICING. Whistle at the goal line. */
  const iceThePuck = (atk: TeamSim): void => {
    const a = atk.attackSign()
    const offSign = atk.ownSign()
    const to: XY = { x: a * 0.93, y: rng.float(-0.55, 0.55) }
    launchFlight(to, CLEAR_SPEED, () => {
      ctx.stream.push({ t: clk.t, period, type: 'whistle', pos: { x: puck.x, y: puck.y } })
      if (ctx.telemetry) ctx.telemetry.icings++
      noteBeat('icingWhistle')
      noteStop('icing')
      stopPlay({ x: offSign * EZ_X, y: puck.y >= 0 ? DOT_Y : -DOT_Y }, 'defensive')
    })
  }

  /** Index of the attacking point man (least-advanced D), or -1. */
  const pointManIdx = (atk: TeamSim, a: number): number => {
    let best = -1
    let bestAdv = Infinity
    atk.unit.skaters.forEach((r, i) => {
      if (atk.unit.slots[i] < 3) return
      const v = r.pos.x * a
      if (v < bestAdv) {
        bestAdv = v
        best = i
      }
    })
    return best
  }

  /** Weak-side forward to sneak across the royal road, or -1. */
  const seamReceiverIdx = (atk: TeamSim, cs: RSkater, a: number): number => {
    let best = -1
    let bestScore = -Infinity
    atk.unit.skaters.forEach((r, i) => {
      if (r === cs || atk.unit.slots[i] >= 3) return
      if (Math.sign(r.pos.y || 1) === Math.sign(puck.y || 1)) return
      const score = r.pos.x * a - Math.abs(r.pos.y)
      if (score > bestScore) {
        bestScore = score
        best = i
      }
    })
    return best
  }

  /** The lane-filling teammate on a 2-on-1 to pass across to, or null. */
  const rushLaneMate = (atk: TeamSim, cs: RSkater, a: number): RSkater | null => {
    let best: RSkater | null = null
    let bestAdv = -Infinity
    for (const r of atk.unit.skaters) {
      if (r === cs) continue
      if (Math.abs(r.pos.y - cs.pos.y) < 0.25) continue // need a real second lane
      const v = r.pos.x * a
      if (v < cs.pos.x * a - 0.04) continue // must be level or ahead: across, never back
      if (isBackwardPass(puck, leadPoint(cs.pos, r, 62 + distFt(cs.pos, r.pos) * 0.3), a)) continue
      if (v > bestAdv) {
        bestAdv = v
        best = r
      }
    }
    return best
  }

  /** Loose puck: nearest bodies fight for it; better puckhandlers win more. */
  const tryRecover = (): boolean => {
    const cands: { team: TeamSim; r: RSkater }[] = []
    for (const team of [home, away]) {
      for (const r of team.unit.skaters) {
        if (distFt(r.pos, puck) < RECOVER_FT) cands.push({ team, r })
      }
    }
    if (cands.length === 0) return false
    const w = cands.map((c) => 1 + c.r.player.composites.puckControl / 30)
    const winner = cands[weightedIndex(rng, w)]
    const wasAttacker = winner.team === possession
    possession = winner.team
    carrier = winner.r.player.id
    heldBy = carrier
    heldTicks = 0
    looseV.x = 0
    looseV.y = 0
    if (!wasAttacker) {
      startCounter()
    } else if (reboundTicks > 0 && puck.x * possession.attackSign() > 0.5) {
      // Won the rebound in front — bang away at it.
      beat = mkBeat('reboundScramble', 'REBOUND_CRASH', possession, 8)
    }
    return true
  }

  /** Goalies stay tight to the crease, tracking the puck; pulled = at bench. */
  const tendNet = (team: TeamSim): void => {
    const g = team.unit.goalie
    const netSign = team.ownSign()
    if (team.pulled) {
      g.pos.x = netSign * BENCH_X
      g.pos.y = BENCH_Y
      return
    }
    const depth = clamp((puck.x * netSign + 1) / 2, 0, 1) // 0 = puck far, 1 = at net
    const out = (depth - 0.55) / 0.45
    g.pos.x = netSign * (0.885 - 0.065 * clamp(out, 0, 1))
    g.pos.y = clamp(puck.y * 0.16, -0.06, 0.06)
  }

  /** Move every skater one tick: playbook routes + counter-shapes + faceoffs. */
  const stepSkaters = (tNow: number): void => {
    const atk = possession
    const def = otherOf(atk)
    const a = atk.attackSign()
    let atkOrders: MoveOrder[]
    let defOrders: MoveOrder[]
    if (celebration) {
      // Celebration phase: scoring team converges on the scorer; conceding team
      // peels away.  Both sets of orders are continuous speed-capped steering
      // — no teleportation, same steer() call as normal play.
      const cel = celebration
      const scoringIsHome = cel.scoringTeam === home

      // Scoring-team skaters: all move toward the scorer's position (cluster).
      // Each skater gets a slightly offset target so they don't all stack on
      // the same pixel — spread them around the scorer in a tight arc.
      const scoringUnit = cel.scoringTeam.unit
      const defUnit = cel.defTeam.unit
      const scoringOrders: MoveOrder[] = scoringUnit.skaters.map((_, i) => {
        // Stagger targets in a small arc around the scorer so they cluster
        // naturally rather than all piling onto the exact same point.
        const angle = (i / Math.max(1, scoringUnit.skaters.length - 1)) * Math.PI - Math.PI / 2
        const spreadX = Math.cos(angle) * 0.04
        const spreadY = Math.sin(angle) * 0.06
        return {
          tx: clamp(cel.scorerPos.x + spreadX, -0.95, 0.95),
          ty: clamp(cel.scorerPos.y + spreadY, -0.92, 0.92),
          urgency: 0.9
        }
      })
      // Conceding-team skaters: peel toward their own blue line / bench.
      const defSign = cel.defTeam.attackSign() // direction they attack
      const defOrders_: MoveOrder[] = defUnit.skaters.map((_, i) => {
        // Spread them along the y axis at their blue-line x — dejected shuffle.
        const ty = (i % 2 === 0 ? -1 : 1) * (0.28 + (i >> 1) * 0.18)
        return {
          tx: defSign * 0.24,   // their own neutral-zone side of center
          ty: clamp(ty, -0.9, 0.9),
          urgency: 0.6
        }
      })

      const hOrders = scoringIsHome ? scoringOrders : defOrders_
      const aOrders = scoringIsHome ? defOrders_ : scoringOrders
      home.unit.skaters.forEach((r, i) => steer(rng, r, hOrders[i], FRAME_DT))
      away.unit.skaters.forEach((r, i) => steer(rng, r, aOrders[i], FRAME_DT))
      tendNet(home)
      tendNet(away)
      return
    }
    if (pending) {
      atkOrders = faceoffOrders(atk.unit, a, pending.dot, takerIdxOf(atk.unit))
      defOrders = faceoffOrders(def.unit, def.attackSign(), pending.dot, takerIdxOf(def.unit))
    } else {
      const cIdx = carrier === null ? -1 : atk.unit.skaters.findIndex((r) => r.player.id === carrier)
      const atkSH = atk.shorthanded(def)
      const defSH = def.shorthanded(atk)
      const ppSetup = defSH && !atkSH && puck.x * a > 0.35 && cIdx >= 0
      const active = beat && beat.team === atk ? beat : null
      const play: PlayId = active ? active.play : defaultPlay(puck.x * a)
      atkOrders = attackPlayOrders({
        unit: atk.unit,
        a,
        puck,
        carrierIdx: cIdx,
        tactics: atk.team.tactics,
        ppSetup,
        t: tNow,
        play,
        beatTicks: active ? active.ticks : 0,
        side: active ? active.side : puck.y >= 0 ? 1 : -1,
        targetIdx: active ? active.targetIdx : -1,
        hold: active !== null && active.kind === 'regroup' && active.ticks < active.dwell,
        attack: active !== null && active.attack
      })
      defOrders = defenderOrders({
        unit: def.unit,
        a,
        phase: phaseForPlay(play),
        puck,
        attackers: atk.unit.skaters,
        carrierIdx: cIdx,
        tactics: def.team.tactics,
        pk: defSH && !atkSH,
        rushOddMan: active !== null && active.oddMan,
        t: tNow
      })
      if (cIdx < 0 && !flight) {
        // Loose puck: the nearest man on each side breaks off to win it.
        const ai = nearestIdx(atk.unit.skaters, puck)
        if (ai >= 0) atkOrders[ai] = { tx: puck.x, ty: puck.y, urgency: 1 }
        const di = nearestIdx(def.unit.skaters, puck)
        if (di >= 0) defOrders[di] = { tx: puck.x, ty: puck.y, urgency: 1 }
      }
    }
    const hOrders = possession === home ? atkOrders : defOrders
    const aOrders = possession === home ? defOrders : atkOrders
    home.unit.skaters.forEach((r, i) => steer(rng, r, hOrders[i], FRAME_DT))
    away.unit.skaters.forEach((r, i) => steer(rng, r, aOrders[i], FRAME_DT))
    tendNet(home)
    tendNet(away)
  }

  /** Conduct the queued faceoff once both centers have reached the dot. */
  const conductFaceoff = (): void => {
    const p = pending!
    p.wait++
    const hIdx = takerIdxOf(home.unit)
    const aIdx = takerIdxOf(away.unit)
    const hC = home.unit.skaters[hIdx]
    const aC = away.unit.skaters[aIdx]
    const ready =
      p.wait >= FACEOFF_MIN_WAIT &&
      distFt(hC.pos, p.dot) < FACEOFF_READY_FT &&
      distFt(aC.pos, p.dot) < FACEOFF_READY_FT
    if (!ready && p.wait < FACEOFF_MAX_WAIT) return
    const total = hC.player.composites.faceoffWin + aC.player.composites.faceoffWin || 1
    const homeWins = rng.chance(hC.player.composites.faceoffWin / total)
    possession = homeWins ? home : away
    carrier = (homeWins ? hC : aC).player.id
    heldBy = carrier
    heldTicks = 0
    // The puck snaps to the dot here — the faceoff event marks the legal
    // boundary across which the renderer may snap without interpolating.
    puck.x = p.dot.x
    puck.y = p.dot.y
    deadPuckPos = null
    beat = null
    reboundTicks = 0
    noteBeat('faceoff')
    ctx.stream.push({
      t: clk.t,
      period,
      type: 'faceoff',
      zone: p.zone,
      winner: carrier,
      pos: { x: p.dot.x, y: p.dot.y }
    })
    pending = null
  }

  /** Blue-line decision: the director picks carry / dump / offside-failure. */
  const chooseEntryBeat = (cs: RSkater): ActiveBeat => {
    const atk = possession
    const def = otherOf(atk)
    const a = atk.attackSign()
    let gap = 80
    for (const r of def.unit.skaters) {
      if ((r.pos.x - cs.pos.x) * a > -0.02) gap = Math.min(gap, distFt(r.pos, cs.pos))
    }
    const tempo = atk.team.tactics.tempo
    // Flair raises how OFTEN a carrier ATTEMPTS the skilled carry/entry instead
    // of the safe dump — success still rides on puckControl/skating. Absent on
    // fictional/generated players (=> 0), so calibration is unaffected.
    const flairBoost = cs.player.flair !== undefined ? (cs.player.flair - 50) / 200 : 0
    const skill = (cs.player.composites.puckControl + cs.player.composites.skating) / (2 * (ctx.levelAvg ?? LEAGUE_AVG)) + flairBoost
    // dumping > 0.5 compresses the effective gap (makes dump more attractive);
    // gapControl on the defending team also reduces effective gap.
    // Both are neutral at 0.5 (multiplier 1.0 → gap unchanged).
    const dumpMult = sliderMult(atk.team.tactics.dumping, 0.5, 1.6)   // >1 = prefer dump
    const gapMult  = sliderMult(def.team.tactics.gapControl, 0.6, 1.5) // >1 = tighter gap
    const effectiveGap = gap / (dumpMult * gapMult)
    const pick = director.sampleEntry({
      gapFt: effectiveGap,
      skill,
      pace: tempo.pace,
      passRisk: tempo.passRisk,
      oppTrap: def.team.tactics.forecheck === 'trap',
      shorthanded: atk.shorthanded(def),
      edge: edgeOf(atk)
    })
    if (pick === 'offside') {
      // Designated winger to fly the zone — the most-advanced non-carrier F.
      let wing = -1
      let bestA = -2
      atk.unit.skaters.forEach((r, i) => {
        if (r.player.id === carrier || atk.unit.slots[i] >= 3) return
        const v = r.pos.x * a
        if (v > bestA) {
          bestA = v
          wing = i
        }
      })
      if (wing >= 0) {
        const nb = mkBeat('entryFailedOffside', 'OFFSIDE_FAIL', atk, 36)
        nb.targetIdx = wing
        return nb
      }
      // No forward available to bust the line (rare 3v3 shapes): carry instead.
    }
    if (pick === 'dump') {
      if (ctx.telemetry) ctx.telemetry.entries.dump++
      const side = puck.y >= 0 ? 1 : -1
      // Designated F1 chases the cross-corner rim.
      let f1 = -1
      let bd = Infinity
      atk.unit.skaters.forEach((r, i) => {
        if (r.player.id === carrier || atk.unit.slots[i] >= 3) return
        const d = distFt(r.pos, puck)
        if (d < bd) {
          bd = d
          f1 = i
        }
      })
      const nb = mkBeat('entryDump', 'ENTRY_DUMP_CHASE', atk, 36)
      nb.targetIdx = f1
      launchFlight({ x: a * 0.9, y: -side * 0.68 }, DUMP_SPEED, () => dropLoose(a * 5, side * 16))
      return nb
    }
    return mkBeat('entryCarry', 'ENTRY_CARRY_WIDE', atk, 44)
  }

  /** What beat fits the current puck position (fresh possession, no context). */
  const pickBeat = (pressure: number): ActiveBeat => {
    const atk = possession
    const a = atk.attackSign()
    const adv = puck.x * a
    if (adv < -0.18) {
      return mkBeat('breakout', pressure > 0.5 ? 'BREAKOUT_RIM' : 'BREAKOUT_WHEEL', atk, 60)
    }
    if (adv < 0.1) {
      return mkBeat('regroup', 'NZ_REGROUP', atk, director.regroupDwell(atk.team.tactics.tempo.pace))
    }
    if (adv <= O_BLUE + 0.03) {
      const cs = carrierSkater()
      if (cs) return chooseEntryBeat(cs)
    }
    return mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
  }

  /** Rotate both benches. A matching home bench changes AFTER seeing the away
   *  unit (last change) so its counter targets the line actually on the ice;
   *  otherwise the original home-first order keeps default games byte-identical. */
  const deployBoth = (inheritHome?: XY[], inheritAway?: XY[], announce = true): void => {
    if (home.team.tactics.lineMatching === true) {
      deployTeam(away, home, inheritAway, announce)
      deployTeam(home, away, inheritHome, announce)
    } else {
      deployTeam(home, away, inheritHome, announce)
      deployTeam(away, home, inheritAway, announce)
    }
  }

  // Opening deployment + faceoff (penalties may carry in from the prior period).
  deployBoth(undefined, undefined, false)
  lineUp(home, CENTER_DOT)
  lineUp(away, CENTER_DOT)
  stopPlay(CENTER_DOT, 'neutral')
  pending!.wait = FACEOFF_MIN_WAIT - 1

  while (clk.t < lengthSeconds && !endedSuddenDeath) {
    const t = clk.t
    const absNow = absBase + t
    home.prunePenalties(absNow)
    away.prunePenalties(absNow)
    updatePull(home, away)
    updatePull(away, home)
    // Strength redeploys wait for a puck in flight to land (same rule as line
    // changes) so in-flight resolutions never reference players off the ice.
    if (!flight) syncStrength()

    // Line changes on the fly — incoming unit inherits slot positions (seamless).
    if (t - lastShift >= SHIFT_SECONDS && !flight) {
      creditShift(t)
      deployBoth(home.unit.skaters.map((r) => r.pos), away.unit.skaters.map((r) => r.pos))
    }
    // If the carrier just went to the bench (or the box), the puck is live.
    if (carrier !== null && !possession.unit.skaters.some((r) => r.player.id === carrier)) {
      dropLoose(0, 0)
    }

    stepSkaters(absNow)

    // Advance the puck.
    let settledThisTick = false
    if (deadPuckPos !== null) {
      // Puck is DEAD (celebration or faceoff staging): freeze it at the dead
      // position.  It will only move when deadPuckPos is cleared at faceoff.
      puck.x = deadPuckPos.x
      puck.y = deadPuckPos.y
    } else if (flight) {
      puck.x = clamp(puck.x + flight.vx, -1, 1)
      puck.y = clamp(puck.y + flight.vy, -1, 1)
      if (--flight.ticks <= 0) {
        const land = flight.onLand
        flight = null
        settledThisTick = true
        land()
      }
    } else if (carrier !== null) {
      const cs = carrierSkater()
      if (cs) {
        // The puck rides a couple of feet ahead of the carrier's stick.
        const sp = Math.hypot(cs.vel.x, cs.vel.y)
        const hx = sp > 2 ? cs.vel.x / sp : possession.attackSign()
        const hy = sp > 2 ? cs.vel.y / sp : 0
        puck.x = clamp(cs.pos.x + (hx * 2.2) / X_FT, -0.98, 0.98)
        puck.y = clamp(cs.pos.y + (hy * 2.2) / Y_FT, -0.97, 0.97)
      }
    } else {
      // Loose puck: slides with friction, bounces off the boards, and the
      // nearest bodies race to it.
      puck.x += (looseV.x * FRAME_DT) / X_FT
      puck.y += (looseV.y * FRAME_DT) / Y_FT
      if (puck.x < -0.97) {
        puck.x = -0.97
        looseV.x = -looseV.x * 0.55
      } else if (puck.x > 0.97) {
        puck.x = 0.97
        looseV.x = -looseV.x * 0.55
      }
      if (puck.y < -0.94) {
        puck.y = -0.94
        looseV.y = -looseV.y * 0.55
      } else if (puck.y > 0.94) {
        puck.y = 0.94
        looseV.y = -looseV.y * 0.55
      }
      looseV.x *= LOOSE_FRICTION
      looseV.y *= LOOSE_FRICTION
      if (tryRecover()) settledThisTick = true
    }

    // During dead-puck windows (celebration or staging) the carrier field in the
    // frame is null — the puck carrier is not displayed (puck is at the net or
    // being skated to the dot).
    pushFrame(ctx, t, period, home, away, puck, deadPuckPos === null && !pending && !flight ? carrier : null)
    clk.t += FRAME_DT
    if (endedSuddenDeath) break
    if (reboundTicks > 0) reboundTicks--

    // Advance the celebration phase.
    if (celebration !== null) {
      celebration.ticks++
      if (celebration.ticks >= GOAL_CELEBRATION_TICKS) {
        // Celebration over: transition into the normal faceoff-staging (pending).
        celebration = null
        if (home.relief || away.relief) {
          creditShift(clk.t)
          bringIn(home)
          bringIn(away)
        }
        stopPlay(CENTER_DOT, 'neutral', GOAL_EXTRA_STAGING_TICKS)
      }
      continue
    }

    if (pending) {
      conductFaceoff()
      continue
    }
    // Only make decisions when the puck is settled on a carrier — and not on
    // the tick it just landed, so the next roll sees fresh possession.
    if (flight || settledThisTick || carrier === null) continue

    // ---- Decision tick: the DIRECTOR reads the ice. -------------------------
    const atk = possession
    const def = otherOf(atk)
    const a = atk.attackSign()
    const cs = carrierSkater()
    if (!cs) {
      dropLoose(0, 0)
      continue
    }

    if (carrier !== heldBy) {
      heldBy = carrier
      heldTicks = 0
    }
    heldTicks++

    const adv = puck.x * a
    const presserIdx = nearestIdx(def.unit.skaters, puck)
    const presser = def.unit.skaters[presserIdx]
    const presserDist = presser ? distFt(presser.pos, puck) : 99
    const pressure = clamp(1 - presserDist / 18, 0, 1)

    const atkSH = atk.shorthanded(def)
    const defSH = def.shorthanded(atk)
    let strengthMult = 1
    // On the PP, the attacking bench's PP coaching (ppEdge) and the defending
    // bench's kill (pkEdge, <1 = strong) both bend the shot rate. Absent → 1.0.
    if (defSH && !atkSH) strengthMult = PP_SHOT_MULT * (atk.team.ppEdge ?? 1) * (def.team.pkEdge ?? 1)
    else if (atkSH && !defSH) strengthMult = PK_SHOT_MULT
    if (atk.pulled) strengthMult *= EXTRA_ATTACKER_SHOT_MULT
    // Score effects: the trailing team pushes, the leading team protects — the
    // effect grows as regulation runs down. Tuned to conserve total shot volume
    // (and thus calibration); only the share tilts toward the chaser.
    strengthMult *= scoreEffectMult(atk.goals - def.goals, (period - 1 + clk.t / lengthSeconds) / 3)
    const edge = edgeOf(atk)

    // Breakaway: the carrier is clean past EVERY defender heading up ice —
    // whatever the sampled beat says. He drives the net and shoots; there is
    // no defensible reason to pass, least of all backwards to a defenseman.
    const csAdv = cs.pos.x * a
    const breakaway =
      adv > 0.1 &&
      presserDist > 14 &&
      def.unit.skaters.every((r) => r.pos.x * a < csAdv - 0.08)
    if (bkEp && (bkEp.team !== atk || bkEp.id !== cs.player.id)) closeBreakaway('lost')
    if (breakaway && !bkEp && ctx.telemetry) {
      ctx.telemetry.breakaways.started++
      bkEp = { team: atk, id: cs.player.id }
    }
    if (breakaway) {
      if (ctx.telemetry) ctx.telemetry.breakawayTicks++
      if (
        !beat ||
        beat.team !== atk ||
        (beat.kind !== 'rushShot' && beat.kind !== 'turnoverCounter')
      ) {
        beat = mkBeat('rushShot', 'RUSH_ODDMAN', atk, 80)
      }
      beat.breakaway = true
    }

    // 0a. Tonight's injury, if due: a skater goes down and is done for the
    //     night — he leaves at the next rotation and his bench plays short.
    //     Victim from the hash-derived rng; games without one replay unchanged.
    {
      const ij = ctx.injury
      if (ij && !ij.done && ij.plan.atSecond <= absNow) {
        ij.done = true
        const team = ij.plan.homeSide ? home : away
        const sitting = new Set([...team.penalties, ...team.sidelined].map((b) => b.playerId as string))
        const ids = [...team.team.lines.forwards.flat(), ...team.team.lines.defensePairs.flat()]
          .filter((id) => !sitting.has(id as string))
        if (ids.length > 0) {
          const ps = ids.map((id) => team.resolve(id))
          const victim = ps[weightedIndex(ij.rng, ps.map((p) => fragilityWeight(p.ratings.physical.balance)))]
          team.sidelined.push({ expiresAt: Number.MAX_SAFE_INTEGER, playerId: victim.id })
          stat(ctx, victim.id).leftGame = true
        }
      }
    }

    // 0. Tonight's fight, if due: gloves off at even strength. Coincidental
    //    majors — no power play, but both combatants sit five minutes and their
    //    benches shorten. Schedule + combatants come from the hash-derived fight
    //    rng, so games without a fight replay byte-for-byte.
    {
      const fp = ctx.fights
      if (fp && fp.next < fp.times.length && fp.times[fp.next] <= absNow && atk.menShort() + def.menShort() === 0) {
        fp.next++
        const pickFighter = (team: TeamSim): Player | null => {
          const sitting = new Set([...team.penalties, ...team.sidelined].map((b) => b.playerId as string))
          const ids = [...team.team.lines.forwards.flat(), ...team.team.lines.defensePairs.flat()]
            .filter((id) => !sitting.has(id as string))
          if (ids.length === 0) return null
          const ps = ids.map((id) => team.resolve(id))
          return ps[weightedIndex(fp.rng, ps.map((p) => 1 + p.composites.penaltyProne))]
        }
        const hF = pickFighter(home)
        const aF = pickFighter(away)
        if (hF && aF) {
          for (const [team, p] of [[home, hF], [away, aF]] as const) {
            team.sidelined.push({ expiresAt: absNow + FIGHT_MAJOR_SECONDS, playerId: p.id })
            stat(ctx, p.id).penaltyMinutes += 5
            ctx.stream.push({ t: clk.t, period, type: 'penalty', player: p.id, infraction: 'fighting', minutes: 5 })
          }
          ctx.stream.push({ t: clk.t, period, type: 'whistle', pos: { x: puck.x, y: puck.y } })
          noteBeat('penaltyWhistle')
          noteStop('penalty')
          // Fresh units — the combatants head to the box, no strength change.
          creditShift(clk.t)
          deployBoth(home.unit.skaters.map((r) => r.pos), away.unit.skaters.map((r) => r.pos))
          stopPlay({ x: 0, y: puck.y >= 0 ? DOT_Y : -DOT_Y }, 'neutral')
          continue
        }
      }
    }

    // 1. Penalties — rolled for both teams each tick, weighted by proneness.
    //    A minor stops play: faceoff in the offender's end, units redeploy.
    //    aggressiveness (default 0.5→1.0) scales penalty frequency.
    {
      let stopped = false
      for (const team of [home, away]) {
        const proneness = avg(team.unit.skaters, (p) => p.composites.penaltyProne) / LEAGUE_AVG
        const aggrMult = sliderMult(team.team.tactics.aggressiveness, 0.6, 1.5)
        // Rivalry nights run hot: tempers flare, sticks come up, more trips to the box.
        const rivalryMult = 1 + (ctx.intensity ?? 0) * 0.3
        if (rng.chance(PENALTY_P * proneness * aggrMult * rivalryMult)) {
          const offender =
            team.unit.skaters[
              weightedIndex(rng, team.unit.skaters.map((r) => 1 + r.player.composites.penaltyProne))
            ]
          const waitS = team.sendOff(offender.player.id, absNow, PENALTY_SECONDS)
          stat(ctx, offender.player.id).penaltyMinutes += 2
          ctx.stream.push({
            t: clk.t,
            period,
            type: 'penalty',
            player: offender.player.id,
            infraction: 'minor',
            minutes: 2,
            ...(waitS > 0 ? { waitS } : {})
          })
          ctx.stream.push({ t: clk.t, period, type: 'whistle', pos: { x: puck.x, y: puck.y } })
          noteBeat('penaltyWhistle')
          noteStop('penalty')
          stopPlay(
            { x: team.ownSign() * EZ_X, y: puck.y >= 0 ? DOT_Y : -DOT_Y },
            'defensive'
          )
          stopped = true
          break
        }
      }
      if (stopped) continue
    }

    // 2. Physical play: the pressuring defender finishes a check.
    //    hitting (default 0.5→1.0) + aggressiveness both scale hit rate.
    {
      const hitMult = sliderMult(def.team.tactics.hitting, 0.5, 1.6) *
                      sliderMult(def.team.tactics.aggressiveness, 0.7, 1.4) *
                      (1 + (ctx.intensity ?? 0) * 0.35) // rivalry night: more bodychecks
      if (presserDist < 10 && rng.chance(HIT_P * hitMult)) {
        ctx.stream.push({
          t: clk.t,
          period,
          type: 'hit',
          by: presser.player.id,
          on: cs.player.id,
          pos: { x: cs.pos.x, y: cs.pos.y }
        })
        if (rng.chance(0.3)) {
          // Knocked off the puck — it squirts free along the wall.
          dropLoose(rng.float(-12, 12), rng.float(-12, 12))
          continue
        }
      }
    }

    // 3. Turnovers. A takeaway is forced — the pressuring defender strips the
    //    puck; a giveaway is unforced. Either can ignite a counter-rush.
    //    puckPressure (default 0.5→1.0) scales the defender's takeaway chance.
    if (presserDist < 9 && rng.chance(TAKEAWAY_P * sliderMult(def.team.tactics.puckPressure, 0.5, 1.6))) {
      const loserId = cs.player.id
      possession = def
      carrier = presser.player.id
      heldBy = carrier
      puck.x = presser.pos.x
      puck.y = presser.pos.y
      ctx.stream.push({
        t: clk.t,
        period,
        type: 'takeaway',
        by: presser.player.id,
        from: loserId,
        pos: { x: puck.x, y: puck.y }
      })
      startCounter()
      continue
    }
    if (rng.chance(GIVEAWAY_P)) {
      const recIdx = nearestIdx(def.unit.skaters, puck)
      const recoverer = def.unit.skaters[recIdx]
      ctx.stream.push({
        t: clk.t,
        period,
        type: 'giveaway',
        player: cs.player.id,
        pos: { x: puck.x, y: puck.y }
      })
      possession = def
      carrier = recoverer.player.id
      heldBy = carrier
      puck.x = recoverer.pos.x
      puck.y = recoverer.pos.y
      startCounter()
      continue
    }

    // 4. "Other" stoppages — puck off the netting, dislodged net, etc. — at the
    //    data-driven rate; faceoff at the nearest of the nine dots.
    if (rng.chance(director.pOtherPerTick)) {
      ctx.stream.push({ t: clk.t, period, type: 'whistle', pos: { x: puck.x, y: puck.y } })
      noteStop('other')
      const dot = nearestDot(puck)
      stopPlay(dot, dotZone(dot, atk))
      continue
    }

    // 5. The BEAT MACHINE — the director's sampled play advances one tick.
    if (!beat || beat.team !== atk) beat = pickBeat(pressure)
    const b = beat
    b.ticks++

    switch (b.kind) {
      case 'breakout': {
        if (atkSH && pressure > 0.25 && rng.chance(0.3)) {
          // PK: eat no risk, fire it the length of the ice (legal shorthanded).
          noteBeat('dzClear')
          clearPuck(atk, a, true)
          beat = null
          break
        }
        if (!atkSH && adv < -0.25 && rng.chance(director.pIcingPerTick)) {
          iceThePuck(atk)
          beat = null
          break
        }
        if (pressure > 0.4 && rng.chance(0.04 + pressure * 0.09)) {
          // Forecheck heat: chip it off the glass and out.
          noteBeat('dzClear')
          clearPuck(atk, a, atkSH)
          beat = null
          break
        }
        if (adv > -0.15) {
          beat = mkBeat('regroup', 'NZ_REGROUP', atk, director.regroupDwell(atk.team.tactics.tempo.pace))
        } else if (b.ticks > b.dwell) {
          b.ticks = 0 // stuck deep — keep working the breakout
        }
        break
      }
      case 'regroup': {
        if (adv < -0.25) {
          beat = pickBeat(pressure)
        } else if ((adv > 0.1 && b.ticks >= b.dwell) || adv > 0.2) {
          beat = chooseEntryBeat(cs)
        }
        break
      }
      case 'entryCarry': {
        if (adv > O_BLUE + 0.03) {
          // Across the line with possession — the entry is made.
          if (ctx.telemetry) ctx.telemetry.entries.carry++
          entryAt.set(atk, clk.t)
          // Met at the line by a defender in his face: move it ACROSS to the
          // lane-mate (never a drop back to a trailer — the rush keeps going).
          if (!b.breakaway && underRealPressure(cs, def.unit.skaters) && rng.chance(0.35)) {
            const mate = rushLaneMate(atk, cs, a)
            if (mate) {
              if (ctx.telemetry) ctx.telemetry.entries.pass++
              passTo(cs, mate, false, false)
              beat = mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
              break
            }
          }
          if (rng.chance(director.pRushAfterEntry * (0.8 + atk.team.tactics.tempo.pace * 0.4))) {
            const nb = mkBeat('rushShot', 'RUSH_ODDMAN', atk, 20)
            nb.breakaway = b.breakaway
            beat = nb
          } else {
            beat = mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
          }
        } else if (b.ticks > b.dwell || adv < 0) {
          beat = null
        }
        break
      }
      case 'entryDump': {
        if (adv > O_BLUE + 0.03) {
          entryAt.set(atk, clk.t)
          beat = mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
        } else if (b.ticks > b.dwell) {
          beat = null
        }
        break
      }
      case 'entryFailedOffside': {
        const wing = b.targetIdx >= 0 ? atk.unit.skaters[b.targetIdx] : undefined
        const wingOver = !!wing && wing.pos.x * a > O_BLUE + 0.02
        if (wingOver && b.ticks >= 8 && adv > O_BLUE - 0.08) {
          // The puck hits the line with a teammate already deep: WHISTLE.
          // Faceoff at the neutral-zone dot nearest the blue line.
          ctx.stream.push({
            t: clk.t,
            period,
            type: 'whistle',
            pos: { x: a * O_BLUE, y: puck.y }
          })
          noteBeat('offsideWhistle')
          noteStop('offside')
          stopPlay({ x: a * NZ_DOT_X, y: b.side * DOT_Y }, 'neutral')
        } else if (b.ticks > b.dwell) {
          beat = null // the failure never materialized; re-read the ice
        }
        break
      }
      case 'cyclePossession': {
        if (adv < 0.12) {
          beat = null
          break
        }
        const central = clamp(1 - Math.abs(puck.y) / 0.5, 0, 1)
        // Shot appetite from the tactics — ONE bounded number. The shooting
        // slider and tempo.shotEagerness used to MULTIPLY (up to ×1.95), and a
        // coach profile moves both together, so two attack-minded clubs met at
        // 100+ shots and 20+ goals. Averaged and capped: neutral 1.0, range 0.7–1.3.
        const eager = shotAppetite(atk.team)
        // Organic shot off the cycle when a lane opens — but the cycle WORKS
        // the puck first (no instant fling right after the entry; rush beats
        // own the quick-strike shots, which keeps rushShotShare on the data).
        const settledInZone = clk.t - (entryAt.get(atk) ?? -999) > 6
        // A clear lane to the net: the carrier takes it — he drives the slot
        // (the playbook steers him there) and lets it go once he's in tight.
        b.attack = laneToNet(cs, a, def.unit.skaters)
        if (b.attack && adv > 0.68 && Math.abs(puck.y) < 0.4 && rng.chance(0.05 * strengthMult)) {
          tryShoot(cs, 'cycle', false, false)
          beat = null
          break
        }
        // Flair makes a carrier more willing to fire a tougher, lower-percentage
        // shot off the cycle. Shot DANGER still comes from position (shotXg).
        // Absent on fictional players (=> 1.0×), so calibration is unaffected.
        const flairShot = cs.player.flair !== undefined ? 1 + ((cs.player.flair - 50) / 100) * 0.5 : 1
        if (settledInZone && adv > 0.5 && rng.chance(director.cycleShotPerTick * (0.5 + central) * eager * strengthMult * flairShot)) {
          tryShoot(cs, 'cycle', false, false)
          beat = null
          break
        }
        if (b.ticks >= b.dwell) {
          const pick = director.sampleOzBeat({
            hasPointMan: pointManIdx(atk, a) >= 0,
            eagerness: eager,
            strengthMult,
            edge
          })
          if (pick === 'pointShot') {
            beat = mkBeat('pointShot', 'POINT_SHOT_SCREEN', atk, 26)
          } else if (pick === 'seamOneTimer') {
            const recv = seamReceiverIdx(atk, cs, a)
            if (recv >= 0) {
              const nb = mkBeat('seamOneTimer', 'SEAM_ONE_TIMER', atk, 18)
              nb.targetIdx = recv
              beat = nb
            } else {
              beat = mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
            }
          } else if (pick === 'wraparound') {
            beat = mkBeat('wraparound', 'WRAPAROUND_JAM', atk, 30)
          } else {
            beat = mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
          }
        }
        break
      }
      case 'pointShot': {
        const csIdx = atk.unit.skaters.indexOf(cs)
        const atPoint = atk.unit.slots[csIdx] >= 3 || adv < 0.5
        if (!b.passMade && !atPoint) {
          const pm = pointManIdx(atk, a)
          if (pm < 0 || atk.unit.skaters[pm] === cs) {
            tryShoot(cs, 'cycle', false, false)
            beat = null
            break
          }
          // Low-to-high is the pressured bail-out that feeds the point shot.
          // Unpressured, the carrier with the puck low is the better shooter:
          // he attacks from where he is instead of dishing backwards.
          if (!underRealPressure(cs, def.unit.skaters)) {
            if (adv > 0.6 && Math.abs(puck.y) < 0.5) tryShoot(cs, 'cycle', false, false)
            beat = adv > 0.6 && Math.abs(puck.y) < 0.5 ? null : mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
            break
          }
          b.passMade = true
          passTo(cs, atk.unit.skaters[pm], false, false) // low-to-high
          break
        }
        if (atPoint && b.ticks >= 3 && rng.chance(0.45)) {
          tryShoot(cs, 'point', false, false)
          beat = null
        } else if (b.ticks > b.dwell) {
          beat = null
        }
        break
      }
      case 'seamOneTimer': {
        const recv = b.targetIdx >= 0 ? atk.unit.skaters[b.targetIdx] : undefined
        if (!recv || recv.player.id === carrier) {
          beat = null
          break
        }
        const inSlot =
          recv.pos.x * a > 0.45 &&
          Math.abs(recv.pos.y) < 0.42 &&
          Math.sign(recv.pos.y || 1) !== Math.sign(puck.y || 1)
        // The feed goes ACROSS the royal road — never back to a receiver who
        // hasn't got level with the puck yet (then the look is gone).
        const across = !isBackwardPass(puck, leadPoint(cs.pos, recv, 62 + distFt(cs.pos, recv.pos) * 0.3), a)
        if (across && ((inSlot && b.ticks >= 4) || b.ticks >= b.dwell)) {
          passTo(cs, recv, true, false) // the royal-road feed; shot on arrival
          beat = null
        } else if (b.ticks >= b.dwell) {
          beat = mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
        }
        break
      }
      case 'rushShot':
      case 'turnoverCounter': {
        if (adv > O_BLUE + 0.03 && !b.passMade) {
          b.passMade = true // the carry IS the entry
          if (ctx.telemetry) ctx.telemetry.entries.carry++
          entryAt.set(atk, clk.t)
        }
        if (b.breakaway) {
          // In alone: drive the net and release in tight. NEVER a pass.
          if ((adv > 0.78 && rng.chance(0.5)) || (adv > 0.55 && rng.chance(0.08))) {
            tryShoot(cs, 'rush', false, false)
            beat = null
          }
          break
        }
        if (b.oddMan && adv > 0.5 && adv < 0.78 && rng.chance(0.12)) {
          const mate = rushLaneMate(atk, cs, a)
          if (mate) {
            passTo(cs, mate, true, true) // 2-on-1: pass across for the one-timer
            beat = null
            break
          }
        }
        if (adv > 0.55 && rng.chance(0.1 + (b.oddMan ? 0.12 : 0) + clamp(adv - 0.55, 0, 0.25) * 0.5)) {
          tryShoot(cs, 'rush', false, b.oddMan)
          beat = null
          break
        }
        if (b.ticks > b.dwell) {
          beat = adv > O_BLUE ? mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell()) : null
        }
        break
      }
      case 'wraparound': {
        if (adv > 0.84 && Math.abs(puck.y) < 0.28 && b.ticks >= 6) {
          tryShoot(cs, 'wrap', false, false)
          beat = null
        } else if (b.ticks > b.dwell) {
          beat = mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
        }
        break
      }
      case 'reboundScramble': {
        if (adv > 0.5 && rng.chance(0.55)) {
          tryShoot(cs, 'rebound', false, false)
          beat = null
        } else if (b.ticks > b.dwell) {
          beat = mkBeat('cyclePossession', 'OZ_CYCLE', atk, director.cycleDwell())
        }
        break
      }
      default: {
        beat = pickBeat(pressure)
        break
      }
    }

    // 6. Organic puck movement inside flowing beats (never on a breakaway, and
    //    never mid set-play — the choreographer owns those touches).
    if (beat && beat.team === atk && !flight && carrier !== null) {
      const k = beat.kind
      const flowing = k === 'breakout' || k === 'regroup' || k === 'cyclePossession'
      if (flowing && !beat.breakaway && !beat.attack) {
        const tempoPace = atk.team.tactics.tempo.pace
        // passing slider (default 0.5→1.0) multiplies pass frequency.
        const passMult = sliderMult(atk.team.tactics.passing, PASS_SLIDER_LOW, PASS_SLIDER_HIGH)
        const forced = heldTicks >= MAX_HOLD_TICKS
        if (forced || rng.chance((PASS_BASE + pressure * 0.12) * (0.8 + tempoPace * 0.4) * passMult)) {
          doPass(cs, pressure)
        }
      }
    }
  }

  const endT = endedSuddenDeath ? clk.t : lengthSeconds
  creditShift(endT)
  ctx.stream.push({ t: endT, period, type: 'periodEnd' })
  return { ended: endedSuddenDeath }
}

export function legacyWinner(ctx: Ctx, home: TeamSim, away: TeamSim): TeamSim {
  const rng = ctx.rng
  // Each team's snipers, best first; a round sends the next one down the list and
  // wraps around once everyone's shot (NHL rules).
  const order = (t: TeamSim): Player[] => t.team.shootoutOrder?.length
    ? shooterPlan(t.team, id => t.resolve(id), new Set(t.sidelined.filter(f => f.expiresAt === Number.MAX_SAFE_INTEGER).map(f => f.playerId))).odds
    : shootoutOrder(t.team.lines.forwards.flat().map((id) => t.resolve(id)))
  const homeShooters = order(home)
  const awayShooters = order(away)
  const goaltending = (t: TeamSim): number => t.resolve(t.netman()).composites.goaltending
  const attempt = (shooters: Player[], round: number, def: TeamSim): boolean => {
    const shooter = shooters[round % Math.max(1, shooters.length)]
    return rng.chance(shootoutGoalChance(shootoutSkill(shooter.composites), goaltending(def), LEAGUE_AVG))
  }

  let h = 0
  let a = 0
  let round = 0
  for (; round < 3; round++) {
    if (attempt(homeShooters, round, away)) h++
    if (attempt(awayShooters, round, home)) a++
  }
  for (; h === a; round++) {
    if (attempt(homeShooters, round, away)) h++
    if (attempt(awayShooters, round, home)) a++
  }
  return h > a ? home : away
}

type ResolveShootout = (ctx: Ctx, home: TeamSim, away: TeamSim, period: number, at: number) => TeamSim

export function shootout(ctx: Ctx, home: TeamSim, away: TeamSim, period: number, at = OT_SECONDS, decide: ResolveShootout = legacyWinner): void {
  const winner = decide(ctx, home, away, period, at)
  winner.goals++
  const last = ctx.stream.at(-1)
  const finalTime = last?.type === 'frame' && last.shootout ? last.playT : undefined
  // A shootout adds one to the team's final score but is NOT a player goal (NHL
  // rules). Emit a nominal goal event so the scoreboard/timeline show the win,
  // attributed to the winner's top forward without touching player stats.
  const nominal = winner.team.lines.forwards
    .flat()
    .map((id) => winner.resolve(id))
    .reduce((b, p) => (p.composites.scoring > b.composites.scoring ? p : b))
  ctx.stream.push({
    t: at,
    ...(finalTime === undefined ? {} : { playT: finalTime }),
    period,
    type: 'goal',
    scorer: nominal.id,
    assists: [],
    strength: 'ev',
    pos: { x: 0, y: 0 }
  })
}

export interface FullSimOptions {
  seed: number
  /**
   * Rule variant (default 'regularSeason'). 'playoff' replaces the 3v3 OT +
   * shootout with repeated 20-minute 5v5 sudden-death periods until a goal.
   */
  rules?: GameRules
  /** Overtime that replaces the rule variant's own (a career's custom rule). Absent = the variant's. */
  overtime?: OvertimeFormat
  /** Rivalry heat 0..1 — scales hits and penalties for a chippier grudge match.
   *  Absent → 0 (an ordinary game, unchanged). */
  intensity?: number
  /** Heat carried in from earlier meetings, 0..1 (shared/heat.ts fightHeatInput).
   *  Additive: feeds the fight-frequency hook and `Ctx.heat`. Absent → 0, unchanged. */
  heat?: number
  /** Optional diagnostic sink (shot kinds/danger, beats, stoppages) for tests. */
  telemetry?: FullSimTelemetry
  /** Playoffs only: a goalie's spring-long run factor (shared/goalieNight.ts
   *  goalieRunFactor), multiplied into his night. Absent → 1, unchanged. */
  goalieRun?: (goalieId: string) => number
  /** How sure of himself each goalie is tonight (league/goalieConfidence.ts), a multiplier close to 1 on the goals he
   *  gives up. Absent = 1, unchanged. */
  goalieConfidence?: (goalieId: string) => number
  /** Told after each of the three regulation periods is played (the loading bar). Changes nothing. */
  onPeriod?: (period: number) => void
}

/** One period of play, whatever engine animates it. */
export type PeriodSim = (ctx: Ctx, home: TeamSim, away: TeamSim, spec: PeriodSpec) => PeriodOutcome

export function fullSimGame(
  home: Team,
  away: Team,
  resolve: (id: PlayerId) => Player,
  opts: FullSimOptions
): GameOutcome {
  return runGame(home, away, resolve, opts, (ctx) => {
    const director = new Director(ctx.rng)
    return (c, h, a, spec) => simPeriod(c, h, a, spec, director)
  })
}

/**
 * The TACTIC BUDGET. Every slider a watched engine reads (tempo, pinch, pass
 * risk, gap, pressure, hitting, passing, shooting, dumping, aggressiveness)
 * is a deviation from neutral 0.5. One or two pushed to the limit keep their
 * full effect — that is a coach's identity and what the lever audit prices —
 * but a staff that pushes EVERYTHING the same way (an AI coach profile moves
 * the offence/risk sliders together) doesn't stack ten effects into 100-shot,
 * 20-goal games: past TACTIC_BUDGET of total deviation, every deviation is
 * scaled down together, so the combined tilt is bounded whatever the mix.
 */
export const TACTIC_BUDGET = { total: 1.2 }
const BUDGET_SLIDERS = ['aggressiveness', 'gapControl', 'puckPressure', 'hitting', 'passing', 'shooting', 'dumping'] as const

export function budgetTactics(team: Team): Team {
  const t = team.tactics
  const tempo = t.tempo
  const devs: number[] = [tempo.pace, tempo.passRisk, tempo.shotEagerness, tempo.defensivePinch].map((v) => (v ?? 0.5) - 0.5)
  for (const k of BUDGET_SLIDERS) devs.push(((t[k] as number | undefined) ?? 0.5) - 0.5)
  const sum = devs.reduce((a, d) => a + Math.abs(d), 0)
  if (sum <= TACTIC_BUDGET.total) return team
  const g = TACTIC_BUDGET.total / sum
  const sq = (v: number | undefined): number | undefined => (v === undefined ? undefined : 0.5 + (v - 0.5) * g)
  const next = { ...t, tempo: { pace: sq(tempo.pace)!, passRisk: sq(tempo.passRisk)!, shotEagerness: sq(tempo.shotEagerness)!, defensivePinch: sq(tempo.defensivePinch)! } }
  for (const k of BUDGET_SLIDERS) if (t[k] !== undefined) (next as Record<string, unknown>)[k] = sq(t[k] as number)
  return { ...team, tactics: next }
}

/** LEAGUE_AVG shifted by how far tonight's dressed skaters sit from the calibration league (shared with the quick sim). */
export function gameLevelAvg(home: Team, away: Team, resolve: (id: PlayerId) => Player): number {
  return sharedGameLevelAvg(home, away, resolve, LEAGUE_AVG)
}

/**
 * The game shell shared by every watched-game engine: rosters, nightly goalie
 * form, fights/injury plans, regulation → OT (3v3 or playoff sudden death) →
 * shootout, and the outcome. `makePeriodSim` supplies the engine that plays
 * each period (the director engine here; the agent engine in engine/agent).
 */
export function runGame(
  home: Team,
  away: Team,
  resolve: (id: PlayerId) => Player,
  opts: FullSimOptions,
  makePeriodSim: (ctx: Ctx) => PeriodSim,
  decide?: ResolveShootout
): GameOutcome {
  const rules = opts.rules ?? 'regularSeason'
  const rng = new Rng(opts.seed)
  const fightTimes = rollFightPlan(opts.seed, opts.intensity ?? 0, opts.heat ?? 0)
  const injuryPlan = rollInGameInjury(opts.seed)
  const ctx: Ctx = {
    rng, stream: [], stats: new Map(), telemetry: opts.telemetry ?? null,
    levelAvg: gameLevelAvg(home, away, resolve),
    net: [], hooks: [], seed: opts.seed, playoffs: rules !== 'regularSeason',
    scoringMult: playoffScoringMult(rules),
    ...(opts.intensity !== undefined ? { intensity: opts.intensity } : {}),
    ...(opts.heat ? { heat: opts.heat } : {}),
    ...(fightTimes.length > 0 ? { fights: { times: fightTimes, next: 0, rng: fightRngFor(opts.seed) } } : {}),
    ...(injuryPlan ? { injury: { plan: injuryPlan, rng: inGameInjuryRngFor(opts.seed), done: false } } : {}),
  }
  const periodSim = makePeriodSim(ctx)
  const homeSim = new TeamSim(budgetTactics(home), resolve)
  const awaySim = new TeamSim(budgetTactics(away), resolve)
  homeSim.isHome = true // last change — enables line matching if the bench uses it
  // Roll each starter's nightly sharpness once (stable hash → no RNG-stream cost).
  // Times how sure of himself he is tonight (league/goalieConfidence.ts), and in the
  // playoffs the spring's hot goalie (docs/PLAYOFFS.md): the same run factor the quick
  // sim reads, so a goalie who has found it in the series has it when watched too.
  const nightOf = (id: PlayerId): number => goalieNightFactor(opts.seed, id as string)
    * (opts.goalieConfidence ? opts.goalieConfidence(id as string) : 1)
    * (rules === 'playoff' && opts.goalieRun ? opts.goalieRun(id as string) : 1)
  for (const s of [homeSim, awaySim]) {
    s.nightOf = nightOf
    s.goalieNight = nightOf(s.team.lines.goalies[0])
  }

  let absBase = 0
  for (let period = 1; period <= REGULATION_PERIODS; period++) {
    periodSim(
      ctx,
      homeSim,
      awaySim,
      {
        period,
        lengthSeconds: PERIOD_SECONDS,
        suddenDeath: false,
        absBase,
        baseSkaters: 5
      }
    )
    absBase += PERIOD_SECONDS
    opts.onPeriod?.(period)
  }

  let decidedBy: GameOutcome['decidedBy'] = 'regulation'
  let finalPeriod = REGULATION_PERIODS
  if (homeSim.goals === awaySim.goals) {
    const overtime = opts.overtime ?? overtimeFormat(rules)
    if (rules === 'playoff' || !overtime.shootout) {
      // Full 20-minute sudden-death periods until somebody scores.
      decidedBy = 'overtime'
      let period = REGULATION_PERIODS + 1
      for (;;) {
        const ot = periodSim(
          ctx,
          homeSim,
          awaySim,
          {
            period,
            lengthSeconds: overtime.seconds,
            suddenDeath: true,
            absBase,
            baseSkaters: overtime.skaters
          }
        )
        absBase += overtime.seconds
        finalPeriod = period
        if (ot.ended) break
        period++
      }
    } else {
      // 3-on-3 (5 minutes, 10 in an IIHF knockout game), then the shootout.
      finalPeriod = REGULATION_PERIODS + 1
      const ot = periodSim(
        ctx,
        homeSim,
        awaySim,
        {
          period: finalPeriod,
          lengthSeconds: overtime.seconds,
          suddenDeath: true,
          absBase,
          baseSkaters: overtime.skaters
        }
      )
      if (ot.ended) {
        decidedBy = 'overtime'
      } else {
        shootout(ctx, homeSim, awaySim, finalPeriod, overtime.seconds, decide)
        decidedBy = 'shootout'
      }
    }
  }

  const endTime = decidedBy === 'shootout' ? ctx.stream.at(-1)?.playT : undefined
  ctx.stream.push({ t: 0, period: finalPeriod, type: 'gameEnd', ...(endTime === undefined ? {} : { playT: endTime }) })

  return {
    homeTeamId: home.id,
    awayTeamId: away.id,
    homeGoals: homeSim.goals,
    awayGoals: awaySim.goals,
    decidedBy,
    stream: ctx.stream,
    playerStats: ctx.stats,
    decision: decisionOf(ctx.net, homeSim.goals, awaySim.goals, { homeNet: homeSim.relief ?? homeSim.netman(), awayNet: awaySim.relief ?? awaySim.netman() }),
    ...(ctx.hooks.length ? { hooks: ctx.hooks } : {})
  }
}

/**
 * A goal for `atk` (watched engines, before the plus/minus): who was in net for each side, and whether the coach takes his man out. The change
 * itself waits for `bringIn`, when the men come back for the draw.
 */
export function netAtGoal(ctx: Ctx, atk: TeamSim, def: TeamSim, period: number, t: number): void {
  const home = atk.isHome ? atk : def, away = atk.isHome ? def : atk
  ctx.net.push({ at: period * 10000 + t, home: atk.isHome, homeNet: home.netman(), awayNet: away.netman() })
  const out = def.netman()
  const next = def.team.lines.goalies.find((g) => g && g !== out)
  if (def.pulled || def.relieved || !next || !def.resolve(next)) return
  const s = stat(ctx, out)
  if (!hooked({ goalsAgainst: s.goalsAgainst, shotsAgainst: s.shotsAgainst, behind: atk.goals - def.goals, period, t, playoffs: !!ctx.playoffs }, ctx.seed ?? 0, out as string)) return
  def.relief = next
  def.relieved = true
  ctx.hooks.push({ side: def.isHome ? 'home' : 'away', out, in: next, period, t, goalsAgainst: s.goalsAgainst, shotsAgainst: s.shotsAgainst })
}

/** The backup is in the net. Credit the other man's ice time first. False: nobody is waiting. */
export function bringIn(team: TeamSim): boolean {
  if (!team.relief || !team.unit) return false
  team.unit.goalie = { ...team.unit.goalie, player: team.resolve(team.relief) }
  team.goalieNight = team.nightOf(team.relief)
  team.relief = null
  return true
}

// Re-export the pieces tests and tooling reach for, so `@engine/full/fullSim`
// stays the single import point for the full engine.
export { FRAME_DT } from './types'
export type { BeatKind, FullSimTelemetry, ShotKind, StoppageCounts } from './types'
export { BEAT_KINDS, emptyTelemetry } from './types'
export { MAX_SPEED_FT, MIN_SPEED_FT, topSpeedFt } from './movement'
export { Director, FALLBACK_SEQUENCES, sequenceTargets } from './director'
export type { SequenceTargets } from './director'
export type { PlayId } from './playbook'
