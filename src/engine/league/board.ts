/**
 * Owner / Board Expectations — the franchise drama engine.
 *
 * Models the owner's mandate, the board's confidence in the GM, patience
 * that depletes under prolonged failure, and an end-of-season verdict that
 * can result in a firing.
 *
 * Design rules (mirrors the rest of the story layer):
 *   - Pure functions, no side effects, no wall-clock, no unseeded randomness.
 *   - All state is JSON-safe (no Maps, no classes, no functions).
 *   - Returns news-seed objects; the career layer pushes them.
 *   - Deterministic: same inputs → same outputs (confidence mutations are
 *     arithmetic; news emission is threshold-gated, not probabilistic).
 *   - Ruleset-aware: season length, league size passed as arguments, never
 *     hardcoded.
 */

import { seasonLabel } from '@engine/shared/seasonLabel'
import type { Rng } from '@engine/shared/rng'
import type { NewsCategory } from '@domain/news'
import type { RebuildPlan, PlanLogEntry } from './rebuildPlan'
import { spokenRank } from './tiers'

/* ─────────────────────────────────────────────────────────── types ── */

export type Mandate =
  | 'cupOrBust'
  | 'contend'
  | 'makePlayoffs'
  | 'competeRespectably'
  | 'developYouth'
  | 'rebuild'
  | 'cutCosts'

/** Short, human-readable label for each mandate — for headlines/chips. The
 *  full sentence lives in `mandateText`; this is the enum's display name so we
 *  never surface a raw code like "developYouth" to the player. */
export const MANDATE_LABEL: Record<Mandate, string> = {
  cupOrBust: 'Win the Cup',
  contend: 'Contend',
  makePlayoffs: 'Make the playoffs',
  competeRespectably: 'Compete respectably',
  developYouth: 'Develop the youth',
  rebuild: 'Rebuild',
  cutCosts: 'Cut costs',
}

export interface BoardState {
  mandate: Mandate
  /** One-line human-readable mandate statement. */
  mandateText: string
  /** Expected league finish (1 = best). */
  targetRank: number
  /** Board's confidence in the GM, 0–100. */
  confidence: number
  /**
   * Board's patience for underperformance, 0–100.
   * Depletes when the team misses expectations; can't be restored.
   */
  patience: number
  /** Year in which the GM was fired, or null if still employed. */
  firedAtYear: number | null
  /** Number of formal ultimatums issued to the GM this tenure. */
  warnings: number
  /** Set when ownership has signed off on a rebuild this season: a losing finish
   *  can't get the GM fired (they knew the plan). Consumed at the season review,
   *  so the GM re-declares each year. Absent/false = normal expectations. */
  rebuildSanctioned?: boolean
  /** Consecutive seasons ending 'missed' or 'failed' BEFORE the current one.
   *  This is what makes a firing about a TREND rather than a single bad year —
   *  see seasonReview. Carried across seasons by setSeasonMandate; absent on
   *  older saves and read as 0. (Playtest 2026-08-26 §E3.) */
  missStreak?: number
  /** The rebuild plan the owner agreed: its length, marks and clock (rebuildPlan.ts). Carried
   *  across Septembers by the career layer; absent = no plan. */
  plan?: RebuildPlan
  /** Plans that ended (climbed, fired, or left behind), oldest first. */
  planLog?: PlanLogEntry[]
  /** The club's points last season, for the plan's "points rising" mark. */
  lastSeasonPoints?: number
}

export interface NewsSeed {
  category: NewsCategory
  headline: string
  body: string
  teamId?: string
  playerId?: string
}

/* ─────────────────────────────────────────── internal helpers ── */

/** Derive a mandate from the team's projected strength rank within the league. */
function mandateFromRank(
  strengthRank: number,
  n: number,
  marketSize: number | undefined,
  wonCupLastYear: boolean,
  rng: Rng,
): Mandate {
  const pctFromTop = (strengthRank - 1) / Math.max(1, n - 1) // 0 = best, 1 = worst

  // Defending cup champions always get cup-or-bust from a big market.
  if (wonCupLastYear && pctFromTop <= 0.25) return 'cupOrBust'

  // Top tier (top ~20 %): either cupOrBust or contend based on market.
  if (pctFromTop <= 0.20) {
    // Big market or small noise from rng → cupOrBust vs contend
    if ((marketSize ?? 2) >= 3 || rng.chance(0.4)) return 'cupOrBust'
    return 'contend'
  }

  // Contenders (20–40 %): contend or makePlayoffs
  if (pctFromTop <= 0.40) {
    if (rng.chance(0.55)) return 'contend'
    return 'makePlayoffs'
  }

  // Middle (40–60 %): makePlayoffs or competeRespectably
  if (pctFromTop <= 0.60) {
    if (rng.chance(0.60)) return 'makePlayoffs'
    return 'competeRespectably'
  }

  // Lower tier (60–80 %): competeRespectably or developYouth/cutCosts
  if (pctFromTop <= 0.80) {
    if (rng.chance(0.50)) return 'competeRespectably'
    if ((marketSize ?? 2) <= 1) return 'cutCosts'
    return 'developYouth'
  }

  // Bottom tier (80–100 %): rebuild, developYouth, or cutCosts
  if ((marketSize ?? 2) <= 1 && rng.chance(0.35)) return 'cutCosts'
  if (rng.chance(0.55)) return 'rebuild'
  return 'developYouth'
}

/** Build a short mandate statement for the news / UI. */
export function mandateText(mandate: Mandate, targetRank: number, n: number): string {
  const qual = ordinalShort(targetRank)
  switch (mandate) {
    case 'cupOrBust':
      return 'Anything short of a championship is failure.'
    case 'contend':
      return `We expect this team to contend — a top-${Math.min(targetRank + 1, Math.ceil(n * 0.3))} finish is the floor.`
    case 'makePlayoffs':
      return `Get this team into the playoffs. A ${qual}-place finish or better is the goal.`
    case 'competeRespectably':
      return `Compete hard, finish around ${qual} in the league, and keep the fanbase engaged.`
    case 'developYouth':
      return `Develop the young core. Results matter less than progress this season.`
    case 'rebuild':
      return `This is a rebuild. Lose with purpose, develop prospects, and set the table for the future.`
    case 'cutCosts':
      return `Keep the payroll lean and the books balanced. On-ice results are secondary.`
  }
}

/** Derive the target rank from a strength rank with a touch of ambition. */
function targetRankFromStrength(
  strengthRank: number,
  n: number,
  mandate: Mandate,
  rng: Rng,
): number {
  // Ambitious mandates aim a bit better than projected.
  let offset = 0
  if (mandate === 'cupOrBust') {
    offset = 0 // always #1
  } else if (mandate === 'contend') {
    offset = rng.int(3) // 0–2 better than strength
  } else if (mandate === 'makePlayoffs') {
    // Aim for just inside the playoff line (top half of the league).
    offset = rng.int(4) - 1 // -1 to +2 (can be slightly worse too)
  } else {
    offset = rng.int(3) - 1 // small noise
  }

  if (mandate === 'cupOrBust') return 1
  const raw = strengthRank - offset
  return Math.max(1, Math.min(n, raw))
}

function ordinalShort(place: number): string {
  const n = spokenRank(place)
  if (n >= 11 && n <= 13) return `${n}th`
  switch (n % 10) {
    case 1: return `${n}st`
    case 2: return `${n}nd`
    case 3: return `${n}rd`
    default: return `${n}th`
  }
}

/* ─────────────────────────────────────── setSeasonMandate ── */

export interface SetSeasonMandateArgs {
  teamStrengthRank: number
  teamsInLeague: number
  marketSize?: number   // 1 = small, 2 = medium, 3 = large (optional, defaults to medium)
  lastYearRank?: number
  wonCupLastYear?: boolean
  rng: Rng
  year: number
  teamId?: string
  teamName?: string
  /** Run of consecutive disappointing seasons carried in from the last review.
   *  Absent on a fresh hire — a new GM starts with a clean sheet, which is
   *  exactly what makes changing clubs worth something. */
  carryMissStreak?: number
  /** How the season is named in the copy ("2026–27"); defaults to `year`'s. */
  seasonLabel?: string
  /** The GM's pitch at his job interview: the board holds him to the plan he
   *  sold (consequences phase 2). Absent → the owner's own read of the roster. */
  pitched?: Mandate
}

export interface SetSeasonMandateResult {
  state: BoardState
  newsSeed: NewsSeed
}

/**
 * Derive the board's mandate and initial state for a new season.
 * Called once at the start of each season.
 */
export function setSeasonMandate(args: SetSeasonMandateArgs): SetSeasonMandateResult {
  const {
    teamStrengthRank,
    teamsInLeague: n,
    marketSize,
    wonCupLastYear = false,
    rng,
    year,
    teamId,
    teamName = 'the team',
  } = args

  const drawnMandate = mandateFromRank(teamStrengthRank, n, marketSize, wonCupLastYear, rng)
  const mandate = args.pitched ?? drawnMandate
  const targetRank = targetRankFromStrength(teamStrengthRank, n, mandate, rng)
  const text = mandateText(mandate, targetRank, n)

  // Confidence starts moderate; owners begin hopeful but not complacent.
  // Cup mandates start higher (pressure + belief); rebuilds start lower
  // (patience-heavy, confidence is irrelevant early).
  let confidence: number
  let patience: number
  switch (mandate) {
    case 'cupOrBust':
      confidence = 65 + rng.int(10)   // 65–74
      patience = 50 + rng.int(20)      // 50–69 — owner is demanding
      break
    case 'contend':
      confidence = 62 + rng.int(12)   // 62–73
      patience = 55 + rng.int(20)      // 55–74
      break
    case 'makePlayoffs':
      confidence = 60 + rng.int(12)   // 60–71
      patience = 60 + rng.int(20)      // 60–79
      break
    case 'competeRespectably':
      confidence = 58 + rng.int(12)   // 58–69
      patience = 65 + rng.int(20)      // 65–84
      break
    case 'developYouth':
      confidence = 55 + rng.int(12)   // 55–66
      patience = 70 + rng.int(20)      // 70–89
      break
    case 'rebuild':
      confidence = 52 + rng.int(12)   // 52–63
      patience = 75 + rng.int(20)      // 75–94
      break
    case 'cutCosts':
      confidence = 50 + rng.int(12)   // 50–61
      patience = 70 + rng.int(20)      // 70–89
      break
  }

  const state: BoardState = {
    mandate,
    mandateText: text,
    targetRank,
    confidence,
    patience,
    firedAtYear: null,
    warnings: 0,
    missStreak: args.carryMissStreak ?? 0,
  }
  // A GM already on a run of bad years does not get his patience meter reset to
  // full every September. Each prior disappointment is money already spent.
  if ((state.missStreak ?? 0) > 0) {
    state.patience = Math.max(10, state.patience - (state.missStreak ?? 0) * 18)
    state.confidence = Math.max(8, state.confidence - (state.missStreak ?? 0) * 10)
  }

  // Preseason board announcement.
  const label = args.seasonLabel ?? seasonLabel(year)
  const headline = `Owner sets the ${label} mandate for ${teamName}: ${MANDATE_LABEL[mandate]}`
  const body = buildMandateBody(text, mandate, targetRank, n, teamName, label)

  const newsSeed: NewsSeed = {
    category: 'league',
    headline,
    body,
    ...(teamId !== undefined ? { teamId } : {}),
  }

  return { state, newsSeed }
}

/** The announcement: who set the bar, what it is, and the finish it means. */
export function buildMandateBody(
  text: string,
  mandate: Mandate,
  targetRank: number,
  n: number,
  teamName: string,
  year: string,
): string {
  const expectation = mandate === 'cupOrBust'
    ? 'only a championship will do'
    : mandate === 'contend' || mandate === 'makePlayoffs'
      ? `a finish around ${ordinalShort(targetRank)} place out of ${n} teams`
      : mandate === 'competeRespectably'
        ? `a respectable ${ordinalShort(targetRank)}-place finish`
        : mandate === 'rebuild' || mandate === 'developYouth'
          ? 'player development and laying the groundwork for the future'
          : 'fiscal responsibility and controlled spending'

  return (
    `The owner has delivered the ${year} marching orders for ${teamName}. ` +
    `"${text}" ` +
    `Management is targeting ${expectation}. ` +
    `The board will monitor progress at regular intervals throughout the season.`
  )
}

/* ─────────────────────────────────────── updateConfidence ── */

export interface UpdateConfidenceArgs {
  state: BoardState
  currentRank: number
  gamesPlayed: number
  totalGames: number
  teamsInLeague: number
  recentForm?: string  // e.g. 'WWLWL', W = win, L = loss; read right-to-left as most-recent-first
}

export interface UpdateConfidenceResult {
  newsSeeds: NewsSeed[]
}

/**
 * Adjust board confidence based on current standing vs target rank.
 * Emits news ONLY at meaningful inflection points to avoid spam.
 * Deterministic — no Rng used.
 */
export function updateConfidence(args: UpdateConfidenceArgs): UpdateConfidenceResult {
  const { state, currentRank, gamesPlayed, totalGames, teamsInLeague: n, recentForm } = args
  if (state.firedAtYear !== null) return { newsSeeds: [] }
  if (gamesPlayed <= 0 || totalGames <= 0) return { newsSeeds: [] }

  const newsSeeds: NewsSeed[] = []

  // How far are we through the season (0–1)?
  const progress = gamesPlayed / totalGames

  // We only update confidence meaningfully after the first quarter.
  if (progress < 0.15) return { newsSeeds: [] }

  // Gap between actual rank and target (positive = ahead of target, negative = behind).
  const rankGap = state.targetRank - currentRank  // positive means doing BETTER than expected

  // How significant is the gap? Scale by number of teams so a 3-rank gap in a
  // 32-team league differs from the same gap in a 16-team league.
  const normGap = rankGap / Math.max(1, n - 1)  // –1 to +1

  // Recent form adjustment: net W–L from the form string.
  let formBonus = 0
  if (recentForm && recentForm.length > 0) {
    const wins = [...recentForm].filter((c) => c === 'W').length
    const losses = [...recentForm].filter((c) => c === 'L').length
    formBonus = (wins - losses) / Math.max(1, recentForm.length) * 5  // up to ±5
  }

  // Confidence delta: scaled by how advanced the season is (more weight late).
  const scaledDelta = normGap * 20 * progress + formBonus
  const delta = Math.round(Math.max(-15, Math.min(15, scaledDelta)))

  const prevConfidence = state.confidence
  state.confidence = Math.max(0, Math.min(100, state.confidence + delta))

  // Patience depletes when we're behind target AND past the halfway mark.
  if (progress >= 0.5 && rankGap < 0) {
    // Deplete patience proportionally to how badly we're underperforming.
    const patienceDrain = Math.round(Math.abs(normGap) * 10 * progress)
    state.patience = Math.max(0, state.patience - patienceDrain)
  }

  // ── Inflection-point news emission ──────────────────────────────────────
  // Emit exactly once per crossing of each threshold, tracked via a bitmask
  // on state. We use the confidence value before and after to detect crossings.

  const prevHigh = prevConfidence >= 80
  const nowHigh = state.confidence >= 80
  const prevHotSeat = prevConfidence < 35
  const nowHotSeat = state.confidence < 35

  // Board praise: crossed up through 80.
  if (!prevHigh && nowHigh) {
    newsSeeds.push({
      category: 'league',
      headline: `Board praises GM as team exceeds expectations`,
      body:
        `The ownership group has issued a glowing vote of confidence after the team's strong ` +
        `performance. Sitting ${ordinalShort(currentRank)} against a target of ` +
        `${ordinalShort(state.targetRank)}, the board says the GM is "doing an exceptional job."`,
    })
  }

  // Hot-seat warning: crossed down through 35.
  if (!prevHotSeat && nowHotSeat && state.warnings < 3) {
    state.warnings++
    state.patience = Math.max(0, state.patience - 10)  // ultimatum costs extra patience
    const urgency = state.warnings === 1 ? 'expressed concern' : state.warnings === 2 ? 'issued a formal warning' : 'delivered an ultimatum'
    newsSeeds.push({
      category: 'league',
      headline: `Board ${urgency}: team must improve or face consequences`,
      body:
        `Ownership has ${urgency} regarding the team's ${ordinalShort(currentRank)} standing — ` +
        `well short of the ${ordinalShort(state.targetRank)} target. ` +
        (state.patience <= 20
          ? `With patience nearly exhausted, the GM's seat is getting hot.`
          : `The board expects a visible turnaround before the season ends.`),
    })
  }

  return { newsSeeds }
}

/* ─────────────────────────────────────────── seasonReview ── */

export type Verdict = 'exceeded' | 'met' | 'missed' | 'failed'

export interface SeasonReviewArgs {
  state: BoardState
  finalRank: number
  madePlayoffs: boolean
  wonCup: boolean
  /** Season year (used for the fired timestamp). */
  year: number
  teamId?: string
  teamName?: string
  /**
   * How many seasons the GM has now completed with THIS club, counting the one
   * being reviewed. 1 = his first year. Defaults to a large number so existing
   * callers and tests that only care about the verdict keep their behaviour.
   */
  seasonsWithClub?: number
  /** League size, for "the basement" (E3). Absent → the old thresholds only. */
  teamsInLeague?: number
  /** Career setting (consequences phase 2): false = the board never dismisses
   *  the GM. It still judges, warns and loses patience. Absent → true. */
  canFire?: boolean
  /** Playoff series the club won this spring. A mandate that names the
   *  playoffs ("a deep playoff run") is judged on them, not on the
   *  regular-season rank. Absent → the rank rule alone (older callers). */
  playoffRoundsWon?: number
  /** The rebuild plan's say (rebuildPlan.ts): past its length the sanctioned-rebuild shield is
   *  gone, and a hot seat with no climb is a firing. Absent → no plan. */
  plan?: { overdue: boolean; fire: boolean }
  /** Promotion and relegation: the club goes up or down on this season. Absent in an ordinary league. */
  tierMove?: 'up' | 'down'
}

export interface SeasonReviewResult {
  verdict: Verdict
  fired: boolean
  /** Job security off and the board would otherwise have fired the GM. */
  spared?: boolean
  newsSeeds: NewsSeed[]
}

/**
 * End-of-season judgment.
 *
 * Verdict derivation by mandate:
 *   - cupOrBust: only wonCup = 'exceeded'; made playoffs = 'missed'; missed playoffs = 'failed'
 *   - contend: finalRank <= targetRank+1 and playoffs = 'met'; much better = 'exceeded'; missed playoffs = 'failed'
 *   - makePlayoffs: madePlayoffs = 'met'; very close to target without = 'missed'; far off = 'failed'
 *   - competeRespectably: finalRank within ±4 of target = 'met'; much better = 'exceeded'; much worse = 'missed'/'failed'
 *   - developYouth / rebuild: can't fail for losing; 'failed' only if management contradicts mandate
 *     (e.g. sold all prospects). We use a simple proxy: bottom-half finish = 'met' for rebuild,
 *     lower half = 'met', top 20% = 'exceeded' (pleasant surprise), top 40% = 'met',
 *     but for rebuild/develop: can't be 'failed' unless patience is already 0.
 *   - cutCosts: judge purely on staying in lower half of standings (not competing = fine).
 *
 * Fired = true when verdict is 'failed' AND (patience <= 20 OR prior warnings).
 */
export function seasonReview(args: SeasonReviewArgs): SeasonReviewResult {
  const { state, finalRank, madePlayoffs, wonCup, year, teamId, teamName = 'the team' } = args

  if (state.firedAtYear !== null) {
    return { verdict: 'failed', fired: false, newsSeeds: [] }
  }

  const newsSeeds: NewsSeed[] = []
  let verdict: Verdict

  switch (state.mandate) {
    case 'cupOrBust': {
      if (wonCup) verdict = 'exceeded'
      else if (madePlayoffs) verdict = 'missed'
      else verdict = 'failed'
      break
    }
    case 'contend': {
      // The mandate reads "a deep playoff run": two series won is exactly
      // that, one is a real run, whatever the regular-season rank said
      // (playtest 2026-12-14: Game 7 of round 2 was judged "GM on notice"
      // off an 8th-place finish).
      const rounds = args.playoffRoundsWon
      if (rounds !== undefined && madePlayoffs && rounds >= 2) {
        verdict = 'exceeded'
      } else if (rounds !== undefined && madePlayoffs && rounds >= 1 && !(finalRank <= Math.max(1, state.targetRank - 2))) {
        verdict = 'met'
      } else if (wonCup || finalRank <= Math.max(1, state.targetRank - 2)) {
        verdict = 'exceeded'
      } else if (madePlayoffs && finalRank <= state.targetRank + 2) {
        verdict = 'met'
      } else if (!madePlayoffs) {
        verdict = 'failed'
      } else {
        // A playoff team that finished well below its billing disappointed; it
        // did not FAIL. (E3 calibration: a 104-point club two points out of a
        // top-2 target was being fired as a 'failed' mandate on its second try.)
        verdict = 'missed'
      }
      break
    }
    case 'makePlayoffs': {
      if (wonCup) {
        verdict = 'exceeded'
      } else if (madePlayoffs && finalRank <= state.targetRank) {
        verdict = 'exceeded'
      } else if (madePlayoffs) {
        verdict = 'met'
      } else if (finalRank <= state.targetRank + 4) {
        verdict = 'missed'
      } else {
        verdict = 'failed'
      }
      break
    }
    case 'competeRespectably': {
      if (madePlayoffs && finalRank <= Math.max(1, state.targetRank - 3)) {
        verdict = 'exceeded'
      } else if (finalRank <= state.targetRank + 4) {
        // Within reach of the target — or BETTER than it. (It used to read
        // |rank - target| <= 4, so a club asked for 23rd that finished 16th
        // without a playoff spot was told it had 'missed' — E3 calibration.)
        verdict = 'met'
      } else if (
        finalRank > state.targetRank + 8 ||
        // The basement, when the owner asked for respectable and never
        // sanctioned a rebuild: 31st against a target of 24th is a failure,
        // not a near miss (E3 — the seed-2029 slide).
        (args.teamsInLeague !== undefined &&
          finalRank > args.teamsInLeague - 3 &&
          state.targetRank <= args.teamsInLeague - 6)
      ) {
        verdict = 'failed'
      } else {
        verdict = 'missed'
      }
      break
    }
    case 'developYouth': {
      // Can't be 'failed' for just losing; rebuild mandates protect the GM.
      // Exceeded = playoffs + young players prominent (we proxy with madePlayoffs).
      if (madePlayoffs) {
        verdict = 'exceeded'
      } else if (finalRank <= state.targetRank + 6 || state.confidence >= 50) {
        verdict = 'met'
      } else if (state.patience <= 0 && state.warnings >= 2) {
        verdict = 'failed'  // even rebuild patience can run out after repeated ultimatums
      } else {
        verdict = 'missed'
      }
      break
    }
    case 'rebuild': {
      // Rebuild: can't fail for losing. Only 'failed' if patience totally exhausted + warnings.
      if (madePlayoffs) {
        verdict = 'exceeded'  // unexpected positive surprise
      } else if (state.confidence >= 45 || state.patience >= 20) {
        verdict = 'met'
      } else if (state.patience <= 0 && state.warnings >= 2) {
        verdict = 'failed'  // board runs out of patience even on a rebuild
      } else {
        verdict = 'missed'
      }
      break
    }
    case 'cutCosts': {
      // Cost-cutting: success is staying below budget (proxied by low spending = final rank in bottom half).
      // We can't check payroll here, so use a simple proxy: avoid total embarrassment.
      if (finalRank <= Math.ceil(state.targetRank * 0.5)) {
        verdict = 'exceeded'  // outperformed budget expectations
      } else if (finalRank <= state.targetRank + 5) {
        verdict = 'met'
      } else if (state.patience <= 0) {
        verdict = 'failed'
      } else {
        verdict = 'missed'
      }
      break
    }
  }

  // Promotion and relegation: going down is a failure unless the board itself expected the bottom; going up never is.
  if (args.tierMove === 'down') verdict = state.targetRank <= 13 ? 'failed' : verdict === 'exceeded' || verdict === 'met' ? 'missed' : verdict
  if (args.tierMove === 'up') verdict = verdict === 'missed' || verdict === 'failed' ? 'met' : 'exceeded'

  // A rebuild is not a licence to lose forever. Five years into the job and
  // still in the basement, even a rebuild/youth mandate reads as a miss: the
  // owner has run out of "next year" (E3 — see docs/PRESSURE-AND-FIRINGS.md).
  if (
    (state.mandate === 'rebuild' || state.mandate === 'developYouth') &&
    verdict === 'met' &&
    (args.seasonsWithClub ?? 0) >= 5 &&
    args.teamsInLeague !== undefined &&
    finalRank > args.teamsInLeague - 3
  ) {
    verdict = 'missed'
  }

  // A board-sanctioned rebuild can't get the GM fired for losing — ownership knew
  // and approved the plan. Soften a failing/missed verdict, then consume the
  // sanction (it must be re-declared each season).
  if (state.rebuildSanctioned && !args.plan?.overdue && (verdict === 'failed' || verdict === 'missed')) {
    verdict = 'met'
  }
  state.rebuildSanctioned = false

  /* ── Firing: a TREND, never a single bad year (Playtest 2026-08-26 §E3) ──
   *
   * The old rule fired on one failed mandate with one warning, which is not how
   * the job works — a GM hired in September is not dismissed the following May
   * because the roster he inherited underperformed. Two conditions now gate it:
   *
   *   TENURE   — never in your first season with a club. You get a year.
   *   SUSTAINED— either last season also disappointed (missStreak), or the board
   *              escalated to a formal ultimatum DURING this season and you
   *              failed anyway. One quiet bad year is not enough.
   *
   * The other direction stays honest: a GM who grinds out three straight
   * disappointing seasons on an exhausted board goes even without a 'failed'.
   */
  const priorMisses = state.missStreak ?? 0
  const tenureOk = (args.seasonsWithClub ?? 99) >= 2
  const sustained = priorMisses >= 1 || state.warnings >= 2
  // While a rebuild plan is open, the plan's clock decides (rebuildPlan.ts): the owner who wrote
  // "the clock is held" does not fire the GM the same night on the ordinary rule, and the hot
  // seat with no climb fires him whatever the verdict says.
  const wouldFire =
    tenureOk &&
    (args.plan
      ? args.plan.fire
      : (verdict === 'failed' && sustained && (state.patience <= 20 || state.warnings >= 1)) ||
        (verdict === 'missed' && priorMisses >= 2 && state.patience <= 5 && state.warnings >= 2))

  // Job security off: the board would have made a change and cannot. It says
  // so, and the patience it spent is spent.
  const spared = wouldFire && args.canFire === false
  const fired = wouldFire && !spared
  if (spared) state.patience = Math.max(0, state.patience - 10)

  // The run of disappointment carries into next September (see setSeasonMandate).
  state.missStreak =
    verdict === 'missed' || verdict === 'failed' ? priorMisses + 1 : 0

  if (fired) {
    state.firedAtYear = year
  }

  // Update confidence based on verdict.
  if (verdict === 'exceeded') state.confidence = Math.min(100, state.confidence + 15)
  else if (verdict === 'met') state.confidence = Math.min(100, state.confidence + 5)
  else if (verdict === 'missed') state.confidence = Math.max(0, state.confidence - 10)
  else state.confidence = Math.max(0, state.confidence - 25)

  if (args.tierMove) state.confidence = Math.max(0, Math.min(100, state.confidence + (args.tierMove === 'up' ? 8 : -8)))

  // Generate season-end news.
  const seed = buildSeasonReviewNews(state, verdict, fired, finalRank, madePlayoffs, wonCup, teamName, year, teamId, args.playoffRoundsWon)
  if (spared) {
    seed.headline = `Board would have made a change: ${teamName} failed the ${year} mandate`
    seed.body =
      `A ${ordinalShort(finalRank)}-place finish against a target of ${ordinalShort(state.targetRank)}. ` +
      `In another career the board would have dismissed the GM tonight. Job security is off in this one, so you keep the desk, ` +
      `but the owner's patience is spent and the budget conversation will be short.`
  }
  if (args.tierMove) seed.body += args.tierMove === 'up' ? ' The club goes up to Division One.' : ' The club goes down to Division Two.'
  newsSeeds.push(seed)

  return { verdict, fired, newsSeeds, ...(spared ? { spared: true } : {}) }
}

function buildSeasonReviewNews(
  state: BoardState,
  verdict: Verdict,
  fired: boolean,
  finalRank: number,
  madePlayoffs: boolean,
  wonCup: boolean,
  teamName: string,
  year: number,
  teamId: string | undefined,
  roundsWon?: number,
): NewsSeed {
  const targetLabel = ordinalShort(state.targetRank)
  const actualLabel = ordinalShort(finalRank)
  const playoffs = madePlayoffs
    ? roundsWon === undefined || wonCup ? 'made the playoffs'
      : roundsWon === 0 ? 'went out in the first round'
        : `won ${roundsWon === 1 ? 'a playoff round' : `${roundsWon} playoff rounds`}`
    : 'missed the playoffs'
  const cup = wonCup ? ' — and won the Cup' : ''
  // The yardstick the mandate itself names. A playoff mandate is judged on
  // the playoffs, and the mail says so, rather than quoting a rank target
  // the owner never mentioned (playtest 2026-12-14: "12th against a target
  // of 14th… falls short" for a club that missed the playoffs).
  const playoffAxis = state.mandate === 'cupOrBust' || state.mandate === 'contend' || state.mandate === 'makePlayoffs'
  const result = playoffAxis
    ? `${teamName} ${playoffs}${cup}, against a mandate of "${state.mandateText.replace(/[.!]+$/, '')}"`
    : `A ${actualLabel}-place finish against a target of ${targetLabel}`

  let headline: string
  let body: string

  if (fired) {
    const run = state.missStreak ?? 1
    headline = `GM dismissed after ${year} season falls short of mandate`
    body =
      `Following a ${actualLabel}-place finish (target: ${targetLabel}) and ${playoffs}${cup}, ` +
      `the ownership group has relieved the GM of duties. ` +
      `The mandate was "${state.mandateText}" — the board judged it unmet with ${state.warnings} warning${state.warnings === 1 ? '' : 's'} issued during the season` +
      (run >= 2 ? `, the ${run === 2 ? 'second' : run === 3 ? 'third' : `${run}th`} disappointing campaign in a row.` : `.`)
  } else {
    switch (verdict) {
      case 'exceeded':
        headline = `Board delighted: ${teamName} exceeded ${year} expectations`
        body =
          (playoffAxis ? `${result}. ` : `${result}${cup ? cup : (madePlayoffs ? ', with a playoff run' : '')}. `) +
          `"We couldn't be happier," the owner said. The GM's position has never been stronger.`
        break
      case 'met':
        headline = `${teamName} meets the ${year} mandate — GM's job secure`
        body =
          `Finishing ${actualLabel} and ${playoffs}${cup}, ${teamName} delivered broadly what was ` +
          `asked of them. The board is satisfied. Target was ${targetLabel}.`
        break
      case 'missed':
        headline = `${teamName} falls short of ${year} ${playoffAxis ? 'mandate' : 'target'} — GM on notice`
        body =
          (playoffAxis ? `${result}. ` : `${result}. ${teamName} ${playoffs}${cup}. `) +
          `The board is disappointed but has chosen to retain the GM — for now. ` +
          `${state.patience <= 30 ? 'Patience is wearing thin.' : 'Improvement is expected next season.'}`
        break
      case 'failed':
        headline = `Board disappointed — ${teamName} failed ${year} mandate but GM retained`
        body =
          (playoffAxis ? `${result}. Despite the failed mandate, ` : `Despite a failed mandate (${actualLabel} vs target ${targetLabel}, ${playoffs}${cup}), `) +
          `ownership has decided against a change this offseason. ` +
          ((state.missStreak ?? 0) >= 1
            ? `The GM keeps his desk for one more year, and everyone in the building knows the terms: another season like this one ends it.`
            : `The GM is on notice: next season must show marked improvement.`)
        break
    }
  }

  return {
    category: 'league',
    headline,
    body,
    ...(teamId !== undefined ? { teamId } : {}),
  }
}

/* ─────────────────────────────────────────── boardSummary ── */

export interface BoardSummaryView {
  mandate: Mandate
  mandateText: string
  targetRank: number
  confidence: number
  confidenceLabel: string
  patience: number
  warnings: number
  firedAtYear: number | null
  statusLabel: string
  /** Consecutive disappointing seasons before this one — the thing that
   *  actually costs a GM his job. 0 = a clean sheet. */
  missStreak: number
  /** Plain sentence describing how exposed the job is right now. */
  jeopardyLabel: string
  /** PHASE 0: the board's mood as one line of prose — what the dashboard
   *  shows BETWEEN the three board moments of the year. Additive. */
  mood?: string
}

/**
 * Summarise the board state for the UI (no mutation).
 */
export function boardSummary(state: BoardState): BoardSummaryView {
  const confidenceLabel =
    state.confidence >= 80
      ? 'Very High'
      : state.confidence >= 60
        ? 'High'
        : state.confidence >= 40
          ? 'Moderate'
          : state.confidence >= 25
            ? 'Low'
            : 'Critical'

  const statusLabel =
    state.firedAtYear !== null
      ? `Fired (${state.firedAtYear})`
      : state.confidence >= 80
        ? 'Board Backing'
        : state.confidence < 35
          ? state.warnings >= 2
            ? 'Under Ultimatum'
            : 'Hot Seat'
          : 'In Position'

  const missStreak = state.missStreak ?? 0
  const jeopardyLabel =
    state.firedAtYear !== null
      ? 'Your time here is over.'
      : missStreak >= 2
        ? `${missStreak} straight seasons short of the mandate. A third will not be survivable.`
        : missStreak === 1
          ? 'Last season fell short. A second one in a row is what ends tenures here.'
          : state.warnings >= 2
            ? 'A formal ultimatum is on the record. Fail this mandate and the board will act.'
            : 'The board has no case against you. Keep it that way.'

  return {
    mandate: state.mandate,
    mandateText: state.mandateText,
    targetRank: state.targetRank,
    confidence: state.confidence,
    confidenceLabel,
    patience: state.patience,
    warnings: state.warnings,
    firedAtYear: state.firedAtYear,
    statusLabel,
    missStreak,
    jeopardyLabel,
    mood: boardMoodLine(state),
  }
}

/** The board's mood in one sentence (PHASE 0). The board speaks at three
 *  moments a year — preseason expectations, the deadline checkpoint, the
 *  season verdict — and when the job is genuinely at risk. In between, this. */
export function boardMoodLine(state: BoardState): string {
  if (state.firedAtYear !== null) return 'The board has made its decision.'
  const c = state.confidence
  if (c >= 80) return 'The board is delighted — this is ahead of what they asked for.'
  if (c >= 60) return 'The board is comfortable with where this is going.'
  if (c >= 40) return 'The board is satisfied for now, and keeping an eye on the standings.'
  if (c >= 25) return 'The board is uneasy. The results need to turn.'
  return 'The board is losing patience — this is now about your job.'
}
