/**
 * The league's rules edition as data (docs/YEARLY-UPDATES.md §1a): the one file a yearly update edits when the cap,
 * the minimum, the roster limit or the opening season moves. Engine code reads these values; nothing here imports.
 *
 * Every rule says WHEN a change to it reaches a player, because a career started on last year's build keeps running
 * on this year's: `newCareers` values are copied into the save when a career is built (each club's ceiling lives in
 * its finances), so changing them touches only careers started after the update; `nextRollover` values are read at
 * the season rollover, so a running career picks the change up next summer; `onLoad` values are read every day, so a
 * running career feels the change as soon as it loads. Patch notes say which (YEARLY-UPDATES.md §5).
 *
 * Money is in BASE-YEAR dollars: the wage index (src/engine/league/economy.ts) scales the minimum, entry-level and
 * two-way figures with each career's own ceiling, so a running career's prices stay on its own scale.
 *
 * Year one must stay byte-identical when this file is introduced or edited without intent: leagueRules.test.ts pins
 * every value and checks the engine exports read them.
 */

/** When a change to a rule reaches a running career. */
export type RuleTiming = 'newCareers' | 'nextRollover' | 'onLoad'

export interface LeagueRules {
  /** The rules edition, named for the real season it follows ("2025-26"). Shown in patch notes, not in the game. */
  edition: string
  /** Calendar year a new career's first season starts (2025 = the 2025-26 season). */
  startYear: number
  /** The fictional league's opening salary ceiling, in dollars. Mods carry their own (`ModDatabase.rules.salaryCap`). */
  salaryCap: number
  /** Year-over-year growth of every club's ceiling at the rollover. */
  capGrowth: number
  /** The salary floor as a share of a club's own ceiling. */
  capFloorRatio: number
  /** Cheapest legal contract, base-year dollars. */
  leagueMinSalary: number
  /** Entry-level AAV, base-year dollars. */
  entryLevelSalary: number
  /** Deals under this AAV (base-year dollars) are two-way. */
  twoWayThreshold: number
  /** Hard NHL roster ceiling (signing refuses past it). */
  maxRosterSize: number
  /** NHL bodies past which a club treats another man as a waiver or demotion it did not plan (trade AI). */
  rosterSoftMax: number
}

/** When each rule reaches a running career (see the file header). */
export const RULE_TIMING: Record<Exclude<keyof LeagueRules, 'edition'>, RuleTiming> = {
  startYear: 'newCareers',
  salaryCap: 'newCareers',
  capGrowth: 'nextRollover',
  capFloorRatio: 'onLoad',
  leagueMinSalary: 'onLoad',
  entryLevelSalary: 'onLoad',
  twoWayThreshold: 'onLoad',
  maxRosterSize: 'onLoad',
  rosterSoftMax: 'onLoad',
}

/** The rules this build ships. A yearly update edits these and says so in its patch notes. */
export const LEAGUE_RULES: Readonly<LeagueRules> = Object.freeze({
  edition: '2025-26',
  startYear: 2025,
  salaryCap: 88_000_000,
  capGrowth: 1.045,
  capFloorRatio: 0.739,
  leagueMinSalary: 750_000,
  entryLevelSalary: 900_000,
  twoWayThreshold: 1_100_000,
  maxRosterSize: 26,
  rosterSoftMax: 23,
})

/**
 * Every problem with a rules edition, each naming its field; empty when it is sound. Run on the shipped rules by the
 * tests, and meant for the update checklist and any future rules-from-a-mod route.
 */
export function validateLeagueRules(r: LeagueRules): string[] {
  const out: string[] = []
  const num = (k: keyof LeagueRules): number => r[k] as number
  const positive = (k: keyof LeagueRules): void => {
    const v = num(k)
    if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) out.push(`${k}: must be a positive number`)
  }
  if (typeof r.edition !== 'string' || !/^\d{4}-\d{2}$/.test(r.edition)) out.push('edition: must look like "2025-26"')
  else {
    const y = Number(r.edition.slice(0, 4))
    if (Number(r.edition.slice(5)) !== (y + 1) % 100) out.push('edition: the second year must follow the first')
    if (r.startYear < y) out.push('startYear: a new career cannot open before the edition it follows')
  }
  if (!Number.isInteger(r.startYear) || r.startYear < 1900 || r.startYear > 2200) out.push('startYear: a calendar year')
  for (const k of ['salaryCap', 'leagueMinSalary', 'entryLevelSalary', 'twoWayThreshold'] as const) positive(k)
  if (!(r.capGrowth >= 1 && r.capGrowth <= 1.15)) out.push('capGrowth: between 1 (frozen) and 1.15')
  if (!(r.capFloorRatio > 0 && r.capFloorRatio < 1)) out.push('capFloorRatio: between 0 and 1')
  if (r.entryLevelSalary < r.leagueMinSalary) out.push('entryLevelSalary: not below leagueMinSalary')
  if (r.twoWayThreshold <= r.leagueMinSalary) out.push('twoWayThreshold: above leagueMinSalary')
  if (r.salaryCap < r.leagueMinSalary * r.maxRosterSize) out.push('salaryCap: must pay a full roster at the minimum')
  if (!Number.isInteger(r.maxRosterSize) || r.maxRosterSize < 20 || r.maxRosterSize > 40) out.push('maxRosterSize: 20 to 40')
  if (!Number.isInteger(r.rosterSoftMax) || r.rosterSoftMax > r.maxRosterSize || r.rosterSoftMax < 18)
    out.push('rosterSoftMax: 18 up to maxRosterSize')
  return out
}
