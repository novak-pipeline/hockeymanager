/**
 * INJURY TIME: how long a hurt man is out, in the words a club would announce ("day-to-day", "about ten days", "three to four weeks"). The one place a count of days becomes a time.
 *
 * `Injury.gamesRemaining` is a clock that loses one per LEAGUE DAY, not one per club game (measured: a man listed at
 * 30 is out 30 days and misses 14 games), so the number is never printed as games. In the playoffs it runs
 * on the calendar too: every day between two nights comes off it, whoever plays on them.
 *
 * The renderer uses the span keys too (`injury.time.<span>` in the language files), so the words match on every screen.
 * Pure.
 */

export type InjurySpan = 'dayOrTwo' | 'fewDays' | 'week' | 'tenDays' | 'twoWeeks' | 'threeWeeks' | 'fourWeeks' | 'fiveWeeks' | 'sixWeeks' | 'eightWeeks' | 'months2' | 'months3' | 'months4'

/** Up to this many days a club says "day-to-day" and names no time. */
export const DAY_TO_DAY_MAX = 3

/** Days from one game to the next in a playoff series, as a rule. */
export const PLAYOFF_NIGHT_DAYS = 2

const SPANS: Array<[number, InjurySpan, string]> = [
  [2, 'dayOrTwo', 'a day or two'],
  [5, 'fewDays', 'a few days'],
  [8, 'week', 'about a week'],
  [12, 'tenDays', 'about ten days'],
  [17, 'twoWeeks', 'about two weeks'],
  [21, 'threeWeeks', 'two to three weeks'],
  [28, 'fourWeeks', 'three to four weeks'],
  [37, 'fiveWeeks', 'four to five weeks'],
  [45, 'sixWeeks', 'about six weeks'],
  [59, 'eightWeeks', 'six to eight weeks'],
  [75, 'months2', 'about two months'],
  [105, 'months3', 'about three months'],
  [Infinity, 'months4', 'four months or more'],
]

export function injurySpan(days: number): InjurySpan {
  return SPANS.find(([max]) => days <= max)![1]
}

/** The time as a noun phrase: reads after "out", "miss", "needs" and "back in". */
export function injurySpell(days: number): string {
  return SPANS.find(([max]) => days <= max)![2]
}

/** The label a club puts on him: "day-to-day" for a knock, the time for anything longer. */
export function injuryLabel(days: number): string {
  return days <= DAY_TO_DAY_MAX ? 'day-to-day' : injurySpell(days)
}

/** The label where a sentence or a chip needs "out": "day-to-day", "out three to four weeks". */
export function injuryOut(days: number): string {
  return days <= DAY_TO_DAY_MAX ? 'day-to-day' : `out ${injurySpell(days)}`
}

/** Playoff games a club plays in that many days ahead, one every {@link PLAYOFF_NIGHT_DAYS}: an estimate (the games played are counted by date). */
export function playoffNightsIn(days: number): number {
  return Math.ceil(Math.max(0, days) / PLAYOFF_NIGHT_DAYS)
}
