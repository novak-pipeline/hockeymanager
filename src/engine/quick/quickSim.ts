/**
 * Quick-sim engine (docs/ARCHITECTURE.md §6, build step #2).
 *
 * Simulates a game in shift-sized slices: each shift, one forward line + one D
 * pair per team are on the ice. From the on-ice units' aggregate composites we
 * roll expected shots, resolve them against the goalie, and accumulate stats.
 *
 * It emits a SPARSE GameStream (faceoffs, shots, saves, goals, penalties,
 * period/game markers) — the SAME GameEvent contract the full engine uses, just
 * without carry/pass positional detail. That keeps background-league box scores
 * real while staying ~100–1000× faster than the watched-game engine.
 *
 * All numeric coefficients here are first-pass and will be replaced by the
 * calibration harness (build step #5).
 */
import { gameLevelAvg } from '@engine/shared/ratingLevel'
import type {
  CompositeRatings,
  GameEvent,
  GoalStrength,
  Player,
  PlayerId,
  Team,
  XY
} from '@domain'
import { Rng } from '@engine/shared/rng'
import { type GameRules, type OvertimeFormat, isPlayoffRules, overtimeFormat } from '@engine/shared/rules'
import { penaltyStart, releaseEarliest, running, type PenaltyClock } from '@engine/shared/penaltyClock'
import { emptyStat, type GameOutcome, type GamePlayerStat } from '@engine/shared/outcome'
import { scoreEffectMult, benchTilt, tiltedWeights } from '@engine/shared/scoreEffects'
import { EMPTY_NET_RATE, goaliePullWindow } from '@engine/shared/goaliePull'
import { byLeadForIt, GOALIE_GOAL, goalieDraw, handsForIt } from '@engine/shared/goalieGoal'
import { goalieNightFactor } from '@engine/shared/goalieNight'
import { decisionOf, hooked, type NetLog } from '@engine/shared/goalieHook'
import type { GoalieHook } from '@engine/shared/outcome'
import { shooterPlan, shootoutOrder, shootoutSkill, shootoutGoalChance } from '@engine/shared/shootout'
import { rollFightPlan, fightRngFor, FIGHT_MAJOR_SECONDS } from '@engine/shared/fights'
import { rollInGameInjury, inGameInjuryRngFor, fragilityWeight, type InGameInjuryPlan } from '@engine/shared/inGameInjury'
import { coachFitMultiplier } from '@engine/league/coachProfile'
import { checkingLineIdx, shutdownPairIdx, topLineIdx } from '@engine/league/matchup'
import { roleShape } from '@engine/league/roles'
import { hash01, isNeutral, matchupEdges, originFromHash, type OriginMult } from '@engine/league/counters'
import type { CoachSystemId } from '@engine/league/coachProfile'
import { Legs } from '@engine/shared/legs'

export type { GamePlayerStat } from '@engine/shared/outcome'

const PERIOD_SECONDS = 1200
const REGULATION_PERIODS = 3
const SHIFT_SECONDS = 40
// Open-ice shot-volume boost during 3-on-3 overtime (regular season). Combined
// with a shot-quality bump, this lands roughly a majority of OT-reaching games
// on an overtime winner rather than a shootout — the modern NHL split.
const THREE_ON_THREE_SHOT_MULT = 1.25

// League-average targets the coefficients aim at (calibration will refine).
const SHOTS_PER_TEAM_PER_GAME = 30
const SHIFTS_PER_GAME = (PERIOD_SECONDS * REGULATION_PERIODS) / SHIFT_SECONDS
// (0.94: the team-strength multipliers average ~1.07 on a real league, so the
// base sits under the target to land ON it — measured on both the generated
// and the imported league, 400 games each.)
// (0.9 -> 0.885 on 29 December: a minor lasts its two minutes now, 0.12 more power-play goals a team-game, and the goals in all stay put)
const BASE_SHOTS_PER_SHIFT = (SHOTS_PER_TEAM_PER_GAME / SHIFTS_PER_GAME) * 0.885
// League shooting % base. 0.095 put the generated league at 3.70 and the
// imported one at 3.99 goals a team-game (NHL ~3.07); re-measured at 0.0835.
// 0.0825 -> 0.079 with the empty net played out (shared/goaliePull.ts): 0.36 goals a game now come late, where the NHL's do.
const BASE_SHOT_CONVERSION = 0.079
const PENALTY_CHANCE_PER_SHIFT = 0.045
/**
 * TEAM_FOULS (29 December): a hard forecheck costs penalties. The watched game reads the club's aggression in every foul and gives a club at full
 * tilt about 28% more minors than an even one (4.8 to 3.8 a game, 960 games of hard forecheck v possession); here every club took the same, so the
 * rough styles were free in a simmed game. `lo` / `hi`: the rate at aggression 0 / 1 (0.5 = 1), set to give that 28%.
 */
export const TEAM_FOULS = { on: true, lo: 0.7, hi: 1.4 }
function teamFouls(aggressiveness: number | undefined): number {
  if (!TEAM_FOULS.on) return 1
  const v = Math.max(0, Math.min(1, aggressiveness ?? 0.5)) - 0.5
  return 1 + v * 2 * (v < 0 ? 1 - TEAM_FOULS.lo : TEAM_FOULS.hi - 1)
}
const PENALTY_SECONDS = 120
// (1.8 -> 2.5 on 2026-12-24: a late penalty no longer runs through the next period, which had carried a quarter of the
// power-play goals. The same 0.6 a team-game and the same shots and goals in all: the base volume's 0.94 -> 0.9.)
// (2.5 -> 2.75 on 29 December: 12 career seasons went from 16.3% to 20.0% of power plays scored on, NHL about 21%)
// (2.75 -> 3.22 the same day, with PP_UNIT_PULL: the same goals from the power play in all.)
const PP_SHOT_MULT = 3.22
// How much the unit's own skill moves its shot volume (1 = as at even strength). The extra man makes most of a power
// play's shots; who is on it still decides how good they are and who finishes. At 1 the choice of unit was worth 11 to
// 15 points a season once a minor lasted its two minutes; this puts it back at the 8 to 11 it was worth before.
const PP_UNIT_PULL = 0.25
// (0.7 -> 0.48 on 29 December, with minors that last their two minutes: short-handed goals stay at the 0.09 a team-game they were)
const PK_SHOT_MULT = 0.48

/**
 * League-average xG per unblocked shot on goal — derived from the calibration
 * target (goals ÷ shots on goal ≈ 0.095 at league average). The quick-sim has
 * no rink-position data so it approximates as:
 *   xG ≈ LEAGUE_AVG_XG_PER_SHOT × (0.7 + danger × 0.6)
 * where danger is the quality draw already used for the goal-chance roll.
 * This makes high-danger shots (danger≈1) carry ~2× the xG of weak ones
 * (danger≈0), which matches the empirical distribution from the full engine.
 * The formula is deterministic (no Rng draw) so it adds no non-determinism.
 */
const LEAGUE_AVG_XG_PER_SHOT = 0.095

const LEAGUE_AVG = 50

/** Quick-sim returns the shared box-score contract. */
export type QuickSimResult = GameOutcome

// Forward-line / D-pair even-strength usage weights. The top line plays roughly
// twice the minutes of the fourth (real NHL: ~19-21 min vs ~9-11), and the top
// pair ~1.7x the third. Special-teams deployment (PP1/PK1) widens the total
// spread further on top of these even-strength shares.
// Home-ice conversion edge (applied +to home / −to away, so it's calibration-
// neutral on total goals). Tuned to land the equal-strength home win rate near
// the real-NHL ~53-54%.
const HOME_ICE_EDGE = 0.045
/**
 * The quick sim's own playoff tightening. The shared playoffScoringMult (0.88)
 * is the full sim's; applied here it took quick-sim springs to 0.82-0.88 of
 * regular-season scoring, below the real NHL's 0.90-0.97, because the quick
 * sim's playoff field already concedes less (better goalies, louder home ice).
 * Measured with src/engine/league/playoffCalibration.harness.test.ts
 * (docs/PLAYOFFS.md). Still below 1: playoff hockey stays tighter than the
 * regular season.
 */
const QUICK_PLAYOFF_SCORING_MULT = 0.96
// Playoff hockey (docs/PLAYOFFS.md §3): more hits on the box score, and the
// referees let more go. Real NHL playoffs run ~10-20% more hits per game and
// slightly fewer power plays than the regular season.
const PLAYOFF_HITS_MULT = 1.15
const PLAYOFF_WHISTLE_MULT = 0.9
// … and the building is louder: real playoff home teams win ~55-56% against
// ~53% in the regular season.
const PLAYOFF_HOME_ICE_EDGE = 0.06
const FWD_LINE_WEIGHTS = [0.32, 0.28, 0.225, 0.175]
const DEF_PAIR_WEIGHTS = [0.4, 0.34, 0.26]
// #175: on special teams the top unit does most of the work; PP1/PK1 heavier.
const PP_UNIT_WEIGHTS = [0.7, 0.3]
const PK_UNIT_WEIGHTS = [0.62, 0.38]

interface OnIce {
  skaters: Player[]
  goalie: Player
  /** Even-strength forward line index this unit came from (absent on PP/PK). */
  fwdLine?: number
}

// Home last-change matching: how often a matching home bench gets its checking
// line out against the opponent's top line at even strength. Kept modest — real
// last-change matching is highly visible in deployment but worth only a point
// or two of win probability, and the quick sim converts it efficiently.
const LINE_MATCH_P = 0.5

function weightedIndex(rng: Rng, weights: number[]): number {
  const total = weights.reduce((a, b) => a + b, 0)
  let r = rng.float(0, total)
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]
    if (r <= 0) return i
  }
  return weights.length - 1
}

function avg(players: Player[], pick: (c: CompositeRatings) => number): number {
  if (players.length === 0) return LEAGUE_AVG
  let s = 0
  for (const p of players) s += pick(p.composites)
  return s / players.length
}

/** Poisson sample (Knuth) — small lambdas only, which is all we use. */
function poisson(rng: Rng, lambda: number): number {
  if (lambda <= 0) return 0
  const L = Math.exp(-lambda)
  let k = 0
  let p = 1
  do {
    k++
    p *= rng.next()
  } while (p > L)
  return k - 1
}

class TeamSim {
  readonly team: Team
  readonly resolve: (id: PlayerId) => Player
  goals = 0
  /** Tonight's minors still to serve, absolute game seconds. */
  penalties: PenaltyClock[] = []
  /** The goalie starting THIS game (rotation, set by the caller). Falls back to
   *  the depth-chart starter when unset. */
  startingGoalie: PlayerId | null = null
  /** Multiplier on goals this starter concedes tonight (mean 1.0; <1 = hot, >1 =
   *  leaking) — the "hot goalie / off night" lever, set once per game. */
  goalieNight = 1
  /** The night of any of his goalies (set once per game), for the man who comes in. */
  nightOf: (id: PlayerId) => number = () => 1
  /** The coach has seen enough: he goes in from the next shift (shared/goalieHook.ts). Once a game. */
  relief: PlayerId | null = null
  relieved = false
  /** Season parity (QuickSimOptions.parity): the multiplier on this side's finishing
   *  that takes some of the class gap off tonight's scoreline. 1 = off. */
  parity = 1
  /** Players off the ice mid-game — fighting majors (5 min) and in-game injury
   *  departures (rest of the night). Their lines skate short. No strength-state
   *  effect: majors substitute, and an injury just shortens the bench. */
  sidelined: Array<{ id: string; until: number }> = []
  /** docs/COUNTERS.md: tonight's system matchup — the multiplier on this side's
   *  even-strength chance quality per shot origin (null = no rule fires), the
   *  system that decides its shots' origins, and a shot counter for the tags. */
  counter: OriginMult | null = null
  system: CoachSystemId | null = null
  shotSeq = 0
  /** Who has carried how much tonight (shared/legs.ts). */
  readonly legs = new Legs()
  private readonly isDefence = (id: string): boolean => this.resolve(id as PlayerId)?.position === 'D'

  constructor(team: Team, resolve: (id: PlayerId) => Player) {
    this.team = team
    this.resolve = resolve
  }

  /** #175: deploy the unit that matches the strength state — the real PP/PK units
   *  during special teams (so PP1 gets the power-play chances → the power-play
   *  goals, as in the full sim), the even-strength lines otherwise. */
  pickOnIce(rng: Rng, situation: 'ev' | 'pp' | 'pk' = 'ev', t = 0, tilt = 0): OnIce {
    const lines = this.team.lines
    if (this.relief) {
      this.startingGoalie = this.relief
      this.goalieNight = this.nightOf(this.relief)
      this.relief = null
    }
    const goalie = this.resolve(this.startingGoalie ?? lines.goalies[0])
    if (situation === 'pp' && lines.powerPlayUnits.length > 0) {
      const unit = lines.powerPlayUnits[weightedIndex(rng, lines.powerPlayUnits.map((_, i) => PP_UNIT_WEIGHTS[i] ?? 0.15))]
      if (unit && unit.length > 0) return { skaters: this.available(unit, t).map((id) => this.resolve(id)), goalie }
    }
    if (situation === 'pk' && lines.penaltyKillUnits.length > 0) {
      const unit = lines.penaltyKillUnits[weightedIndex(rng, this.legs.weigh(lines.penaltyKillUnits.map((_, i) => PK_UNIT_WEIGHTS[i] ?? 0.15), lines.penaltyKillUnits, this.isDefence))]
      if (unit && unit.length > 0) return { skaters: this.available(unit, t).map((id) => this.resolve(id)), goalie }
    }
    // Late tight game: the bench shortens (top lines eat extra shifts); up big, the depth rolls. A line whose busiest
    // man has already carried too much tonight is held back. (The power play isn't: that is what he was saved for.)
    const fwdIdx = weightedIndex(rng, this.legs.weigh(tiltedWeights(FWD_LINE_WEIGHTS, tilt), lines.forwards, this.isDefence))
    const fwd = lines.forwards[fwdIdx] ?? []
    const pair = lines.defensePairs[weightedIndex(rng, this.legs.weigh(tiltedWeights(DEF_PAIR_WEIGHTS, tilt), lines.defensePairs, this.isDefence))] ?? []
    let skaters = this.available([...fwd, ...pair], t).map(this.resolve)
    // A depleted roster (injuries stacked, a collapsed tank team, a line the
    // GM emptied) can leave the drawn line with nobody on it. A real club
    // always ices SOMEBODY, so fall back to any available skater — and do it
    // WITHOUT drawing rng, so healthy teams never reach this branch and replay
    // byte-for-byte. Without it, an empty line crashes the sim (pickShooter
    // returns undefined and the caller reads .id).
    if (skaters.length === 0) skaters = this.anyAvailableSkaters(t)
    return { skaters, goalie, fwdLine: fwdIdx }
  }

  /** Emergency bench scrape: up to five available non-goalies from the roster,
   *  in roster order. Deterministic and rng-free by design. */
  private anyAvailableSkaters(t: number): Player[] {
    return this.available(this.team.roster, t)
      .map(this.resolve)
      .filter((p) => p !== undefined && p.position !== 'G')
      .slice(0, 5)
  }

  /** Drop anyone serving a fighting major — his line skates short. */
  private available(ids: readonly PlayerId[], t: number): PlayerId[] {
    if (this.sidelined.length === 0) return [...ids]
    this.sidelined = this.sidelined.filter((f) => f.until > t)
    if (this.sidelined.length === 0) return [...ids]
    const out = new Set(this.sidelined.map((f) => f.id))
    return ids.filter((id) => !out.has(id as string))
  }

  /** Forward line index with the highest offense (the line worth matching against). */
  topLineIdx(): number {
    return topLineIdx(this.team.lines.forwards, this.resolve)
  }

  /** The line a home bench answers it with (league/matchup.ts). */
  checkingLineIdx(): number {
    return checkingLineIdx(this.team.lines.forwards, this.resolve)
  }

  /** Defense-pair index with the best defensive read — the shutdown pair. */
  shutdownPairIdx(): number {
    return shutdownPairIdx(this.team.lines.defensePairs, this.resolve)
  }

  /**
   * Home last change: pick this shift's unit KNOWING what the opponent just sent
   * out. When their top line steps on, the checking line answers (most of the
   * time — even at home a coach doesn't win every matchup). Otherwise the
   * normal rotation rolls.
   */
  pickMatched(rng: Rng, opp: TeamSim, oppOn: OnIce, t = 0, tilt = 0): OnIce {
    if (oppOn.fwdLine === opp.topLineIdx() && rng.chance(LINE_MATCH_P)) {
      const lines = this.team.lines
      const fwdIdx = this.checkingLineIdx()
      const fwd = lines.forwards[fwdIdx]
      // The matchup is a five-man answer: checking line + shutdown pair.
      const pair = lines.defensePairs[this.shutdownPairIdx()]
      if (fwd && fwd.length > 0 && pair && pair.length > 0) {
        const goalie = this.resolve(this.startingGoalie ?? lines.goalies[0])
        return { skaters: this.available([...fwd, ...pair], t).map(this.resolve), goalie, fwdLine: fwdIdx }
      }
    }
    return this.pickOnIce(rng, 'ev', t, tilt)
  }

  /** #175: this team's strength state at game-clock `t` (relative to its opponent). */
  situationVs(opp: TeamSim, t: number): 'ev' | 'pp' | 'pk' {
    const less = this.menShort(t) - opp.menShort(t)
    return less < 0 ? 'pp' : less > 0 ? 'pk' : 'ev'
  }

  /** Men short on the ice at game-clock t, never more than two (expired penalties pruned). */
  menShort(t: number): number {
    if (this.penalties.length > 0) this.penalties = this.penalties.filter((p) => p.expiresAt > t)
    return running(this.penalties, t)
  }

  /** Clear the soonest-expiring minor (a PP goal ends one penalty). */
  clearEarliestPenalty(t: number): void {
    this.penalties = releaseEarliest(this.penalties, t)
  }
}

function shotPosition(rng: Rng, attackingPositive: boolean, danger: number): XY {
  // Higher danger → closer to the net (toward |x| = 0.95) and nearer the slot.
  const depth = 0.6 + danger * 0.35
  const x = (attackingPositive ? 1 : -1) * depth
  const y = rng.float(-0.45, 0.45) * (1 - danger * 0.6)
  return { x, y }
}

interface Ctx {
  rng: Rng
  stream: GameEvent[]
  stats: Map<PlayerId, GamePlayerStat>
  /** Baseline rating this game's scoring is judged against. Defaults to the global
   *  LEAGUE_AVG (NHL). A weaker league passes its OWN lower average so its best
   *  players read as stars RELATIVE to their competition and produce realistic
   *  point totals — otherwise a junior loop of sub-50 skaters scores almost
   *  nothing and its leader tops out around 0.4 PPG. */
  leagueAvg: number
  /** Per-shot goal-probability multiplier for the game context (playoff
   *  tightening). Absent → 1.0 (regular season, unchanged). */
  scoringMult?: number
  /** Rivalry heat 0..1 — scales the penalty rate. Absent → 0 (unchanged). */
  intensity?: number
  /** Playoffs: the referees put the whistles away (fewer minors). Absent → 1. */
  whistleMult?: number
  /** Playoffs: a louder building (PLAYOFF_HOME_ICE_EDGE). Absent → HOME_ICE_EDGE. */
  homeIceEdge?: number
  /** Tonight's fight plan (times + combatant rng), hash-derived per game so the
   *  main rng stream is untouched. Absent → no fights. */
  fights?: { times: number[]; next: number; rng: Rng }
  /** Tonight's in-game injury, if the hash roll produced one. `done` once the
   *  victim has gone down. */
  injury?: { plan: InGameInjuryPlan; rng: Rng; done: boolean }
  /** The game seed (shot-origin tags hash off it; never the main stream). */
  seed?: number
  playoffs?: boolean
  /** Who was in net at each goal, and who was taken out (shared/goalieHook.ts). */
  net: NetLog[]
  hooks: GoalieHook[]
}

/** A goal went in on `keeper`: does his coach take him out? */
function maybeHook(ctx: Ctx, side: TeamSim, other: TeamSim, isHome: boolean, keeper: PlayerId, period: number, t: number): void {
  const next = side.team.lines.goalies.find((g) => g && g !== keeper)
  if (side.relieved || !next || !side.resolve(next)) return
  const s = stat(ctx, keeper)
  if (!hooked({ goalsAgainst: s.goalsAgainst, shotsAgainst: s.shotsAgainst, behind: other.goals - side.goals, period, t, playoffs: !!ctx.playoffs }, ctx.seed ?? 0, keeper as string)) return
  side.relief = next
  side.relieved = true
  ctx.hooks.push({ side: isHome ? 'home' : 'away', out: keeper, in: next, period, t, goalsAgainst: s.goalsAgainst, shotsAgainst: s.shotsAgainst })
}

function stat(ctx: Ctx, id: PlayerId): GamePlayerStat {
  let s = ctx.stats.get(id)
  if (!s) {
    s = emptyStat(id)
    ctx.stats.set(id, s)
  }
  return s
}

// Forwards take the large majority of goals/points; without a position bias the
// elite offensive D (high scoring/playmaking composites + more ice on the top
// pair) out-scored forwards and dominated the points race. These factors pull
// the per-position share back toward reality (~3/4 of goals to forwards) without
// changing the total goals/assists per game. Scoring instinct still separates
// players within a position.
const D_GOAL_BIAS = 0.5
const D_ASSIST_BIAS = 0.6

/** The unit's penalty tilt from GM-set roles (1 when nobody's role was touched). */
function unitPen(skaters: Player[]): number {
  if (skaters.length === 0) return 1
  let sum = 0
  for (const p of skaters) sum += roleShape(p).pen
  return sum / skaters.length
}

/** Weighted pick of a shooter from the on-ice forwards/D by scoring instinct. */
/** Undefined when nobody is on the ice — callers MUST guard before reading
 *  `.id`. (Typing this as `Player` while it could return undefined is what
 *  turned a depleted roster into a season-ending crash.) */
function pickShooter(rng: Rng, skaters: Player[]): Player | undefined {
  if (skaters.length === 0) return undefined
  const weights = skaters.map((p) => {
    const base = (1 + p.composites.scoring + p.composites.playmaking * 0.4) * roleShape(p).shoot
    return p.position === 'D' ? base * D_GOAL_BIAS : base
  })
  return skaters[weightedIndex(rng, weights)]
}

function pickAssists(rng: Rng, skaters: Player[], scorer: Player): Player[] {
  const mates = skaters.filter((p) => p.id !== scorer.id)
  if (mates.length === 0) return []
  const assists: Player[] = []
  const weights = mates.map((p) => {
    const base = (1 + p.composites.playmaking) * roleShape(p).pass
    return p.position === 'D' ? base * D_ASSIST_BIAS : base
  })
  const primaryIdx = weightedIndex(rng, weights)
  if (rng.chance(0.85)) {
    assists.push(mates[primaryIdx])
    if (rng.chance(0.6) && mates.length > 1) {
      let secIdx = weightedIndex(rng, weights)
      if (secIdx === primaryIdx) secIdx = (secIdx + 1) % mates.length
      assists.push(mates[secIdx])
    }
  }
  return assists
}

/** Resolve one shift for the attacking team against the defending team. */
function simShift(
  ctx: Ctx,
  attacking: TeamSim,
  defending: TeamSim,
  atk: OnIce,
  def: OnIce,
  period: number,
  t: number,
  attackingPositive: boolean,
  lengthSeconds: number,
  attackingIsHome: boolean,
  threeOnThree = false,
  suddenDeath = false,
  absT = t
): void {
  const { rng } = ctx

  // Strength state from active penalties.
  const situation = attacking.situationVs(defending, absT)
  let strengthMult = 1
  let goalStrength: GoalStrength = 'ev'
  if (situation === 'pp') {
    // PP coaching (attacker's ppEdge) vs the kill (defender's pkEdge, <1 =
    // strong) bend the power-play shot rate. Absent → 1.0.
    strengthMult = PP_SHOT_MULT * (attacking.team.ppEdge ?? 1) * (defending.team.pkEdge ?? 1)
    goalStrength = 'pp'
  } else if (situation === 'pk') {
    strengthMult = PK_SHOT_MULT
    goalStrength = 'sh'
  }

  const offense = avg(atk.skaters, (c) => c.scoring * 0.6 + c.playmaking * 0.4)
  const defense = avg(def.skaters, (c) => c.defensiveZone * 0.6 + c.takeaway * 0.4)

  const lgAvg = ctx.leagueAvg
  // Cap the team-strength shot multiplier: a stacked line in a weak league must
  // not generate runaway shot volume. NHL top lines sit ~1.25, so a 1.4 ceiling
  // is invisible there but tames weak-league outliers.
  const offRaw = Math.min(1.4, offense / lgAvg)
  const offMult = situation === 'pp' ? offRaw ** PP_UNIT_PULL : offRaw
  // 3-on-3 overtime is wide-open: acres of ice, constant odd-man rushes. Chances
  // come faster and from more dangerous spots, which is why so many OTs end well
  // before the shootout. Model that as an open-ice boost on both shot volume and
  // shot quality (only when actually skating 3v3 — regular-season OT).
  const openIceMult = threeOnThree ? THREE_ON_THREE_SHOT_MULT : 1
  // Score effects: the trailing team pushes, the leading team protects the lead,
  // stronger as the clock runs down. Tuned to conserve total shot volume, so only
  // the share tilts toward the chaser (see scoreEffects.ts).
  const scoreMult = scoreEffectMult(attacking.goals - defending.goals, (period - 1 + t / lengthSeconds) / 3)
  const rate =
    BASE_SHOTS_PER_SHIFT * offMult * (lgAvg / Math.max(20 * lgAvg / LEAGUE_AVG, defense)) * strengthMult * openIceMult * scoreMult
  const shots = poisson(rng, rate)

  for (let s = 0; s < shots; s++) {
    const shooter = pickShooter(rng, atk.skaters)
    if (!shooter) continue // nobody on the ice to take it — no shot, no crash
    // (A five-minute overtime is not a whole number of shifts: the last one ends with the period.)
    const tShot = t + rng.float(0, Math.min(SHIFT_SECONDS, lengthSeconds - t))
    const danger = Math.max(
      0,
      Math.min(1, rng.normal(0.45 + (offense - defense) / 200 + (threeOnThree ? 0.12 : 0), 0.2))
    )
    // docs/COUNTERS.md: where the chance came from (rush, cycle, point...),
    // decided by the shooting side's system off a hash (no Rng draw), and the
    // system matchup's multiplier on that kind of chance at even strength.
    const origin = originFromHash(attacking.system, hash01(ctx.seed ?? 0, attackingIsHome ? 1 : 2, attacking.shotSeq++))
    const counterK = goalStrength === 'ev' && !threeOnThree && attacking.counter ? attacking.counter[origin] : 1
    const from = shotPosition(rng, attackingPositive, danger)
    ctx.stream.push({
      t: tShot,
      period,
      type: 'shot',
      shooter: shooter.id,
      from,
      target: { x: attackingPositive ? 1 : -1, y: 0 },
      danger,
      origin
    })
    const shooterStat = stat(ctx, shooter.id)
    shooterStat.shots++

    // Approximate xG: league-average per-shot scaled by danger quality.
    // No Rng draw — purely deterministic from the danger already sampled above.
    const shotXgApprox = LEAGUE_AVG_XG_PER_SHOT * (0.7 + danger * 0.6) * counterK
    shooterStat.xg = (shooterStat.xg ?? 0) + shotXgApprox

    // Expected primary assist (xA): credit the chance CREATED, on every shot, to
    // the most likely setup man on the ice (highest playmaking, ≠ shooter),
    // chosen deterministically (no rng draw → byte-identical stream). Mirrors the
    // full sim; crediting xA only on GOALS collapsed the Data Hub scatter.
    {
      let feeder: Player | null = null
      for (const sk of atk.skaters) {
        if (sk.id === shooter.id) continue
        if (!feeder || sk.composites.playmaking > feeder.composites.playmaking) feeder = sk
      }
      if (feeder) {
        const fStat = stat(ctx, feeder.id)
        fStat.xA = (fStat.xA ?? 0) + shotXgApprox
      }
    }

    const goalie = def.goalie
    const goalieStat = stat(ctx, goalie.id)
    goalieStat.shotsAgainst++
    goalieStat.xgAgainst = (goalieStat.xgAgainst ?? 0) + shotXgApprox

    // Cap the per-shooter finishing multiplier. Relative-to-league finishing lets
    // a weak league's best players score realistically, but uncapped it let a
    // genuine star in a very weak loop convert at a supernatural rate (200-pt
    // junior seasons). NHL stars top out ~1.6, so this ceiling is NHL-neutral.
    const finish = Math.min(1.6, shooter.composites.scoring / lgAvg)
    const goaliePull = (goalie.composites.goaltending - lgAvg) / 220
    // Small coach roster-fit edge on finishing (neutral 1.0 when unset).
    const cf = attacking.team.coachFit === undefined ? 1 : coachFitMultiplier(attacking.team.coachFit)
    // Home-ice edge: last change, familiar boards, no travel, the crowd. The home
    // side finishes a hair better and the road side a hair worse — symmetric, so
    // total scoring is conserved while the home team banks the extra points that
    // give the standings a realistic ~53-54% home win rate. (The full sim already
    // carries a comparable edge emergently; this brings the quick sim in line.)
    const edge = ctx.homeIceEdge ?? HOME_ICE_EDGE
    const homeIce = attackingIsHome ? 1 + edge : 1 - edge
    // defending.goalieNight (mean 1.0) is the goalie's night — a hot one turns
    // more aside, an off night lets more through.
    const pGoal = Math.max(
      0.01,
      Math.min(0.6, BASE_SHOT_CONVERSION * (0.4 + danger * 1.3) * finish * (1 - goaliePull) * cf * homeIce * defending.goalieNight * (ctx.scoringMult ?? 1) * counterK * attacking.parity)
    )

    if (rng.chance(pGoal)) {
      attacking.goals++
      goalieStat.goalsAgainst++
      ctx.net.push({ at: period * 10000 + tShot, home: attackingIsHome, homeNet: attackingIsHome ? atk.goalie.id : goalie.id, awayNet: attackingIsHome ? goalie.id : atk.goalie.id })
      if (!suddenDeath) maybeHook(ctx, defending, attacking, !attackingIsHome, goalie.id, period, tShot)
      const assists = pickAssists(rng, atk.skaters, shooter)
      stat(ctx, shooter.id).goals++
      for (const a of assists) stat(ctx, a.id).assists++
      // Plus/minus: on-ice skaters get ±1 on EV/SH goals (NHL rule excludes PP).
      if (goalStrength !== 'pp') {
        for (const sk of atk.skaters) stat(ctx, sk.id).plusMinus += 1
        for (const sk of def.skaters) stat(ctx, sk.id).plusMinus -= 1
      }
      ctx.stream.push({
        t: tShot,
        period,
        type: 'goal',
        scorer: shooter.id,
        assists: assists.map((a) => a.id),
        strength: goalStrength,
        pos: from
      })
      // A power-play goal ends the penalty being killed.
      if (goalStrength === 'pp') {
        defending.clearEarliestPenalty(absT)
        // (a second one in the same shift is a power-play goal only if they are still a man short)
        if (attacking.situationVs(defending, absT) !== 'pp') goalStrength = 'ev'
      }
      // Sudden death: that was the last play of the game. No second goal, no penalty after it.
      if (suddenDeath) return
    } else {
      goalieStat.saves++
      ctx.stream.push({
        t: tShot,
        period,
        type: 'save',
        goalie: goalie.id,
        rebound: rng.chance(0.25),
        pos: from
      })
    }
  }

  // Penalties: drawn against the attacking unit by their collective recklessness,
  // with more trips to the box on a rivalry night.
  // A GM-set role tilts the unit's trips to the box (an enforcer line takes
  // more); default players read 1, so this is exactly the old rate for them.
  const proneness = (avg(atk.skaters, (c) => c.penaltyProne) / LEAGUE_AVG) * unitPen(atk.skaters) * teamFouls(attacking.team.tactics.aggressiveness)
  if (rng.chance(PENALTY_CHANCE_PER_SHIFT * proneness * (1 + (ctx.intensity ?? 0) * 0.3) * (ctx.whistleMult ?? 1))) {
    const offender = atk.skaters.length > 0
      ? atk.skaters[weightedIndex(rng, atk.skaters.map((p) => (1 + p.composites.penaltyProne) * roleShape(p).pen))]
      : undefined
    // Nobody on the ice to take the penalty. Thin world/junior rosters hit this
    // routinely, and it was the last unguarded `.id` read in the shift loop.
    if (!offender) return
    // (called as this shift ends: the men short are short for the next three whole shifts. Counted from the shift's start, the third one
    // fell on the very second he was let out, and a two-minute minor cost 80 seconds)
    const called = absT + SHIFT_SECONDS
    const from = penaltyStart(attacking.penalties, called)
    attacking.penalties.push({ from, expiresAt: from + PENALTY_SECONDS })
    stat(ctx, offender.id).penaltyMinutes += 2
    ctx.stream.push({
      t: Math.min(t + SHIFT_SECONDS, lengthSeconds - 1),
      period,
      type: 'penalty',
      player: offender.id,
      infraction: 'minor',
      minutes: 2,
      ...(from > called ? { waitS: from - called } : {})
    })
  }
}

/** Gloves off: one combatant per side (the penalty-prone answer the bell),
 *  five PIM each, and both sit five minutes of game time — their lines skate
 *  short. Coincidental majors, so the strength state is untouched. Combatants
 *  come from the hash-derived fight rng, never the game's main stream. */
function startFight(ctx: Ctx, home: TeamSim, away: TeamSim, period: number, t: number, absT: number, fRng: Rng): void {
  const pickFighter = (team: TeamSim): Player | null => {
    const out = new Set(team.sidelined.map((f) => f.id))
    const ids = [...team.team.lines.forwards.flat(), ...team.team.lines.defensePairs.flat()]
      .filter((id) => !out.has(id as string))
    if (ids.length === 0) return null
    const ps = ids.map(team.resolve)
    return ps[weightedIndex(fRng, ps.map((p) => (1 + p.composites.penaltyProne) * roleShape(p).fight))]
  }
  const h = pickFighter(home)
  const a = pickFighter(away)
  if (!h || !a) return
  for (const [team, p] of [[home, h], [away, a]] as const) {
    team.sidelined.push({ id: p.id as string, until: absT + FIGHT_MAJOR_SECONDS })
    stat(ctx, p.id).penaltyMinutes += 5
    ctx.stream.push({ t, period, type: 'penalty', player: p.id, infraction: 'fighting', minutes: 5 })
  }
}

/** A skater goes down mid-game and won't return: sidelined for the remainder
 *  (his line skates short) and flagged `leftGame` so the career layer turns the
 *  departure into a real injury. Fragile (low-balance) players go down more.
 *  Victim comes from the hash-derived rng, never the game's main stream. */
function sidelineInjured(ctx: Ctx, team: TeamSim, iRng: Rng): void {
  const out = new Set(team.sidelined.map((f) => f.id))
  const ids = [...team.team.lines.forwards.flat(), ...team.team.lines.defensePairs.flat()]
    .filter((id) => !out.has(id as string))
  if (ids.length === 0) return
  const ps = ids.map(team.resolve)
  const victim = ps[weightedIndex(iRng, ps.map((p) => fragilityWeight(p.ratings.physical.balance)))]
  team.sidelined.push({ id: victim.id as string, until: Number.MAX_SAFE_INTEGER })
  stat(ctx, victim.id).leftGame = true
}

function creditToi(ctx: Ctx, onIce: OnIce, seconds: number, situation: 'ev' | 'pp' | 'pk' = 'ev'): void {
  for (const p of onIce.skaters) {
    const s = stat(ctx, p.id)
    s.toi += seconds
    // #175: literal special-teams ice time — the unit that's actually deployed.
    if (situation === 'pp') s.ppToi = (s.ppToi ?? 0) + seconds
    else if (situation === 'pk') s.pkToi = (s.pkToi ?? 0) + seconds
  }
  stat(ctx, onIce.goalie.id).toi += seconds
}

function faceoff(ctx: Ctx, hOn: OnIce, aOn: OnIce, period: number): void {
  // A faceoff needs a centre on each side. With nobody to send out (thin
  // world/junior rosters) the seedless reduce below throws, so skip the draw
  // rather than crash the game. Full benches are untouched.
  if (hOn.skaters.length === 0 || aOn.skaters.length === 0) return
  // (a centre, else a forward; a defenceman only when nobody else is out there)
  const rank = (p: Player): number => (p.position === 'C' ? 2 : p.position === 'D' ? 0 : 1)
  const taker = (men: Player[]): Player =>
    men.reduce((best, p) => (rank(p) !== rank(best) ? rank(p) > rank(best) : p.composites.faceoffWin > best.composites.faceoffWin) ? p : best)
  const hC = taker(hOn.skaters)
  const aC = taker(aOn.skaters)
  const total = hC.composites.faceoffWin + aC.composites.faceoffWin || 1
  const winner = ctx.rng.chance(hC.composites.faceoffWin / total) ? hC : aC
  ctx.stream.push({
    t: 0,
    period,
    type: 'faceoff',
    zone: 'neutral',
    winner: winner.id,
    pos: { x: 0, y: 0 }
  })
}

function simPeriod(
  ctx: Ctx,
  home: TeamSim,
  away: TeamSim,
  period: number,
  lengthSeconds: number,
  suddenDeath: boolean,
  threeOnThree = false
): boolean {
  /** Absolute game seconds for period-time `pt` (fight clocks span periods). */
  const absOf = (pt: number): number =>
    period <= REGULATION_PERIODS
      ? (period - 1) * PERIOD_SECONDS + pt
      : REGULATION_PERIODS * PERIOD_SECONDS + (period - REGULATION_PERIODS - 1) * lengthSeconds + pt

  const hOn = home.pickOnIce(ctx.rng, 'ev', absOf(0))
  const aOn = away.pickOnIce(ctx.rng, 'ev', absOf(0))
  faceoff(ctx, hOn, aOn, period)

  // Teams skate the same direction conventions; home attacks +x on odd periods.
  const homeAttacksPositive = period % 2 === 1

  for (let t = 0; t < lengthSeconds; t += SHIFT_SECONDS) {
    // #175: deploy the unit that fits the strength state, so PP1 takes the
    // power-play shifts (and thus the power-play goals), PK1 the kills.
    // (on the game's clock, not the period's: a penalty late in a period lasted the whole of the next one)
    const absT = absOf(t)
    const homeSit = home.situationVs(away, absT)
    const awaySit = away.situationVs(home, absT)
    // Tonight's fight, if due: gloves off between whistles at even strength.
    const fp = ctx.fights
    if (fp && fp.next < fp.times.length && fp.times[fp.next] <= absT && homeSit === 'ev' && awaySit === 'ev') {
      fp.next++
      startFight(ctx, home, away, period, t, absT, fp.rng)
    }
    // Tonight's injury, if due: a player goes down and is done for the night.
    const ij = ctx.injury
    if (ij && !ij.done && ij.plan.atSecond <= absT) {
      ij.done = true
      sidelineInjured(ctx, ij.plan.homeSide ? home : away, ij.rng)
    }
    // Home last change: a matching home bench sees the away unit FIRST and can
    // answer their top line with its checking line. Gated on the tactic (false
    // by default), so non-matching games draw the rng in the original order and
    // replay byte-for-byte.
    // Shortening the bench: the score + clock tilt each side's rotation.
    const progress = (period - 1 + t / lengthSeconds) / 3
    const homeTilt = benchTilt(home.goals - away.goals, progress)
    const awayTilt = benchTilt(away.goals - home.goals, progress)
    let homeUnit: OnIce
    let awayUnit: OnIce
    if (home.team.tactics.lineMatching === true && homeSit === 'ev' && awaySit === 'ev') {
      awayUnit = away.pickOnIce(ctx.rng, awaySit, absT, awayTilt)
      homeUnit = home.pickMatched(ctx.rng, away, awayUnit, absT, homeTilt)
    } else {
      homeUnit = home.pickOnIce(ctx.rng, homeSit, absT, homeTilt)
      awayUnit = away.pickOnIce(ctx.rng, awaySit, absT, awayTilt)
    }
    creditToi(ctx, homeUnit, SHIFT_SECONDS, homeSit)
    creditToi(ctx, awayUnit, SHIFT_SECONDS, awaySit)
    home.legs.skated(homeUnit.skaters.map((p) => p.id as string), SHIFT_SECONDS)
    away.legs.skated(awayUnit.skaters.map((p) => p.id as string), SHIFT_SECONDS)

    const beforeH = home.goals
    const beforeA = away.goals
    simShift(ctx, home, away, homeUnit, awayUnit, period, t, homeAttacksPositive, lengthSeconds, true, threeOnThree, suddenDeath, absT)
    // Sudden death ends on the FIRST goal — check between the two teams' shifts
    // so a single step can never let both score and leave the game tied.
    if (suddenDeath && home.goals > beforeH) return true
    simShift(ctx, away, home, awayUnit, homeUnit, period, t, !homeAttacksPositive, lengthSeconds, false, threeOnThree, suddenDeath, absT)
    if (suddenDeath && away.goals > beforeA) return true
  }
  ctx.stream.push({ t: lengthSeconds, period, type: 'periodEnd' })
  return false
}

/** Seconds from a goal to the next one at the least: the celebration, the faceoff at centre and a rush the other way.
 *  Real games: 1 pair in 199 came within 10 seconds, 5 within 20. */
const GOAL_GAP_MIN = 9
const GOAL_GAP_SPREAD = 14

/**
 * Put a finished period on one clock. The shifts are played one team at a time and each shot draws its own second, so
 * goals could land a second or two apart and out of order ("three goals in 7 seconds"). Here every goal keeps the
 * order it was scored in by the clock, a faceoff's worth of time comes between two of them, and the period's events
 * read in time order. Times only: no Rng draw, no stat, no score.
 */
function setClock(ctx: Ctx, from: number, lengthSeconds: number): void {
  const evs = ctx.stream.slice(from)
  type Timed = { goal: { t: number }; shot?: { t: number }; t: number; i: number }
  const goals: Timed[] = []
  evs.forEach((e, i) => {
    if (e.type !== 'goal') return
    const before = evs[i - 1]
    goals.push({ goal: e, ...(before?.type === 'shot' && before.t === e.t ? { shot: before } : {}), t: e.t, i })
  })
  // (A tie on the clock keeps the order they were written in: the late empty-net goal is written last.)
  goals.sort((a, b) => a.t - b.t || a.i - b.i)
  const gap = (k: number): number => GOAL_GAP_MIN + GOAL_GAP_SPREAD * hash01(ctx.seed ?? 0, 7, from + k)
  for (let k = 1; k < goals.length; k++) goals[k]!.t = Math.max(goals[k]!.t, goals[k - 1]!.t + gap(k))
  // Too many for the time left: the earlier ones move up.
  let cap = lengthSeconds - 1
  for (let k = goals.length - 1; k >= 0; k--) {
    if (goals[k]!.t <= cap) break
    goals[k]!.t = cap
    cap -= gap(k)
  }
  for (const g of goals) {
    g.goal.t = g.t
    if (g.shot) g.shot.t = g.t
  }
  evs.sort((a, b) => a.t - b.t)
  for (let i = 0; i < evs.length; i++) ctx.stream[from + i] = evs[i]!
}

function shootout(ctx: Ctx, home: TeamSim, away: TeamSim): void {
  // Best-of-3 then sudden death; each team sends its snipers best-first, cycling
  // back once everyone's shot. A specific shooter vs the goalie each attempt.
  const rng = ctx.rng
  const order = (t: TeamSim): Player[] => t.team.shootoutOrder?.length
    ? shooterPlan(t.team, id => t.resolve(id), new Set(t.sidelined.filter(f => f.until === Number.MAX_SAFE_INTEGER).map(f => f.id))).odds
    : shootoutOrder(t.team.lines.forwards.flat().map(t.resolve))
  const homeShooters = order(home)
  const awayShooters = order(away)
  const goaltending = (t: TeamSim): number =>
    t.resolve(t.startingGoalie ?? t.team.lines.goalies[0]).composites.goaltending
  const attempt = (shooters: Player[], round: number, def: TeamSim): boolean => {
    const shooter = shooters[round % Math.max(1, shooters.length)]
    // A club with no skaters dressed (goalies only) has nobody to send: a miss.
    if (!shooter) return false
    return rng.chance(shootoutGoalChance(shootoutSkill(shooter.composites), goaltending(def), ctx.leagueAvg))
  }

  let h = 0
  let a = 0
  let round = 0
  for (; round < 3; round++) {
    if (attempt(homeShooters, round, away)) h++
    if (attempt(awayShooters, round, home)) a++
  }
  for (; h === a && round < 60; round++) {
    const hg = attempt(homeShooters, round, away)
    const ag = attempt(awayShooters, round, home)
    if (hg) h++
    if (ag) a++
  }
  // The shootout winner is credited one goal (NHL convention).
  if (h > a) home.goals++
  else away.goals++
}

export interface QuickSimOptions {
  /** Seed for this single game; derive per-game from the season seed. */
  seed: number
  /**
   * Rule variant (default 'regularSeason'). 'playoff' replaces the 3v3 OT +
   * shootout with repeated 20-minute 5v5 sudden-death periods until a goal.
   */
  rules?: GameRules
  /** Overtime that replaces the rule variant's own (a career's custom rule). Absent = the variant's. */
  overtime?: OvertimeFormat
  /**
   * Average skater rating of THIS game's league, used as the baseline scoring is
   * judged against. Defaults to the global NHL average (50) — pass a weaker
   * league's own average so its stars produce realistic totals relative to their
   * competition (juniors/Europe). NHL and AHL keep the default.
   */
  leagueAvg?: number
  /** Rivalry heat 0..1 — scales the penalty rate for a chippier grudge match.
   *  Absent → 0 (an ordinary game, unchanged). */
  intensity?: number
  /** Heat carried in from earlier meetings, 0..1 (shared/heat.ts fightHeatInput).
   *  Additive: feeds the fight-frequency hook only. Absent → 0, unchanged. */
  heat?: number
  /** Playoffs only: a goalie's spring-long run factor (shared/goalieNight.ts
   *  goalieRunFactor), multiplied into his night. Absent → 1, unchanged. */
  goalieRun?: (goalieId: string) => number
  /** How sure of himself each goalie is tonight (league/goalieConfidence.ts), a multiplier close to 1 on the goals he
   *  gives up. Absent = 1, unchanged. */
  goalieConfidence?: (goalieId: string) => number
  /** How much of the class gap between the two clubs to take off the scoreline, 0..1 (LEAGUE_PARITY for the
   *  big league's season). Shots, ratings and total scoring stay where they were. Absent → 0, unchanged. */
  parity?: number
}

/**
 * The big league's regular season on the quick sim. Chances and finishing each scale with the skaters, so the
 * better club's edge counted about three times over, and over 82 games the clubs finished further apart than real
 * ones do. Real ten full seasons 2014-15 to 2025-26: SD of points 12.6-20.0, mean 15.5. Measured with
 * src/engine/audit/standingsSpread.harness.test.ts. 0 since 2026-12-29 (it was 0.3): watched and simulated games play by one rule; six
 * seasons without it spread 16.4 (13.2 to 18.5), with it 14.9.
 */
export const LEAGUE_PARITY = 0

/** One side's expected share of the scoring over the other's, on the skaters it dresses: the same terms simShift uses. */
function classGap(home: Team, away: Team, resolve: (id: PlayerId) => Player): number {
  const read = (t: Team): { off: number; def: number } => {
    const line = (ids: readonly PlayerId[][], w: readonly number[], pick: (c: CompositeRatings) => number): [number, number] => {
      let s = 0, n = 0
      ids.forEach((l, i) => { if (l.length > 0) { const k = w[i] ?? 0; s += k * avg(l.map(resolve), pick); n += k } })
      return [s, n]
    }
    const both = (pick: (c: CompositeRatings) => number): number => {
      const [f, fn] = line(t.lines.forwards, FWD_LINE_WEIGHTS, pick)
      const [d, dn] = line(t.lines.defensePairs, DEF_PAIR_WEIGHTS, pick)
      return fn > 0 && dn > 0 ? (f / fn) * 0.6 + (d / dn) * 0.4 : LEAGUE_AVG
    }
    return { off: Math.max(1, both((c) => c.scoring * 0.6 + c.playmaking * 0.4)), def: Math.max(1, both((c) => c.defensiveZone * 0.6 + c.takeaway * 0.4)) }
  }
  const h = read(home), a = read(away)
  return ((h.off / a.off) ** 2) * (h.def / a.def)
}

/**
 * The shot behind a late-phase goal: one shot on goal for the scorer and a
 * `shot` event in the stream just before the goal (no rng draw, so the rest of
 * the game's stream is unchanged). `towardX` is the end of the rink he shoots at.
 */
function pushGoalShot(ctx: Ctx, t: number, period: number, shooter: PlayerId, towardX: 1 | -1): void {
  ctx.stream.push({
    t,
    period,
    type: 'shot',
    shooter,
    from: { x: 0.7 * towardX, y: 0 },
    target: { x: towardX, y: 0 },
    danger: 0.9,
  })
  stat(ctx, shooter).shots++
}

/** The empty net is played in steps this long (s), and nobody scores twice inside `EN_GOAL_GAP` (the draw at centre). */
const EN_STEP = 5
const EN_GOAL_GAP = 15

/**
 * The last minutes with a goalie out. The third period's shifts are already played; this walks the clock from the earliest a
 * bench could empty its net, reads the score as it stood at each moment, and while the side behind (by one, two or three) has
 * six men out plays the extra goals that brings: into the empty net, or by the six (shared/goaliePull.ts). A second empty-net
 * goal, and one that ties it with seconds left, both happen.
 */
function simEmptyNetPhase(
  ctx: Ctx,
  home: TeamSim,
  away: TeamSim,
  period: number
): void {
  const { rng } = ctx
  // the goals of this period, latest first, to read the score back from the horn
  const homeIds = new Set<string>(home.team.roster as readonly string[])
  const later: Array<{ t: number; home: boolean }> = []
  for (const e of ctx.stream) if (e.type === 'goal' && e.period === period) later.push({ t: e.t, home: homeIds.has(e.scorer as string) })
  const leadAt = (t: number): number => {
    let d = home.goals - away.goals
    for (const g of later) if (g.t > t) d -= g.home ? 1 : -1
    return d
  }
  const from = PERIOD_SECONDS - Math.max(...[1, 2, 3].flatMap((d) => [goaliePullWindow(d, home.team.tactics.aggressiveness), goaliePullWindow(d, away.team.tactics.aggressiveness)]))
  let quietUntil = 0
  for (let t = from; t < PERIOD_SECONDS - 1; t += EN_STEP) {
    const lead = leadAt(t)
    if (lead === 0) continue
    const trailing = lead < 0 ? home : away
    const leading = lead < 0 ? away : home
    if (PERIOD_SECONDS - t > goaliePullWindow(Math.abs(lead), trailing.team.tactics.aggressiveness)) continue
    const roll = rng.float(0, 1)
    const at = Math.min(PERIOD_SECONDS - 1, t + rng.float(0, EN_STEP))
    if (at < quietUntil) continue
    const step = (EN_STEP / 60) * EMPTY_NET_RATE.outShare
    const pIn = (PERIOD_SECONDS - t <= 60 ? EMPTY_NET_RATE.intoItLastMinute : EMPTY_NET_RATE.intoIt) * step
    const pSix = EMPTY_NET_RATE.sixOnFive * step
    if (roll >= pIn + pSix) continue
    const intoIt = roll < pIn
    const scoring = intoIt ? leading : trailing
    const other = intoIt ? trailing : leading
    const on = scoring.pickOnIce(rng)
    const against = other.pickOnIce(rng)
    const skater = pickShooter(rng, on.skaters)
    if (!skater) return // empty bench: no goal rather than a crash
    const helpers = pickAssists(rng, on.skaters, skater)
    // Once a season somewhere in the league it is the goalie who shot it down the ice (shared/goalieGoal.ts). A draw of its own:
    // the game's dice are untouched.
    const keeper = on.goalie
    const his = GOALIE_GOAL.on && intoIt && goalieDraw(at, keeper.id as string) < GOALIE_GOAL.quickShare * byLeadForIt(Math.abs(lead)) * handsForIt(keeper.ratings.goalie?.puckHandlingG)
    const scorer = his ? keeper : skater
    const assists = his ? [] : helpers
    // home attacks +x in the third
    const side = scoring === home ? 1 : -1
    // A goal is a shot: the scorer is credited the shot on goal and the stream carries it (it used to leave him 1 G on 0 S).
    pushGoalShot(ctx, at, period, scorer.id, side)
    scoring.goals++
    ctx.net.push({ at: period * 10000 + at, home: scoring === home, homeNet: scoring === home ? on.goalie.id : against.goalie.id, awayNet: scoring === home ? against.goalie.id : on.goalie.id })
    stat(ctx, scorer.id).goals++
    for (const a of assists) stat(ctx, a.id).assists++
    for (const sk of on.skaters) stat(ctx, sk.id).plusMinus += 1
    for (const sk of against.skaters) stat(ctx, sk.id).plusMinus -= 1
    // (into the empty net: no goalie faces it, so no goalie is charged - it inflated his volume and broke saves+GA=SA)
    if (!intoIt) {
      stat(ctx, against.goalie.id).shotsAgainst++
      stat(ctx, against.goalie.id).goalsAgainst++
    }
    ctx.stream.push({
      t: at,
      period,
      type: 'goal',
      scorer: scorer.id,
      assists: assists.map((a) => a.id),
      strength: intoIt ? 'en' : 'ev',
      pos: { x: 0.9 * side, y: 0 }
    })
    later.push({ t: at, home: scoring === home })
    quietUntil = at + EN_GOAL_GAP
  }
}

/** Real NHL per-team-per-game physical-play volume (calibration targets). The
 *  quick sim doesn't track these tick-by-tick like the full sim, so it hands out
 *  a game's worth at the end, weighted by the relevant attribute. */
const PHYS_PER_GAME = { hits: 22.8, blockedShots: 17.5, takeaways: 6.1, giveaways: 7.8 }

/** Largest-remainder apportionment: hand out `total` whole units across weighted
 *  buckets so the parts sum to exactly `total`. Deterministic (no RNG). */
function distributeCount(weights: number[], total: number): number[] {
  if (total <= 0 || weights.length === 0) return weights.map(() => 0)
  const sum = weights.reduce((a, b) => a + b, 0) || 1
  const raw = weights.map((w) => (w / sum) * total)
  const base = raw.map((r) => Math.floor(r))
  const left = total - base.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => ({ i, frac: r - Math.floor(r) })).sort((a, b) => b.frac - a.frac)
  for (let k = 0; k < left && k < order.length; k++) base[order[k]!.i]++
  return base
}

/**
 * Hand each team a realistic game's worth of hits / blocks / takeaways /
 * giveaways, split across the skaters who played and weighted by the matching
 * composite (checkers hit, D block, disruptors take pucks away, puck-movers
 * cough it up). Without this the whole background league reads 0 in these
 * columns. Runs AFTER the game is decided, so it never affects the result.
 */
function distributePhysicalStats(
  sim: TeamSim,
  resolve: (id: PlayerId) => Player,
  stats: Map<PlayerId, GamePlayerStat>,
  rng: Rng,
  hitsMult = 1,
): void {
  const skaters = sim.team.roster
    .map((id) => ({ id, p: resolve(id) }))
    .filter(({ id, p }) => p.position !== 'G' && (stats.get(id)?.toi ?? 0) > 0)
  if (skaters.length === 0) return
  const vary = (target: number): number => Math.max(0, Math.round(target * rng.float(0.72, 1.28)))
  const apply = (
    total: number,
    weight: (c: CompositeRatings) => number,
    add: (s: GamePlayerStat, n: number) => void,
    tilt?: (p: Player) => number,
  ): void => {
    const counts = distributeCount(skaters.map(({ p }) => Math.max(0.2, weight(p.composites)) * (tilt ? tilt(p) : 1)), total)
    skaters.forEach(({ id }, i) => { const s = stats.get(id); if (s) add(s, counts[i]!) })
  }
  apply(vary(PHYS_PER_GAME.hits * hitsMult), (c) => c.hitting, (s, n) => { s.hits += n }, (p) => roleShape(p).hit)
  apply(vary(PHYS_PER_GAME.blockedShots), (c) => c.blocking, (s, n) => { s.blockedShots += n }, (p) => roleShape(p).block)
  apply(vary(PHYS_PER_GAME.takeaways), (c) => c.takeaway, (s, n) => { s.takeaways += n })
  apply(vary(PHYS_PER_GAME.giveaways), (c) => c.playmaking, (s, n) => { s.giveaways += n })
}

/**
 * Pick the goalie starting this game — a real tandem, not the #1 every night.
 * The backup gets a realistic share (~a third for a 1a/1b, tapering toward ~1
 * in 8 behind a workhorse starter), scaled by the goaltending gap. A gassed
 * starter also gets rested: the more fatigue he's carrying, the likelier the
 * backup draws in — modelling load management and the back half of a
 * back-to-back, where coaches almost always turn to the No. 2. In the playoffs
 * the starter rides (backups only appear on a blowout hook, which the sim
 * doesn't model here), so no rotation. Deterministic via its own RNG (one draw
 * regardless of the threshold) so it never perturbs the shot-by-shot stream.
 */
export function chooseStartingGoalie(
  team: Team,
  resolve: (id: PlayerId) => Player,
  leagueAvg: number,
  rng: Rng,
  rules: GameRules,
): PlayerId {
  const gs = team.lines.goalies
  if (gs.length < 2 || (gs[0] as string) === (gs[1] as string)) return gs[0]
  if (isPlayoffRules(rules) || team.starterSet) return gs[0]
  const starter = resolve(gs[0])
  const backup = resolve(gs[1])
  const relGap = (starter.composites.goaltending - backup.composites.goaltending) / Math.max(1, leagueAvg)
  let backupShare = Math.max(0.12, Math.min(0.40, 0.34 - relGap * 1.5))
  // Load management: goalie fatigue tops out around 20 in practice (rest recovers
  // it fast), so a starter carrying ~6+ has been worked recently — a back-to-back
  // or a dense week. The more he's carrying, the likelier the backup draws in, so
  // a worn No. 1 gets a breather instead of being run into the ground.
  const fatigueBoost = Math.max(0, Math.min(1, (starter.fatigue - 6) / 14)) // 0 at ≤6 … 1 at 20
  backupShare = Math.min(0.85, backupShare + fatigueBoost * 0.6)
  // Ride the hot hand: a backup who's been stealing games while the starter
  // leaks earns extra looks, and a red-hot No. 1 rides even harder. Form is
  // −5..+5 and moves off save% (see formDeltaFromGame), so this keys off who's
  // actually playing well — the classic "backup takes the net and won't give it
  // back" run, or a slumping starter sitting until he finds it.
  const formEdge = Math.max(-8, Math.min(8, backup.form - starter.form)) // >0 = backup hotter
  backupShare = Math.max(0.05, Math.min(0.9, backupShare + formEdge * 0.035))
  return rng.chance(backupShare) ? gs[1] : gs[0]
}

export function quickSimGame(
  home: Team,
  away: Team,
  resolve: (id: PlayerId) => Player,
  opts: QuickSimOptions
): QuickSimResult {
  const rules = opts.rules ?? 'regularSeason'
  const rng = new Rng(opts.seed)
  const fightTimes = rollFightPlan(opts.seed, opts.intensity ?? 0, opts.heat ?? 0)
  const injuryPlan = rollInGameInjury(opts.seed)
  const ctx: Ctx = {
    // A league on another rating scale (the imported real rosters) is read
    // against its own level; the calibration league and explicit world-league
    // baselines are untouched.
    rng, stream: [], stats: new Map(), net: [], hooks: [], leagueAvg: opts.leagueAvg ?? gameLevelAvg(home, away, resolve, LEAGUE_AVG),
    scoringMult: isPlayoffRules(rules) ? QUICK_PLAYOFF_SCORING_MULT : 1,
    ...(opts.intensity !== undefined ? { intensity: opts.intensity } : {}),
    ...(isPlayoffRules(rules) ? { whistleMult: PLAYOFF_WHISTLE_MULT, homeIceEdge: PLAYOFF_HOME_ICE_EDGE } : {}),
    ...(fightTimes.length > 0 ? { fights: { times: fightTimes, next: 0, rng: fightRngFor(opts.seed) } } : {}),
    ...(injuryPlan ? { injury: { plan: injuryPlan, rng: inGameInjuryRngFor(opts.seed), done: false } } : {}),
  }
  const homeSim = new TeamSim(home, resolve)
  const awaySim = new TeamSim(away, resolve)
  ctx.seed = opts.seed
  ctx.playoffs = isPlayoffRules(rules)
  // docs/COUNTERS.md: the two systems against each other, once at puck drop.
  const edges = matchupEdges(home, away, resolve)
  homeSim.system = edges.homeSystem
  if (opts.parity) {
    // Half off the better side, half onto the other, so the two together score what they did.
    const k = Math.pow(classGap(home, away, resolve), -opts.parity / 2)
    homeSim.parity = k
    awaySim.parity = 1 / k
  }
  awaySim.system = edges.awaySystem
  homeSim.counter = isNeutral(edges.home) ? null : edges.home
  awaySim.counter = isNeutral(edges.away) ? null : edges.away
  // Goalie rotation on a SEPARATE deterministic RNG so the game's shot stream is
  // unchanged — only which netminder is behind it rotates game to game.
  const gRng = new Rng((opts.seed ^ 0x60a11e5) >>> 0)
  homeSim.startingGoalie = chooseStartingGoalie(home, resolve, ctx.leagueAvg, gRng, rules)
  awaySim.startingGoalie = chooseStartingGoalie(away, resolve, ctx.leagueAvg, gRng, rules)
  // The starter's night (hot goalie / off night), mean 1.0 so season scoring is
  // unchanged — stable hash, so the shot stream is untouched.
  // Times how sure of himself he is tonight (league/goalieConfidence.ts), and in
  // the playoffs the spring's hot goalie (docs/PLAYOFFS.md): one factor for his whole run.
  const nightOf = (id: PlayerId): number => goalieNightFactor(opts.seed, id as string)
    * (opts.goalieConfidence ? opts.goalieConfidence(id as string) : 1)
    * (rules === 'playoff' && opts.goalieRun ? opts.goalieRun(id as string) : 1)
  for (const s of [homeSim, awaySim]) {
    s.nightOf = nightOf
    s.goalieNight = nightOf(s.startingGoalie as PlayerId)
  }

  for (let period = 1; period <= REGULATION_PERIODS; period++) {
    const from = ctx.stream.length
    simPeriod(ctx, homeSim, awaySim, period, PERIOD_SECONDS, false)
    // Pulling the goalie for a 6th attacker only happens in the dying minutes of
    // the THIRD — a team down one doesn't empty its net at the first or second
    // intermission. So the empty-net phase runs after the final regulation
    // period only.
    if (period === REGULATION_PERIODS) {
      simEmptyNetPhase(ctx, homeSim, awaySim, period)
    }
    setClock(ctx, from, PERIOD_SECONDS)
  }

  let decidedBy: QuickSimResult['decidedBy'] = 'regulation'

  if (homeSim.goals === awaySim.goals) {
    const overtime = opts.overtime ?? overtimeFormat(rules)
    if (!overtime.shootout) {
      // Repeated 20-minute sudden-death periods until somebody scores.
      decidedBy = 'overtime'
      let period = REGULATION_PERIODS + 1
      for (;;) {
        const otEnded = simPeriod(ctx, homeSim, awaySim, period, overtime.seconds, true, overtime.skaters === 3)
        if (otEnded) break
        // If somehow no goal (period ran to full length in sudden-death) — try
        // another; in practice the random process almost always ends it, but
        // the loop prevents an infinite game when RNG is adversarial in tests.
        period++
      }
    } else {
      // One period of 3-on-3 (open-ice scoring; 5 minutes, 10 in an IIHF knockout game), then shootout.
      const otEnded = simPeriod(ctx, homeSim, awaySim, REGULATION_PERIODS + 1, overtime.seconds, true, true)
      if (otEnded) {
        decidedBy = 'overtime'
      } else {
        ctx.stream.push({ t: overtime.seconds, period: REGULATION_PERIODS + 1, type: 'periodEnd' })
        shootout(ctx, homeSim, awaySim)
        decidedBy = 'shootout'
      }
    }
  }

  const finalPeriod =
    decidedBy === 'overtime'
      ? // Find the last periodEnd to get the actual OT period number.
        Math.max(
          REGULATION_PERIODS,
          ...ctx.stream.filter((e) => e.type === 'periodEnd').map((e) => e.period)
        )
      : REGULATION_PERIODS + (decidedBy === 'shootout' ? 1 : 0)

  ctx.stream.push({ t: 0, period: finalPeriod, type: 'gameEnd' })

  // Physical-play box score (hits/blocks/takeaways/giveaways) for both teams.
  // Playoff hockey hits harder: every shift is finished (docs/PLAYOFFS.md).
  const hitsMult = isPlayoffRules(rules) ? PLAYOFF_HITS_MULT : 1
  distributePhysicalStats(homeSim, resolve, ctx.stats, ctx.rng, hitsMult)
  distributePhysicalStats(awaySim, resolve, ctx.stats, ctx.rng, hitsMult)

  return {
    homeTeamId: home.id,
    awayTeamId: away.id,
    homeGoals: homeSim.goals,
    awayGoals: awaySim.goals,
    decidedBy,
    stream: ctx.stream,
    playerStats: ctx.stats,
    decision: decisionOf(ctx.net, homeSim.goals, awaySim.goals, { homeNet: homeSim.relief ?? homeSim.startingGoalie!, awayNet: awaySim.relief ?? awaySim.startingGoalie! }),
    ...(ctx.hooks.length ? { hooks: ctx.hooks } : {})
  }
}
