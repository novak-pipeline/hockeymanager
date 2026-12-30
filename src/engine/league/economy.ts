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

/**
 * THE PRICE LEVEL. What the best men for every seat in the league ask, together, against what the clubs may spend. The clubs can carry
 * asks of about 1.24 times the ceiling, because a third of the men are on young men's deals: that is where the league opens, and its first
 * summers clear. Nothing held it there. By the sixth season the asks came to 1.38 times, every club sat at 98 to 99 % of the ceiling, and
 * 19 to 28 good men a summer found no club (lateMarket.harness.test.ts, 2026-12-30). Above that point everybody's price comes down
 * together; below it nothing happens.
 */
const LEVEL_TARGET = 1.24
/** The league opens with about 10 % of the ceiling unspent. When the clubs have less than this left, there is less to pay a free agent
 *  with, and the target comes down by so much for each share of the ceiling they are short of it. */
const LEVEL_ROOM = 0.08
const LEVEL_SQUEEZE = 3
const LEVEL_LEAST = 0.6
/** @param asks what the best men for every seat ask, as a share of all the clubs' ceilings; @param paid what the clubs carry, the same way. */
export function levelFor(asks: number, paid: number): number {
  if (!(asks > 0)) return 1
  const target = LEVEL_TARGET - LEVEL_SQUEEZE * Math.max(0, Math.min(1, paid) - (1 - LEVEL_ROOM))
  return Math.round(Math.max(LEVEL_LEAST, Math.min(1, target / asks)) * 1000) / 1000
}
let currentLevel = 1

export function marketLevel(): number {
  return currentLevel
}

export function setMarketLevel(level: number): void {
  currentLevel = Number.isFinite(level) ? Math.max(LEVEL_LEAST, Math.min(1, level)) : 1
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

/**
 * WHAT A CUP DOES TO A PRICE (Max, 2026-12-27: "if a team wins a cup players
 * will expect a bit more money (within reason) next contract"). By what he did
 * in the run: a man along for the ride a little, a regular a little more, the
 * club's leading scorers and the goalie who played it more, the playoff MVP
 * most. The ask and the clubs' own pay read (trades.ts `fairSalaryFor` on him)
 * both use it, so what he wants and what he is worth move together.
 */
export function cupLift(a: { games: number; clubGames: number; points: number; rankInClub: number; goalie: boolean; mvp: boolean }): number {
  if (a.mvp) return 0.12
  const share = a.games / Math.max(1, a.clubGames)
  if (a.goalie) return share >= 0.6 ? 0.08 : 0.015
  if (share < 0.25) return 0.01
  if (a.points > 0 && a.rankInClub <= 3) return 0.08
  if (a.points > 0 && a.rankInClub <= 6) return 0.055
  return share >= 0.6 ? 0.035 : 0.02
}

/** How much of it is left, by the summers since: all of it, then 60%, then a quarter. */
export function cupFade(yearsAgo: number): number {
  return yearsAgo <= 0 ? 1 : yearsAgo === 1 ? 0.6 : yearsAgo === 2 ? 0.25 : 0
}

/** Two Cups in three springs is as much as winning can add. */
export const MAX_CUP_LIFT = 0.15

let cupLiftRead: ((p: Player) => number) | null = null

export function setCupLift(fn: ((p: Player) => number) | null): void {
  cupLiftRead = fn
}

/** A champion's multiplier on his price. 1 for everybody else. */
export function cupLiftFor(p: Player): number {
  const v = cupLiftRead?.(p) ?? 0
  return Number.isFinite(v) ? 1 + Math.max(0, Math.min(MAX_CUP_LIFT, v)) : 1
}

export function askModifierFor(p: Player): number {
  const ring = cupLiftFor(p)
  if (!askModifier) return ring
  const m = askModifier(p)
  return Number.isFinite(m) ? Math.max(0.8, Math.min(1.35, m * ring)) : ring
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
