/**
 * Game-rules variants shared by both engines.
 *
 *   regularSeason — 3 periods, one 5-minute sudden-death OT, then a shootout.
 *   playoff       — 3 periods, then repeated 20-minute sudden-death OT periods
 *                   until someone scores; shootouts never happen.
 *   iihfKnockout  — a national-team knockout game: playoff hockey, one 10-minute
 *                   3-on-3 OT, then a shootout.
 *   iihfFinal     — a national-team final: playoff hockey, 20-minute 3-on-3
 *                   periods until someone scores.
 * (IIHF group games are 5 minutes of 3-on-3 and a shootout: 'regularSeason'.)
 *
 * Both engines accept `rules` in their options ({ seed, rules? }) and default
 * to 'regularSeason' when omitted.
 */
export type GameRules = 'regularSeason' | 'playoff' | 'iihfKnockout' | 'iihfFinal'

/** Win-or-go-home hockey: everything but how overtime runs is the same as an NHL playoff game. */
export function isPlayoffRules(rules: GameRules): boolean {
  return rules !== 'regularSeason'
}

export interface OvertimeFormat {
  /** Length of one overtime period, seconds. */
  seconds: number
  /** Skaters a side at even strength. */
  skaters: 3 | 5
  /** One period, then a shootout; false plays on until a goal. */
  shootout: boolean
}

const OVERTIME: Readonly<Record<GameRules, OvertimeFormat>> = {
  regularSeason: { seconds: 300, skaters: 3, shootout: true },
  playoff: { seconds: 1200, skaters: 5, shootout: false },
  iihfKnockout: { seconds: 600, skaters: 3, shootout: true },
  iihfFinal: { seconds: 1200, skaters: 3, shootout: false },
}

export function overtimeFormat(rules: GameRules): OvertimeFormat {
  return OVERTIME[rules]
}

/** A career's own overtime for tied regular-season games (src/data/careerRules.ts). Undefined = the real one. */
export function customOvertime(choice: 'tenMinutes' | 'untilGoal' | undefined): OvertimeFormat | undefined {
  if (choice === 'tenMinutes') return { seconds: 600, skaters: 3, shootout: true }
  if (choice === 'untilGoal') return { seconds: 1200, skaters: 3, shootout: false }
  return undefined
}

/**
 * Playoff hockey scores less than the regular season — tighter checking, more
 * blocked shots, desperation defense, a shorter leash on mistakes. Real NHL
 * playoff goals-per-game run roughly 8–12% below the regular-season rate. Both
 * engines multiply their per-shot goal probability by this in the postseason, so
 * playoff series are the tense, goaltending-and-defense affairs they should be.
 */
export function playoffScoringMult(rules: GameRules): number {
  return isPlayoffRules(rules) ? 0.88 : 1
}
