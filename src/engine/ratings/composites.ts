/**
 * Raw attributes → composite ratings (docs/ARCHITECTURE.md §3).
 *
 * The sim engine NEVER reads raw attributes — it reads the composites this
 * module produces. That indirection is the whole point: calibration re-tunes
 * these weights without touching the sim loop.
 *
 * All weights here are first-pass estimates. The calibration harness (build
 * step #5) will overwrite the COEFFICIENTS table with data-fit values; keep the
 * shape stable so that swap is a data change, not a code change.
 */
import type {
  CompositeRatings,
  RawAttributes,
  Rating
} from '@domain'
import type { PlayerRole, Position } from '@domain'

type Flat = Record<string, number>

/** Flatten the grouped raw attributes into one lookup for weighted sums. */
function flatten(raw: RawAttributes): Flat {
  const f: Flat = {
    ...raw.technical,
    ...raw.physical,
    ...raw.mental,
    ...raw.defensive
  }
  if (raw.goalie) Object.assign(f, raw.goalie)
  return f
}

/** Weighted average of named attributes; missing attrs count as 0 weight. */
function weighted(flat: Flat, weights: Record<string, number>): Rating {
  let sum = 0
  let total = 0
  for (const key in weights) {
    const w = weights[key]
    const v = flat[key]
    if (v === undefined) continue
    sum += v * w
    total += w
  }
  return total === 0 ? 0 : sum / total
}

const clamp = (v: number): Rating => (v < 0 ? 0 : v > 100 ? 100 : v)

/**
 * penaltyProne needs signed terms (discipline lowers it, aggression raises it),
 * which a normalized weighted average can't express — so it has its own formula
 * centered on 50 (league-average tendency).
 */
function penaltyProneFrom(flat: Flat): Rating {
  const aggression = flat.aggression ?? 50
  const discipline = flat.discipline ?? 50
  const composure = flat.composure ?? 50
  return clamp(50 + 0.6 * (aggression - 50) - 0.6 * (discipline - 50) - 0.2 * (composure - 50))
}

/**
 * Per-composite attribute weights. Each composite is a weighted average of the
 * raw attributes that feed it. Tune via calibration.
 */
const SKATER_WEIGHTS: Record<keyof CompositeRatings, Record<string, number>> = {
  scoring: { wristShot: 3, slapShot: 2, deflections: 1, offensiveIQ: 2, composure: 1, anticipation: 1 },
  playmaking: { passing: 3, vision: 3, offensiveIQ: 2, stickhandling: 1 },
  puckControl: { stickhandling: 3, balance: 2, agility: 1, composure: 1 },
  faceoffWin: { faceoffs: 4, strength: 1, anticipation: 1 },
  hitting: { checking: 3, strength: 2, aggression: 2, speed: 1 },
  blocking: { shotBlocking: 4, defensiveIQ: 1, workRate: 1, positioning: 1 },
  takeaway: { takeaway: 3, stickChecking: 2, anticipation: 2, defensiveIQ: 1 },
  penaltyProne: {}, // computed by penaltyProneFrom() — needs signed terms
  goaltending: {}, // skaters have no goaltending
  skating: { speed: 3, acceleration: 2, agility: 2, balance: 1, stamina: 1 },
  defensiveZone: { defensiveIQ: 3, positioning: 2, stickChecking: 1, shotBlocking: 1, anticipation: 1 }
}

const GOALIE_WEIGHTS: Record<string, number> = {
  reflexes: 3,
  positioningG: 3,
  glove: 2,
  blocker: 2,
  reboundControl: 2,
  recovery: 2,
  composure: 1,
  anticipation: 1
}

/**
 * An imported goalie's game rating has to start where the source DB rates him.
 * EHM's goalie attributes are noisy against its own ability number (rebound control
 * and composure barely track it; a whole column can be a 35), and the goaltending
 * composite is a plain average of those few numbers, so a 94 can read 81 and a 66
 * can read 78. Every composite is a normalised weighted average, so adding one
 * delta to every attribute that feeds it moves it by that delta: shift the set
 * until the composite meets the rating. Style survives (a glove goalie stays one).
 * Mutates `raw`. A generated goalie is built flat at his caliber and never needs it.
 */
export function alignGoalieToRating(raw: RawAttributes, rating: Rating): void {
  if (!raw.goalie) return
  for (let i = 0; i < 6; i++) {
    const delta = Math.round(rating - weighted(flatten(raw), GOALIE_WEIGHTS))
    if (delta === 0) return
    for (const key in GOALIE_WEIGHTS) {
      if (key in raw.goalie) {
        const k = key as keyof typeof raw.goalie
        raw.goalie[k] = clampAttr(raw.goalie[k] + delta)
      } else if (key in raw.mental) {
        const k = key as keyof typeof raw.mental
        raw.mental[k] = clampAttr(raw.mental[k] + delta)
      }
    }
  }
}

const clampAttr = (v: number): Rating => (v < 1 ? 1 : v > 99 ? 99 : v)

/**
 * Role modifiers: additive nudges (in rating points) applied after the weighted
 * base. They express how a role emphasizes certain composites — a sniper shoots
 * better than their raw attributes alone suggest, a shutdown D defends better.
 */
const ROLE_MODIFIERS: Partial<Record<PlayerRole, Partial<CompositeRatings>>> = {
  sniper: { scoring: 6, playmaking: -2 },
  playmaker: { playmaking: 6, scoring: -1 },
  twoWay: { defensiveZone: 4, takeaway: 3 },
  powerForward: { hitting: 5, scoring: 2, puckControl: -1 },
  enforcer: { hitting: 8, penaltyProne: 6, scoring: -6, playmaking: -4 },
  offensiveD: { scoring: 4, playmaking: 4, defensiveZone: -3 },
  shutdownD: { defensiveZone: 6, takeaway: 4, blocking: 3, scoring: -4 },
  stayAtHomeD: { blocking: 5, defensiveZone: 4, hitting: 3, scoring: -5, playmaking: -4 }
}

const emptyComposites = (): CompositeRatings => ({
  scoring: 0,
  playmaking: 0,
  puckControl: 0,
  faceoffWin: 0,
  hitting: 0,
  blocking: 0,
  takeaway: 0,
  penaltyProne: 0,
  goaltending: 0,
  skating: 0,
  defensiveZone: 0
})

/**
 * Compute the composite ratings the sim reads from a player's raw attributes,
 * role, and position. Cache the result on the Player (Player.composites) and
 * recompute only when raw attributes change.
 */
export function computeComposites(
  raw: RawAttributes,
  role: PlayerRole,
  position: Position
): CompositeRatings {
  const flat = flatten(raw)
  const out = emptyComposites()

  if (position === 'G') {
    out.goaltending = clamp(weighted(flat, GOALIE_WEIGHTS))
    // A goalie's skating still matters a little for puck-handling/positioning.
    out.skating = clamp(weighted(flat, SKATER_WEIGHTS.skating) * 0.6)
    return out
  }

  for (const key in SKATER_WEIGHTS) {
    const k = key as keyof CompositeRatings
    out[k] = weighted(flat, SKATER_WEIGHTS[k])
  }
  out.penaltyProne = penaltyProneFrom(flat)

  const mods = ROLE_MODIFIERS[role]
  if (mods) {
    for (const key in mods) {
      const k = key as keyof CompositeRatings
      out[k] += mods[k] as number
    }
  }

  for (const key in out) {
    const k = key as keyof CompositeRatings
    out[k] = clamp(out[k])
  }
  return out
}

/**
 * Single 0–100 overall summarising a player, for sorting rosters and depth
 * charts. Position-aware. Not read by the sim — UI/roster convenience only.
 */
export function overall(c: CompositeRatings, position: Position): Rating {
  if (position === 'G') return Math.round(c.goaltending)
  if (position === 'D') {
    return Math.round(
      0.30 * c.defensiveZone +
        0.18 * c.skating +
        0.15 * c.takeaway +
        0.12 * c.blocking +
        0.13 * c.playmaking +
        0.12 * c.scoring
    )
  }
  // Forwards.
  return Math.round(
    0.30 * c.scoring +
      0.25 * c.playmaking +
      0.18 * c.skating +
      0.12 * c.puckControl +
      0.15 * c.defensiveZone
  )
}

/**
 * Canonical star rating (0.5–5, half steps) from a 0–100 overall, calibrated to
 * the real NHL overall distribution (median regular ≈ 70):
 *
 *   1★  below NHL level (junior / deep minors)
 *   2★  farm / development-team calibre (AHL)
 *   3★  a run-of-the-mill NHL regular
 *   4★  a good NHL player (top-six / top-four)
 *   5★  a great, league-driving talent
 *
 * Use this everywhere stars are shown so current/potential ratings share one scale.
 */
export function overallToStars(overall: number): number {
  const o = overall
  if (o >= 88) return 5
  if (o >= 82) return 4.5
  if (o >= 76) return 4
  if (o >= 71) return 3.5
  if (o >= 64) return 3
  if (o >= 57) return 2.5
  if (o >= 50) return 2
  if (o >= 43) return 1.5
  if (o >= 36) return 1
  return 0.5
}

/**
 * Authoritative display rating (0–100). When the player carries a source-DB
 * `baseOverall` (a properly-weighted rating that captures intangibles the
 * composite formula under-values), anchor to it — mostly the DB rating, with a
 * minority pull from the live composites so development/aging still move it.
 * Generated players (no baseOverall) fall back to the composite overall.
 *
 * This is why a 38-year-old franchise centre still reads as elite: his DB rating
 * stays high even though the composite formula would dock him for declined
 * defensive/positional numbers.
 */
export function ratedOverall(p: {
  composites: CompositeRatings
  position: Position
  baseOverall?: number
}): number {
  const computed = overall(p.composites, p.position)
  if (p.baseOverall === undefined) return computed
  return Math.round(0.7 * p.baseOverall + 0.3 * computed)
}

/**
 * The source-DB rating is where a man started, not where he stays. `ratedOverall`
 * leans 70% on `baseOverall`, so an anchor nothing ever moved held every imported
 * man near his import-day number for life: a kid could not climb out of it and a
 * veteran could not fall out of it. Call this whenever the composites change, with
 * the computed overall from before the change. The anchor takes the same step,
 * up to his ceiling. A man's lift over the composite formula (the intangibles it
 * under-reads) survives the move.
 */
export function moveRatingAnchor(p: {
  composites: CompositeRatings
  position: Position
  baseOverall?: number
  basePotential?: number
}, before: number): void {
  if (p.baseOverall === undefined) return
  const delta = overall(p.composites, p.position) - before
  if (delta < 0) p.baseOverall = Math.max(1, p.baseOverall + delta)
  else if (delta > 0) p.baseOverall = liftAnchor(p.baseOverall, delta, p.basePotential)
}

/** Share of the distance a young man's anchor closes on his composites each summer. */
const YOUTH_ANCHOR_CATCHUP = 0.35

/**
 * A young import's DB rating reads below what he can already do: the composites
 * come from his attributes, and the sim plays those. Each summer of his development
 * years the anchor closes part of that gap. Never moves it down.
 */
export function closeYouthAnchor(p: {
  composites: CompositeRatings
  position: Position
  baseOverall?: number
  basePotential?: number
}): void {
  if (p.baseOverall === undefined) return
  const gap = overall(p.composites, p.position) - p.baseOverall
  if (gap > 0) p.baseOverall = liftAnchor(p.baseOverall, gap * YOUTH_ANCHOR_CATCHUP, p.basePotential)
}

/** Share of an anchor's lead over the composites that goes each summer. */
const RATING_LIFT_FADE = 0.35

/**
 * The source-DB rating is a starting point, not a permanent edge. Where the anchor
 * sits above what a man's attributes say, part of the lead goes each summer, so an
 * imported veteran and a homegrown kid with the same game end up reading the same.
 * Geometric and stateless: no new field, and a save mid-career carries on from
 * whatever anchor it has. Only ever moves the anchor down, so it can never act on
 * the same man in the same summer as {@link closeYouthAnchor}, which only moves up.
 */
export function fadeRatingLift(p: {
  composites: CompositeRatings
  position: Position
  baseOverall?: number
}): void {
  if (p.baseOverall === undefined) return
  const lead = p.baseOverall - overall(p.composites, p.position)
  if (lead > 0) p.baseOverall -= lead * RATING_LIFT_FADE
}

function liftAnchor(base: number, step: number, ceiling: number | undefined): number {
  return Math.min(base + step, Math.max(base, ceiling ?? base + step))
}

/**
 * Memo for `ratedPotential` — the docstring contract on `computeComposites`
 * ("cache the result … recompute only when raw attributes change") applied to
 * the POTENTIAL side. Ratings composites live on `Player.composites`, but the
 * potential overall was recomputed from scratch on every call — and view
 * builders call it per player, which made the Scouting screens crawl on big
 * imported worlds.
 *
 * Keyed by the potential object's identity (save/load and player creation make
 * fresh objects → fresh cache). Role/position/basePotential are stamped and
 * compared on read, so those changes self-invalidate. The ONLY in-place
 * mutators of a potential object are the two ceiling-drift passes
 * (`inSeasonCeilingDrift`, `driftYouthCeiling`) — both call
 * `invalidatePotentialRating` after writing. Purely a speed structure: a hit
 * returns exactly what the recompute would.
 */
const potentialRatingCache = new WeakMap<RawAttributes, {
  role: PlayerRole
  position: Position
  basePotential: number | undefined
  value: number
}>()

/** Drop the cached potential overall for a potential object mutated in place. */
export function invalidatePotentialRating(potential: RawAttributes): void {
  potentialRatingCache.delete(potential)
}

/**
 * Authoritative potential rating (0–100). Anchors to the source-DB
 * `basePotential` (ceiling) when present; else derives from potential composites.
 */
export function ratedPotential(p: {
  potential: RawAttributes
  role: PlayerRole
  position: Position
  basePotential?: number
}): number {
  const hit = potentialRatingCache.get(p.potential)
  if (hit && hit.role === p.role && hit.position === p.position && hit.basePotential === p.basePotential) {
    return hit.value
  }
  const computed = overall(computeComposites(p.potential, p.role, p.position), p.position)
  const value = p.basePotential === undefined ? computed : Math.round(0.7 * p.basePotential + 0.3 * computed)
  potentialRatingCache.set(p.potential, { role: p.role, position: p.position, basePotential: p.basePotential, value })
  return value
}

/**
 * Age-aware ceiling (0–100): how good a player can still BECOME, not just his
 * raw potential. Inside the development window (≤20) the full ceiling stands;
 * from 21–24 the remaining upside fades; from 25 on a player has reached his
 * level, so his ceiling is simply his current ability. This stops a 30-year-old
 * fourth-liner from projecting growth into a "middle-six key player".
 */
/**
 * Optimism added to a young player's ceiling for the intangibles that history
 * shows drive over-achievement of raw rating: a strong work ethic / drive /
 * professionalism, and draft pedigree. Fades out by 25 (the bet is on growth).
 * Returns 0–~5 overall points.
 */
export function upsideBias(p: {
  age: number
  personality?: { determination?: number; professionalism?: number }
  ratings?: { mental?: { workRate?: number } }
  draftRound?: number
}): number {
  if (p.age > 24) return 0
  const det = p.personality?.determination ?? 10       // 1–20
  const prof = p.personality?.professionalism ?? 10     // 1–20
  const workRate = p.ratings?.mental?.workRate ?? 50    // 0–100
  const drive = (det / 20 + prof / 20 + workRate / 100) / 3 // 0–1
  let bias = Math.max(0, drive - 0.5) * 8               // reward only above-average drive, 0–4
  if (p.draftRound === 1) bias += 1.5
  else if (p.draftRound === 2) bias += 0.5
  const youthMult = p.age <= 19 ? 1 : p.age <= 21 ? 0.85 : p.age <= 23 ? 0.6 : 0.35
  return Math.round(bias * youthMult)
}

export function agedPotential(p: {
  composites: CompositeRatings
  potential: RawAttributes
  role: PlayerRole
  position: Position
  age: number
  baseOverall?: number
  basePotential?: number
  personality?: { determination?: number; professionalism?: number }
  ratings?: { mental?: { workRate?: number } }
  draftRound?: number
  /** Development pace in years (engine/league/devPath.ts); a late developer's window stays open longer. */
  devPace?: number
}): number {
  const cur = ratedOverall(p)
  const ceiling = Math.min(99, Math.max(cur, ratedPotential(p) + upsideBias(p)))
  // Through 24 a player still has the runway to reach his ceiling; from 25 the
  // window to fill untapped potential closes, fully gone by 31 (he's at/past
  // peak and starting to decline). The window runs on his development age: a
  // late developer of 25 is still where a typical 23-year-old is.
  if (p.age >= 31) return cur
  const devAge = p.age - (p.devPace ?? 0)
  if (devAge <= 24) return ceiling
  const frac = Math.max(0, Math.min(1, (31 - devAge) / 6)) // 25 → 0.83 … 30 → 0.17
  return Math.round(cur + (ceiling - cur) * frac)
}
