/**
 * Offseason machinery: player development & aging, retirements, and the draft
 * (class generation, order building, AI selection).
 *
 * Determinism is sacred: every stochastic decision flows through the caller's
 * seeded Rng, so the same league state + seed always produces the same
 * offseason. All returned shapes are JSON-safe (no Maps, no class instances).
 *
 * Development model (FM-style, tuned later by calibration):
 *  - Branching uses the age of the season just played (pre-increment).
 *  - Under 26: every attribute closes a fraction of its gap to potential. The
 *    rate scales with age (younger = faster), personality (ambition /
 *    professionalism / determination), and games played last season.
 *  - 26–29: the plateau — ratings hold.
 *  - 30+: physical attributes decline first (speed/acceleration/agility/
 *    stamina fastest), technical/defensive from 32, mental holds longest
 *    (from 35). Decline steepens past 33.
 *
 * Performance-relative development (Story Wave 1):
 *  - A performance ratio (actual P/G vs expected P/G) further multiplies
 *    development. Over-performers grow faster; under-performers are stunted
 *    (U26) or decline faster (29+). Determination personality dampens bust
 *    spirals. Confidence swings (morale changes) are emitted as news seeds
 *    for the top league-wide swings.
 */
import {
  asPlayerId,
  type Contract,
  type DraftClass,
  type DraftPick,
  type DraftProspect,
  type DraftState,
  type GoalieAttributes,
  type Player,
  type PlayerId,
  type PlayerRole,
  type Position,
  type RawAttributes,
  type SeasonStats,
  type Team,
  type TeamId
} from '@domain'
import { FIRST_NAMES, LAST_NAMES } from '@data'
import { closeYouthAnchor, computeComposites, fadeRatingLift, invalidatePotentialRating, moveRatingAnchor, overall } from '@engine/ratings/composites'
import { positionFactor } from './draftRankings'
import { clubGamesInDays } from './seasonLength'
import { analystEdge, overlookedRead } from '@engine/league/draftRankings'
import { sharedMisread } from '@engine/league/ceilingRead'
import { UNTARGETED_FOCUS_DRAG } from '@engine/league/practice'
import { seasonBudget } from '@engine/league/inSeasonDevelopment'
import { BASE_PEAK_AGE, DRIFT_PER_YEAR, budgetAgeOf, devAgeOf, devYearRng, driftOffsetOf, ensureDevPace, gamesGrowth, growthLevel, paceTiming, peakAgeOf, personaGrowth, rollDevYear, rollPrimeYear, seasonGrowth, workEthicOf } from '@engine/league/devPath'
import { HEIGHT_PER_CM, PER_KG, REALISED_STRENGTH, ensureFrame, frameRng, frameSummer, frameTraits, roundStochastic } from '@engine/league/frame'
import { Rng as SeededRng, deriveSeed } from '@engine/shared/rng'
import type { Rng } from '@engine/shared/rng'
import { rollPersonality } from '@engine/league/personalityRoll'
import { generateNationName } from '@data/nationNames'

/** Nation mix for a fallback (no-feeder-league) draft class — the 2023–25 NHL
 *  draft shares (Wikipedia "Draftees based on nationality"). */
const FALLBACK_DRAFT_NATIONS: ReadonlyArray<readonly [string, number]> = [
  ['Canada', 30], ['Canada-QC', 8.6], ['United States', 20.8], ['Sweden', 11.4], ['Russia', 10.1],
  ['Finland', 6.1], ['Czechia', 4.6], ['Slovakia', 1.8], ['Belarus', 1.5], ['Germany', 1.0],
  ['Switzerland', 1.0], ['Norway', 0.9], ['Latvia', 0.5], ['Denmark', 0.3], ['Austria', 0.3],
]

/** Give a fallback prospect a nation, a fictional nation-true name and a
 *  hometown. Uses its OWN id-derived Rng so the class's main stream (and so
 *  every attribute roll) is unchanged. */
function dressProspect(p: Player, year: number): void {
  const r = new SeededRng(deriveSeed(0xb105, year, Number((p.id as string).replace(/\D/g, '')) || 0))
  let total = 0
  for (const [, w] of FALLBACK_DRAFT_NATIONS) total += w
  let x = r.next() * total
  let key = 'Canada'
  for (const [k, w] of FALLBACK_DRAFT_NATIONS) { x -= w; if (x < 0) { key = k; break } }
  const bio = generateNationName(r, key)
  p.name = bio.name
  p.nationality = bio.nationality
  p.birthplace = bio.birthplace
  p.heightCm = Math.round(r.normal(184, 5.5))
  // Draft-year weight for his height (imported database, 18-year-old skaters: ~0.97 kg per cm over 100, SD ~6).
  p.weightKg = Math.round(0.97 * (p.heightCm - 100) + r.normal(0, 6))
}

/* ────────────────────────── shared helpers ────────────────────────── */

const clampRating = (v: number): number => Math.round(v < 1 ? 1 : v > 99 ? 99 : v)

/**
 * The attribute group interfaces have no index signature, but development
 * mutates them generically — this cast is the one sanctioned escape hatch.
 */
type MutableGroup = Record<string, number>
const asGroup = (g: object): MutableGroup => g as MutableGroup

/** Skater + goalie groups in a stable order, so ratings/potential zip up. */
function groupsOf(raw: RawAttributes): MutableGroup[] {
  const groups = [
    asGroup(raw.technical),
    asGroup(raw.physical),
    asGroup(raw.mental),
    asGroup(raw.defensive)
  ]
  if (raw.goalie) groups.push(asGroup(raw.goalie))
  return groups
}

/* ────────────────────────── development & aging ────────────────────────── */

/** Physical attributes that erode fastest with age. */
export const FAST_DECLINE = new Set(['speed', 'acceleration', 'agility', 'stamina'])

/**
 * Close a fraction (`rate`, jittered per attribute) of each attribute's gap to
 * potential. Monotone non-decreasing and hard-capped at potential.
 *
 * `attributeBias` (#170) reallocates growth by practice focus: a raw-attribute
 * key present in the map grows at `rate * (1 + bias)`, everything else at
 * `rate * (1 - UNTARGETED_DRAG)`. Passing `undefined` (no focus / balanced /
 * AI teams) leaves the rate untouched — and since the multiplier consumes no
 * RNG, the result is identical to before, preserving calibration.
 */
function applyGrowth(
  ratings: RawAttributes,
  potential: RawAttributes,
  rate: number,
  rng: Rng,
  attributeBias?: Partial<Record<string, number>>
): void {
  const curGroups = groupsOf(ratings)
  const potGroups = groupsOf(potential)
  const n = Math.min(curGroups.length, potGroups.length)
  for (let g = 0; g < n; g++) {
    const cur = curGroups[g]
    const pot = potGroups[g]
    for (const key of Object.keys(cur)) {
      const ceiling = pot[key]
      if (ceiling === undefined) continue
      const gap = ceiling - cur[key]
      if (gap <= 0) continue
      const focusMult = attributeBias ? 1 + (attributeBias[key] ?? -UNTARGETED_FOCUS_DRAG) : 1
      const r = Math.min(0.85, rate * Math.max(0, focusMult) * rng.float(0.75, 1.25))
      cur[key] = Math.max(cur[key], Math.min(ceiling, Math.round(cur[key] + gap * r)))
    }
  }
}

/**
 * Age-related erosion. Rates are rating points per year before per-attribute
 * jitter; monotone non-increasing and floored at 1. Height never changes.
 */
function applyDecline(ratings: RawAttributes, seasonAge: number, rng: Rng): void {
  // Slopes past 33 at ~0.6 of the old ones (2026-12-20): against 20 NHL seasons
  // (delta method) our skaters lost ~1.5x the real points per 82 games from 34
  // to 38, even once the season read stopped double-declining most veterans.
  const fast = 1.2 + Math.max(0, seasonAge - 33) * 0.55
  const slowPhysical = fast * 0.45
  const technical = seasonAge >= 32 ? 0.5 + Math.max(0, seasonAge - 33) * 0.25 : 0
  const mental = seasonAge >= 35 ? 0.3 + (seasonAge - 35) * 0.15 : 0

  const drop = (group: MutableGroup, key: string, rate: number): void => {
    if (rate <= 0) return
    const next = Math.round(group[key] - rate * rng.float(0.5, 1.5))
    group[key] = Math.max(1, Math.min(group[key], next))
  }

  const phys = asGroup(ratings.physical)
  for (const key of Object.keys(phys)) {
    if (key === 'height') continue
    drop(phys, key, FAST_DECLINE.has(key) ? fast : slowPhysical)
  }
  for (const key of Object.keys(ratings.technical)) drop(asGroup(ratings.technical), key, technical)
  for (const key of Object.keys(ratings.defensive)) drop(asGroup(ratings.defensive), key, technical)
  if (ratings.goalie) {
    for (const key of Object.keys(ratings.goalie)) drop(asGroup(ratings.goalie), key, technical)
  }
  for (const key of Object.keys(ratings.mental)) drop(asGroup(ratings.mental), key, mental)
}

/**
 * The prime years are not frozen (2026-12-20). Real NHL forwards hold level at
 * 26-27 on average but individuals move, and from 28 the legs start to go a
 * little (about -1 to -2 points per 82 games a year by 29). Before this, every
 * skater aged 26-29 changed by exactly zero. Speed and acceleration lose one
 * point with probability `chance` each (whole-point steps, so rounding can't
 * swallow a small rate).
 */
function applyPrimeErosion(ratings: RawAttributes, chance: number, rng: Rng): void {
  const phys = asGroup(ratings.physical)
  for (const key of Object.keys(phys)) {
    if (!FAST_DECLINE.has(key)) continue
    if (rng.chance(chance)) phys[key] = Math.max(1, phys[key] - 1)
  }
}

/**
 * A lost step in the prime: most attributes give up a point or two (up to `size`).
 * Height never changes; the floor is 1.
 */
function applySlump(ratings: RawAttributes, size: number, rng: Rng): void {
  for (const g of groupsOf(ratings)) {
    for (const key of Object.keys(g)) {
      if (key === 'height') continue
      if (!rng.chance(0.7)) continue
      g[key] = Math.max(1, g[key] - (1 + rng.int(Math.max(1, size))))
    }
  }
}

/** Last season age whose summer still changes his body (frame.ts). */
const FRAME_LAST_AGE = 27

/**
 * His body's summer (frame.ts): the weight and height it adds, and the strength, checking and
 * balance that come with filling out more (or less) than a typical kid that summer, a little
 * speed the other way. Skaters' ratings only; goalies' listings still change. Own stream.
 */
function applyFrameSummer(p: Player, seasonAge: number, year: number, summerSeed: number, mod: number): void {
  if (seasonAge > FRAME_LAST_AGE) return
  const st = ensureFrame(p, year)
  const t = frameTraits(p, st)
  const rng = frameRng(summerSeed, p.id as unknown as string, year)
  const injured = p.injuryStatus ? clubGamesInDays(p.injuryStatus.totalGames ?? p.injuryStatus.gamesRemaining) : 0
  const mult = Math.max(0.6, Math.min(1.5, mod * (injured >= 40 ? 0.7 : injured >= 20 ? 0.85 : 1)))
  const s = frameSummer(t, seasonAge, mult, rng)
  if (p.weightKg !== undefined) {
    st.kgCarry += s.kg
    const whole = Math.trunc(st.kgCarry)
    p.weightKg += whole
    st.kgCarry = Math.round((st.kgCarry - whole) * 1000) / 1000
  }
  if (s.cm > 0) {
    st.cmCarry += s.cm
    const whole = Math.trunc(st.cmCarry)
    st.cmCarry = Math.round((st.cmCarry - whole) * 1000) / 1000
    if (whole > 0) {
      if (p.heightCm !== undefined) p.heightCm += whole
      const d = roundStochastic(whole * HEIGHT_PER_CM, rng)
      const ph = asGroup(p.ratings.physical), pp = asGroup(p.potential.physical)
      ph.height = Math.min(99, (ph.height ?? 50) + d)
      pp.height = Math.max(ph.height, Math.min(99, (pp.height ?? 50) + d))
    }
  }
  if (p.position === 'G') return
  const groups: Array<[MutableGroup, MutableGroup]> = [[asGroup(p.ratings.physical), asGroup(p.potential.physical)], [asGroup(p.ratings.defensive), asGroup(p.potential.defensive)]]
  let moved = false
  for (const [key, per] of Object.entries(PER_KG)) {
    const pair = groups.find(([r]) => r[key] !== undefined)
    if (!pair) continue
    const [r, pot] = pair
    const d = roundStochastic(per * s.surplus, rng)
    if (d === 0) continue
    moved = true
    // His ceiling moves with the frame either way; his game moves when his body did
    // (more weight than most: stronger now, a touch slower). A ceiling never sits under what he is.
    pot[key] = Math.max(1, Math.min(99, pot[key]! + d))
    if (s.surplus > 0) r[key] = Math.max(1, Math.min(pot[key]!, r[key]! + d))
    pot[key] = Math.max(pot[key]!, r[key]!)
  }
  // Every kg shows a little in his strength the summer it arrives (up to his ceiling).
  if (s.kg > 0) {
    const [r, pot] = groups[0]!
    const d = roundStochastic(REALISED_STRENGTH * s.kg, rng)
    if (d > 0 && r.strength! < pot.strength!) { r.strength = Math.min(pot.strength!, r.strength! + d); moved = true }
  }
  if (moved) invalidatePotentialRating(p.potential)
}

function toGamesLookup(
  src: Map<PlayerId, number> | ((id: PlayerId) => number)
): (id: PlayerId) => number {
  if (typeof src === 'function') return src
  const map = src
  return (id) => map.get(id) ?? 0
}

/**
 * Boom/bust ceiling drift for young players (≤23). A player's potential is NOT a
 * fixed promise: each developmental year his ceiling can drift up or down,
 * driven by his work ethic (ambition/professionalism/determination), how he
 * performed vs expectation, and a luck term. Over a few seasons this compounds
 * into realistic outcomes — most prospects land near their projection, a minority
 * bust well below it, and a rare few break out above it (including low-rated
 * players who "pop"). Mutates p.potential (the growth cap) and p.basePotential
 * (the projection anchor). Returns the overall-equivalent drift this year.
 */
/**
 * Persistent per-player development arc — a hidden, stable trait (seeded by id)
 * for how well a player converts opportunity into growth. Most land near 1.0; a
 * tail under-develops (busts) and a tail over-achieves. This is what makes two
 * prospects with the SAME true ceiling end up in different places — outcomes are
 * a distribution, not a deterministic march to potential. Center-weighted via
 * the average of two hashes; bounded [0.55, 1.4].
 */
function devArc(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  const a = ((h >>> 0) / 0xffffffff)
  h ^= 0x9e3779b9; h = Math.imul(h, 0x85ebca6b)
  const b = ((h >>> 0) / 0xffffffff)
  const t = (a + b) / 2 // triangular, centered at 0.5
  return 0.40 + t * 1.15 // [0.40, 1.55] — wide enough for real bust/boom variance
}

function driftYouthCeiling(
  p: Player,
  /** Development age (season age minus pace): a late developer's window stays open longer. */
  seasonAge: number,
  perfRatio: number,
  hadSample: boolean,
  rng: Rng
): number {
  if (seasonAge > 23) return 0
  const persona =
    (p.personality.ambition + p.personality.professionalism + p.personality.determination) / 3
  const personaBias = (persona - 11) * 0.18 // hard workers trend up, low-motor down
  let perfBias = 0
  if (hadSample) {
    if (perfRatio > 1.4) perfBias = Math.min(4, (perfRatio - 1.4) * 5) // exceeding → ceiling up
    else if (perfRatio < 0.7) perfBias = Math.max(-4, (perfRatio - 0.7) * 6) // failing → down
  }
  // Slight negative mean: more prospects fall short of their ceiling than exceed
  // it (busts outnumber breakouts), matching real draft outcomes.
  const luck = rng.normal(-0.5, 2.2)
  // The hidden "analyst edge" pays out here — a stable factor the PUBLIC board read
  // (and your scouts, reading raw tools, didn't), so an analyst darling tends to
  // rise and an analyst fade tends to slip. Modest per-offseason; accumulates over
  // the development window. This is what lets the analysts be right vs your scouts.
  const edgeBias = analystEdge(p.id as unknown as string) * 1.2
  // His hidden drift (devPath.ts): a late bloomer's ceiling keeps climbing, a bust's sinks.
  const driftBias = (p.devDrift ?? 0) * DRIFT_PER_YEAR - driftOffsetOf(p.position)
  const youthMult = seasonAge <= 19 ? 1 : seasonAge <= 21 ? 0.8 : 0.55
  const delta = Math.round((personaBias + perfBias + luck + edgeBias + driftBias) * youthMult)
  if (delta === 0) return 0
  return shiftCeiling(p, delta)
}

/**
 * Move a player's ceiling (every potential attribute and the projection anchor) by `delta`.
 * A rise gets harder near the top: elite ceilings are rare for a reason, so above 77 a
 * rise shrinks (half at 84, under a fifth from 88). Returns the delta actually applied.
 */
function shiftCeiling(p: Player, delta: number): number {
  if (delta === 0) return 0
  if (delta > 0) {
    const potOvr = overall(computeComposites(p.potential, p.role, p.position), p.position)
    delta = Math.round(delta * Math.max(0.18, Math.min(1, (91 - potOvr) / 14)))
    if (delta === 0) return 0
  }
  const curOvr = overall(p.composites, p.position)
  const cur = groupsOf(p.ratings)
  groupsOf(p.potential).forEach((g, gi) => {
    for (const k in g) {
      if (k === 'height') continue
      // A ceiling never falls below what he already is.
      g[k] = Math.max(1, cur[gi]?.[k] ?? 1, Math.min(99, g[k] + delta))
    }
  })
  invalidatePotentialRating(p.potential)
  if (p.basePotential !== undefined) {
    p.basePotential = Math.max(curOvr, Math.min(99, Math.round(p.basePotential + delta)))
  }
  return delta
}

/**
 * Calibrated expected points-per-game curve for skaters, parameterised by
 * overall rating (0–100), position, and role. Defensemen produce ~55% of
 * forward output. Representative anchors (forward):
 *
 *   ovr 50  W  → 0.35 P/G
 *   ovr 60  C  → 0.55 P/G
 *   ovr 70  C  → 0.80 P/G
 *   ovr 80  C  → 1.05 P/G
 *   ovr 90  C  → 1.30 P/G
 *
 * Centermen get a small playmaking bonus (+0.05) versus wings.
 * Goalies are not handled here; pass 0.92 (league-average sv%) or equivalent.
 *
 * RULESET-AWARE: this is a supply of numbers, not a policy — callers can
 * substitute a different curve by passing the expectations arg to developPlayers.
 */
export function expectedPointsFor(ovr: number, position: Position, _role: PlayerRole): number {
  if (position === 'G') {
    // Goalies use save-percentage expectations; fallback to a neutral 1.0 ratio.
    return 0.915
  }
  // Linear interpolation: 0.35 P/G at ovr 50 → 1.30 P/G at ovr 90 (forward).
  // Clamped to a reasonable range so fringe call-ups and legends don't break the math.
  const forwardBase = 0.35 + ((Math.max(40, Math.min(99, ovr)) - 50) / 40) * 0.95
  const posBonus = position === 'C' ? 0.05 : 0
  const defensemenScale = position === 'D' ? 0.55 : 1.0
  return Math.max(0.05, (forwardBase + posBonus) * defensemenScale)
}

/** Below this NHLe a league is junior hockey, not a men's league. */
export const JUNIOR_LEAGUE_STRENGTH = 0.45

/**
 * `expectedPointsFor` is the NHL line of a man in his prime. Translated to NHLe, a
 * teenager in junior doesn't reach it and isn't meant to. This is par for a man
 * playing junior: the median NHLe points per game the world sim gives a junior
 * skater of that composite, fitted to 79,000 junior skater-seasons (ages 16-21, 20+
 * games) over two eight-season autopilot careers on the imported world (seeds 2029
 * and 2031). Development reads a season against it, so the median junior reads 1.0.
 *
 * Measured against the NHL line it replaced (kept for men rated under 45), 84-100%
 * of junior forwards rated under 35, which is every 16-year-old including the
 * future stars, read as failing: each summer their ceiling fell by up to four
 * points and their growth was halved. Defencemen, judged at 0.55 of the forward
 * line when they produce about 0.72 of it, read 0.6-1.4 where forwards read
 * 0.3-1.0, so defence ceilings rose relative to forwards' every year in junior.
 */
const JUNIOR_PAR_FORWARD: ReadonlyArray<readonly [number, number]> = [
  [20, 0.026], [25, 0.034], [30, 0.046], [35, 0.065], [40, 0.098], [45, 0.136],
  [50, 0.169], [55, 0.22], [60, 0.28], [65, 0.318], [70, 0.34], [99, 0.57],
]
/** Junior defencemen produce this share of a forward of the same composite (same fit: 0.65-0.80 by band). */
const JUNIOR_PAR_DEFENCE_SHARE = 0.72

/**
 * Par points per game for a skater of `ovr` (composite) in THIS league: what men
 * of that rating actually produce in our sim, role and ice time included.
 * Development reads a season against it, so a man scoring like his peers reads 1.0.
 *
 * Fitted 2026-12-20 on two autopilot seasons of the imported world (seed 2029,
 * skaters with 20+ games, games-weighted by 5-point band; aging audit harness).
 * It replaced `expectedPointsFor`, a prime-top-line curve that sat 1.4x (stars)
 * to 2.6x (depth) above real production: the league's mean ratio read 0.6, half
 * the league was an "under-performer" every summer (growth halved, a second
 * decline pass for every vet 29+, a morale hit), and 2-3% ever read as over.
 */
const PRO_PAR_FORWARD: ReadonlyArray<readonly [number, number]> = [
  [40, 0.08], [47.5, 0.11], [52.5, 0.155], [57.5, 0.205], [62.5, 0.245], [67.5, 0.32],
  [72.5, 0.485], [77.5, 0.66], [82.5, 0.76], [87.5, 0.87], [92.5, 0.965], [99, 1.08],
]
const PRO_PAR_DEFENCE: ReadonlyArray<readonly [number, number]> = [
  [40, 0.08], [47.5, 0.11], [52.5, 0.17], [57.5, 0.2], [62.5, 0.22], [67.5, 0.255],
  [72.5, 0.365], [77.5, 0.455], [82.5, 0.515], [87.5, 0.635], [92.5, 0.7], [99, 0.78],
]

function interpTable(t: ReadonlyArray<readonly [number, number]>, ovr: number): number {
  const x = Math.max(t[0]![0], Math.min(t[t.length - 1]![0], ovr))
  for (let i = 1; i < t.length; i++) {
    const [x1, y1] = t[i]!
    if (x <= x1) {
      const [x0, y0] = t[i - 1]!
      return y0 + (y1 - y0) * ((x - x0) / (x1 - x0))
    }
  }
  return t[t.length - 1]![1]
}

/** Par points per game for a skater of `ovr` in a pro league (see PRO_PAR_FORWARD). */
export function proParPoints(ovr: number, position: Position): number {
  return interpTable(position === 'D' ? PRO_PAR_DEFENCE : PRO_PAR_FORWARD, ovr)
}

/** Par NHLe points per game for a skater of `ovr` (composite) playing junior. */
export function juniorParPoints(ovr: number, position: Position): number {
  const t = JUNIOR_PAR_FORWARD
  const x = Math.max(t[0]![0], Math.min(t[t.length - 1]![0], ovr))
  let v = t[t.length - 1]![1]
  for (let i = 1; i < t.length; i++) {
    const [x1, y1] = t[i]!
    if (x <= x1) {
      const [x0, y0] = t[i - 1]!
      v = y0 + (y1 - y0) * ((x - x0) / (x1 - x0))
      break
    }
  }
  return position === 'D' ? v * JUNIOR_PAR_DEFENCE_SHARE : v
}

/**
 * Annual development pass over every player: age +1, contract year burned,
 * attributes grown/declined per the model above, composites recomputed
 * (mandatory — they are a cache of ratings), fatigue cleared and form
 * regressed toward 0 for the new season.
 *
 * Optional performance args (back-compat: existing callers pass none):
 *  - performance(id)    → { points, gamesPlayed, position, toiPerGame? }
 *  - expectations(id)   → expected P/G (supply via expectedPointsFor())
 *  - devModifier(id)    → locker-room mentorship multiplier [0.9–1.15], default 1
 *
 * Returns seeds for league news: the biggest overall risers ('breakout') and
 * fallers ('decline'), at most five of each league-wide. Additionally emits
 * 'confidenceBoost' and 'crisisOfConfidence' seeds for the top 4 league-wide
 * performance-driven morale swings (requires performance arg to be present).
 */
export function developPlayers(args: {
  players: Map<PlayerId, Player>
  gamesPlayedById: Map<PlayerId, number> | ((id: PlayerId) => number)
  year: number
  rng: Rng
  /** Optional: how many games his club's schedule held, in whatever league he plays
   *  (devPath.ts reads his share of it). 0: nobody kept count. Absent: a full NHL schedule. */
  clubGames?: (id: PlayerId) => number | undefined
  /** Optional: supply actual season stats per player. */
  performance?: (id: PlayerId) => {
    points: number
    gamesPlayed: number
    position: Position
    /** Goalie save percentage — used instead of P/G when position is 'G'. */
    savePct?: number
  }
  /** Optional: supply expected P/G (or expected sv% for goalies). Defaults to expectedPointsFor. */
  expectations?: (id: PlayerId) => number
  /** Optional: locker-room mentorship multiplier per player [0.9–1.15]. Defaults to 1. */
  devModifier?: (id: PlayerId) => number
  /** Optional: scale on the U26 growth rate, [0..1]. When in-season development
   *  is active the caller passes <1 so the summer pass only delivers the share
   *  not already gained continuously, keeping annual totals calibrated. Default 1. */
  growthScale?: number
  /** Optional (#170): per-player practice-focus attribute bias. Returning a map
   *  reallocates growth toward the targeted raw attributes (others drag); return
   *  undefined for players with no active focus (byte-identical to before). */
  attributeBias?: (id: PlayerId) => Partial<Record<string, number>> | undefined
  /** Optional (frame.ts): how fast his body fills out this summer, 1 = neutral (training
   *  focus and a conditioning/nutrition specialist above). Absent: neutral for everyone. */
  frameMod?: (id: PlayerId) => number
}): { newsSeeds: Array<{ playerId: PlayerId; kind: 'breakout' | 'decline' | 'confidenceBoost' | 'crisisOfConfidence' }> } {
  const { players, rng } = args
  const gamesPlayed = toGamesLookup(args.gamesPlayedById)
  // One draw seeds every player's own development-year stream (devPath.ts), so a
  // breakout or a stall never shifts anyone else's roll.
  const summerSeed = rng.int(0x7fffffff)

  /** Confidence swings tracked for news-seed emission at the end. */
  interface ConfidenceEntry { playerId: PlayerId; swing: number }
  const confidenceSwings: ConfidenceEntry[] = []

  const deltas: Array<{ playerId: PlayerId; delta: number }> = []
  for (const p of players.values()) {
    if (p.retiredYear !== undefined) continue // a retired player is frozen — no aging/dev
    const before = overall(p.composites, p.position)
    const seasonAge = p.age
    p.age += 1
    p.contract.yearsRemaining = Math.max(0, p.contract.yearsRemaining - 1)
    // When he develops (devPath.ts): his development age runs behind (or ahead of) the calendar.
    const pace = ensureDevPace(p, summerSeed)
    const devAge = devAgeOf(seasonAge, pace)
    const devModValue = args.devModifier ? args.devModifier(p.id) : 1.0

    // ── performance ratio ─────────────────────────────────────────────────
    // growthMult: multiplicative modifier on the base growth rate (U26).
    // declineExtraPass: whether to run a second decline pass (vet underperformers).
    let growthMult = 1.0
    let declineExtraPass = false
    let moraleSwing = 0
    let perfRatio = 1.0
    let hadSample = false

    if (args.performance) {
      const perf = args.performance(p.id)
      const gp = perf.gamesPlayed

      if (gp >= 20) {
        let ratio: number
        if (perf.position === 'G' && perf.savePct !== undefined) {
          // Goalie: ratio = actual sv% / expected sv%.
          const expSv = args.expectations
            ? args.expectations(p.id)
            : expectedPointsFor(overall(p.composites, p.position), p.position, p.role)
          ratio = expSv > 0 ? perf.savePct / expSv : 1.0
        } else {
          // Skater: ratio = actual P/G / expected P/G.
          const ppg = perf.points / gp
          const expPpg = args.expectations
            ? args.expectations(p.id)
            : expectedPointsFor(overall(p.composites, p.position), p.position, p.role)
          ratio = expPpg > 0 ? ppg / expPpg : 1.0
        }
        perfRatio = ratio
        hadSample = true

        // Over-performers grow up to +60% faster, under-performers are stunted (devPath.ts,
        // shared with the Development page's outlook); the locker room applies either way.
        const season = seasonGrowth(ratio, p.personality.determination)
        growthMult = season.mult * devModValue
        moraleSwing = season.moraleSwing
        // Under-performer at 29+: decline accelerated.
        if (ratio < 0.6 && seasonAge >= 29) declineExtraPass = true

        if (moraleSwing !== 0) {
          p.morale = Math.max(0, Math.min(100, p.morale + moraleSwing))
          confidenceSwings.push({ playerId: p.id, swing: moraleSwing })
        }
      } else {
        // Fewer than 20 games: still apply devModifier if present (e.g. mentor effect).
        growthMult = devModValue
      }
    } else if (args.devModifier) {
      // devModifier can be supplied without performance (mentorship alone).
      growthMult = devModValue
    }

    // ── ceiling drift (boom/bust) then growth / decline ───────────────────
    // Revise the young player's ceiling first, so this year's growth chases the
    // updated target — a breakout opens new room, a bust shuts it down.
    p.ceilingTrend = driftYouthCeiling(p, devAge, perfRatio, hadSample, rng)

    // Goalies develop and age on a later curve than skaters: they keep growing
    // into their late 20s, hold a long prime, and don't start slipping until
    // their mid-30s. Skaters peak ~24–27 and decline from 30. Each man's own
    // pace moves his stopping point (an early developer is done at 24-25, a late
    // one grows to 28), defencemen and goalies running later on average.
    const isGoalie = p.position === 'G'
    const basePeak = BASE_PEAK_AGE[isGoalie ? 'G' : 'F']
    const peakAge = peakAgeOf(p.position, pace)
    const declineAge = isGoalie ? 33 : 30
    // What the summer reads (devPath.ts): the season he had and the levers around him.
    const clubGames = args.clubGames?.(p.id)
    const yearInput = {
      devAge,
      games: gamesPlayed(p.id),
      ...(clubGames !== undefined ? { clubGames } : {}),
      goalie: isGoalie,
      ...(hadSample ? { perfRatio } : {}),
      devModifier: devModValue,
      morale: p.morale,
      persona: workEthicOf(p.personality),
      injuryGames: p.injuryStatus ? clubGamesInDays(p.injuryStatus.totalGames ?? p.injuryStatus.gamesRemaining) : 0,
    }
    const yearRng = devYearRng(summerSeed, p.id as unknown as string, args.year)
    if (seasonAge < peakAge) {
      // The development year: a breakout or a stall, leaning on the season he had.
      const yr = rollDevYear(yearInput, yearRng)
      if (yr.kind !== 'steady') {
        const moved = shiftCeiling(p, yr.ceilingDelta)
        p.ceilingTrend = (p.ceilingTrend ?? 0) + moved
        growthMult *= yr.growthMult
        p.devYear = { year: args.year, kind: yr.kind, reason: yr.reason ?? 'none', ceilingDelta: moved }
      }
      const personaFactor = personaGrowth(p.personality)
      const gamesFactor = gamesGrowth(gamesPlayed(p.id))
      const baseRate = Math.max(0.03, 0.12 + 0.03 * (basePeak - seasonAge)) * paceTiming(seasonAge, pace) * growthLevel(p.position, seasonAge)
      // The summer takes only the share the season did not deliver. In-season passes
      // round each attribute to a whole point, so anyone with a gap under about 16
      // gains nothing in-season; the flat scale took his share of growth away anyway.
      const scale = args.growthScale ?? 1
      const seasonCap = seasonBudget(budgetAgeOf(seasonAge, pace), Math.max(0, overall(computeComposites(p.potential, p.role, p.position), p.position) - before))
      const delivered = seasonCap > 0 ? Math.min(1, Math.max(0, p.seasonDevAccrued ?? 0) / seasonCap) : 1
      const growthScale = scale + (1 - scale) * (1 - delivered)
      // Persistent per-player arc: busts under-develop, late bloomers over-develop.
      const arc = devArc(p.id as unknown as string)
      const bias = args.attributeBias ? args.attributeBias(p.id) : undefined
      applyGrowth(p.ratings, p.potential, baseRate * personaFactor * gamesFactor * growthMult * growthScale * arc, rng, bias)
    } else if (seasonAge < declineAge) {
      // The prime (from his own peak to 30, goalies to 33): late bloomers keep finding
      // a little, from 28 the legs begin to go, and any summer can be a career year or
      // the one he lost a step.
      const arc = devArc(p.id as unknown as string)
      if (!isGoalie) {
        if (arc > 1.2) applyGrowth(p.ratings, p.potential, 0.1 * (arc - 1) * growthMult, rng)
        // The legs start to go at 28 (a late developer a little later), whenever he peaked.
        const erodeAge = 28 + Math.max(0, pace) * 0.5
        if (seasonAge >= erodeAge) applyPrimeErosion(p.ratings, seasonAge >= erodeAge + 1 ? 0.55 : 0.35, rng)
      }
      // A goalie's prime runs on the skater calendar three years late.
      const py = rollPrimeYear({ ...yearInput, seasonAge: isGoalie ? seasonAge - 3 : seasonAge }, yearRng)
      if (py.kind === 'breakout') {
        const moved = shiftCeiling(p, py.size)
        p.ceilingTrend = (p.ceilingTrend ?? 0) + moved
        // A career year realises most of a few points, never the whole of an old gap.
        const target = JSON.parse(JSON.stringify(p.ratings)) as RawAttributes
        const tg = groupsOf(target), pg = groupsOf(p.potential)
        tg.forEach((g, gi) => { for (const k of Object.keys(g)) if (k !== 'height') g[k] = Math.min(pg[gi]?.[k] ?? g[k], g[k] + py.size) })
        applyGrowth(p.ratings, target, 0.45, yearRng)
        p.devYear = { year: args.year, kind: 'breakout', reason: py.reason ?? 'none', ceilingDelta: moved }
      } else if (py.kind === 'stall') {
        applySlump(p.ratings, py.size, yearRng)
        p.devYear = { year: args.year, kind: 'stall', reason: py.reason ?? 'none', ceilingDelta: 0 }
      }
    } else if (seasonAge >= declineAge) {
      // Goalie decline is also gentler — treat the curve as if they were a few
      // years younger so a 36-year-old netminder slips like a 33-year-old skater.
      const declineAgeEff = isGoalie ? seasonAge - 3 : seasonAge
      applyDecline(p.ratings, declineAgeEff, rng)
      // Second pass for vet underperformers (accelerated −50% decline).
      if (declineExtraPass) applyDecline(p.ratings, declineAgeEff, rng)
    }

    // His body's summer: weight, height, and the strength that comes with filling out.
    applyFrameSummer(p, seasonAge, args.year, summerSeed, args.frameMod ? args.frameMod(p.id) : 1)

    p.composites = computeComposites(p.ratings, p.role, p.position)
    moveRatingAnchor(p, before)
    if (seasonAge < peakAge) closeYouthAnchor(p)
    fadeRatingLift(p)
    p.fatigue = 0
    p.form *= 0.3
    if (Math.abs(p.form) < 0.25) p.form = 0
    // Clear the in-season accumulators: next season's continuous development
    // starts from zero, and the offseason trend below supersedes them.
    p.seasonDevAccrued = 0
    p.seasonCeilDrift = 0

    const devDelta = overall(p.composites, p.position) - before
    p.devTrend = devDelta
    deltas.push({ playerId: p.id, delta: devDelta })
  }

  const risers = deltas
    .filter((d) => d.delta >= 2)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 5)
  const fallers = deltas
    .filter((d) => d.delta <= -2)
    .sort((a, b) => a.delta - b.delta)
    .slice(0, 5)

  // Top 4 league-wide confidence swings in each direction.
  const topBoosts = confidenceSwings
    .filter((e) => e.swing > 0)
    .sort((a, b) => b.swing - a.swing)
    .slice(0, 4)
  const topCrises = confidenceSwings
    .filter((e) => e.swing < 0)
    .sort((a, b) => a.swing - b.swing)
    .slice(0, 4)

  return {
    newsSeeds: [
      ...risers.map((d) => ({ playerId: d.playerId, kind: 'breakout' as const })),
      ...fallers.map((d) => ({ playerId: d.playerId, kind: 'decline' as const })),
      ...topBoosts.map((e) => ({ playerId: e.playerId, kind: 'confidenceBoost' as const })),
      ...topCrises.map((e) => ({ playerId: e.playerId, kind: 'crisisOfConfidence' as const }))
    ]
  }
}

/* ────────────────────────── retirements ────────────────────────── */

/**
 * Retirement is a hazard curve, never a verdict.
 *
 * The old model was a steep age table that hit 0.95 at 40 and floored at 0.90
 * past it, so no player in the world ever reached 41 and every franchise
 * forward hung them up on schedule at 38–39 — the same names, every save. Real
 * careers mostly end between 35 and 40 with a long tail: Ovechkin at 40, Perry
 * at 40, Marleau at 42, Thornton at 43, Chara at 45. Age sets the base rate;
 * what a player is *still doing* decides whether he beats it.
 *
 * Base annual hazard for a league-average skater with no other signal. Below
 * RETIREMENT_MIN_AGE nobody retires by age (the fringe washout below is the
 * only exit); past the top of the table the last entry holds.
 */
const RETIREMENT_MIN_AGE = 33
const RETIREMENT_BASE = [
  /* 33 */ 0.010, /* 34 */ 0.020, /* 35 */ 0.038, /* 36 */ 0.065, /* 37 */ 0.105,
  /* 38 */ 0.160, /* 39 */ 0.280, /* 40 */ 0.400, /* 41 */ 0.530, /* 42 */ 0.660,
  /* 43 */ 0.790, /* 44 */ 0.890, /* 45 */ 0.940, /* 46+ */ 0.970,
]

/**
 * Hard ceiling on the annual hazard by age: high but never certain at 40–41,
 * near-certain only in the early-to-mid 40s. No modifier stack can push a
 * 39-year-old past a coin flip — someone always has one more year in him.
 */
function retirementCeiling(age: number): number {
  if (age >= 45) return 0.99
  if (age >= 43) return 0.95
  if (age >= 41) return 0.85
  if (age >= 40) return 0.70
  return 0.55
}

/** A season's workload and production, as known at the moment retirements are
 *  rolled. Every field is optional — with no sample the curve falls back to age
 *  and ability alone (a fresh league's first summer, an imported body with no
 *  recorded season). */
export interface RetirementForm {
  /** Games played last season across every tier he appeared in. */
  gamesPlayed?: number | undefined
  /** Points last season (skaters). */
  points?: number | undefined
  /** Save percentage last season (goalies), 0–1. */
  savePct?: number | undefined
  /** Average time on ice per game, in seconds. */
  toiPerGame?: number | undefined
}

/** Everything the retirement curve looks at for one player. */
export interface RetirementInput {
  age: number
  /** Current ability, 0–100. */
  ovr: number
  position: Position
  role: PlayerRole
  /** Years left on his deal — a club paying him is a reason to keep playing. */
  yearsRemaining: number
  form?: RetirementForm | undefined
  /** Club games his injury would still cost him, if he is hurt (never the clock's days). */
  injuryGamesRemaining?: number | undefined
  /** EHM durability attribute (1–99); high = chronically fragile. */
  injuryProneness?: number | undefined
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

/**
 * Annual probability that this player retires, as a product of an age hazard
 * and what the season just played says about him. Exported so the orphan sweep
 * in career.ts asks exactly the same question the offseason does.
 */
export function retirementProbability(input: RetirementInput): number {
  const { age, ovr, yearsRemaining } = input
  if (age < RETIREMENT_MIN_AGE) return 0
  const base = RETIREMENT_BASE[Math.min(RETIREMENT_BASE.length - 1, age - RETIREMENT_MIN_AGE)]

  // ── ability: a star at 38 is a very different bet than a fourth-liner ──
  let mult = clamp(1 + (63 - ovr) * 0.030, 0.45, 2.2)

  // ── contract status: an unsigned veteran is one un-returned call from done ──
  mult *= yearsRemaining >= 2 ? 0.35 : yearsRemaining === 1 ? 0.60 : 1.15

  const form = input.form
  const gp = form?.gamesPlayed
  if (gp !== undefined) {
    // ── availability: games missed is injury load and healthy-scratch in one ──
    mult *= gp >= 60 ? 0.78 : gp >= 40 ? 1.0 : gp >= 20 ? 1.35 : gp >= 1 ? 1.9 : 2.4

    if (gp >= 20) {
      // ── still productive? measured against what his rating should produce ──
      const expected = expectedPointsFor(ovr, input.position, input.role)
      let ratio = 1
      if (input.position === 'G') {
        if (form?.savePct !== undefined && expected > 0) ratio = form.savePct / expected
      } else if (form?.points !== undefined && expected > 0) {
        ratio = form.points / gp / expected
      }
      mult *= clamp(1 + (1 - ratio) * 0.9, 0.55, 1.8)
    }

    // ── ice time: a 37-year-old down to eight minutes a night is being eased out ──
    const toi = form?.toiPerGame
    if (toi !== undefined && gp >= 20 && input.position !== 'G') {
      mult *= toi >= 1080 ? 0.82 : toi >= 780 ? 1.0 : toi >= 540 ? 1.2 : 1.45
    }
  }

  // ── injury load: a long current absence, or a body that keeps breaking ──
  if ((input.injuryGamesRemaining ?? 0) >= 20) mult *= 1.3
  if ((input.injuryProneness ?? 0) >= 70) mult *= 1.1

  // Diminishing returns. Five reasons to keep playing should not multiply into
  // immortality — but every one of them must still move the number, so this is a
  // compression, never a floor that swallows the weaker signals whole.
  mult = Math.pow(clamp(mult, 0.05, 6), 0.7)
  // And every reason to keep playing is worth less the older he gets: being good
  // at 43 does not buy what being good at 35 buys. Without this taper the signals
  // compound into a protected elite who simply never ages out — the mirror image
  // of the bug this replaces.
  if (mult < 1) mult = 1 - (1 - mult) * clamp((44 - age) / 8, 0, 1)

  return clamp(base * mult, 0.004, retirementCeiling(age))
}

// A sub-replacement pro (below this overall) drifts out of the league — the
// classic AHL/ECHL tweener who never sticks and stops getting NHL looks. It
// starts in his late 20s and only gets likelier; genuine roster players (55+)
// never wash out this way. Distinct from retirement: he is not old, he is done.
const WASHOUT_OVR_CEIL = 55
const WASHOUT_MIN_AGE = 28

/** Annual chance a fringe player leaves pro hockey (goes to Europe, retires,
 *  falls off the map). Rises the weaker he is and the older he gets. */
export function washoutProbability(age: number, ovr: number): number {
  if (ovr >= WASHOUT_OVR_CEIL || age < WASHOUT_MIN_AGE) return 0
  const p = 0.04 + (WASHOUT_OVR_CEIL - ovr) * 0.01 + (age - WASHOUT_MIN_AGE) * 0.015
  return Math.min(0.35, p)
}

/** Last recorded season line, used as the form fallback when the caller has no
 *  live season to hand us. Skips AHL lines for an NHL player's workload read. */
export function retirementFormFromStats(p: Player): RetirementForm | undefined {
  let latest: SeasonStats | undefined
  for (const s of p.stats) {
    if ((s.league ?? 'nhl') === 'ahl') continue
    if (!latest || s.season >= latest.season) latest = s
  }
  if (!latest) return undefined
  const gp = latest.gamesPlayed
  const points =
    latest.ev.goals + latest.pp.goals + latest.pk.goals +
    latest.ev.assists + latest.pp.assists + latest.pk.assists
  const shots = latest.shotsAgainst
  return {
    gamesPlayed: gp,
    points,
    savePct: shots > 0 ? latest.saves / shots : undefined,
    toiPerGame: gp > 0 ? (latest.ev.timeOnIce + latest.pp.timeOnIce + latest.pk.timeOnIce) / gp : undefined,
  }
}

/**
 * Roll retirements. Retirees are removed from their team's roster array but
 * stay in the players map so history screens keep working — the caller is
 * responsible for excluding returned ids from future passes.
 *
 * Two exits, and a player takes whichever is likelier: the age hazard above
 * (33+), and the fringe washout (28+, sub-replacement). Neither is ever a
 * certainty before the mid-40s.
 */
export function processRetirements(args: {
  players: Map<PlayerId, Player>
  teams: Map<TeamId, Team>
  year: number
  rng: Rng
  /** Optional: the season just finished, which `p.stats` does not yet hold at
   *  rollover time. Absent → fall back to his most recent recorded season. */
  form?: (p: Player) => RetirementForm | undefined
  /** Men who have just committed to play on: an extension starting this summer. They still
   *  roll, so the draw order is unchanged, but they do not retire on a deal they never played. */
  stayingOn?: ReadonlySet<string>
  /** Men who tell their club first: drawn like everybody else, but named in `held` and left where they are
   *  until the career layer has settled it (retirementTalk.ts). */
  hold?: (p: Player) => boolean
}): { retired: PlayerId[]; held: PlayerId[] } {
  const { players, teams, rng } = args

  const teamOf = new Map<PlayerId, Team>()
  for (const team of teams.values()) {
    for (const pid of team.roster) teamOf.set(pid, team)
  }

  const retired: PlayerId[] = []
  const held: PlayerId[] = []
  const retire = (p: Player): void => {
    retired.push(p.id)
    // First-class retirement marker: frozen from future aging/dev passes and
    // excluded from the free-agent pool rebuild, so a retiree never silently
    // reappears or gets processed again. (offseason.ts / career.ts read this.)
    p.retiredYear = args.year
    const team = teamOf.get(p.id)
    if (team) team.roster = team.roster.filter((id) => id !== p.id)
  }
  for (const p of players.values()) {
    if (p.retiredYear !== undefined) continue // already retired — never re-process
    if (p.age < WASHOUT_MIN_AGE) continue
    const ovr = overall(p.composites, p.position)
    const washout = p.contract.yearsRemaining >= 2 ? 0 : washoutProbability(p.age, ovr)
    const byAge =
      p.age >= RETIREMENT_MIN_AGE
        ? retirementProbability({
            age: p.age,
            ovr,
            position: p.position,
            role: p.role,
            yearsRemaining: p.contract.yearsRemaining,
            form: args.form ? args.form(p) : retirementFormFromStats(p),
            injuryGamesRemaining: p.injuryStatus ? clubGamesInDays(p.injuryStatus.gamesRemaining) : undefined,
            injuryProneness: p.injuryProneness,
          })
        : 0
    if (rng.chance(Math.max(byAge, washout)) && !args.stayingOn?.has(p.id as string)) {
      if (args.hold?.(p)) held.push(p.id)
      else retire(p)
    }
  }
  return { retired, held }
}

/* ────────────────────────── draft classes ────────────────────────── */

const FORWARD_ROLES: PlayerRole[] = ['sniper', 'playmaker', 'twoWay', 'powerForward', 'enforcer']
const FORWARD_ROLE_WEIGHTS = [3, 3, 3, 2, 1]
const DEFENSE_ROLES: PlayerRole[] = ['offensiveD', 'shutdownD', 'stayAtHomeD']

function weightedRole(rng: Rng, roles: PlayerRole[], weights: number[]): PlayerRole {
  const total = weights.reduce((a, b) => a + b, 0)
  let r = rng.float(0, total)
  for (let i = 0; i < roles.length; i++) {
    r -= weights[i]
    if (r <= 0) return roles[i]
  }
  return roles[roles.length - 1]
}

/** ~8 forwards : 4 defensemen : 1.5 goalies. */
function prospectPosition(rng: Rng): Position {
  const r = rng.float(0, 13.5)
  if (r < 8) return rng.chance(1 / 3) ? 'C' : 'W'
  if (r < 12) return 'D'
  return 'G'
}

/** One attribute drawn around the prospect's current caliber. */
const prospectAttr = (rng: Rng, caliber: number, spread = 6): number =>
  clampRating(rng.normal(caliber, spread))

/** Mirrors data/generate.ts construction so prospects are well-formed. */
function makeProspectAttributes(rng: Rng, caliber: number, position: Position): RawAttributes {
  const raw: RawAttributes = {
    technical: {
      wristShot: prospectAttr(rng, caliber),
      slapShot: prospectAttr(rng, caliber),
      stickhandling: prospectAttr(rng, caliber),
      passing: prospectAttr(rng, caliber),
      deflections: prospectAttr(rng, caliber),
      faceoffs: prospectAttr(rng, position === 'C' ? caliber + 5 : caliber - 10)
    },
    physical: {
      speed: prospectAttr(rng, caliber),
      acceleration: prospectAttr(rng, caliber),
      strength: prospectAttr(rng, caliber - 5),
      balance: prospectAttr(rng, caliber),
      stamina: prospectAttr(rng, caliber),
      agility: prospectAttr(rng, caliber),
      height: clampRating(rng.normal(50, 15))
    },
    mental: {
      offensiveIQ: prospectAttr(rng, caliber),
      defensiveIQ: prospectAttr(rng, caliber),
      positioning: prospectAttr(rng, caliber),
      vision: prospectAttr(rng, caliber),
      aggression: clampRating(rng.normal(50, 18)),
      composure: prospectAttr(rng, caliber),
      workRate: prospectAttr(rng, caliber),
      discipline: clampRating(rng.normal(55, 18)),
      anticipation: prospectAttr(rng, caliber)
    },
    defensive: {
      checking: prospectAttr(rng, caliber),
      shotBlocking: prospectAttr(rng, caliber),
      stickChecking: prospectAttr(rng, caliber),
      takeaway: prospectAttr(rng, caliber)
    }
  }
  if (position === 'G') {
    const g: GoalieAttributes = {
      reflexes: prospectAttr(rng, caliber),
      positioningG: prospectAttr(rng, caliber),
      reboundControl: prospectAttr(rng, caliber),
      glove: prospectAttr(rng, caliber),
      blocker: prospectAttr(rng, caliber),
      recovery: prospectAttr(rng, caliber),
      puckHandlingG: prospectAttr(rng, caliber - 8)
    }
    raw.goalie = g
  }
  return raw
}

/**
 * Prospect ceilings: one per-player upside roll, power-skewed so most picks
 * are modest (busts) and a rare few are generational, then per-attribute
 * variation around it. Always ≥ current.
 */
function makeProspectPotential(rng: Rng, current: RawAttributes): RawAttributes {
  const upside = 4 + Math.pow(rng.next(), 2.4) * 48
  const bump = (v: number): number => clampRating(v + upside * rng.float(0.55, 1.1))
  const bumpGroup = <T extends object>(g: T): T =>
    Object.fromEntries(Object.entries(g).map(([k, v]) => [k, bump(v as number)])) as T
  const pot: RawAttributes = {
    technical: bumpGroup(current.technical),
    physical: bumpGroup(current.physical),
    mental: bumpGroup(current.mental),
    defensive: bumpGroup(current.defensive)
  }
  if (current.goalie) pot.goalie = bumpGroup(current.goalie)
  return pot
}

function makeProspect(rng: Rng, id: PlayerId, year: number): Player {
  const position = prospectPosition(rng)
  const caliber = Math.min(60, Math.max(30, rng.normal(45, 7)))
  const raw = makeProspectAttributes(rng, caliber, position)
  const role: PlayerRole =
    position === 'G'
      ? 'starter'
      : position === 'D'
        ? rng.pick(DEFENSE_ROLES)
        : weightedRole(rng, FORWARD_ROLES, FORWARD_ROLE_WEIGHTS)
  const contract: Contract = {
    salary: 900000,
    yearsRemaining: 0,
    expiryYear: year,
    noTradeClause: false,
    twoWay: true
  }
  return {
    id,
    name: `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`,
    age: rng.range(17, 18),
    position,
    handedness: rng.chance(0.65) ? 'L' : 'R',
    role,
    ratings: raw,
    potential: makeProspectPotential(rng, raw),
    composites: computeComposites(raw, role, position),
    personality: rollPersonality(rng),
    contract,
    stats: [],
    fatigue: 0,
    morale: rng.range(50, 80),
    injuryStatus: null,
    form: 0
  }
}

/**
 * Generate a draft class: ages 17–18, modest current ability, high and varied
 * potential. Prospects are ranked by scouting consensus — true potential plus
 * rng noise — so the first overall pick is not always the actual best player.
 */
export function generateDraftClass(args: {
  year: number
  count: number
  rng: Rng
  nextPlayerNumber: () => number
}): { players: Player[]; draftClass: DraftClass } {
  const { year, count, rng, nextPlayerNumber } = args

  const players: Player[] = []
  for (let i = 0; i < count; i++) {
    const p = makeProspect(rng, asPlayerId('p' + nextPlayerNumber()), year)
    dressProspect(p, year)
    players.push(p)
  }

  const consensus = players.map((p, i) => ({
    playerId: p.id,
    index: i,
    score: overall(computeComposites(p.potential, p.role, p.position), p.position) + rng.normal(0, 4)
  }))
  consensus.sort((a, b) => b.score - a.score || a.index - b.index)
  const prospects: DraftProspect[] = consensus.map((c, i) => ({ playerId: c.playerId, rank: i + 1 }))

  return { players, draftClass: { year, prospects } }
}

/**
 * Build a draft class from REAL, already-existing draft-eligible players (the
 * imported junior/college/European prospects living in the wider-world
 * competitions) rather than generating fictional ones. Ranks them by the same
 * scouting-consensus formula `generateDraftClass` uses — true potential plus
 * rng noise, so the top board slot isn't always the genuine best — and keeps
 * the top `count` to match the generated class size (the rest stay in junior,
 * undrafted / re-entry eligible next year). Creates no new players.
 */
export function buildDraftClassFromPlayers(args: {
  year: number
  eligible: Player[]
  count: number
  rng: Rng
  /**
   * Signed value-point bonus for what a prospect has DONE (see
   * `productionRankBonus`) — NHLe-translated so leagues are comparable. Without
   * it this ordering is pure hidden potential, which is how a 141-point
   * 18-year-old came out ranked #60 on draft day. Omitted → tools-only (keeps the
   * generated-league path, which has no feeder-league stat lines, unchanged).
   */
  productionOf?: (p: Player) => number
}): DraftClass {
  const { year, eligible, count, rng, productionOf } = args
  // Production counts against a man's own position. Read raw, a normal junior year
  // is a negative bonus, so goalies (no scoring line, bonus 0) took a third to a
  // half of every class, and defencemen, whose par sits lower, most of round one.
  const groupOf = (p: Player): 'F' | 'D' => (p.position === 'D' ? 'D' : 'F')
  const middleOf = (group: 'F' | 'D'): number => {
    if (!productionOf) return 0
    const bonuses = eligible.filter((p) => p.position !== 'G' && groupOf(p) === group).map(productionOf).sort((a, b) => a - b)
    return bonuses[Math.floor(bonuses.length / 2)] ?? 0
  }
  const middle = { F: middleOf('F'), D: middleOf('D') }
  const standing = (p: Player): number => (productionOf && p.position !== 'G' ? productionOf(p) - middle[groupOf(p)] : 0)
  const consensus = eligible.map((p, i) => {
    // The same goalie fade the public board applies.
    const score = overall(computeComposites(p.potential, p.role, p.position), p.position) * positionFactor(p.position)
      + standing(p)
      // The shared blind spot: the market's order carries what every club misreads.
      + sharedMisread(p, overall(computeComposites(p.potential, p.role, p.position), p.position))
      + rng.normal(0, 4)
    // A kid the whole market misreads goes where a depth pick reads. The class
    // order and the public board share this read (overlookedRead).
    const read = productionOf ? overlookedRead(p.id as string, productionOf(p)) : null
    return { playerId: p.id, index: i, score: read === null ? score : Math.min(score, read) }
  })
  consensus.sort((a, b) => b.score - a.score || a.index - b.index)
  const prospects: DraftProspect[] = consensus
    .slice(0, Math.max(0, count))
    .map((c, i) => ({ playerId: c.playerId, rank: i + 1 }))
  return { year, prospects }
}

/* ────────────────────────── draft order & AI picks ────────────────────────── */

/**
 * Build the draft board for one year: picks ordered by round, then by the
 * ORIGINAL team's position in the worst-first standings (traded picks keep the
 * original slot; the owner makes the selection). Picks for other years or
 * rounds beyond `rounds` are ignored.
 */
export function buildDraftOrder(args: {
  year: number
  rounds: number
  picks: DraftPick[]
  standingsWorstFirst: TeamId[]
  /** The order for rounds two and later, when it differs from the first
   *  round's (the lottery moves first-round picks only). */
  laterRoundsWorstFirst?: TeamId[]
}): DraftState {
  const { year, rounds, picks, standingsWorstFirst } = args
  const slot = new Map<TeamId, number>(standingsWorstFirst.map((t, i) => [t, i]))
  const later = new Map<TeamId, number>((args.laterRoundsWorstFirst ?? standingsWorstFirst).map((t, i) => [t, i]))
  const slotOf = (teamId: TeamId, round = 1): number => (round === 1 ? slot : later).get(teamId) ?? Number.MAX_SAFE_INTEGER

  const order = picks
    .filter((p) => p.year === year && p.round >= 1 && p.round <= rounds)
    .slice()
    .sort((a, b) => a.round - b.round || slotOf(a.originalTeamId, a.round) - slotOf(b.originalTeamId, b.round))

  return { year, order, selections: [] }
}

/** Places at which a club's board noise counts whole. */
export const BOARD_NOISE_FULL = 48
/** What is left of it on the very first name. */
export const BOARD_NOISE_TOP = 0.08

/**
 * How much of a club's places-worth of noise (its department's misses, its GM's
 * taste, its needs) applies to a kid it has at `place`. The first names of a class
 * are far apart and the sixtieth and the seventieth are not, so ten places of
 * disagreement is nothing in the third round and absurd at first overall. Until
 * 2026-12-23 the same ten places applied everywhere: kids the book had 57th and
 * 106th went in the first six picks, and the first three picks were no better than
 * the next seven (docs/SCOUTING-FUN.md).
 */
export function boardNoiseScale(place: number): number {
  return Math.min(1, Math.max(BOARD_NOISE_TOP, place / BOARD_NOISE_FULL))
}

/**
 * AI pick: best-player-available, biased by team need and with the occasional
 * reach a few spots down the board. `needBonus` (0+, optional) nudges a prospect
 * UP the board when his position is thin in the drafting org — it shifts the
 * effective rank by a few spots so a club fills holes without passing on a
 * clearly superior talent. Omitted → pure BPA-with-reach (unchanged).
 */
export function aiSelectProspect(args: {
  remaining: DraftProspect[]
  rng: Rng
  needBonus?: (p: DraftProspect) => number
  /** Per-club board variance (rank nudge, + = this club is higher on him). Lets
   *  each org keep its own slightly different board instead of all AI sharing the
   *  public consensus. Deterministic per (team, prospect). Omitted → consensus. */
  boardBias?: (p: DraftProspect) => number
}): DraftProspect {
  const { remaining, rng, needBonus, boardBias } = args
  const eff = (p: DraftProspect): number =>
    p.rank - (needBonus ? needBonus(p) : 0) - (boardBias ? boardBias(p) : 0)
  const board = [...remaining].sort((a, b) => eff(a) - eff(b) || a.rank - b.rank)
  // Mostly take the best available (need-adjusted); occasionally reach a spot or
  // two, rarely further. Real GMs don't routinely pass on the clear top of their
  // board — keep reaches shallow so AI picks read as sane.
  let i = 0
  while (i < board.length - 1 && i < 4 && rng.chance(0.22)) i++
  // The same goes for a reach: a club that has a kid third does not wander down to its seventh.
  while (i > 0 && eff(board[i]!) > eff(board[0]!) + 1 + Math.max(0, eff(board[0]!)) * 0.3) i--
  return board[i]
}
