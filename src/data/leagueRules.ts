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
  /** Cheapest legal contract in a league with a ceiling of its own (a mod's era cap), base-year dollars. A league on
   *  the edition's track reads `minSalaries` instead. */
  leagueMinSalary: number
  /**
   * The league minimum by season (2026 = 2026-27), in that season's real dollars, for a league on the edition's
   * track. A deal pays at least the minimum of the season it starts in; a deal already signed stays as signed.
   * Seasons past the last one listed move with the ceiling. Read it with `editionMinSalary`.
   */
  minSalaries: Readonly<Record<number, number>>
  /** Entry-level AAV, base-year dollars. */
  entryLevelSalary: number
  /** Deals under this AAV (base-year dollars) are two-way. */
  twoWayThreshold: number
  /** Hard NHL roster ceiling (signing refuses past it). */
  maxRosterSize: number
  /** NHL bodies past which a club treats another man as a waiver or demotion it did not plan (trade AI). */
  rosterSoftMax: number
  /** Longest contract a club may give its OWN player (re-signing, extensions). */
  maxTermOwnClub: number
  /** Longest contract any other club may give a free agent (the open-market maximum). */
  maxTermFreeAgent: number
  /**
   * New maximum terms by season (2026 = 2026-27), for signings made from the day that season opens at camp: the
   * summer before it still signs under the old ones. A season takes the latest entry at or before it, else
   * `maxTermOwnClub` / `maxTermFreeAgent`. Read it with `termLimitsFor`. Deals already signed keep their length.
   */
  maxTerms: Readonly<Record<number, TermLimits>>
  /** The individual maximum: no contract may carry more than this share of the ceiling. */
  maxContractShare: number
  /** Regular-season games per club in the full 32-club, 2-conference, 4-division shape, for seasons before the first
   *  one `seasonLengths` lists. Other shapes keep their own count, moved by the same number of games
   *  (`buildWeightedSchedule`). Read a season's length with `gamesForSeason`, never this field alone. */
  gamesPerSeason: number
  /**
   * The season length by season (2026 = 2026-27), from that season on: a season plays the length of the latest
   * listed season at or before it, else `gamesPerSeason`. The 2025 CBA extension takes the NHL to 84 games from
   * 2026-27. A running career finishes the season it is in at the length its schedule was built with and takes the
   * new length at the rollover; a mod that sets `rules.gamesPerSeason` keeps its own (`League.gamesPerSeason`).
   */
  seasonLengths: Readonly<Record<number, number>>
  /** Opening night, "MM-DD" of the season's first year: match day 1 of the schedule. */
  seasonOpens: string
  /** The entry draft, "MM-DD" of the summer. */
  draftDay: string
  /** Free agency opens, "MM-DD" of the summer (market day 0 and 1). */
  freeAgencyOpens: string
  /** Training camp opens, "MM-DD" of the season's first year (camp day 1). */
  campOpens: string
  /** The trade deadline as a share of the regular season's last match day (0.75 = three quarters through). */
  tradeDeadlineShare: number
  /**
   * The real NHL ceiling by season (2026 = 2026-27), which the fictional league follows: a new career opening in a
   * listed season gets that ceiling, and a career on the edition's track (its ceiling equals the edition's for the
   * season ending) takes the next listed figure at the rollover instead of `capGrowth`. Unlisted seasons grow by
   * `capGrowth`. The opening season keeps `salaryCap`. A mod with a ceiling of its own off the track keeps growing
   * by `capGrowth`.
   */
  realCaps: Readonly<Record<number, number>>
  /**
   * Ceilings an earlier build opened a season at, by season. A career started there is still on the edition's track,
   * so it takes the next real figure like everyone else. A yearly update that moves `startYear` or corrects a cap
   * adds the old figure here.
   */
  pastCaps: Readonly<Record<number, readonly number[]>>
  /**
   * First season (2026 = 2026-27) in which each club may place ONE 19-year-old major-junior (OHL/WHL/QMJHL) player
   * in the AHL; null turns the exception off. Before it, a drafted CHL player under twenty with fewer than four
   * junior seasons plays in the NHL or in junior, never the minors (docs/FARM-SYSTEM.md, "In the system").
   */
  chlTeenAhlFrom: number | null
}

/** The longest contract a club may give its own player, and anyone else's. */
export interface TermLimits {
  ownClub: number
  freeAgent: number
}

/** When each rule reaches a running career (see the file header). */
export const RULE_TIMING: Record<Exclude<keyof LeagueRules, 'edition'>, RuleTiming> = {
  startYear: 'newCareers',
  salaryCap: 'newCareers',
  capGrowth: 'nextRollover',
  capFloorRatio: 'onLoad',
  leagueMinSalary: 'onLoad',
  // The season a save is in keeps its own minimum and terms (League.economy.contractRules); the next one takes these.
  minSalaries: 'nextRollover',
  entryLevelSalary: 'onLoad',
  twoWayThreshold: 'onLoad',
  maxRosterSize: 'onLoad',
  rosterSoftMax: 'onLoad',
  maxTermOwnClub: 'onLoad',
  maxTermFreeAgent: 'onLoad',
  maxTerms: 'nextRollover',
  maxContractShare: 'onLoad',
  // The schedule is built when a career starts and at each rollover.
  gamesPerSeason: 'nextRollover',
  seasonLengths: 'nextRollover',
  // Dates are read whenever a date is shown or a summer beat is stamped. Moving `seasonOpens` re-dates the running
  // season's match days on load (the schedule counts days from it), so a yearly update should move it only with
  // a new edition's careers in mind.
  seasonOpens: 'onLoad',
  draftDay: 'onLoad',
  freeAgencyOpens: 'onLoad',
  campOpens: 'onLoad',
  tradeDeadlineShare: 'onLoad',
  // Read at the rollover: a running career on the edition's track (the fictional league, or a mod opened at the
  // real ceiling) takes the next real figure next summer.
  realCaps: 'nextRollover',
  pastCaps: 'nextRollover',
  chlTeenAhlFrom: 'onLoad',
}

/**
 * The rules this build ships. A yearly update edits these and says so in its patch notes.
 *
 * How sure each real figure is (web check 2026-12-21; docs/YEARLY-UPDATES.md lists the sources):
 *   CONFIRMED  the NHL or the NHLPA published it
 *   REPORTED   press reports of the agreement
 *   PROJECTED  the league's own forecast, not yet set
 */
export const LEAGUE_RULES: Readonly<LeagueRules> = Object.freeze({
  edition: '2025-26',
  startYear: 2025,
  // CONFIRMED: 2025-26 upper limit $95.5M, lower limit $70.6M (nhl.com, 2025-01-31).
  salaryCap: 95_500_000,
  capGrowth: 1.045,
  // CONFIRMED by the pairs: 70.6/95.5, 76.9/104.0 and (PROJECTED) 83.9/113.5 are all 73.9%.
  capFloorRatio: 0.739,
  leagueMinSalary: 750_000,
  // CONFIRMED: $775k today, then these four (nhl.com, "new collective bargaining agreement details").
  minSalaries: Object.freeze({ 2025: 775_000, 2026: 850_000, 2027: 900_000, 2028: 950_000, 2029: 1_000_000 }),
  entryLevelSalary: 900_000,
  twoWayThreshold: 1_100_000,
  maxRosterSize: 26,
  rosterSoftMax: 23,
  maxTermOwnClub: 8,
  maxTermFreeAgent: 7,
  // CONFIRMED: seven and six, down from eight and seven, under the agreement that runs from 2026-09-16 (nhl.com).
  // REPORTED: eight-year deals were signed up to 2026-09-15 (AP), so the whole summer of 2026 signs at 8/7. Camp
  // opens on 09-15 here, so the game changes over one day early.
  maxTerms: Object.freeze({ 2026: Object.freeze({ ownClub: 7, freeAgent: 6 }) }),
  maxContractShare: 0.2,
  gamesPerSeason: 82,
  // CONFIRMED: 84 games from 2026-27, at most four preseason games (nhl.com).
  seasonLengths: Object.freeze({ 2026: 84 }),
  seasonOpens: '10-01',
  draftDay: '06-20',
  freeAgencyOpens: '07-01',
  campOpens: '09-15',
  tradeDeadlineShare: 0.75,
  // 2026-27 CONFIRMED (NHL and NHLPA announcement). 2027-28 PROJECTED (nhl.com, 2025-01-31, "subject to potential
  // minor adjustments"): CHECK IT WHEN THE LEAGUE SETS IT, in the spring of 2027.
  realCaps: Object.freeze({ 2026: 104_000_000, 2027: 113_500_000 }),
  // Builds before 2026-12-21 opened 2025-26 at $88M, which was the 2024-25 figure.
  pastCaps: Object.freeze({ 2025: Object.freeze([88_000_000]) }),
  // REPORTED (2025 CBA memorandum, per Russian Machine Never Breaks 2025-07-10 and TSN): one 19-year-old CHL player
  // per club in the AHL from 2026-27; the CHL's final terms were not confirmed when this was written (2026-12-22).
  chlTeenAhlFrom: 2026,
})

/**
 * The ceiling the fictional salary scale was written against: the generator's salary curve, the league minimum,
 * entry-level and two-way figures are in these dollars, and a league opened at another ceiling prices them as the
 * same share of its own (the wage index, src/engine/league/economy.ts). Not a rule: a yearly update never moves it.
 */
export const SALARY_SCALE_BASE_CAP = 88_000_000

/** The ceiling of a season on the edition's track: `salaryCap` up to the opening season, the real figure where one
 *  is listed, else the last known figure grown by `capGrowth` a season (rounded to $100k, like the rollover). */
export function editionCapFor(year: number, r: LeagueRules = LEAGUE_RULES): number {
  if (year <= r.startYear) return r.salaryCap
  const listed = r.realCaps[year]
  if (listed !== undefined) return listed
  return Math.round((editionCapFor(year - 1, r) * r.capGrowth) / 100_000) * 100_000
}

/** Is a season's ceiling the edition's own (or one an earlier build used for it)? A mod's era cap is not. */
export function onEditionTrack(cap: number, year: number, r: LeagueRules = LEAGUE_RULES): boolean {
  return cap === editionCapFor(year, r) || (r.pastCaps[year]?.includes(cap) ?? false)
}

/** The league minimum of a season on the edition's track: the listed figure, else the last listed one moved with the
 *  ceiling (rounded to $25k). A season before the first listed takes the first. */
export function editionMinSalary(year: number, r: LeagueRules = LEAGUE_RULES): number {
  const listed = Object.keys(r.minSalaries).map(Number).sort((a, b) => a - b)
  const first = listed[0]
  if (first === undefined) return r.leagueMinSalary
  let from = first
  for (const y of listed) if (y <= year) from = y
  const at = r.minSalaries[from]!
  if (from === year || year < first) return at
  return Math.round((at * editionCapFor(year, r)) / editionCapFor(from, r) / 25_000) * 25_000
}

/** The longest contracts that may be signed once the season starting in `year` is open. */
export function termLimitsFor(year: number, r: LeagueRules = LEAGUE_RULES): TermLimits {
  let best = -Infinity
  let out: TermLimits = { ownClub: r.maxTermOwnClub, freeAgent: r.maxTermFreeAgent }
  for (const [y, t] of Object.entries(r.maxTerms)) {
    if (Number(y) <= year && Number(y) > best) { best = Number(y); out = { ownClub: t.ownClub, freeAgent: t.freeAgent } }
  }
  return out
}

/**
 * A club's ceiling for `newYear` at the rollover. On the edition's track (its ceiling equals the edition's for the
 * season just ended) it takes the edition's figure, so it follows the real cap; off it (a mod's own era cap, a
 * custom league) it grows by `capGrowth`, as it always did.
 */
export function rolloverCap(oldCap: number, newYear: number, r: LeagueRules = LEAGUE_RULES): number {
  if (r.realCaps[newYear] !== undefined && onEditionTrack(oldCap, newYear - 1, r)) return editionCapFor(newYear, r)
  return Math.round((oldCap * r.capGrowth) / 100_000) * 100_000
}

/** Regular-season games per club in the full 32-club shape for the season starting in `year` (2026 = 2026-27):
 *  the latest `seasonLengths` entry at or before it, else `gamesPerSeason`. */
export function gamesForSeason(year: number, r: LeagueRules = LEAGUE_RULES): number {
  let best = -Infinity
  let games = r.gamesPerSeason
  for (const [y, n] of Object.entries(r.seasonLengths ?? {})) {
    const yr = Number(y)
    if (yr <= year && yr > best) { best = yr; games = n }
  }
  return games
}

/** Calendar days a regular season of `games` games is spread across: 184 (about October to early April) at 82,
 *  scaled so an 84-game season keeps the same nights per week and rest between games (188 days). */
export function seasonDaysFor(games: number): number {
  return Math.round((184 * games) / 82)
}

/** A rules date ("MM-DD") as month (1-12) and day. */
export function ruleMonthDay(md: string): { month: number; day: number } {
  const [m, d] = md.split('-').map(Number) as [number, number]
  return { month: m, day: d }
}

/** A rules date ("MM-DD") in a given year, as "YYYY-MM-DD". */
export function ruleDateISO(year: number, md: string): string {
  return `${year}-${md}`
}

/**
 * Every problem with a rules edition, each naming its field; empty when it is sound. Run on the shipped rules by the
 * tests, and meant for the update checklist and any future rules-from-a-mod route.
 */
export function validateLeagueRules(r: LeagueRules): string[] {
  const out: string[] = []
  const num = (k: keyof LeagueRules): number => r[k] as unknown as number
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
  if (!Number.isInteger(r.maxTermFreeAgent) || r.maxTermFreeAgent < 1 || r.maxTermFreeAgent > 10) out.push('maxTermFreeAgent: 1 to 10 years')
  if (!Number.isInteger(r.maxTermOwnClub) || r.maxTermOwnClub < r.maxTermFreeAgent || r.maxTermOwnClub > 10)
    out.push('maxTermOwnClub: maxTermFreeAgent up to 10 years')
  const mins = Object.entries(r.minSalaries ?? {}).map(([y, m]) => [Number(y), m] as const).sort((a, b) => a[0] - b[0])
  mins.forEach(([y, m], i) => {
    if (!Number.isInteger(y) || y < 1900) out.push(`minSalaries: ${y} is not a season`)
    if (!(typeof m === 'number' && Number.isFinite(m) && m > 0 && m * r.maxRosterSize <= editionCapFor(y, r)))
      out.push(`minSalaries: ${y} must be a salary a full roster can be paid under the cap`)
    else if (i > 0 && m < mins[i - 1]![1]) out.push(`minSalaries: ${y} is below the season before it`)
  })
  for (const [y, t] of Object.entries(r.maxTerms ?? {})) {
    if (!Number.isInteger(Number(y)) || Number(y) < 1900) out.push(`maxTerms: ${y} is not a season`)
    if (!Number.isInteger(t?.freeAgent) || t.freeAgent < 1 || !Number.isInteger(t.ownClub) || t.ownClub < t.freeAgent || t.ownClub > 10)
      out.push(`maxTerms: ${y} needs whole years, 1 to 10, the club's own player at least a free agent's`)
  }
  for (const [y, caps] of Object.entries(r.pastCaps ?? {})) {
    if (!Number.isInteger(Number(y)) || !Array.isArray(caps) || caps.some((c) => !(typeof c === 'number' && c > 0)))
      out.push(`pastCaps: ${y} must list ceilings`)
  }
  if (!(r.maxContractShare > 0.05 && r.maxContractShare <= 0.5)) out.push('maxContractShare: above 0.05, at most 0.5')
  if (!Number.isInteger(r.gamesPerSeason) || r.gamesPerSeason < 40 || r.gamesPerSeason > 100) out.push('gamesPerSeason: 40 to 100')
  for (const [y, n] of Object.entries(r.seasonLengths ?? {})) {
    if (!Number.isInteger(Number(y)) || Number(y) < 1900) out.push(`seasonLengths: ${y} is not a season`)
    if (!Number.isInteger(n) || n < 40 || n > 100) out.push(`seasonLengths: ${y} must be 40 to 100 games`)
  }
  if (!(r.tradeDeadlineShare > 0.3 && r.tradeDeadlineShare < 1)) out.push('tradeDeadlineShare: between 0.3 and 1')
  for (const [y, cap] of Object.entries(r.realCaps ?? {})) {
    if (!(Number(y) > r.startYear)) out.push(`realCaps: ${y} is not after the opening season`)
    if (!(typeof cap === 'number' && Number.isFinite(cap) && cap >= r.salaryCap)) out.push(`realCaps: ${y} must be a ceiling at least salaryCap`)
  }
  const dates = ['seasonOpens', 'draftDay', 'freeAgencyOpens', 'campOpens'] as const
  const ok = (md: unknown): boolean => {
    if (typeof md !== 'string' || !/^\d{2}-\d{2}$/.test(md)) return false
    const { month, day } = ruleMonthDay(md)
    const d = new Date(Date.UTC(2001, month - 1, day))
    return d.getUTCMonth() === month - 1 && d.getUTCDate() === day
  }
  for (const k of dates) if (!ok(r[k])) out.push(`${k}: a real "MM-DD" date`)
  // The summer runs draft, then free agency, then camp, then opening night (all in one calendar year here).
  const after = (later: (typeof dates)[number], earlier: (typeof dates)[number]): void => {
    if (ok(r[later]) && ok(r[earlier]) && !(r[earlier] < r[later])) out.push(`${later}: after ${earlier}`)
  }
  after('freeAgencyOpens', 'draftDay')
  after('campOpens', 'freeAgencyOpens')
  after('seasonOpens', 'campOpens')
  if (ok(r.seasonOpens)) {
    const open = ruleMonthDay(r.seasonOpens).month
    if (open < 9 || open > 11) out.push('seasonOpens: September to November (the season crosses one New Year)')
  }
  return out
}
