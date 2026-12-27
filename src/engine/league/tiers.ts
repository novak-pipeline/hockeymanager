/**
 * Promotion and relegation (docs/LEAGUE-MODES.md §4): the 32 clubs in two divisions of sixteen. The divisions take the
 * places of the two conferences, which is what the schedule, the standings, the odds and the bracket already group by,
 * so only the parts that rank clubs across the whole league or play for one cup have to know about them.
 *
 * Every rank in the game is then a place in the pyramid: Division One is 1 to 16, Division Two 17 to 32.
 */
import type { League, Team, TeamId } from '@domain'
import { ratedOverall } from '@engine/ratings/composites'
import { buildWeightedSchedule, type LeagueData } from '@data/generate'

/** Clubs that change places each summer. */
export const TIER_MOVES = 3
export const TIER_SIZE = 16
export const TIER_NAMES = ['Division One', 'Division Two'] as const
const TOP_ID = 'tier1'

/** Division Two's own awards, by the league award each is decided like. */
export const TIER_TWO_AWARDS: Readonly<Record<string, string>> = {
  'Most Valuable Player': 'Division Two MVP',
  'Art Ross Trophy': 'Division Two Top Scorer',
  'Best Goaltender': 'Division Two Top Goaltender',
}

export interface LeagueTiers {
  /** Every summer's moves, oldest first: clubs up, clubs down, and who won each division's playoffs. */
  history: Array<{ year: number; up: string[]; down: string[]; winners: [string | null, string | null] }>
}

/* ── the installed divisions: which clubs rank below which ── */

let below: ReadonlySet<TeamId> | null = null

/** The Career installs this at every start, load and summer; null in an ordinary league. */
export function setTiers(second: ReadonlySet<TeamId> | null): void {
  below = second
}
/** 0 in Division One, or in a league without divisions; 1 in Division Two. */
export const tierOf = (id: TeamId | string): 0 | 1 => (below?.has(id as TeamId) ? 1 : 0)

/** A place in the pyramid (1 to 32) as people say it: in Division Two, 19th of the league is third. */
export const spokenRank = (rank: number): number => (below && rank > TIER_SIZE ? rank - TIER_SIZE : rank)
/** Three places better, and four worse, than the owner's bar; never into the other division. */
export const raisedBar = (target: number): number => Math.max(below && target > TIER_SIZE ? TIER_SIZE + 1 : 1, target - 3)
export const softerBar = (target: number, clubs: number): number => Math.min(below && target <= TIER_SIZE ? TIER_SIZE : clubs, target + 4)

export const secondDivision = (league: League, teams: ReadonlyMap<TeamId, Team>): Set<TeamId> =>
  new Set(league.teams.filter((id) => teams.get(id)?.conferenceId !== TOP_ID))

/** Split a league that has not started: the sixteen strongest rosters are Division One. Safe to run again after a
 *  fantasy draft has moved everybody. */
export function applyTiers(data: LeagueData): void {
  const { league, teams } = data
  if (league.teams.length !== 2 * TIER_SIZE) return
  const strength = (id: TeamId): number => {
    const men = teams.get(id)!.roster.map((p) => data.players.get(p)).filter((p) => p !== undefined).map((p) => ratedOverall(p)).sort((a, b) => b - a).slice(0, 20)
    return men.reduce((n, x) => n + x, 0) / Math.max(1, men.length)
  }
  // Neighbours stay together inside a division as far as the split allows: the old conference decides the group.
  const home = new Map(league.teams.map((id) => [id, `${teams.get(id)!.conferenceId}|${teams.get(id)!.divisionId}`]))
  const order = [...league.teams].map((id) => ({ id, s: strength(id) })).sort((a, b) => b.s - a.s || (a.id < b.id ? -1 : 1)).map((x) => x.id)
  league.conferences = []
  league.divisions = []
  for (const t of [0, 1] as const) {
    const clubs = order.slice(t * TIER_SIZE, (t + 1) * TIER_SIZE).sort((a, b) => (home.get(a)! < home.get(b)! ? -1 : home.get(a)! > home.get(b)! ? 1 : a < b ? -1 : 1))
    const groups = [clubs.slice(0, TIER_SIZE / 2), clubs.slice(TIER_SIZE / 2)]
    const ids = groups.map((_, g) => `tier${t + 1}${'ab'[g]}`)
    league.conferences.push({ id: `tier${t + 1}`, name: TIER_NAMES[t], divisionIds: ids })
    groups.forEach((g, i) => {
      league.divisions.push({ id: ids[i]!, name: `${TIER_NAMES[t]}, Group ${'AB'[i]}`, teamIds: g })
      for (const id of g) Object.assign(teams.get(id)!, { conferenceId: `tier${t + 1}`, divisionId: ids[i]! })
    })
  }
  league.tiers = { history: [] }
  league.schedule = buildWeightedSchedule(
    league.teams.map((id) => ({ id, conferenceId: teams.get(id)!.conferenceId, divisionId: teams.get(id)!.divisionId })),
    league.season.year, league.gamesPerSeason !== undefined ? { gamesPerSeason: league.gamesPerSeason } : {},
  )
}

/**
 * Who changes places after a season. The bottom three of Division One go down. The top two of Division Two go up, and
 * its playoff winner with them; if he finished in the top two, third place goes up.
 */
export function tierMoves(args: { first: readonly TeamId[]; second: readonly TeamId[]; secondWinner: TeamId | null }): { up: TeamId[]; down: TeamId[] } {
  const up = args.second.slice(0, TIER_MOVES - 1)
  const last = args.secondWinner && !up.includes(args.secondWinner) ? args.secondWinner : args.second[TIER_MOVES - 1]!
  return { up: [...up, last], down: args.first.slice(-TIER_MOVES) }
}

/** Where every club plays next season: a club that goes up takes the seat of one that comes down. */
export function seatsAfter(moves: { up: readonly TeamId[]; down: readonly TeamId[] }, teams: ReadonlyMap<TeamId, Team>): Map<TeamId, Pick<Team, 'conferenceId' | 'divisionId'>> {
  const seat = (id: TeamId): Pick<Team, 'conferenceId' | 'divisionId'> => ({ conferenceId: teams.get(id)!.conferenceId, divisionId: teams.get(id)!.divisionId })
  return new Map(moves.up.flatMap((id, i) => [[id, seat(moves.down[i]!)] as const, [moves.down[i]!, seat(id)] as const]))
}

/** Money: what a Division Two club takes in and what its owner puts up, as a share of what it would be above. */
export const TIER_TWO_MONEY = { gate: 0.75, sponsors: 0.8, broadcast: 0.6, budget: 0.85 } as const
