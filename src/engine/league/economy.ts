/**
 * THE WAGE INDEX — the league economy moves with the cap
 * (docs/LIVING-WORLD-ECONOMY-AND-AI.md).
 *
 * The ceiling compounds ~4.5% a year (`CAP_GROWTH`). Before this module every
 * price in the game — contract asks, the "fair salary" curve trade value reads,
 * the league minimum, entry-level deals, offer-sheet compensation tiers, world
 * contracts — was in fixed dollars, so by the mid-2030s a club could hold every
 * star it had and the cap stopped binding (the audit's root cause of the 7-Cup
 * autopilot dynasty).
 *
 * Every price is now quoted in "base-year dollars" and multiplied by
 * `wageIndex()` = today's ceiling / the ceiling the league started with. Year
 * one is byte-identical (index 1.0); after that, salaries grow with the cap and
 * the squeeze persists forever.
 *
 * The index (and the ask modifier) is process-global on purpose: `askTerms` has
 * ~20 call sites and the trade-value curve is read everywhere. The owning
 * Career installs both on construction, on load and on every `step()`, so the
 * values always describe the career being simulated. With no career installed
 * the index is 1.0 and the modifier is neutral — pure-function tests are
 * unaffected.
 */
import type { Player } from '@domain'
import { LEAGUE_RULES } from '@data/leagueRules'

let currentIndex = 1
let currentCeiling = 0
let currentTalentShift = 0
let currentPayTolerance = 1.15
let askModifier: ((p: Player) => number) | null = null

/**
 * THE TALENT ANCHOR. Prices follow a player's standing in TODAY's league, not
 * an absolute overall: if the league's top-end talent drifts down over decades
 * (aging imports, thinner classes), a player who is now the 20th-best in the
 * league still asks what the 20th-best asked in the base year. This is the
 * overall-points shift (base top-end mean − today's), bounded.
 */
export function talentShift(): number {
  return currentTalentShift
}

export function setTalentShift(shift: number): void {
  currentTalentShift = Number.isFinite(shift) ? Math.max(-4, Math.min(20, shift)) : 0
}

/**
 * THE PAY TOLERANCE. How far above the fair curve a contract can sit and still
 * read as ordinary market noise. 15% where the league pays to the curve. The
 * generated world opens with payrolls scaled up by roster tier, so a club's best
 * men all sit well above it; calling a whole league's top lines bad contracts
 * would be a fact about the generator, not about any deal. The Career installs
 * the league's own pay ratio at the top of the payroll, which falls toward the floor
 * as deals turn over at market.
 */
export function payTolerance(): number {
  return currentPayTolerance
}

export function setPayTolerance(ratio: number): void {
  currentPayTolerance = Number.isFinite(ratio) ? Math.max(1.15, Math.min(3, ratio)) : 1.15
}

/** Today's ceiling as a multiple of the ceiling the league opened with. */
export function wageIndex(): number {
  return currentIndex
}

/** Install the index (the Career calls this; tests may too). Clamped sane. */
export function setWageIndex(index: number): void {
  currentIndex = Number.isFinite(index) && index > 0 ? Math.max(0.5, Math.min(8, index)) : 1
}

/** A per-player multiplier on the market ask — performance-sensitive asks
 *  (contract-year breakouts, rings, slumps). Installed by the Career, which is
 *  the only layer that can see the season just played. */
export function setAskModifier(fn: ((p: Player) => number) | null): void {
  askModifier = fn
}

export function askModifierFor(p: Player): number {
  if (!askModifier) return 1
  const m = askModifier(p)
  return Number.isFinite(m) ? Math.max(0.8, Math.min(1.35, m)) : 1
}

/**
 * THE GOALIE MARKET. A goalie is not paid by his rating the way a skater is:
 * clubs pay for the man who starts. Two numbers, both 0-1, installed by the
 * Career (the only layer that sees the league and the season):
 *  - `tier`: where he stands among the league's goalies (1 = the best of them,
 *    0 = past the 64th in a 32-club league);
 *  - `standing`: how much of a starter he has been (his share of his club's
 *    starts, this season or last). Undefined when he has no record to read.
 * With no Career installed, askTerms reads both off his rating.
 */
export interface GoalieMarketRead { tier: number; standing?: number }
let goalieMarket: ((p: Player) => GoalieMarketRead | undefined) | null = null

export function setGoalieMarket(fn: ((p: Player) => GoalieMarketRead | undefined) | null): void {
  goalieMarket = fn
}

export function goalieMarketFor(p: Player): GoalieMarketRead | undefined {
  const r = goalieMarket?.(p)
  if (!r || !Number.isFinite(r.tier)) return undefined
  const clamp = (x: number): number => Math.max(0, Math.min(1, x))
  return { tier: clamp(r.tier), ...(r.standing !== undefined && Number.isFinite(r.standing) ? { standing: clamp(r.standing) } : {}) }
}

/** Today's ceiling, or 0 when none is installed (pure-function tests). */
export function ceilingNow(): number {
  return currentCeiling
}

/**
 * THE CONTRACT RULES of the season (docs/YEARLY-UPDATES.md): the league minimum and the longest terms a new deal may
 * have. The Career installs them, because they change by season and a mod may set its own. With none installed the
 * minimum is the base-year figure moved with the cap and the terms are the edition's opening ones.
 */
export interface ContractRulesNow { minSalary?: number; ownClub: number; freeAgent: number }
const openingRules = (): ContractRulesNow => ({ ownClub: LEAGUE_RULES.maxTermOwnClub, freeAgent: LEAGUE_RULES.maxTermFreeAgent })
let contractRules: ContractRulesNow = openingRules()

export function setContractRules(rules: ContractRulesNow | null): void {
  contractRules = rules ?? openingRules()
}

/** Cheapest contract a club may sign today. */
export const leagueMinSalary = (): number => contractRules.minSalary ?? indexed(LEAGUE_RULES.leagueMinSalary)
/** Longest contract a club may give its OWN player today (re-signings and extensions). */
export const maxTermOwnClub = (): number => contractRules.ownClub
/** Longest contract any other club may give a free agent today. */
export const maxTermFreeAgent = (): number => contractRules.freeAgent

/** A base-year dollar amount in today's money, rounded to $25k. */
export function indexed(baseDollars: number): number {
  return Math.round((baseDollars * currentIndex) / 25_000) * 25_000
}

/**
 * THE MAX CONTRACT. No player may be paid more than 20% of the ceiling (the
 * NHL's individual maximum; the rules edition's `maxContractShare`). The Career
 * installs today's ceiling; with none installed there is no clamp (pure-function tests).
 */
export const MAX_CONTRACT_SHARE = LEAGUE_RULES.maxContractShare

export function setCeiling(ceiling: number): void {
  currentCeiling = Number.isFinite(ceiling) && ceiling > 0 ? ceiling : 0
}

export function maxContract(): number {
  return currentCeiling > 0 ? Math.floor((currentCeiling * MAX_CONTRACT_SHARE) / 25_000) * 25_000 : Infinity
}
