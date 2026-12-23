/**
 * DEVELOPMENT PATHS — why two kids with the same ceiling end up in different places
 * (docs/DEVELOPMENT-AUDIT.md, 2026-12-21).
 *
 * Before this, a young player's growth was a smooth march toward his hidden ceiling: a
 * fixed fraction of the gap every year, the same shape for every position, and no year
 * ever worse than the last. The ceiling at 18 ranked the peak at 0.88, nobody under 25
 * ever lost ground, and the peak age barely moved from 26. Real careers are lumpier:
 * kids who arrive at 19 and stop at 22, defencemen and goalies who find it at 26,
 * breakout summers, lost years.
 *
 * Two things here, both one rule for every club in the league:
 *
 * 1. PACE: a hidden, stable trait (years, roughly -1.5 to +2.5) for WHEN a player
 *    develops. An early developer grows fast in his teens and is finished at 24-25; a
 *    late one is raw at 20 and still growing at 27. Defencemen run a little later than
 *    forwards and goalies later again. Pace moves the timing, not the destination.
 *
 *    DRIFT is the other hidden trait: which way his ceiling is heading while he is young,
 *    a point or so a year for a typical kid one SD out. It is why a third-rounder can
 *    keep climbing past what anyone saw at 18, and why some can't-miss kids never get
 *    there. It works through the existing yearly ceiling drift, alongside work ethic,
 *    production and luck.
 *
 * 2. THE DEVELOPMENT YEAR: each summer a young player (by development age) can have a
 *    breakout (growth well above his usual and a higher ceiling) or a stall (a lost
 *    year, and a lower ceiling). The odds lean on the levers the club controls and the
 *    season he had: ice time, how he played against what was expected, the locker room
 *    and mentor/coaching multiplier, morale, a serious injury, and his work ethic.
 *
 * Both are seeded and deterministic: pace is stored on the player the first time it is
 * needed (drawn from the caller's seeded stream, so it differs between careers), and
 * the year is drawn from a per-player stream derived from one draw of the summer's Rng.
 */
import type { Player, Position } from '@domain'
import { Rng as SeededRng, deriveSeed } from '@engine/shared/rng'
import type { Rng } from '@engine/shared/rng'

/** Where a typical player of this position stops growing (season age). */
export const BASE_PEAK_AGE: Readonly<Record<'F' | 'D' | 'G', number>> = { F: 26, D: 26, G: 28 }
/** Mean pace by position, years: defencemen and goalies run later. */
export const PACE_SHIFT: Readonly<Record<'F' | 'D' | 'G', number>> = { F: 0, D: 0.5, G: 0.1 }
/** Spread of pace within a position (years, one SD) and its clamp. */
export const PACE_SD = 1.0
export const PACE_MIN = -1.5
export const PACE_MAX = 2.5

const grp = (pos: Position): 'F' | 'D' | 'G' => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F')

function hash32(s: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15
  return h >>> 0
}

/** Draw a pace for a position from a seeded stream (years). */
export function drawPace(position: Position, rng: Rng): number {
  const z = Math.max(-2.5, Math.min(2.5, rng.gaussian()))
  return Math.round(Math.max(PACE_MIN, Math.min(PACE_MAX, PACE_SHIFT[grp(position)] + PACE_SD * z)) * 10) / 10
}

/**
 * The player's pace, assigned on first need from a stream derived from `seed` and his id
 * (so it never shifts the caller's own stream). Players from an old save get one the
 * first summer or in-season pass that sees them.
 */
export function ensureDevPace(p: Player, seed: number): number {
  if (p.devPace === undefined) p.devPace = drawPace(p.position, new SeededRng(deriveSeed(seed, hash32(p.id as unknown as string), 0x9ace)))
  if (p.devDrift === undefined) p.devDrift = drawDrift(new SeededRng(deriveSeed(seed, hash32(p.id as unknown as string), 0xd21f)))
  return p.devPace
}

/**
 * Share of the old summer growth a player in his window gets, by position. More spread in who
 * develops lifts the top of the league by itself (the best 200 are drawn from a wider field),
 * so the average summer gives a little back. Tuned on the level lab (devLevel.harness.test.ts).
 */
export const GROWTH_F = 0.88
export const GROWTH_D = 0.85
export const GROWTH_G = 1
/** The same for the years past the usual stopping age, when only late developers still grow. */
export const LATE_GROWTH = 0.2
export function growthLevel(position: Position, seasonAge: number): number {
  const g = grp(position)
  return (g === 'G' ? GROWTH_G : g === 'D' ? GROWTH_D : GROWTH_F) * (seasonAge >= BASE_PEAK_AGE[g] ? LATE_GROWTH : 1)
}

/** Clamp on the hidden drift trait (standard deviations). */
export const DRIFT_MAX = 2.5
/** Ceiling points a year one standard deviation of drift moves a teenager (fades with age).
 *  2.0 from 1.0 in the scouting realism pass (docs/SCOUTING-REALISM-DESIGN.md): at 1.0 a kid's
 *  ceiling at 18 still named his peak (rank correlation 0.88 on drafted classes), so a good read of
 *  the ceiling was a near-perfect pick list. */
export const DRIFT_PER_YEAR = 2.0
/** A raised ceiling is chased, a lowered one mostly is not (he stops short anyway), so the
 *  drift leans slightly down to keep the league's talent level where it was. */
export const DRIFT_OFFSET: Readonly<Record<'F' | 'D' | 'G', number>> = { F: 0.45, D: 0.25, G: -0.1 }
export function driftOffsetOf(position: Position): number { return DRIFT_OFFSET[grp(position)] }

/** Draw the hidden drift trait: where his ceiling is heading while he is young (SDs). */
export function drawDrift(rng: Rng): number {
  return Math.round(Math.max(-DRIFT_MAX, Math.min(DRIFT_MAX, rng.gaussian())) * 100) / 100
}

/** Season age at which this player stops growing (fractional). */
export function peakAgeOf(position: Position, pace: number): number {
  return BASE_PEAK_AGE[grp(position)] + pace
}

/**
 * Development age: where he is on a typical player's curve. A late developer of 22
 * with pace +2 is developmentally 20. Used for the youth windows (ceiling drift, the
 * in-season budget, the development year).
 */
export function devAgeOf(seasonAge: number, pace: number): number {
  return seasonAge - pace
}

/**
 * The age the in-season budget reads (inSeasonDevelopment.seasonBudget): his development
 * age while he is young, never past the plateau before 30 (a man's decline runs on the
 * calendar, not on his pace).
 */
export function budgetAgeOf(seasonAge: number, pace: number): number {
  return seasonAge >= 30 ? seasonAge : Math.min(29, devAgeOf(seasonAge, pace))
}

/**
 * Timing weight on the summer growth rate: early developers take more of it in their
 * teens, late developers more of it from 24. Integrated over a career it lands each pace
 * within a few points of the same share of his ceiling (pace is timing, not destiny).
 */
export function paceTiming(seasonAge: number, pace: number): number {
  const t = seasonAge <= 21 ? 1 - 0.2 * pace : seasonAge >= 24 ? 1 + 0.2 * pace : 1
  return Math.max(0.35, t)
}

/* ─────────────────────────── the development year ─────────────────────────── */

export type DevYearKind = 'breakout' | 'stall' | 'steady'

export interface DevYearInput {
  /** Development age (season age minus pace). */
  devAge: number
  /** Games he played this season, every tier combined. */
  games: number
  /** Games his club's schedule held this season (absent: a full NHL one). 0 means nobody
   *  kept count (no club, or a league the game does not simulate): the ice-time lever
   *  stays neutral instead of reading an empty log as a year in the press box. */
  clubGames?: number
  /** A goalie shares the net: 35 starts is a full year's work for him. */
  goalie?: boolean
  /** His season against expectation (1 = par), when he had a sample. */
  perfRatio?: number
  /** Locker room × mentor × coaching multiplier (~0.9-1.2, 1 = neutral). */
  devModifier: number
  /** Morale 0-100. */
  morale: number
  /** Work ethic: mean of ambition, professionalism, determination (1-20). */
  persona: number
  /** Games the injury he carries into the summer cost him in total (0 = healthy). */
  injuryGames: number
}

export interface DevYear {
  kind: DevYearKind
  /** Multiplier on this summer's growth rate. */
  growthMult: number
  /** Overall points added to (or taken from) his ceiling. */
  ceilingDelta: number
  /** The lever that leaned hardest, for the truthful line on his profile. */
  reason?: DevYearReason
}

export type DevYearReason = 'iceTime' | 'scratched' | 'production' | 'struggled' | 'mentor' | 'room' | 'morale' | 'injury' | 'workEthic' | 'none'

/** Base odds for a development age in the heart of the window (19-22). */
export const BREAKOUT_BASE = 0.1
export const STALL_BASE = 0.14

/** What a breakout or a stall does to the summer's growth rate. */
export const BREAKOUT_GROWTH = 1.4
export const STALL_GROWTH = 0.3

/** Window weight by development age: the teens and early 20s move most. */
function windowWeight(devAge: number): number {
  if (devAge < 17) return 0.6
  if (devAge <= 22) return 1
  if (devAge <= 24) return 0.65
  if (devAge <= 26) return 0.3
  return 0
}

/** The schedule `games` is judged on when the club's own is not given. */
const FULL_SCHEDULE = 82
/**
 * Work ethic for the summer's roll: the mean of ambition, professionalism and determination.
 * An imported database writes 1 for a trait nobody rated (most teenagers have all three
 * unrated), so a 1 is left out, and a man with nothing on file is average, not lazy.
 */
export function workEthicOf(p: Pick<Player['personality'], 'ambition' | 'professionalism' | 'determination'>): number {
  const rated = [p.ambition, p.professionalism, p.determination].filter((x) => x > 1)
  return rated.length ? rated.reduce((s, x) => s + x, 0) / rated.length : AVERAGE_WORK_ETHIC
}
const AVERAGE_WORK_ETHIC = 11

/** Neither a full year nor a light one: what an uncounted season reads as. */
const UNCOUNTED_GAMES = 50
/** A goalie's share of the net against a skater's share of the games. */
const GOALIE_START_WEIGHT = 1.6

/**
 * His games on an 82-game scale, so the ice-time lever asks how much of HIS club's season
 * he played: 50 of 52 in Germany or 34 of 36 in college is a full year, not a light one.
 */
export function gamesOnFullScale(i: Pick<DevYearInput, 'games' | 'clubGames' | 'goalie'>): number {
  if (i.clubGames === 0) return UNCOUNTED_GAMES
  const share = i.games / (i.clubGames ?? FULL_SCHEDULE)
  return Math.min(FULL_SCHEDULE, share * FULL_SCHEDULE * (i.goalie ? GOALIE_START_WEIGHT : 1))
}

/**
 * The summer's tilt from the levers, in log-odds (positive leans breakout). Every term is a
 * thing the club or the player did, never a club identity: one rule for the whole league.
 */
export function devYearTilt(i: DevYearInput): { tilt: number; up: DevYearReason; down: DevYearReason } {
  const games = gamesOnFullScale(i)
  const terms: Array<[DevYearReason, number]> = [
    // Ice time: a full season of games is the strongest lever there is; the press box the worst.
    ['iceTime', games >= 60 ? 0.35 : 0],
    ['scratched', games < 20 ? -0.55 : games < 40 ? -0.2 : 0],
    ['production', i.perfRatio !== undefined && i.perfRatio > 1.3 ? Math.min(0.5, (i.perfRatio - 1.3) * 1.2 + 0.2) : 0],
    ['struggled', i.perfRatio !== undefined && i.perfRatio < 0.65 ? -Math.min(0.5, (0.65 - i.perfRatio) * 1.2 + 0.2) : 0],
    // Mentor / locker room / coaching: the multiplier the rest of development already reads.
    [i.devModifier >= 1 ? 'mentor' : 'room', Math.max(-0.4, Math.min(0.45, (i.devModifier - 1) * 3))],
    ['morale', i.morale >= 75 ? 0.15 : i.morale <= 30 ? -0.35 : 0],
    ['injury', i.injuryGames >= 40 ? -0.7 : i.injuryGames >= 20 ? -0.35 : 0],
    ['workEthic', Math.max(-0.35, Math.min(0.35, (i.persona - AVERAGE_WORK_ETHIC) * 0.06))],
  ]
  // The reason named for a breakout is the strongest lever that pushed up; for a stall,
  // the strongest that pushed down. A lean has to be worth naming, or it is 'none'.
  let tilt = 0
  let up: DevYearReason = 'none', down: DevYearReason = 'none'
  let hi = 0.12, lo = -0.12
  for (const [r, v] of terms) {
    tilt += v
    if (v > hi) { hi = v; up = r }
    if (v < lo) { lo = v; down = r }
  }
  return { tilt, up, down }
}

/** Odds of a breakout and a stall this summer for these inputs. */
export function devYearOdds(i: DevYearInput): { breakout: number; stall: number } {
  const w = windowWeight(i.devAge)
  if (w <= 0) return { breakout: 0, stall: 0 }
  const { tilt } = devYearTilt(i)
  return {
    breakout: Math.min(0.4, BREAKOUT_BASE * w * Math.exp(tilt)),
    stall: Math.min(0.45, STALL_BASE * w * Math.exp(-tilt)),
  }
}

/**
 * Roll this summer for one player. `rng` must be the player's own derived stream so the
 * roll never shifts anyone else's. Breakouts and stalls are close to mean-neutral across
 * the league (more stalls than breakouts, but a breakout opens more room), so the
 * league's talent level holds; what changes is who gets there.
 */
export function rollDevYear(i: DevYearInput, rng: Rng): DevYear {
  const { breakout, stall } = devYearOdds(i)
  const { up, down } = devYearTilt(i)
  const u = rng.next()
  const mag = rng.next()
  // Younger players move further: the ceiling at 18 is a guess, at 24 it is mostly known.
  const span = i.devAge <= 20 ? 1 : i.devAge <= 22 ? 0.8 : 0.6
  if (u < breakout) {
    return { kind: 'breakout', growthMult: BREAKOUT_GROWTH, ceilingDelta: Math.round((2.5 + mag * 4.5) * span), reason: up }
  }
  if (u < breakout + stall) {
    return { kind: 'stall', growthMult: STALL_GROWTH, ceilingDelta: -Math.round((2.5 + mag * 4.5) * span), reason: down }
  }
  return { kind: 'steady', growthMult: 1, ceilingDelta: 0 }
}

/* ───────────── the growth-rate factors, shared by the summer and the outlook ───────────── */

/** How his season against par scales the summer's growth, and what it does to his confidence. */
export function seasonGrowth(perfRatio: number, determination: number): { mult: number; moraleSwing: number } {
  if (perfRatio > 1.35) return { mult: 1 + Math.min(0.6, (perfRatio - 1.35) * 0.8 + 0.1), moraleSwing: 5 }
  // Determination 15+ floors the stunting at -25%.
  if (perfRatio < 0.6) return { mult: determination >= 15 ? 0.75 : 0.5, moraleSwing: -5 }
  return { mult: 1, moraleSwing: 0 }
}

/** Growth-rate factor for games played: 0 games 0.6, 60 or more 1. */
export function gamesGrowth(games: number): number {
  return 0.6 + 0.4 * Math.min(1, games / 60)
}

/** Growth-rate factor for ambition, professionalism and determination (raw 1-20 mean). */
export function personaGrowth(p: Pick<Player['personality'], 'ambition' | 'professionalism' | 'determination'>): number {
  return 0.5 + ((p.ambition + p.professionalism + p.determination) / 3 / 20) * 0.8
}

/* ───────────────────────── the outlook (Development page) ───────────────────────── */

export type OutlookKind = 'stall' | 'behind' | 'track' | 'leap'
export type OutlookReason = 'games' | 'production' | 'room' | 'morale' | 'injury' | 'workEthic' | 'none'

/** The season as the summer will read it: the same inputs, projected to its last day. */
export interface OutlookInput extends DevYearInput {
  determination: number
  /** personaGrowth of his rated traits; absent when nobody rated them. */
  personaRate?: number
}

const ORDINARY_PERSONA = personaGrowth({ ambition: 11, professionalism: 11, determination: 11 })

/** What the summer's growth is worth for these inputs against an ordinary year (1 = ordinary). */
export function summerPace(i: OutlookInput): number {
  const s = i.perfRatio === undefined ? { mult: 1, moraleSwing: 0 } : seasonGrowth(i.perfRatio, i.determination)
  const odds = devYearOdds({ ...i, morale: Math.max(0, Math.min(100, i.morale + s.moraleSwing)) })
  return s.mult * i.devModifier * (i.personaRate ?? ORDINARY_PERSONA) * gamesGrowth(i.games) * (1 + (BREAKOUT_GROWTH - 1) * odds.breakout - (1 - STALL_GROWTH) * odds.stall)
}

/** Where the outlook's calls are made, as shares of an ordinary year's growth. */
export const OUTLOOK_CUT = { stall: 0.8, behind: 0.93, leap: 1.1 } as const
/** A lever is named when it moves his growth by at least this much. */
const OUTLOOK_NAMED = 0.03

/**
 * Where he is heading this summer if the season goes on like this, and the lever doing most of
 * it. Reads the summer's own functions, so the page can't promise what the summer won't do.
 * The breakout and the stall stay a roll: this is the lean, not the result.
 */
export function developmentOutlook(i: OutlookInput): { kind: OutlookKind; reason: OutlookReason; pace: number } {
  const fullGames = i.clubGames ? Math.max(i.games, i.clubGames / (i.goalie ? GOALIE_START_WEIGHT : 1)) : Math.max(i.games, FULL_SCHEDULE)
  const par: OutlookInput = { ...i, games: Math.min(60, fullGames), devModifier: 1, morale: 60, persona: AVERAGE_WORK_ETHIC, injuryGames: 0 }
  delete par.perfRatio
  delete par.personaRate
  const pace = summerPace(i) / summerPace(par)
  const { perfRatio: _p, ...noPerf } = i
  const { personaRate: _r, ...noRate } = i
  const without: Array<[OutlookReason, OutlookInput]> = [
    ['games', { ...i, games: Math.max(i.games, par.games) }],
    ['production', noPerf],
    ['room', { ...i, devModifier: 1 }],
    ['morale', { ...i, morale: par.morale }],
    ['injury', { ...i, injuryGames: 0 }],
    ['workEthic', { ...noRate, persona: AVERAGE_WORK_ETHIC }],
  ]
  const kind: OutlookKind = pace < OUTLOOK_CUT.stall ? 'stall' : pace < OUTLOOK_CUT.behind ? 'behind' : pace >= OUTLOOK_CUT.leap ? 'leap' : 'track'
  let reason: OutlookReason = 'none'
  let most = OUTLOOK_NAMED
  if (kind !== 'track') for (const [r, x] of without) {
    const pull = (summerPace(i) / summerPace(x) - 1) * (kind === 'leap' ? 1 : -1)
    if (pull > most) { most = pull; reason = r }
  }
  return { kind, reason, pace }
}

/** A per-player stream for the summer's roll, derived from one draw of the summer Rng. */
export function devYearRng(summerSeed: number, playerId: string, year: number): Rng {
  return new SeededRng(deriveSeed(summerSeed, hash32(playerId), year))
}

/* ───────────────────────────── the prime years ───────────────────────────── */

/**
 * Base odds for a man in his prime (between his own peak age and the decline): a career
 * year that finds him a little more, or a summer he loses a step. Before this, every
 * skater from 26 to 28 changed by exactly zero and a league rank at 22 still named the
 * rank at 27 (0.92 against the NHL's 0.56 on ice time). From 28 the odds tilt toward
 * the lost step. Skaters 0.09 / 0.26 until the scouting realism pass: a lost step most
 * summers from 26 put only a quarter of forwards' and defencemen's peaks at 28+ (NHL ~37%).
 * 0.11 / 0.17 until the second development pass (2026-12-23, docs/DEVELOPMENT-AUDIT.md): played
 * out on the shipped league those still gave 19-22%.
 */
export const PRIME_UP_BASE = 0.18
export const PRIME_DOWN_BASE = 0.12
/** How fast the odds turn on him each year past 27: the career year fades, the lost step grows. */
export const PRIME_LATE = { up: 0.15, down: 0.15 } as const
export const GOALIE_PRIME_LATE = { up: 0.2, down: 0.25 } as const
/** Goalies already peak late on their own curve (28+: about the NHL's half); their prime odds stay where they were. */
export const GOALIE_PRIME_UP_BASE = 0.09
export const GOALIE_PRIME_DOWN_BASE = 0.26
/** Levers matter less once a man is established: share of the youth tilt that applies. */
export const PRIME_TILT_SHARE = 0.6

export function primeYearOdds(i: DevYearInput & { seasonAge: number }): { breakout: number; stall: number } {
  const { tilt } = devYearTilt(i)
  const t = tilt * PRIME_TILT_SHARE
  const late = Math.max(0, i.seasonAge - 27)
  const turn = i.goalie ? GOALIE_PRIME_LATE : PRIME_LATE
  return {
    breakout: Math.min(0.3, (i.goalie ? GOALIE_PRIME_UP_BASE : PRIME_UP_BASE) * Math.exp(t) * Math.max(0.3, 1 - turn.up * late)),
    stall: Math.min(0.4, (i.goalie ? GOALIE_PRIME_DOWN_BASE : PRIME_DOWN_BASE) * Math.exp(-t) * (1 + turn.down * late)),
  }
}

export interface PrimeYear {
  kind: DevYearKind
  /** Breakout: ceiling points opened (most of it is realised the same summer).
   *  Stall: the most a single attribute can lose. */
  size: number
  reason?: DevYearReason
}

/** Roll a prime summer from the player's own stream. */
export function rollPrimeYear(i: DevYearInput & { seasonAge: number }, rng: Rng): PrimeYear {
  const { breakout, stall } = primeYearOdds(i)
  const { up, down } = devYearTilt(i)
  const u = rng.next()
  const mag = rng.next()
  if (u < breakout) return { kind: 'breakout', size: Math.round(2 + mag * 3), reason: up }
  if (u < breakout + stall) return { kind: 'stall', size: 1 + Math.round(mag * 2), reason: down }
  return { kind: 'steady', size: 0 }
}
