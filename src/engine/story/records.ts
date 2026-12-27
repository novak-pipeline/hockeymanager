/**
 * League History & Records — the long memory that makes season 12 different
 * from season 2.
 *
 * All state is JSON-safe (no Maps, no class instances, no functions). The
 * RecordsState is stored as an optional additive field in CareerSnapshot
 * (same pattern as ScoutingState).
 *
 * This module is PURE: no wall-clock, no unseeded RNG. Every function takes
 * explicit args and returns results — callers (career.ts) push news seeds.
 *
 * Ruleset-aware: draft/trade-deadline existence must never be hardcoded here.
 * Season structure facts (number of games, qualification thresholds) are
 * passed as arguments.
 */
import type { ContentVariant } from './contentEngine'
import { renderTemplate } from './contentEngine'
import { pickStable, renderStable } from './prose'
import { HALL_WAIT_SEASONS, hallFromImport, type HallState, type ImportedHallMember } from './hall'
import type { StreakBook } from './recordChase'
import { seasonLabel } from '@engine/shared/seasonLabel'

/* ────────────────────────── types ────────────────────────── */

export interface RecordEntry {
  value: number
  playerId: string
  playerName: string
  teamAbbr: string
  year: number
}

export { YEAR_UNKNOWN } from './recordYears'

export interface SeasonArchive {
  year: number
  /** Team id of playoff champion, null when playoffs not run. */
  championTeamId: string | null
  /** Display name of champion, null when no champion. */
  championName: string | null
  /** The club that lost the Final, when known. */
  runnerUpName?: string
  /** Best regular-season club (Presidents' Trophy equivalent). */
  presidentsTeamName: string | null
  /** The Final as it went, champion's games first: "4–2". Seasons played in the save. Optional/additive. */
  finalScore?: string
  /** The playoffs' most valuable man. Optional/additive. */
  playoffMvp?: { playerId: string; name: string; teamAbbr: string; line?: string }
  /** How far the GM's club got ("Lost in the second round"). Optional/additive. */
  userResult?: string
  /** Promotion and relegation: who won Division Two's playoffs, who went up and who went down. Optional/additive. */
  second?: { championName: string | null; up: string[]; down: string[] }
  /** User team's final regular-season rank (1 = best); 0 for a season before the save. */
  userTeamRank: number
  leaders: {
    points: RecordEntry | null
    goals: RecordEntry | null
    wins: RecordEntry | null
  }
}

/** The award id the playoffs' most valuable man is filed under. */
export const PLAYOFF_MVP = 'Playoff MVP'

export interface AwardRecord {
  year: number
  award: string
  playerId: string
  playerName: string
  teamAbbr: string
  /** Human-readable value, e.g. "52 G" or ".931". */
  value: string
  /** World Renewal: 'world' = another league's trophy/award, 'intl' = an
   *  international medal/award. Absent = an NHL honour (the History awards tab
   *  lists only those). Optional/additive. */
  scope?: 'world' | 'intl'
  /** The Cup only: what the run did to his price, as a share (economy.ts `cupLift`). Additive. */
  lift?: number
}

export interface LegendRecord {
  playerId: string
  name: string
  retiredYear: number
  careerPoints: number
  careerGoals: number
  careerGames: number
  hallOfFame: boolean
  /** Position at retirement ('G' makes the Hall judge wins, not points). Optional/additive. */
  position?: string
  /** Goalie career wins (NHL). Optional/additive. */
  careerWins?: number
  careerShutouts?: number
  /** His best single season, for the Hall's read on peak. Optional/additive. */
  peakPoints?: number
  peakWins?: number
  /** Cups from before the save (the in-save ones are in `awards`). Optional/additive. */
  importedCups?: number
  /** A name off the imported record book, not a man the Hall can vote on: he is
   *  a member already, or still playing. Optional/additive. */
  hallIneligible?: true
}

export interface RecordsState {
  singleSeason: {
    goals: RecordEntry[]
    assists: RecordEntry[]
    points: RecordEntry[]
    wins: RecordEntry[]
    savePct: RecordEntry[]
    shutouts?: RecordEntry[]
  }
  career: {
    goals: RecordEntry[]
    assists: RecordEntry[]
    points: RecordEntry[]
    gamesPlayed: RecordEntry[]
    wins?: RecordEntry[]
    shutouts?: RecordEntry[]
  }
  /**
   * What the career boards measure. 'club' = what a man did for ONE club: an imported book knows each franchise's
   * leaders and nothing more, so nobody on it can be called the league's all-time leader. Absent = whole careers.
   */
  careerScope?: 'club'
  /** Every season row carries its start year. Absent on older saves, whose imported champions carried the spring. */
  seasonsByStart?: true
  seasons: SeasonArchive[]
  awards: AwardRecord[]
  retiredLegends: LegendRecord[]
  /**
   * Keys of "pace watch" notifications already emitted, so we fire each
   * player × record × year alert at most once.
   * Format: "<playerId>:<stat>:<year>"
   */
  emittedPaceKeys: string[]
  /** The Hall: members, classes, the waiting list of builders. Optional/additive;
   *  an old save builds it from `retiredLegends` on load (see ensureHall). */
  hall?: HallState
  /** The save's own streak book (longest point streaks, longest team winning
   *  streaks), sim era only. Optional/additive; created on the first run filed. */
  streakBook?: StreakBook
}

/** Return a fresh, empty RecordsState suitable for a new career. */
export function emptyRecords(): RecordsState {
  return {
    singleSeason: {
      goals: [],
      assists: [],
      points: [],
      wins: [],
      savePct: [],
      shutouts: [],
    },
    career: {
      goals: [],
      assists: [],
      points: [],
      gamesPlayed: [],
    },
    seasons: [],
    awards: [],
    retiredLegends: [],
    emittedPaceKeys: [],
  }
}

/* ────────────────────────── seeded pre-history ────────────────────────── */

export interface SeedTeamRef {
  id: string
  abbreviation: string
  name: string
}

export interface SeedHistoryArgs {
  teams: SeedTeamRef[]
  /** The season the career begins on; history fills the years before it. */
  currentYear: number
  /** How many past seasons to fabricate (default 15). */
  yearsBack?: number
  /** Deterministic RNG source: returns a float in [0,1). */
  rand: () => number
  /** Deterministic full-name maker (built by the caller from its name pools). */
  makeName: () => string
}

/** Deterministic integer in [lo, hi]. */
function randInt(rand: () => number, lo: number, hi: number): number {
  return lo + Math.floor(rand() * (hi - lo + 1))
}
function pick<T>(rand: () => number, arr: readonly T[]): T {
  return arr[Math.min(arr.length - 1, Math.floor(rand() * arr.length))]!
}

/**
 * Give a brand-new career a plausible PAST so the record book and banner
 * rafters aren't empty on day one — franchises with championship pedigree,
 * retired legends in the Hall of Fame, and all-time single-season / career
 * leaderboards. Pure + deterministic (seeded RNG). Fictional-but-grounded: it
 * invents names and numbers in realistic NHL bands; it never claims to be the
 * real league's actual history.
 */
export function seedRecordsHistory(args: SeedHistoryArgs): RecordsState {
  const { teams, currentYear, rand, makeName } = args
  const yearsBack = args.yearsBack ?? 15
  const state = emptyRecords()
  state.seasonsByStart = true
  if (teams.length === 0) return state

  // A few franchises carry dynasty pedigree — they win more often, like the
  // real league's cap-era heavyweights.
  const dynastyCount = Math.max(1, Math.round(teams.length * 0.18))
  const dynasties = [...teams].sort(() => rand() - 0.5).slice(0, dynastyCount)
  const championPool = [...dynasties, ...dynasties, ...teams] // dynasties weighted ~3x

  const seasonLeaderNames: Array<{ name: string; team: SeedTeamRef; year: number; pts: number; g: number }> = []

  for (let y = currentYear - yearsBack; y < currentYear; y++) {
    const champ = pick(rand, championPool)
    const pres = rand() < 0.45 ? champ : pick(rand, teams) // often the same club
    const scorerTeam = pick(rand, teams)
    const goalTeam = pick(rand, teams)
    const winTeam = pick(rand, teams)
    const pts = randInt(rand, 95, 135)
    const g = randInt(rand, 40, 66)
    const scorer = makeName()
    seasonLeaderNames.push({ name: scorer, team: scorerTeam, year: y, pts, g })
    state.seasons.push({
      year: y,
      championTeamId: champ.id,
      championName: champ.name,
      // Picked without the dice, so worlds built before this one keep their history.
      ...(teams.length > 1 ? { runnerUpName: teams[(teams.indexOf(champ) + 1 + ((y * 7) % (teams.length - 1))) % teams.length]!.name } : {}),
      presidentsTeamName: pres.name,
      userTeamRank: 0, // no user before the career began
      leaders: {
        points: { value: pts, playerId: `hist-${y}-p`, playerName: scorer, teamAbbr: scorerTeam.abbreviation, year: y },
        goals: { value: g, playerId: `hist-${y}-g`, playerName: makeName(), teamAbbr: goalTeam.abbreviation, year: y },
        wins: { value: randInt(rand, 38, 54), playerId: `hist-${y}-w`, playerName: makeName(), teamAbbr: winTeam.abbreviation, year: y },
      },
    })
    // A Hart-style MVP each year.
    state.awards.push({
      year: y, award: 'Most Valuable Player', playerId: `hist-${y}-mvp`,
      playerName: scorer, teamAbbr: scorerTeam.abbreviation, value: `${pts} PTS`,
    })
  }

  // Retired legends spread across the eras — the best make the Hall of Fame.
  const legendCount = Math.max(8, Math.round(teams.length * 1.1))
  for (let i = 0; i < legendCount; i++) {
    const name = makeName()
    const retiredYear = randInt(rand, currentYear - yearsBack - 6, currentYear - 1)
    const games = randInt(rand, 620, 1500)
    const ppg = 0.55 + rand() * 0.75 // 0.55–1.30 pts/game
    const careerPoints = Math.round(games * ppg)
    const careerGoals = Math.round(careerPoints * (0.34 + rand() * 0.12))
    state.retiredLegends.push({
      playerId: `legend-${i}`,
      name,
      retiredYear,
      careerPoints,
      careerGoals,
      careerGames: games,
      // The true greats, once they are through the wait. A recent retiree is a
      // candidate for the committee, not a member.
      hallOfFame: careerPoints >= HOF_POINTS_THRESHOLD && retiredYear + HALL_WAIT_SEASONS < currentYear,
    })
  }

  // Build all-time leaderboards from the seeded material.
  const abbrOf = (): string => pick(rand, teams).abbreviation
  const careerEntries = state.retiredLegends.map((l) => ({
    playerId: l.playerId, playerName: l.name, teamAbbr: abbrOf(), year: l.retiredYear,
  }))
  const top = <T extends { value: number }>(xs: T[], n = 8): T[] =>
    [...xs].sort((a, b) => b.value - a.value).slice(0, n)
  state.career.points = top(state.retiredLegends.map((l, i) => ({ ...careerEntries[i]!, value: l.careerPoints })))
  state.career.goals = top(state.retiredLegends.map((l, i) => ({ ...careerEntries[i]!, value: l.careerGoals })))
  state.career.assists = top(state.retiredLegends.map((l, i) => ({ ...careerEntries[i]!, value: l.careerPoints - l.careerGoals })))
  state.career.gamesPlayed = top(state.retiredLegends.map((l, i) => ({ ...careerEntries[i]!, value: l.careerGames })))
  state.singleSeason.points = top(seasonLeaderNames.map((s) => ({ value: s.pts, playerId: `ss-${s.year}-p`, playerName: s.name, teamAbbr: s.team.abbreviation, year: s.year })))
  state.singleSeason.goals = top(seasonLeaderNames.map((s) => ({ value: s.g, playerId: `ss-${s.year}-g`, playerName: s.name, teamAbbr: s.team.abbreviation, year: s.year })))
  state.singleSeason.assists = top(seasonLeaderNames.map((s) => ({ value: Math.round(s.pts - s.g), playerId: `ss-${s.year}-a`, playerName: s.name, teamAbbr: s.team.abbreviation, year: s.year })))
  state.singleSeason.wins = top(state.seasons.map((sn) => ({ ...(sn.leaders.wins ?? { value: 0, playerId: '', playerName: '', teamAbbr: '', year: sn.year }) })))
  return state
}

/* ────────────────────────── real imported history ────────────────────────── */

/** One franchise record row from the source DB (EHM club_records export). */
export interface ImportedClubRecord {
  club: string
  type: string
  year: number
  value: number
  player: string
}

/** One competition-season row (EHM club_competition_history export): who won
 *  the trophy (`champion`) and who topped the regular season (`regularChampion`). */
export interface ImportedCompetitionSeason {
  competition: string
  year: number
  champion: string
  runnerUp: string
  third: string
  regularChampion: string
}

/** Real club/league history imported from a mod DB. Optional + additive; when
 *  present it seeds the record book with actual marks instead of fabricated ones. */
export interface ImportedHistory {
  clubRecords: ImportedClubRecord[]
  competitionHistory: ImportedCompetitionSeason[]
  /** The league's real Hall, supplied by the mod. Optional; with it the Hall's
   *  roll is this list and not a points threshold. */
  hallOfFame?: ImportedHallMember[]
}

/** Which record book a raw EHM record `type` string feeds. */
const SINGLE_SEASON_RECORD_TYPES: Record<string, keyof RecordsState['singleSeason']> = {
  'Most goals in a season': 'goals',
  'Most assists in a season': 'assists',
  'Most points in a season': 'points',
  'Most wins in a season': 'wins',
  'Most shutouts in a season': 'shutouts',
}
const CAREER_RECORD_TYPES: Record<string, keyof RecordsState['career']> = {
  'Most career goals': 'goals',
  'Most career assists': 'assists',
  'Most career points': 'points',
  'Most career games': 'gamesPlayed',
  'Most career wins': 'wins',
  'Most career shutouts': 'shutouts',
}

/** True for the placeholder ids the record book gives names that were never
 *  live players (the fabricated past: `hist-<year>-p`, `ss-<year>-g`,
 *  `legend-<n>`; imported names not in the DB: `hist-<salt>-<slug>`). They have
 *  no profile: a lookup answers "unknown player", so the UI renders them as
 *  plain text instead of a link. */
export function isSyntheticPlayerId(id: string | null | undefined): boolean {
  return !id || /^(hist|ss|legend)-/.test(id)
}

/** Deterministic placeholder id for a historical name not in the live DB. The
 *  history screens render these as plain text (a profile lookup throws). */
function histId(name: string, salt: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `hist-${salt}-${slug || 'unknown'}`
}

/**
 * Seed the record book from a mod's REAL club/league history instead of a
 * fabricated past. Only the current league's own clubs contribute (so an
 * imported NHL cites NHL franchise records, not junior/minor/European marks),
 * and the champions come from whichever competition's winners overlap the
 * current clubs the most — the DB names the league differently ("National
 * Hockey League") than our meta ("NHL (EHM import)"), so we match by overlap,
 * not by name. Pure + deterministic: no RNG, no wall-clock.
 */
export function seedRecordsFromHistory(args: {
  history: ImportedHistory
  teams: SeedTeamRef[]
  currentYear: number
  /** Names on a roster today. The record book can list a man still playing. */
  activeNames?: ReadonlySet<string>
}): RecordsState {
  const { history, teams, currentYear } = args
  const state = emptyRecords()
  state.seasonsByStart = true
  state.careerScope = 'club'
  if (teams.length === 0) return state

  const clubNames = new Set(teams.map((t) => t.name))
  const abbrOf = new Map(teams.map((t) => [t.name, t.abbreviation] as const))
  const idOf = new Map(teams.map((t) => [t.name, t.id] as const))

  /* ── single-season + career leaderboards from this league's franchise records ── */
  const ssBoards: Record<string, RecordEntry[]> = {}
  const carBoards: Record<string, RecordEntry[]> = {}
  for (const r of history.clubRecords) {
    if (!clubNames.has(r.club)) continue // only our own league's clubs
    if (!Number.isFinite(r.value) || r.value <= 0 || !r.player) continue
    const ssKey = SINGLE_SEASON_RECORD_TYPES[r.type]
    const carKey = CAREER_RECORD_TYPES[r.type]
    const entry: RecordEntry = {
      value: r.value,
      playerId: histId(r.player, `${ssKey ?? carKey ?? 'x'}${r.year}`),
      playerName: r.player,
      teamAbbr: abbrOf.get(r.club) ?? '',
      year: r.year,
    }
    if (ssKey) (ssBoards[ssKey] ??= []).push(entry)
    else if (carKey) (carBoards[carKey] ??= []).push(entry)
  }
  const top = (xs: RecordEntry[]): RecordEntry[] =>
    [...xs].sort((a, b) => b.value - a.value).slice(0, TOP_N)
  for (const key of Object.keys(ssBoards)) {
    ;(state.singleSeason as Record<string, RecordEntry[]>)[key] = top(ssBoards[key]!)
  }
  for (const key of Object.keys(carBoards)) {
    ;(state.career as Record<string, RecordEntry[]>)[key] = top(carBoards[key]!)
  }

  /* ── champions + Presidents' from the best-overlapping competition ── */
  const byComp = new Map<string, ImportedCompetitionSeason[]>()
  for (const row of history.competitionHistory) {
    if (!byComp.has(row.competition)) byComp.set(row.competition, [])
    byComp.get(row.competition)!.push(row)
  }
  let bestComp: ImportedCompetitionSeason[] | null = null
  let bestOverlap = 0
  for (const rows of byComp.values()) {
    const champs = new Set(rows.map((r) => r.champion).filter(Boolean))
    let overlap = 0
    for (const c of champs) if (clubNames.has(c)) overlap++
    if (overlap > bestOverlap) { bestOverlap = overlap; bestComp = rows }
  }
  if (bestComp && bestOverlap > 0) {
    for (const row of bestComp) {
      // The source dates a title by the spring it was won in; every season here goes by the autumn it began.
      const year = row.year - 1
      if (year >= currentYear || !row.champion) continue
      state.seasons.push({
        year,
        championTeamId: (idOf.get(row.champion) as string | undefined) ?? null,
        championName: row.champion,
        ...(row.runnerUp ? { runnerUpName: row.runnerUp } : {}),
        presidentsTeamName: row.regularChampion || null,
        userTeamRank: 0, // no user before the career began
        leaders: { points: null, goals: null, wins: null }, // per-year leaders aren't in the export
      })
    }
    state.seasons.sort((a, b) => a.year - b.year)
  }

  /* ── retired legends from the real career-points board (populates the HoF) ── */
  const careerGoalsByName = new Map(state.career.goals.map((e) => [e.playerName, e.value] as const))
  const careerGamesByName = new Map(state.career.gamesPlayed.map((e) => [e.playerName, e.value] as const))
  const realHall = history.hallOfFame && history.hallOfFame.length > 0 ? history.hallOfFame : null
  const hallNames = new Set(realHall?.map((m) => m.name))
  for (const e of state.career.points) {
    if (e.value < LEGEND_POINTS_THRESHOLD) continue
    if (args.activeNames?.has(e.playerName)) continue // still playing: not retired, not a legend yet
    state.retiredLegends.push({
      playerId: histId(e.playerName, 'legend'),
      name: e.playerName,
      retiredYear: e.year,
      careerPoints: e.value,
      careerGoals: careerGoalsByName.get(e.playerName) ?? Math.round(e.value * 0.4),
      careerGames: careerGamesByName.get(e.playerName) ?? 0,
      hallOfFame: realHall ? hallNames.has(e.playerName) : e.value >= HOF_POINTS_THRESHOLD,
      // The real list decides these men: the committee never votes on them.
      ...(realHall ? { hallIneligible: true as const } : {}),
    })
  }
  if (realHall) state.hall = hallFromImport(realHall)

  return state
}

/* ────────────────────────── news seed ────────────────────────── */

/** Minimal shape returned to the career layer; career.ts stamps the real id/day/year. */
export interface NewsSeed {
  category: 'award' | 'league' | 'milestone'
  headline: string
  body: string
  playerId?: string
  teamId?: string
}

/* ────────────────────────── season line (one player's season totals) ────────────────────────── */

export interface SeasonLine {
  playerId: string
  name: string
  teamAbbr: string
  /** 'C' | 'W' | 'D' | 'G' */
  position: string
  goals: number
  assists: number
  points: number
  gamesPlayed: number
  /** Goalie wins; 0 for skaters. */
  goalieWins: number
  /** Goalie save percentage; 0 for skaters. */
  savePct: number
  /** Total shots faced; used for savePct qualification. */
  shotsAgainst: number
  /** Goalie shutouts this season; 0 for skaters (optional — old callers omit). */
  shutouts?: number
  /** Played in Division Two (promotion and relegation): it counts for his career, never for a season record. */
  second?: boolean
}

/* ────────────────────────── internal helpers ────────────────────────── */

const TOP_N = 10
const SAVE_PCT_MIN_SHOTS = 600
/** Bar to be remembered as a retired legend (appears on the Legends screen). */
const LEGEND_POINTS_THRESHOLD = 400
/** A seeded past only: the points bar for the fabricated pre-save Hall. A live
 *  career is judged by the committee (see hall.ts), never by this. */
const HOF_POINTS_THRESHOLD = 900
/** Goaltenders are judged on wins: ~200 NHL wins is a long, notable career. */
const GOALIE_LEGEND_WINS = 200
const GOALIE_LEGEND_GAMES = 450
/** Defencemen score less: a notable career is ~300 points. */
const DEFENCE_LEGEND_POINTS = 300

function insertSorted(
  board: RecordEntry[],
  entry: RecordEntry,
  ascending = false,
): RecordEntry[] {
  const updated = [...board, entry]
  updated.sort((a, b) => (ascending ? a.value - b.value : b.value - a.value))
  return updated.slice(0, TOP_N)
}

/**
 * A board must already hold this many marks before anything on it can be
 * "broken". A young league's boards start EMPTY: without this the very first
 * season's leader in every category is announced as an all-time record holder,
 * and the next three seasons keep "breaking" a book that was never written.
 */
export const RECORD_BOOK_MIN_ENTRIES = 3

function recordLabel(stat: string): string {
  switch (stat) {
    case 'goals': return 'goal'
    case 'assists': return 'assist'
    case 'points': return 'point'
    case 'wins': return 'win'
    case 'savePct': return 'save-percentage'
    case 'shutouts': return 'shutout'
    default: return stat
  }
}

/**
 * Format a stat value for display in a news headline.
 * savePct is stored as a 0-1 float; others are integers.
 */
function fmtValue(stat: string, value: number): string {
  if (stat === 'savePct') return value.toFixed(3).replace(/^0/, '')
  return String(value)
}

function recordBreakHeadline(entry: RecordEntry, stat: string): string {
  const label = recordLabel(stat)
  const fv = fmtValue(stat, entry.value)
  // Season end: the chase was told as it happened; this is the final number on the book.
  return `${entry.playerName} finishes with ${fv} ${label}s, an all-time league record`
}

function recordBreakBody(
  entry: RecordEntry,
  stat: string,
  displaced: RecordEntry | null,
): string {
  const fv = fmtValue(stat, entry.value)
  const label = recordLabel(stat)
  let body = `${entry.playerName} (${entry.teamAbbr}) finished the ${seasonLabel(entry.year)} season with ${fv} ${label}s, the most in a single season in league history.`
  if (displaced) {
    const dv = fmtValue(stat, displaced.value)
    body += ` The old mark was ${dv}, set by ${displaced.playerName} (${displaced.teamAbbr}) in ${seasonLabel(displaced.year)}.`
  }
  return body
}

/* Accumulate career totals across all archived seasons for a given player. */
function buildCareerEntry(
  playerId: string,
  name: string,
  teamAbbr: string,
  year: number,
  careerGoals: number,
  careerAssists: number,
  careerPoints: number,
  careerGames: number,
): {
  goals: RecordEntry
  assists: RecordEntry
  points: RecordEntry
  gamesPlayed: RecordEntry
} {
  return {
    goals: { value: careerGoals, playerId, playerName: name, teamAbbr, year },
    assists: { value: careerAssists, playerId, playerName: name, teamAbbr, year },
    points: { value: careerPoints, playerId, playerName: name, teamAbbr, year },
    gamesPlayed: { value: careerGames, playerId, playerName: name, teamAbbr, year },
  }
}

/** Rebuild career boards from scratch by re-folding all season archives. */
function rebuildCareerBoardsFromLines(
  existingCareer: RecordsState['career'],
  newPlayerId: string,
  newName: string,
  newTeamAbbr: string,
  newYear: number,
  deltaGoals: number,
  deltaAssists: number,
  deltaGames: number,
): RecordsState['career'] {
  // Find this player's existing entry on any board (take from points board as canonical)
  const existing = existingCareer.points.find((e) => e.playerId === newPlayerId)
  const prevGoals = existingCareer.goals.find((e) => e.playerId === newPlayerId)?.value ?? 0
  const prevAssists = existingCareer.assists.find((e) => e.playerId === newPlayerId)?.value ?? 0
  const prevGames = existingCareer.gamesPlayed.find((e) => e.playerId === newPlayerId)?.value ?? 0

  // Accumulate
  const totalGoals = prevGoals + deltaGoals
  const totalAssists = prevAssists + deltaAssists
  const totalPoints = totalGoals + totalAssists
  const totalGames = prevGames + deltaGames

  // Use existing year if player was already on a board, else new year
  const entryYear = existing ? existing.year : newYear

  const entries = buildCareerEntry(
    newPlayerId,
    newName,
    newTeamAbbr,
    entryYear,
    totalGoals,
    totalAssists,
    totalPoints,
    totalGames,
  )

  // Remove old entries for this player, insert updated
  const removePlayer = (board: RecordEntry[]) =>
    board.filter((e) => e.playerId !== newPlayerId)

  const career: RecordsState['career'] = {
    goals: insertSorted(removePlayer(existingCareer.goals), entries.goals),
    assists: insertSorted(removePlayer(existingCareer.assists), entries.assists),
    points: insertSorted(removePlayer(existingCareer.points), entries.points),
    gamesPlayed: insertSorted(removePlayer(existingCareer.gamesPlayed), entries.gamesPlayed),
  }

  return career
}

/* ────────────────────────── archiveSeason ────────────────────────── */

export interface ArchiveSeasonArgs {
  state: RecordsState
  year: number
  champion: { teamId: string; name: string } | null
  presidentsName: string | null
  userRank: number
  seasonLines: SeasonLine[]
  awards: Array<{ award: string; playerId: string; name: string; teamAbbr: string; value: string }>
  /** How the spring went, when the caller knows. */
  spring?: SpringFacts
  /** Two divisions: what happened in the second one. */
  second?: SeasonArchive['second']
  /** His career marks from the whole record (story/careerRecord.ts). Without it the boards add this season to
   *  what they hold, which is right only for a man whose career began in the save. */
  careerMarks?: (playerId: string) => CareerMarks | null
}

/** The parts of a finished spring the archive keeps. */
export type SpringFacts = Pick<SeasonArchive, 'runnerUpName' | 'finalScore' | 'playoffMvp' | 'userResult'>

export type CareerBoardKey = 'goals' | 'assists' | 'points' | 'gamesPlayed' | 'wins' | 'shutouts'
export type CareerMarks = Partial<Record<CareerBoardKey, { value: number; teamAbbr: string; year: number }>>

/** A save from before the career boards for goaltenders: open them with the clubs' own books, which it did keep. */
export function openGoalieBoards(state: RecordsState, books: readonly ImportedClubRecord[], abbrOf: ReadonlyMap<string, string>): void {
  for (const [type, key] of [['Most career wins', 'wins'], ['Most career shutouts', 'shutouts']] as const) {
    if (state.career[key]?.length) continue
    const board = books.filter((r) => r.type === type && r.value > 0 && r.player && abbrOf.has(r.club))
      .map((r) => ({ value: r.value, playerId: histId(r.player, `${key}${r.year}`), playerName: r.player, teamAbbr: abbrOf.get(r.club)!, year: r.year }))
      .sort((a, b) => b.value - a.value)
    if (board.length > 0) state.career[key] = board
  }
}

/**
 * Put the men the save knows on the career boards with what they have really done, in place of whatever the board
 * held for them. A name the book already had (an imported mark for a man who is still playing) becomes that man; the
 * book's number stays when it is the higher one, because the book can know a season the save does not.
 */
export function putCareerMarks(state: RecordsState, men: Iterable<{ playerId: string; name: string; marks: CareerMarks }>): void {
  const keys: CareerBoardKey[] = ['goals', 'assists', 'points', 'gamesPlayed', 'wins', 'shutouts']
  const known = [...men]
  const byName = new Map(known.map((m) => [m.name, m] as const))
  const ids = new Set(known.map((m) => m.playerId))
  for (const key of keys) {
    const old = state.career[key] ?? []
    const bookValue = new Map<string, RecordEntry>()
    const rest: RecordEntry[] = []
    for (const e of old) {
      const live = isSyntheticPlayerId(e.playerId) ? byName.get(e.playerName) : undefined
      if (live) { if (e.value > (bookValue.get(live.playerId)?.value ?? 0)) bookValue.set(live.playerId, e) }
      else if (!ids.has(e.playerId)) rest.push(e)
    }
    const mine: RecordEntry[] = []
    for (const m of known) {
      const now = m.marks[key]
      const book = bookValue.get(m.playerId)
      if (book && book.value > (now?.value ?? 0)) mine.push({ ...book, playerId: m.playerId })
      else if (now && now.value > 0) mine.push({ value: now.value, playerId: m.playerId, playerName: m.name, teamAbbr: now.teamAbbr, year: now.year })
    }
    const board = [...rest, ...mine].sort((a, b) => b.value - a.value || (a.playerId < b.playerId ? -1 : 1)).slice(0, TOP_N)
    if (board.length > 0 || state.career[key] !== undefined) state.career[key] = board
  }
}

/** An older save's imported champions carry the spring of the title. Give them their season, once. */
export function seasonsToStartYears(state: RecordsState): void {
  if (state.seasonsByStart) return
  // The fabricated past has scoring leaders and was dated by its autumn all along; the imported one has none.
  for (const s of state.seasons) if (s.userTeamRank === 0 && !s.leaders.points && !s.leaders.goals && !s.leaders.wins) s.year -= 1
  state.seasonsByStart = true
}

export interface ArchiveSeasonResult {
  newsSeeds: NewsSeed[]
}

/**
 * Fold a completed season into the records state.
 *
 * - Updates single-season top-10 boards (goals, assists, points, wins, savePct, shutouts).
 * - Emits news when a top-3 single-season record falls.
 * - Accumulates career boards.
 * - Appends a SeasonArchive and the season's AwardRecords.
 */
export function archiveSeason(args: ArchiveSeasonArgs): ArchiveSeasonResult {
  const { state, year, champion, presidentsName, userRank, seasonLines, awards } = args
  const newsSeeds: NewsSeed[] = []

  /* ── single-season boards ──
   *
   * A record is judged against the book AS IT STOOD when the season began, and
   * only the season's BEST in a category may claim it. Folding this year's
   * lines in one at a time made the league's fourth-best goalie "break" the
   * mark the third-best had set moments earlier in the same loop — which is how
   * a brand-new league announced four all-time records in its first season. */

  type StatKey = 'goals' | 'assists' | 'points' | 'wins' | 'savePct' | 'shutouts'
  const STAT_KEYS: StatKey[] = ['goals', 'assists', 'points', 'wins', 'savePct', 'shutouts']

  const bookAtSeasonStart: Partial<Record<StatKey, RecordEntry[]>> = {}
  for (const key of STAT_KEYS) bookAtSeasonStart[key] = [...(state.singleSeason[key] ?? [])]
  const seasonBest = new Map<StatKey, RecordEntry>()

  for (const line of seasonLines) {
    const isGoalie = line.position === 'G'

    const safeStats: Array<{ key: StatKey; value: number }> = isGoalie
      ? [
          { key: 'wins', value: line.goalieWins },
          { key: 'shutouts', value: line.shutouts ?? 0 },
          ...(line.shotsAgainst >= SAVE_PCT_MIN_SHOTS
            ? [{ key: 'savePct' as StatKey, value: line.savePct }]
            : []),
        ]
      : [
          { key: 'goals', value: line.goals },
          { key: 'assists', value: line.assists },
          { key: 'points', value: line.points },
        ]

    const entry: RecordEntry = {
      value: 0, // filled per stat
      playerId: line.playerId,
      playerName: line.name,
      teamAbbr: line.teamAbbr,
      year,
    }

    for (const { key, value } of line.second ? [] : safeStats) {
      if (value <= 0 && key !== 'savePct') continue

      // Default for the optional shutouts board (absent on pre-shutouts saves).
      const board = state.singleSeason[key] ?? []
      const e: RecordEntry = { ...entry, value }
      state.singleSeason[key] = insertSorted(board, e)

      const best = seasonBest.get(key)
      if (!best || value > best.value) seasonBest.set(key, e)
    }

    /* ── career boards ── */
    if (!isGoalie && !args.careerMarks) {
      state.career = rebuildCareerBoardsFromLines(
        state.career,
        line.playerId,
        line.name,
        line.teamAbbr,
        year,
        line.goals,
        line.assists,
        line.gamesPlayed,
      )
    }
  }

  if (args.careerMarks) {
    const marks = args.careerMarks
    putCareerMarks(state, seasonLines.flatMap((l) => {
      const m = marks(l.playerId)
      return m ? [{ playerId: l.playerId, name: l.name, marks: m }] : []
    }))
  }

  /* ── did the season's best actually take a record off the book? ── */
  for (const key of STAT_KEYS) {
    const best = seasonBest.get(key)
    const prior = bookAtSeasonStart[key] ?? []
    if (!best || prior.length < RECORD_BOOK_MIN_ENTRIES) continue
    if (best.value <= prior[0]!.value) continue
    if (key === 'savePct') {
      // No imported book carries save percentage: its board is the save's own
      // seasons, so it is the best since the save began, never "all-time".
      const since = seasonLabel(state.seasons.find((sn) => sn.userTeamRank > 0)?.year ?? year)
      const prev = prior[0]!
      const fv = fmtValue(key, best.value)
      newsSeeds.push({
        category: 'milestone',
        headline: `${best.playerName} posts the best save percentage since ${since}: ${fv}`,
        body: `${best.playerName} (${best.teamAbbr}) finished the ${seasonLabel(year)} season at ${fv}, ` +
          `ahead of ${prev.playerName}'s ${fmtValue(key, prev.value)} (${prev.teamAbbr}, ${seasonLabel(prev.year)}) for the best in the league since ${since}.`,
        playerId: best.playerId,
      })
      continue
    }
    newsSeeds.push({
      category: 'milestone',
      headline: recordBreakHeadline(best, key),
      body: recordBreakBody(best, key, prior[0] ?? null),
      playerId: best.playerId,
    })
  }

  /* ── season leaders snapshot (for archive header) ── */
  const pointsLeader = seasonLines
    .filter((l) => l.position !== 'G' && !l.second)
    .sort((a, b) => b.points - a.points)[0]

  const goalsLeader = seasonLines
    .filter((l) => l.position !== 'G' && !l.second)
    .sort((a, b) => b.goals - a.goals)[0]

  const winsLeader = seasonLines
    .filter((l) => l.position === 'G' && !l.second)
    .sort((a, b) => b.goalieWins - a.goalieWins)[0]

  const toEntry = (l: SeasonLine | undefined, value: number): RecordEntry | null =>
    l
      ? { value, playerId: l.playerId, playerName: l.name, teamAbbr: l.teamAbbr, year }
      : null

  const archive: SeasonArchive = {
    year,
    championTeamId: champion?.teamId ?? null,
    championName: champion?.name ?? null,
    ...(args.spring ?? {}),
    ...(args.second ? { second: args.second } : {}),
    presidentsTeamName: presidentsName,
    userTeamRank: userRank,
    leaders: {
      points: toEntry(pointsLeader, pointsLeader?.points ?? 0),
      goals: toEntry(goalsLeader, goalsLeader?.goals ?? 0),
      wins: toEntry(winsLeader, winsLeader?.goalieWins ?? 0),
    },
  }
  state.seasons.push(archive)
  const mvp = args.spring?.playoffMvp
  if (mvp) state.awards.push({ year, award: PLAYOFF_MVP, playerId: mvp.playerId, playerName: mvp.name, teamAbbr: mvp.teamAbbr, value: mvp.line ?? '' })

  /* ── awards ── */
  for (const a of awards) {
    state.awards.push({
      year,
      award: a.award,
      playerId: a.playerId,
      playerName: a.name,
      teamAbbr: a.teamAbbr,
      value: a.value,
    })
  }

  return { newsSeeds }
}

/* ────────────────────────── recordWatch ────────────────────────── */

export interface RecordWatchArgs {
  state: RecordsState
  /** Current (partial) season stats for all players. */
  seasonLines: SeasonLine[]
  year: number
  /** Number of games the team has played so far (used for pace calculation). */
  teamGamesPlayed: number
  /** Total regular-season games in a full season (ruleset-aware). */
  totalSeasonGames: number
}

export interface RecordWatchResult {
  newsSeeds: NewsSeed[]
}

/**
 * How much of the schedule must be gone before a pace means anything.
 * Extrapolating from game 30 turns a hot October into a "record chase" for a
 * dozen goalies a year (measured: 22 per season), and a chase that happens
 * every year is not a chase.
 */
export const PACE_WATCH_SEASON_FRACTION = 2 / 3

/**
 * Late-season pace detection: once two thirds of the schedule is gone, check
 * whether any player is on pace to beat the all-time single-season record.
 * Emits the news seed at most once per player × stat × year combination.
 */
export function recordWatch(args: RecordWatchArgs): RecordWatchResult {
  const { state, seasonLines, year, teamGamesPlayed, totalSeasonGames } = args
  const newsSeeds: NewsSeed[] = []

  if (totalSeasonGames <= 0) return { newsSeeds }
  if (teamGamesPlayed < PACE_WATCH_SEASON_FRACTION * totalSeasonGames) return { newsSeeds }

  const pace = (current: number) => (current / teamGamesPlayed) * totalSeasonGames

  type StatKey = 'goals' | 'assists' | 'points' | 'wins' | 'savePct' | 'shutouts'

  const statExtractors: Array<{
    key: StatKey
    extract: (l: SeasonLine) => number | null
    filter: (l: SeasonLine) => boolean
  }> = [
    {
      key: 'goals',
      extract: (l) => l.goals,
      filter: (l) => l.position !== 'G',
    },
    {
      key: 'assists',
      extract: (l) => l.assists,
      filter: (l) => l.position !== 'G',
    },
    {
      key: 'points',
      extract: (l) => l.points,
      filter: (l) => l.position !== 'G',
    },
    {
      key: 'wins',
      extract: (l) => l.goalieWins,
      filter: (l) => l.position === 'G',
    },
    {
      key: 'shutouts',
      extract: (l) => l.shutouts ?? 0,
      filter: (l) => l.position === 'G',
    },
    {
      key: 'savePct',
      extract: (l) =>
        l.shotsAgainst >= (SAVE_PCT_MIN_SHOTS * teamGamesPlayed) / totalSeasonGames
          ? l.savePct
          : null,
      filter: (l) => l.position === 'G',
    },
  ]

  // Record-watch is RARE by design. Two rules keep it from flooding a league full
  // of scorers (the "5 million on-pace messages" bug): (1) only a genuine run at
  // the ALL-TIME #1 mark, clearly ahead of it (>3%), not merely top-3; (2) at most
  // ONE alert emitted per call — the most emphatic run — so other chasers surface
  // on later ticks instead of all at once. Per (player,stat,year) dedup still holds.
  type Cand = { seed: NewsSeed; emitKey: string; margin: number }
  const cands: Cand[] = []
  for (const { key, extract, filter } of statExtractors) {
    const board = state.singleSeason[key] ?? []
    // An empty or half-written board has no record to chase — a young league
    // would otherwise put every leader "on pace" against a mark nobody set.
    if (board.length < RECORD_BOOK_MIN_ENTRIES) continue
    const record = board[0]! // the all-time single-season mark to break

    for (const line of seasonLines) {
      if (!filter(line)) continue
      const current = extract(line)
      if (current === null) continue

      // savePct is a RATE, not a counting stat — its season-end projection is just
      // the current rate, NOT games-extrapolated (pace() would absurdly scale .900
      // to >1.0 and hand it a bogus record chase).
      const projected = key === 'savePct' ? current : pace(current)
      if (projected <= record.value * 1.03) continue // clearly on pace to BREAK it

      const emitKey = `${line.playerId}:${key}:${year}`
      if (state.emittedPaceKeys.includes(emitKey)) continue

      const fv = key === 'savePct' ? projected.toFixed(3).replace(/^0/, '') : Math.round(projected).toString()
      const label = recordLabel(key)
      cands.push({
        emitKey,
        margin: record.value > 0 ? projected / record.value : projected,
        seed: {
          category: 'milestone',
          headline: `${line.name} on pace to break the all-time ${label} record`,
          body:
            `${line.name} (${line.teamAbbr}) is tracking toward ${fv} ${label}s this season, ` +
            `which would break the single-season record of ${fmtValue(key, record.value)} ` +
            `set by ${record.playerName} in ${record.year}.`,
          playerId: line.playerId,
        },
      })
    }
  }

  cands.sort((a, b) => b.margin - a.margin)
  const best = cands[0]
  if (best) {
    state.emittedPaceKeys.push(best.emitKey)
    newsSeeds.push(best.seed)
  }

  return { newsSeeds }
}

/* ────────────────────────── registerRetirements ────────────────────────── */

export interface RetirementEntry {
  playerId: string
  name: string
  careerGoals: number
  careerAssists: number
  careerPoints: number
  careerGames: number
  /** Optional: position + goalie line, so a goaltender can be a legend (and a
   *  Hall of Famer) on wins rather than the points he never scores. */
  position?: string
  careerWins?: number
  careerShutouts?: number
  /** Optional: his peak and his pre-save Cups, for the Hall's read. */
  peakPoints?: number
  peakWins?: number
  importedCups?: number
}

/** A retired skater's career in numbers. Slots: {name} {gp} {g} {a} {pts} */
const RETIREMENT_LINE_POOL: ContentVariant[] = [
  { id: 'retl.a', text: `{name} has hung up the skates after {gp} games, {g} goals, {a} assists and {pts} points.` },
  { id: 'retl.b', text: `It adds up to {gp} games and {pts} points: {g} goals, {a} assists.` },
  { id: 'retl.c', text: `{name} played {gp} games. He scored {g} times and set up {a} more.` },
  { id: 'retl.d', text: `He leaves with {g} goals and {a} assists over {gp} games.` },
  { id: 'retl.e', text: `{pts} points is where {name} stops, {g} of them goals. It took him {gp} games.` },
  { id: 'retl.f', text: `The last line on {name}: {gp} games, {g} goals, {a} assists.` },
]

/** Retirement headlines by the size of the career. {name} {gp} {goals} {pts} */
const RETIREMENT_POOL: ContentVariant[] = [
  { id: 'ret.leg.a', conditions: { tier: 'legend' }, text: `{name} retires after a legendary career` },
  { id: 'ret.leg.b', conditions: { tier: 'legend' }, text: `End of an era: {name} retires` },
  { id: 'ret.leg.c', conditions: { tier: 'legend' }, text: `{name} calls it a career: {goals} goals, {pts} points` },
  { id: 'ret.leg.d', conditions: { tier: 'legend' }, text: `{name} hangs up his skates after {gp} games` },
  { id: 'ret.leg.e', conditions: { tier: 'legend' }, text: `One of the greats: {name} announces his retirement` },
  { id: 'ret.gr.a', conditions: { tier: 'great' }, text: `{name} retires after {gp} big-league games` },
  { id: 'ret.gr.b', conditions: { tier: 'great' }, text: `{name} announces his retirement` },
  { id: 'ret.gr.c', conditions: { tier: 'great' }, text: `{name} calls it a career` },
  { id: 'ret.gr.d', conditions: { tier: 'great' }, text: `{name} steps away after {pts} career points` },
  { id: 'ret.gr.e', conditions: { tier: 'great' }, text: `A fine career ends: {name} retires` },
]

/** What is known of a retiring man. A field left out is unknown, and the story stays silent on it. */
export interface RetirementStoryFacts {
  playerId: string
  name: string
  age: number
  goalie: boolean
  seasons: number
  games: number
  goals: number
  assists: number
  wins: number
  shutouts: number
  cups: number
  draft?: { year: number; club: string; overall?: number; round?: number }
  /** Clubs and trades, only when his whole career was played in this save. */
  clubs?: string[]
  trades?: number
  awards: string[]
}

const RETIREMENT_STORY_HEAD: ContentVariant[] = [
  { id: 'rs.h.big.a', conditions: { big: true }, text: `End of an era: {name} retires` },
  { id: 'rs.h.big.b', conditions: { big: true }, text: `{name} retires after {gp} games` },
  { id: 'rs.h.big.c', conditions: { big: true }, text: `{name} calls it a career at {age}` },
  { id: 'rs.h.a', conditions: { big: false }, text: `{name} retires at {age}` },
  { id: 'rs.h.b', conditions: { big: false }, text: `{name} is done after {seasons} seasons` },
  { id: 'rs.h.c', conditions: { big: false }, text: `{name} hangs them up after {gp} games` },
]
const RETIREMENT_STORY_LEAD: ContentVariant[] = [
  { id: 'rs.l.a', text: `{name} retires at {age} after {seasons} seasons: {line}.` },
  { id: 'rs.l.b', text: `{seasons} seasons, and that is it for {name} at {age}. He leaves with {line}.` },
  { id: 'rs.l.c', text: `At {age}, {name} is finished playing. The totals: {line} in {seasons} seasons.` },
  { id: 'rs.l.d', text: `{name} won't be back next fall. He is {age}, with {line} over {seasons} seasons.` },
]

/** The send-off for a long or notable career: only what the record holds. */
export function retirementStory(f: RetirementStoryFacts): { headline: string; body: string } {
  const n = (x: number, one: string): string => `${x.toLocaleString('en-US')} ${one}${x === 1 ? '' : 's'}`
  const line = f.goalie
    ? `${n(f.games, 'game')}, ${n(f.wins, 'win')} and ${n(f.shutouts, 'shutout')}`
    : `${n(f.games, 'game')}, ${n(f.goals, 'goal')} and ${n(f.goals + f.assists, 'point')}`
  const slots = { name: f.name, age: String(f.age), seasons: String(f.seasons), gp: f.games.toLocaleString('en-US'), line }
  const d = f.draft
  const body = [
    renderStable(RETIREMENT_STORY_LEAD, {}, `rs.lead|${f.playerId}`, slots),
    d ? `${d.club} drafted him in ${d.year}${d.overall ? `, ${d.overall}${ordinalTail(d.overall)} overall` : d.round ? ` in round ${d.round}` : ''}.` : '',
    f.clubs && f.clubs.length > 1 ? `He played for ${f.clubs.length} clubs: ${f.clubs.join(', ')}.` : '',
    f.trades ? `He was traded ${f.trades === 1 ? 'once' : f.trades === 2 ? 'twice' : `${f.trades} times`}.` : '',
    f.cups > 0 ? `He won ${f.cups === 1 ? 'one championship' : `${f.cups} championships`}.` : '',
    f.awards.length > 0 ? `Career honours: ${f.awards.join(', ')}.` : '',
  ].filter(Boolean).join(' ')
  return { headline: renderStable(RETIREMENT_STORY_HEAD, { big: f.games >= 1000 || f.goals >= 400 }, `rs.head|${f.playerId}`, slots), body }
}

function ordinalTail(n: number): string {
  if (n % 100 >= 11 && n % 100 <= 13) return 'th'
  return ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'
}

export interface RegisterRetirementsArgs {
  state: RecordsState
  retirees: RetirementEntry[]
  year: number
}

export interface RegisterRetirementsResult {
  newsSeeds: NewsSeed[]
}

/**
 * Called at end of offseason with the list of retiring players.
 * Adds to retiredLegends when the player meets the threshold (careerPoints
 * > LEGEND_POINTS_THRESHOLD or is on the career top-10 boards). Emits a
 * retirement news seed for every legend.
 */
export function registerRetirements(args: RegisterRetirementsArgs): RegisterRetirementsResult {
  const { state, retirees, year } = args
  const newsSeeds: NewsSeed[] = []

  for (const r of retirees) {
    // Qualify as a legend: either exceeds career-points threshold OR appears
    // on any of the top-10 career boards.
    const onBoard =
      state.career.points.some((e) => e.playerId === r.playerId) ||
      state.career.goals.some((e) => e.playerId === r.playerId) ||
      state.career.assists.some((e) => e.playerId === r.playerId) ||
      state.career.gamesPlayed.some((e) => e.playerId === r.playerId)

    const isGoalie = r.position === 'G'
    const isLegend = isGoalie
      ? (r.careerWins ?? 0) >= GOALIE_LEGEND_WINS || r.careerGames >= GOALIE_LEGEND_GAMES
      : r.careerPoints > (r.position === 'D' ? DEFENCE_LEGEND_POINTS : LEGEND_POINTS_THRESHOLD) || onBoard
    if (!isLegend) continue

    // Avoid duplicate entries (player might retire twice via data oddity)
    if (state.retiredLegends.some((l) => l.playerId === r.playerId)) continue

    const legend: LegendRecord = {
      playerId: r.playerId,
      name: r.name,
      retiredYear: year,
      careerPoints: r.careerPoints,
      careerGoals: r.careerGoals,
      careerGames: r.careerGames,
      hallOfFame: false,
      ...(r.position !== undefined ? { position: r.position } : {}),
      ...(isGoalie ? { careerWins: r.careerWins ?? 0, careerShutouts: r.careerShutouts ?? 0 } : {}),
      ...(r.peakPoints !== undefined ? { peakPoints: r.peakPoints } : {}),
      ...(r.peakWins !== undefined ? { peakWins: r.peakWins } : {}),
      ...(r.importedCups ? { importedCups: r.importedCups } : {}),
    }
    state.retiredLegends.push(legend)

    const awardsForPlayer = state.awards.filter((a) => a.playerId === r.playerId)
    const awardSummary =
      awardsForPlayer.length > 0
        ? ` Career honours: ${awardsForPlayer.map((a) => a.award).join(', ')}.`
        : ''

    // "Legendary" is a word with a bar. Torey Krug (483 points) and Alex
    // Ovechkin (920 goals) were both announced as retiring "after a legendary
    // career". Now the register follows the record: a true legend gets his own
    // story in that language, a great career gets its own story in plainer
    // words, and a long, good one is named in the league's retirement round-up
    // (the career layer groups every retiree not announced here).
    const tier =
      r.careerPoints >= 1000 || r.careerGoals >= 500 ? 'legend'
        : r.careerPoints >= 700 || r.careerGames >= 1100 ? 'great'
          : 'good'
    // A place on the all-time boards, or a major award, is a story whatever the totals.
    if (tier === 'good' && !onBoard && awardsForPlayer.length === 0) continue
    const slots = {
      name: r.name,
      gp: r.careerGames.toLocaleString(),
      goals: r.careerGoals.toLocaleString(),
      pts: r.careerPoints.toLocaleString(),
    }
    const v = pickStable(RETIREMENT_POOL, { tier: tier === 'good' ? 'great' : tier }, `retire|${r.playerId}`)
    newsSeeds.push({
      category: 'league',
      headline: v ? renderTemplate(v.text, slots) : `${r.name} retires`,
      body:
        isGoalie
          ? `${r.name} has hung up the pads after ${r.careerGames} games, ${r.careerWins ?? 0} wins and ${r.careerShutouts ?? 0} shutouts.${awardSummary}`
          : `${renderStable(RETIREMENT_LINE_POOL, {}, `retline|${r.playerId}`, {
            name: r.name, gp: r.careerGames.toLocaleString('en-US'), g: r.careerGoals.toLocaleString('en-US'),
            a: r.careerAssists.toLocaleString('en-US'), pts: r.careerPoints.toLocaleString('en-US'),
          })}${awardSummary}`,
      playerId: r.playerId,
    })
  }

  return { newsSeeds }
}
