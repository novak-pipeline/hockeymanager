/**
 * Trade system (build step #6): asset valuation, AI evaluation of user
 * proposals, trade execution, and AI-initiated offers.
 *
 * ONE CURRENCY. Players and picks are priced on the SAME scale so they are
 * directly comparable — {@link assetValue} is the single entry point the AI and
 * every trade/scouting UI consume. The scale is the Perri pick curve (below):
 * the #1 pick = 100, a middling 1st (~#16) ≈ 28. Players are pinned to that:
 * a replacement-level regular (ovr 70) ≈ 9, a fringe top-six (ovr 75) ≈ 20, a
 * 25-goal scorer with term (ovr ~79) ≈ a 1st, a genuine star (ovr 88+) ≈ two-
 * plus 1sts. This is a deliberate recalibration: a mid UFA-bound centre now
 * fetches a 2nd/3rd, NOT the two first-rounders the old (3–4× hot) player scale
 * implied. Only ratios between assets matter, never the absolute magnitude.
 *
 * Pick values follow the Perri curve (Matt Perri, PuckPedia) anchored at
 * #1=100, #2=72.69, with steep early decay and a long flat tail through ~224.
 * The curve is a two-piece exponential fit to the published table.
 *
 * Retained salary: a team can retain up to 50% of a traded player's cap hit,
 * up to 3 retained contracts per team roster-wide, and a contract may be
 * retained at most twice (enabling a third-team broker). AI teams near the cap
 * value retention relief, cap-rich teams will broker for picks.
 *
 * Team philosophy: each team has a Philosophy (Balanced / Win Now / Favor Young
 * / Rebuild Prospects / Rebuild Draft) that biases AI willingness and what they
 * ask for. Needs (positional gaps) are computed from the live roster.
 *
 * This is an engine-level module: it returns plain, JSON-serializable results
 * and the Career maps them onto the UI view models in career/views.ts. Every
 * stochastic decision flows through the injected seeded Rng — determinism is
 * a hard requirement (docs/ARCHITECTURE.md §7).
 */
import type { DraftPick, Handedness, Player, PlayerId, Position, Team, TeamId } from '@domain'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import type { Rng } from '@engine/shared/rng'
import { cupLiftFor, payTolerance, talentShift, marketLevel, wageIndex } from './economy'
import { clubNeeds, needFitMultiplier, type ClubNeed } from './clubNeeds'
import { LEAGUE_RULES } from '@data/leagueRules'
import { clubGamesInDays } from './seasonLength'

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v)

/**
 * Base ability→value curve, pinned to the Perri pick scale so players and picks
 * share one currency. Anchors: overall 75 → 20 points (a fringe top-six / 2nd-
 * pair regular, roughly a low 1st-round pick) and overall 90 → 180 (a franchise
 * superstar, worth more than the #1 pick). Exponential in between — each overall
 * point multiplies value by ~1.158, so stars are disproportionately expensive
 * (one 90 costs far more than two 75s), which is how real GMs price elite talent.
 *
 * Sample: ovr70 ≈ 9.5, 72 ≈ 12.9, 75 = 20, 77 ≈ 26.8, 80 ≈ 42, 83 ≈ 65, 85 ≈ 87.
 */
const BASE_OVERALL = 75
const BASE_OVERALL_VALUE = 20
/** Per-overall-point growth so overall 90 lands at 180 (= 9× the ovr-75 anchor). */
const BASE_K = Math.pow(180 / BASE_OVERALL_VALUE, 1 / 15) // ≈ 1.1584
const valueFromOverall = (ovr: number): number =>
  BASE_OVERALL_VALUE * Math.pow(BASE_K, ovr - BASE_OVERALL)

/**
 * Positional premium at equal overall: centres carry a shade more trade value
 * than wingers (harder to find, drive a line), top-pair defencemen likewise;
 * goalies a shade less (deep, volatile, streaky position GMs pay down for).
 */
const POSITION_MULT: Record<Position, number> = { C: 1.06, W: 1.0, D: 1.05, G: 0.9 }

/**
 * Age multiplier anchors (age, multiplier), linear between, clamped outside.
 * Peak trade value sits in the 23–27 prime; veterans decay steeply because the
 * buyer pays for future seasons, not past ones.
 */
const AGE_CURVE: ReadonlyArray<readonly [number, number]> = [
  [17, 0.78],
  [20, 0.9],
  [23, 1],
  [27, 1],
  [29, 0.92],
  [31, 0.8],
  [33, 0.62],
  [35, 0.42],
  [37, 0.26],
  [40, 0.18]
]

/**
 * A rental's share of a signed man of the same worth: a few months of hockey
 * and a playoff run, then he can walk. Real deadline precedent: a top-six
 * rental winger goes for about a late 1st, the same man with term for more
 * (docs/VALUE.md §3). Was 0.65, which with the old ratings-only read priced a
 * 57-point rental winger like a 4th-liner.
 */
export const RENTAL_FACTOR = 0.72

/**
 * The age curve. It stays steep past 33 on purpose (owner, 2026-11-06: a
 * 37-year-old drew a young forward and a 1st): the stat-sheet read is what
 * keeps a productive veteran honest, not a softer curve.
 */
function vetAgeMultiplier(player: Player, _rental: boolean): number {
  return ageMultiplier(player.age)
}

function ageMultiplier(age: number): number {
  const first = AGE_CURVE[0]
  const last = AGE_CURVE[AGE_CURVE.length - 1]
  if (age <= first[0]) return first[1]
  if (age >= last[0]) return last[1]
  for (let i = 1; i < AGE_CURVE.length; i++) {
    const [a1, m1] = AGE_CURVE[i]
    if (age <= a1) {
      const [a0, m0] = AGE_CURVE[i - 1]
      return m0 + ((age - a0) / (a1 - a0)) * (m1 - m0)
    }
  }
  return last[1]
}

/**
 * What a player of this overall "should" earn — mirrors the league generator's
 * salary curve (data/generate.ts makeContract) so contract drag is centered on
 * the league's actual pay scale.
 */
/** The market's fair AAV for an overall, in TODAY's dollars (the base curve
 *  moved with the cap — economy.ts), so contracts don't all read "rich" as the
 *  ceiling grows. */
export const fairSalaryFor = (rawOvr: number): number => {
  const ovr = rawOvr + talentShift()
  return (0.7 + Math.pow(Math.max(0, ovr - 45) / 45, 2.2) * 11) * 1e6 * wageIndex() * marketLevel()
}

/** The most a cheap deal adds to a man's value, as a share of it. */
const MAX_BARGAIN_PREMIUM = 0.3
/** The age a player reaches free agency unrestricted (contracts.ts `contractStatus`). */
const UFA_AGE = 27
/** From here a second year on the deal is a hope, not control: he may not play it. */
const LAST_CONTROL_AGE = 37

/**
 * Is he a rental: a few months of hockey and then gone? An expiring deal only
 * counts when he can walk. A 21-year-old in the last year of his entry deal stays
 * the club's restricted free agent, and that control is worth paying for.
 */
export function isRental(player: Player): boolean {
  if (player.age >= LAST_CONTROL_AGE) return true
  return player.contract.yearsRemaining <= 1 && player.age + 1 >= UFA_AGE
}

/**
 * WHAT THE ACQUIRING CLUB ACTUALLY GETS. A man whose rights are running out is
 * worth only the share of him a new club can still keep: an unsigned pick in
 * the last year before his rights lapse, a summer UFA whose deal is done, a
 * restricted man nobody will qualify. Only the Career can see the calendar and
 * the rights clocks, so it installs the share (0..1); absent, every man is
 * whole. A multiplier on what he is worth, never a change to the scale.
 */
let rightsShare: ((p: Player) => number) | null = null

export function setRightsShare(fn: ((p: Player) => number) | null): void {
  rightsShare = fn
}

export function rightsShareOf(p: Player): number {
  if (!rightsShare) return 1
  const m = rightsShare(p)
  return Number.isFinite(m) ? clamp(m, 0.05, 1) : 1
}

/* ────────────────────────── production (docs/VALUE.md) ────────────────────────── */

/**
 * WHAT HE HAS DONE, read the way a scout reads a stat sheet (docs/VALUE.md §2).
 * The ratings say what a man is; the box score says what he has shown. A real
 * front office prices both, and until 2026-12-20 this one priced only the
 * first: a 27-year-old winger on 32 points in 46 games, playing top-six
 * minutes, read "Depth" because his ratings were middling.
 *
 * Only the Career can see the season accumulators, the line board and the
 * league's own scoring, so it installs the read (like the rights share). It
 * answers with:
 *  - `prodOvr`: the overall his production is worth, found by RANK — his
 *    points pace (goalies: save rate against the league) placed among the
 *    league's regulars at his position, and read off the ratings of the man
 *    at the same rank. Self-calibrating: a low-scoring league and a high-
 *    scoring one read the same.
 *  - `games`: the sample behind it (this season, plus last season at a
 *    discount), so a hot month is a hot month and not a star.
 *  - `role` already folded into prodOvr by the Career (top-six minutes, PP1,
 *    PK), since the coach's trust is evidence too.
 * Absent (tests, a career that has not installed it), every man is his
 * ratings, exactly as before.
 */
export interface ProductionRead {
  /** The overall his production is worth, on the ratings scale. */
  prodOvr: number
  /** Effective games behind the read (this season + a share of last). */
  games: number
  /** Short words for the value hover ("32 pts in 46 GP", "Top-six minutes"). */
  notes?: ReadonlyArray<{ label: string; tone: 'up' | 'down' | 'flat' }>
}

let productionRead: ((p: Player) => ProductionRead | null) | null = null

export function setProductionRead(fn: ((p: Player) => ProductionRead | null) | null): void {
  productionRead = fn
}

export function productionOf(p: Player): ProductionRead | null {
  if (!productionRead) return null
  const r = productionRead(p)
  return r && Number.isFinite(r.prodOvr) && r.games > 0 ? r : null
}

/** The most production can move a man's read off his ratings, either way. */
export const PRODUCTION_MAX_SHIFT = 8
/** The weight production carries with an endless sample. */
export const PRODUCTION_WEIGHT_MAX = 0.62
/** Effective games at which production carries half its full weight. */
export const PRODUCTION_HALF_GAMES = 30

/** How much the stat sheet counts, by the size of the sample behind it. */
export function productionWeight(games: number): number {
  const n = Math.max(0, games)
  return (PRODUCTION_WEIGHT_MAX * n) / (n + PRODUCTION_HALF_GAMES)
}

/**
 * The overall a club actually prices: the ratings (or the scouts' read of
 * them), pulled toward what his production says by as much as the sample
 * earns. A 46-game season with last year behind it moves him about half way;
 * ten good games move him a little; nothing moves him more than
 * {@link PRODUCTION_MAX_SHIFT} points.
 */
export function effectiveOverall(player: Player, ovr: number): number {
  const r = productionOf(player)
  if (!r) return ovr
  const shift = clamp(r.prodOvr - ovr, -PRODUCTION_MAX_SHIFT, PRODUCTION_MAX_SHIFT)
  return ovr + shift * productionWeight(r.games)
}

/**
 * Is he still a PROSPECT — valued for what he will become, not for a lineup
 * job he has not held? Young and without a real NHL record. The label on his
 * value says so ("Top prospect", never "Top-line"): docs/VALUE.md §4.
 */
let nhlGamesOf: ((p: Player) => number) | null = null
export function setNhlGamesRead(fn: ((p: Player) => number) | null): void {
  nhlGamesOf = fn
}
export const PROSPECT_MAX_AGE = 23
export const PROSPECT_NHL_GAMES = 60
export function isProspect(player: Player): boolean {
  if (player.position === 'G' ? player.age > 25 : player.age > PROSPECT_MAX_AGE) return false
  const nhl = nhlGamesOf
    ? nhlGamesOf(player)
    : player.stats.reduce((n, s) => n + (s.league === 'ahl' ? 0 : s.gamesPlayed), 0)
  return nhl < PROSPECT_NHL_GAMES
}

/** Seasons of a man's best years in hand that earn the whole control premium. */
const CONTROL_FULL_SEASONS = 4
/** The last age that still counts as one of those best years. */
const CONTROL_LAST_AGE = 27
/** What that adds to an everyday player's worth. */
const CONTROL_PREMIUM = 0.4
/** The premium grows with his worth up to here (about a mid 1st)... */
const CONTROL_WORTH_CAP = 28
/** ...and is gone here: a franchise player's price already carries his years. */
const CONTROL_WORTH_END = 110
const controlBase = (worth: number): number =>
  Math.min(worth, CONTROL_WORTH_CAP) * clamp((CONTROL_WORTH_END - worth) / (CONTROL_WORTH_END - CONTROL_WORTH_CAP), 0, 1)

/**
 * Is he an NHL regular already (0..1)? A prospect's youth is a risk and the
 * curve discounts it; a 21-year-old who plays every night is no risk.
 */
const establishedShare = (ovr: number): number => clamp((ovr - 66) / 8, 0, 1)

/**
 * YEARS OF CONTROL (docs/VALUE.md, 2026-12-27), 0..1: how many of his best
 * seasons a club has in hand after this one. A signed season counts in full, a
 * season his restricted rights cover counts a quarter (he still has to be paid),
 * and nothing counts past {@link CONTROL_LAST_AGE}. Until this existed a man
 * of 22 on a fair deal for five years was priced like the same man at 29. A
 * deal well over the market is no asset, so the share fades with the overpay.
 * Skaters only: goalies showed no such gap, and nobody banks on a goalie's
 * next four years.
 */
export function controlShare(player: Player, ovr: number): number {
  if (player.position === 'G' || isRental(player)) return 0
  const yrs = Math.max(1, player.contract.yearsRemaining)
  let seasons = 0
  for (let y = 1; player.age + y <= CONTROL_LAST_AGE; y++) {
    if (y < yrs) seasons += 1
    else if (player.age + y < UFA_AGE) seasons += 0.25
  }
  // Paid for the player he is becoming, as in contractBurden.
  const grow = player.age <= 25 ? Math.max(0, ratedPotential(player) - ovr) * 0.6 : 0
  const rich = netHit(player) / Math.max(fairSalaryFor(ovr + grow) * cupLiftFor(player) * payTolerance(), 1e6)
  return Math.min(1, seasons / CONTROL_FULL_SEASONS) * clamp((1.2 - rich) / 0.2, 0, 1)
}

/**
 * What the man himself is worth at a price the market would call fair, before
 * his deal is counted. Takes a GIVEN overall: `playerValue` passes the true
 * `ratedOverall`, and the trade builder's fog path passes a scouted estimate so
 * an unscouted opponent's displayed value doesn't leak his exact rating. Every
 * factor other than overall (age, contract, injury, morale) is public.
 *
 *  - Base: exponential in overall on the shared Perri scale (stars are
 *    disproportionately valuable), times a small positional premium.
 *  - Age curve peaking at 23-27.
 *  - U24 upside: unrealized potential is partially priced in, more so the
 *    younger the player.
 *  - Bargain: a deal under the market adds value, more of it with term.
 *  - Control: an everyday player with years of his prime in hand is worth more
 *    than the same man older or nearer the market ({@link controlShare}).
 *  - Rental discount: a man who can walk this summer is a few months of hockey,
 *    not an asset you keep. It is what makes a mid UFA-bound player a 2nd/3rd
 *    rather than a 1st. The unsigned take it too: they have no deal to control.
 *  - Small discounts for current injury and poor morale.
 */
function computeOnIceValue(player: Player, ratedOvr: number): number {
  // What he has shown pulls the ratings read toward it (docs/VALUE.md §2).
  const ovr = effectiveOverall(player, ratedOvr)
  // U24 upside: price in a slice of the gap to potential, fading to nothing
  // by age 24 — buyers pay for projection, but never the full ceiling.
  let effective = ovr
  if (player.age < 24) {
    const potOvr = ratedPotential(player)
    const upside = Math.max(0, potOvr - ratedOvr)
    const youth = clamp((24 - player.age) / 6, 0, 1)
    effective = ovr + upside * 0.55 * youth
  }

  const rental = isRental(player)
  const curve = vetAgeMultiplier(player, rental)
  const regular = establishedShare(ovr)
  // The discount for being under 23 is for the risk in a kid, not for youth: what
  // an everyday player already is takes none of it, what he might become does.
  const now = valueFromOverall(ovr)
  const sure = player.age < 23 ? curve + (1 - curve) * regular : curve
  let value = (now * sure + (valueFromOverall(effective) - now) * curve) * POSITION_MULT[player.position]
  value += controlBase(value) * CONTROL_PREMIUM * regular * controlShare(player, ovr)

  // A champion is paid a little more and thought of a little more (economy.ts `cupLift`).
  const ring = cupLiftFor(player)
  value *= ring
  const fair = fairSalaryFor(ovr) * ring
  const surplusRatio = (fair - netHit(player)) / Math.max(fair, 1e6)
  // A restricted man's last year still carries his rights into the next deal.
  const horizon = rental ? 1 : clamp(Math.max(player.contract.yearsRemaining, 2), 1, 4)
  value *= clamp(1 + surplusRatio * 0.12 * horizon, 1, 1 + MAX_BARGAIN_PREMIUM)

  if (rental || player.contract.yearsRemaining <= 0) value *= RENTAL_FACTOR
  value *= rightsShareOf(player)

  if (player.injuryStatus) {
    value *= clamp(0.95 - clubGamesInDays(player.injuryStatus.gamesRemaining) * 0.004, 0.8, 0.95)
  }
  if (player.morale < 50) {
    value *= 1 - ((50 - player.morale) / 50) * 0.06
  }
  return value
}

/**
 * Core player value for a GIVEN overall, in trade points: the man at a fair
 * price, less the dead money in his deal. Signed on purpose. A contract can be
 * worth less than the player it pays, and that man is a negative asset: a club
 * wants a sweetener or retained salary to take him. Most of the league never
 * gets close. Star value is exponential and the burden is bounded, so the same
 * overpay that sinks a third-liner only dents a franchise player.
 */
function computePlayerValue(player: Player, ovr: number): number {
  return computeOnIceValue(player, ovr) - contractBurden(player, ovr)
}

/**
 * Trade value of a player, in trade points: what he is worth on the ice (see
 * {@link onIceValue}) less the dead money in his contract (see
 * {@link contractBurden}). Negative when the deal outweighs the man.
 */
export function playerValue(player: Player): number {
  return computePlayerValue(player, ratedOverall(player))
}

/**
 * The man without the dead money: age, ability, term and bargain, but no charge
 * for an overpay. Use it for "can he still play?" questions, where a rich
 * contract must not make a useful player look like a useless one.
 */
export function onIceValue(player: Player): number {
  return computeOnIceValue(player, ratedOverall(player))
}

/* ────────────────────────── value drivers (UI) ────────────────────────── */

/** A single human-readable factor behind an asset's trade value, for the trade
 *  builder's hover breakdown. `tone` colours it: raises / lowers / context. */
export interface ValueDriver {
  label: string
  tone: 'up' | 'down' | 'flat'
}

/**
 * The old flat endowment multiplier on a club's own players. Superseded
 * (2026-10-31) by the role-based keep premium (`keepMultiplier`), which is ~this
 * for a lineup regular and much more for a young core piece. Kept exported for
 * any caller that still wants the flat figure.
 */
export const OWN_PLAYER_ENDOWMENT = 1.08

/**
 * `playerValue` plus the human-readable drivers behind it, for the trade
 * builder. `.value` is byte-identical to `playerValue(player)` when
 * `overrideOverall` is omitted (locked by a test) — so displayed numbers match
 * what the AI weighs. Pass a scouted-overall estimate to fog an opponent whose
 * exact rating your staff don't know.
 */
export function describePlayerValue(
  player: Player,
  overrideOverall?: number,
): { value: number; drivers: ValueDriver[] } {
  const rated = overrideOverall ?? ratedOverall(player)
  const value = computePlayerValue(player, rated)
  const drivers: ValueDriver[] = []
  // The tier word reads the man the value prices: ratings and production.
  const ovr = effectiveOverall(player, rated)

  const tier =
    ovr >= 86 ? 'elite' : ovr >= 78 ? 'top-line' : ovr >= 70 ? 'middle-six' : ovr >= 60 ? 'depth' : 'fringe'
  // Owner rule: a hidden rating never prints; the driver says what he IS.
  if (isProspect(player)) drivers.push({ label: 'A prospect: priced on what he becomes', tone: 'flat' })
  else drivers.push({ label: `${tier[0]!.toUpperCase()}${tier.slice(1)} player`, tone: ovr >= 78 ? 'up' : ovr < 60 ? 'down' : 'flat' })
  // What he has shown, when the stat sheet moved the read.
  for (const n of productionOf(player)?.notes ?? []) drivers.push({ label: n.label, tone: n.tone })

  if (player.age <= 22) drivers.push({ label: `Age ${player.age} — young`, tone: 'up' })
  else if (player.age <= 27) drivers.push({ label: `Age ${player.age} — prime`, tone: 'up' })
  else if (player.age <= 30) drivers.push({ label: `Age ${player.age}`, tone: 'flat' })
  else drivers.push({ label: `Age ${player.age} — declining`, tone: 'down' })

  if (player.age < 24) {
    const potOvr = ratedPotential(player)
    if (potOvr - ovr >= 4) drivers.push({ label: potOvr - ovr >= 10 ? 'Lots of upside left' : 'Upside left', tone: 'up' })
  }

  const ring = cupLiftFor(player)
  if (ring >= 1.05) drivers.push({ label: 'Carried a champion', tone: 'up' })
  else if (ring >= 1.02) drivers.push({ label: 'Won a championship lately', tone: 'up' })
  const fair = fairSalaryFor(ovr) * ring
  const yrs = player.contract.yearsRemaining
  const termTag = yrs > 1 ? ` · ${yrs}yr` : ''
  if (netHit(player) <= fair * 0.85) drivers.push({ label: `Team-friendly deal${termTag}`, tone: 'up' })
  else if (netHit(player) >= fair * 1.2) drivers.push({ label: `Rich contract${termTag}`, tone: 'down' })
  if (isRental(player)) drivers.push({ label: 'A rental', tone: 'down' })
  else if (yrs >= 3 && establishedShare(ovr) > 0.5 && controlShare(player, ovr) >= 0.5) drivers.push({ label: 'Signed through his best years', tone: 'up' })
  if (rightsShareOf(player) < 1) drivers.push({ label: 'His rights are about to lapse', tone: 'down' })
  if (value < 0) drivers.push({ label: 'The deal outweighs the player', tone: 'down' })

  if (player.injuryStatus) drivers.push({ label: 'Injured', tone: 'down' })
  if (player.morale < 50) drivers.push({ label: 'Unhappy', tone: 'down' })

  return { value, drivers }
}

/* ────────────────────────── Perri pick-value curve ────────────────────────── */

/**
 * Perri-style pick value on a 0–100 scale, calibrated to historical
 * pick-for-pick trade precedent (market value, not prospect probability).
 *
 * Anchors: #1=100.00, #2=72.69 (gap=27.31 points). Formula: power law
 *   value(n) = 100 / n^k   where k = log(100/72.69) / log(2) ≈ 0.4602
 *
 * This exactly reproduces the #1/#2 anchor, is strictly monotone decreasing,
 * and produces a long tail to #224 ≈ 8.3, matching Perri's published table
 * shape (steep early decay, gradual flattening across all 7 rounds).
 *
 * Sample values:
 *   #1=100, #2=72.7, #5=47.7, #10=34.7, #16=27.9,
 *   #32=20.3, #64=14.7, #128=10.7, #224=8.3
 */
const PERRI_K = Math.log(100 / 72.69) / Math.log(2) // ≈ 0.4602

export function perriPickValue(overallPickNumber: number): number {
  const n = Math.max(1, Math.min(224, overallPickNumber))
  return 100 / Math.pow(n, PERRI_K)
}

/**
 * Convert a round + team-strength-rank into an expected overall pick number
 * within a 32-team league. Rank 1 = strongest team (picks last in round),
 * rank 32 = weakest (picks first). We model each round as 32 slots.
 */
export function expectedOverallPick(round: number, teamStrengthRank: number | undefined): number {
  const teamsPerRound = 32
  // Weakest team (rank 32) picks ~slot 1 in the round; strongest (rank 1) picks ~slot 32.
  const slotInRound = teamStrengthRank !== undefined
    ? clamp(teamsPerRound + 1 - teamStrengthRank, 1, teamsPerRound)
    : teamsPerRound / 2  // no info → middle of round
  return (round - 1) * teamsPerRound + slotInRound
}

/**
 * Day-two and day-three picks as currency for NHL players. The Perri curve is
 * fit to pick-for-pick swaps, where a 5th moves for another 5th; against a
 * roster player a late pick is a throw-in, because fewer than one in ten of
 * them becomes an NHL regular. Without this the long flat tail let a 2nd, 3rd,
 * 4th and 5th "add up" to a 25-year-old third-line centre. Rounds 1–2 are the
 * curve as published.
 */
const LATE_ROUND_FACTOR: Record<number, number> = { 1: 1, 2: 1, 3: 0.8, 4: 0.62, 5: 0.5, 6: 0.4, 7: 0.32 }

/**
 * Per extra year out, a pick loses this much of its value (uncertainty). Real
 * GMs discount a 1st two drafts out to about two thirds of one today. Its
 * WORD comes from its slot ("Mid 1st"), never from a player band, so a stack
 * of future 1sts no longer reads "Roster player" (docs/VALUE.md §3-4).
 */
export const FUTURE_YEAR_DISCOUNT = 0.82

/**
 * Trade value of a draft pick.
 *
 *  - `year` is the current draft year; picks further out are discounted.
 *  - `teamStrengthRank` is the ORIGINAL team's league strength rank
 *    (1 = strongest). A weak original team finishes low and picks early, so
 *    its pick is worth more; the slot effect matters most in round 1 and is
 *    attenuated in later rounds.
 *
 * The base slot value uses the Perri curve (perriPickValue) so pick-for-pick
 * valuations match historical NHL trade precedent.
 */
export function pickValue(
  pick: DraftPick,
  args: { year: number; teamStrengthRank?: number | undefined }
): number {
  // The order is known: the pick IS its slot. 2nd overall and 6th overall are
  // different assets, however alike "a first" they looked in February.
  if (pick.slotValue !== undefined) return pick.slotValue
  const overallPick = expectedOverallPick(pick.round, args.teamStrengthRank)
  const base = perriPickValue(overallPick) * (LATE_ROUND_FACTOR[pick.round] ?? LATE_ROUND_FACTOR[7]!)
  const yearsOut = Math.max(0, pick.year - args.year)
  return base * Math.pow(FUTURE_YEAR_DISCOUNT, yearsOut)
}

/**
 * A pick's market value at a KNOWN slot: the Perri table at its overall
 * number, counted on a 32-club round so a smaller league's 2nd round is still
 * a 2nd round (`posInRound` of `roundSize`), with the same late-round factor
 * as a projected pick. 1st overall 100, 2nd 72.7, 6th 43.8, 16th 27.9, 32nd 20.3.
 */
export function slotMarketValue(round: number, posInRound: number, roundSize: number): number {
  const size = Math.max(1, roundSize)
  const eq = (round - 1) * 32 + Math.max(1, Math.ceil((clamp(posInRound, 1, size) * 32) / size))
  return perriPickValue(eq) * (LATE_ROUND_FACTOR[round] ?? LATE_ROUND_FACTOR[7]!)
}

/** How far the class can tilt a slot off the table, either way. */
export const CLASS_TILT_MIN = 0.85
export const CLASS_TILT_MAX = 1.15

/**
 * Slot values for the picks still to be made, in order. `base[i]` is the table
 * value of the i-th remaining pick; `talent[i]` is how good the man expected
 * to be there is (any monotone scale; the best remaining prospect first).
 *
 * The table says how much a slot is worth in an ordinary year. The class says
 * whether THIS year's slot is ordinary: where the talent falls away faster
 * than the table expects, the slots before the drop are worth more and the
 * ones after it less (and the reverse in a deep class). An earlier pick is
 * never worth less than a later one.
 */
export function classTiltedSlotValues(base: ReadonlyArray<number>, talent: ReadonlyArray<number>): number[] {
  const n = base.length
  if (n === 0) return []
  const b0 = base[0]!, t0 = talent[0] ?? 0
  const rel = (i: number): number => {
    const t = talent[i] ?? 0
    return t0 > 0 && b0 > 0 && base[i]! > 0 ? (t / t0) / (base[i]! / b0) : 1
  }
  const sample = Array.from({ length: Math.min(32, n) }, (_, i) => rel(i)).sort((a, b) => a - b)
  const median = sample[Math.floor(sample.length / 2)] || 1
  const out: number[] = []
  let ceiling = Infinity
  for (let i = 0; i < n; i++) {
    const tilt = t0 > 0 ? clamp(Math.sqrt(rel(i) / median), CLASS_TILT_MIN, CLASS_TILT_MAX) : 1
    const v = Math.min(base[i]! * tilt, ceiling)
    ceiling = v
    out.push(v)
  }
  return out
}

/* ────────────────────────── unified asset value ────────────────────────── */

/** A single tradeable asset — a player or a draft pick. */
export type TradeAsset =
  | { kind: 'player'; player: Player }
  | { kind: 'pick'; pick: DraftPick }

/** Context a pick needs to be valued (the current draft year for discounting
 *  future picks, and the ORIGINAL team's league strength rank, 1 = strongest,
 *  so a weak club's pick — which lands earlier — is worth more). Players ignore
 *  it. */
export interface AssetValueContext {
  year: number
  teamStrengthRank?: number
}

/**
 * THE unified trade-asset valuation — the single currency the AI evaluator, the
 * AI offer generators, the deadline sim and the trade/scouting UIs all consume.
 * Players and picks come back on the same Perri-anchored scale (see {@link
 * playerValue} / {@link pickValue}), so `assetValue(a) >= assetValue(b)` is a
 * meaningful comparison across the two kinds. Pure and deterministic.
 */
export function assetValue(asset: TradeAsset, ctx: AssetValueContext): number {
  return asset.kind === 'player'
    ? playerValue(asset.player)
    : pickValue(asset.pick, { year: ctx.year, teamStrengthRank: ctx.teamStrengthRank })
}

/**
 * Minimum asset value (on the shared scale) worth putting in a trade — below
 * this a player/pick is roster filler no club shops or packages. ≈ a depth NHLer
 * (overall ~68) or a late pick. Used as the floor for AI target selection and
 * tradeable-prospect eligibility so the same bar applies everywhere.
 */
export const MIN_SHOP_VALUE = 8

/**
 * A trade value, translated out of decimals and into the language a GM speaks.
 *
 * The raw currency (`22.9`, `60.7`) is an internal quantity: it reads like a
 * spreadsheet and implies a precision the model does not have. Every surface
 * shows this instead — a tier word and a 0–1 meter fill — with the number
 * available on hover for anyone who wants it.
 *
 * `fill` is logarithmic because the underlying scale is: the gap between a
 * depth piece (9) and a solid roster player (20) matters as much to a GM as the
 * gap between a star (60) and a franchise player (140).
 */
export interface AssetValueTier {
  /** 0 (fringe) … 6 (franchise) — for segmented meters and colour ramps. */
  tier: number
  /** What a GM would call this asset. */
  label: string
  /** 0–1 meter fill, log-scaled across the tradeable range. */
  fill: number
}

/**
 * The tier floors, on the one scale (docs/VALUE.md §4). Re-cut 2026-12-20 so
 * the words agree with the pick curve: a late 1st (#32 ≈ 20) is a "Core
 * piece"-sized asset, never "Roster player"-cheap, and a top-six forward on a
 * fair deal lands there too. Before, Core piece started at 22 and a 1st one
 * draft out read Roster player.
 */
export const TIER_BANDS: ReadonlyArray<readonly [number, string]> = [
  [110, 'Franchise'],
  [58, 'Star'],
  [34, 'Top-line'],
  [18, 'Core piece'],
  [10, 'Roster player'],
  [5, 'Depth'],
]

/** The same floors in prospect words: he is valued for what he becomes. */
const PROSPECT_WORDS = ['Long shot', 'Long shot', 'Prospect', 'Top prospect', 'Blue-chip prospect', 'Elite prospect', 'Generational prospect'] as const

/**
 * What kind of asset the number belongs to, when the caller knows: a pick
 * says its slot ("Late 1st") and a prospect says what he projects to, so a
 * number never borrows a word from the wrong shelf.
 */
export interface TierHint {
  /** A draft pick: its round and slot in the round order (1-based overall
   *  number when known, else the projection). */
  pick?: { round: number; slot?: number }
  /** A young man without an NHL record ({@link isProspect}). */
  prospect?: boolean
}

/** The plain words for a pick: where in the draft it lands. */
export function pickTierLabel(round: number, slot?: number): string {
  if (round === 1) {
    const s = slot ?? 16
    return s <= 5 ? 'Top-five pick' : s <= 12 ? 'Early 1st' : s <= 22 ? 'Mid 1st' : 'Late 1st'
  }
  if (round === 2) return (slot ?? 48) <= 44 ? 'Early 2nd' : 'Late 2nd'
  if (round === 3) return '3rd-rounder'
  return 'Late-round pick'
}

export function assetValueTier(value: number, hint?: TierHint): AssetValueTier {
  let tier = 0
  let label = value < 0 ? 'Bad contract' : 'Fringe'
  for (let i = 0; i < TIER_BANDS.length; i++) {
    const [floor, name] = TIER_BANDS[i]!
    if (value >= floor) {
      tier = TIER_BANDS.length - i
      label = name
      break
    }
  }
  if (hint?.pick) label = pickTierLabel(hint.pick.round, hint.pick.slot)
  else if (hint?.prospect && value >= 0) label = PROSPECT_WORDS[tier] ?? label
  // Log fill across ~3 (a late pick) to ~150 (a genuine franchise player).
  const fill = clamp(Math.log(Math.max(value, 1) / 3) / Math.log(150 / 3), 0, 1)
  return { tier, label, fill }
}

const roundOrdinal = (round: number): string =>
  round === 1 ? '1st' : round === 2 ? '2nd' : round === 3 ? '3rd' : `${round}th`

/**
 * `pickValue` plus the human-readable drivers behind it, for the trade builder.
 * `.value` is byte-identical to `pickValue(pick, args)` (locked by a test).
 */
export function describePickValue(
  pick: DraftPick,
  args: { year: number; teamStrengthRank?: number },
): { value: number; drivers: ValueDriver[] } {
  const value = pickValue(pick, args)
  const drivers: ValueDriver[] = []
  drivers.push({
    label: `${roundOrdinal(pick.round)}-round pick`,
    tone: pick.round <= 1 ? 'up' : pick.round >= 5 ? 'down' : 'flat',
  })
  if (pick.overall !== undefined && pick.slotValue !== undefined) {
    // The order is set: say the slot, not a projection.
    drivers.push({ label: `#${pick.overall} overall`, tone: pick.overall <= 10 ? 'up' : 'flat' })
    return { value, drivers }
  }
  const slot = Math.round(expectedOverallPick(pick.round, args.teamStrengthRank))
  drivers.push({ label: `~#${slot} projected`, tone: 'flat' })
  const yearsOut = Math.max(0, pick.year - args.year)
  if (yearsOut >= 1) drivers.push({ label: `${yearsOut}yr out — discounted`, tone: 'down' })
  return { value, drivers }
}

/**
 * Plain-English asking price for a player on the deadline block, expressed in
 * draft-pick currency on the same Perri scale the AI actually trades on. A
 * rental (expiring deal) commands a discount to a signed player of equal value
 * — a buyer is paying for a playoff run, not for term — so the demand is framed
 * a notch lower.
 *
 * NOTE: a sibling chip is introducing a shared `assetValue()` that unifies
 * player + pick valuation on one currency. When it lands, feed its value in
 * here instead of `playerValue`; the tier thresholds are already calibrated to
 * the Perri pick scale (a 1st ≈ 28 points) so they carry over unchanged.
 */
export function askingPriceText(value: number, rental: boolean): string {
  const v = rental ? value * 0.85 : value
  if (v >= 60) return 'a 1st-round pick and a top prospect'
  if (v >= 42) return 'a 1st-round pick and a mid-round pick'
  if (v >= 30) return 'a 1st-round pick'
  if (v >= 20) return 'a 2nd-round pick'
  if (v >= 12) return 'a mid-round pick'
  return 'a late pick or a depth piece'
}

/* ────────────────────────── team philosophy & needs ────────────────────────── */

/**
 * Team philosophy shapes what assets an AI club values and how aggressively
 * it trades. Generated deterministically from the team id seed.
 *
 *  - WinNow: prioritises experienced players, accepts salary, gives picks away
 *  - FavorYoung: pays premium for U24 talent, reluctant to deal youth picks
 *  - RebuildProspects: wants high-overall prospects, will trade veterans
 *  - RebuildDraft: hoards picks, deep discounts on veterans
 *  - Balanced: moderate biases in all directions
 */
export type TeamPhilosophy = 'WinNow' | 'FavorYoung' | 'RebuildProspects' | 'RebuildDraft' | 'Balanced'

export interface TeamProfile {
  philosophy: TeamPhilosophy
  /**
   * Position groups where the team is below its target roster depth.
   * AI clubs pay a premium for arrivals that fill a listed need.
   */
  needs: PositionGroup[]
  /**
   * Cap space remaining (salaryCap - capUsed). Positive = room; negative = over.
   */
  capSpace: number
}

/** Deterministic philosophy assignment from a team id string. */
export function teamPhilosophy(teamId: TeamId): TeamPhilosophy {
  // Sum char codes for a simple hash. Stable across runs.
  let h = 0
  for (let i = 0; i < (teamId as string).length; i++) {
    h = (h * 31 + (teamId as string).charCodeAt(i)) >>> 0
  }
  const PHILOSOPHIES: TeamPhilosophy[] = ['WinNow', 'FavorYoung', 'RebuildProspects', 'RebuildDraft', 'Balanced']
  return PHILOSOPHIES[h % PHILOSOPHIES.length]!
}

/**
 * Build a TeamProfile for the given club: philosophy + live positional needs +
 * cap space. Used by the AI evaluator and surfaced in the trade UI.
 */
export function buildTeamProfile(
  team: Team,
  players: Map<PlayerId, Player>,
  /** Persona-derived philosophy override (Living World LW3). Absent → the
   *  original hash-based assignment (back-compat). */
  philosophy?: TeamPhilosophy
): TeamProfile {
  const counts = groupCounts(team, players, [])
  const needs: PositionGroup[] = []
  for (const g of ['F', 'D', 'G'] as const) {
    if (counts[g] < GROUP_TARGET[g]) needs.push(g)
  }
  return {
    philosophy: philosophy ?? teamPhilosophy(team.id),
    needs,
    // Recompute from the live roster — finances.capUsed goes stale across a
    // season (retirements, ELCs, call-ups) and a stale-high value makes a club
    // look capped-out and wrongly refuse deals that actually fit. Matches the
    // evaluator (evaluateTradeProposal) and executeTrade.
    capSpace: team.finances.salaryCap - rosterCapUsed(team, players),
  }
}

/**
 * Philosophy bias multiplier applied to the partner's perceived gain when
 * evaluating a proposed asset. Values > 1 mean the club values this more;
 * < 1 means it's worth less to them.
 */
function philosophyGainBias(
  philosophy: TeamPhilosophy,
  asset: { kind: 'player'; player: Player } | { kind: 'pick'; pick: DraftPick }
): number {
  if (asset.kind === 'pick') {
    // WinNow: picks worth less (future doesn't matter as much)
    // RebuildDraft: picks worth more
    if (philosophy === 'WinNow') return 0.85
    if (philosophy === 'RebuildDraft') return 1.25
    if (philosophy === 'RebuildProspects') return 1.0
    // A club that builds on youth does not mark a draft pick down: the pick is
    // the youth. (It read 0.9 until 2026-12, so a retooling FavorYoung club
    // priced three 1sts below the market that produced its own roster.)
    if (philosophy === 'FavorYoung') return 1.0
    return 1.0 // Balanced
  }
  // player asset
  const p = asset.player
  const ovr = ratedOverall(p)
  const isYoung = p.age < 24
  const isVet = p.age >= 30
  if (philosophy === 'WinNow') {
    // Veterans with high overall are extra valuable; young prospects less so
    return isVet && ovr >= 75 ? 1.12 : isYoung && ovr < 75 ? 0.88 : 1.0
  }
  if (philosophy === 'FavorYoung') {
    return isYoung ? 1.18 : isVet ? 0.85 : 1.0
  }
  if (philosophy === 'RebuildProspects') {
    return isYoung ? 1.15 : isVet ? 0.80 : 1.0
  }
  if (philosophy === 'RebuildDraft') {
    // draft teams give less for players (except cheap picks)
    return ovr >= 80 ? 0.90 : 0.80
  }
  return 1.0 // Balanced
}

/* ═══════════════════════ per-club valuation (the lens) ═══════════════════════
 *
 * THERE IS NO ONE TRUE VALUE. `assetValue` above is the MARKET baseline — the
 * average of thirty-two opinions, useful for sorting a board and for the UI's
 * "on paper" read. It is not what any actual front office would pay.
 *
 * A club prices an asset through its own lens: its competitive posture, its GM's
 * philosophy, the shape of its roster (a club with five left-shot defencemen
 * pays up for a righty), its cap sheet, and where the season sits. A rebuilder
 * and a contender look at the same 33-year-old and see two different players.
 *
 * `clubAssetValue` is that lens, and it is applied SYMMETRICALLY inside
 * `evaluateProposal` — to what a club would receive AND to what it would give
 * up. That symmetry is what makes the market feel like people rather than a
 * spreadsheet: a rebuilder sells its veteran cheap because it genuinely does not
 * value him, and refuses its 22-year-old at any veteran price because it
 * genuinely does.
 */

/** Competitive stance of a club, as the trade market sees it. */
export type ClubPostureKind = 'contend' | 'retool' | 'rebuild'

/**
 * Live roster shape a club prices positional scarcity from. Counts are of
 * NHL-calibre bodies at each group, and — on defence, where handedness actually
 * constrains a coach's pairs — split by shot side.
 */
export interface ClubDepth {
  group: Record<PositionGroup, number>
  /** Defencemen by shot side. A club thin at RD pays a premium for RD. */
  defenceBySide: Record<Handedness, number>
}

/**
 * Fallback posture when a caller hasn't supplied live club context — read off
 * the GM's philosophy so the lens is never absent. Callers inside the Career
 * always pass the real posture; tests and older call sites get this.
 */
export function defaultPostureFor(philosophy: TeamPhilosophy): ClubPostureKind {
  if (philosophy === 'WinNow') return 'contend'
  if (philosophy === 'RebuildDraft' || philosophy === 'RebuildProspects') return 'rebuild'
  return 'retool'
}

/**
 * A player a club considers a cornerstone — young enough that his best seasons
 * are ahead of him and valuable enough that moving him is a fireable offence.
 * Judged on the CLUB's book, not the market's.
 */
export const CORNERSTONE_MAX_AGE = 25
export const CORNERSTONE_VALUE = 52

/**
 * Above this club-value, the asset leaving is a real hockey player and the
 * "best asset in the deal" rule applies — quantity stops being able to buy it.
 * Deliberately low: the rule used to trigger only at star level (45), which let
 * a pile of depth pieces buy a genuine top-six forward.
 */
export const HEADLINE_MIN_VALUE = 26

/**
 * Where an asset actually sits in the organisation that holds him — the one
 * fact the club lens needs about the PIECE rather than about the club.
 *
 * Playtest A4 opened the futures half of the market: an AHL skater or a
 * rights-held junior is now tradeable, and he carries his full value. But he is
 * not on anybody's NHL roster tonight, and two of the lens's multipliers price
 * exactly that — which hole he fills, and how much of the cap he eats. Neither
 * applies to a man in Wilkes-Barre. Absent → an NHL roster player, which is how
 * every call site behaved before the farm existed.
 */
export interface AssetPlacement {
  /** True for an asset outside the NHL roster: AHL affiliate or held rights. */
  farm?: boolean
}

/** Everything a club needs to price an asset as ITSELF rather than as "the market". */
export interface ClubLens {
  philosophy: TeamPhilosophy
  posture: ClubPostureKind
  depth: ClubDepth
  /** Cap space ($) remaining. Negative = over. Drives how term/money is priced. */
  capSpace: number
  /** 0 = October … 1 = the final hours before the deadline. */
  deadlineProximity: number
  /** What the club is short of (clubNeeds.ts), read off the same roster as
   *  `depth`. A man who answers one is worth more to it. Absent → no need
   *  premium (tests and callers that build a bare lens). */
  needs?: ReadonlyArray<ClubNeed>
}

/** The lens's stated needs, from the same roster, stance and cap it prices with. */
export function lensNeeds(
  team: Team,
  players: Map<PlayerId, Player>,
  lens: Pick<ClubLens, 'posture' | 'philosophy' | 'capSpace' | 'deadlineProximity'>,
  leaving: ReadonlyArray<Player> = [],
): ClubNeed[] {
  return clubNeeds(team, players, {
    posture: lens.posture, philosophy: lens.philosophy, capSpace: lens.capSpace,
    deadlineProximity: lens.deadlineProximity, leaving,
  }).needs
}

/**
 * Build the depth half of a lens from a live roster. `leaving` are players the
 * club would be trading away — depth is judged AFTER the deal, which is how a
 * GM actually thinks ("if I move him, what am I left with?").
 */
export function clubDepthOf(
  team: Team,
  players: Map<PlayerId, Player>,
  leaving: Player[] = [],
): ClubDepth {
  const gone = new Set(leaving.map((p) => p.id as string))
  const group: Record<PositionGroup, number> = { F: 0, D: 0, G: 0 }
  const defenceBySide: Record<Handedness, number> = { L: 0, R: 0 }
  for (const id of team.roster) {
    if (gone.has(id as string)) continue
    const p = players.get(id)
    if (!p) continue
    group[groupOf(p.position)]++
    if (p.position === 'D') defenceBySide[p.handedness]++
  }
  return { group, defenceBySide }
}

/** Healthy shot-side split on an NHL blue line — three a side. */
const DEFENCE_SIDE_TARGET = 3

/**
 * Posture age curves. Anchors are (age, multiplier) applied ON TOP of the
 * market age curve, so this is the club's *disagreement* with the market, not a
 * replacement for it. A rebuilder writes down anyone over thirty; a contender
 * writes down teenagers who cannot help this spring.
 */
const POSTURE_AGE_CURVE: Record<ClubPostureKind, ReadonlyArray<readonly [number, number]>> = {
  rebuild: [[19, 1.22], [23, 1.12], [26, 0.98], [29, 0.82], [31, 0.70], [34, 0.55]],
  retool: [[19, 1.10], [23, 1.05], [27, 1.0], [30, 0.92], [33, 0.82]],
  contend: [[19, 0.84], [22, 0.93], [25, 1.02], [28, 1.10], [31, 1.06], [34, 0.94]],
}

function lerpCurve(curve: ReadonlyArray<readonly [number, number]>, x: number): number {
  const first = curve[0]!
  const last = curve[curve.length - 1]!
  if (x <= first[0]) return first[1]
  if (x >= last[0]) return last[1]
  for (let i = 1; i < curve.length; i++) {
    const [x1, y1] = curve[i]!
    if (x <= x1) {
      const [x0, y0] = curve[i - 1]!
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0)
    }
  }
  return last[1]
}

/** How much of a young player's UNREALIZED ceiling a club is willing to pay for. */
const UPSIDE_APPETITE: Record<ClubPostureKind, number> = { rebuild: 0.55, retool: 0.36, contend: 0.22 }

/**
 * The premium a club puts on a young player's unrealized ceiling, in trade
 * points, ON TOP of what the market already prices in.
 *
 * The market model (`computePlayerValue`) credits 55% of the gap to potential,
 * fading out by 24. That is a market average and it is precisely why the AI used
 * to sell blue-chip 22-year-olds for good-not-great veterans: nobody in the room
 * was pricing the ceiling. A club with a rebuild lens prices most of the rest of
 * it; a contender barely prices any.
 */
export function upsidePremium(player: Player, lens: ClubLens): number {
  if (player.age >= 26) return 0
  const ovr = ratedOverall(player)
  const gap = ratedPotential(player) - ovr
  if (gap < 2) return 0
  const ceiling = valueFromOverall(ovr + gap) - valueFromOverall(ovr)
  // How much of the gap the market already paid for (mirrors computePlayerValue).
  const alreadyPriced = player.age < 24 ? 0.55 * clamp((24 - player.age) / 6, 0, 1) : 0
  // How near the ceiling is — an 18-year-old has a decade to get there, a
  // 25-year-old is nearly who he will be.
  const proximity = clamp((26 - player.age) / 10, 0, 1)
  return ceiling * Math.max(0, 1 - alreadyPriced) * proximity * UPSIDE_APPETITE[lens.posture]
}

/**
 * Positional fit: what this club, with THIS roster, would pay extra (or less)
 * for a body at that spot. Goalies swing hardest — a club with one is a club in
 * trouble — and defence is priced by shot side, because two right-shot pairs is
 * not a blue line.
 *
 * A4 — a {@link AssetPlacement.farm} asset is priced flat here. A club thin on
 * the right side does not solve tonight's blue line by acquiring an AHL
 * right-shot, so the scarcity premium is one he has not earned; and by the same
 * token a club already deep at his spot does not discount him, because his value
 * is what he becomes, not the slot he would take this evening.
 */
export function positionalFitMultiplier(player: Player, lens: ClubLens, placement?: AssetPlacement): number {
  if (placement?.farm) return 1
  const g = groupOf(player.position)
  let m = 1
  const have = lens.depth.group[g]
  const want = GROUP_TARGET[g]
  if (have < want) m *= 1 + Math.min(0.20, (want - have) * (g === 'G' ? 0.10 : 0.035))
  else if (have >= want + 4) m *= 0.93 // a surplus club does not bid on a sixteenth forward
  if (player.position === 'D') {
    const side = lens.depth.defenceBySide[player.handedness]
    if (side <= 1) m *= 1.14
    else if (side < DEFENCE_SIDE_TARGET) m *= 1.06
    else if (side >= DEFENCE_SIDE_TARGET + 2) m *= 0.92
  }
  // The club's stated needs (clubNeeds.ts): the man who takes the job it is
  // short of is worth more to it than his book value.
  m *= needFitMultiplier(player, lens.needs)
  return m
}

/**
 * How a club's cap sheet and stance colour a CONTRACT. This is the lever the
 * playtest asked for by name: "a cap-strapped club discounts term."
 *
 *  - Money you cannot fit is worth less than money you can. A club whose whole
 *    remaining space would go on one contract prices that contract down.
 *  - Term amplifies whatever the contract already is: years on a bargain are an
 *    asset, years on an overpay are a mortgage.
 *  - A rebuilder does not want long money on an old player at any discount —
 *    those years land squarely in the seasons he is trying to be good again.
 */
export function contractLensMultiplier(player: Player, lens: ClubLens, placement?: AssetPlacement): number {
  const yrs = player.contract.yearsRemaining
  const fair = fairSalaryFor(effectiveOverall(player, ratedOverall(player))) * cupLiftFor(player)
  const richness = netHit(player) / Math.max(fair, 1e6) // >1 = paid above the curve
  let m = 1

  // Cap bite is a TONIGHT'S-ROSTER cost, so a farm asset does not pay it: his
  // salary is not on the NHL sheet, and a cap-strapped club is therefore just as
  // able to take him on as a club with room (A4).
  if (!placement?.farm) {
    const bite = netHit(player) / Math.max(lens.capSpace, 1e6)
    if (lens.capSpace <= 0) m *= 0.80
    else if (bite >= 1) m *= 0.86
    else if (bite >= 0.6) m *= 0.93
  }

  if (yrs >= 3) m *= clamp(1 + (1 - richness) * 0.10, 0.82, 1.14)
  if (lens.posture === 'rebuild' && yrs >= 3 && player.age >= 30) m *= 0.85
  if (lens.posture === 'contend' && yrs >= 4 && player.age >= 31) m *= 0.90

  // Rentals. An expiring veteran is deadline gold to a contender and close to
  // worthless to a rebuilder — and because the lens is symmetric, that is also
  // WHY the rebuilder sells him for a 2nd in February and the contender won't.
  if (isRental(player)) {
    if (lens.posture === 'contend') m *= 1 + 0.08 * lens.deadlineProximity
    else if (lens.posture === 'rebuild') m *= 0.55
    else m *= 0.8
  }

  return m
}

/** The man through this club's eyes, before any dead money in his deal. */
export function clubOnIceValue(player: Player, lens: ClubLens, placement?: AssetPlacement): number {
  const m =
    lerpCurve(POSTURE_AGE_CURVE[lens.posture], player.age) *
    positionalFitMultiplier(player, lens, placement) *
    contractLensMultiplier(player, lens, placement) *
    philosophyGainBias(lens.philosophy, { kind: 'player', player })
  return onIceValue(player) * m + upsidePremium(player, lens)
}

/**
 * What THIS club would pay for THIS player, in the shared trade currency.
 * Never equals `playerValue` except by coincidence — that is the point. Negative
 * when the deal outweighs the man. A farm contract is not on the NHL cap, so it
 * is not dead money tonight.
 */
export function clubPlayerValue(player: Player, lens: ClubLens, placement?: AssetPlacement): number {
  return clubOnIceValue(player, lens, placement) - (placement?.farm ? 0 : contractBurden(player))
}

/** Overall points a man is expected to lose in the season he turns this age. */
const seasonDecline = (age: number): number => (age <= 30 ? 0 : age <= 32 ? 0.8 : age <= 34 ? 1.5 : 2.5)

/** Seasons of a long deal a club prices before the rest stop mattering to it. */
const BURDEN_HORIZON = 6
/** Each season out counts for this much of the one before it. */
const BURDEN_YEAR_DISCOUNT = 0.85
/** The market a deal is held against rises with the cap each season. A touch
 *  under the ~4.5% the ceiling compounds at (contracts.ts CAP_GROWTH). */
const BURDEN_MARKET_GROWTH = 1.035
/** A man this good on the ice (trade points) is useful at any price: the dead
 *  money past his worth counts half, because somebody has a job for him. It
 *  fades to full price for a man nobody would dress. */
const USEFUL_WORTH = 10

/**
 * The dead money in a contract, in trade points — what a club charges to take it
 * on (and, the other way round, what it is glad to be rid of).
 *
 * Calibrated on the Perri cap-relief model: roughly a 3rd-round pick per $1M of
 * relief per season ({@link CAP_RELIEF_POINTS_PER_MILLION}). Each remaining
 * season is priced on its own, against what he should earn at the age he will be
 * that year, so term on an ageing player costs more the older he gets: the deal
 * that is fair at 31 is a mortgage at 36. The first stretch over the market is
 * ordinary noise and costs nothing (15%, or more in a league that pays above
 * the curve: see `payTolerance`), and the market grows under the deal as the cap
 * does. Dead money beyond what a useful man is worth counts half: until
 * 2026-12-23 $1.5M a year too much outweighed a first-line winger of 26.
 *
 * `fairSalaryFor` carries the league's own pay scale through the talent shift,
 * so this reads the same in a world that pays differently from the raw curve.
 */
export function contractBurden(
  player: Player,
  ovr: number = ratedOverall(player),
  /** What the club would actually pay him: the cap hit less any retained salary. */
  salary: number = netHit(player),
): number {
  const yrs = player.contract.yearsRemaining
  if (yrs < 1) return 0
  // A young player is paid for the player he is becoming: a 23-year-old on a
  // long deal at a number above today's level is a bet, not dead money.
  const grow = player.age <= 25 ? Math.max(0, ratedPotential(player) - ovr) * 0.6 : 0
  // A man producing above his ratings is earning more of his money than the
  // ratings alone say (docs/VALUE.md §2), and the reverse.
  const rated = ovr
  ovr = effectiveOverall(player, ovr)
  // Only the seasons AFTER this one are a real mortgage for an expiring deal.
  const weight = yrs === 1 ? 0.35 : 1
  const ring = cupLiftFor(player)
  let dead = 0
  let lost = 0
  for (let y = 0; y < Math.min(yrs, BURDEN_HORIZON); y++) {
    if (y > 0) lost += seasonDecline(player.age + y)
    const over = salary - fairSalaryFor(ovr + grow - lost) * ring * payTolerance() * Math.pow(BURDEN_MARKET_GROWTH, y)
    if (over > 0) dead += over * weight * Math.pow(BURDEN_YEAR_DISCOUNT, y)
  }
  // Bounded: past ~a 1st and a prospect, no club takes the deal at any price.
  const points = (dead / (1e6 * wageIndex())) * CAP_RELIEF_POINTS_PER_MILLION * 0.6
  const worth = computeOnIceValue(player, rated)
  const past = Math.max(0, points - worth) * (1 - 0.5 * clamp(worth / USEFUL_WORTH, 0, 1))
  return Math.min(45, Math.min(points, worth) + past)
}

/**
 * How much of a contract's dead money a club actually feels, by the role the
 * man has (or would have) on its roster. A first-liner on a rich deal hurts a
 * shade less than a fourth-liner on the same deal, because at least the money is
 * buying the lineup's best minutes; a young man with a job still to earn is more
 * a bet than a mistake. Star value does the rest: the burden is bounded and his
 * worth is exponential, so only a deal well past the man goes negative.
 */
export const BURDEN_BY_ROLE: Record<ClubRole, number> = {
  key: 0.8, core: 0.9, regular: 1, prospect: 0.5, depth: 1, fringe: 1,
}

/* ────────────────────────── role at the club ────────────────────────── */

/**
 * What a player IS to a particular club: the slot he fills on that roster.
 *
 * A club does not price a man by the market's average opinion alone; it prices
 * him through the job he does for it. Buffalo's second-pair left defenceman is a
 * core piece to Buffalo whatever the market thinks, and a thirteenth forward is
 * worth roughly nothing to a club that already has twelve better ones. The same
 * read runs in both directions: the club's OWN man gets a keep premium that
 * scales with his role, and an ARRIVING man is worth what his role would be on
 * the new roster (no role, no value). This is the cure for "two fringe pieces
 * and a 2nd for a young core defenceman": the fringe pieces have no job to do
 * in Buffalo, and the defenceman does.
 */
export type ClubRole = 'key' | 'core' | 'regular' | 'depth' | 'fringe' | 'prospect'

/** Lineup slots per group: [key, core, regular, depth] cumulative depth-chart cutoffs. */
const ROLE_SLOTS: Record<PositionGroup, readonly [number, number, number, number]> = {
  F: [2, 6, 9, 12],
  D: [2, 4, 6, 7],
  G: [1, 1, 2, 2],
}

const STATUS_ROLE: Record<NonNullable<Player['squadStatus']>, ClubRole> = {
  keyPlayer: 'key',
  coreStarter: 'core',
  rotation: 'regular',
  topProspect: 'prospect',
  prospect: 'prospect',
  surplus: 'fringe',
}

/**
 * The player's role on `team`. `arriving` reads him against the club's roster
 * AFTER `leaving` have gone (where would he slot in?); otherwise he is ranked
 * among his own teammates. A GM-declared squad status, when one exists, is the
 * club's own word and wins.
 */
export function clubRoleOf(
  player: Player,
  team: Team,
  players: Map<PlayerId, Player>,
  opts: { arriving?: boolean; farm?: boolean; leaving?: ReadonlyArray<Player> } = {},
): ClubRole {
  if (!opts.arriving && player.squadStatus) {
    const r = STATUS_ROLE[player.squadStatus]
    return r === 'prospect' && player.age > 23 ? 'depth' : r
  }
  const g = groupOf(player.position)
  const mine = ratedOverall(player)
  const gone = new Set((opts.leaving ?? []).map((p) => p.id as string))
  let ahead = 0
  for (const id of team.roster) {
    if (id === player.id || gone.has(id as string)) continue
    const p = players.get(id)
    if (!p || groupOf(p.position) !== g) continue
    if (ratedOverall(p) > mine) ahead++
  }
  const [key, core, regular, depth] = ROLE_SLOTS[g]
  let role: ClubRole = ahead < key ? 'key' : ahead < core ? 'core' : ahead < regular ? 'regular' : ahead < depth ? 'depth' : 'fringe'
  // A young man with real ceiling left is a futures asset whatever tonight's
  // depth chart says; a farm veteran who would not dress is a spare part.
  const upside = ratedPotential(player) - mine
  if ((role === 'depth' || role === 'fringe') && player.age <= 23 && upside >= (opts.farm ? 4 : 6)) role = 'prospect'
  else if (opts.farm && role !== 'key' && role !== 'core' && player.age <= 21) role = 'prospect'
  return role
}

/**
 * Keep premium a club puts on its OWN player, by role (a GM moving a core piece
 * answers to his owner, his room and his fans — so the price is never just the
 * book value). Strongest for young key and core players on a contender; it
 * fades with age, because a 32-year-old's best years are being sold, not kept.
 */
const KEEP_PREMIUM: Record<ClubRole, number> = {
  key: 1.32, core: 1.16, regular: 1.06, depth: 1.0, fringe: 0.85, prospect: 1.1,
}

/** Roles ordered by how much of a lineup they carry. */
const ROLE_RANK: Record<ClubRole, number> = { key: 5, core: 4, regular: 3, prospect: 2, depth: 2, fringe: 0 }

/**
 * A pending free agent on a club that is not chasing a Cup, with the deadline
 * near: he walks in July whether it sells him or not, so there is no core man to
 * keep and nobody to build around. Until 2026-12-21 such a club still asked the
 * keep premium of his depth-chart role, and turned contenders away because he
 * was "one of the players they build around" (docs/TRADING-AUDIT.md).
 */
export const onTheWayOut = (player: Player, lens: ClubLens): boolean =>
  lens.posture !== 'contend' && lens.deadlineProximity >= 0.5 && isRental(player)

export function keepMultiplier(player: Player, role: ClubRole, lens: ClubLens, isCaptain = false): number {
  let extra = KEEP_PREMIUM[role] - 1
  if (extra > 0 && onTheWayOut(player, lens)) return 1
  if (extra > 0) {
    // Young core is the franchise: the premium is biggest at 25 and under.
    if ((role === 'key' || role === 'core') && player.age <= 25) extra *= 1.6
    else if (player.age >= 33) extra *= 0.3
    else if (player.age >= 30) extra *= 0.6
    // A rebuilder selling a veteran is doing its job, not breaking up a team.
    if (lens.posture === 'rebuild' && player.age >= 28) extra *= 0.4
    // A contender breaking up its core mid-window loses the room and the fans.
    if (lens.posture === 'contend' && (role === 'key' || role === 'core')) extra += 0.06
    if (isCaptain) extra += 0.08
  }
  return 1 + extra
}

/**
 * How much of an ARRIVING player's book value a club actually counts, by the
 * role he would have on its roster. A body it has no job for is worth close to
 * nothing to it, however he grades on paper (he costs a roster spot and a
 * waiver claim); a regular or better is worth his value.
 */
export const ARRIVAL_FIT: Record<ClubRole, number> = {
  key: 1.0, core: 1.0, regular: 0.92, depth: 0.6, fringe: 0.15, prospect: 0.9,
}

/** What a man arriving on this roster is worth to this club: the job he would
 *  have, less the dead money he brings. The same sum `judgePackages` does. */
export function arrivalValue(player: Player, team: Team, players: Map<PlayerId, Player>, lens: ClubLens): number {
  const role = clubRoleOf(player, team, players, { arriving: true })
  return Math.max(0, clubOnIceValue(player, lens)) * ARRIVAL_FIT[role] - contractBurden(player) * BURDEN_BY_ROLE[role]
}

/** What a club would want to part with its own man: his worth to it, with the
 *  keep premium of his role, less the dead money it would be glad to lose. */
export function keepValue(player: Player, team: Team, players: Map<PlayerId, Player>, lens: ClubLens): number {
  const role = clubRoleOf(player, team, players)
  const keep = keepMultiplier(player, role, lens, team.captainId === player.id)
  return Math.max(
    Math.max(0, clubOnIceValue(player, lens)) * keep - contractBurden(player) * BURDEN_BY_ROLE[role],
    marketFloor(player, lens),
  )
}

/**
 * Package consolidation. A club adds up a package the way a GM does, not the way
 * a calculator does: the best piece counts in full, the second a good deal
 * less, the third and later pieces only a little — the extra bodies and the
 * seventh-round picks are what you throw in to make the call, not what makes the
 * deal. Negative pieces (a contract he is being asked to swallow) count in full.
 */
const CONSOLIDATION = [1, 0.8, 0.5, 0.35, 0.25] as const
/** The giving side is consolidated more gently: a club does feel the second
 *  and third men it loses, just less than the first. */
const LOSS_CONSOLIDATION = [1, 0.9, 0.8, 0.7, 0.6] as const

export function consolidatedValue(
  values: ReadonlyArray<number>,
  against = 0,
  weights: ReadonlyArray<number> = CONSOLIDATION,
): number {
  const pos = values.filter((v) => v > 0).sort((a, b) => b - a)
  const neg = values.filter((v) => v < 0)
  let s = 0
  pos.forEach((v, i) => {
    // A throw-in a fraction the size of the player leaving is a throw-in: it
    // helps close a deal, it does not make one. Only the supporting pieces are
    // judged this way; the headliner is judged by the headline rule.
    const small = i > 0 && against > 0 ? clamp(v / (0.4 * against), 0.35, 1) : 1
    s += v * (weights[Math.min(i, weights.length - 1)] ?? 0.25) * small
  })
  for (const v of neg) s += v
  return s
}

/**
 * QUALITY ADDS UP; JUNK DOES NOT (owner report, 2026-12-06: three 1sts, a 2nd
 * and two players "wouldn't" buy one roster player).
 *
 * The steep ladder above exists so a pile of spare parts never reads as one
 * good player. It was applied to every piece alike, and a single-best-piece
 * test sat on top of it, so three first-round picks were each "a piece below
 * his class" and counted for barely two of themselves. That is not how the
 * league prices a deal: sellers are paid in quantity all the time, as long as
 * the quantity is QUALITY (a first, a second, a real prospect, a man who takes
 * a job in the lineup).
 *
 * So a piece has a class:
 *  - QUALITY: a pick in the first two rounds, an arriving player the club has
 *    a real job for (regular or better), or a real prospect. Quality is added
 *    up on the gentle ladder: each further piece counts a little less, never
 *    much less.
 *  - the rest (day-two picks, spare bodies) stay on the steep ladder and are
 *    shrunk further when they are small next to the man leaving.
 *
 * Pieces are ranked by what they actually count for (junk after its shrink),
 * and the gentle ladder never falls faster than the steep one, so adding a
 * piece worth anything can only raise the total (see the property tests).
 */
export const QUALITY_LADDER = [1, 0.9, 0.8, 0.7, 0.6] as const

/** One piece of a package as a club counts it. */
export interface PackagePiece {
  value: number
  /** Real quality in its own class (see {@link QUALITY_LADDER}). */
  quality: boolean
}

/** A throw-in a fraction the size of the man leaving is a throw-in. */
const throwInShrink = (v: number, against: number): number =>
  against > 0 ? clamp(v / (0.4 * against), 0.35, 1) : 1

/**
 * What a package is worth to the club receiving it: quality on the gentle
 * ladder, everything else on the steep one. Negative pieces (a contract it is
 * asked to swallow) count in full. `against` is the best piece going the other
 * way, which is what a throw-in is measured against.
 */
export function packageValue(pieces: ReadonlyArray<PackagePiece>, against = 0): number {
  const pos = pieces
    .filter((p) => p.value > 0)
    .map((p) => ({ eff: p.quality ? p.value : p.value * throwInShrink(p.value, against), quality: p.quality }))
    .sort((a, b) => b.eff - a.eff)
  let s = 0
  pos.forEach((p, i) => {
    const ladder: ReadonlyArray<number> = p.quality ? QUALITY_LADDER : CONSOLIDATION
    s += p.eff * ladder[Math.min(i, ladder.length - 1)]!
  })
  for (const p of pieces) if (p.value < 0) s += p.value
  return s
}

/** The quality in a package on its own: what can lead a deal for a real player. */
export function qualityValue(pieces: ReadonlyArray<PackagePiece>): number {
  const q = pieces.filter((p) => p.quality && p.value > 0).map((p) => p.value).sort((a, b) => b - a)
  return q.reduce((s, v, i) => s + v * QUALITY_LADDER[Math.min(i, QUALITY_LADDER.length - 1)]!, 0)
}

/** A draft pick a club counts as quality in its own right: the first two rounds. */
export const isQualityPick = (pick: DraftPick): boolean => pick.round <= 2

/**
 * The same class on the MARKET's book, where there is no roster to give a man
 * a job on: a pick in the first two rounds, or a player worth an everyday
 * roster spot. Used for the assistant GM's paper read, so three 1sts read as
 * the overpay they are rather than as two-and-a-bit pieces.
 */
export const MARKET_QUALITY_VALUE = 13
export function marketPackageValue(
  assets: ReadonlyArray<{ value: number; pickRound?: number }>,
): number {
  return packageValue(assets.map((a) => ({
    value: a.value,
    quality: a.pickRound !== undefined ? a.pickRound <= 2 : a.value >= MARKET_QUALITY_VALUE,
  })))
}

/** Above this many NHL bodies a club is out of roster room: every extra man it
 *  is handed means a waiver or a demotion it did not plan for. */
export const ROSTER_SOFT_MAX = LEAGUE_RULES.rosterSoftMax
/** What each body over the soft max costs, in trade points. */
const EXTRA_BODY_COST = 4

/**
 * What THIS club would pay for THIS pick. A rebuilder's currency is futures and
 * it bids them up as the deadline nears; a contender is spending next June to
 * win this April and discounts accordingly.
 */
export function clubPickValue(
  pick: DraftPick,
  lens: ClubLens,
  ctx: AssetValueContext,
): number {
  const base = pickValue(pick, ctx)
  const postureMult =
    lens.posture === 'rebuild' ? 1.10 + 0.12 * lens.deadlineProximity
    : lens.posture === 'contend' ? 0.90 - 0.06 * lens.deadlineProximity
    : 1.0
  return base * postureMult * philosophyGainBias(lens.philosophy, { kind: 'pick', pick })
}

/**
 * THE per-club asset valuation — the same signature as {@link assetValue} but
 * seen through one club's eyes. Use this anywhere a specific front office is
 * deciding; use `assetValue` only where you genuinely mean "the market".
 */
export function clubAssetValue(
  asset: TradeAsset,
  lens: ClubLens,
  ctx: AssetValueContext,
  placement?: AssetPlacement,
): number {
  return asset.kind === 'player'
    ? clubPlayerValue(asset.player, lens, placement)
    : clubPickValue(asset.pick, lens, ctx)
}

/**
 * `clubAssetValue` plus the human-readable reasons THIS club lands where it
 * does — the lines that let the trade UI say "Detroit see him differently"
 * rather than printing a second decimal.
 */
export function describeClubValue(
  asset: TradeAsset,
  lens: ClubLens,
  ctx: AssetValueContext,
  placement?: AssetPlacement,
): { value: number; drivers: ValueDriver[] } {
  const value = clubAssetValue(asset, lens, ctx, placement)
  const market = assetValue(asset, ctx)
  const drivers: ValueDriver[] = []
  const POSTURE_WORD: Record<ClubPostureKind, string> = {
    contend: 'Contending', retool: 'Retooling', rebuild: 'Rebuilding',
  }
  drivers.push({ label: `${POSTURE_WORD[lens.posture]} club`, tone: 'flat' })

  if (asset.kind === 'player') {
    const p = asset.player
    const ageM = lerpCurve(POSTURE_AGE_CURVE[lens.posture], p.age)
    if (ageM >= 1.06) drivers.push({ label: `Age ${p.age} fits their window`, tone: 'up' })
    else if (ageM <= 0.94) drivers.push({ label: `Age ${p.age} is off their timeline`, tone: 'down' })

    const up = upsidePremium(p, lens)
    if (up >= market * 0.12) drivers.push({ label: 'They pay for the ceiling', tone: 'up' })

    if (placement?.farm) drivers.push({ label: 'Not on tonight’s roster', tone: 'flat' })

    const fit = positionalFitMultiplier(p, lens, placement)
    if (fit >= 1.05) {
      drivers.push({
        label: p.position === 'D'
          ? `Thin at ${p.handedness}-shot defence`
          : `Thin at ${p.position === 'G' ? 'goal' : p.position === 'C' ? 'centre' : 'the position'}`,
        tone: 'up',
      })
    } else if (fit <= 0.95) drivers.push({ label: 'Already deep there', tone: 'down' })

    const con = contractLensMultiplier(p, lens, placement)
    if (con <= 0.92) {
      drivers.push({
        label: lens.capSpace < netHit(p) ? 'They cannot fit the money' : 'The term scares them',
        tone: 'down',
      })
    } else if (con >= 1.06) drivers.push({ label: 'They like the contract', tone: 'up' })
  } else {
    if (lens.posture === 'rebuild') drivers.push({ label: 'Futures are their currency', tone: 'up' })
    else if (lens.posture === 'contend') drivers.push({ label: 'Picks are spending money to them', tone: 'down' })
  }

  const delta = market > 0 ? (value - market) / market : 0
  if (Math.abs(delta) >= 0.08) {
    drivers.push({
      label: `${Math.abs(delta) >= 0.2 ? 'Well ' : ''}${delta > 0 ? 'above' : 'below'} market`.replace(/^a|^b/, (c) => c.toUpperCase()),
      tone: delta > 0 ? 'up' : 'down',
    })
  }
  return { value, drivers }
}

/* ────────────────────────── retained salary ────────────────────────── */

/**
 * Retained-salary model (NHL rules):
 *  - A team can retain up to 50% of a player's cap hit per player.
 *  - A team may have at most 3 retained-salary contracts on its books at once.
 *  - A single contract can be retained at most twice (third-team broker model).
 *
 * `RetainedSalarySlot` records the retention commitment that stays with the
 * trading-away team after the deal. It is stored on the Career alongside
 * the main roster so it draws cap space.
 */
export interface RetainedSalarySlot {
  /** The player whose salary is being partially retained. */
  playerId: PlayerId
  /** Annual cap hit retained by the original team ($). */
  retainedAmount: number
  /** Contract year at which retention expires (mirrors player contract). */
  expiryYear: number
  /**
   * How many times this contract has been retained (1 or 2).
   * At 2 the slot is "fully brokered" and cannot be retained again.
   */
  retentionCount: number
}

/**
 * What the club that has him really pays: the cap hit less any part a former
 * club kept. A man already at half price is priced, fitted under the cap and
 * retained on again at that half.
 */
export function netHit(p: Player): number {
  return p.contract.salary - (p.contract.retainedByOthers ?? 0)
}

/** Max percentage of cap hit a team may retain on one player. */
export const MAX_RETAIN_PCT = 0.50
/** Max retained-salary slots a team may carry simultaneously. */
export const MAX_RETAIN_SLOTS = 3
/** Max times a single contract may be retained (enables third-team broker). */
export const MAX_RETAIN_TIMES = 2

/**
 * Validate whether a team can add a new retained-salary commitment.
 *
 * Returns null if allowed, or a string describing the violation.
 */
export function canRetain(
  player: Player,
  retainPct: number,
  currentSlots: RetainedSalarySlot[],
  existingRetentionCount: number
): string | null {
  if (retainPct <= 0 || retainPct > MAX_RETAIN_PCT) {
    return `Retention must be between 1% and ${MAX_RETAIN_PCT * 100}% of cap hit`
  }
  const activeSlots = currentSlots.filter(
    (s) => s.playerId !== player.id
  ).length
  if (activeSlots >= MAX_RETAIN_SLOTS) {
    return `Team already has ${MAX_RETAIN_SLOTS} retained salary contracts`
  }
  if (existingRetentionCount >= MAX_RETAIN_TIMES) {
    return `This contract has already been retained ${MAX_RETAIN_TIMES} times`
  }
  return null
}

/**
 * The effective cap hit a team pays after retention.
 *
 * `retainedAmount` is the dollar amount the original team keeps paying.
 * Returns `{ receiverHit, retainerHit }` — what each side counts against cap.
 */
export function retentionCapSplit(
  player: Player,
  retainedAmount: number
): { receiverHit: number; retainerHit: number } {
  return {
    receiverHit: netHit(player) - retainedAmount,
    retainerHit: retainedAmount,
  }
}

/**
 * AI-derived dollar value of $1M of cap relief per year, expressed in trade
 * points. Based on the Perri model: empirical pick cost of retained-salary
 * deals suggests ~1 round-3 equivalent pick per ~$1M/yr of cap relief.
 * We map that to trade points via the Perri curve.
 *
 * teamsPerRound=32 → round-3 slot ~97 → perriPickValue(97) ≈ 4.4 points/yr/$M
 */
export const CAP_RELIEF_POINTS_PER_MILLION = perriPickValue(97)

/**
 * AI value of a player deal WITH retained salary considered. A cap-strapped
 * buyer gains less from an expensive player; a relief provider (third-team)
 * earns pick value in return.
 *
 * `capSpaceAfter` is how much room the receiving team would have after absorbing
 * the full cap hit (before any retention). Negative = over cap.
 */
export function retentionValueBonus(
  retainedAmount: number,
  receivingTeamCapSpaceAfter: number
): number {
  if (retainedAmount <= 0) return 0
  const millionsRelieved = retainedAmount / (1e6 * wageIndex())
  // The more cap-strapped the receiver, the more they value the relief.
  const urgencyFactor = receivingTeamCapSpaceAfter < 5e6 ? 1.4 : 1.0
  return millionsRelieved * CAP_RELIEF_POINTS_PER_MILLION * urgencyFactor
}

/**
 * What keeping part of a man's salary costs the club that keeps it, in trade
 * points: at least what a year of that cap room is worth to the club getting
 * it, and more for each season it runs. Never less than the relief sells for,
 * so nobody can buy cheap relief from one club and sell it dear to another.
 */
export function retentionCost(player: Player, amount: number): number {
  if (amount <= 0) return 0
  let seasons = 0
  for (let y = 0; y < Math.min(Math.max(1, player.contract.yearsRemaining), BURDEN_HORIZON); y++) seasons += Math.pow(BURDEN_YEAR_DISCOUNT, y)
  return (amount / (1e6 * wageIndex())) * CAP_RELIEF_POINTS_PER_MILLION * Math.max(1.4, seasons * 0.6)
}

/** How many times part of this man's salary has been kept on his current deal. */
export function timesRetained(player: Player, teams: Iterable<Team>): number {
  let n = 0
  for (const t of teams) for (const s of t.finances.retained ?? []) if (s.playerId === (player.id as string)) n++
  return n
}

/**
 * Book an agreed retention: his new club counts only the balance, and the club
 * that sent him pays the kept part until the contract runs out.
 */
export function bookRetention(args: { player: Player; from: Team; amount: number }): void {
  const { player, from, amount } = args
  if (amount <= 0) return
  player.contract.retainedByOthers = (player.contract.retainedByOthers ?? 0) + amount
  from.finances.retained = [
    ...(from.finances.retained ?? []),
    { playerId: player.id as string, amount, expiryYear: player.contract.expiryYear },
  ]
}

/* ────────────────────────── proposal evaluation ────────────────────────── */

/** One side of a trade, with assets resolved to full objects. */
export interface TradePackage {
  players: Player[]
  picks: DraftPick[]
  /** Optional retained salary amounts, keyed by player id (string). */
  retainedAmounts?: Map<string, number>
}

export interface ProposalEvaluation {
  verdict: 'accept' | 'reject' | 'counter'
  /** AI GM's reasoning, shown to the user verbatim. */
  message: string
  /**
   * Additional value (trade points) the partner wants ADDED to the user's
   * side before they would accept. 0 when the verdict is 'accept'; the Career
   * uses it to assemble a concrete counter-offer.
   */
  counterAskValue: number
  /** Why: the rule that decided it. Additive; always set by `evaluateProposal`. */
  code?: ProposalCode
  /** The player the rule was about (the man they will not move, the piece the
   *  deal is led by), when there is one. */
  about?: Player
  /** `rosterShort` only: the position group the deal would leave them short at. */
  shortGroup?: PositionGroup
}

export type PositionGroup = 'F' | 'D' | 'G'

export const groupOf = (pos: Position): PositionGroup => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F')

/** Healthy roster sizes a club wants per group; below these, arrivals at the group are worth extra. */
export const GROUP_TARGET: Record<PositionGroup, number> = { F: 12, D: 6, G: 2 }

export function groupCounts(
  team: Team,
  players: Map<PlayerId, Player>,
  leaving: Player[]
): Record<PositionGroup, number> {
  const leavingIds = new Set(leaving.map((p) => p.id))
  const counts: Record<PositionGroup, number> = { F: 0, D: 0, G: 0 }
  for (const id of team.roster) {
    if (leavingIds.has(id)) continue
    const p = players.get(id)
    if (p) counts[groupOf(p.position)]++
  }
  return counts
}

const sumSalary = (ps: Player[], retainedAmounts?: Map<string, number>): number =>
  ps.reduce((s, p) => {
    const retained = retainedAmounts?.get(p.id as string) ?? 0
    return s + (netHit(p) - retained)
  }, 0)

/** Earliest draft year named in the proposal — the discounting baseline. */
const baselineYear = (picks: DraftPick[]): number =>
  picks.length === 0 ? 0 : picks.reduce((min, p) => Math.min(min, p.year), Infinity)

const round1 = (v: number): number => Math.round(v * 10) / 10

/**
 * A key or core player whose club value clears this triggers the "best asset
 * in the deal" rule even below {@link HEADLINE_MIN_VALUE}: a young second-pair
 * defenceman is a modest number on the market and still the piece the deal is
 * about.
 */
export const CORE_HEADLINE_MIN = 12

/** A value gap no bigger than a late-round pick (≈ a 6th/7th on the scale):
 *  close enough that the answer is "throw in a pick", never "not close". */
export const LATE_PICK_GAP = 3

/**
 * A value gap said the way a GM says it — in the draft-pick currency the scale
 * is built on, never as a percentage. Thresholds sit on the Perri curve (a mid
 * 1st ≈ 28, a mid 2nd ≈ 17, the long flat tail of rounds 3–7 at ~8–13).
 */
export function shortfallWords(points: number): string {
  if (points < 4) return 'a late-round pick'
  if (points < 10) return 'a mid-round pick'
  if (points < 18) return 'a 2nd-round pick'
  if (points < 32) return 'a 1st-round pick'
  if (points < 55) return 'a 1st and a real prospect'
  return 'a front-line player'
}

/* ────────────────────────── is he available at all? ────────────────────────── */

/**
 * Whether a club would move one of its own men at all, before any price.
 *
 *  - `noTrade`     he holds a no-trade clause and has not waived it.
 *  - `justSigned`  he is in the first season of a long deal the club gave him.
 *                  Nobody signs a man for three years and moves him in the
 *                  first: it tells every agent in the league what the club's
 *                  word is worth.
 *  - `cornerstone` young and valuable enough on THIS club's book that only a
 *                  player of his own class brings him back (the 2026-10-31
 *                  rule; unchanged).
 *  - `winNowCore`  a contender's key or core lineup player. A club trying to
 *                  win this spring does not sell him for futures at any price:
 *                  picks do not dress. A man who helps it now has to come back.
 *                  It will listen on futures only when it is being squeezed:
 *                  out of cap room, or glad to be rid of the contract.
 *  - `open`        a price gets him.
 *
 * ONE definition, read by the acceptance math (`evaluateProposal`), by what a
 * rival GM says when asked about a man, and by who goes on the league block,
 * so the three can never disagree.
 */
export type Availability = 'open' | 'noTrade' | 'justSigned' | 'cornerstone' | 'winNowCore'

/** The age a signed regular stops being part of a club's next team. */
const YOUNG_REGULAR_MAX_AGE = 25

/**
 * A young man with a lineup job and years left on his deal: the kind of player a
 * club builds with. He can be what a deal is ABOUT (a hockey trade, the piece a
 * seller asks for), never the salary that makes somebody else's rental fit. On
 * deadline day (seen 2026-12-27) a contender sent a 22-year-old top-four defenceman
 * with five years left as "salary", with its first on top, for a pending free
 * agent.
 */
export function isYoungRegular(player: Player, team: Team, players: Map<PlayerId, Player>): boolean {
  if (player.age > YOUNG_REGULAR_MAX_AGE || player.contract.yearsRemaining < 2) return false
  if (playerValue(player) < MIN_SHOP_VALUE) return false
  return ROLE_RANK[clubRoleOf(player, team, players)] >= ROLE_RANK.regular
}

/** How much of a young regular has to come back in something that lasts. */
const LASTING_SHARE = 0.9

/** A pending free agent: the club that gets him may have him only until summer. */
const isPendingFreeAgent = (p: Player): boolean => p.contract.yearsRemaining <= 1 && isRental(p)

/**
 * A SIGNED YOUNG REGULAR DOES NOT GO FOR A RENTAL (owner rule: no deal a real GM
 * would not make). `leaving` go from `team`; `arriving` come back. When a young
 * regular is leaving and a pending free agent is part of the return, the
 * pieces that last (signed men, prospects, picks) have to come to most of him
 * on their own. Null: the rule has nothing to say. With no pending free agent
 * coming back it never does, so a signed-for-signed deal is judged on its price.
 *
 * ONE definition, on the market's book: every club's answer, the counter it
 * makes, what it asks the GM for, and the assistant GM's warning about the
 * GM's own young men.
 */
export function youngForRental(args: {
  leaving: ReadonlyArray<Player>
  arriving: Pick<TradePackage, 'players' | 'picks'>
  team: Team
  players: Map<PlayerId, Player>
  year: number
  /** How the reader values an arriving man (the GM's scouts). Default: exact. */
  worthOf?: (p: Player) => number
}): { young: Player; rental: Player; short: number } | null {
  const value = args.worthOf ?? ((p: Player) => playerValue(p))
  const rental = args.arriving.players.filter(isPendingFreeAgent).sort((a, b) => playerValue(b) - playerValue(a))[0]
  if (!rental) return null
  const young = args.leaving.filter((p) => args.team.roster.includes(p.id) && isYoungRegular(p, args.team, args.players))
    .sort((a, b) => playerValue(b) - playerValue(a))
  if (young.length === 0) return null
  const lasting = marketPackageValue([
    ...args.arriving.players.filter((p) => !isPendingFreeAgent(p)).map((p) => ({ value: value(p) })),
    ...args.arriving.picks.map((k) => ({ value: pickValue(k, { year: args.year }), pickRound: k.round })),
  ])
  const short = marketPackageValue(young.map((p) => ({ value: playerValue(p) }))) * LASTING_SHARE - Math.max(0, lasting)
  return short > 0 ? { young: young[0]!, rental, short } : null
}

/** A long deal is one a club does not walk away from in its first season. */
export const JUST_SIGNED_MIN_TERM = 3
/** Under this much room a club is being squeezed and will listen on anybody. */
export const CAP_SQUEEZE_ROOM = 1_000_000
/** Dead money (trade points) past which a club is glad to see a contract go. */
export const GLAD_TO_SHED_BURDEN = 3

/** In the first season of a long deal his club gave him (entry deals excepted:
 *  a signed draft pick is still a prospect, and prospects move). */
export function isJustSigned(player: Player): boolean {
  const c = player.contract
  return c.entryLevel === undefined && c.termYears !== undefined &&
    c.termYears >= JUST_SIGNED_MIN_TERM && c.yearsRemaining === c.termYears
}

export function availabilityOf(
  player: Player,
  team: Team,
  players: Map<PlayerId, Player>,
  lens: ClubLens,
  opts: { farm?: boolean; ntcWaived?: boolean } = {},
): Availability {
  if (player.contract.noTradeClause && !opts.ntcWaived) return 'noTrade'
  const farm = opts.farm === true
  if (!farm && isJustSigned(player)) return 'justSigned'
  if (player.age <= CORNERSTONE_MAX_AGE && clubPlayerValue(player, lens, { farm }) >= CORNERSTONE_VALUE) return 'cornerstone'
  if (!farm && lens.posture === 'contend') {
    const role = clubRoleOf(player, team, players)
    if (role === 'key' || role === 'core') {
      const squeezed = lens.capSpace < CAP_SQUEEZE_ROOM
      const gladToShed = contractBurden(player) * BURDEN_BY_ROLE[role] >= GLAD_TO_SHED_BURDEN
      if (!squeezed && !gladToShed) return 'winNowCore'
    }
  }
  return 'open'
}

/* ────────────────────────── who goes on the block ────────────────────────── */

/**
 * Why a club would put one of its men on the block. A name is only out there
 * for a reason a GM could say out loud (owner, 2026-12-06: "so many franchise
 * players on the block for no reason").
 *
 *  - `unhappy`    he wants out (a trade request, or a room he has given up on).
 *  - `capSqueeze` the club is out of cap room and he is real money.
 *  - `expiring`   a pending free agent on a club that is not chasing a Cup.
 *  - `decline`    a veteran past 32 with term left, on a club that is not contending.
 *  - `logjam`     a real NHL player the club has no lineup job for.
 */
export type BlockReason = 'unhappy' | 'capSqueeze' | 'expiring' | 'decline' | 'logjam'

/** Money that makes a man worth moving when the cap is the problem. */
export const SQUEEZE_MIN_SALARY = 2_500_000
/** The age a veteran with term left becomes one a non-contender shops. */
export const DECLINE_AGE = 32
/** Under this morale a man has stopped wanting to be there. */
export const UNHAPPY_MORALE = 35

/**
 * The reason this club would shop this man, or null: he is not on the block.
 * Reads {@link availabilityOf} first, so nobody the club would refuse to move
 * (a clause, a new deal, a cornerstone, a contender's core) is ever listed.
 * A key player (the top of the lineup) is listed only when he wants out or
 * is a pending free agent on a rebuilding club: the rare real reasons.
 */
export function blockReasonOf(
  player: Player,
  team: Team,
  players: Map<PlayerId, Player>,
  lens: ClubLens,
  opts: { wantsOut?: boolean; minValue?: number } = {},
): BlockReason | null {
  if (player.injuryStatus !== null) return null
  if (availabilityOf(player, team, players, lens) !== 'open') return null
  // A man nobody would give anything for is not "on the block", he is on waivers.
  if (playerValue(player) < (opts.minValue ?? MIN_SHOP_VALUE)) return null
  const role = clubRoleOf(player, team, players)
  if (opts.wantsOut || player.morale < UNHAPPY_MORALE) return 'unhappy'
  const key = role === 'key'
  if (!key && lens.capSpace < CAP_SQUEEZE_ROOM && netHit(player) >= SQUEEZE_MIN_SALARY) return 'capSqueeze'
  if (isRental(player) && player.age >= 26 && lens.posture !== 'contend' && (!key || lens.posture === 'rebuild')) return 'expiring'
  if (!key && player.age >= DECLINE_AGE && lens.posture !== 'contend' && player.contract.yearsRemaining >= 2) return 'decline'
  if ((role === 'depth' || role === 'fringe') && player.age >= 24) return 'logjam'
  return null
}

/** Why a proposal got the answer it did, for callers that must not re-derive
 *  the rule from the prose (the assistant GM's read, the ask builder). */
export type ProposalCode =
  /** Accepted. */
  | 'accept'
  /** Enough quality, not enough value: the gap is `counterAskValue`. */
  | 'value'
  /** A hard fact, no price changes it. */
  | 'noTrade' | 'cap' | 'rosterShort' | 'nothing' | 'justSigned'
  /** They cannot keep any more salary: three contracts already. */
  | 'retainSlots'
  /** A contender's core piece and nothing that helps it now coming back. */
  | 'winNowCore'
  /** A cornerstone and no player of his class coming back. */
  | 'cornerstone'
  /** The package is not led by quality: day-two picks and spare bodies. */
  | 'class'
  /** Their signed young regular for a pending free agent ({@link youngForRental}). */
  | 'rental'

/** One side's assets as a club counts them, with the pieces that decide it. */
export interface JudgedPackages {
  /** What the club receives, role-fitted and consolidated, net of roster cost. */
  gain: number
  /** What the club gives up, with its keep premium on its own players. */
  loss: number
  /** The single most valuable piece it gives up (keep premium applied). */
  bestOut: number
  bestOutRole: ClubRole | null
  bestOutPlayer: Player | null
  /** The single most valuable piece coming back (fit applied). */
  bestIn: number
  /** Arriving players who would have no job on the club's roster. */
  noRoleArrivals: Player[]
  /** Roster cost charged for bodies beyond the soft max. */
  rosterCost: number
  /** The quality coming back, added up on its own ({@link qualityValue}): what
   *  the "led by quality" rule reads. Firsts, seconds, real prospects and men
   *  with a job count; day-two picks and spare bodies do not. */
  qualityIn: number
  /** Does a man who helps tonight come back: an arriving NHL player with a
   *  lineup job, worth at least half the best man leaving? */
  helpNowIn: boolean
  /** `gain` without the pending free agents: what the club still has next year. */
  lastingGain: number
}

/**
 * THE package judgement — how one club adds up both sides of a deal. Shared by
 * the acceptance math (`evaluateProposal`) and the trade builder's partner book,
 * so what the UI calls "their book" is exactly what the GM decides on.
 *
 *  - Its OWN players leave at lens value × a keep premium set by their role on
 *    its roster ({@link keepMultiplier}).
 *  - ARRIVING players count at lens value × the fit of the job they would have
 *    ({@link ARRIVAL_FIT}); a body with no role is worth almost nothing.
 *  - The arriving package is consolidated ({@link consolidatedValue}): the best
 *    piece in full, the rest steeply less. Quantity cannot buy quality.
 *  - Every NHL body beyond the soft roster max costs a little — he means a
 *    waiver or a demotion the club did not plan.
 *  - Bad contracts are negative (see {@link contractBurden}) and count in full.
 */
/**
 * How much of an arriving contract's dead money a club FEELS, by how much room
 * it will still have and what it is doing with it. A rebuilding club with a
 * fifth of the cap empty is in the business of taking money for assets (the
 * real league's cap-dump market); a contender with no room feels every dollar.
 * Until 2026-12-14 every club felt it in full, and no salary dump in the
 * league cleared even with a first attached (playtest: "salary dumps never
 * clear"). The bound keeps half the burden on the books whatever the room.
 */
export function roomToBurn(posture: ClubPostureKind, salaryCap: number, capAfter: number): number {
  const room = (salaryCap - capAfter) / Math.max(1, salaryCap)
  if (room <= 0.05) return 1
  const appetite = posture === 'rebuild' ? 0.5 : posture === 'retool' ? 0.3 : 0.1
  return 1 - appetite * Math.min(1, (room - 0.05) / 0.12)
}

export function judgePackages(args: {
  give: TradePackage
  receive: TradePackage
  partnerTeam: Team
  partnerPlayers: Map<PlayerId, Player>
  lens: ClubLens
  ctx: AssetValueContext
  isFarm: (p: Player) => boolean
  partnerCapUsed: number
  outgoingSalary: number
  /** See `evaluateProposal`'s `betweenClubs`. */
  betweenClubs?: boolean
}): JudgedPackages {
  const { give, receive, partnerTeam, partnerPlayers, lens, ctx, isFarm } = args
  const pick = (p: DraftPick): number => clubPickValue(p, lens, ctx)

  // Gain side: each arriving player at the worth of his job here.
  const noRoleArrivals: Player[] = []
  const gainPieces: PackagePiece[] = []
  const lastingPieces: PackagePiece[] = []
  /** Arriving NHL men with a lineup job, at book: who could replace a man leaving. */
  const lineupArrivals: number[] = []
  for (const p of give.players) {
    const farm = isFarm(p)
    const book = clubOnIceValue(p, lens, { farm })
    const role = clubRoleOf(p, partnerTeam, partnerPlayers, { arriving: true, farm, leaving: receive.players })
    if (role === 'fringe') noRoleArrivals.push(p)
    if (!farm && ROLE_RANK[role] >= ROLE_RANK.regular) lineupArrivals.push(book)
    // Retained salary: if the other side keeps part of his cap hit, the deal is
    // judged at the price the club would really pay (fresh roster cap, not the
    // stale stored field). A farm contract is not on the NHL cap, so it is not
    // dead money tonight.
    const retained = give.retainedAmounts?.get(p.id as string) ?? 0
    const capAfter = args.partnerCapUsed + (netHit(p) - retained) - args.outgoingSalary
    // Room only softens a dump that pays for itself: nobody takes a bad deal
    // for nothing, whatever his cap sheet looks like.
    const sweetened = give.picks.length > 0 || give.players.length > 1
    const burden = farm ? 0 : contractBurden(p, ratedOverall(p), netHit(p) - retained) * BURDEN_BY_ROLE[role] * (sweetened ? roomToBurn(lens.posture, partnerTeam.finances.salaryCap, capAfter) : 1)
    const worth = Math.max(0, book) * ARRIVAL_FIT[role]
    // The relief makes him a bargain, and a bargain is worth what a bargain is
    // worth: half of a useless man's deal is still a useless man's deal.
    const relief = Math.min(retentionValueBonus(retained, partnerTeam.finances.salaryCap - capAfter), worth * MAX_BARGAIN_PREMIUM)
    // Quality in its own class: a man the club has a lineup job for, or a
    // prospect worth a phone call. A spare body is not, whatever he grades.
    const quality = ROLE_RANK[role] >= ROLE_RANK.regular || (role === 'prospect' && book >= MIN_SHOP_VALUE)
    gainPieces.push({ value: worth + relief - burden, quality })
    if (!isPendingFreeAgent(p)) lastingPieces.push(gainPieces[gainPieces.length - 1]!)
  }
  const pickPieces = give.picks.map((p) => ({ value: pick(p), quality: isQualityPick(p) }))
  gainPieces.push(...pickPieces)
  lastingPieces.push(...pickPieces)

  // Loss side: its own men at book × keep premium; picks at book.
  const lossPieces: number[] = []
  let bestOut = 0
  let bestOutRole: ClubRole | null = null
  let bestOutPlayer: Player | null = null
  // Replacement in kind: a club swapping a core piece for another core piece is
  // re-shaping its roster, not losing a job it cannot fill — the keep premium
  // is mostly for the hole a departure leaves. So it shrinks when an arriving
  // player would take an equal-or-better role at comparable book value.
  const arrivals = give.players.map((p) => ({
    rank: ROLE_RANK[clubRoleOf(p, partnerTeam, partnerPlayers, { arriving: true, farm: isFarm(p), leaving: receive.players })],
    book: clubOnIceValue(p, lens, { farm: isFarm(p) }),
  }))
  for (const p of receive.players) {
    const role = clubRoleOf(p, partnerTeam, partnerPlayers, { farm: isFarm(p) })
    const book = clubOnIceValue(p, lens, { farm: isFarm(p) })
    let keep = keepMultiplier(p, role, lens, partnerTeam.captainId === p.id)
    if (keep > 1 && arrivals.some((a) => a.rank >= ROLE_RANK[role] && a.book >= book * 0.75)) keep = 1 + (keep - 1) * 0.35
    // A contender does not sell a lineup regular for futures: it is trying to
    // win this spring, and picks do not dress.
    else if (lens.posture === 'contend' && ROLE_RANK[role] >= ROLE_RANK.regular && !isFarm(p) &&
      !arrivals.some((a) => a.rank >= ROLE_RANK.regular)) keep += 0.12
    // Symmetric: a club is glad to see its own dead money go.
    const shed = isFarm(p) ? 0 : contractBurden(p) * BURDEN_BY_ROLE[role]
    // Salary it is asked to keep is a bill it pays for a man who is gone.
    const kept = retentionCost(p, receive.retainedAmounts?.get(p.id as string) ?? 0)
    // A GM who has no use for a man still knows what the other thirty-one
    // would pay for him, and does not sell far under it.
    const own = (book > 0 ? book * keep : book) - shed
    const v = (args.betweenClubs ? own : Math.max(own, marketFloor(p, lens))) + kept
    lossPieces.push(v)
    if (v > bestOut) { bestOut = v; bestOutRole = role; bestOutPlayer = p }
  }
  for (const p of receive.picks) lossPieces.push(pick(p))
  // The same consolidation on the way out: a club giving up two pieces is
  // judged on its best one first, exactly as it judges what comes back. Only
  // the throw-in discount is one-sided (it is about the player LEAVING).
  const loss = consolidatedValue(lossPieces, 0, LOSS_CONSOLIDATION)

  // Roster crunch. A club takes one body back for one body out without a
  // thought; every extra NHL man beyond that is a lineup decision it did not
  // plan (somebody sits or gets waived), and past the soft max it is a waiver
  // claim it hands away for nothing.
  const nhlIn = give.players.filter((p) => !isFarm(p)).length
  const nhlOut = receive.players.filter((p) => !isFarm(p)).length
  const netIn = nhlIn - nhlOut
  const after = partnerTeam.roster.length + netIn
  const overMax = Math.max(0, Math.min(netIn, after - ROSTER_SOFT_MAX))
  const rosterCost = (Math.max(0, netIn - 1) + overMax) * EXTRA_BODY_COST

  const gain = packageValue(gainPieces, bestOut) - rosterCost
  const lastingGain = packageValue(lastingPieces, bestOut) - rosterCost
  const bestIn = Math.max(0, ...gainPieces.map((g) => g.value))
  const qualityIn = qualityValue(gainPieces)
  const bestOutBook = bestOutPlayer ? clubOnIceValue(bestOutPlayer, lens, { farm: isFarm(bestOutPlayer) }) : 0
  const helpNowIn = lineupArrivals.some((b) => b >= bestOutBook * HELP_NOW_SHARE)
  return { gain, loss, bestOut, bestOutRole, bestOutPlayer, bestIn, noRoleArrivals, rosterCost, qualityIn, helpNowIn, lastingGain }
}

/** A man "who helps now" has to be at least this much of the man he replaces. */
export const HELP_NOW_SHARE = 0.5

/**
 * THE SELLER KNOWS THE MARKET. The lens says what a man is worth to his own
 * club, and a rebuilder honestly has little use for a 30-year-old on an
 * expiring deal. But its GM also knows a contender would pay a first for him,
 * so he does not let him go for a third-round pick. Without this floor a
 * rebuilder's best rental (market value "core piece") went for one day-two
 * pick, to be flipped to a contender the same afternoon for three times that.
 *
 * So a club never sells its own man for much less than the market would pay.
 * It stays the cheapest place to shop (it sells UNDER the market, and a seller
 * with an expiring man gives more away as the deadline closes on him), without
 * being an arbitrage machine. A contract the market would not touch has no
 * floor: there is nothing under it.
 */
export const MARKET_FLOOR_SHARE = 0.85
/** How much of that floor a non-contender gives away on a rental at the buzzer. */
export const RENTAL_DEADLINE_GIVE = 0.15

export function marketFloor(player: Player, lens: ClubLens): number {
  const market = playerValue(player)
  if (market <= 0) return -Infinity
  const pressed = isRental(player) && lens.posture !== 'contend'
  return market * (MARKET_FLOOR_SHARE - (pressed ? RENTAL_DEADLINE_GIVE * lens.deadlineProximity : 0))
}

/**
 * Evaluate a user proposal FROM THE PARTNER'S PERSPECTIVE. `give` is what the
 * user gives up (the partner receives), `receive` is what the user gets back
 * (the partner loses). The partner accepts when it gains ~3% in value (with a
 * seeded ±4% mood wiggle), counters when the offer is within 15% of that bar,
 * and rejects otherwise. No-trade clauses and the partner's salary cap are
 * hard gates checked before any value math.
 *
 * Philosophy biases (WinNow / FavorYoung / RebuildDraft / RebuildProspects)
 * are applied to the gain side so each club values assets differently.
 * Retained salary reduces the effective cap hit counted against the partner's
 * cap and adds bonus value reflecting cap relief.
 */
export function evaluateProposal(args: {
  give: TradePackage
  receive: TradePackage
  partnerTeam: Team
  partnerPlayers: Map<PlayerId, Player>
  rng: Rng
  /** The proposing GM's standing with this club (0–100, 50 = neutral). A friendly
   *  GM gets a slightly easier ask; a frosty one a harder one. Omitted/50 → no
   *  change (keeps existing trade behaviour byte-identical). */
  relationship?: number
  /** Persona-derived philosophy override (Living World LW3). Absent → the
   *  original hash-based teamPhilosophy (back-compat). */
  philosophy?: TeamPhilosophy
  /** Real-GM context (LW3 realism overhaul): the partner's competitive stance
   *  and deadline proximity (0 = October, 1 = the final hours). Shapes what
   *  THIS club would actually pay for — rentals, futures, urgency. */
  context?: { posture: 'contend' | 'retool' | 'rebuild'; deadlineProximity: number }
  /** #186: player ids whose no-trade clause has been waived for THIS deal (agent
   *  sign-off / an acceptable-destination list). Absent → no waivers (identical
   *  to the original behaviour). */
  waivedNtcIds?: ReadonlySet<string>
  /** Playtest A4: ids in either package that are ORG assets rather than NHL
   *  roster players — an AHL affiliate skater or a rights-held junior. They
   *  carry full trade value (that is the point of a futures market) but they
   *  occupy no NHL roster slot and no cap space, so they must be kept out of the
   *  cap fit and the "don't leave yourself short" roster check. Absent → every
   *  named player is treated as an NHL roster player (the original behaviour). */
  nonRosterIds?: ReadonlySet<string>
  /** The league year the trade UI values picks against (`pickValue`'s `year`).
   *  Absent → the earliest pick named in the deal (the original behaviour). */
  year?: number
  /**
   * Two AI clubs dealing with each other. Their deals are BUILT by the league
   * market off both clubs' books (aiMarket.ts: a seller's veteran, a hockey
   * trade, a cap dump), and nobody there is working the gap between a seller's
   * lens and the market. So the three seller guards that answer a human GM
   * (the market floor, "he just signed", "a contender's core does not go for
   * futures") are not applied; value, class, cap and roster rules all are.
   * Measured on the imported 32-club league, two seasons, seed 2029: with the
   * guards on between AI clubs the league made 65 trades a season (band
   * 70-130, hockey trades 43 -> 16); with them off 79.5 (84.5 before 2026-12).
   * (Those are one seed. Over three seeds the level was about 80 either way;
   * see docs/LIVING-WORLD-ECONOMY-AND-AI.md section 6 for the measurement and
   * for how the market reached about 100 with these rules unchanged.)
   * Every deal with the GM's own club leaves this off.
   */
  betweenClubs?: boolean
  /** Replace the seeded mood wiggle (−0.04 … +0.04 on the bar) with a fixed one.
   *  A GM quoting a price quotes it at his firmest (`MOOD_FIRMEST`), so the
   *  package he names still clears the bar on the day it is actually offered. */
  mood?: number
  /** Consequences layer: a rival GM the user has fleeced more than once sets
   *  a higher bar (added to the acceptance threshold). Absent/0 → unchanged. */
  grudge?: number
}): ProposalEvaluation {
  const { give, receive, partnerTeam, partnerPlayers, rng } = args
  /** True for a farm/prospect asset: real value, no cap hit, no roster slot. */
  const isFarm = (p: Player): boolean => args.nonRosterIds?.has(p.id as string) ?? false

  // Draw the mood wiggle up front so rng consumption is identical on every
  // path — repeat evaluations with the same seed must match exactly.
  const drawn = rng.float(-MOOD_FIRMEST, MOOD_FIRMEST)
  const moodThreshold = 1.03 + (args.mood ?? drawn)
  // Relationship nudge applied AFTER the draw so RNG order is unchanged.
  const relAdj = ((50 - (args.relationship ?? 50)) / 50) * 0.1 // ±0.10 at the extremes
  let threshold = moodThreshold + relAdj + Math.max(0, args.grudge ?? 0)

  const waived = args.waivedNtcIds
  const ntc = [...give.players, ...receive.players].find(
    (p) => p.contract.noTradeClause && !(waived?.has(p.id as string) ?? false)
  )
  if (ntc) {
    return {
      verdict: 'reject',
      message: `${ntc.name} has a no-trade clause — that deal is a non-starter.`,
      counterAskValue: 0,
      code: 'noTrade',
      about: ntc,
    }
  }

  // Cap check: retained salary on incoming players reduces the partner's cap hit.
  // Compute the partner's cap hit from their ACTUAL roster, not the stored
  // finances.capUsed — that field goes stale across a season (retirements,
  // departures, ELCs, call-ups) and a stale-high value wrongly rejects deals
  // that actually shed salary. Matches how applyTrade recomputes cap.
  const incomingSalary = sumSalary(give.players.filter((p) => !isFarm(p)), give.retainedAmounts)
  const outgoingSalary = sumSalary(receive.players.filter((p) => !isFarm(p)), receive.retainedAmounts)
  const keeping = receive.retainedAmounts ? [...receive.retainedAmounts.values()].filter((v) => v > 0).length : 0
  if (keeping > 0 && (partnerTeam.finances.retained?.length ?? 0) + keeping > MAX_RETAIN_SLOTS) {
    return {
      verdict: 'reject',
      message: `${partnerTeam.name} can't keep any more salary. They would be paying part of more than ${MAX_RETAIN_SLOTS} contracts.`,
      counterAskValue: 0,
      code: 'retainSlots',
    }
  }
  const partnerCapUsed = rosterCapUsed(partnerTeam, partnerPlayers)
  const capAfter = partnerCapUsed + incomingSalary - outgoingSalary
  // A club already over the line is not refused a deal that takes money OFF
  // its books: that is the deal it is looking for. (Until 2026-12 a
  // cap-squeezed club "couldn't fit" one pick coming back for a $3M winger.)
  if (capAfter > partnerTeam.finances.salaryCap && incomingSalary > outgoingSalary) {
    return {
      verdict: 'reject',
      message: `${partnerTeam.name} can't fit those contracts — the deal would put them over the salary cap.`,
      counterAskValue: 0,
      code: 'cap',
    }
  }

  /* ── real-GM rule: never leave yourself short ──
   * A club will not deal itself below a playable roster at any position, no
   * matter the value coming back at other spots. Nobody trades their only
   * goalie for three wingers. */
  {
    const post: Record<PositionGroup, number> = { F: 0, D: 0, G: 0 }
    const outIds = new Set(receive.players.map((pl) => pl.id as string))
    for (const id of partnerTeam.roster) {
      if (outIds.has(id as string)) continue
      const pl = partnerPlayers.get(id)
      if (pl) post[groupOf(pl.position)]++
    }
    for (const pl of give.players) if (!isFarm(pl)) post[groupOf(pl.position)]++
    // One short up front is recallable from the farm; gutted is gutted. In the
    // crease a club may move its STARTER as long as one NHL goalie stays: the
    // backup takes the net and the farm sends up the second (the career's
    // emergency recall does it the same night). Until 2026-12-14 the floor was
    // two for everyone, which blocked every starting goalie in the league
    // ("would leave them short in the crease") unless a goalie came back. The
    // backup alone still does not go for skaters.
    const MIN: Record<PositionGroup, number> = { F: 8, D: 4, G: 2 }
    const partnerStarter = partnerTeam.roster
      .map((id) => partnerPlayers.get(id))
      .filter((pl): pl is Player => !!pl && pl.position === 'G')
      .sort((a, b) => ratedOverall(b) - ratedOverall(a))[0]?.id
    for (const g of ['F', 'D', 'G'] as const) {
      const netOut =
        receive.players.filter((pl) => !isFarm(pl) && groupOf(pl.position) === g).length -
        give.players.filter((pl) => !isFarm(pl) && groupOf(pl.position) === g).length
      // The starter may go (the backup takes the net); the backup alone may not.
      const starterOut = g === 'G' && post.G >= 1 && receive.players.some((pl) => !isFarm(pl) && pl.position === 'G' && pl.id === partnerStarter)
      if (netOut > 0 && post[g] < (starterOut ? 1 : MIN[g])) {
        const short = g === 'G' ? 'in the crease' : g === 'D' ? 'on the blue line' : 'up front'
        return {
          verdict: 'reject',
          message: `${partnerTeam.name} won't do it — the deal would leave them short ${short}, and no return at other positions fixes that.`,
          counterAskValue: 0,
          code: 'rosterShort',
          shortGroup: g,
        }
      }
    }
  }

  // The discounting baseline. Callers that know the league year pass it, so the
  // AI discounts a future pick exactly as the trade builder shows it; without
  // it the earliest named pick is the baseline (an all-futures package then
  // read as if every pick were this June's).
  const year = args.year ?? baselineYear([...give.picks, ...receive.picks])

  const philosophy = args.philosophy ?? teamPhilosophy(partnerTeam.id)
  const ctx = args.context

  /* ── THE LENS ──
   * The partner prices every asset in this deal as ITSELF: its posture, its GM,
   * the shape of its roster after the deal, its cap sheet, the date. The SAME
   * lens is used on both sides, which is the whole point — a rebuilder both
   * sells its 31-year-old cheap and refuses its 22-year-old, because those are
   * the same belief seen from two directions. */
  const lens: ClubLens = {
    philosophy,
    posture: ctx?.posture ?? defaultPostureFor(philosophy),
    // Depth judged AFTER the players it is sending out have left the room.
    depth: clubDepthOf(partnerTeam, partnerPlayers, receive.players),
    capSpace: partnerTeam.finances.salaryCap - partnerCapUsed,
    deadlineProximity: ctx?.deadlineProximity ?? 0,
  }
  // Its needs, read after the men it is sending out have left: the hole a
  // departure opens is a need the deal has to answer.
  lens.needs = lensNeeds(partnerTeam, partnerPlayers, lens, receive.players)
  const lensCtx: AssetValueContext = { year }
  // Every lens read of a player goes through here, so the farm flag reaches the
  // valuation on BOTH sides of the deal — the prospect the partner is buying and
  // the one it is selling are priced by the same rule (A4).
  const lensPlayer = (p: Player): number => clubPlayerValue(p, lens, { farm: isFarm(p) })

  const judged = judgePackages({
    give, receive, partnerTeam, partnerPlayers, lens, ctx: lensCtx, isFarm,
    partnerCapUsed, outgoingSalary,
    ...(args.betweenClubs ? { betweenClubs: true } : {}),
  })
  const { gain, loss } = judged

  /* ── real-GM rule: some men are not for sale, whatever the price ──
   * The same reading of "is he available at all" that the rival GM gives when
   * asked about a man and that the league block is drawn from
   * ({@link availabilityOf}), applied here so those answers are true. */
  for (const p of receive.players) {
    const a = availabilityOf(p, partnerTeam, partnerPlayers, lens, { farm: isFarm(p), ntcWaived: true })
    if (a === 'justSigned' && !args.betweenClubs) {
      return {
        verdict: 'reject',
        message: `${p.name} is in the first year of a new deal there. ${partnerTeam.name} did not sign him to move him.`,
        counterAskValue: 0, code: 'justSigned', about: p,
      }
    }
    if (a === 'winNowCore' && !judged.helpNowIn && !args.betweenClubs) {
      return {
        verdict: 'reject',
        message: `${partnerTeam.name} are trying to win this year and ${p.name} plays a big part in it. ${give.players.some((g) => !isFarm(g)) ? 'Nobody in the offer steps into his job' : 'They will not sell him for futures'}. A player who helps them now has to come back.`,
        counterAskValue: 0, code: 'winNowCore', about: p,
      }
    }
  }

  /* ── real-GM rule: the young core is basically untouchable ──
   * Prying a cornerstone out of any front office takes a massive overpay — real
   * GMs get fired for moving those players, and they know it. "Cornerstone" is
   * now a LENS judgement: a rebuilder's untouchable is not a contender's. */
  const cornerstones = receive.players.filter(
    (p) => p.age <= CORNERSTONE_MAX_AGE && lensPlayer(p) >= CORNERSTONE_VALUE,
  )
  if (cornerstones.some((p) => p.age <= 23)) threshold += 0.35
  else if (cornerstones.length > 0) threshold += 0.22

  // Both sides as THIS club counts them: its own man with his keep premium, the
  // arriving pieces at the worth of the job he'd have for them.
  const { bestOut, bestIn, bestOutRole, qualityIn } = judged
  // A core rental on his way out is no man to build around (the higher bar), but
  // he still goes for a piece of some class: a pile of late picks never buys him.
  const coreRole = bestOutRole === 'key' || bestOutRole === 'core'
  const coreOut = coreRole && !(judged.bestOutPlayer && onTheWayOut(judged.bestOutPlayer, lens))
  const leading = bestOut >= HEADLINE_MIN_VALUE || (coreRole && bestOut >= CORE_HEADLINE_MIN)

  /* ── real-GM rule: a cornerstone goes for a player of his class, or not at all ──
   * A club moving its future wants a player back, not a pile: the best single
   * piece coming back has to be near him. (Unchanged from 2026-10-31.) */
  if (cornerstones.length > 0 && leading && bestIn < bestOut * CORNERSTONE_BAR) {
    const cornerstone = cornerstones[0]!
    return {
      verdict: 'reject',
      message: `${partnerTeam.name} aren't moving ${cornerstone.name} for that. He's the kind of player you build around — if he goes anywhere, a comparable player comes back, not a package.`,
      counterAskValue: round1(bestOut * (CORNERSTONE_BAR + 0.1) - bestIn),
      code: 'cornerstone', about: cornerstone,
    }
  }

  /* ── real-GM rule: the deal is led by quality ──
   * Nobody trades a top-six player for four third-liners, and nobody trades a
   * core piece for a pile of day-two picks. If the partner is giving up a real
   * player, the QUALITY coming back — firsts and seconds, real prospects, men
   * with a lineup job — has to cover most of him on its own. Spare bodies and
   * late picks help close a deal; they never make one.
   *
   * It used to read the single best piece ("the best asset in the deal"), which
   * made three first-round picks "three pieces below his class" and refused an
   * offer the same club would be laughed at for turning down. Quality is a
   * class, and it adds up ({@link qualityValue}). */
  const leadBar = !coreOut ? 0.62 : bestOutRole === 'key' ? 0.75 : 0.66
  if (cornerstones.length === 0 && leading && qualityIn < bestOut * leadBar) {
    const who = judged.bestOutPlayer
    return {
      verdict: 'reject',
      message: coreOut && who
        ? `${partnerTeam.name} pass. ${who.name} is ${bestOutRole === 'key' ? 'one of the players they build around' : 'part of their core'}, and there is not enough real quality in the offer to lead a deal for him. Late picks and spare bodies do not change that; a first-round pick, a real prospect or a lineup player would.`
        : `${partnerTeam.name} pass. They want a deal like this led by real quality: a pick in the first two rounds, a real prospect or a lineup player, not depth pieces.`,
      counterAskValue: round1(bestOut * (leadBar + 0.1) - qualityIn),
      code: 'class', ...(who ? { about: who } : {}),
    }
  }

  /* ── real-GM rule: blockbusters die on the margin ──
   * Star-level deals carry career risk for the GM who makes them; the bar is
   * higher and the phone calls are longer. */
  if (bestOut >= 70) threshold += 0.05

  /* ── real-GM rule: you don't take on money you can't spend ──
   * A club whose entire remaining cap space would go into one arriving contract
   * needs to be paid to do it, not merely convinced the hockey is even. */
  if (lens.capSpace > 0 && incomingSalary - outgoingSalary > lens.capSpace * 0.75) {
    threshold += 0.08
  }

  /* ── deadline urgency: a contender buying help near the deadline is the one
   * moment a real GM knowingly pays a little over ── */
  if (ctx && ctx.posture === 'contend' && give.players.length > 0) {
    threshold -= 0.04 * ctx.deadlineProximity
  }

  if (loss <= 0) {
    return gain > 0
      ? { verdict: 'accept', message: `${partnerTeam.name} accept — they give up nothing they'll miss.`, counterAskValue: 0, code: 'accept' }
      : { verdict: 'reject', message: 'There is nothing of substance in this proposal.', counterAskValue: 0, code: 'nothing' }
  }

  const ratio = gain / loss

  /* ── real-GM rule: signed young men do not go for a rental ──
   * Not a price: a club that sends a 22-year-old with years on his deal for a
   * pending free agent has nothing left of him in July. Something that lasts
   * has to cover most of him. A deal it would take without the rental in it
   * passes, so adding a man never turns a yes into a no. */
  const renting = youngForRental({
    leaving: receive.players.filter((p) => !isFarm(p)), arriving: give, team: partnerTeam, players: partnerPlayers, year,
  })
  if (renting && judged.lastingGain < loss * threshold) {
    return {
      verdict: 'reject',
      message: `${partnerTeam.name} won't send ${renting.young.name} for a rental. He is ${renting.young.age} and signed past this season, and ${renting.rental.name} can leave this summer. ${give.players.length + give.picks.length > 1 ? 'What comes with him is not enough: they want more they can keep, a player under contract, a real prospect or high picks' : 'A player under contract, a real prospect or high picks have to come back'}.`,
      counterAskValue: round1(Math.max(renting.short, loss * threshold - gain, 0.1)), code: 'rental', about: renting.young,
    }
  }
  if (ratio >= threshold) {
    return { verdict: 'accept', message: `Deal. ${partnerTeam.name} accept the trade.`, counterAskValue: 0, code: 'accept' }
  }

  const shortfall = round1(loss * threshold - gain)
  // A gap worth less than a late-round pick is never "not close" — the GM asks
  // for the pick. (Low-value deals sit far apart in ratio terms while being a
  // throw-in apart in hockey terms.)
  if (ratio >= threshold - 0.15 || (shortfall <= LATE_PICK_GAP && ratio >= threshold - 0.3)) {
    return {
      verdict: 'counter',
      message: `Close, but ${partnerTeam.name} want a little more. Add ${shortfallWords(shortfall)} and there's a deal here.`,
      counterAskValue: shortfall,
      code: 'value',
    }
  }
  return {
    verdict: 'reject',
    message: `Not close. ${partnerTeam.name} would need ${shortfallWords(shortfall)} more coming back before they'd talk.`,
    counterAskValue: shortfall,
    code: 'value',
  }
}

/** The widest the seeded mood moves the bar either way. */
export const MOOD_FIRMEST = 0.04
/** How near a cornerstone the best single piece coming back has to be. */
export const CORNERSTONE_BAR = 0.85

/* ────────────────────────── execution ────────────────────────── */

function assertOnRoster(team: Team, ids: PlayerId[]): void {
  for (const id of ids) {
    if (!team.roster.includes(id)) {
      throw new Error(`Trade invalid: player ${id} is not on ${team.name}'s roster`)
    }
  }
}

/** Picks are matched structurally (year/round/original/owner), not by reference. */
function findOwnedPicks(allPicks: DraftPick[], wanted: DraftPick[], owner: TeamId): DraftPick[] {
  return wanted.map((m) => {
    const entry = allPicks.find(
      (p) =>
        p.year === m.year &&
        p.round === m.round &&
        p.originalTeamId === m.originalTeamId &&
        p.ownerTeamId === owner
    )
    if (!entry) {
      throw new Error(
        `Trade invalid: team ${owner} does not own the ${m.year} round-${m.round} pick (orig ${m.originalTeamId})`
      )
    }
    return entry
  })
}

function movePlayers(from: Team, to: Team, ids: PlayerId[], players: Map<PlayerId, Player>): void {
  for (const id of ids) {
    from.roster.splice(from.roster.indexOf(id), 1)
    to.roster.push(id)
    // Rights follow the player to the acquiring club. Only update an existing
    // holder so we don't fabricate rights for players who never had any tracked.
    const p = players.get(id)
    if (p && p.rightsTeamId !== undefined) p.rightsTeamId = to.id
    // A waived clause covered this move. At his new club it is back in force.
    if (p) {
      delete p.ntcWaived
      delete p.tradeAcceptTeams
    }
  }
}

/** Roster ids missing from the player map contribute nothing to the cap. Each
 *  rostered player counts his hit minus any salary a former club retained on him;
 *  salary this club retained on players it traded away is added on top (#157). */
export const rosterCapUsed = (team: Team, players: Map<PlayerId, Player>): number => {
  let sum = 0
  for (const id of team.roster) {
    const p = players.get(id)
    if (p) sum += netHit(p)
  }
  for (const slot of team.finances.retained ?? []) sum += slot.amount
  return sum
}

/**
 * Apply an agreed trade: move players between roster arrays, flip pick
 * ownership on the matching `allPicks` entries, and recompute both clubs'
 * finances.capUsed. Atomic: every asset is validated before anything mutates,
 * and it throws when a stated player or pick is not actually held by the
 * giving team. Lines are deliberately NOT touched; the Career repairs
 * deployment after roster changes.
 */
export function executeTrade(args: {
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  teamA: TeamId
  teamB: TeamId
  aGivesPlayerIds: PlayerId[]
  aGivesPicks: DraftPick[]
  bGivesPlayerIds: PlayerId[]
  bGivesPicks: DraftPick[]
  allPicks: DraftPick[]
}): void {
  const a = args.teams.get(args.teamA)
  const b = args.teams.get(args.teamB)
  if (!a || !b) throw new Error('Trade invalid: unknown team id')

  assertOnRoster(a, args.aGivesPlayerIds)
  assertOnRoster(b, args.bGivesPlayerIds)
  const aPicks = findOwnedPicks(args.allPicks, args.aGivesPicks, args.teamA)
  const bPicks = findOwnedPicks(args.allPicks, args.bGivesPicks, args.teamB)

  movePlayers(a, b, args.aGivesPlayerIds, args.players)
  movePlayers(b, a, args.bGivesPlayerIds, args.players)
  for (const p of aPicks) p.ownerTeamId = args.teamB
  for (const p of bPicks) p.ownerTeamId = args.teamA

  a.finances.capUsed = rosterCapUsed(a, args.players)
  b.finances.capUsed = rosterCapUsed(b, args.players)
}

/* ────────────────────────── AI-initiated offers ────────────────────────── */

/**
 * An AI club's standing offer to the user, stored on the Career until it is
 * accepted, declined, or expires. JSON-safe (picks are plain copies).
 */
export interface StoredTradeOffer {
  offerId: string
  partnerTeamId: TeamId
  userReceivesPlayerIds: PlayerId[]
  userReceivesPicks: DraftPick[]
  userGivesPlayerIds: PlayerId[]
  userGivesPicks: DraftPick[]
  message: string
  expiresOnDay: number
  /** His answer to an offer the GM made himself (a counter or a final offer).
   *  It holds the calendar until the GM answers it: he asked the question. */
  counter?: boolean
  /** Salary kept, by player id: dollars a year of his cap hit that the club
   *  sending him goes on paying. */
  retain?: Record<string, number>
}

/** "$1.5M a year": kept salary the way a GM says it. */
export const keptWords = (amount: number): string => `$${(amount / 1e6).toFixed(amount % 1e6 === 0 ? 0 : amount % 1e5 === 0 ? 1 : 2)}M a year`

type Asset =
  | { kind: 'player'; player: Player; value: number }
  | { kind: 'pick'; pick: DraftPick; value: number }

const assetKey = (a: Asset): string =>
  a.kind === 'player'
    ? `p:${a.player.id}`
    : `k:${a.pick.year}-${a.pick.round}-${a.pick.originalTeamId}`

const ordinal = (n: number): string =>
  n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`

const assetLabel = (a: Asset): string =>
  a.kind === 'player' ? a.player.name : `their ${a.pick.year} ${ordinal(a.pick.round)}-round pick`

const NEED_LABEL: Record<PositionGroup, string> = {
  F: 'forward group',
  D: 'blue line',
  G: 'crease'
}

/** Position group where a club's average overall is lowest — its trade need. */
function weakestGroup(team: Team, players: Map<PlayerId, Player>): PositionGroup {
  const sums: Record<PositionGroup, { total: number; n: number }> = {
    F: { total: 0, n: 0 },
    D: { total: 0, n: 0 },
    G: { total: 0, n: 0 }
  }
  for (const id of team.roster) {
    const p = players.get(id)
    if (!p) continue
    const g = groupOf(p.position)
    sums[g].total += ratedOverall(p)
    sums[g].n++
  }
  let worst: PositionGroup = 'F'
  let worstAvg = Infinity
  for (const g of ['F', 'D', 'G'] as const) {
    const { total, n } = sums[g]
    const avg = n === 0 ? 0 : total / n
    if (avg < worstAvg) {
      worstAvg = avg
      worst = g
    }
  }
  return worst
}

/** League strength ranks by mean roster overall; 1 = strongest. */
function strengthRanks(
  teams: Map<TeamId, Team>,
  players: Map<PlayerId, Player>
): Map<TeamId, number> {
  const means: Array<[TeamId, number]> = []
  for (const t of teams.values()) {
    let total = 0
    let n = 0
    for (const id of t.roster) {
      const p = players.get(id)
      if (!p) continue
      total += ratedOverall(p)
      n++
    }
    means.push([t.id, n === 0 ? 0 : total / n])
  }
  means.sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1))
  return new Map(means.map(([id], i) => [id, i + 1]))
}

/**
 * The package a club would put together for a man it wants. Shared by the
 * unsolicited call and the shop-him offers, so both price his own side the same
 * way: its players at what it would take to part with them (keep premium and
 * all), never at book, and a bad contract is not currency. `keepHome` is the
 * position group it is buying at; it keeps that group and both goalies.
 */
function buildBidPackage(args: {
  bidder: Team
  lens: ClubLens
  /** The man it wants. */
  target: Player
  /** The club he plays for, when it is known. */
  holder?: Team | undefined
  keepHome: PositionGroup
  aim: number
  players: Map<PlayerId, Player>
  picks: DraftPick[]
  ranks: Map<TeamId, number>
  year: number
}): { chosen: Asset[]; total: number } {
  const { bidder, lens, keepHome, aim, players, picks, ranks, year } = args
  const candidates: Asset[] = []
  // Signed young regulars and pending free agents are not offered for each
  // other, whichever side of the phone they are on ({@link youngForRental}).
  const targetPending = isPendingFreeAgent(args.target)
  const targetYoung = !!args.holder?.roster.includes(args.target.id) && isYoungRegular(args.target, args.holder, players)
  for (const id of bidder.roster) {
    const p = players.get(id)
    if (p && ((targetPending && isYoungRegular(p, bidder, players)) || (targetYoung && isPendingFreeAgent(p)))) continue
    if (!p || p.contract.noTradeClause || p.injuryStatus !== null) continue
    if (p.position === 'G' || groupOf(p.position) === keepHome) continue
    // A club does not offer up its own cornerstone unprompted.
    if (p.age <= CORNERSTONE_MAX_AGE && clubPlayerValue(p, lens) >= CORNERSTONE_VALUE) continue
    const v = keepValue(p, bidder, players, lens)
    if (v > 0) candidates.push({ kind: 'player', player: p, value: v })
  }
  for (const pick of picks) {
    if (pick.ownerTeamId !== bidder.id) continue
    const rank = ranks.get(pick.originalTeamId)
    candidates.push({
      kind: 'pick',
      pick,
      value: clubPickValue(pick, lens, rank === undefined ? { year } : { year, teamStrengthRank: rank }),
    })
  }
  candidates.sort((x, y) => y.value - x.value || (assetKey(x) < assetKey(y) ? -1 : 1))

  // Greedy fill: largest assets that still fit under aim×1.2, max three. The
  // ceiling never drops below a late pick: the cheapest thing a club can offer
  // has to fit, even for a man worth less than a 7th.
  const chosen: Asset[] = []
  let total = 0
  for (const c of candidates) {
    if (chosen.length >= 3 || total >= aim) break
    if (total + c.value > Math.max(aim * 1.2, LATE_PICK_GAP)) continue
    chosen.push(c)
    total += c.value
  }
  return { chosen, total }
}

/**
 * A club opens a shade under what the man is worth to it, and an eager GM
 * opens at it. Was 0.80–0.95: with the package floor at 0.8 a call about a good
 * player could land at two thirds of his worth, which is the "they lowball 1sts
 * for my good players" the owner saw (docs/VALUE.md §6). Now 0.88–1.0, the
 * floor 0.9: a call is a fair opening, not a fishing trip.
 */
const openingBid = (rng: Rng, value: number, aggression: number | undefined, urgency = 0): number =>
  value * rng.float(0.88, aggression === undefined ? 0.98 : 0.92 + 0.08 * aggression + urgency)

/** The least a club's package may come to, as a share of what he is worth to it. */
export const BID_FLOOR_SHARE = 0.9

/** Below this a club has no reason to pick up the phone for him. */
const MIN_BID_VALUE = 1

/**
 * Would the bidder sign this on its own book? The same judge every deal in the
 * league answers to, so a club never tables a man it would refuse to give up if
 * the user had asked for him. `Close` counts: an eager GM rings with the deal he
 * hopes to make. Picks need no sign-off: the opening bid already caps them under
 * what the target is worth to the club, and they leave no hole in the lineup.
 */
function bidderSignsOff(args: {
  target: Player
  chosen: Asset[]
  bidder: Team
  players: Map<PlayerId, Player>
  rng: Rng
  lens: ClubLens
  year: number
  aggression: number | undefined
  /** He is an AHL / rights asset: no cap hit, no roster slot on arrival. */
  targetFarm?: boolean
}): boolean {
  const { target, chosen, bidder, players, rng, lens, year, aggression } = args
  if (chosen.every((c) => c.kind === 'pick')) return true
  const verdict = evaluateProposal({
    give: { players: [target], picks: [] },
    receive: {
      players: chosen.filter((c): c is Extract<Asset, { kind: 'player' }> => c.kind === 'player').map((c) => c.player),
      picks: chosen.filter((c): c is Extract<Asset, { kind: 'pick' }> => c.kind === 'pick').map((c) => c.pick),
    },
    partnerTeam: bidder,
    partnerPlayers: players,
    rng,
    relationship: 50 + ((aggression ?? 0.5) - 0.5) * 60,
    philosophy: lens.philosophy,
    context: { posture: lens.posture, deadlineProximity: lens.deadlineProximity },
    // He is being offered to them, whatever his clause says: the user cleared it.
    waivedNtcIds: new Set([target.id as string]),
    ...(args.targetFarm ? { nonRosterIds: new Set([target.id as string]) } : {}),
    year,
  })
  // (A hard no — the cap, a short roster — comes back with nothing to ask for.)
  return verdict.verdict === 'accept' || (verdict.counterAskValue > 0 && verdict.counterAskValue <= LATE_PICK_GAP)
}

/** A listed man is this many times likelier to be the one a club calls about. */
export const LISTED_CALL_WEIGHT = 3
/** The value floor for a call about a listed man or a deadline rental: depth. */
export const DEPTH_CALL_FLOOR = 3

/**
 * Occasionally (~1 match day in 8) one AI club targets a user player at the
 * position group it is weakest at and assembles a value-rational package of
 * its own players and/or picks, priced on its own book and opening under what
 * he is worth to it. Returns zero or one offer; offers expire about a week after
 * `day`. Pure function of its inputs plus the seeded Rng — same seed, same offer.
 */
export function generateAiOffers(args: {
  day: number
  userTeamId: TeamId
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  picks: DraftPick[]
  rng: Rng
  nextOfferId: () => string
  /** Trade deadline day — offers ramp up as it approaches (Living World LW3).
   *  Absent → the original flat 1/8 rate (back-compat). */
  deadlineDay?: number
  /** Club stance lookup: contenders shop hardest, rebuilders rarely buy. */
  postureOf?: (teamId: TeamId) => 'contend' | 'retool' | 'rebuild'
  /** GM aggression lookup, 0–1 — aggressive GMs overpay more. */
  aggressionOf?: (teamId: TeamId) => number
  /** The user's buyout dead cap, which counts against his ceiling like any other
   *  money. Absent → 0. */
  userDeadCap?: number
  /** The GM's men off the NHL roster (AHL affiliate, held rights). Only the
   *  ones he has LISTED draw calls. Absent → none. */
  farmTargets?: ReadonlyArray<{ player: Player }>
}): StoredTradeOffer[] {
  const { day, userTeamId, teams, players, picks, rng, nextOfferId } = args

  // Deadline urgency: quiet in October, frantic in deadline week — up to ~3.5×
  // the base offer rate in the final days (Living World LW3).
  const daysLeft = args.deadlineDay !== undefined ? args.deadlineDay - day : undefined
  let chance = 1 / 8
  if (daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 20) {
    chance = (1 / 8) * (1 + 2.5 * (1 - daysLeft / 20))
  }
  if (!rng.chance(chance)) return []

  const user = teams.get(userTeamId)
  if (!user) return []
  const aiTeams = [...teams.values()].filter((t) => t.id !== userTeamId)
  if (aiTeams.length === 0) return []

  // Posture-weighted partner selection: contenders come calling most often.
  let partner: Team
  if (args.postureOf) {
    const weighted = aiTeams.map((t) => {
      const posture = args.postureOf!(t.id)
      return { t, w: posture === 'contend' ? 3 : posture === 'rebuild' ? 0.6 : 1 }
    })
    const total = weighted.reduce((s, e) => s + e.w, 0)
    let roll = rng.float(0, total)
    partner = weighted[weighted.length - 1]!.t
    for (const e of weighted) {
      roll -= e.w
      if (roll <= 0) { partner = e.t; break }
    }
  } else {
    partner = rng.pick(aiTeams)
  }
  const need = weakestGroup(partner, players)

  // The offering club's own lens — it must price BOTH the player it wants and
  // the assets it would part with as itself. Without this the AI would happily
  // table its own blue-chip 22-year-old for a market-priced veteran, which is
  // exactly the deal `evaluateProposal` now refuses when the user proposes it.
  const offerLens: ClubLens = {
    philosophy: teamPhilosophy(partner.id),
    posture: args.postureOf?.(partner.id) ?? defaultPostureFor(teamPhilosophy(partner.id)),
    depth: clubDepthOf(partner, players),
    capSpace: partner.finances.salaryCap - rosterCapUsed(partner, players),
    deadlineProximity:
      daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 45 ? 1 - daysLeft / 45 : 0,
  }
  offerLens.needs = lensNeeds(partner, players, offerLens)

  // WHO THEY CALL ABOUT (docs/VALUE.md §6). It used to be one of the GM's
  // best three NHL players at the club's need group, and nobody else: the
  // owner "only got offers on my really good players". Now every man who
  // answers the call is a candidate, weighted the way a real phone rings:
  //  - a man the GM has LISTED (NHL roster, AHL affiliate or held rights) is
  //    who needy clubs ring about first, at any position they could use him;
  //  - near the deadline, a contender rings about rentals and depth;
  //  - the rest of his roster at the need group, value-weighted (the square
  //    root, so a star still draws calls but does not draw them all).
  // NTC players would veto the move and injured players don't get shopped for.
  const nearDeadline = daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 20
  const contender = offerLens.posture === 'contend'
  const pool: Array<{ player: Player; farm: boolean }> = [
    ...user.roster.map((id) => players.get(id)).filter((p): p is Player => p !== undefined).map((player) => ({ player, farm: false })),
    ...(args.farmTargets ?? []).filter((t) => t.player.tradeStatus === 'listed').map((t) => ({ player: t.player, farm: true })),
  ]
  const shoppable = pool
    .filter(({ player: p }) =>
      !p.contract.noTradeClause &&
      p.injuryStatus === null &&
      p.tradeStatus !== 'untouchable' &&
      (groupOf(p.position) === need || p.tradeStatus === 'listed'))
    .map(({ player, farm }) => ({
      player,
      farm,
      value: farm ? clubPlayerValue(player, offerLens, { farm: true }) : clubPlayerValue(player, offerLens),
    }))
    .sort((x, y) => y.value - x.value || (x.player.id < y.player.id ? -1 : 1))

  // The shop floor is absolute, and on a weak league nobody clears it. Measured
  // on the vanilla generated league: MIN_SHOP_VALUE (8, ≈ a depth NHLer) sits
  // ABOVE the 90th percentile of player value — median 1.0, p90 7.1 — and a
  // typical roster peaks around 2.7, so target selection returned empty every
  // time and the AI never called about anyone. Real GMs still trade in a weak
  // league; they just trade its best players.
  //
  // So the bar is the league's own: the fixed floor normally, or this roster's
  // top man when nobody reaches it. `MIN_TRADEABLE` keeps genuine replacement
  // level out of it, so a roster of nobodies still draws no calls. A listed man
  // or a deadline rental clears a lower bar: depth is what those calls are for.
  const MIN_TRADEABLE = 0.5
  const best = shoppable[0]?.value ?? 0
  const floor = best >= MIN_SHOP_VALUE ? MIN_SHOP_VALUE : Math.max(MIN_TRADEABLE, best)
  const depthFloor = Math.min(floor, DEPTH_CALL_FLOOR)
  const weighted = shoppable
    .map((t) => {
      const listed = t.player.tradeStatus === 'listed'
      const rentalCall = nearDeadline && contender && !t.farm && isRental(t.player)
      if (t.value < ((listed || rentalCall) ? depthFloor : floor)) return null
      const w = Math.sqrt(Math.max(1, t.value)) * (listed ? LISTED_CALL_WEIGHT : 1) * (rentalCall ? 2 : 1)
      return { ...t, w }
    })
    .filter((t): t is { player: Player; farm: boolean; value: number; w: number } => t !== null)
    .slice(0, 10)
  if (weighted.length === 0) return []
  let roll = rng.float(0, weighted.reduce((n, t) => n + t.w, 0))
  let target = weighted[weighted.length - 1]!
  for (const t of weighted) {
    roll -= t.w
    if (roll <= 0) { target = t; break }
  }

  // Aggressive GMs stretch further, and deadline week adds desperation.
  const aggression = args.aggressionOf?.(partner.id)
  const urgencyBump = daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 7 ? 0.06 : 0
  // Picked on his book value, bid on the job he would have here (a farm man
  // on what he becomes: he has no job tonight).
  const bidValue = target.farm ? target.value : arrivalValue(target.player, partner, players, offerLens)
  if (bidValue < MIN_BID_VALUE) return []
  const aim = openingBid(rng, bidValue, aggression, urgencyBump)

  const ranks = strengthRanks(teams, players)
  const currentYear =
    picks.length === 0 ? 0 : picks.reduce((min, p) => Math.min(min, p.year), Infinity)

  const { chosen, total } = buildBidPackage({
    bidder: partner, lens: offerLens, target: target.player, holder: user, keepHome: groupOf(target.player.position), aim, players, picks, ranks, year: currentYear,
  })
  if (chosen.length === 0 || total < bidValue * BID_FLOOR_SHARE) return []
  // No GM calls about your best player with a pile of spare parts: the package
  // has to be led by a piece in his neighbourhood, the same "best asset in the
  // deal" rule the club applies to the offers it receives.
  if (chosen[0]!.value < bidValue * 0.45) return []
  if (!bidderSignsOff({ target: target.player, chosen, bidder: partner, players, rng, lens: offerLens, year: currentYear, aggression, targetFarm: target.farm })) return []

  // The partner must be able to absorb the incoming salary.
  const salaryOut = chosen.reduce(
    (s, c) => s + (c.kind === 'player' ? netHit(c.player) : 0),
    0
  )
  const targetCap = target.farm ? 0 : netHit(target.player)
  const partnerCapAfter =
    partner.finances.capUsed + targetCap - salaryOut
  if (partnerCapAfter > partner.finances.salaryCap) return []

  // ...and so must the user. Only the partner's cap was ever checked, so clubs
  // rang up offering more money than the GM had room for; the offer sat on his
  // desk looking live and threw the moment he hit Accept. A deal he cannot
  // legally complete is not an offer — don't make it. (Cap room can still shrink
  // between now and the click, which is what `blockedReason` covers.)
  const userCapAfter =
    rosterCapUsed(user, players) + (args.userDeadCap ?? 0) + salaryOut - targetCap
  if (userCapAfter > user.finances.salaryCap) return []

  const offer: StoredTradeOffer = {
    offerId: nextOfferId(),
    partnerTeamId: partner.id,
    userReceivesPlayerIds: chosen
      .filter((c): c is Extract<Asset, { kind: 'player' }> => c.kind === 'player')
      .map((c) => c.player.id),
    userReceivesPicks: chosen
      .filter((c): c is Extract<Asset, { kind: 'pick' }> => c.kind === 'pick')
      .map((c) => ({ ...c.pick })),
    userGivesPlayerIds: [target.player.id],
    userGivesPicks: [],
    message: target.player.tradeStatus === 'listed'
      ? `${partner.name} saw ${target.player.name} is available and want him. On the table: ${chosen.map(assetLabel).join(', ')}.`
      : `${partner.name} are after ${target.player.name} to shore up their ${NEED_LABEL[groupOf(target.player.position)]}. On the table: ${chosen.map(assetLabel).join(', ')}.`,
    expiresOnDay: day + rng.range(6, 8)
  }
  return [offer]
}

/**
 * DEPTH 3: the user actively SHOPS a specific player. Every AI club that is
 * thin at his position group tables its best concrete package (same value +
 * overpay logic as the unsolicited offers), and the strongest few are returned,
 * sorted by generosity. Pure function of its inputs + the seeded Rng.
 */
/** Lineup spots a club fills at each group. */
const LINEUP_SPOTS: Record<'F' | 'D' | 'G', number> = { F: 12, D: 6, G: 2 }

/** Is he better than the last man in this club's lineup at his group? */
function wouldCrackLineup(target: Player, team: Team, players: Map<PlayerId, Player>): boolean {
  const group = groupOf(target.position)
  const rated = team.roster
    .map((id) => players.get(id))
    .filter((p): p is Player => !!p && groupOf(p.position) === group)
    .map((p) => ratedOverall(p))
    .sort((a, b) => b - a)
  const last = rated[LINEUP_SPOTS[group] - 1]
  return last === undefined || ratedOverall(target) > last
}

/** Why a club stayed out when a man was shopped to it. */
export type ShopPass =
  /** No hole at his position, and he would not crack its lineup. */
  | 'noRole'
  /** On its book he is not worth a bid (his age, his contract). */
  | 'noValue'
  /** It had nothing it would part with that came near him. */
  | 'noPackage'
  /** It could not fit his cap hit. */
  | 'cap'
  /** Its package would have put the shopping club over the cap. */
  | 'yourCap'
  /** It is selling, not buying: a rebuilder does not add a veteran. */
  | 'seller'

export function solicitOffersForPlayer(args: {
  target: Player
  userTeamId: TeamId
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  picks: DraftPick[]
  rng: Rng
  nextOfferId: () => string
  expiresOnDay: number
  /** GM aggression lookup, 0–1 — aggressive GMs stretch their package further. */
  aggressionOf?: (teamId: TeamId) => number
  /** Club stance lookup — each bidder prices him through its own lens. */
  postureOf?: (teamId: TeamId) => ClubPostureKind
  /** 0 = October … 1 = the deadline hours. */
  deadlineProximity?: number
  /** Cap on how many offers come back (default 4). */
  maxOffers?: number
  /** The user's buyout dead cap, counted against his ceiling. Absent → 0. */
  userDeadCap?: number
  /** Clubs that may answer at all (a limited no-trade list). Default: every club. */
  allow?: (teamId: TeamId) => boolean
  /** Told why each club that did not bid stayed out, for the report back. */
  why?: (reason: ShopPass) => void
  /** He is in the shopping club's farm or held rights, not on its NHL roster:
   *  a buyer prices what he becomes and carries no cap hit for him tonight. */
  targetFarm?: boolean
  /** Dollars of his cap hit the shopping club would keep. Every bidder prices
   *  and fits him at what is left. */
  targetKept?: number
}): StoredTradeOffer[] {
  const kept = args.targetFarm ? 0 : args.targetKept ?? 0
  const target: Player = kept > 0
    ? { ...args.target, contract: { ...args.target.contract, retainedByOthers: (args.target.contract.retainedByOthers ?? 0) + kept } }
    : args.target
  const { userTeamId, teams, players, picks, rng, nextOfferId, expiresOnDay } = args
  const farm = args.targetFarm === true
  const targetCap = farm ? 0 : netHit(target)
  const user = teams.get(userTeamId)
  const tgtGroup = groupOf(target.position)
  const ranks = strengthRanks(teams, players)
  const currentYear =
    picks.length === 0 ? 0 : picks.reduce((min, p) => Math.min(min, p.year), Infinity)

  const built: Array<{ offer: StoredTradeOffer; total: number }> = []
  for (const partner of teams.values()) {
    if (partner.id === userTeamId) continue
    if (args.allow && !args.allow(partner.id)) continue
    // Interested if this club has a hole at his group, or if he would crack its
    // lineup. Depth alone shut every healthy NHL club out: they all carry a full
    // group, so only a thin farm club ever bid.
    const hasHole = groupCounts(partner, players, [])[tgtGroup] < GROUP_TARGET[tgtGroup]
    const posture = args.postureOf?.(partner.id) ?? defaultPostureFor(teamPhilosophy(partner.id))
    // A rebuilding club is selling: it does not add a veteran at any price.
    if (posture === 'rebuild' && target.age >= 27) { args.why?.('seller'); continue }
    // A young farm man is bought for what he becomes: any club that is not
    // all-in on this spring has a use for him. An older farm man, like an NHL
    // one, has to fill a hole or crack the lineup.
    const prospectBuy = farm && target.age <= PROSPECT_MAX_AGE && posture !== 'contend'
    if (!prospectBuy && !hasHole && !wouldCrackLineup(target, partner, players)) { args.why?.('noRole'); continue }

    const aggression = args.aggressionOf?.(partner.id)

    // This club's own book. Two clubs shopping the same player table different
    // packages because they do not agree on what he is worth.
    const bidLens: ClubLens = {
      philosophy: teamPhilosophy(partner.id),
      posture,
      depth: clubDepthOf(partner, players),
      capSpace: partner.finances.salaryCap - rosterCapUsed(partner, players),
      deadlineProximity: args.deadlineProximity ?? 0,
    }
    bidLens.needs = lensNeeds(partner, players, bidLens)
    const myValueOfTarget = farm ? clubPlayerValue(target, bidLens, { farm: true }) : arrivalValue(target, partner, players, bidLens)
    // A deal he would have to be paid to take is no bid at all.
    if (myValueOfTarget < MIN_BID_VALUE) { args.why?.('noValue'); continue }
    const aim = openingBid(rng, myValueOfTarget, aggression)

    const { chosen, total } = buildBidPackage({
      bidder: partner, lens: bidLens, target, holder: user, keepHome: tgtGroup, aim, players, picks, ranks, year: currentYear,
    })
    if (chosen.length === 0 || total < myValueOfTarget * BID_FLOOR_SHARE) { args.why?.('noPackage'); continue }
    if (!bidderSignsOff({ target, chosen, bidder: partner, players, rng, lens: bidLens, year: currentYear, aggression, targetFarm: farm })) { args.why?.('noPackage'); continue }

    const salaryOut = chosen.reduce((s, c) => s + (c.kind === 'player' ? netHit(c.player) : 0), 0)
    if (partner.finances.capUsed + targetCap - salaryOut > partner.finances.salaryCap) { args.why?.('cap'); continue }
    // Both cap sheets have to work — an offer the user could not legally accept
    // is noise on his desk (see generateAiOffers).
    if (user) {
      const userCapAfter =
        rosterCapUsed(user, players) + (args.userDeadCap ?? 0) + salaryOut - targetCap
      if (userCapAfter > user.finances.salaryCap) { args.why?.('yourCap'); continue }
    }

    built.push({
      total,
      offer: {
        offerId: nextOfferId(),
        partnerTeamId: partner.id,
        userReceivesPlayerIds: chosen
          .filter((c): c is Extract<Asset, { kind: 'player' }> => c.kind === 'player')
          .map((c) => c.player.id),
        userReceivesPicks: chosen
          .filter((c): c is Extract<Asset, { kind: 'pick' }> => c.kind === 'pick')
          .map((c) => ({ ...c.pick })),
        userGivesPlayerIds: [target.id],
        userGivesPicks: [],
        message: `${partner.name} have interest in ${target.name}${kept > 0 ? ` if you keep ${keptWords(kept)} of his salary` : ''}. On the table: ${chosen.map(assetLabel).join(', ')}.`,
        expiresOnDay,
        ...(kept > 0 ? { retain: { [target.id as string]: kept } } : {}),
      },
    })
  }
  built.sort((a, b) => b.total - a.total || (a.offer.partnerTeamId < b.offer.partnerTeamId ? -1 : 1))
  return built.slice(0, args.maxOffers ?? 4).map((b) => b.offer)
}

/* ────────────────────────── AI ↔ AI trades (Living World LW3) ────────────────────────── */

/** A league trade between two AI clubs: the seller moves a veteran for draft
 *  capital. The career layer executes it, chronicles it and reports the news. */
export interface AiAiTradeResult {
  sellerTeamId: TeamId
  buyerTeamId: TeamId
  /** Players the SELLER gives up (NHL roster). */
  playerIds: PlayerId[]
  /** Picks the BUYER gives up. */
  picks: DraftPick[]
  /** Prospects the BUYER gives up as part of the return — an AHL affiliate
   *  player or a rights-held junior. They move into the SELLER's system (his AHL,
   *  or rights). Empty for a pure picks-for-rental deal. */
  prospectIds: PlayerId[]
  /** Salary the SELLER retains to make the deal fit under the buyer's cap (#157).
   *  Absent/0 = no retention. The seller keeps paying this until the deal expires. */
  retainedAmount?: number
  /** NHL roster players the BUYER sends back (a hockey trade). Absent = none. */
  buyerPlayerIds?: PlayerId[]
  /** Picks the SELLER attaches (a cap-dump sweetener). Absent = none. */
  sellerPicks?: DraftPick[]
  summary: string
}

/**
 * Occasionally two AI clubs make a deal with each other — the league lives
 * without the user. A rebuild-posture seller moves a veteran on an expiring
 * or short deal to a contend-posture buyer for draft capital. Frequency is
 * quiet early (~1 in 12 match days) and ramps toward the deadline (~1 in 4).
 * Pure function of its inputs + the seeded Rng.
 */
export function generateAiAiTrade(args: {
  day: number
  deadlineDay?: number
  userTeamId: TeamId
  teams: Map<TeamId, Team>
  players: Map<PlayerId, Player>
  picks: DraftPick[]
  rng: Rng
  postureOf: (teamId: TeamId) => 'contend' | 'retool' | 'rebuild'
}): AiAiTradeResult | null {
  const { day, userTeamId, teams, players, picks, rng, postureOf } = args

  const daysLeft = args.deadlineDay !== undefined ? args.deadlineDay - day : undefined
  let chance = 1 / 9
  if (daysLeft !== undefined && daysLeft >= 0 && daysLeft <= 20) {
    chance = (1 / 9) * (1 + 2.5 * (1 - daysLeft / 20))
  }
  if (!rng.chance(chance)) return null

  // NHL clubs only — the AHL/junior/world tiers never trade with the NHL here.
  const ai = [...teams.values()].filter(
    (t) => t.id !== userTeamId && t.tier !== 'ahl' && t.tier !== 'world',
  )

  // Sellers: clubs NOT in a win-now push (rebuild or retool) with a healthy,
  // movable veteran and roster depth to spare. The vet is on a short deal — an
  // expiring rental or a 1–2-year piece a retooling club is happy to move.
  const sellers = ai
    .filter((t) => (postureOf(t.id) === 'rebuild' || postureOf(t.id) === 'retool') && t.roster.length >= 20)
    .map((t) => {
      const vets = t.roster
        .map((id) => players.get(id))
        .filter(
          (p): p is Player =>
            p !== undefined &&
            p.age >= 26 &&
            p.contract.yearsRemaining <= 2 &&
            !p.contract.noTradeClause &&
            p.injuryStatus === null &&
            p.position !== 'G' &&
            playerValue(p) >= MIN_SHOP_VALUE
        )
        .sort((a, b) => playerValue(b) - playerValue(a) || (a.id < b.id ? -1 : 1))
      return { team: t, vet: vets[0] }
    })
    .filter((s): s is { team: Team; vet: Player } => s.vet !== undefined)
    .sort((a, b) => (a.team.id < b.team.id ? -1 : 1))
  if (sellers.length === 0) return null
  const seller = rng.pick(sellers)
  const vetValue = playerValue(seller.vet)

  // Buyers: clubs adding for a push (contenders, or retoolers rounding out a
  // roster) that can absorb the salary, have roster room, and own draft capital
  // worth roughly the vet.
  const ranks = strengthRanks(teams, players)
  const currentYear = picks.length === 0 ? 0 : picks.reduce((min, p) => Math.min(min, p.year), Infinity)
  const vetSalary = netHit(seller.vet)
  // The seller can retain salary to make a cap-tight buyer fit — but only if he
  // has a free retention slot (NHL rule: max 3 retained contracts per club).
  const sellerHasRetentionSlot = (seller.team.finances.retained?.length ?? 0) < MAX_RETAIN_SLOTS
  const buyers = ai
    .filter(
      (t) =>
        t.id !== seller.team.id &&
        (postureOf(t.id) === 'contend' || postureOf(t.id) === 'retool') &&
        t.roster.length < 23,
    )
    .map((t) => {
      const room = t.finances.salaryCap - rosterCapUsed(t, players)
      if (vetSalary <= room) return { team: t, retained: 0 }
      // Doesn't fit outright — see if retaining (up to 50%) makes it work.
      if (!sellerHasRetentionSlot) return null
      const needed = vetSalary - room
      if (needed > vetSalary * MAX_RETAIN_PCT) return null // can't retain enough to fit
      return { team: t, retained: Math.ceil(needed) }
    })
    .filter((x): x is { team: Team; retained: number } => x !== null)
    .sort((a, b) => (a.team.id < b.team.id ? -1 : 1))
  for (const { team: buyer, retained } of rng.shuffle(buyers)) {
    const owned = picks
      .filter((p) => p.ownerTeamId === buyer.id)
      .map((pick) => {
        const rank = ranks.get(pick.originalTeamId)
        const value = rank === undefined
          ? pickValue(pick, { year: currentYear })
          : pickValue(pick, { year: currentYear, teamStrengthRank: rank })
        return { pick, value }
      })
      .sort((x, y) => y.value - x.value)

    // Real returns aren't only picks — a rental often fetches "a pick and a
    // prospect". Decide up front (≈ half the time, when the buyer has a tradeable
    // prospect worth at most 3/4 of the return) whether a prospect anchors the
    // deal, and take it FIRST so the picks top up the remaining room rather than a
    // single 1st filling the whole band and squeezing the prospect out.
    const prospects = buyerProspects(buyer, teams, players).sort((a, b) => playerValue(b) - playerValue(a))
    const wantProspect = prospects.length > 0 && rng.chance(0.5)
    let prospect: Player | null = null
    if (wantProspect) {
      for (const pr of rng.shuffle(prospects)) {
        if (playerValue(pr) <= vetValue * 0.75) { prospect = pr; break }
      }
    }

    // Greedy 1–2 picks toward fair value. `vetValue` already carries the rental
    // discount (an expiring deal is priced as a rental, not an asset), so the
    // whole return is roughly 50–105% of that discounted value — the seller has
    // limited leverage but still gets close to fair for a short-term piece (e.g.
    // a good rental ≈ a 2nd/3rd, matching real deadline precedent).
    const stop = vetValue * 0.75
    const ceil = vetValue * 1.05
    const chosen: DraftPick[] = []
    let total = prospect ? playerValue(prospect) : 0
    for (const c of owned) {
      if (chosen.length >= 2 || total >= stop) break
      if (total + c.value > ceil) continue
      chosen.push(c.pick)
      total += c.value
    }
    const returnTotal = total
    // A prospect can carry the deal on its own, so the floor relaxes when one's in it.
    const floor = prospect ? vetValue * 0.4 : vetValue * 0.5
    if ((chosen.length === 0 && !prospect) || returnTotal < floor || returnTotal > ceil) continue
    const parts = [
      ...chosen.map((p) => `a ${p.year} ${ordinal(p.round)}-round pick`),
      ...(prospect ? [`${prospect.position} ${prospect.name}`] : []),
    ]
    const retentionNote = retained > 0
      ? ` ${seller.team.abbreviation} retain $${(retained / 1e6).toFixed(2)}M.`
      : ''
    return {
      sellerTeamId: seller.team.id,
      buyerTeamId: buyer.id,
      playerIds: [seller.vet.id],
      picks: chosen,
      prospectIds: prospect ? [prospect.id] : [],
      ...(retained > 0 ? { retainedAmount: retained } : {}),
      summary: `${seller.team.abbreviation} send ${seller.vet.position} ${seller.vet.name} to ${buyer.abbreviation} for ${parts.join(' and ')}.${retentionNote}`,
    }
  }
  return null
}

/**
 * A club's tradeable prospects — young players in its AHL affiliate plus the
 * juniors whose rights it holds. Healthy, no NTC, with real trade value. These
 * are what a buyer packages alongside picks in a "pick and a prospect" return.
 */
export function buyerProspects(
  buyer: Team,
  teams: Map<TeamId, Team>,
  players: Map<PlayerId, Player>,
): Player[] {
  const out: Player[] = []
  const seen = new Set<string>()
  const consider = (p: Player | undefined): void => {
    if (!p || seen.has(p.id as string)) return
    if (p.age > 24 || p.position === 'G') return
    if (p.injuryStatus !== null || p.contract.noTradeClause) return
    if (playerValue(p) < MIN_SHOP_VALUE) return
    seen.add(p.id as string)
    out.push(p)
  }
  const affiliate = buyer.affiliateId ? teams.get(buyer.affiliateId) : undefined
  for (const id of affiliate?.roster ?? []) consider(players.get(id))
  // Rights-held juniors: drafted, held by the buyer, not on his NHL/AHL roster.
  const onRoster = new Set<string>([...buyer.roster, ...(affiliate?.roster ?? [])].map((id) => id as string))
  for (const p of players.values()) {
    if ((p.rightsTeamId as string | undefined) === (buyer.id as string) && !onRoster.has(p.id as string)) {
      consider(p)
    }
  }
  return out
}
