import type { GameId, LeagueId, PlayerId, TeamId } from './ids'
import type { WorldHistory } from './worldHistory'
import type { EraWish } from './classicEra'

export interface Division {
  id: string
  name: string
  teamIds: TeamId[]
}

export interface Conference {
  id: string
  name: string
  divisionIds: string[]
}

export interface ScheduledGame {
  id: GameId
  season: number
  day: number
  homeTeamId: TeamId
  awayTeamId: TeamId
  /** Set once played; null while pending. */
  result: GameResult | null
  /** Played outside (engine/league/outdoorGames.ts). Optional/additive. */
  outdoor?: { kind: 'newYear' | 'february'; venue: 'ballpark' | 'stadium'; tempC: number; sky: 'clear' | 'cloud' | 'snow' }
}

export interface GameResult {
  homeGoals: number
  awayGoals: number
  decidedBy: 'regulation' | 'overtime' | 'shootout'
}

export interface Standing {
  teamId: TeamId
  gamesPlayed: number
  wins: number
  losses: number
  overtimeLosses: number
  /** Regulation + overtime wins (ROW) — wins NOT decided by a shootout. The real
   *  NHL's first meaningful tiebreaker after points. */
  regulationOtWins: number
  points: number
  goalsFor: number
  goalsAgainst: number
}

export interface DraftProspect {
  playerId: PlayerId
  /** Pre-draft scouting consensus, 1 = best available. */
  rank: number
}

export interface DraftClass {
  year: number
  prospects: DraftProspect[]
}

export interface SeasonState {
  year: number
  standings: Standing[]
  /** Free-text league news feed; structured events come later. */
  news: string[]
}

/**
 * Sim/UI fidelity for a competition in the wider world, EHM/FBM-style:
 *  - 'active'    — the league you manage in (the NHL): full match fidelity.
 *  - 'simulated' — quick-sim with standings + per-player counting stats and
 *                  active roster/FA AI (feeders & majors: AHL, CHL, NCAA, Euro).
 *  - 'background'— navigable rosters + light results, minimal sim (obscure tiers).
 * All tiers still track enough per-player production to feed development.
 */
export type CompetitionTier = 'active' | 'simulated' | 'background'

/**
 * A league in the wider hockey world beyond the managed NHL — its feeders (AHL/
 * ECHL/CHL/USHL/NCAA) and the international leagues (KHL/SHL/Liiga/…). The NHL
 * itself stays represented by League's own teams/schedule/season; `competitions`
 * carries the additional, scoutable, developing world. Additive — absent on old
 * saves and tolerated everywhere.
 */
export interface Competition {
  id: string
  name: string
  abbrev: string
  /** Host nation (display + scouting region). */
  nation: string
  /** Division level within its nation: 1 = top tier, 2, 3 … */
  level: number
  /** EHM league reputation (~0–20; higher = stronger). */
  reputation: number
  /** NHL-equivalency strength factor in (0,1]; NHL = 1.0. See leagueStrength.ts. */
  strength: number
  /** How deeply this league is simulated/shown. */
  tier: CompetitionTier
  /** Parent/affiliate competition id (e.g. an AHL league's NHL parent), if any. */
  parentId?: string
  /** Junior age cap, if a junior league — drives prospect eligibility. */
  upperAgeLimit?: number
  teamIds: TeamId[]
  schedule: ScheduledGame[]
  standings: Standing[]
}

export interface League {
  id: LeagueId
  name: string
  /**
   * Display names for the league's trophies and awards, keyed 'championship', 'bestRecord',
   * 'playoffMvp' and the engine's award ids ('Most Valuable Player', 'Rookie of the Year', …).
   * A real-roster mod supplies the real names (ModDatabase.rules.trophyNames); the fictional
   * DB leaves it absent and gets its own names. Optional/additive. Used by The Office plaques.
   */
  trophyNames?: Record<string, string>
  /** The old broadcast a database asks for (ModDatabase.rules.era, classicEra.ts). Optional/additive. */
  era?: EraWish
  /**
   * A mod's own regular-season length (ModDatabase.rules.gamesPerSeason), games per club in the full 32-club shape,
   * kept for every season of the career. Absent (the fictional league, any mod that does not set one): each season
   * plays the rules edition's length for that season (`gamesForSeason`: 82 in 2025-26, 84 from 2026-27).
   * Optional/additive.
   */
  gamesPerSeason?: number
  conferences: Conference[]
  divisions: Division[]
  /** Promotion and relegation (src/engine/league/tiers.ts): the two conferences are divisions, one above the other.
   *  Only in a career that chose it. Optional/additive. */
  tiers?: import('@engine/league/tiers').LeagueTiers
  teams: TeamId[]
  /** All players, including free agents and prospects. */
  players: PlayerId[]
  schedule: ScheduledGame[]
  draftClasses: DraftClass[]
  season: SeasonState
  /**
   * AHL affiliate team ids. These teams live in LeagueData.teams but are
   * intentionally excluded from `teams` so existing NHL standings/schedule/
   * draft loops never see them. Absent on old saves (tolerated everywhere).
   */
  ahlTeams?: TeamId[]
  /**
   * Scheduled games for the AHL tier. Built by buildSchedule over ahlTeams.
   * Simmed by advanceDay via quickSimGame; never watched in v1.
   */
  ahlSchedule?: ScheduledGame[]
  /**
   * Current-season standings for the AHL tier, one row per ahlTeam.
   * Initialised as fresh Standing objects; updated in parallel with NHL standings.
   */
  ahlStandings?: Standing[]
  /**
   * The wider hockey world: feeders + international leagues beyond the NHL,
   * each a quick-sim/background competition with its own teams/schedule/
   * standings/strength. Additive — absent on old saves and on the
   * generated (non-mod) league. Teams referenced here live in LeagueData.teams.
   */
  competitions?: Competition[]
  /** World Renewal: champions, awards, league records and international
   *  tournaments of the wider world. Additive — absent on old saves. */
  worldHistory?: WorldHistory
  /**
   * The league economy's anchor: the NHL ceiling the league OPENED with. Every
   * price (asks, minimum, ELC, fair-salary curve) is quoted in that base year's
   * dollars and moved by today's ceiling / baseCap (engine/league/economy.ts).
   * Optional/additive — an older save anchors to the ceiling it loads with.
   */
  economy?: {
    baseCap: number
    /** Mean overall of the league's top 200 NHL players in the base year (the
     *  talent anchor). Optional — set the first time the economy installs. */
    baseTalent?: number
    /** The talent-points shift that makes the ask curve reproduce the payroll
     *  the league opened with (the price curve is written for the real NHL; a
     *  fictional league whose top end sits lower on the same scale is priced by
     *  standing). Optional — calibrated the first time the economy installs. */
    priceShift?: number
    /** This season's anchors, measured once when the year opens and held for
     *  the year: the league's top-end talent and its pay tolerance. Saved so a
     *  career prices men the same before and after a reload (measured again
     *  mid-season they come out different, and every trade value moves). */
    talentYear?: number
    talentNow?: number
    /** This season's price level against the money there is (economy.ts marketLevel), measured once a year. */
    levelYear?: number
    levelNow?: number
    payYear?: number
    payToleranceNow?: number
    /**
     * The contract rules in force, held for the season so an update never changes them under a season being played
     * (src/data/leagueRules.ts `minSalaries`, `maxTerms`). Optional/additive: a save from before keeps the rules it
     * had until its next season.
     */
    contractRules?: {
      /** Follows the shipped rules season by season. False: a ceiling of its own (a mod's era cap), whose minimum
       *  moves with that ceiling and whose terms never change. Decided once. */
      track: boolean
      /** The league minimum of deals that start in `minSeason`. Unused off the track. */
      minSeason: number
      minSalary: number
      /** The minimum before the last change, for the mail that explains it. */
      minWas?: number
      termSeason: number
      ownClub: number
      freeAgent: number
      /** The season whose rule changes the GM has been told about. */
      toldSeason?: number
    }
  }
  /** Contract rules a mod sets for itself (ModDatabase.rules), kept for every season: `minSalary` in opening-season
   *  dollars, moved with the ceiling. Absent fields follow the shipped rules. Optional/additive. */
  ownContractRules?: { minSalary?: number; maxTermOwnClub?: number; maxTermFreeAgent?: number }
  /** Who may be drafted: 'sept15' = 18 by 15 September of the draft year (domain/birth.ts). Absent (careers from before 2026-12-29) =
   *  everybody the summer he turns 18 by the year. Optional/additive. */
  draftAge?: 'sept15'
  /** The league rules chosen when the career started (src/data/careerRules.ts). Absent = the real rules. Optional/additive. */
  careerRules?: import('@data/careerRules').CareerRules
  /** The career opened with a fantasy draft (engine/league/fantasyDraft.ts): who went where. Optional/additive. */
  fantasyDraft?: import('@engine/league/fantasyDraft').FantasyRecord
  /** The career opened as a brand new club (engine/league/expansion.ts): who it drafted, and from whom. Its presence
   *  also says the divisions are not all one size. Optional/additive. */
  expansion?: import('@engine/league/expansion').ExpansionRecord
}
