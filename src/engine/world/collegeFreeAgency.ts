/**
 * COLLEGE FREE AGENCY — the spring market for undrafted college players.
 *
 * When the NCAA season ends, the undrafted seniors whose four years of
 * eligibility are spent, and the odd junior good enough to leave early, are
 * free agents. Any NHL club can sign them, and in a real spring a couple of
 * dozen get entry-level deals within days of their last college game. Before
 * this, an undrafted college player stayed in school until he aged out at 24,
 * then an AI farm club was handed him in the summer; the GM never got a call
 * and the yearly count of undrafted college signings was 1 to 6.
 *
 * The market opens the day the national champion is crowned. The GM has a
 * week with the field to himself in practice (talks open the same day for
 * everyone, but AI clubs move on a fixed day). On that day each AI club signs
 * the men it needs most, best first; whoever's left goes to the July market.
 * Pure: the career owns the clock, the rosters and the mail.
 */
import type { Player, PlayerId, Team, TeamId } from '@domain'
import { ratedOverall, ratedPotential } from '@engine/ratings/composites'
import { roll01 } from './homeLeagues'

/** NCAA eligibility: four seasons. */
export const COLLEGE_SEASONS = 4
/** Nobody plays college hockey past this age, whatever his record says (a freshman of 21 is a senior at 24). */
export const COLLEGE_AGE_MAX = 25
/** A 20-year-old can still play junior; at 21 the only amateur hockey left is college. */
const JUNIOR_AGE_MAX = 20
/** Unrecorded seasons before the current one worth guessing at. */
const MISSING_SEASONS_MAX = 2
/** A senior this good is worth a pro deal to someone. */
export const COLLEGE_FA_BAR = 46
/** A junior (third season or later) leaves early only if he is already this good,
 *  or projects to be a regular. */
export const COLLEGE_EARLY_BAR = 55
export const COLLEGE_EARLY_POTENTIAL = 66
/** Days from the national final to the AI clubs' signing day. */
export const COLLEGE_AI_DELAY = 6
/** Most college free agents the AI clubs sign in a spring. */
export const COLLEGE_AI_MAX = 32
/** Most contracts an organisation adds out of college in one spring. */
export const COLLEGE_PER_ORG = 2

const COLLEGE_LABEL = /collegiate|\bNCAA\b/i

/** Seasons he has played in college, the current one included once it is archived. */
export function collegeSeasons(p: Pick<Player, 'careerHistory'>): number {
  const years = new Set<number>()
  for (const h of p.careerHistory ?? []) if (COLLEGE_LABEL.test(h.league)) years.add(h.year)
  return years.size
}

/** Days a drafted senior's rights last after his last college game (then he is a free agent). */
export const COLLEGE_EXIT_DAYS = 30

/**
 * His NCAA class year in season `year` (1 freshman, 2 sophomore, 3 junior,
 * 4 senior; above 4 only for a man the save never moved on). Read from the stamp
 * when there is one; otherwise from his college seasons on record (a man whose
 * record is all junior hockey is a freshman, however old), or, with no record at
 * all, from his age (19 and under a freshman, 22 and up a senior). An imported
 * database can miss its newest season: a man last recorded in college is taken to
 * have played it there, and so is one who was too old for junior by then. Pure.
 */
export function collegeClassYear(p: Pick<Player, 'age' | 'careerHistory' | 'collegeYear' | 'collegeYearSeason'>, year: number): number {
  if (p.collegeYear !== undefined && p.collegeYearSeason !== undefined) return Math.max(1, p.collegeYear + (year - p.collegeYearSeason))
  const before = new Set<number>()
  let last = 0
  for (const h of p.careerHistory ?? []) {
    if (h.year >= year) continue
    last = Math.max(last, h.year)
    if (COLLEGE_LABEL.test(h.league)) before.add(h.year)
  }
  if (last > 0 && year - 1 - last <= MISSING_SEASONS_MAX) {
    const inCollege = before.has(last)
    for (let y = last + 1; y < year; y++) if (inCollege || p.age - (year - y) > JUNIOR_AGE_MAX) before.add(y)
  }
  const prior = last > 0 ? before.size : Math.max(0, Math.min(COLLEGE_SEASONS - 1, p.age - 19))
  return Math.min(COLLEGE_SEASONS, prior + 1)
}

/** Fix his class year for season `year` (idempotent: a stamped man keeps his). */
export function stampCollegeClass(p: Player, year: number): void {
  if (p.collegeYear !== undefined && p.collegeYearSeason !== undefined) return
  p.collegeYear = collegeClassYear(p, year)
  p.collegeYearSeason = year
}

/** Can a program take him for the season after `year`? Not once his four are used, nor as a grown man who never went. */
export function canEnrol(p: Pick<Player, 'age' | 'careerHistory' | 'collegeYear' | 'collegeYearSeason'>, year: number): boolean {
  return p.collegeYear !== undefined ? p.age < COLLEGE_AGE_MAX && collegeClassYear(p, year) < COLLEGE_SEASONS : p.age <= 21
}

/** "Freshman" … "Senior". */
export function collegeClassName(classYear: number): 'Freshman' | 'Sophomore' | 'Junior' | 'Senior' {
  return classYear <= 1 ? 'Freshman' : classYear === 2 ? 'Sophomore' : classYear === 3 ? 'Junior' : 'Senior'
}

/** Undrafted, unattached by any NHL club's rights, and still able to sign. */
function free(p: Player): boolean {
  return p.retiredYear === undefined && !p.rightsTeamId && !p.nhlDrafted && !p.contract.entryLevel
}

/**
 * The college free agents of this spring, best first: every undrafted senior
 * whose eligibility is spent and who is worth a pro deal, plus the juniors good
 * enough to leave school early.
 */
export function collegeFreeAgents(args: { programs: Team[]; players: Map<PlayerId, Player>; year?: number }): Player[] {
  const out: Player[] = []
  for (const t of args.programs) {
    for (const id of t.roster) {
      const p = args.players.get(id)
      if (!p || !free(p)) continue
      // His class year when the season is known (four years of eligibility); the
      // seasons on record otherwise.
      const seasons = args.year !== undefined ? collegeClassYear(p, args.year) : collegeSeasons(p)
      const ovr = ratedOverall(p)
      const done = (seasons >= COLLEGE_SEASONS || p.age >= (args.year !== undefined ? COLLEGE_AGE_MAX : 23)) && ovr >= COLLEGE_FA_BAR
      const early = seasons >= 3 && p.age >= 21 && (ovr >= COLLEGE_EARLY_BAR || (ovr >= COLLEGE_FA_BAR && ratedPotential(p) >= COLLEGE_EARLY_POTENTIAL))
      if (done || early) out.push(p)
    }
  }
  return out.sort((a, b) => ratedOverall(b) - ratedOverall(a) || ratedPotential(b) - ratedPotential(a) || (a.id < b.id ? -1 : 1))
}

export interface CollegeOrg {
  org: Team
  farm: Team
  /** Contracts it can still add (organisation limit, roster room). */
  room: number
}

const group = (pos: string): 'F' | 'D' | 'G' => (pos === 'G' ? 'G' : pos === 'D' ? 'D' : 'F')
const DEPTH_TARGET: Record<'F' | 'D' | 'G', number> = { F: 26, D: 14, G: 5 }

/**
 * Which AI organisation signs him: of the clubs with room, the ones thinnest at
 * his position across the big club and the farm bid; the pick among the few
 * neediest is stable per man and year. Null when nobody has room or need.
 */
export function collegeSuitor(args: {
  player: Player
  orgs: CollegeOrg[]
  players: Map<PlayerId, Player>
  year: number
  signedBy: Map<TeamId, number>
}): CollegeOrg | null {
  const g = group(args.player.position)
  const scored = args.orgs
    .filter((o) => o.room > 0 && (args.signedBy.get(o.org.id) ?? 0) < COLLEGE_PER_ORG)
    .map((o) => {
      let depth = 0
      for (const id of [...o.org.roster, ...o.farm.roster]) {
        const q = args.players.get(id)
        if (q && group(q.position) === g) depth++
      }
      return { o, need: DEPTH_TARGET[g] - depth }
    })
    .filter((x) => x.need > -3)
    .sort((a, b) => b.need - a.need || (a.o.org.id < b.o.org.id ? -1 : 1))
  if (scored.length === 0) return null
  const field = scored.slice(0, Math.min(4, scored.length))
  return field[Math.floor(roll01(`college-${args.player.id as string}-${args.year}`) * field.length)]!.o
}
