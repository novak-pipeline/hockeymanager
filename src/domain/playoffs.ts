import type { GameId, TeamId } from './ids'

/**
 * Playoff bracket state. Lives on the Career (not League) so the regular-season
 * League shape stays untouched. Serialized verbatim into saves — keep JSON-safe
 * (no Maps, no class instances).
 *
 * Playoff games never end in a shootout: tied games play repeated sudden-death
 * overtime periods (engines accept a `rules: 'playoff'` option for this).
 */

export type SeriesStatus = 'scheduled' | 'inProgress' | 'finished'

export interface SeriesGameResult {
  gameId: GameId
  /** 1-based game number within the series. */
  gameNumber: number
  homeTeamId: TeamId
  awayTeamId: TeamId
  homeGoals: number
  awayGoals: number
  decidedBy: 'regulation' | 'overtime'
  /** Career match-day it was played on (docs/PLAYOFFS.md). Optional/additive:
   *  absent on saves from before it was recorded. */
  day?: number
  /** The game-winning goal's scorer. Optional/additive. */
  gwgScorerId?: string
  /** The period the game ended in (3 = regulation, 4 = first overtime).
   *  Optional/additive: absent on games from before it was recorded. */
  finalPeriod?: number
}

export interface PlayoffSeries {
  id: string
  /** 1-based round number. */
  round: number
  /** Higher seed holds home-ice advantage (2-2-1-1-1 pattern). */
  highSeedTeamId: TeamId
  lowSeedTeamId: TeamId
  highSeedWins: number
  lowSeedWins: number
  games: SeriesGameResult[]
  status: SeriesStatus
  winnerTeamId: TeamId | null
  /** The day each game is set for, game 1 first, to the last one that may be needed (playoffNights.ts). Optional/additive:
   *  a round under way in an older save has none, and plays all its series on the same nights. */
  gameDays?: number[]
}

export interface PlayoffRound {
  round: number
  /** Display name, e.g. "Conference Semifinals", "League Final". */
  name: string
  series: PlayoffSeries[]
}

export interface PlayoffsState {
  year: number
  /** Series length, e.g. 7 for best-of-seven. */
  bestOf: number
  rounds: PlayoffRound[]
  /** 1-based round currently in progress. */
  currentRound: number
  championTeamId: TeamId | null
  /** Promotion and relegation: two brackets that never meet. The last round holds both finals, Division One's first. */
  tiers?: true
}
