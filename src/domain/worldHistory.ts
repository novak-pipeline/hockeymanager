/**
 * The wider world's permanent memory (World Renewal): every simulated league's
 * season result (champion, runner-up, award slate), league single-season
 * records, and the international tournaments (World Juniors, Olympics, Nations
 * Cup). Lives on `League.worldHistory` so it rides the existing leagueData
 * serialization — no CareerSnapshot change. Compact by design: names are
 * denormalised so a record never needs the player map to render.
 */

export interface WorldPlayerRef {
  playerId: string
  name: string
  teamAbbr: string
  /** Display value ("112 PTS", ".931"). */
  value: string
}

export interface WorldSeasonRecord {
  year: number
  competitionId: string
  abbrev: string
  trophy: string
  championTeamId: string | null
  championName: string | null
  runnerUpName: string | null
  /** Final series score from the champion's side, e.g. "4–2". */
  finalScore: string | null
  regularSeasonWinner: string | null
  mvp?: WorldPlayerRef
  topScorer?: WorldPlayerRef
  topGoalie?: WorldPlayerRef
  rookie?: WorldPlayerRef
  playoffMvp?: WorldPlayerRef
}

export interface WorldRecordEntry {
  value: number
  playerId: string
  name: string
  teamAbbr: string
  year: number
}

/**
 * The international calendar, at its real time of year:
 *  - worldJuniors       U20, Dec 26 – Jan 5, every season
 *  - olympics           best-on-best, February, every fourth season (NHL pauses)
 *  - nationsCup         best-on-best between Olympics, February (NHL pauses)
 *  - u18Worlds          U18, late April, every season (draft-year scouting stop)
 *  - worldChampionship  senior, May, every season, from clubs out of the playoffs
 *  - u18Summer          U18 summer cup, early August (next year's draft class)
 */
export type IntlEventKind = 'worldJuniors' | 'olympics' | 'nationsCup' | 'u18Worlds' | 'worldChampionship' | 'u18Summer'

/** One named player on a national squad, frozen at selection: [playerId, name,
 *  position, age, club abbreviation]. Names/clubs are denormalised so a past
 *  squad still reads right after the player retires or moves. */
export type IntlSquadEntry = [string, string, string, number, string]

/** A player who turned down his invitation (World Championship). */
export interface IntlDecline {
  playerId: string
  name: string
  nation: string
  club: string
  reason: 'injury' | 'fatigue' | 'veteran' | 'contract' | 'personal'
}

export interface IntlPlayerLine {
  playerId: string
  name: string
  nation: string
  position: string
  gp: number
  g: number
  a: number
  /** Goalies. */
  sv?: number
  sa?: number
}

/** One played tournament game, as the record keeps it. */
export interface IntlRecordGame {
  /** 'group' | 'qual' | 'qf' | 'sf' | 'bronze' | 'final'. */
  stage: string
  home: string
  away: string
  hg: number
  ag: number
  /** Decided in overtime or in the shootout; absent = regulation. */
  by?: 'ot' | 'so'
}

export interface IntlEventRecord {
  kind: IntlEventKind
  /** Season year (the tournament falls inside this season). */
  year: number
  name: string
  gold: string | null
  silver: string | null
  bronze: string | null
  /** Final placing order, 1 first. */
  standings: string[]
  finalScore: string | null
  /** e.g. "Canada 4–3 (OT) Sweden". */
  finalLine: string | null
  mvp: IntlPlayerLine | null
  topScorer: IntlPlayerLine | null
  bestGoalie: IntlPlayerLine | null
  /** All-tournament team: G, D, D, F, F, F. */
  allStars: IntlPlayerLine[]
  /** Top-10 scorers. */
  leaders: IntlPlayerLine[]
  /** nation → player ids on its roster. */
  rosters: Array<[string, string[]]>
  /** Every player's tournament line (profiles + "your players" read these). */
  lines?: IntlPlayerLine[]
  /** The named squads with age and club at selection. Absent on older saves
   *  (the Teams view then falls back to `rosters` + the live player map). */
  squads?: Array<[string, IntlSquadEntry[]]>
  /** Every game, in playing order. Absent on tournaments saved before games were kept. */
  games?: IntlRecordGame[]
  /** Invitations turned down (World Championship). */
  declined?: IntlDecline[]
}

export interface WorldHistory {
  seasons: WorldSeasonRecord[]
  /** [competitionId, { points, goals }] single-season league records. */
  records: Array<[string, { points?: WorldRecordEntry; goals?: WorldRecordEntry }]>
  international: IntlEventRecord[]
  /** Set once the first youth intake has run (the first runs in bootstrap mode). */
  intakeStarted?: boolean
}

export function emptyWorldHistory(): WorldHistory {
  return { seasons: [], records: [], international: [] }
}
