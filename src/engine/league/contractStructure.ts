/**
 * Contract structure — what a deal actually pays, year by year.
 *
 * `Contract.salary` is the cap hit (the AAV) and every cap sum in the game reads
 * it. This module owns the layer beneath: the per-season pay, the rules a
 * structure has to obey, and what the structure costs when the deal ends early.
 *
 * Structure is a real lever, in both directions:
 *  - front-loaded money and signing bonus are worth more to the player
 *    (negotiation.ts prices it), so a club can buy a lower AAV with them;
 *  - signing bonus is owed in full in a buyout, and a deal that paid out ahead
 *    of its cap charge comes back onto the books if he retires on it.
 *
 * The exploits this closes: buying a man out cheap after front-loading him
 * ({@link buyoutCost} never prices below the AAV), hiding money in a retirement
 * year ({@link retirementRecapture}), and a one-dollar tail year
 * ({@link validateStructure}). AI clubs write their deals by the same rules
 * ({@link aiDealTerms}): the cap hit is the number they agreed, the shape and
 * the clause are what a club and an agent at that price would settle on.
 * Pure and JSON-safe.
 */
import type { Contract, ContractPayYear } from '@domain'
import { seasonLabel } from '@engine/shared/seasonLabel'

/** A year's pay may move from the first year's by at most this share of it. */
export const MAX_YEAR_STEP = 0.35
/** The leanest year has to pay at least this share of the richest year. */
export const MIN_YEAR_RATIO = 0.5
/** Signing bonus may be at most this share of a deal's total money. */
export const MAX_BONUS_SHARE = 0.3
/** Age at signing from which a retirement leaves the whole deal on the books. */
export const VETERAN_DEAL_AGE = 35

export type StructureShape = 'flat' | 'front' | 'back'

const to25k = (n: number): number => Math.round(n / 25_000) * 25_000
/** Bonus rounds down: rounding a 30% bonus up would break the 30% rule it was cut to. */
const bonus25k = (n: number): number => Math.floor(n / 25_000) * 25_000

export const yearTotal = (y: ContractPayYear): number => y.salary + y.bonus

export function totalPay(years: ContractPayYear[]): number {
  return years.reduce((s, y) => s + yearTotal(y), 0)
}

/** The AAV of a structure: the only number the cap ever sees. */
export function aavOf(years: ContractPayYear[]): number {
  return years.length === 0 ? 0 : Math.round(totalPay(years) / years.length)
}

/** A flat deal: same pay every year, `bonusPct` of it as signing bonus. */
export function flatStructure(aav: number, years: number, bonusPct = 0): ContractPayYear[] {
  const bonus = bonus25k((aav * bonusPct) / 100)
  return Array.from({ length: Math.max(0, years) }, () => ({ salary: aav - bonus, bonus }))
}

/**
 * The same total money as a flat deal at `aav`, leaned to the front or the back
 * by as much as the rules allow. The last year absorbs the rounding, so the
 * structure's AAV is exactly `aav`.
 */
export function shapedStructure(aav: number, years: number, shape: StructureShape, bonusPct = 0): ContractPayYear[] {
  if (shape === 'flat' || years < 2) return flatStructure(aav, years, bonusPct)
  const lean = shape === 'front' ? 1 : -1
  // A straight line through the AAV. ±14% is the widest lean that stays inside
  // the step rule when the deal starts low (a back-loaded first year is small).
  const totals = Array.from({ length: years }, (_, i) => {
    const t = (i / (years - 1)) * 2 - 1 // -1 … +1
    return to25k(aav * (1 - lean * t * 0.14))
  })
  const target = aav * years
  totals[years - 1] = totals[years - 1]! + (target - totals.reduce((s, v) => s + v, 0))
  return totals.map((total) => {
    const bonus = bonus25k((total * bonusPct) / 100)
    return { salary: total - bonus, bonus }
  })
}

/** What the talks screen puts on the table first: about 8% under his ask, never under what the league allows. A first contract opens at the ask. */
export function openingOffer(ask: number, minimum: number, entryLevel: boolean): number {
  return entryLevel ? ask : Math.max(minimum, to25k(ask * 0.92))
}

/** Every season of the deal as written, flat when it was never structured. */
export function payYearsOf(c: Pick<Contract, 'salary' | 'yearsRemaining' | 'payYears' | 'signingBonusPct'>): ContractPayYear[] {
  if (c.payYears && c.payYears.length > 0) return c.payYears
  return flatStructure(c.salary, Math.max(0, c.yearsRemaining), c.signingBonusPct ?? 0)
}

/** The seasons still to be paid, the one in force first. */
export function remainingPayYears(c: Pick<Contract, 'salary' | 'yearsRemaining' | 'payYears' | 'signingBonusPct'>): ContractPayYear[] {
  const all = payYearsOf(c)
  const n = Math.max(0, Math.min(all.length, c.yearsRemaining))
  return n === 0 ? [] : all.slice(all.length - n)
}

/** What he is paid in the season in force (or the next, in summer). */
export function currentYearPay(c: Pick<Contract, 'salary' | 'yearsRemaining' | 'payYears' | 'signingBonusPct'>): number {
  const y = remainingPayYears(c)[0]
  return y ? yearTotal(y) : 0
}

export type StructureProblem = 'empty' | 'tooSteep' | 'tailTooThin' | 'bonusTooBig' | 'negative'

export interface StructureCheck {
  ok: boolean
  problems: Array<{ code: StructureProblem; message: string }>
}

/** Can this deal be registered? The screen shows these lines before you table it. */
export function validateStructure(years: ContractPayYear[]): StructureCheck {
  const problems: StructureCheck['problems'] = []
  if (years.length === 0) return { ok: false, problems: [{ code: 'empty', message: 'A contract needs at least one season.' }] }
  if (years.some((y) => y.salary < 0 || y.bonus < 0)) {
    problems.push({ code: 'negative', message: 'Pay cannot go below zero in any season.' })
  }
  const totals = years.map(yearTotal)
  const first = totals[0]!
  const hi = Math.max(...totals)
  const lo = Math.min(...totals)
  if (years.length > 1 && totals.some((t) => Math.abs(t - first) > first * MAX_YEAR_STEP + 1)) {
    problems.push({ code: 'tooSteep', message: `No season can pay more than ${Math.round(MAX_YEAR_STEP * 100)}% above or below the first.` })
  }
  if (years.length > 1 && lo < hi * MIN_YEAR_RATIO - 1) {
    problems.push({ code: 'tailTooThin', message: `The leanest season has to pay at least half of the richest.` })
  }
  const bonus = years.reduce((s, y) => s + y.bonus, 0)
  const total = totalPay(years)
  if (total > 0 && bonus > total * MAX_BONUS_SHARE + 1) {
    problems.push({ code: 'bonusTooBig', message: `Signing bonus can be at most ${Math.round(MAX_BONUS_SHARE * 100)}% of the deal.` })
  }
  return { ok: problems.length === 0, problems }
}

/** The lean of a structure in one word, for the screen. */
export function shapeOf(years: ContractPayYear[]): StructureShape {
  if (years.length < 2) return 'flat'
  const totals = years.map(yearTotal)
  const half = Math.floor(totals.length / 2)
  const early = totals.slice(0, half).reduce((s, v) => s + v, 0) / Math.max(1, half)
  const late = totals.slice(totals.length - half).reduce((s, v) => s + v, 0) / Math.max(1, half)
  const gap = (early - late) / Math.max(1, (early + late) / 2)
  return gap > 0.04 ? 'front' : gap < -0.04 ? 'back' : 'flat'
}

/** How far the money leans early, −1 (all late) … +1 (all early). 0 for flat. */
export function frontLoadIndex(years: ContractPayYear[]): number {
  if (years.length < 2) return 0
  const totals = years.map(yearTotal)
  const n = totals.length
  const mean = totals.reduce((s, v) => s + v, 0) / n
  if (mean <= 0) return 0
  // Slope of pay against time, normalised to the steepest legal line.
  let cov = 0
  let varT = 0
  for (let i = 0; i < n; i++) {
    const t = i - (n - 1) / 2
    cov += t * (totals[i]! - mean)
    varT += t * t
  }
  const slope = -(cov / varT) * (n - 1) // total drop first→last, in dollars
  return Math.max(-1, Math.min(1, slope / (mean * MAX_YEAR_STEP))) + 0
}

/**
 * THE CONTRACT CALENDAR, in one place.
 *  - `dealYear` is the first season the years still owed count from: this
 *    season during the year, next season in a summer (contracts have ticked
 *    down and this.year is still the season just played).
 *  - `expiryYear` is the summer the deal ends: the start year of its last season
 *    plus one. A deal with `yearsRemaining` left ends in `dealYear + yearsRemaining`.
 *  - Its last season is labelled `${expiryYear - 1}-${expiryYear % 100}`, the
 *    same label the offer screen and the contract tab put on each season.
 * Derived from `yearsRemaining`, so a deal stamped under the old one-year-early
 * summer rule reads right on every screen too.
 */
export function contractExpiryYear(c: Pick<Contract, 'yearsRemaining' | 'expiryYear'>, dealYear?: number): number {
  if (dealYear === undefined || c.yearsRemaining <= 0) return c.expiryYear
  return dealYear + c.yearsRemaining
}

export { seasonLabel }

/** The last season a deal pays, from its expiry year. */
export function lastSeasonLabel(expiryYear: number): string {
  return seasonLabel(expiryYear - 1)
}

/**
 * THE TALKS CALENDAR: when a club may talk to a man, by the real league's dates.
 * The career layer and every screen read these; no date lives anywhere else.
 *
 *  - A man in the last year of a multi-year deal can extend from July 1 of that
 *    year, right through the season and the playoffs, up to the day it ends.
 *  - A man on a one-year deal waits until January 1.
 *  - Unsigned picks: June 1 of the deadline year; college kids, August 15.
 *  - Another club's pending free agent is off limits until July 1.
 */
export const TALKS_CALENDAR = {
  finalYearExtensionOpens: 'July 1',
  oneYearExtensionOpens: 'January 1',
  rightsLapse: 'June 1',
  collegeRightsLapse: 'August 15',
} as const

/** The day an unsigned pick's rights run out in a deadline year. */
export function rightsLapseDate(year: number, where?: string): string {
  return `${where === 'college' ? TALKS_CALENDAR.collegeRightsLapse : TALKS_CALENDAR.rightsLapse}, ${year}`
}

/** What an AI club's deal looks like beyond its cap hit and term. */
export interface AiDealTerms {
  shape: StructureShape
  signingBonusPct: number
  /** Present only on a deal that already carries trade protection. */
  clause?: 'modified' | 'full'
  payYears?: ContractPayYear[]
}

/** A stable 0..1 roll from a string, so the same signing always gets the same paper. */
function roll01(seed: string): number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 100_000) / 100_000
}

/**
 * The paper an AI club and an agent settle on for a given cap hit and term.
 * The AAV never moves, so no payroll does; only how the money is paid and what
 * protection rides with it.
 *  - Short or cheap deals stay flat: nobody structures a depth contract.
 *  - The bigger the share of the cap, the more of it is front-loaded and paid
 *    as signing bonus, as star deals are.
 *  - A young man on a long deal is sometimes paid on the rise instead.
 *  - Trade protection is never granted here: a deal that already carries it
 *    (contracts.ts decides who earns one) becomes a no-move at the top of the
 *    market and a limited list otherwise.
 */
export function aiDealTerms(args: {
  salary: number
  years: number
  age: number
  cap: number
  noTradeClause: boolean
  seed: string
}): AiDealTerms {
  const { salary, years, age, cap, noTradeClause, seed } = args
  const share = cap > 0 ? salary / cap : 0
  const r1 = roll01(`${seed}:shape`)
  const r2 = roll01(`${seed}:bonus`)
  const r3 = roll01(`${seed}:clause`)
  let shape: StructureShape = 'flat'
  let bonus = 0
  if (years >= 2 && share >= 0.025) {
    const star = share >= 0.08 && years >= 4
    const mid = share >= 0.04 && years >= 3
    // Odds of a front lean / a back lean by tier, then nudged by age.
    let front = star ? 0.6 : mid ? 0.3 : 0.15
    let back = star ? 0.05 : mid ? 0.12 : 0.08
    if (age <= 25 && years >= 4) { back += 0.15; front -= 0.1 }
    if (age >= 31 && years >= 3) { front += 0.15; back = 0 }
    shape = r1 < front ? 'front' : r1 < front + back ? 'back' : 'flat'
    bonus = star
      ? (r2 < 0.45 ? 30 : r2 < 0.85 ? 20 : 10)
      : mid
        ? (r2 < 0.15 ? 20 : r2 < 0.5 ? 10 : 0)
        : (r2 < 0.15 ? 10 : 0)
  }
  const clause = noTradeClause
    ? (share >= 0.09 && years >= 5 && r3 < 0.6 ? 'full' as const : 'modified' as const)
    : undefined
  const structured = shape !== 'flat' || bonus > 0
  return {
    shape,
    signingBonusPct: bonus,
    ...(clause ? { clause } : {}),
    ...(structured ? { payYears: shapedStructure(salary, years, shape, bonus) } : {}),
  }
}

export interface BuyoutCost {
  /** Everything the buyout puts on the books. */
  total: number
  perYear: number
  /** Seasons the charge is spread across. */
  years: number
  /** Signing bonus still owed inside `total`, which the buyout never discounts. */
  bonusOwed: number
}

/**
 * The buyout. Two-thirds of what is left (one-third under 26), spread over
 * twice the term; future signing bonus is owed in full.
 *
 * A front-loaded deal has less cash left than its cap hit says. Priced on cash
 * alone that would be a cheap way out, so the discounted part is taken on the
 * greater of the remaining base pay and the remaining cap charge: leaning the
 * money forward never buys a cheaper exit.
 */
export function buyoutCost(c: Pick<Contract, 'salary' | 'yearsRemaining' | 'payYears' | 'signingBonusPct'>, age: number): BuyoutCost {
  const left = remainingPayYears(c)
  const years = left.length
  if (years === 0) return { total: 0, perYear: 0, years: 0, bonusOwed: 0 }
  const factor = age >= 26 ? 2 / 3 : 1 / 3
  const bonusOwed = left.reduce((s, y) => s + y.bonus, 0)
  const base = left.reduce((s, y) => s + y.salary, 0)
  const capLeftExBonus = Math.max(0, c.salary * years - bonusOwed)
  const total = Math.round(Math.max(base, capLeftExBonus) * factor + bonusOwed)
  const spread = years * 2
  return { total, perYear: Math.round(total / spread), years: spread, bonusOwed }
}

/**
 * What comes back onto the books if he retires with years left. Normally that is
 * the money already paid over and above what the cap has charged. On a deal
 * signed at {@link VETERAN_DEAL_AGE} or older it is the whole remaining cap
 * charge: a veteran's deal cannot be made to disappear by retiring on it.
 * Returns the total, for the caller to spread across the seasons that were left.
 */
export function retirementRecapture(c: Contract): number {
  const left = remainingPayYears(c)
  if (left.length === 0) return 0
  if ((c.signedAge ?? 0) >= VETERAN_DEAL_AGE) return c.salary * left.length
  if (!c.payYears || c.payYears.length === 0) return 0
  const all = c.payYears
  const played = all.slice(0, Math.max(0, all.length - left.length))
  const paid = played.reduce((s, y) => s + yearTotal(y), 0)
  return Math.max(0, paid - c.salary * played.length)
}
