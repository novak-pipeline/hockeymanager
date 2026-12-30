/**
 * Shared types, constants, and small math helpers for the full-fidelity engine.
 *
 * The rink is the normalized unit square (x ∈ [-1,1] goal-to-goal, y ∈ [-1,1]
 * boards-to-boards) but all SPEEDS and DISTANCES are reasoned about in real
 * feet (200ft × 85ft), so skating, passing, and shooting move at NHL speeds and
 * the per-tick displacement invariant is meaningful.
 */
import type { GameEvent, Player, PlayerId, XY } from '@domain'
import type { Rng } from '@engine/shared/rng'
import type { GamePlayerStat, GoalieHook } from '@engine/shared/outcome'
import type { NetLog } from '@engine/shared/goalieHook'

/** Seconds of game time per emitted frame (4 fps — smooth at 1×–8× playback). */
export const FRAME_DT = 0.25

/** Normalized-to-feet scale per axis (NHL sheet is 200ft × 85ft, origin center). */
export const X_FT = 100
export const Y_FT = 42.5

export const LEAGUE_AVG = 50

/** Offensive blue line as puck advancement (puck.x × attackSign). */
export const O_BLUE = 0.25

export interface Vel {
  x: number
  y: number
}

/** A skater on the ice: resolved player, normalized position, velocity (ft/s). */
export interface RSkater {
  player: Player
  pos: XY
  vel: Vel
}

/**
 * The on-ice unit. `slots` maps each skater index to its formation role
 * [0 LW, 1 C, 2 RW, 3 LD, 4 RD] so a 3-, 4- or 6-man unit still holds a
 * sensible shape (PK box, OT triangle, 6th skater crashing the slot).
 */
export interface Unit {
  skaters: RSkater[]
  slots: number[]
  goalie: RSkater
}

/**
 * Possession phases — the state machine a possession walks through, which
 * drives both team shapes and what the carrier tries to do with the puck:
 * dig it out and break out → carry/regroup through neutral ice → enter the
 * zone (carry / pass / dump) → cycle and generate a shot. `rush` overrides the
 * geometric phase after a live turnover (counterattack with defenders beat).
 */
export type Phase = 'breakout' | 'neutral' | 'entry' | 'rush' | 'cycle'

/** Why a shot was generated — recorded for tests/telemetry, never emitted. */
export type ShotKind = 'point' | 'cycle' | 'onetimer' | 'rush' | 'wrap' | 'rebound'

/**
 * The DIRECTOR's vocabulary: every stretch of play is a "beat" — a sampled,
 * semi-Markov unit of hockey (a breakout, a zone entry, a cycle, a whistle).
 * The choreographer then renders each beat as an authored playbook template.
 */
export type BeatKind =
  | 'breakout'
  | 'regroup'
  | 'entryCarry'
  | 'entryDump'
  | 'entryFailedOffside'
  | 'cyclePossession'
  | 'pointShot'
  | 'seamOneTimer'
  | 'rushShot'
  | 'wraparound'
  | 'reboundScramble'
  | 'turnoverCounter'
  | 'dzClear'
  | 'icingWhistle'
  | 'offsideWhistle'
  | 'goalieFreeze'
  | 'penaltyWhistle'
  | 'lineChange'
  | 'faceoff'

export const BEAT_KINDS: readonly BeatKind[] = [
  'breakout',
  'regroup',
  'entryCarry',
  'entryDump',
  'entryFailedOffside',
  'cyclePossession',
  'pointShot',
  'seamOneTimer',
  'rushShot',
  'wraparound',
  'reboundScramble',
  'turnoverCounter',
  'dzClear',
  'icingWhistle',
  'offsideWhistle',
  'goalieFreeze',
  'penaltyWhistle',
  'lineChange',
  'faceoff'
]

/** Whistle counts by cause — the rhythm a watched game is paced by. */
export interface StoppageCounts {
  offside: number
  icing: number
  goalieFreeze: number
  penalty: number
  goal: number
  other: number
}

/** Optional test/diagnostic sink — populated when passed in FullSimOptions. */
export interface FullSimTelemetry {
  shots: { kind: ShotKind; danger: number; oddMan: boolean }[]
  icings: number
  entries: { carry: number; dump: number; pass: number }
  /** Ticks where a carrier was clean past every defender. */
  breakawayTicks: number
  /** Passes attempted DURING a breakaway — stays zero (nobody dishes backwards on a breakaway). */
  breakawayPasses: number
  /** How many times the director sampled each beat (additive across games). */
  beats: Record<BeatKind, number>
  /** Stoppage counts by cause (additive across games). */
  stoppages: StoppageCounts
  /**
   * Flow texture while play is LIVE with a settled carrier (additive across
   * games): mean carrier speed = carrierSpeedSumFt / liveTicks; swarm share =
   * swarmTicks / liveTicks (ticks with 3+ defenders within 12 ft of the puck).
   */
  flow: { liveTicks: number; carrierSpeedSumFt: number; swarmTicks: number }
  /**
   * Pass DIRECTION texture (additive across games). "Back" = the pass travels
   * toward the passer's own net (see isBackwardPass). oz* = thrown from the
   * offensive half (past the red line); rush* = thrown during a rush / entry /
   * counter beat; underPressure counts back passes thrown with a defender in
   * stick reach (the only justified back pass in the offensive half).
   */
  passes: {
    total: number
    back: number
    ozTotal: number
    ozBack: number
    ozBackPressured: number
    rushTotal: number
    rushBack: number
  }
  /** Breakaway EPISODES and how each one ended (additive across games). */
  breakaways: { started: number; shot: number; forwardPass: number; backPass: number; lost: number }
}

export function emptyTelemetry(): FullSimTelemetry {
  const beats = {} as Record<BeatKind, number>
  for (const k of BEAT_KINDS) beats[k] = 0
  return {
    shots: [],
    icings: 0,
    entries: { carry: 0, dump: 0, pass: 0 },
    breakawayTicks: 0,
    breakawayPasses: 0,
    beats,
    stoppages: { offside: 0, icing: 0, goalieFreeze: 0, penalty: 0, goal: 0, other: 0 },
    flow: { liveTicks: 0, carrierSpeedSumFt: 0, swarmTicks: 0 },
    passes: { total: 0, back: 0, ozTotal: 0, ozBack: 0, ozBackPressured: 0, rushTotal: 0, rushBack: 0 },
    breakaways: { started: 0, shot: 0, forwardPass: 0, backPass: 0, lost: 0 }
  }
}

export interface Ctx {
  rng: Rng
  stream: GameEvent[]
  stats: Map<PlayerId, GamePlayerStat>
  telemetry: FullSimTelemetry | null
  /** Per-shot goal-probability multiplier for the game context (e.g. playoff
   *  tightening). Absent → 1.0 (regular season, unchanged). */
  scoringMult?: number
  /** Re-creations only (highlights/reenact.ts): this man's finish is multiplied by `k`, everybody else's by `rest`, on top of scoringMult. */
  loadedMan?: { id: string; k: number; rest: number }
  /** Rivalry heat, 0 (ordinary game) → 1 (grudge match): scales the hit and
   *  penalty rates so a rivalry night is visibly chippier. Absent → 0. */
  intensity?: number
  /** Heat the two clubs carry in from earlier meetings, 0..1 (shared/heat.ts;
   *  league/heatLedger.ts). Additive. It already feeds the fight plan; an
   *  engine may read it for post-whistle scrums and finishing checks. Absent → 0. */
  heat?: number
  /** Tonight's fight plan (times + combatant rng), hash-derived per game so the
   *  main rng stream is untouched. Absent → no fights. */
  fights?: { times: number[]; next: number; rng: Rng }
  /** Tonight's in-game injury, if the hash roll produced one. `done` once the
   *  victim has gone down. */
  injury?: { plan: { atSecond: number; homeSide: boolean }; rng: Rng; done: boolean }
  /** The rating level tonight's outcomes are read against: LEAGUE_AVG shifted
   *  by how far the two dressed rosters sit from the calibration league, so an
   *  imported NHL league (ratings ~9 points higher across the board) doesn't
   *  shoot and score more just for its rating scale. Absent → LEAGUE_AVG. */
  levelAvg?: number
  /** Who was in net at each goal, and who was taken out (shared/goalieHook.ts). */
  net: NetLog[]
  hooks: GoalieHook[]
  seed?: number
  playoffs?: boolean
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function lerp(a: number, b: number, f: number): number {
  return a + (b - a) * f
}

/**
 * A pass is BACKWARD when it travels toward the passer's own net by more than a
 * few feet AND the backward component dominates (the pass angle is more than
 * ~110° off the attack direction). Lateral passes that drift back a stride are
 * "across", not back. `a` = the passing team's attack sign.
 */
export function isBackwardPass(from: XY, to: XY, a: number): boolean {
  const dxFt = (to.x - from.x) * X_FT * a
  const dyFt = Math.abs(to.y - from.y) * Y_FT
  return dxFt < -6 && -dxFt > dyFt * 0.36
}

/** Real-feet distance between two normalized rink points. */
export function distFt(a: XY, b: XY): number {
  return Math.hypot((a.x - b.x) * X_FT, (a.y - b.y) * Y_FT)
}

/** Index of the skater nearest (in feet) to a normalized point, -1 if empty. */
export function nearestIdx(skaters: readonly RSkater[], p: XY): number {
  let best = -1
  let bestD = Infinity
  for (let i = 0; i < skaters.length; i++) {
    const d = distFt(skaters[i].pos, p)
    if (d < bestD) {
      bestD = d
      best = i
    }
  }
  return best
}
