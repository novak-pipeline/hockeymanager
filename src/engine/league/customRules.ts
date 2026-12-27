/**
 * The career's own rules (src/data/careerRules.ts) that stateless helpers have to know: what a result is worth in the
 * table, whether trade clauses and waivers exist, when trading stops, and how far the ceiling stands above the real one.
 * The Career installs them when it is built and at every load, the way it installs the number of draft rounds. With
 * none installed every answer is the real league's.
 */
import type { CareerRules } from '@data/careerRules'

let rules: CareerRules = {}

export function setCustomRules(r: CareerRules | undefined): void {
  rules = r ?? {}
}

/** What each result pays: a regulation win, a win after it, a loss after it. A regulation loss never pays. */
export interface PointsSystem { win: number; extraWin: number; extraLoss: number }
const REAL: PointsSystem = { win: 2, extraWin: 2, extraLoss: 1 }
const SYSTEMS: Record<NonNullable<CareerRules['points']>, PointsSystem> = {
  threeTwoOne: { win: 3, extraWin: 2, extraLoss: 1 },
  winOnly: { win: 2, extraWin: 2, extraLoss: 0 },
}

export const pointsSystem = (): PointsSystem => (rules.points ? SYSTEMS[rules.points] : REAL)

/** The most points one game can pay. */
export const pointsPerGame = (): number => pointsSystem().win

/** Share of the points on offer, on the scale every judgement in the game is written on: the real league's, where the
 *  loser's point lifts the average club to about .555. Under a system without that lift the share is scaled to it. */
export function pointsShare(points: number, games: number): number {
  if (games <= 0) return 0
  return rules.points ? Math.min(1, (points / (pointsPerGame() * games)) * 1.11) : points / (2 * games)
}

/** The average club's share of the points on offer. */
export const averageShare = (): number => (rules.points ? 0.5 : 0.55)

/** Talk of two-point wins and loser points, false in a league that does not pay them. */
const REAL_POINTS_TALK = /\b(two points|both points|two-point|four-point)\b/i
const LOSER_POINT_TALK = /\b(extra point|loser point|(?<!at )one point|a point (?:salvaged|from))\b/i
/** Lines written for a best of seven. */
const SEVEN_TALK = /\b(16 wins|best[- ]of[- ]seven|game (?:7|seven)|in seven)\b/i
/** Is this line false under the career's own rules? The content engine skips it. */
export function falseRuleTalk(text: string): boolean {
  return falsePointsTalk(text) || (rules.series !== undefined && SEVEN_TALK.test(text))
}
export function falsePointsTalk(text: string): boolean {
  if (!rules.points) return false
  return rules.points === 'threeTwoOne' ? REAL_POINTS_TALK.test(text) : LOSER_POINT_TALK.test(text)
}

/** Games in a full playoff series. */
export const seriesLength = (): number => rules.series ?? 7

export const clausesAllowed = (): boolean => rules.noTradeClauses !== 'off'
export const waiversOn = (): boolean => rules.waivers !== 'off'

/** The trade deadline's share of the way to the last match day, or undefined for the rules edition's own. */
export const deadlineShare = (): number | undefined => (rules.deadline === 'early' ? 0.55 : rules.deadline === 'late' ? 0.88 : undefined)

/** Today's ceiling as a multiple of the one the real rules would have set. The floor, the minimum and prices go by the
 *  real one, so a bigger cap is room and not inflation. */
export const capScale = (): number => (rules.capSize ?? 100) / 100
