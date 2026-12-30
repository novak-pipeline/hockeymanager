/**
 * UI view models — the frozen contract between the Career (worker side) and the
 * React screens. Screens import ONLY these types (plus protocol.ts); the Career
 * builds them. Everything here must survive structured clone (no Maps, no class
 * instances, no functions).
 *
 * Date convention: the fictional season starts October 1 of its year; match day
 * `d` maps to `seasonStart + (d-1) * 2` calendar days. Use `dayToDateISO` so the
 * whole app agrees. This is presentation only — the engine still runs on
 * integer match days.
 */
import type { ClubIdentity } from '@domain/clubIdentity'
import type { KeptMark } from '@domain/faceMarks'
import { LEAGUE_RULES, ruleMonthDay } from '@data/leagueRules'
import type { CallupNote, EmergencyCallup } from './callups'
import type { DeadlineClockState, DeadlineWireKind } from './deadlineClock'
import type { StoredTradeOffer } from '@engine/league/trades'
import type {
  DraftPick,
  GameResult,
  Injury,
  Lines,
  NewsItem,
  PlayoffsState,
  Position,
  TeamTactics,
} from '@domain'
export type { RadarAxes, RadarView } from '@engine/ratings/radar'
export { RADAR_AXES } from '@engine/ratings/radar'
export type { PersonalityTraitRead, PersonalityReadView, PersonalityConfidence } from '@engine/career/personalityRead'
export type { ScoutReportView, ReportCard, ReportGrade, ProjectionTier, SeasonProjection } from '@engine/career/scoutReport'
export type { PlayerTrait, TraitCategory, TraitRarity } from '@engine/career/playerTraits'
export type { ScoutPanel, ScoutRead, NhlComp, BoomBustRisk, RiskBand } from '@engine/career/multiScout'
export type { RosterProjection, CoachReport } from '@engine/career/playerProjection'
export type { OpinionSnapshot } from '@engine/career/opinionTracker'
import type { ListLogLine, ListPurpose, ScoutAssignment, ScoutingState } from '@domain/scouting'
import type { FaWireEntry } from '@domain/draft'
export type { ScoutTarget } from '@domain/scouting'
export type { StaffMember, AgmReport, AgmRankedPlayer } from '@engine/league/staff'
import type { ValueDriver } from '@engine/league/trades'
export type { ValueDriver } from '@engine/league/trades'
export type { TeamLeadersView, LeaderChip, TeamLeadersEntry } from '@engine/league/playerRating'
export type { TeamPracticeState, PracticeFocus } from '@engine/league/practice'
import type { ArcsState } from '@engine/story/arcs'
import type { ChronicleState } from '@engine/story/chronicle'
import type { ClubStatusState } from '@engine/story/clubStatus'
import type { GmPersona } from '@engine/league/gmPersona'
import type { SeasonReviewFacts, MeetingSpeaker } from '@engine/career/boardMeeting'
import type { ClassList, PickPlan } from '@engine/career/preDraftMeeting'
import type {
  AwardRecord,
  LegendRecord,
  RecordEntry,
  RecordsState,
  SeasonArchive,
} from '@engine/story/records'
import type { ExpectationsState } from '@engine/story/expectations'
import type { PressureState } from '@engine/league/pressure'
import type { ExtensionDiscount, PendingExtension } from '@engine/league/extension'
import type { FarmPlayoffResult } from '@engine/league/farmPlayoffs'
import type { LockerRoomState } from '@engine/league/lockerRoom'
import type { PlayerInteraction, PlayerPromise, SceneSpeaker } from '@engine/league/interactions'
export type { PlayerInteraction, InteractionKind, PlayerPromise, SceneSpeaker } from '@engine/league/interactions'
import type { FeedAuthor, StoryPriors } from '@engine/story/salience'
export type { FeedAuthor, FeedChannel, StoryPriors, PostFacts } from '@engine/story/salience'
import type { NegotiationState } from '@engine/league/negotiation'
import type { AgentRapportState } from '@engine/league/agentRapport'
export type { AgentRapportState } from '@engine/league/agentRapport'
export type {
  AgentPersona,
  ClauseLevel,
  Comparable,
  ContractOffer,
  NegotiationKind,
  NegotiationState,
  NegotiationStatus,
  RoundVerdict,
} from '@engine/league/negotiation'

/* ────────────────────────── camps (Season Rhythm M3) ────────────────────────── */

/** One cut-day roster call staged out of training camp. JSON-safe, persisted. */
/** One skater's accumulated line across the camp scrimmages. */
export interface CampSkaterLine {
  playerId: string
  name: string
  position: string
  faceId?: string
  team: 'Blue' | 'Red'
  gp: number
  g: number
  a: number
  p: number
  plusMinus: number
  pim: number
  sog: number
  /** Coach's average rating out of 10 (EHM "Av R"). */
  rating: number
}

/** One goalie's accumulated line across the camp scrimmages. */
export interface CampGoalieLine {
  playerId: string
  name: string
  faceId?: string
  team: 'Blue' | 'Red'
  gp: number
  mins: number
  ga: number
  saves: number
  gaa: number
  svPct: number
  rating: number
}

/** The coach's end-of-camp verdict on a camp player (EHM "files his report"). */
export interface CampReport {
  playerId: string
  name: string
  position: string
  faceId?: string
  /** sign = PTO worth a contract · keep = makes the roster · develop = farm ·
   *  watch = fringe/uncertain. Drives the tone. */
  recommendation: 'sign' | 'keep' | 'develop' | 'watch'
  /** Whether he was a try-out (PTO) invitee rather than a signed body. */
  tryout: boolean
  verdict: string
}

export interface TrainingCampState {
  decisions: Array<{
    playerId: string
    name: string
    position: string
    age: number
    faceId?: string
    /** Where he is right now. */
    current: 'nhl' | 'ahl'
    /** Where the coach wants him. */
    coachPlan: 'nhl' | 'ahl'
    /** Sending him down runs REAL waivers — he can be claimed for nothing. */
    waiverRequired: boolean
    /** The coach's one-line verdict. */
    line: string
    /** PTO invitee: unsigned, on a tryout. 'nhl' = sign him to a deal, 'ahl' =
     *  release him back to the market (there's no farm assignment for a tryout). */
    tryout?: boolean
    /** Camp Battles (additive): the battle this call belongs to, if any. A
     *  decision without one is a clear call outside the contested slots. */
    battleId?: string
    /** Abbreviation of the club first in line to claim him on waivers (a real
     *  dry run of the claim logic). Absent = he would clear. */
    claimedBy?: string
    /** A signed teenager in camp on a major-junior ticket (additive). The minors
     *  are closed to him until he is twenty, so the call is the big club ('nhl')
     *  or back to this junior club ('ahl' here means "not the big club"). */
    junior?: { teamId: string; club: string }
  }>
  resolved: boolean
  /* ── Camp Battles (depth audit §5), all additive/optional ── */
  /** The contested roster spots, re-ranked after every camp game. */
  battles?: CampBattle[]
  /** "Give him the look": up to two contenders the GM wants skated in the top
   *  six (or starting in goal) in the next games. More ice, more variance. */
  look?: string[]
  /** The camp games actually played by the sim, in order. */
  games?: CampGameResult[]
  /* ── Training Camp v2 (EHM-style), all additive/optional ── */
  /** Which day of the camp week we're on (1..8); 8 = final cuts. */
  campDay?: number
  /** Camp window, e.g. "Sep 12 – Sep 20". */
  startISO?: string
  endISO?: string
  /** The camp roster split into intra-squad teams (Overview tab). */
  roster?: Array<{
    playerId: string
    name: string
    position: string
    age: number
    faceId?: string
    team: 'Blue' | 'Red'
    /** "On Roster" | "Try-out" | "AHL invite". */
    status: string
  }>
  /** Day-by-day beats (Camp Schedule tab). */
  schedule?: Array<{ label: string; activity: string; info?: string }>
  /** Accumulated scrimmage box score (Scrimmage Stats tab). */
  scrimmage?: {
    skaters: CampSkaterLine[]
    goalies: CampGoalieLine[]
    /** "Team Blue 6, Team Red 2" per scrimmage played. */
    results: string[]
  }
  /** The coach's end-of-camp reports on notable camp players. */
  reports?: CampReport[]
}

export interface TrainingCampView {
  decisions: TrainingCampState['decisions']
  cast: Array<{ name: string; title: string; faceId?: string }>
  /** Which day of the camp week we're on (1..8); 8 = final cuts. */
  campDay?: number
  startISO?: string
  endISO?: string
  roster?: TrainingCampState['roster']
  schedule?: TrainingCampState['schedule']
  scrimmage?: TrainingCampState['scrimmage']
  reports?: CampReport[]
  /* ── Camp Battles (additive) ── */
  battles?: CampBattle[]
  look?: string[]
  games?: CampGameResult[]
  /** The coach's one-line read on each battle, keyed by battle id. */
  reads?: Record<string, string>
  /** Bodies on the NHL roster right now, per group — the base the cut-day
   *  screen projects the opening-night 23 from. */
  nhlNow?: { F: number; D: number; G: number }
}

/** One camp game in one player's camp log (scrimmage or preseason). */
export interface CampGameLine {
  /** How the verdicts name the game: "in the Blue-Red game", "against BOS". */
  game: string
  kind: 'scrimmage' | 'preseason'
  g: number
  a: number
  pm: number
  sog: number
  toiSec: number
  /** Goalies: shots against and goals against. */
  sa?: number
  ga?: number
}

/** A contender in a camp battle: the coach's prior, what camp showed, and
 *  where that leaves him. */
export interface CampBattleContender {
  playerId: string
  name: string
  position: string
  age: number
  faceId?: string
  current: 'nhl' | 'ahl'
  tryout?: boolean
  /** The junior club a signed teenager goes back to if he loses (additive). */
  junior?: string
  waiverRequired: boolean
  /** First club in line to claim him if he is sent down (dry run). */
  claimedBy?: string
  claimants?: number
  /** The coach's read before camp (ability + his eye), overall scale. */
  prior: number
  /** Camp evidence swing, bounded (see campBattles.EVIDENCE_CAP). */
  evidence: number
  score: number
  /** Inside the slots on the current ranking. */
  winning: boolean
  lines: CampGameLine[]
  /** What camp showed, as one clause ("scored twice in the Blue-Red game"). */
  cite?: string
}

/** A named, contested roster spot at camp. */
export interface CampBattle {
  id: string
  group: 'F' | 'D' | 'G'
  /** "3 forwards for the last 2 spots", "Backup goalie", "The 7th D: …". */
  label: string
  /** How many of the contenders make the team. */
  slots: number
  /** A waiver-bound incumbent against a waiver-exempt challenger. */
  waiverTrap?: boolean
  contenders: CampBattleContender[]
}

/** A camp game the sim played. */
export interface CampGameResult {
  label: string
  kind: 'scrimmage' | 'preseason'
  /** Camp day it was played (1–8). */
  day: number
  /** "Team Blue 4, Team Red 3" / "BOS 2, PIT 3". */
  result: string
  opponentAbbr?: string
}

/** Dev camp is a WEEK, not a click: arrival -> scrimmage -> wrap. Persisted. */
export interface DevCampState {
  /** 1 = arrival, 2 = scrimmage day (lines exist), 3 = wrap (decision). */
  day: number
  /** [playerId, scrimmage line] accumulated on day 2. */
  lines: Array<[string, { g: number; a: number; sog: number; squad: 'white' | 'blue' }]>
  /** "White 4, Blue 3" once the scrimmage has been played. */
  scoreline?: string
  /* ── Dev camp 2.0 (additive) ── */
  /** Day 1 testing: [playerId, drill results]. */
  drills?: Array<[string, Array<{ drill: string; rank: number; of: number }>]>
  /** Day 2: [playerId, his lines from the sim-played scrimmages]. */
  games?: Array<[string, CampGameLine[]]>
  /** The scrimmage scorelines, in order. */
  results?: string[]
  /** The GM's calls, [playerId, choice]. Absent = the staff's recommendation. */
  decisions?: Array<[string, DevCampChoice]>
  /** The GM's summer programmes, [playerId, focus]. Absent = the staff's picks. */
  focus?: Array<[string, string]>
}

/** A development-camp call on one prospect. */
export type DevCampChoice = 'returnUnsigned' | 'signReturn' | 'signAhl' | 'signElc' | 'release'

/** The July development camp — the org's kids on the rink, live. */
export interface DevCampView {
  /** Which beat of the week we're on (1 arrival / 2 scrimmage / 3 wrap). */
  day: number
  scoreline?: string
  invitees: Array<{
    playerId: string
    name: string
    age: number
    position: string
    faceId?: string
    /** Drafted by you this summer. */
    drafted: boolean
    grade: 'A' | 'B' | 'C'
    read: string
    /** Scrimmage line, present from day 2. */
    line?: { g: number; a: number; sog: number; squad: 'white' | 'blue' }
    /* ── Dev camp 2.0 (additive) ── */
    /** Where he is: signed to the org, an amateur whose rights you hold, a tryout. */
    status?: 'signed' | 'amateur' | 'tryout'
    /** His club when he is not in the organisation ("London (OHL)"). */
    club?: string
    overall?: number
    /** Day 1 testing sheet. */
    drills?: Array<{ drill: string; rank: number; of: number }>
    /** Scrimmage totals (skater) or saves/shots (goalie). */
    scrim?: { gp: number; g: number; a: number; pm: number; sog: number; sa?: number; ga?: number }
    /** The week's showing: testing + scrimmage evidence, −5..+5. */
    showing?: number
    /** The evidence, in words ("1st of 24 in the skating test; he scored twice…"). */
    evidence?: string
    /** The staff's read, argued from the evidence. */
    staffRead?: string
    /** Where the staff think he plays next season. */
    readiness?: 'nhl' | 'ahl' | 'junior'
    /** The calls available for him, the staff's recommendation, and yours. */
    options?: DevCampChoice[]
    recommended?: DevCampChoice
    choice?: DevCampChoice
    blocked?: string
    /** Wrap day, for a man with no contract: the staff's advice, and whether
     *  the offer screen is open to him today (why not, if it isn't). */
    contract?: { line: string; open: boolean; reason?: string }
    /** Summer development programme: the staff's suggestion and yours. */
    focusSuggested?: string
    focus?: string
  }>
  cast: Array<{ name: string; title: string; faceId?: string }>
  /** The scrimmage scorelines (dev camp 2.0). */
  results?: string[]
  /** Up to three summer programmes may be set. */
  focusSlots?: number
  /** The COACHES' pick for camp standout (wrap day) — not the GM's. Additive. */
  coachStandout?: { playerId: string; name: string; reason: string }
}

/** #182: a prospect on the dev-camp invite editor. */
export interface DevCampInviteRow extends PlayerBadge {
  potential: number
  /** Already in the organisation (vs an external tryout invite). */
  org: boolean
}

/** #182: the dev-camp invite editor — who's coming, and who else you could bring. */
export interface DevCampInvitesView {
  /** True once camp is underway — invites are locked. */
  locked: boolean
  invited: DevCampInviteRow[]
  available: DevCampInviteRow[]
}

/** #182: one tryout candidate for training camp — an unsigned free agent. */
export interface CampInviteRow extends PlayerBadge {
  /** Rated overall (0–100). */
  overall: number
  /** A professional tryout (PTO) for a man who has played pro, or an amateur
   *  tryout for a kid who never signed a pro deal. Optional/additive. */
  kind?: 'pro' | 'amateur'
}

/** #182: the training-camp PTO invite editor. Unsigned veterans the GM may bring
 *  to main camp on a tryout to fight for a contract. */
export interface CampInvitesView {
  /** True once camp has been built — the tryout list is locked. */
  locked: boolean
  invited: CampInviteRow[]
  available: CampInviteRow[]
  /** Why invites can't be made today (in season, or camp is set). Optional/additive. */
  closedReason?: string
}

/** The social feed (docs/THE-FEED.md): posts newest-first + author directory. */
/** A playable highlight (src/engine/highlights/tape.ts). */
export type { HighlightClip, TapeTeam } from '@engine/highlights/tape'

export interface FeedView {
  posts: NewsItem[]
  authors: Record<string, FeedAuthor>
  /** Author ids the GM follows (Phase B curation). Optional/additive. */
  following?: string[]
  /** Posts the GM saved (bookmarks), newest save first. Copies, so a post that has
   *  scrolled off the timeline is still here. Optional/additive. */
  saved?: NewsItem[]
  /** The public numbers pieces a post's `numbersId` points at, and the club colours their charts are drawn in. Additive. */
  numbers?: Record<string, import('@engine/story/numbers/types').NumbersFinding>
  clubColors?: ClubColors
}

/** Club id to the colours and short name a chart needs. */
export type ClubColors = Record<string, { abbr: string; primary: number; secondary: number }>

/** The Data Hub's front page (docs/STORIES-IN-NUMBERS-DESIGN.md). Additive. */
export interface NumbersHubView {
  hasAnalyst: boolean
  /** Two or three live findings about our own club. */
  findings: import('@engine/story/numbers/types').NumbersFinding[]
  /** Why there are none, in plain words. */
  none?: string
  /** What the GM can have learned about his analyst: calls graded, calls inside his range, and what he trusts. */
  analyst: { name: string; made: number; hit: number; lean: string | null } | null
  asks: Array<{ id: string; kind: 'team' | 'player' | 'compare'; title: string; dueISO: string }>
  /** Kept reports, newest first. */
  reports: import('@engine/story/numbers/reports').NumbersReport[]
  /** The public writer's latest pieces. */
  pieces: import('@engine/story/numbers/types').NumbersFinding[]
  teams: Array<{ id: string; name: string }>
  colors: ClubColors
}
import type { AgendaItem } from '@engine/league/staffMeeting'
export type { AgendaItem, AgendaTopic, AgendaTopicOption, DiscussionResult } from '@engine/league/staffMeeting'
import type { ExecutedTradeSummary, TentpolesState } from '@engine/league/tentpoles'
import type { StaffMember } from '@engine/league/staff'
import type { TeamLeadersView } from '@engine/league/playerRating'
import type { TeamPracticeState, PracticeFocus } from '@engine/league/practice'
import type { BoardState, BoardSummaryView } from '@engine/league/board'
import type { RivalriesState } from '@engine/league/rivalries'
import type { SpecialTeamsEntries, TransactionLedger, TeamSpecialTeams, Transaction } from '@engine/league/leagueStats'
export type { BoardSummaryView } from '@engine/league/board'
export type { MindsetView, MindsetTone } from '@engine/career/playerMindset'
export type { Rivalry, RivalriesState } from '@engine/league/rivalries'
export type { TeamSpecialTeams, Transaction, TransactionKind } from '@engine/league/leagueStats'

/* ────────────────────────── league team browser (task #31) ────────────────────────── */

/** One row in the team-nav dropdown: covers both NHL and AHL tiers. */
export interface LeagueTeamRow {
  teamId: string
  name: string
  abbreviation: string
  tier: 'nhl' | 'ahl'
  /** Points for NHL sort (standings order). AHL teams sorted alphabetically after NHL. */
  points: number
  /** NHL parent for AHL rows; AHL affiliate for NHL rows. */
  affiliateId?: string
  /** Jersey colors as 0xRRGGBB ints — used by the UI to tint team screens. */
  colors?: { primary: number; secondary: number; tertiary?: number }
  /** The club's identity spec (crest + kits) when it has one — the generated crest and sweaters. Additive. */
  identity?: ClubIdentity
}

export interface LeagueTeamsView {
  /** NHL teams in standings order (best first). */
  nhl: LeagueTeamRow[]
  /** AHL affiliates in alphabetical order. */
  ahl: LeagueTeamRow[]
  /** The clubs of the wider world, league by league (juniors, colleges, Europe). Additive. */
  world?: WorldTeamRow[]
}

/** A club outside the big league and its farms, for its page's header and crest. */
export interface WorldTeamRow {
  teamId: string
  name: string
  abbreviation: string
  /** Its league's short name ("WHL"). */
  league: string
  colors: { primary: number; secondary: number; tertiary?: number }
}

/* ────────────────────────── shared atoms ────────────────────────── */

export type CareerPhase = 'regularSeason' | 'playoffs' | 'offseason'

/** Archetype summary as shown in player badges and squad rows. */
export interface ArchetypeInfo {
  /** e.g. 'sniper', 'playmaker' */
  key: string
  /** Human label from ARCHETYPE_META, e.g. 'Sniper' */
  label: string
  /** Short trait descriptors, e.g. ['high-end shot', 'wheels'] */
  descriptors: string[]
  /** docs/ROLES.md, own players only: the role the GM set when it differs from
   *  his natural one (`key`). Optional/additive. */
  role?: string
  /** His duty when the GM set one (attack / defend). Optional/additive. */
  duty?: string
  /** Fit for the role he is playing, 1–5 (5 = his natural role). Optional/additive. */
  fitStars?: number
}

/** The "System Fit" verdict: role fit, specialty and system fit in one line (systemFit.ts).
 *  Keys only, worded by the renderer; `system` is the coach's system as shown elsewhere. */
export type SystemFitVerdictView = import('@engine/league/systemFit').SystemFitVerdict & { system: string }

/** docs/ROLES.md: the role picker on the player profile (own skaters only). */
export interface LineRoleView {
  /** His natural role (archetype key). */
  natural: string
  /** The role he plays now (= natural when the GM never set one). */
  role: string
  duty: 'attack' | 'support' | 'defend'
  /** True when the GM set a role other than his natural one. */
  set: boolean
  fit: number
  fitStars: number
  fitWord: string
  /** Every role his position can take, best fit first. */
  options: Array<{ role: string; label: string; score: number; stars: number; natural: boolean; word: string; /** Games he has played in this role; playing it raises his fit (roles.ts learnedFit). */ games?: number }>
  /** A role he refused this season (asking again makes it an order). */
  refused?: string
  /** He has an open role talk waiting in the inbox. */
  talkPending?: boolean
}

/** Minimal player chip used anywhere a player is listed/linked. */
export interface PlayerBadge {
  playerId: string
  name: string
  position: Position
  age: number
  overall: number
  /** Facepack image key. Populated from Player.faceId when the mod provides one. */
  faceId?: string
  /** Present when this player belongs to an AHL-tier team. */
  tier?: 'nhl' | 'ahl'
  /** Present when this player is visible through the scouting fog. */
  scouted?: {
    knowledge: number
    overallLo: number
    overallHi: number
    /** True when knowledge >= 95 (exact data) */
    exact: boolean
  }
  /**
   * Archetype classification. Present on own-roster players always; on scouted
   * players only when knowledge >= 50 (scout's read). Omitted when fogged.
   */
  archetype?: ArchetypeInfo
  /**
   * Shooting/catching hand. Public info (never fogged) — powers the tactics
   * board's off-hand placement warning. Optional/additive for save compat.
   */
  handedness?: 'L' | 'R'
}

export interface ContractView {
  /** Dollars per year. */
  salary: number
  yearsRemaining: number
  expiryYear: number
  noTradeClause: boolean
  twoWay: boolean
  /** E2: a deal already signed for FUTURE seasons — the running contract is
   *  untouched until it starts. Optional/additive. */
  extension?: { salary: number; years: number; startYear: number }
  /** E2: one sentence on whether extension talks can be opened today, and why
   *  not when they can't. Present only for the user's own players. */
  extensionStatus?: string
  /** E2: true when the club may open extension talks with him right now. */
  canExtend?: boolean
  /** E2: a live early-signing concession his camp is holding, if any. */
  extensionDiscountNote?: string
}


export interface SkaterSeasonLine {
  gamesPlayed: number
  goals: number
  assists: number
  points: number
  plusMinus: number
  penaltyMinutes: number
  shots: number
  /** Average time on ice per game, seconds. */
  toiPerGame: number
  ppGoals: number
  ppAssists: number
  /** #175: shorthanded goals/assists (the PK's scoring side). Optional/additive —
   *  absent on imported pre-career seasons and old saves; treated as 0. */
  shGoals?: number
  shAssists?: number
  /** #175: average power-play / penalty-kill time on ice per game (seconds).
   *  Optional/additive; absent on imported seasons and old saves. */
  ppToiPerGame?: number
  pkToiPerGame?: number
  /** Season average match rating (Avr). Absent for imported pre-career seasons. */
  avgRating?: number
}

export interface GoalieSeasonLine {
  gamesPlayed: number
  wins: number
  losses: number
  savePct: number
  goalsAgainstAverage: number
  shutouts: number
  saves: number
  shotsAgainst: number
  /** Goals he scored himself: there only when he has one. Additive. */
  goals?: number
  /** Season average match rating (Avr). Absent for imported pre-career seasons. */
  avgRating?: number
}

/** ISO date string for a given season year + match day (opening night, the rules
 *  edition's `seasonOpens` (Oct 1), + (day-1) days), so a realistic ~184 match-day
 *  season spans Oct → early April. */
export function dayToDateISO(year: number, day: number): string {
  const open = ruleMonthDay(LEAGUE_RULES.seasonOpens)
  const d = new Date(Date.UTC(year, open.month - 1, open.day))
  d.setUTCDate(d.getUTCDate() + Math.max(0, day - 1))
  return d.toISOString().slice(0, 10)
}

/* ────────────────────────── dashboard ────────────────────────── */

export interface StandingRowView {
  teamId: string
  name: string
  abbreviation: string
  gamesPlayed: number
  wins: number
  losses: number
  overtimeLosses: number
  points: number
  goalsFor: number
  goalsAgainst: number
  /** 'W3', 'L1' style streak label. */
  streak: string
  /** Results of last five user-relevant games, newest last, 'W' | 'L' | 'O'. */
  lastFive: string
}

export interface NextGameView {
  day: number
  date: string
  opponentTeamId: string
  opponentName: string
  opponentAbbr: string
  home: boolean
  /** Opponent's league rank for the pre-match blurb. */
  opponentRank: number
  /** Opponent record, e.g. "24-12-4". */
  opponentRecord: string
  /** Opponent head coach's named system, e.g. "Heavy Forecheck". */
  opponentSystem: string
  /** Non-null when this is a rivalry game (intensity >= 60). */
  rivalryLabel: string | null
  /** All-time series line vs this opponent from the World Chronicle
   *  ("You lead 12–5 since 2026 · playoff series 1–1"). Optional/additive. */
  allTime?: string | null
  /** Pre-game storyline (revenge game etc.) from the chronicle. Optional/additive. */
  storyline?: string | null
  /** Playoffs (docs/PLAYOFFS.md §4): the series this game belongs to. Optional/additive. */
  series?: { gameNumber: number; roundName: string; line: string; stakes: string; story?: string }
  /** Set when it is played outside. Additive. */
  outdoor?: OutdoorView
}

export interface LastResultView {
  day: number
  date: string
  homeAbbr: string
  awayAbbr: string
  homeGoals: number
  awayGoals: number
  decidedBy: GameResult['decidedBy']
}

export interface DashboardView {
  leagueName: string
  /** Set when this is an Ironman career: one save, no going back. Additive. */
  ironman?: true
  year: number
  phase: CareerPhase
  /** Last completed match day (0 = season not started). */
  day: number
  totalDays: number
  date: string
  /** Label for the Continue button, e.g. "Continue to 12 Oct" or "Start draft". */
  continueLabel: string
  /** The GM retired: the career is over and the calendar no longer moves. Additive. */
  gmRetired?: boolean
  /** Present while the playoffs run without the GM's club: Continue plays one
   *  night, and these are the labelled ways to skip ahead instead (the round
   *  being played, by name). Optional/additive. */
  playoffSkip?: { round: string; lastRound: boolean }
  /** True on draft day: the offseason is parked on an unfinished entry draft.
   *  The UI must route the GM into the Draft screen — Continue can't sim past it. */
  draftPending?: boolean
  /** True in the preseason until the GM names a captain — the season can't open
   *  first. The UI routes to the Leadership screen; a hard gate like the draft. */
  captainsPending?: boolean
  /** True when the preseason board meeting awaits (Season Rhythm M1). Simming
   *  past it sends the AGM in your place — a soft gate, not a hard one. */
  boardMeetingPending?: boolean
  /** A convened bi-weekly staff meeting is waiting (blocking gate). Optional/additive. */
  staffMeetingDue?: boolean
  /** A convened recurring scout meeting is waiting (blocking gate). Optional/additive. */
  scoutMeetingDue?: boolean
  /** The pre-draft war room is sitting (a soft gate on awards night). Optional/additive. */
  preDraftMeetingPending?: boolean
  /** The board's new contract for the GM is unanswered on the last press before the draft. Additive. */
  gmContractPending?: boolean
  /** Roles gate (T): camp has broken and the season's squad roles are not set.
   *  Continue stops on Roster Planner > Roles. Optional/additive. */
  squadRolesPending?: boolean
  /** Roles gate (T): org players with no role yet. Optional/additive. */
  squadRolesUnassigned?: number
  /** Playtest #10: the weekly scout digest holds the day until the GM triages
   *  its prospect cards (or delegates to the scouts). Soft gate. Optional/additive. */
  scoutDigestPending?: boolean
  /** Inbox id of the gating digest, for deep-linking Continue → inbox. */
  scoutDigestNewsId?: string
  /** Offseason: human stage label for headers ('Free agency — day 3'). Optional/additive. */
  offseasonStageLabel?: string
  /** Offseason: how many things on the desk wait on the GM's own decision (the
   *  number on the sidebar's Offseason item). Optional/additive. */
  offseasonDecisions?: number
  /** The summer press that lands on the draft lottery / the scouting combine:
   *  the event screen opens itself. Optional/additive. */
  lotteryPending?: boolean
  combinePending?: boolean
  /** M3: development camp is on the calendar — Continue walks you in. Optional/additive. */
  devCampPending?: boolean
  /** M3: cut day — training camp decisions await before opening night. Optional/additive. */
  campPending?: boolean
  /** Camp Battles (additive): the camp beat — 1 open, 3 after the Blue-Red
   *  games, 8 cut day — so the dashboard banner names where camp stands. */
  campDay?: number
  /** True when the End-of-Season Review is staged (Season Rhythm M4). */
  reviewPending?: boolean
  /** True while the sim is held on deadline day (last chance to trade). */
  deadlinePending?: boolean
  /** The clock, while deadline day is held. Additive. */
  deadlineClock?: { label: string; leftLabel: string; closed: boolean }
  /** Bar B2.2: the club plays next and cannot dress a legal lineup, so the sim
   *  is held. The message names the hole; the Squad screen carries the one-click
   *  way out ("let the AGM sign emergency cover"). Optional/additive. */
  lineupShortfall?: string
  /** Free agency has closed with the org short of a legal roster: the calendar
   *  is held until the GM fills it or presses the emergency fill. Additive. */
  rosterStop?: string
  /** The last press before July 1: RFAs nobody has decided on, listed so none of
   *  them is lost unseen. Continue asks before it moves. Additive. */
  julyFirstPrompt?: Array<{ playerId: string; name: string; position: string; age: number; qualifyingOffer: number }>
  /** Playoffs: the same hole, which does not hold the calendar there. The club
   *  plays short and the Squad screen still offers the way out. Optional/additive. */
  lineupWarning?: string
  /** Playtest A6: how many standing inbound offers are waiting on a yes or a no.
   *  Non-zero holds Continue on the trade desk and flags the topbar. Additive. */
  tradeOffersPending?: number
  /** A rival's counter to an offer the GM made is unanswered: the calendar is
   *  held (Continue, Sim day, +7d, To game) until he answers it on the trade
   *  desk. The sentence says who is waiting. Additive (2026-12). */
  counterOfferGate?: string
  /** A rival's offer sheet on the GM's RFA has reached the end of its match
   *  window: the calendar is held until he matches or lets him go (playtest
   *  2026-12-14: an 85-rated 23-year-old left on a sheet two Continues later
   *  with no stop). The offseason desk carries both buttons and the staff's
   *  call. Optional/additive. */
  offerSheetGate?: string
  /** The club whose counter is waiting, for the deep link. Additive. */
  counterOfferPartnerId?: string
  /** PHASE 0: staff-meeting Responsibilities setting. Additive. */
  staffMeetingMode?: 'weekly' | 'onDemand' | 'delegate'
  /** PHASE 0: the staff's info-only briefings for the week ahead (the timer
   *  meeting used to stop Continue to read these aloud). Additive. */
  staffBrief?: string[]
  /** THE WEEK: the week-ahead plan (games, practice load, storyline, the
   *  coach's read, the race). Regular season only. Optional/additive. */
  week?: WeekPlanView
  userTeam: {
    teamId: string
    name: string
    abbreviation: string
    rank: number
    conferenceRank: number
    /** Promotion and relegation: conferenceRank is his place in a division of sixteen. Optional/additive. */
    twoDivisions?: boolean
    /** Two divisions: the place of the first club in `divisionStandings`, which holds the eight around him. */
    firstShown?: number
    standing: StandingRowView
  }
  nextGame: NextGameView | null
  /** Playoffs: his series is won and the round is not over. The next opponent, or the two still playing for it. Optional/additive. */
  playoffWait?: { opponent?: string; between?: [string, string]; line?: string }
  lastResult: LastResultView | null
  /** Compact division table containing the user's club. */
  divisionStandings: StandingRowView[]
  divisionName: string
  unreadNews: number
  /** Top three team scorers for the sidebar. */
  topScorers: Array<PlayerBadge & { points: number; goals: number; assists: number }>
  injuries: Array<PlayerBadge & { injury: Injury }>
  capUsed: number
  salaryCap: number
  /** Champion banner once playoffs finish. */
  championTeamName: string | null
  /** Pundits' preseason projection for the user's club (1 = title favourite). */
  predictedRank?: number
  /** Highest-tension active storylines for the dashboard ticker (max 3). */
  topArcs: Array<{ kind: string; headline: string }>
  /** EHM right-rail: team leaders incl. average game rating. */
  teamLeaders?: TeamLeadersView
  /** EHM front-office panel: a rotating featured player with form badge. */
  playerFocus?: {
    playerId: string
    name: string
    position: Position
    overall: number
    seasonLine: string
    gameRatingForm: string
    avgRating: number
  }
  /** EHM front-office panel: budget/cap summary. */
  financesSummary?: {
    balance: number
    capUsed: number
    capSpace: number
    avgSalary: number
  }
  /** Board confidence chip: mandate text, confidence/patience meters, hot-seat status. */
  board?: BoardSummaryView
  /** True when the GM has been fired (board.firedAtYear is non-null). */
  gmFired?: boolean
  /** Players currently claimable on the in-season waiver wire (badge for a nudge). */
  waiverClaimsAvailable?: number
  /** Live off-ice storylines on the GM's club (docs/STORYLINES.md). Absent = none live. */
  storylines?: import('@engine/story/storylines').StorylineView[]
  /** The first-season mentor's unread notes (docs/MENTOR.md). Absent = mentor never set (old save). */
  mentor?: import('./mentor').MentorView
  /** Camp has broken and the opener is next: what rides on night one (openingNight.ts, EXCELLENCE B1.2). Absent outside that window. */
  openingNight?: import('./openingNight').OpeningNightView
  /** Sealed card packs waiting to be opened (docs/CARD-PACKS.md). Absent = none. */
  cardPacks?: number
  /** Threads on the phone with something new in them (docs/PHONE.md). Absent = none. */
  phoneUnread?: number
  /** True when the owner has a pending directive awaiting the GM's response. */
  ownerRequestPending?: boolean
  /** An international tournament is on: its next games that matter to the GM
   *  (medal games, games with his players). Absent = none coming. Additive. */
  intlWatch?: {
    eventLabel: string
    games: Array<{
      fixtureId: number
      dateISO: string
      stage: 'group' | 'qual' | 'qf' | 'sf' | 'bronze' | 'final'
      group?: string
      home: string
      away: string
      medal: boolean
      yours: string[]
      watchable: boolean
    }>
  }
}

/* ────────────────────────── squad / player ────────────────────────── */

export interface SquadRowView extends PlayerBadge {
  role: string
  /** Ceiling as 0–5 stars — exact, these are your own players. Additive. */
  potentialStars?: number
  handedness: 'L' | 'R'
  /** Positions the player can fill, natural first, e.g. "C, LW, RW" or "LD, RD". */
  positions: string
  /** 0–100; 100 = fully fresh. */
  condition: number
  morale: number
  /** Hot/cold streak, roughly -5..5. */
  form: number
  /** Goalies who have played this season: how sure of himself he is, in words. Additive. */
  goalieMind?: GoalieMindView
  injury: Injury | null
  contract: ContractView
  /** e.g. "L1", "D2", "G1", "—" for scratches; suffix "/PP1" when on a unit. */
  lineLabel: string
  skater: SkaterSeasonLine | null
  goalie: GoalieSeasonLine | null
  /** True if listed as a healthy scratch for the next game. */
  scratched: boolean
  /** True if sending him to the AHL means clearing waivers (claimable for
   *  nothing) — the training-camp trap, surfaced EHM-style. Optional/additive. */
  waiverRequired?: boolean
  /** A signed teenager on a major-junior ticket: sending him down returns him to
   *  this junior club, because the minors are closed to him. Optional/additive. */
  juniorTicket?: string
  /** EHM-style form string from last 5 game ratings, e.g. "BABCA" newest-first. */
  gameRatingForm: string
  /** Season average game rating (0 = no games played). */
  avgRating: number
  /** #188: the GM's declared squad status (key player, core, prospect, …), when set. */
  squadStatus?: import('@domain/player').SquadStatus
  /** #188: the GM's trade posture, when set (untouchable / available / listed). */
  tradeStatus?: import('@domain/player').TradeStatus
  /** His earned (or live Key Player) standing at THIS club, when he has one. */
  clubStatus?: ClubTierView
  /** The one thing he brings to his coach's system ("Forechecking engine: wins pucks back in their end"), when it is a real edge (docs/COUNTERS.md §System fit). */
  systemSpecialty?: { label: string; does: string }
  /** His System Fit under our coach, in the job he has now (skaters). Additive. */
  systemFit?: SystemFitVerdictView
}

export interface SquadView {
  teamName: string
  rows: SquadRowView[]
  /** Total roster size / currently dressed players. */
  rosterCount: number
  dressedCount: number
  /** Summed roster salary and the club's cap ceiling (for the header cap chip).
   *  In the summer (season over) capUsed is NEXT season's books: contracts that
   *  have run out are off them, as every signing gate counts it. */
  capUsed: number
  salaryCap: number
  /** Summer only: this season's figure (the expiring deals still on it), shown
   *  beside next season's. Optional/additive. */
  capUsedThisSeason?: number
}

/** #189: one roster player as a captaincy candidate + jersey number. */
export interface LeadershipRowView {
  playerId: string
  name: string
  faceId?: string
  position: string
  age: number
  /** Current letter worn: 'C', 'A', or null. */
  letter: 'C' | 'A' | null
  /** Leadership rating on a 0–99 display scale (DB rating or a personality proxy). */
  leadership: number
  /** Room influence 0–100 (from the locker-room model). */
  influence: number
  /** The coach would think of him for the C. Advice only: the GM may name any skater (owner, 2026-12-25). */
  captainEligible: boolean
  /** Current jersey number, if assigned. */
  jerseyNumber?: number
}

/** #188/roles-tab: one org player as a role-assignment row. */
export interface RoleBoardRow extends PlayerBadge {
  /** True when he's on the NHL roster (vs the AHL affiliate). */
  onNhl: boolean
  /** The GM's currently-set squad status, if any. */
  squadStatus?: import('@domain/player').SquadStatus
  /** The engine's recommended status from his ability/age/depth — what
   *  "Auto-assign" would apply. */
  suggested: import('@domain/player').SquadStatus
  /** Roles gate (T): not in the org when last season's roles were set (a new
   *  signing, a trade, a call-up from outside). Optional/additive. */
  newSinceLastSeason?: boolean
  /** Roles gate (T): the staff's suggestion when last season's roles were set,
   *  present only when it differs from today's. Optional/additive. */
  suggestedBefore?: import('@domain/player').SquadStatus
}

/** #188/roles-tab: bulk squad-role board for the user's whole organisation, so
 *  roles can be set without right-clicking each player. */
export interface RoleBoardView {
  rows: RoleBoardRow[]
  /** Display labels for each squad status (for the dropdowns/legend). */
  labels: Record<import('@domain/player').SquadStatus, string>
  /** How many org players still have no role set. */
  unassigned: number
  /** Roles gate (T): the preseason stop is live (Continue asks before opening
   *  night), with what changed since last season's roles were set.
   *  Optional/additive; absent = no stop. */
  gate?: { pending: boolean; newCount: number; movedCount: number; hasLastSeason: boolean }
}

/** #189: captains + jersey-number management for the user's club. */
export interface LeadershipView {
  teamName: string
  captainId: string | null
  alternateIds: string[]
  /** Max alternates allowed given the current captain state (2 with a C, else 3). */
  maxAlternates: number
  /** Retired numbers at this club (unavailable for assignment). */
  retiredNumbers: number[]
  rows: LeadershipRowView[]
}

export interface AttributeGroupView {
  /** "Technical" | "Physical" | "Mental" | "Defensive" | "Goaltending" */
  name: string
  /** Display label → 0–100 value, in stable display order. */
  attributes: Array<{
    label: string
    value: number
    /** Present when fog is active for this player. */
    lo?: number
    hi?: number
    masked?: boolean
  }>
}

/** Bio fields surfaced on the player profile. All optional (absent on fictional players). */
export interface PlayerBioView {
  nationality?: string
  birthplace?: string
  /** ISO, in a career that drafts by the 15 September rule. Additive. */
  birthDate?: string
  jerseyNumber?: number
  heightCm?: number
  weightKg?: number
  /** How his listed size has moved since the day he was drafted (engine/league/frame.ts):
   *  kg and cm against his draft-day listing. Present when he is 28 or younger and it moved
   *  2+ kg or 1+ cm. Additive. */
  sinceDraft?: { year: number; kg: number; cm: number }
}

/** International & career honours for the profile Honours tab. */
export interface PlayerHonoursView {
  intlApps: number
  intlGoals: number
  intlAssists: number
  /** Each tournament he played in this career, newest first (a tournament in
   *  progress carries live: true and his line so far). Additive. */
  intlTournaments?: Array<{
    label: string
    nation: string
    gp: number
    g: number
    a: number
    sv?: number
    sa?: number
    /** Final placing of his nation (1 = gold); absent while live. */
    place?: number
    medal?: 'gold' | 'silver' | 'bronze'
    live?: boolean
  }>
  stanleyCups: number
  /** 0–200 reputation values (absent = 0 for fictional players). */
  homeReputation: number
  currentReputation: number
  worldReputation: number
  /** True if currently eligible for the NHL entry draft. */
  nhlDraftEligible: boolean
  /** True if already drafted. */
  nhlDrafted: boolean
  /** Preferred development pathway string (e.g. "QMJHL"). */
  juniorPreference?: string
  /** Entry-draft record from the source DB (absent = undrafted/unknown). */
  draftYear?: number
  draftRound?: number
  draftOverall?: number
  draftClub?: string
}

/** Contract block on the profile, with RFA/UFA derivation. */
export interface ProfileContractView extends ContractView {
  /** Cap-hit equivalent; equals salary for standard contracts. */
  capHit: number
  /**
   * For two-way contracts: the cap hit applied when the player is buried in
   * the minors (minor-league salary). Absent for one-way contracts.
   */
  buriedCapHit?: number
  /** 'RFA' | 'UFA' | null if under contract with years remaining. */
  freeAgentStatus: 'RFA' | 'UFA' | null
  /** Rights status he'll carry at contract's end: ELC/RFA (club retains rights) or
   *  UFA (free to leave). Present whenever he's on a club. */
  rightsStatus?: 'ELC' | 'RFA' | 'UFA'
  /** True when the player skates in a non-pro loop (junior/college/Europe) and so
   *  carries no NHL contract — the salary/term fields are not a pro deal. */
  amateur?: boolean
  /** The league's cap ceiling THIS season, so the profile's cap-usage read tracks
   *  cap growth instead of quoting a frozen number. */
  salaryCap?: number
  /** Year-by-year breakdown of a signed deal. */
  detail?: ContractDetailView
  /** The amateur side: whose rights, how long, can you sign him. */
  prospectRights?: ProspectRightsView
}

/** Every remaining season of a deal and what ending it would cost. */
export interface ContractDetailView {
  years: Array<{ season: string; salary: number; bonus: number; total: number; capHit: number; minorSalary?: number }>
  totalLeft: number
  shape: 'flat' | 'front' | 'back'
  clause?: string
  noTradeClubs?: string[]
  twoWayLine: string
  buyout: { total: number; perYear: number; years: number; note: string }
  expiry: string
  entryLevel?: { perfBonusMax: number; perfTests: string[]; slideLine: string }
}

/** A draft pick who hasn't signed. */
export interface ProspectRightsView {
  where: string
  club: string
  deadlineYear?: number
  /** That deadline as a day ("June 1, 2027"). Additive. */
  deadlineDate?: string
  finalYear: boolean
  line: string
  signable?: boolean
  reason?: string
  agmLine?: string
  /** A senior out of college: the day his club's rights run out ("May 12"). Additive. */
  collegeExitDate?: string
}

/** The live read on an offer that hasn't been tabled. */
export interface NegotiationOfferRead {
  band: 'yes' | 'close' | 'short' | 'far'
  read: string
  /** Rule breaches. The offer can't be tabled while any stand. */
  problems: string[]
  salary: number
  years: number
  /** The 35-and-over rule with this offer's numbers, when it applies: a man who
   *  signs at 35 or older and retires early leaves the whole cap hit behind.
   *  Optional/additive. */
  veteranRule?: string
}

/** EHM-style position proficiency for one position. */
export interface PositionProficiencyView {
  pos: string
  level: 'Natural' | 'Accomplished' | 'Competent' | 'Unproved'
}

export interface PlayerProfileView extends PlayerBadge {
  /** What he wants and where he stands with the club. Own players only. Additive. */
  mind?: PlayerMindView
  /** NCAA class year while he plays college hockey (1 freshman … 4 senior). Additive. */
  collegeClass?: number
  /** Away at an international tournament (World Juniors): where, until when, and whether his NHL club loaned him. Additive. */
  intlDuty?: { event: string; nation: string; untilISO: string; loaned: boolean }
  /** World Juniors release for the GM's own NHL teenager (under 20): the action on his profile. Additive. */
  wjRelease?: { eligible: boolean; decision: 'loan' | 'keep' | null; named: boolean; reason?: string; eventLabel: string; dates: string }
  /** docs/ROLES.md: role + duty picker data. Own skaters only. Optional/additive. */
  lineRole?: LineRoleView
  /** Consequences: "Acquired from X for Y — how it's aged" lines (newest last). Additive. */
  tradeHindsight?: string[]
  /** Record chases under way this season ("On pace for 61 goals. The Florida
   *  Panthers record...: Pavel Bure's 59 in 2000–01."), biggest first, max 3. Additive. */
  recordChases?: string[]
  /** How he got here, when a trade (or a traded pick) brought him: one line. Additive. */
  tradeOrigin?: string
  teamId: string | null
  teamName: string | null
  /** Positions the player can play, with proficiency (natural first). */
  positions: PositionProficiencyView[]
  /** Team jersey colors as 0xRRGGBB ints — absent when player is a free agent. */
  teamColors?: { primary: number; secondary: number }
  handedness: 'L' | 'R'
  role: string
  condition: number
  morale: number
  form: number
  injury: Injury | null
  contract: ContractView | null
  /** Scout's view of remaining upside: 1–5 stars. */
  potentialStars: number
  personality: Array<{ label: string; value: number }>
  attributeGroups: AttributeGroupView[]
  composites: Array<{ label: string; value: number }>
  /** Current season first, then history. */
  seasons: Array<{
    year: number
    teamAbbr: string
    /** Current team id when the club resolves to a team in the world (NHL,
     *  affiliate, or any competition) — makes the row clickable. Absent for
     *  defunct/unmatched historical clubs. */
    teamId?: string
    /** Present on farm (AHL) season lines so the table can tag them. Absent = NHL. */
    league?: 'ahl'
    skater: SkaterSeasonLine | null
    goalie: GoalieSeasonLine | null
  }>

  /** The career table on one join of every book (careerRecordView.ts): seasons with their leagues, totals in this
   *  league only, clubs, playoffs, and the seasons no book has. */
  careerRecord?: CareerRecordView

  /** Career honours — pre-career honours imported from the source DB (no year)
   *  plus trophies won during this career (with a year). Shown as trophy badges
   *  on the History tab. Absent when none. */
  awards?: Array<{ award: string; year?: number }>
  /** His standing at every club where he earned one (current club first). */
  clubStatus?: PlayerClubStatusView[]
  /** Off-ice storylines about him, this season and last (docs/STORYLINES.md). */
  storylines?: import('@engine/story/storylines').StorylineView[]

  /**
   * A1: the career told as prose — FM-style, updating as the career happens,
   * and pre-populated from the imported database for a man who arrives with a
   * career already behind him. Paragraphs, in reading order.
   *
   * Every sentence is written by the content engine over facts the game has
   * actually recorded (src/engine/story/biography.ts). Absent when there is
   * nothing honest to say. Lives on the History tab, directly above the season
   * table that backs it.
   */
  biography?: string[]

  /** Round-number career milestones reached (e.g. "500 goals", "1,000 games",
   *  "50 shutouts") — the highest tier passed per category. FM-style career
   *  highlights. Absent when he hasn't reached a notable one. */
  careerAchievements?: string[]

  /** This season's average match rating (EHM "Avr", 0–10). Absent before he's
   *  played a game this season. */
  avgRating?: number

  /* ── Phase B additions (view-layer only, additive) ── */

  /** Six-axis radar model derived from composites. */
  radar: import('@engine/ratings/radar').RadarView
  /** Fog-aware personality and hidden-trait reads. */
  personalityReads: import('@engine/career/personalityRead').PersonalityReadView
  /** Bio fields (absent on fictional players). */
  bio: PlayerBioView
  /** Career honours block. */
  honours: PlayerHonoursView
  /** Extended contract block; null when player is a free agent. */
  profileContract: ProfileContractView | null
  /** The NHL club holding his signing rights (drafted or imported), when he's an amateur. Optional/additive. */
  rightsTeam?: { id: string; name: string; isYours: boolean }
  /** Rights held and never signed, on an amateur club or on none. Optional/additive. */
  unsignedPick?: boolean
  /** Signed to an entry-level deal and playing for his amateur club: who holds
   *  the contract and where that leaves him today, in plain words ("Returned to
   *  Everett for 2026-27"). Never present on an unsigned man. Optional/additive. */
  signedProspect?: { orgId: string; orgName: string; isYours: boolean; line: string }
  /** Where he was drafted, in one line ("Drafted 2027, round 3, 72nd overall,
   *  Pittsburgh"), or that he never was ("Undrafted"). Optional/additive. */
  draftLine?: string
  /** Which of our scouts found him: shown "Found by Erik Lind, Nov 2026".
   *  `when` is the month of his first report; `onStaff` = still ours (link to
   *  his profile). Absent when none of ours filed on him before the draft. Additive. */
  foundBy?: { scoutId: string; name: string; when: string; onStaff: boolean }
  /** The GM's own nights at a draft kid's games, and the next one he could go to (gmVisits.ts). Additive. */
  gmVisit?: GmVisitView
  /** What each of our scouts saw of a draft-age kid, and what he hasn't seen (scoutClues.ts). Additive. */
  scoutClues?: import('./scoutClues').ScoutClue[]
  /** Backing him as the GM's own man. Absent for anyone who can't be and never was. Additive. */
  myGuy?: MyGuyView
  /** Scout-generated prose report (fog-aware). */
  scoutReport: import('@engine/career/scoutReport').ScoutReportView
  /**
   * NHL analyst/pundit draft projection — the consensus board read on a
   * draft-relevant prospect (rank + projected ceiling role). Present only for
   * draft-eligible / on-the-radar young players; omitted for everyone else.
   */
  analystProjection?: string
  /** Analyst FULL-ordering draft rank (1-based, past the published board too).
   *  Present only for draft-eligible / re-entry prospects. */
  analystRank?: number
  /** Compact draft-standing label, e.g. "R1 · #11" or "R3 · #96" / "Undrafted proj.".
   *  Present only for draft-eligible / re-entry prospects. */
  analystDraftLabel?: string
  /** The draft class his ranking belongs to. Optional/additive. */
  draftClassYear?: number
  /** His rank on your scouts' board, once they have seen him. Optional/additive. */
  ourDraftRank?: number
  /**
   * The NHL draft analysts' PERCEIVED potential (1–5 stars) — the hype-inflated
   * consensus ceiling that drives the public draft board, kept separate from
   * `potentialStars` (your own scouts' grounded read). Lets the profile show
   * both reads side by side. Present only for draft-relevant prospects.
   */
  analystPotentialStars?: number
  /**
   * Your scouts' projected ceiling ROLE in plain hockey terms (e.g. "Top-pair D",
   * "Middle-six F", "Starter") from their grounded read — replaces the vague
   * "Prospect" projection label. Always present.
   */
  scoutsCeilingRole?: string
  /**
   * Your scouts' OWN draft read — can differ from the analyst consensus. Present
   * for draft-relevant prospects once your staff has seen enough of him.
   */
  scoutDraftRead?: { verdict: 'higher' | 'inline' | 'lower'; confidence: 'low' | 'medium' | 'high'; blurb: string }
  /**
   * "Shades of …" player comparison — closest established comparable in the DB
   * plus an auto-generated differentiator. Omitted at low knowledge or when no
   * suitable comparable exists.
   */
  scoutComp?: { names: string[]; ids: string[]; differentiator: string; summary: string }
  /**
   * Season bio write-up — narrative recap of what the player did this season.
   * Omitted before he has played a game.
   */
  seasonBio?: string
  /**
   * Living scouting report — the synthesized, always-present write-up that deepens
   * and shifts its verdict as our scouts' collective read sharpens. Replaces the
   * thin one-liner prose.
   */
  scoutSummary?: { paragraphs: string[]; confidence: 'low' | 'medium' | 'high' }
  /**
   * Composite prospect grade — weighs talent, our team's need + system fit,
   * position scarcity, risk and value into one letter (A+…F) with the pros/cons
   * the scouts weighed. Present for draft-relevant / scouted prospects.
   */
  prospectGrade?: {
    grade: 'A+' | 'A' | 'A-' | 'B+' | 'B' | 'B-' | 'C+' | 'C' | 'C-' | 'D' | 'F'
    score: number
    pros: string[]
    cons: string[]
  }
  /**
   * Formal end-of-season pre-draft edition of the report — present only for
   * draft-eligible prospects once the class is set (final ranking / offseason).
   */
  preDraftSummary?: { paragraphs: string[]; confidence: 'low' | 'medium' | 'high' }
  /**
   * Multi-scout panel: per-scout reads, consensus, dissent, NHL comp, boom/bust risk.
   * Only the scouts who have actually watched this player are included; omitted
   * entirely when no scout has seen an opponent (nothing to report).
   */
  scoutPanel?: import('@engine/career/multiScout').ScoutPanel
  /**
   * Staff-gathered mindset: plain-English thoughts on this player's outlook.
   * Present for own players always; present for scouted opponents when knowledge ≥ 40.
   * Absent (omitted) when knowledge < 40 and isOwn = false.
   */
  mindset?: import('@engine/career/playerMindset').MindsetView
  /** What he told you when you rang him, newest first. Own men only. */
  toldYou?: Array<{ story: string; text: string; on: string }>
  /**
   * What's on his mind: the dated things he remembers about how the club has
   * treated him (a benching, a broken promise, a new deal), strongest first,
   * each with how raw it still is. Own players only. Absent when nothing is.
   */
  moodFactors?: import('@engine/league/moraleMemory').MoodFactorView[]
  /**
   * Headline personality archetype (e.g. "Born Leader"). Present for own players
   * always; for opponents only once personality knowledge is reliable (≥50).
   * Absent (omitted) otherwise.
   */
  personalityType?: { label: string; blurb: string }
  /**
   * FM-style Overall Report: recommendation + pros/cons + ability/potential
   * stars + best role. Present for own players / sufficiently scouted opponents.
   */
  scoutVerdict?: import('@engine/career/scoutVerdict').ScoutVerdict
  /**
   * #73: EHM-style deployment read — how the coach should USE this skater
   * (role-suitability stars per bucket + a usage note), distinct from his innate
   * archetype. Present for own players / reliably scouted skaters; absent for
   * goalies and low-knowledge opponents.
   */
  deployment?: import('@engine/league/deployment').DeploymentProfile
  /**
   * Interview section: answered Q&A (deterministic from traits) + the questions
   * the GM hasn't asked yet. Present whenever the player can be interviewed.
   */
  interview?: InterviewView
  /** ISO date a sit-down interview is scheduled for (pending resolution). */
  interviewScheduled?: string
  /**
   * How well the player fits his team's current tactical system. Skaters only
   * (absent for goalies and players without team tactics).
   */
  systemFit?: {
    score: number; label: string; reason: string; styleLabel: string
    /** The one thing he brings to his coach's system ("Forechecking engine"), when it is a real edge. */
    specialty?: string
    /** What that looks like on the ice ("wins pucks back in their end"). */
    does?: string
    /** The system it is measured against ("Heavy Forecheck"). */
    systemName?: string
    /** How much the system's skills stand out from his all-round level: 'specialist' (plays above his rating in this system), 'fits', 'miscast' (plays below it). */
    edge?: 'specialist' | 'fits' | 'miscast'
    /** True when he is another club's player and the specialty is read against OUR coach's system. */
    forUs?: boolean
    /** Role fit, specialty and system fit in one verdict: what the sims play (systemFit.ts). Additive. */
    verdict?: SystemFitVerdictView
  }
  /**
   * EHM-style roster projection: where he slots on his NHL club now (Suggested
   * status) + his ceiling in roster terms (Projected status). Present for own
   * players / sufficiently scouted players whose club is known.
   */
  rosterProjection?: import('@engine/career/playerProjection').RosterProjection
  /**
   * How the read on this player has moved over time (rating/stars/knowledge
   * snapshots). Present when any history has accrued.
   */
  opinionTimeline?: import('@engine/career/opinionTracker').OpinionSnapshot[]
  /** FM-style trend of current ability after the last development pass. */
  overallTrend: 'up' | 'down' | 'steady'
  /** Trend of his projected ceiling (boom/bust drift). */
  potentialTrend: 'up' | 'down' | 'steady'
  /** His last summer if it was not a steady one (engine/league/devPath.ts): a breakout or a
   *  lost year and the lever behind it. Own organisation only, last two seasons. Additive. */
  devYear?: { year: number; kind: 'breakout' | 'stall'; reason: string; /** Which way his ceiling moved with it, when it did. */ ceiling?: 'up' | 'down'; /** Where he played the season before that summer. */ games?: number; league?: string }
  /** Optimism band on the ceiling in stars [lo, hi] — wide for unproven youth,
   *  narrowing to a point as he ages/proves out. */
  potentialBand: { lo: number; hi: number }
  /** How good the scouting read behind the potential range is (the range itself is
   *  potentialBand). Never a point: even a fully-scouted kid is a range. Additive. */
  potentialConfidence?: 'guess' | 'early' | 'fair' | 'strong' | 'proven'
  /**
   * #188: true when this player is on the user's own NHL club/org — gates the
   * GM-only role/trade-status controls on the profile.
   */
  isOwn: boolean
  /** C1: true when the GM has pinned him to his own watch list. */
  watched: boolean
  /** On the GM's Watching list (uncapped stash; every pin is on it too). Additive. */
  onWatching?: boolean
  /**
   * #188: the GM's declared squad status (key player, core, prospect, …) and a
   * plain-English label for it. Absent = unassigned. Only meaningful/settable for
   * own players.
   */
  squadStatus?: import('@domain/player').SquadStatus
  squadStatusLabel?: string
  /** #188: the GM's trade posture — untouchable / available / listed. Absent = default. */
  tradeStatus?: import('@domain/player').TradeStatus
  /**
   * #186: no-trade-clause state for the GM's own player. `hasNtc` when the
   * contract carries a clause; `ntcWaived` once his agent has signed off on a
   * move anywhere; `tradeAcceptTeams` the specific clubs he'd accept (a partial
   * waive). Present only for own players who hold a clause.
   */
  hasNtc?: boolean
  ntcWaived?: boolean
  tradeAcceptTeams?: Array<{ teamId: string; name: string }>
  /**
   * #188: leadership read for captaincy decisions — his leadership rating and
   * whether he currently wears a letter (C / A). Present for own players.
   */
  leadershipRating?: number
  captaincy?: 'C' | 'A' | null
  /**
   * The facts the player Actions menu gates on (who holds him, the calendar,
   * the engine's own windows). The menu never guesses a rule the engine
   * enforces; it reads it here. Additive, optional: absent = gate conservatively.
   */
  actionFacts?: PlayerActionFacts
  /** Goalies who have played this season: how sure of himself he is, in words, and why. Additive. */
  goalieMind?: GoalieMindView
  /** What has stayed with him for good (engine/league/lastingMarks.ts). Additive; absent = nothing. */
  marks?: PlayerMarkView[]
  /** Set on a retired man only: what he wants now, and any job he holds. Additive. */
  retiree?: RetireeProfileView
  /**
   * His last games this season, oldest first (up to 15). Feeds the profile's
   * Recent Form chart. Absent before his first game of the season.
   */
  recentGames?: PlayerGameLogEntry[]
}

/** A game played outdoors (engine/league/outdoorGames.ts). */
export interface OutdoorView {
  kind: 'newYear' | 'february'
  venue: 'ballpark' | 'stadium'
  /** The weather: only once the game is close, and after it. */
  tempC?: number
  sky?: 'clear' | 'cloud' | 'snow'
}

/** One lasting mark: what he carries, and the event that gave it to him. */
export interface PlayerMarkView {
  kind: import('@engine/league/lastingMarks').MarkKind
  why: import('@engine/league/lastingMarks').MarkWhy
  /** "2027-28". */
  season: string
  /** The club he did it for (a trade: the club that sent him away), by nickname. */
  team: string
  opponent?: string
  n?: number
}

/** How sure of himself a goalie is (engine/league/goalieConfidence.ts). Words and his own box scores, never a rating. */
export interface GoalieMindView {
  level: import('@engine/league/goalieConfidence').ConfidenceLevel
  /** What put him there; absent when nothing stands out. */
  why?: import('@engine/league/goalieConfidence').ConfidenceWhy
  /** The nights the reason covers, and his line over them. */
  nights: number
  savePct: number
  goalsAgainst: number
  shotsAgainst: number
  /** His last opponent's nickname. */
  opponent?: string
}

/** One game in a player's recent-form log. */
export interface PlayerGameLogEntry {
  gameId: string
  /** ISO date of the game. */
  date: string
  opponentId: string
  opponentAbbr: string
  home: boolean
  /** His club's goals / the opponent's goals. */
  gf: number
  ga: number
  goals: number
  assists: number
  plusMinus: number
  /** Seconds. */
  toi: number
  /** Goalie lines (0 for skaters). */
  saves: number
  shotsAgainst: number
  goalsAgainst: number
  /** The EHM-style 0–10 match rating the sim gave him for this game. */
  rating: number
  playoff?: boolean
  /** True while the box score is still on file (user-club games only). */
  hasBoxScore?: boolean
}

/** Facts the player Actions menu gates on (see PlayerProfileView.actionFacts). */
export interface PlayerActionFacts {
  phase: 'regularSeason' | 'playoffs' | 'offseason'
  /** Trades can be proposed today. */
  tradingOpen: boolean
  /** Why not, when they can't ("The trade deadline has passed"). */
  tradeClosedReason?: string
  /** On the user's NHL roster. */
  onNhlRoster: boolean
  /** On the user's AHL affiliate. */
  onFarm: boolean
  /** The club one level under the farm: he is there (and can come back), or may he go. Absent when neither fits. */
  lowerFarm?: { club: string; there: boolean; open: boolean; reason?: string }
  /** Club-less, in the free-agent pool. */
  freeAgent: boolean
  /** Another NHL club that holds him (directly or on its AHL affiliate): the
   *  partner a trade offer for him goes to. Absent for own / unattached men. */
  tradePartnerId?: string
  /** Draft-eligible and not yet drafted. */
  draftProspect: boolean
  /** Which contract talks the engine would open today, or null. */
  contractTalks: 'resign' | 'freeAgent' | 'extension' | 'entryLevel' | null
  /** A first contract applies to him: can it be offered today, and if not why. */
  entryLevel?: { open: boolean; reason?: string; rightsHeld: boolean; signed: boolean; leftUnsigned: boolean }
  /** Holds a no-move clause: he can't be sent down. */
  noMove?: boolean
  /** Why talks can't open, when they can't. */
  contractTalksReason?: string
  /** Sending him down runs him through waivers. */
  needsWaivers: boolean
  /** A signed teenager on a major-junior ticket: the minors are closed to him
   *  until twenty, so "down" is back to this junior club. Optional/additive. */
  juniorTicket?: { club: string }
  /** Buyout window open for him today. */
  buyoutOpen: boolean
  buyoutClosedReason?: string
  /** Dead cap per season if bought out, and for how many seasons. */
  buyoutDeadCapPerYear?: number
  buyoutDeadCapYears?: number
  /** His individual practice focus (own org), absent = team default. */
  trainingFocus?: string
  /** On the GM's scouting shortlist. */
  shortlisted?: boolean
  /** An unsigned free agent nobody holds: can he come to our training camp on
   *  a tryout (pro or amateur), is he invited, and if not open, why. Additive. */
  campInvite?: { invited: boolean; open: boolean; kind: 'pro' | 'amateur'; reason?: string }
}

/** A notable retiree recorded in a club's legends registry. */
export interface ClubLegend {
  playerId: string
  name: string
  faceId?: string
  position: string
  retiredYear: number
  /** Peak overall reached while a known player. */
  peakOverall: number
  /** One-line career summary. */
  blurb: string
  /** "Where are they now" — e.g. "Retired" or "Head Coach, <team>". */
  status: string
}

export interface TeamLegendsView {
  teamId: string
  teamName: string
  legends: ClubLegend[]
}

/** One answered interview question. */
export interface InterviewAnswerView {
  questionId: string
  prompt: string
  trait: string
  answer: string
  reveal: string
}

export interface InterviewView {
  answers: InterviewAnswerView[]
  available: { id: string; prompt: string }[]
}

/** Compare-radar response: both players' RadarViews plus key stats. */
export interface CompareRadarView {
  playerA: {
    playerId: string
    name: string
    position: Position
    overall: number
    radar: import('@engine/ratings/radar').RadarView
    skater: SkaterSeasonLine | null
    goalie: GoalieSeasonLine | null
  }
  playerB: {
    playerId: string
    name: string
    position: Position
    overall: number
    radar: import('@engine/ratings/radar').RadarView
    skater: SkaterSeasonLine | null
    goalie: GoalieSeasonLine | null
  }
}

/* ────────────────────────── tactics / lines ────────────────────────── */

export interface LineSlotView {
  /** 'LW' | 'C' | 'RW' | 'LD' | 'RD' | 'G' */
  slot: string
  player: PlayerBadge | null
  /** His System Fit under our coach, in the job he has now (skaters). Additive. */
  systemFit?: SystemFitVerdictView
}

export interface LinesView {
  shootoutOrder?: string[]
  shootoutSkaters?: Array<{ id: string; name: string; position: string; number: number | null; goals: number }>
  forwards: LineSlotView[][]
  defensePairs: LineSlotView[][]
  goalies: LineSlotView[]
  powerPlayUnits: LineSlotView[][]
  penaltyKillUnits: LineSlotView[][]
  /** Healthy roster not currently in any even-strength line. */
  scratches: PlayerBadge[]
  /** Human-readable validation problems ("L3 has no centre", "injured player on PP1"). */
  issues: string[]
}

/** Synergy result for one forward line or defence pair. */
export interface LineSynergyView {
  /** 0–100 complementarity score. */
  score: number
  /** 0.97–1.03 multiplier that composes with chemistryModifier in the sim. */
  multiplier: number
  /** Human-readable explanations for the score. */
  notes: string[]
  /** docs/ROLES.md: the one reason that explains the line (its worst hole, or
   *  its best asset). `key` → i18n `chem.<key>`. Optional/additive. */
  why?: { key: string; vars?: Record<string, string>; text: string; bad?: true }
  /** The single role change that helps it most, when one gains 5+ points. Optional/additive. */
  fix?: { playerId: string; name: string; role: string; stars: number; toScore: number }
  /** What the unit's chemistry (the mix and the time together) is worth over a season, in goals. Optional/additive. */
  goals?: number
  /** Games the men have had together (0-50 count), whether that is all it gives, and who gets on or feuds. Optional/additive. */
  together?: { games: number; settled: boolean; tie?: { kind: 'friendship' | 'mentorship' | 'feud'; a: string; b: string } }
}

/** Coach-style suggestion payload on the Tactics screen. */
export interface CoachSuggestionView {
  styleLabel: string
  rationale: string[]
  /** The fields that would change if the user accepts the suggestion. */
  suggestedTactics: Partial<TeamTactics>
}

/** How well the current tactics fit the roster. */
export interface StyleFitView {
  /** 0–100 fit score. */
  fit: number
  /** Actionable advice to improve the match. */
  advice: string[]
}

export interface TacticsView {
  tactics: TeamTactics
  lines: LinesView
  /** Names of the GM's saved line-board presets (for the load dropdown). */
  lineSetups?: string[]
  /** Current line-management mode for the user's club. */
  lineManagementMode?: 'coach' | 'fillGaps'
  /**
   * Per-forward-line synergy (parallel to lines.forwards).
   * Index i corresponds to lines.forwards[i].
   */
  lineSynergies: LineSynergyView[]
  /**
   * Per-defence-pair synergy (parallel to lines.defensePairs).
   * Index i corresponds to lines.defensePairs[i].
   */
  pairSynergies: LineSynergyView[]
  /** Style suggestion from teamStyleFit. */
  coachSuggestion: CoachSuggestionView
  /** How well the current tactics match the roster. */
  styleFit: StyleFitView
  /**
   * #154: what this board is worth, in standings points. Each figure comes from
   * a lever the audit measured against tens of thousands of mirror games (see
   * docs/LEVER-AUDIT.md), interpolated onto the club's own players. Optional —
   * absent on views built before the receipt existed.
   */
  receipts?: import('@engine/league/leverReceipts').LeverReceipts
  /** Up to three exact swaps the assistant would make; empty when he has nothing. Additive. */
  assistantCalls?: AssistantCall[]
}

export type AssistantCall = import('@engine/league/assistantCalls').AssistantCall

/** Sent UI → worker to apply the coach's tactical suggestion to the user team. */
export interface ApplyCoachSuggestionRequest {
  /** Fields from CoachSuggestionView.suggestedTactics — merged onto current tactics. */
  suggestedTactics: Partial<TeamTactics>
}

/** Sent UI → worker to overwrite even-strength + special-teams deployment. */
export interface LinesUpdate {
  shootoutOrder?: string[]
  forwards: string[][]
  defensePairs: string[][]
  goalies: string[]
  powerPlayUnits: string[][]
  penaltyKillUnits: string[][]
}

/* ────────────────────────── schedule / standings / stats ────────────────────────── */

export interface ScheduleEntryView {
  gameId: string
  day: number
  date: string
  opponentTeamId: string
  opponentName: string
  opponentAbbr: string
  home: boolean
  /** Null until played. */
  result: (GameResult & { won: boolean }) | null
  isNext: boolean
  /** Set when it is played outside. Additive. */
  outdoor?: OutdoorView
}

export interface ScheduleView {
  entries: ScheduleEntryView[]
}

export interface StandingsView {
  /** League-wide table, best first. */
  overall: StandingRowView[]
  /** `lines` only under promotion and relegation: the places after which the table is ruled off, and what each means. */
  conferences: Array<{ name: string; rows: StandingRowView[]; lines?: Array<{ after: number; is: 'up' | 'playoffs' | 'down' }> }>
  divisions: Array<{ name: string; conferenceName: string; rows: StandingRowView[] }>
}

export interface LeaderRowView extends PlayerBadge {
  teamAbbr: string
  gamesPlayed: number
  /** The stat being ranked, already rounded for display. */
  value: number
}

/* ──── wider-world competitions (#95) ──── */

export interface CompetitionStandingRowView {
  teamId: string
  abbreviation: string
  name: string
  gamesPlayed: number
  wins: number
  losses: number
  overtimeLosses: number
  points: number
  goalsFor: number
  goalsAgainst: number
  colors: { primary: number; secondary: number }
}

export interface CompetitionScorerRowView {
  playerId: string
  name: string
  teamId: string
  teamAbbr: string
  gamesPlayed: number
  goals: number
  assists: number
  points: number
}

/** A notable player or prospect playing in a competition (scout-flavoured). */
export interface CompetitionNotableView {
  playerId: string
  name: string
  teamId: string
  teamAbbr: string
  position: string
  age: number
  /** Current ability stars (0.5–5). */
  currentStars: number
  /** Projected ceiling stars (0.5–5). */
  potentialStars: number
}

export interface CompetitionView {
  id: string
  name: string
  abbrev: string
  nation: string
  tier: 'active' | 'simulated' | 'background'
  /** NHL-equivalency strength factor (0–1; NHL = 1). */
  strength: number
  /** 1 = strongest of the world competitions (by NHLe strength). */
  strengthRank: number
  teamCount: number
  playerCount: number
  standings: CompetitionStandingRowView[]
  /** Top scorers (simulated tier only; empty for background leagues). */
  scorers: CompetitionScorerRowView[]
  /** Best established players by current ability. */
  notables: CompetitionNotableView[]
  /** Top young prospects (U23) by projected ceiling. */
  prospects: CompetitionNotableView[]
}

export interface CompetitionsView {
  competitions: CompetitionView[]
}

/* ──── international (national-team power rankings) ──── */

export interface NationView {
  nation: string
  /** Power ranking, 1 = strongest national pool. */
  rank: number
  /** 0–100 strength rating (avg current ability of the best ~23). */
  rating: number
  /** Total players of this nationality across the world DB. */
  playerCount: number
  /** Nation-page profile fields. */
  capital: string
  continent: string
  languages: string[]
  /** Leagues based in this nation (its competitions), strongest first. */
  topLeagues: Array<{ id: string; abbrev: string; name: string; level: number; strength: number }>
  /** Notable clubs based in this nation. */
  majorClubs: Array<{ teamId: string; abbreviation: string; name: string; leagueAbbr: string }>
  /** Best players of this nation (reuses the scout-flavoured notable row). */
  topPlayers: CompetitionNotableView[]
  /** Best youth players (U18) of this nation. */
  topYouth: CompetitionNotableView[]
  /** Selected senior national team (best available, 14F/7D/2G). */
  seniorSquad: CompetitionNotableView[]
  /** Selected U20 (World Juniors) team. */
  u20Squad: CompetitionNotableView[]
}

export interface WorldJuniorsStandoutView {
  playerId: string
  name: string
  nation: string
  teamAbbr: string
  position: string
  stars: number
  /** #48/P5: this standout is one of YOUR org's prospects (rights held / on a
   *  farm roster) — the story hook that makes the tournament yours to follow. */
  isYours?: boolean
}

export interface WorldJuniorsView {
  gold: string | null
  silver: string | null
  bronze: string | null
  /** Projected final placings (rank order), with pool strength. */
  standings: Array<{ nation: string; rating: number; finish: number }>
  allStars: WorldJuniorsStandoutView[]
  /** #48/P5: your org's own prospects on the all-tournament team (subset of
   *  allStars, for the "your prospects on show" callout). */
  yours?: WorldJuniorsStandoutView[]
}

export interface InternationalView {
  nations: NationView[]
  /** Projected World Juniors (U20) medal table + all-stars, or null if the pool
   *  is too thin to contest. */
  worldJuniors: WorldJuniorsView | null
}

/* ──── NHL analyst draft rankings (the season's evolving consensus board) ──── */

export interface DraftRankRowView {
  rank: number
  playerId: string
  name: string
  teamId: string
  teamAbbr: string
  /** Full club name (e.g. "Penn State Nittany Lions") for a readable label. */
  teamName?: string
  leagueAbbr: string
  /** NCAA class year (1 freshman … 4 senior) when he plays college hockey. Additive. */
  collegeClass?: number
  nation: string
  position: string
  age: number
  /** 'eligible' (17–18) | 'reentry' (19–20 undrafted) | 'radar' (14–16 watch). */
  eligibility: 'eligible' | 'reentry' | 'radar'
  currentStars: number
  potentialStars: number
  /** Analyst rank movement vs the previous phase's board (+ rose, − slid).
   *  Present on the analyst rankings from mid-season on; omitted at preliminary. */
  movement?: number
  /** NHLe projection: probability (0–100) he becomes a regular NHLer. Skaters only. */
  pNHLer?: number
  /** NHLe projection: probability (0–100) he becomes an impact/"star" player. Skaters only. */
  pStar?: number
  /** Raw perceived ceiling (0–100) behind the analyst stars — used to derive the
   *  analysts' projected role consistently with their ranking. */
  perceivedCeiling?: number
  /** The PUBLIC board's projection in words ("Top-six F", "2nd-pair D").
   *  Deliberately coarse: the published book gives you a rank and a role, it does
   *  not hand you a ceiling grade. Star potential is your own department's product
   *  and is only shown where your staff has actually filed (C5). */
  analystRole?: string
  /** Highlights desk moment ids of his goals in his own league this season, newest first (Tape button). Additive. */
  tape?: string[]
  /** The public book's "Shades of …" comparable: the closest established player
   *  in the database by style (real names under a real-roster mod). Ranked rows only. */
  comp?: { name: string; id: string }
}

/** A row on YOUR scouts' board — the consensus rank vs your staff's rank. */
export interface ScoutBoardRowView extends DraftRankRowView {
  /** Where the analyst/media consensus has him. */
  consensusRank: number
  /** Rank movement on your board (consensusRank − yourRank; + = you're higher). */
  movement: number
  /** 'higher' | 'inline' | 'lower' relative to the consensus board. */
  verdict: 'higher' | 'inline' | 'lower'
  /** Whether your staff has actually seen enough of him to hold an opinion. */
  seen: boolean
  /** One sentence saying the agreement/disagreement with the public board in
   *  words, and why — so a high potential grade sitting next to a ▼ reads as a
   *  scouting position rather than a contradiction (E2). */
  note: string
  /** On a scout's own board: where the staff consensus has him. Additive. */
  staffRank?: number
  /** The pre-draft war room's call on him (locked at the top, moved up, off the board). Additive. */
  warRoom?: 'locked' | 'boosted' | 'dnd'
  /** Staff board: every scout who saw him, where he'd put him on the whole
   *  board and why, highest first. Additive. */
  splits?: ScoutSplitView[]
  /** Staff board: the room's split in one line when two scouts are far apart,
   *  e.g. "Lindqvist has him 9th, Bergstrom 31st". Additive. */
  split?: string
  /** Staff board: how far the scouts' eyes moved him off the department value
   *  (value points, + = the room is higher). Additive. */
  roomLean?: number
  /** Our read's range (low/high end, stars) and how good it is. Additive. */
  potentialLoStars?: number
  potentialHiStars?: number
  potentialConfidence?: 'guess' | 'early' | 'fair' | 'strong' | 'proven'
}

/** One scout's take on a prospect on the staff board. */
export interface ScoutSplitView {
  scoutId: string
  scoutName: string
  /** Where he would put him on the whole board. */
  rank: number
  /** His one-line reason (from his eye), or a plain line when he sees him with the room. */
  reason: string
  /** His lean on the kid (value points, + = higher than the department). Additive. */
  lean?: number
}

/** One draft's calls on file (the scout track record and the reveal). */
export interface DraftCallsEntryView {
  year: number
  /** The public top 20 on draft morning. */
  publicTop: string[]
  /** Each scout's own top 20 on draft morning. */
  scouts: Array<[string, string[]]>
  /** Each scout's whole-board rank on every kid he saw (scoutReveal.ts). Additive. */
  boards?: Array<[string, Array<[string, number]>]>
  /** The public book's rank on those kids and the top of the class. Additive. */
  publicRanks?: Array<[string, number]>
  /** Our picks from this class: [playerId, overall]. Additive. */
  ourPicks?: Array<[string, number]>
  /** The "Two years on" mail has gone out. Additive. */
  revealed?: boolean
}

/** One of our scouts' calls on a prospect, as filed (scoutFinds.ts). */
export interface ScoutCreditCallView {
  scoutId: string
  /** His name when he made the call (he may have left since). */
  name: string
  /** Season year of the call (draft year for board calls). */
  year: number
  /** His whole-board rank and the public book's, on draft morning. */
  rank?: number
  book?: number
  /** He argued it in the pre-draft war room. */
  warRoom?: boolean
  /** The grade on his first report (finds only). */
  grade?: 'A+' | 'A' | 'B' | 'C'
  /** ISO date of his first report (finds only). */
  date?: string
}

/** Scout credit on one prospect: who found him, who pushed him, who was down
 *  on him. Serialized additively in the save; old saves carry none. */
export interface ScoutCreditEntryView {
  playerId: string
  /** The first of our scouts to file a report on him. */
  found?: ScoutCreditCallView
  /** Had him well above the public book, or argued for him in the war room. */
  pushed?: ScoutCreditCallView[]
  /** Had him well below the public book, or argued against him in the war room. */
  down?: ScoutCreditCallView[]
  /** He has been seen in a top-six / top-four / starter's role in the league
   *  (latched once seen, so a late decline does not erase it). */
  top?: boolean
  /** The GM put his own name beside him (myGuy.ts): the draft class, the day, our
   *  board and the book's rank then, and what the scouts said. Additive. */
  backed?: { year: number; date: string; rank?: number; book?: number; takes: import('./myGuy').BackTake[] }
  /** He has been on file while it was still too early to judge: only then is his verdict news. Additive. */
  early?: true
  /** The payoff mail on him went out. Additive. */
  told?: true
}

/** The GM in the stands: his nights at one kid's games (PlayerProfileView). */
export interface GmVisitView {
  /** Nights he can still get away this season. */
  left: number
  /** The kid's next game, when there is one this season. */
  next?: { dateISO: string; line: string }
  /** He is going to it. */
  booked?: true
  /** What he saw, latest first: the counted line and who sat beside him. */
  nights: string[]
}

/** The GM and one kid he may back (PlayerProfileView). */
export interface MyGuyView {
  /** 'open' = he can be backed; 'full' = both of this class's backings are used;
   *  'backed' = his man, still undrafted; 'filed' = his man, drafted since. */
  state: 'open' | 'full' | 'backed' | 'filed'
  /** The draft class it counts for. */
  year: number
  /** Backings still free in this class. */
  left: number
  /** The kids already backed in this class ('full' only). */
  others?: Array<{ playerId: string; name: string }>
  /** What the scouts said when he was backed. */
  takes?: import('./myGuy').BackTake[]
  /** How it has gone since, in one line ("Montreal took him 14th in 2027. 41 games in the league"). */
  line?: string
}

/** Draft night: a kid we want, and who picking before us may take him. */
export interface DraftWantedView {
  playerId: string
  name: string
  position: Position
  /** The GM backed him. */
  myGuy?: true
  /** Why he is here: "Your man", "Next on our plan", "Top of our board". */
  why: string
  /** Clubs that pick before our next turn. */
  before: number
  /** Our next pick (the one after this when we are on the clock). */
  nextPick: number
  rivals: import('./myGuy').RivalWord[]
  /** The pick that gets us in front of the first club that worries us, with a package the chart covers. */
  jump?: { teamId: string; teamAbbr: string; label: string; detail: string; givePicks: string[]; receivePicks: string[] }
}

/** One row of a scout's Finds: a kid, his part in it, and how it turned out. */
export interface ScoutCreditRowView {
  playerId: string
  name: string
  /** His part: found him first, pushed him, or was down on him. */
  part: 'found' | 'pushed' | 'down'
  /** His part in words ("Found him, Nov 2026", "Had him 34th, the book 81st"). */
  partLine: string
  /** "2027, round 5 (140th), Boston" / "Draft-eligible" / "Went undrafted". */
  draftLine: string
  /** What became of him ("212 games, a top-six forward with Boston"). */
  nowLine: string
  /** find/topFind = his call came good; miss = he sold him and he busted;
   *  wrongDown/rightDown = he was down on him; faded = found, not sold, didn't
   *  make it; pending = too early to judge. */
  verdict: 'find' | 'topFind' | 'miss' | 'wrongDown' | 'rightDown' | 'faded' | 'pending'
  /** The chip ("Top find", "Miss", "Too early"). */
  verdictLabel: string
}

/** A scout's record on finds (ScoutProfileScreen "Finds"). */
export interface ScoutCreditView {
  /** One line: "3 finds, 1 miss in 4 drafts." */
  line: string
  finds: number
  misses: number
  /** Kids he was down on who made it. */
  wrongDown: number
  pending: number
  drafts: number
  rows: ScoutCreditRowView[]
}

/** How a scout's past draft boards have aged (the scout track record). */
export interface ScoutTrackRecordView {
  /** Plain verdict, e.g. "Sharp: 7 of his top 20 from 2026 are pros (public board: 5)". */
  line: string
  /** Classes old enough to judge (drafted two or more seasons ago). */
  classesJudged: number
  /** His top-20 calls who are NHL regulars now, across judged classes. */
  hits: number
  /** Same count for the public board's top 20 of the same classes. */
  publicHits: number
  /** Classes on file still too young to judge. */
  pending: number
  /** The reveal: his whole-board order against the truth two seasons on,
   *  next to the book's. Absent until a class is judged. Additive. */
  trust?: 'trust' | 'book' | 'check'
  /** "Trust his eye" / "About the book" / "Check his work". Additive. */
  trustLabel?: string
  /** Places a kid better (+) or worse (−) than the book. Additive. */
  edge?: number
  /** His best and worst named calls, one line each. Additive. */
  calls?: string[]
}

export interface DraftRankingsView {
  /** preliminary | midseason | final. */
  phase: 'preliminary' | 'midseason' | 'final'
  /** Human label, e.g. "Mid-season ranking". */
  phaseLabel: string
  /** Draft year these prospects are eligible for. */
  draftYear: number
  /** The draft board proper — draft-eligible + re-entry, analyst-ranked. */
  rankings: DraftRankRowView[]
  /** Younger talent (14–16) YOUR SCOUTS have actually watched. Gated on a real
   *  read (C5): a pre-filled list of the next two classes' best kids, sorted by
   *  ceiling, was the single biggest way the game did the scouting for you. */
  radar: DraftRankRowView[]
  /** How many U17s exist that nobody in your building has watched — the size of
   *  the work still to do. */
  radarUnseen: number
  /** How much of the eligible class your department has filed a real read on. */
  classCoverage: { filed: number; total: number; pct: number }
  /** Kids the GM has backed in this class (playerIds). Additive. */
  myGuys?: string[]
  /** YOUR scouts' own board — the staff consensus, re-ranked by what they've seen. */
  scoutBoard: ScoutBoardRowView[]
  /** Per-scout boards — each individual scout's ranking (their own bias/variance). */
  /** Each scout's OWN ranking: only prospects he personally watched, on his
   *  own read. `seenCount` and `trackRecord` are additive. */
  scoutBoards: { scoutId: string; scoutName: string; rows: ScoutBoardRowView[]; seenCount?: number; trackRecord?: ScoutTrackRecordView; eye?: ScoutEyeView; leanedOn?: boolean }[]
  /** Analyst FULL-ordering rank (1-based) for every eligible prospect — past the
   *  published top board too, so off-board prospects get a concrete "Nth-round"
   *  projection. playerId → rank. */
  fullRankById: Record<string, number>
}

export interface StatsView {
  points: LeaderRowView[]
  goals: LeaderRowView[]
  assists: LeaderRowView[]
  /** Min-games-qualified goalie boards. */
  savePct: LeaderRowView[]
  goalsAgainstAvg: LeaderRowView[]
  wins: LeaderRowView[]
}

/* ──── full league statistics table (sortable/filterable) ──── */

export interface LeagueSkaterStatRow {
  playerId: string
  name: string
  teamAbbr: string
  position: Position
  age: number
  rookie: boolean
  gp: number
  goals: number
  assists: number
  points: number
  plusMinus: number
  pim: number
  shots: number
  /** Shooting % (0–1). */
  shootingPct: number
  /** Average time on ice per game, seconds. */
  atoi: number
  ppGoals: number
  ppAssists: number
  ppPoints: number
  /** #175: shorthanded points (goals + assists). Optional/additive. */
  shPoints?: number
  /** #175: PP / PK time on ice per game (seconds). Optional/additive. */
  ppToiPerGame?: number
  pkToiPerGame?: number
  hits: number
  blocks: number
  takeaways: number
  giveaways: number
  /** Mean game rating (1–10), or null if never rated. */
  avgRating: number | null
}

export interface LeagueGoalieStatRow {
  playerId: string
  name: string
  teamAbbr: string
  age: number
  rookie: boolean
  gp: number
  wins: number
  losses: number
  savePct: number
  gaa: number
  shutouts: number
  saves: number
  shotsAgainst: number
  avgRating: number | null
  /** Goals he scored himself: there only when he has one. Additive. */
  goals?: number
}

/** Response to 'getLeagueStatTable' — every NHL player's season line. */
export interface LeagueStatTableView {
  skaters: LeagueSkaterStatRow[]
  goalies: LeagueGoalieStatRow[]
  /** The user club's abbreviation (for the "My club" filter). */
  userTeamAbbr: string
}

/* ────────────────────────── team player stats ────────────────────────── */

/** One row in the Team > Statistics tab — one rostered player's season line. */
export interface TeamPlayerStatRow {
  playerId: string
  name: string
  position: Position
  age: number
  /** Skater season line (null for goalies). */
  skater: SkaterSeasonLine | null
  /** Goalie season line (null for skaters). */
  goalie: GoalieSeasonLine | null
}

export interface TeamPlayerStatsView {
  teamName: string
  skaters: TeamPlayerStatRow[]
  goalies: TeamPlayerStatRow[]
}

/* ────────────────────────── trades ────────────────────────── */

export interface PickAssetView {
  /** Stable key, e.g. "2026-r1-t3". */
  id: string
  year: number
  round: number
  originalTeamAbbr: string
  label: string
  /** Perri-curve value on the 0–100 scale (rounded to 1 decimal). */
  value: number
  /** The overall number, once that draft's order is known (the label carries
   *  it too: "2028 1st · 6th overall"). Additive (2026-12). */
  overall?: number
  /** Provenance: the ORIGINAL team's abbr when this pick was acquired via trade
   *  (mirrors the draft board's "VAN 1st (via MTL)"). Absent for own picks. */
  viaAbbr?: string
  /** True when the pick still belongs to its original team (not acquired). */
  isOwnPick?: boolean
  /** Human-readable factors behind `value`, for the builder's hover breakdown. */
  drivers?: ValueDriver[]
  /** Where it lands in its draft (overall number, known or projected), for the
   *  tier words ("Late 1st"). Additive 2026-12-20 (docs/VALUE.md §4). */
  pickSlot?: number
}

/** Where a tradeable player sits in the organisation. `nhl` = on the big club's
 *  roster; `ahl` = with the AHL affiliate; `junior` = a rights-held prospect
 *  still playing junior / Europe / college. Futures are assets too — a GM has to
 *  be able to sell and buy them (playtest A4). */
export type TradeAssetClass = 'nhl' | 'ahl' | 'junior'

/** Org placement of a tradeable player (additive; absent reads as `nhl`). */
export interface TradeAssetOrigin {
  assetClass?: TradeAssetClass
  /** The club he actually suits up for when he isn't on the NHL roster. */
  clubAbbr?: string
}

/** Value fields attached to a tradeable player row (additive to PlayerBadge). */
export interface TradeValued {
  /** This player's trade value in the same points the AI weighs (rounded 1dp).
   *  For unscouted opponents it's your staff's estimate — see `valueEstimated`. */
  tradeValue?: number
  /** True when `tradeValue` is a fog-of-war estimate, not exact. */
  valueEstimated?: boolean
  /** Human-readable factors behind `tradeValue`, for the builder's hover. */
  valueDrivers?: ValueDriver[]
  /** Ceiling as 0–5 stars (half steps): exact for your own organisation, your
   *  scouts' read for anyone else. Additive (2026-10-31). */
  potentialStars?: number
  /** Young and without an NHL record: his tier reads in prospect words
   *  ("Top prospect"). Additive 2026-12-20 (docs/VALUE.md §4). */
  prospect?: boolean
}

export interface TradeSideView {
  teamId: string
  teamName: string
  teamAbbr: string
  /** `kept`: dollars a year of his cap hit the club sending him keeps paying. */
  players: Array<PlayerBadge & TradeValued & TradeAssetOrigin & { salary: number; yearsRemaining: number; kept?: number }>
  picks: PickAssetView[]
}

export interface TradeOfferView {
  offerId: string
  /** What the user receives / gives up. */
  receive: TradeSideView
  give: TradeSideView
  /** AI's one-line pitch. */
  message: string
  /** The rival GM's name — he's a person with a persona, not "the front office". */
  gmName?: string
  /** The same offer as he'd put it to you on the phone: first person, naming the
   *  man he wants and what he's offering. `message` is card prose. Optional. */
  spoken?: string
  expiresOnDay: number
  /** When the offer really lapses, in words (loop audit F4). In season a
   *  standing offer is answered by the AGM on the next Continue, whatever its
   *  nominal clock says, so the card says exactly that. */
  expiryLabel?: string
  /** His answer to an offer the GM made himself: it holds the calendar until
   *  answered. Additive (2026-12). */
  counter?: boolean
  /** Why this deal cannot be completed RIGHT NOW (cap room, roster limit), in
   *  plain English. The offer stays on the desk — the club could shed salary and
   *  make it legal — but Accept must be disabled while this is set. Absent when
   *  the deal is completable. */
  blockedReason?: string
  /** Deadline day: the caller's need, as a fact ("Need: a third-pair defenceman.
   *  Kelly is hurt."), and when he rang. Additive. */
  reason?: string
  calledAt?: string
}

/** UI → worker proposal: asset ids only. */
export interface TradeProposal {
  partnerTeamId: string
  givePlayerIds: string[]
  givePickIds: string[]
  receivePlayerIds: string[]
  receivePickIds: string[]
  /** Salary kept, by player id: dollars a year of his cap hit that the club
   *  sending him goes on paying until the contract ends. Additive (2026-12-23). */
  retain?: Record<string, number>
}

export interface TradeEvaluation {
  /** #184: 'pending' — the GM took it under advisement; the real answer (accept /
   *  counter / fell-through) arrives by inbox after a day or two of deliberation.
   *  Only a clear non-starter (NTC / cap / lowball) still returns 'reject' instantly. */
  verdict: 'accept' | 'reject' | 'counter' | 'pending'
  /** AI's reasoning, shown to the user. */
  message: string
  /** Present when verdict is 'counter'. */
  counter: TradeOfferView | null
}

/** Your OWN assistant GM's live read as you build a package (EHM-style). Advice
 *  from your side of the table — is this good value for us, any practical flags.
 *  Not the other club's answer; just your staff talking. */
export interface TradeAssessmentView {
  /** Your assistant GM's name (falls back to "Assistant GM"). */
  agmName: string
  /** One line of in-character advice. */
  line: string
  /** Sentiment bucket for styling. */
  tone: 'love' | 'good' | 'fair' | 'caution' | 'lopsided' | 'blocked' | 'empty'
  /** 0–1 share of the total value your side GIVES UP — for a balance gauge.
   *  Present only when both sides carry value (omitted when empty/blocked). */
  giveShare?: number
  /** 0–1 share your side RECEIVES (giveShare + receiveShare ≈ 1). */
  receiveShare?: number
}

/** The partner GM's NON-BINDING reaction when you "gauge interest" before
 *  officially proposing. A warm read is NOT an acceptance — a real offer still
 *  gets slept on for a few days and may come back as accept / counter / no. */
export interface TradeInterestView {
  /** The responding club's GM (named when known). */
  gmName: string
  /** His in-character read of the package. */
  line: string
  /** warm = worth pursuing, tepid = wants more, cool = far off, blocked = dealbreaker. */
  lean: 'warm' | 'tepid' | 'cool' | 'blocked'
}

/** One question put to a rival GM about one of his men, and his texted answer.
 *  Stored on the career (additive on CareerSnapshot). */
export interface TradeEnquiryRecord {
  teamId: string
  playerId: string
  playerName: string
  year: number
  day: number
  dateISO: string
  /** The window the answer stands for (a fortnight in season). */
  window: string
  kind: string
  /** What the GM typed, and what came back. */
  me: string
  them: string
  /** One line recalling the answer, for a second ask in the same window. */
  recap?: string
  /** The packages he named, as asset ids: offer one and it is a deal. */
  options?: Array<{ givePlayerIds: string[]; givePickIds: string[]; label: string; classes: string }>
}

/** A text thread with one rival GM (worker → UI). */
export interface TradeTextThreadView {
  teamId: string
  teamName: string
  teamAbbr: string
  gmName: string
  /** His portrait. Additive. */
  gmFaceId?: string
  gmStyle: string
  messages: Array<{ from: 'me' | 'them'; text: string; dateISO: string; playerId?: string }>
  /** A place to go from here (the assistant GM's thread: the offers on the desk). */
  action?: { label: string; screen: 'trades' }
  /** The ask he named most recently in this window, ready for the builder. */
  offer?: {
    playerId: string
    playerName: string
    options: Array<{ givePlayerIds: string[]; givePickIds: string[]; label: string; classes: string }>
  }
}

/** One thing a club is short of, as its trade evaluation reads it (clubNeeds.ts). */
export interface ClubNeedView {
  /** Stable id: "C:top", "RD:middle", "picks", "prospects", "capRoom". */
  key: string
  kind: 'player' | 'picks' | 'prospects' | 'capRoom'
  /** "a top-six centre", "draft picks". */
  label: string
  /** The fact behind it ("Erik Haula is playing in the top six"). */
  why: string
  urgency: 'pressing' | 'real' | 'mild'
}

/** A club's needs and what it would move, for the trade desk. */
export interface ClubNeedsView {
  /** "Chasing a Cup" / "Retooling" / "Rebuilding". */
  stance: string
  /** Most pressing first. Never empty. */
  needs: ClubNeedView[]
  /** Men the club has a reason to move (the same test as the league block). */
  wouldMove: Array<{ playerId: string; name: string; position: string; reason: string }>
}

export interface TradePartnerView {
  teamId: string
  teamName: string
  teamAbbr: string
  players: Array<PlayerBadge & TradeValued & TradeAssetOrigin & { salary: number; yearsRemaining: number; noTradeClause: boolean }>
  picks: PickAssetView[]
  /** Roster cap space ($). Positive = room available. */
  capSpace: number
  /** Position groups the partner is thin on (below target depth). */
  needs: string[]
  /** What the club is short of and what it would move: the list its trade
   *  evaluation reads. Additive (2026-12); supersedes `needs` on the desk. */
  needsDetail?: ClubNeedsView
  /** The GM's own assets (player id or pick id) that answer one of this
   *  club's needs, with the need's label. Additive. */
  myAssetsMeeting?: Record<string, string>
  /** This club's players (player id) who answer one of the GM's own needs,
   *  on his scouts' read of them. Additive. */
  theirAssetsMeeting?: Record<string, string>
  /** Philosophy label shown in the UI. */
  philosophy: string
  /** The club's named GM (Living World LW2). Optional/additive. */
  gmName?: string
  /** His portrait. Additive. */
  gmFaceId?: string
  /** His public reputation ("aggressive dealer, analytics believer"). */
  gmStyle?: string
  /** Seasonal stance: 'contend' | 'retool' | 'rebuild'. */
  posture?: string
  /** One factual line explaining the posture read. */
  postureReason?: string
}

export interface TradesView {
  /** Offers AI clubs have sent the user. */
  incoming: TradeOfferView[]
  /** Every other club's tradeable assets for the proposal builder. */
  partners: TradePartnerView[]
  myPlayers: Array<PlayerBadge & TradeValued & TradeAssetOrigin & { salary: number; yearsRemaining: number; noTradeClause: boolean }>
  myPicks: PickAssetView[]
  /** Trades are frozen outside the regular season (and after the deadline day, if set). */
  deadlineDay: number | null
  tradingOpen: boolean
  /** Why not, when it is shut (deadline, playoffs, the holiday freeze). */
  tradeClosedReason?: string
  /** Deadline day is on: the way back to the desk. Additive. */
  deadlineLive?: { label: string; leftLabel: string }
  /** User team's current cap space. */
  myCapSpace: number
  /** The GM's own club, read the same way as every partner. Additive. */
  myNeeds?: ClubNeedsView
  /** The GM's own block: every man he has listed (NHL, farm, rights), who
   *  called about him this season and the best offer on the desk. Additive
   *  2026-12-20 (docs/VALUE.md §6). */
  myBlock?: MyBlockRowView[]
}

/** One listed man on the GM's own trade block. */
export interface MyBlockRowView {
  playerId: string
  name: string
  position: string
  age: number
  where: 'nhl' | 'ahl' | 'rights'
  tradeValue: number
  prospect?: boolean
  /** Calls (offers tabled) about him this season. */
  calls: number
  /** The clubs that called, by abbreviation. */
  clubs: string[]
  /** The best standing offer for him alone, on your staff's numbers. */
  best?: { offerId: string; club: string; pieces: string }
}

/** One club's cap room and roster on the deal desk, now and after the deal. */
export interface TradeCapLine {
  side: 'you' | 'them'
  abbr: string
  capSpaceNow: number
  capSpaceAfter: number
  rosterAfter: number
  /** The in-season roster limit; absent in the summer (no 23-man limit). */
  rosterMax?: number
}

/** One asset (player or pick) in the live trade-builder balance breakdown. */
export interface TradeDraftAsset {
  /** playerId or pick id. */
  key: string
  /** Player name or pick label (e.g. "2026 1st"). */
  name: string
  kind: 'player' | 'pick'
  faceId?: string
  /** Provenance for acquired picks — "(via MTL)". */
  viaAbbr?: string
  /** A pick's round (1-7). Additive (2026-12): a pick in the first two rounds
   *  is quality in its own class when a package is added up. */
  pickRound?: number
  /** A pick's overall number, once that draft's order is known. Additive. */
  overall?: number
  /** Where a pick lands (known or projected overall number), for its tier
   *  words. Additive 2026-12-20. */
  pickSlot?: number
  /** A prospect: his tier reads in prospect words. Additive 2026-12-20. */
  prospect?: boolean
  /** Market value in trade points (rounded 1dp) — the average of thirty-two
   *  opinions, and what the meter reads by default. */
  value: number
  /** True when this is a fog-of-war estimate (unscouted opponent). */
  estimated?: boolean
  drivers: ValueDriver[]
  /** A2: what THE PARTNER'S front office puts on this asset, through its own
   *  lens (posture, roster shape, cap sheet). Differs from `value` — that is the
   *  point — and is why a paper-even deal can still get a no. */
  partnerValue?: number
  /** Why the partner lands where it does ("Rebuilding club", "Thin at R-shot
   *  defence", "Below market by ~22%"). */
  partnerDrivers?: ValueDriver[]
  /** The need this asset answers for the club RECEIVING it (the partner's
   *  need for a piece you give, your own for a piece you get). Additive. */
  meetsNeed?: string
}

/**
 * Live read of the package being built (worker → UI). Every number is sourced
 * from the SAME `playerValue`/`pickValue` the AI accepts/rejects with, so the
 * builder's breakdown matches the engine's own math. The `marketVerdict` is a
 * pure who-wins-on-paper read from your side's totals; `partnerVerdict` is a
 * side-effect-free dry-run of the real `evaluateProposal` — the club's actual
 * answer (still slept on for a day or two once formally proposed).
 */
export interface TradeDraftView {
  /** What you give up (your assets, exact values). */
  give: TradeDraftAsset[]
  /** What you get back (opponent assets; player values may be fogged). */
  receive: TradeDraftAsset[]
  giveTotal: number
  receiveTotal: number
  /** receiveTotal − giveTotal, from your perspective (rounded 1dp). */
  net: number
  /** Pure market read from the totals you see. */
  marketVerdict: 'fair' | 'overpay' | 'fleece' | 'empty'
  /** Plain line, e.g. "Even value on paper." / "You're overpaying by ~24%." */
  marketLine: string
  /** Magnitude of the imbalance as a percent (present for overpay/fleece).
   *  No longer emitted (owner rule 2026-10-31: no percentages on the desk). */
  marketPct?: number
  /** The desk HEADLINE state: what the deal is worth to THIS partner on its
   *  own book, capped by the projected answer (a 'reject' is never better than
   *  'short'). Additive 2026-10-31. */
  deskVerdict?: 'wellShort' | 'short' | 'close' | 'fair' | 'overpay' | 'blocked' | 'empty'
  /** The headline in words, e.g. "Short of what Buffalo Sabres would want." */
  headline?: string
  /** A rule that ends the deal as built (their cap, ours, a position left
   *  empty, a clause, a contender's core...). When present the headline IS
   *  this line, the bar is drawn blocked and `deskVerdict` is 'blocked'.
   *  Additive 2026-12-20 (docs/VALUE.md §5). */
  block?: { kind: string; line: string }
  /** The price read when a rule blocks the deal: "Price aside: ...". */
  priceAside?: string
  /** Both clubs' cap room and roster, now and after this package. Additive. */
  capSheet?: TradeCapLine[]
  /** Optional muted market-only note, only when it adds information. */
  marketNote?: string
  /** Your assistant GM's one-line take + tone (mirrors the trade desk read). */
  agmName: string
  agmLine: string
  agmTone: TradeAssessmentView['tone']
  /** A2: the same two packages totalled on the PARTNER'S book. When these
   *  diverge from give/receiveTotal, the two clubs genuinely disagree about the
   *  deal — which is the whole reason a "fair" offer can be refused. */
  partnerGiveTotal?: number
  partnerReceiveTotal?: number
  /** One line naming the disagreement, e.g. "Detroit are rebuilding — they
   *  price your side ~18% below the market." */
  lensLine?: string
  /** The partner's projected answer from an `evaluateProposal` dry-run. */
  partnerVerdict: 'accept' | 'counter' | 'reject' | 'blocked' | 'empty'
  /** Plain projection, e.g. "Vancouver would likely reject this." or the
   *  concrete blocker (NTC / over the cap). */
  partnerLine: string
  /** GM reputation telegraph: your calls to this club this week, shown before
   *  one could cost anything. Optional/additive. */
  callsLine?: string
  /** True when the next call or two reaches the line. */
  callsNear?: boolean
  /** The partner's needs against this package: which are answered and by
   *  what, and which are not. Additive (2026-12). */
  partnerNeeds?: Array<{ key: string; label: string; urgency: 'pressing' | 'real' | 'mild'; metBy?: string }>
  /** The assistant GM on whether the package addresses what they need. */
  needsLine?: string
  /** How hot each player's market is today: the clubs that would bid for him,
   *  read off the real bid engine (the one a shopping call runs). Additive
   *  (2026-12-20, EXCELLENCE gap 8). */
  marketHeat?: MarketHeatView[]
  /** Additive (2026-12-20): the AGM's plain-words reason the partner wants more
   *  than the market says (they rate their man above market; two pieces do not
   *  add up to one for them; a man with no job on their roster). Present only
   *  when their book is short. Never a number. */
  whyLine?: string
  /** Salary each club could keep on the men it is sending. Additive (2026-12-23). */
  retention?: {
    /** Contracts one club may be paying part of at a time. */
    maxSlots: number
    /** How many each club would be paying part of after this deal. */
    yourSlots: number
    theirSlots: number
    partnerAbbr: string
    rows: Array<{
      side: 'give' | 'receive'
      playerId: string
      name: string
      /** What his club pays now, the most it may keep, and what it keeps here. */
      capHit: number
      maxKept: number
      kept: number
      years: number
    }>
  }
}

/** One player's trade market, from the clubs that would put a package on the
 *  table for him today (`solicitOffersForPlayer`, same state, same seed). */
export interface MarketHeatView {
  playerId: string
  /** Yours (shop him and these bid) or theirs (clubs competing with you). */
  side: 'yours' | 'theirs'
  /** Clubs that would bid. */
  clubs: number
  heat: 'hot' | 'warm' | 'quiet' | 'cold'
  /** Up to four bidders, the best package first (abbreviations). */
  names: string[]
  line: string
}

/* ────────────────────────── deadline day hub ────────────────────────── */

/** A player an AI club is actively dangling on the deadline market. */
export interface ShoppedPlayerView extends PlayerBadge {
  salary: number
  yearsRemaining: number
  /** Owning club (deep-link + accenting). */
  teamId: string
  teamAbbr: string
  teamName: string
  /** The GM you'd be calling about him. */
  gmName: string
  /** True for an expiring-deal rental — the classic deadline chip. */
  rental: boolean
  /** Perri-scale trade value (rounded), for sorting + a value chip. Under zero
   *  when your staff think the contract outweighs the man: then `badContract`
   *  is set, and the screen shows that instead of a number. */
  value: number
  /** Why the number is under zero, in words. Additive. */
  badContract?: string
  /** The asking price in words. It is the same ask a text to his GM gets: a
   *  package out of YOUR organisation that club says yes to ("a 1st-round pick
   *  and a real prospect, or a top-six winger who can help now"). */
  asking: string
  /** False when nothing you own gets him (the words then say what stands in
   *  the way). Additive (2026-12). */
  askPayable?: boolean
  /** The cheapest ask as asset ids: offer exactly this and it is a deal. Additive. */
  askGive?: { playerIds: string[]; pickIds: string[] }
  /** Why his club is shopping him. Every row has one. Additive. */
  reason?: 'unhappy' | 'capSqueeze' | 'expiring' | 'decline' | 'logjam'
  reasonLabel?: string
  reasonLine?: string
  /** The GM has flagged him: he cannot go without a warning. */
  watching?: boolean
}

/** One completed AI-vs-AI (or user) deal on the live deadline wire. */
export interface DeadlineFeedItemView {
  /** Compact summary ("BUF send C X to COL for a 2027 1st-round pick"). */
  text: string
  /** Clubs involved, for accenting / crests. */
  teamAbbrs: string[]
  /** How long ago, in days ("today", "1d ago"). */
  when: string
  /** True for a marquee move (a genuine roster piece changed hands). */
  accent: boolean
  /** Deadline clock: what kind of line this is. Absent for earlier days. */
  kind?: DeadlineWireKind
  /** Deadline clock: the minute it landed, since midnight. */
  minute?: number
  /** The AGM's aside. */
  note?: string
}

/** The deadline clock as the screens read it. */
export interface DeadlineClockView {
  /** Minutes since midnight. */
  minute: number
  /** "2:30 PM". */
  label: string
  /** "30m to the buzzer" / "Window shut". */
  leftLabel: string
  closed: boolean
  /** 0 at 8:00, 1 at the buzzer. */
  progress: number
  /** The next stop ("3:00 PM"), or null once shut. */
  nextLabel: string | null
  /** Stops the GM can jump to. */
  stops: Array<{ minute: number; label: string; passed: boolean }>
  /** Why the last jump stopped short. */
  stoppedFor: 'warning' | 'lastCall' | 'question' | 'breaking' | null
  dealsLeague: number
  dealsYou: number
}

/** A rival closing on a man the GM is engaged on. */
export interface DeadlineWarningView extends PlayerBadge {
  /** His club now. */
  teamId: string
  teamAbbr: string
  /** Where he is headed. */
  rivalAbbr: string
  /** The earliest it can land ("1:30 PM"). */
  byLabel: string
  /** The AGM's words. */
  line: string
}

/** One of the GM's own players, as a shopping-list row. */
export interface DeadlineShopRowView extends PlayerBadge {
  salary: number
  yearsRemaining: number
  rental: boolean
  /** An unwaived no-trade clause: he cannot be shopped. */
  noTrade: boolean
  shopped: boolean
  /** When the name went out ("10:30 AM"). */
  shoppedAt?: string
  /** Offers on the desk for him now. */
  offers: number
}

/**
 * The deadline-day hub (Season Rhythm). Non-null only while the sim is held on
 * deadline day. Everything is read live from the market: your posture and cap,
 * the concrete offers on your desk, the league-wide block, and the wire of
 * deals already done today.
 */
export interface DeadlineDayView {
  dateISO: string
  deadlineDay: number
  /** Buying / selling / on-the-fence stance line. */
  stance: string
  /** "Space to work with: $X.XM." */
  capLine: string
  /** Your head coach's one-line marching order. */
  coachLine: string
  /** Your assistant GM (named). */
  agmName: string
  /** Whether your club is buying (contender) — colours the framing. */
  buying: boolean
  /** Real, concrete offers on your desk right now (each gives up a player of yours). */
  incoming: TradeOfferView[]
  /** Calls that ended today without an answer from him, newest first. `fresh`: during the last jump of the clock. Additive. */
  phoneEnds?: Array<{ label: string; teamId: string; teamAbbr: string; text: string; fresh: boolean }>
  /** League-wide board of players being shopped, best first. */
  shopped: ShoppedPlayerView[]
  /** Live wire of deals done today / recently, newest first. */
  feed: DeadlineFeedItemView[]
  /** The clock. Additive. */
  clock?: DeadlineClockView
  /** Rivals closing on men the GM is on. Additive. */
  warnings?: DeadlineWarningView[]
  /** His own roster to shop from. Additive. */
  myBlock?: DeadlineShopRowView[]
  /** The studio: insiders and breaking news. Additive. */
  broadcast?: DeadlineBroadcastView
  /** The GM's room: questions, answers and what came of them. Additive. */
  room?: DeadlineRoomView
  /** The day on one line: who buys, who sells, where the GM stands. Additive. */
  glance?: DeadlineGlanceView
  /** After the buzzer: what the day did. Additive. */
  wrap?: DeadlineWrapRowView[]
}

export interface DeadlineGlanceView {
  /** Contenders, the most pressing need first ("third-pair defenceman"). `added`: deals that brought them a man today. */
  buyers: Array<{ teamId: string; teamAbbr: string; teamName: string; label: string; added: number }>
  /** Clubs with men on the block ("2 forwards, 1 defenceman"). */
  sellers: Array<{ teamId: string; teamAbbr: string; teamName: string; label: string; players: Array<{ playerId: string; name: string }> }>
  /** The GM's own holes now, with how many men on the block fill each. */
  needs: Array<{ label: string; why: string; onBlock: number }>
  /** Dollars, after dead cap. */
  capSpace: number
  retained: number
  retainedMax: number
  /** What he has open: offers waiting on him, men he is on, names he has out. */
  offers: number
  watching: number
  shopping: number
}

export interface DeadlineWrapRowView {
  label: string
  text: string
  players: Array<{ playerId: string; name: string }>
  tone: 'good' | 'bad' | 'flat'
}

export interface DeadlineInsiderView { id: string; name: string; outlet: string; /** This season's settled calls. */ right: number; wrong: number }
export interface DeadlinePersonRef { playerId: string; name: string; position: string; age: number; faceId?: string }
export interface DeadlineDealSideView { teamId: string; teamAbbr: string; teamName: string; gave: DeadlinePersonRef[]; picks: string[] }

/** A deal as the broadcast breaks it. */
export interface DeadlineBreakingView {
  /** Its place on the wire: stable through the day. */
  id: number
  minute: number
  label: string
  /** 3 = the GM's own men and calls, 2 = his race and the league's names, 1 = the ticker. */
  size: 1 | 2 | 3
  yours: boolean
  why?: string
  note?: string
  /** Why each club did it, and what it changes for the GM. Additive. */
  story?: { buy?: string; sell?: string; you?: string }
  a: DeadlineDealSideView
  b: DeadlineDealSideView
}

export interface DeadlineReportView {
  minute: number
  label: string
  insiderId: string
  kind: 'talk' | 'follow' | 'need' | 'block' | 'cap' | 'shop'
  text: string
  players: DeadlinePersonRef[]
  teamAbbrs: string[]
  /** A follow-up on his own report: was he right? */
  right?: boolean
}

export interface DeadlineBroadcastView {
  insiders: DeadlineInsiderView[]
  /** Newest first. */
  reports: DeadlineReportView[]
  /** Today's deals, newest first. */
  deals: DeadlineBreakingView[]
  /** Nothing landed and nobody spoke this half-hour. */
  quiet: boolean
  /** When the last deal landed, or null if none has. */
  lastDealLabel: string | null
}

export interface DeadlineRoomPersonView { id: string; name: string; title: string; faceId?: string; /** His past deadline calls. */ right: number; wrong: number }

export interface DeadlineQuestionView extends Omit<import('./deadlineRoom').RoomQuestion, 'give' | 'last'> {
  label: string
  byLabel: string
  player: DeadlinePersonRef
  teamAbbr: string
  teamName: string
}

/** A deadline call from before, with what came of it. */
export interface DeadlineBetView {
  id: string
  year: number
  player: DeadlinePersonRef
  did: 'bought' | 'passed' | 'kept' | 'sold'
  text: string
  /** Did the results favour the side the GM took? */
  verdict: 'right' | 'wrong' | 'mixed'
}

export interface DeadlineRoomView {
  people: DeadlineRoomPersonView[]
  /** The one to answer now. */
  question: DeadlineQuestionView | null
  /** Today's earlier ones, newest first. */
  past: DeadlineQuestionView[]
  /** Calls from the last deadline that have come back. */
  before: DeadlineBetView[]
  /** When the GM left the desk to his assistant. */
  delegatedLabel?: string
}

/* ────────────────────────── draft / offseason / finances ────────────────────────── */

export interface ProspectRowView extends PlayerBadge {
  /** Scouting consensus, 1 = best. */
  rank: number
  /** Fog-aware potential (your scouts' read) — uncertain for prospects you
   *  haven't scouted, sharp for ones you have. */
  potentialStars: number
  /** 0–100 how well YOUR scouts know him (gates how trustworthy potentialStars is). */
  knowledge: number
  drafted: boolean
  /** The range behind potentialStars (low/high end, stars) and how good the read is.
   *  The board shows the range, never a single number. Additive. */
  potentialLoStars?: number
  potentialHiStars?: number
  potentialConfidence?: 'guess' | 'early' | 'fair' | 'strong' | 'proven'
  /* ── EHM-style scouting depth (additive; present for real imported prospects) ── */
  /** Shooting/catching hand. */
  shoots?: 'L' | 'R'
  heightCm?: number
  weightKg?: number
  nationality?: string
  /** The league he's playing in now (OHL, USHL, NTDP, MHL, …). */
  leagueAbbr?: string
  /** NCAA class year (1 freshman … 4 senior) when he plays college hockey. Additive. */
  collegeClass?: number
  /** His current club. */
  club?: string
  /** This-season scoring line in his league (or most recent imported season). */
  seasonGp?: number
  seasonG?: number
  seasonA?: number
  seasonPts?: number
  /** Whether the season line is live (this sim season) or imported history. */
  seasonIsHistory?: boolean
  /** Where YOUR scouts rank him on their own board (differs from the public
   *  `rank` when your staff is higher/lower than the media consensus). */
  scoutRank?: number
  /** Your scouts' read vs the public board: 'higher' = they like him more. */
  scoutVerdict?: 'higher' | 'inline' | 'lower'
  /** One sentence explaining that verdict in words (E2) — a high potential grade
   *  sitting beside a ▼ is a scouting position, not a contradiction, and the row
   *  has to say which. */
  scoutNote?: string
  /** The pre-draft war room's call on him. Additive. */
  warRoom?: 'locked' | 'boosted' | 'dnd'
  /** At our next pick: 'gone' (the public has him well before it), 'coinflip', or 'there'. Additive. */
  atOurPick?: 'gone' | 'coinflip' | 'there'
  /** Our next pick's overall number, for "There at 54th". Additive. */
  atOurPickOverall?: number
  /** The combine, on the row: our interview read and whether testing moved him. Additive. */
  interview?: 'impressive' | 'solid' | 'concerning'
  combineMove?: 'riser' | 'faller'
  /** Whose list he is on: the GM's own (Watching, pins, shortlist) or a scout's. Additive. */
  listSource?: 'yours' | 'staff'
  listSourceName?: string
  /** Each of our scouts' rank of him, where two or more filed one (the spread dots). Additive. */
  scoutSpread?: number[]
  /** The GM backed him. Additive. */
  myGuy?: true
  /** Who took him (drafted rows). Additive. */
  takenBy?: string
  takenAt?: number
}

/** One key staff member's draft recommendation while the GM is on the clock.
 *  Advisors weigh the board differently (best-available vs need vs fit vs
 *  ceiling), so they don't always agree — that's the point. */
export interface DraftAdviceView {
  staffId: string
  staffName: string
  /** "Head Scout", "Head Coach", "Assistant GM", "Scout". */
  role: string
  faceId?: string
  /** The angle this advisor argues from. */
  kind: 'bpa' | 'need' | 'fit' | 'ceiling' | 'safe' | 'faller' | 'conviction'
  /** Short tag for the chip, e.g. "Best available", "Team need", "System fit". */
  angle: string
  /** The prospect he's pushing for. */
  playerId: string
  playerName: string
  position: Position
  rank: number
  /** One- or two-sentence rationale in the advisor's voice. */
  reason: string
  /** 0–100 the advisor's evaluation accuracy (how much to trust him). */
  confidence: number
  /** True when this advisor's pick is ALSO the best player available — i.e. his
   *  lens and pure value agree (a clear-cut, consensus pick). */
  isConsensus?: boolean
}

export interface DraftPickRowView {
  overallPick: number
  round: number
  teamId: string
  teamAbbr: string
  /** #13: abbreviation of the pick's ORIGINAL team when it was acquired via trade
   *  (owner ≠ origin) — so "VAN (via MTL)" makes clear this slot is MTL's pick, not
   *  Vancouver's own. Absent for a team's own pick. */
  viaAbbr?: string
  /** Filled once selected. */
  selection: (PlayerBadge & { rank: number }) | null
  isUserPick: boolean
}

export interface DraftView {
  year: number
  rounds: number
  /** Full board in pick order. */
  board: DraftPickRowView[]
  /** Index into board of the next selection; -1 when complete. */
  onClockIndex: number
  userIsOnClock: boolean
  prospects: ProspectRowView[]
  complete: boolean
  /** Abbreviation of the team currently on the clock (for the controls strip). */
  onClockTeamAbbr?: string
  /** Your key staff's recommendations — populated only while YOU are on the clock. */
  advice?: DraftAdviceView[]
  /** The war room's plan for our next pick, read on draft day: the names still there in order, or best
   *  available. The auto-pick follows exactly this. Additive. */
  planLine?: { overall: number; round: number; text: string; targets: Array<{ playerId: string; name: string }>; bpa: boolean }
  /** The kids we want and who picking before us may take them. Additive. */
  wanted?: DraftWantedView[]
  /** Before draft day (lottery, combine, awards night): the order is set but no pick can be made yet. Additive. */
  notOpenYet?: true
}

export interface ResignRowView extends PlayerBadge {
  currentSalary: number
  /** Agent's asking terms. */
  askSalary: number
  askYears: number
  morale: number
  /** Set when negotiations concluded. 'dismissed' = the GM cleared him off the list. */
  status: 'pending' | 'signed' | 'walked' | 'dismissed'
  /* ── the June window (playtest §B). All optional/additive. ── */
  /** ELC / RFA / UFA — what rights you actually hold over him. */
  rights?: 'ELC' | 'RFA' | 'UFA'
  agentName?: string
  /** §B2: the CBA qualifying-offer number, and where that decision stands.
   *  'open' = neither tendered nor walked away from yet. RFAs only. */
  qualifyingOffer?: number
  qoStatus?: 'tendered' | 'declined' | 'open'
  /** What the AGM would do. Advice only: the tender is the GM's. */
  qoAdvice?: 'tender' | 'walk'
  /** Arbitration-eligible RFAs: what a hearing would award him (the median of
   *  comparable men's cap hits). His ask of the club never runs past it by
   *  more than 5% for the years the club controls. */
  arbitrationAward?: number
  /** The club may take him to a one- or two-year hearing now. */
  canElectArbitration?: boolean
  /** The club has already filed for his hearing. */
  arbitrationElected?: boolean
  /** §B4: what his camp says this term costs — the ask AAV repriced for the
   *  years YOU want. Keyed by term so the offer builder can show the bill. */
  priceByYears?: Array<{ years: number; salary: number }>
  /** §B1: an offer of yours his camp is still weighing. */
  pendingOffer?: { salary: number; years: number; daysLeft: number }
  /** §B1: the terms his camp came back with — accept as written, or re-offer. */
  counter?: { salary: number; years: number; note: string }
  /** His camp's last word when they turned you down. */
  lastRefusal?: string
  /** 0–100 appetite for more rounds; an empty camp walks to July 1. */
  patience?: number
  /** He's on the affiliate, not the big club. 'key' men are worth a decision; 'depth'
   *  are veterans and fringe bodies. A deal keeps him on the farm. Absent = NHL. */
  farm?: { abbr: string; name: string; priority: 'key' | 'depth' }
}

export interface FreeAgentRowView extends PlayerBadge {
  askSalary: number
  askYears: number
  /** Days until this player will take the best standing offer. */
  decidesInDays: number
}

/* ───────────────────────── free-agency hub (DEPTH 2) ───────────────────────── */

/**
 * One offer of the GM's that is out with a free agent's camp (faDecision.ts).
 * The first four fields are the original standing offer; the rest are additive
 * and absent on older saves.
 */
export interface FaOpenOffer {
  playerId: string
  salary: number
  years: number
  /** The day the camp answers, on `clock`. */
  decideDay: number
  /** Agreed at the table: the camp had no objection and took it to the player. */
  talks?: true
  /** The full offer as tabled (clause, bonus, pay shape), for a talks offer. */
  offer?: import('../league/negotiation').ContractOffer
  /** Which calendar `decideDay` counts on: the July market's day (default),
   *  the season's day, or 'press' = the next time the calendar moves at all. */
  clock?: 'fa' | 'season' | 'press'
  /** He has taken his one extra day. */
  extended?: true
  /** His agent has come back once with a rival's offer. */
  leveraged?: true
  /** The salary his agent named: meet it and he signs. */
  price?: number
  /** The rival offer the agent came back with. */
  rival?: { teamId: string; salary: number; years: number }
}

/** One name on the open market, with everything a GM triages by. */
export interface FaHubRowView extends PlayerBadge {
  askSalary: number
  askYears: number
  /** Honest market clock: days before AI clubs can sign him out from under you. */
  decidesInDays: number
  agentName: string
  /** HIS read on YOUR club — the market is two-way. */
  interest: 'keen' | 'warm' | 'cold'
  interestNote: string
  /** What his camp leads with (top priority hint). */
  wants: string
  /** Rival appetite — hot names negotiate from strength. */
  hot: boolean
  /** True once his camp has started dropping the ask as the summer drags on. */
  askSoftened?: boolean
  shortlisted: boolean
  /** An open/paused negotiation session exists with this player. */
  inTalks: boolean
  /** Rival clubs known to be circling (abbreviations) — the competition you're
   *  bidding against. Fog-limited to a handful; longer lists read as "+N more". */
  rivals?: string[]
  /** Offseason 3.0 (additive): the REAL offers on the table today — each an
   *  AI club's actual market bid, in the order HE ranks them, with the reason
   *  he'd give. Money is rounded the way an agent would say it. */
  bids?: FaBidView[]
  /** Who he is leaning to and why ("Leaning TOR: a chance to win."). */
  lean?: string
  /** Where our read of him slots on a league depth chart ("Top-six forward",
   *  "Third-pair defenceman", "Backup"), from the scouts' read, never the
   *  hidden number. Optional/additive. */
  roleTier?: RoleTierView
  /** Invited to our training camp on a tryout. Optional/additive. */
  campInvited?: boolean
  /** #167/#164: a standing offer you've tabled him, awaiting his decision, with
   *  an honest read on where it sits vs the rival field. */
  pendingOffer?: {
    salary: number
    years: number
    decidesInDays: number
    /** 'leading' = clear front-runner · 'competitive' = fair but sniper-able · 'trailing' = below his ask. */
    standing: 'leading' | 'competitive' | 'trailing'
    standingNote: string
    /** Additive: his camp agreed the terms at the table and took them to him. */
    agreed?: boolean
    /** Additive: the day the answer is due, in words ("Thursday, July 3"). */
    answerBy?: string
    /** Additive: the salary his agent named after a rival's offer. Meet it and he signs. */
    price?: number
  }
}

/* ─────────────── Offseason 3.0: needs first (additive) ─────────────── */

/** One real answer to a need: a free agent, a trade target, your own
 *  expiring man, or (for a cap need) one of your contracts to move. */
export interface NeedCandidateView {
  kind: 'fa' | 'trade' | 'resign' | 'move'
  playerId: string
  name: string
  position: string
  age: number
  overall: number
  faceId?: string
  hand: 'L' | 'R'
  /** Trade targets: the club that holds him. */
  teamId?: string
  teamAbbr?: string
  capHit: number
  years: number
  /** How he fits the hole ("Slots in as your 2nd-pair LHD: +5 over X"). */
  fit: string
  /** What it takes: the real bids against you, the seller's stance, his ask. */
  cost: string
  /** Market asset value (the trade currency) and its tier label. */
  assetValue: number
  assetTier: string
  /** FA: how many real offers are on the table. */
  bids?: number
  /** FA: your standing offer and where it sits against the real field. */
  yourOffer?: { salary: number; years: number; standing: 'leading' | 'competitive' | 'trailing'; note: string }
}

/** A hole in next season's roster, in hockey words, with its answers. */
export interface OffseasonNeedView {
  id: string
  kind: 'slot' | 'cap'
  /** "a 2nd-pair LHD", "a backup G", "$6.2M of cap space". */
  label: string
  /** Why it is a need, from the numbers. */
  why: string
  severity: 1 | 2 | 3
  group?: 'F' | 'D' | 'G'
  /** Cap need: dollars to clear. */
  amount?: number
  candidates: NeedCandidateView[]
  /** Slot need: the hole as search criteria, so "See more" can run a player
   *  search for it. Additive — absent on cap needs. */
  criteria?: NeedCriteriaView
}

/** What a slot need asks for, in search terms. */
export interface NeedCriteriaView {
  group: 'F' | 'D' | 'G'
  /** A top six short of centres wants a natural centre. */
  position?: 'C'
  /** Defense: the shot the pair is missing. */
  hand?: 'L' | 'R'
  /** The tier an answer must reach, in the stars the UI shows (current
   *  ability): what a normal club dresses there, or the pair's level for a
   *  hand-only need. Never the hidden overall. */
  minStars: number
}

export interface OffseasonNeedsView {
  /** "You need: a 2nd-pair LHD, a backup G, $6.2M of cap space". */
  headline: string
  needs: OffseasonNeedView[]
  capCeiling: number
  committed: number
  /** True while the July market is open (FA answers can take standing offers). */
  marketOpen: boolean
  /** In season the board is about the roster as it stands, not next season's. */
  thisSeason?: boolean
  /** While trades are shut: why, and when they reopen. Trade answers carry no button then. Absent when open. */
  tradesClosed?: string
}

/** One real offer on the table for a free agent. */
export interface FaBidView {
  teamId: string
  teamAbbr: string
  /** Rounded to $0.1M. */
  salary: number
  years: number
  /** What pulls him toward this offer: the money, the term, a chance to win, the role. */
  reason: string
  /** The offer he'd take if he decided today. */
  leading?: boolean
}

export interface FaHubView {
  rows: FaHubRowView[]
  faDay: number
  capSpace: number
  /** True during the offseason free-agency window, where you can table standing
   *  offers (they resolve over days). Outside it, sign directly via talks. */
  windowOpen?: boolean
}

/** A league depth-chart tier for a player, from our read. */
export interface RoleTierView {
  /** elite > top (top six / top pair / No. 1) > middle (third line / second pair / 1B)
   *  > bottom (fourth line / third pair / backup) > depth > fringe. */
  key: 'elite' | 'top' | 'middle' | 'bottom' | 'depth' | 'fringe'
  /** "Top-six forward", "Second-pair defenceman", "Backup". */
  label: string
}

/** #168: a rival club's restricted free agent you could offer-sheet. */
export interface RfaTargetView extends PlayerBadge {
  /** League depth-chart tier from our read. Optional/additive. */
  roleTier?: RoleTierView
  teamAbbr: string
  teamId: string
  /** His camp's asking AAV and term. */
  askSalary: number
  askYears: number
  /** A one-click offer-sheet suggestion (an overpay to pry him loose). */
  offerSalary: number
  offerYears: number
  /** Draft-pick compensation you'd surrender if his club declines to match. */
  compLabel: string
  /** #183: present when you've already tendered a sheet awaiting the owner's
   *  decision — the terms and how many days remain in the match window. */
  pending?: { salary: number; years: number; daysLeft: number }
}

export interface RfaBoardView {
  /** True in the offseason re-sign / free-agency window (when sheets are legal). */
  windowOpen: boolean
  rows: RfaTargetView[]
}

/* ───────────────────── contract negotiation (DEPTH 1) ───────────────────── */

/** One committed round as the UI sees it. */
export interface NegotiationRoundView {
  offerSalary: number
  offerYears: number
  offerBonusPct: number
  offerClause: 'none' | 'modified' | 'full'
  verdict: 'accept' | 'close' | 'reject' | 'walk'
  agentLines: string[]
  /** Something said at the table (a role promised), not an offer: it is no round. Optional/additive. */
  aside?: true
}

/** A live negotiation session — the NegotiationScreen's whole world. */
/** One of the club's own men, as far as the club knows him (docs/PLAYER-WANTS.md). Words only: never a weight or a share. */
export interface PlayerMindView {
  /** False while it is the staff's guess and he, or his agent, has not said. */
  sure: boolean
  /** What he wants from his next years, first things first. */
  wants: Array<{ key: string; label: string; why: string }>
  /** Where he stands on a new deal; present when one is coming up. */
  stance?: { key: string; label: string }
  reason?: string
  /** What could change his mind. Empty: nothing you can offer. */
  levers?: string[]
  /** Asking him would tell you more. */
  canAsk: boolean
}

export interface NegotiationView {
  /** His wants and where he stands. Own players only. Optional/additive. */
  mind?: PlayerMindView
  /** You have told his camp you will add a real player; present when it can be said. Optional/additive. */
  helpPromised?: boolean
  player: PlayerBadge
  kind: 'resign' | 'freeAgent' | 'extension' | 'entryLevel'
  status: 'open' | 'signed' | 'paused' | 'walked'
  /** ELC / RFA / UFA. */
  rightsLabel: string
  currentSalary: number
  agentName: string
  /** One-line persona read ("a hard-line anchor, talks to the press"). */
  agentStyle: string
  /** Persistent GM↔agent standing (agents recur across a career). Optional/additive. */
  agentStanding?: 'Trusted' | 'Cordial' | 'Neutral' | 'Wary' | 'Burned'
  /** One-line read of your history with this agent. Optional/additive. */
  agentRapportNote?: string
  /** How many of this agent's clients you've signed. Optional/additive. */
  agentDeals?: number
  /** The agent's current position. */
  askSalary: number
  askYears: number
  askBonusPct: number
  askClause: 'none' | 'modified' | 'full'
  /** Mood band, not the raw meter — negotiations keep their fog. */
  temperature: 'warm' | 'guarded' | 'testy' | 'hostile'
  openingLines: string[]
  rounds: NegotiationRoundView[]
  /** Real signed contracts the agent argues from. */
  comparables: Array<{
    name: string
    teamAbbr: string
    overall: number
    age: number
    salary: number
    years: number
  }>
  /** What you've learned about his priorities so far. */
  revealedHints: string[]
  /** Your cap room right now (offers are validated against it). */
  capSpace: number
  /** When paused: the label the UI shows ("talks resume in a few days"). */
  pausedNote?: string
  /** Additive (free agents): your offer is out with his camp and he has not
   *  answered. Talks stay open: you can raise the offer or pull it. */
  awaiting?: {
    salary: number
    years: number
    /** The day the answer is due, in words ("Thursday, July 3"). */
    answerBy: string
    /** Other clubs with a real offer in front of him today. */
    rivals: number
    /** His agent came back with a rival's offer: this salary signs him. */
    price?: number
    /** The club whose offer the agent came back with. */
    rivalAbbr?: string
  }
  /** E2: when this is an in-season extension, the sentence explaining what the
   *  club is actually buying — and any early-signing concession on the table. */
  extensionNote?: string
  /** E2: cap room NEXT season, which is the money an extension actually spends. */
  nextSeasonCapRoom?: number
  /** E1: the role you have told his camp he'll have here, if you've said it. */
  rolePitch?: 'star' | 'topSix' | 'middleSix' | 'specialist' | 'depth' | 'none' | 'path'
  /** Restricted, unrestricted or first contract, in a word. */
  statusLine?: string
  /** What that means for him, in a sentence. */
  statusDetail?: string
  yearsToUfa?: number
  arbitrationRights?: boolean
  /** What he cares about, most first. */
  values?: Array<{ key: string; label: string; weight: string }>
  /** Your read on his agent, in words. */
  agentRead?: string
  /** Comparable deals: real men in this save. */
  market?: Array<{
    name: string
    playerId: string
    teamAbbr: string
    position: string
    age: number
    capHit: number
    years: number
    line: string
    vsAsk: 'above' | 'level' | 'below'
  }>
  /** Your books for five seasons, before this deal. */
  capOutlook?: Array<{ season: string; ceiling: number; committed: number; deadCap: number; players: number }>
  /** First row of capOutlook this deal lands on (an extension starts next year). */
  capStartsAt?: number
  /** "Let the AGM handle it." */
  delegate?: { available: boolean; note: string }
  askPerfBonus?: number
  askMinorSalary?: number
  askTwoWay?: boolean
  /** What the rules allow on this deal, so the builder can't draw a dead control. */
  limits?: {
    minSalary: number
    maxSalary: number
    maxYears: number
    maxBonusPct: number
    clauseAllowed: boolean
    clauseReason?: string
    twoWayCeiling: number
  }
  /** First contracts only: the rules, in plain sentences. */
  entryLevel?: {
    term: number
    termNote: string
    ceiling: number
    perfCeiling: number
    minorFloor: number
    minorCeiling: number
    stanceNote: string
    slideNote: string
    burnNote?: string
    rightsNote: string
    reportsTo: string
  }
  /** E1: the roles you can offer, with what each is worth at this table. */
  roleOptions?: Array<{
    key: 'star' | 'topSix' | 'middleSix' | 'specialist' | 'depth' | 'none' | 'path'
    label: string
    /** Plain read of the trade: "worth real money to him" / "he'll price it up". */
    effect: string
  }>
}

/* ── Convened staff meeting (bi-weekly war-room). Action stays engine-side; the
 *    view carries only what the screen renders. Optional/additive. ── */
export interface StaffMeetingOptionView {
  id: string
  label: string
  /** The receipt preview — what accepting commits you to. */
  detail: string
  /** The regular meeting: what the GM puts up, what follows, and whose side it is. Additive. */
  stake?: string
  result?: string
  side?: 'for' | 'against'
}

/** One man's word on a question. Additive. */
export interface StaffTakeView {
  speakerId: string
  name: string
  title: string
  faceId?: string
  stance: 'for' | 'against'
  text: string
  /** What the GM has learned about how he leans on this sort of question. */
  lean?: string
}

/** A question the staff are split on. Additive. */
export interface StaffAskView {
  kind: import('./staffRoom').AskKind
  /** What happened to raise it. */
  why: string
  /** The men it is about: who has the job, then who wants it. One man, or none (how we play). */
  men: import('./staffRoom').AskManView[]
  takes: StaffTakeView[]
  /** What the one man the GM pushed had to add. */
  pressed?: { speakerId: string; text: string }
  /** Once answered: the side taken, what was done (or why it could not be), and what the room thinks. */
  chosen?: 'for' | 'against'
  receipt?: string
  took?: boolean
  reactions?: StaffTakeView[]
  /** Before a playoff game: the lineup as each answer (by option id) would leave it. */
  pictures?: Record<string, import('./playoffRoom').PoPicture>
  /** The answer given, where one side has two. */
  chosenId?: string
}

/** The series a playoff meeting is about, game by game. Additive. */
export interface StaffSeriesView {
  round: string
  us: string
  them: string
  next: number
  games: Array<{ n: number; home: boolean; gf?: number; ga?: number; ot?: boolean }>
}

/** Somebody at the table, with his record on calls that could be judged and what the GM has learned about him. Additive. */
export interface StaffMeetingPersonView { id: string; name: string; title: string; faceId?: string; staffId?: string; /** Set for a scout: his page. */ scoutId?: string; /** A scout's taste, in words. */ eye?: string; right: number; wrong: number; reads: string[] }

/** An earlier call, now that there are games to judge it on. Additive. */
export interface StaffPayoffView {
  id: string
  title: string
  date: string
  text: string
  delegated?: boolean
  player?: { playerId: string; name: string; position: string; age: number; faceId?: string }
  /** Did what was decided work out? */
  verdict: 'right' | 'wrong' | 'mixed'
  lines: StaffTakeView[]
}

/** What the GM knows of one of his staff from the calls they have made together. Additive. */
export interface StaffNotesView {
  right: number
  wrong: number
  deadlineRight: number
  deadlineWrong: number
  reads: string[]
  calls: Array<{ date: string; title: string; line: string; playerId?: string; playerName?: string; verdict: 'open' | 'right' | 'wrong' | 'mixed'; stat?: string }>
}

export interface StaffMeetingProposalView {
  id: string
  /** Who is pitching. */
  speaker: MeetingSpeaker
  title: string
  /** The pitch, incl. the "why". */
  intro: string[]
  options: StaffMeetingOptionView[]
  /** Option the AGM applies if you delegate. */
  defaultOptionId: string
  /** True for an INFO briefing (real numbers, no decision). Optional/additive. */
  info?: boolean
  /** Cited data bullets shown under an INFO briefing. Optional/additive. */
  facts?: string[]
  /** Another staff member's answer to the pitch. Optional/additive. */
  replies?: Array<{ speaker: MeetingSpeaker; text: string }>
  /** The regular meeting: the argument, the men, and the answer once given. Optional/additive. */
  ask?: StaffAskView
}
export interface StaffMeetingView {
  day: number
  year: number
  /** Head coach's opening line. */
  opening: string
  proposals: StaffMeetingProposalView[]
  /** The regular meeting: who is at the table. Optional/additive. */
  people?: StaffMeetingPersonView[]
  /** Earlier calls the meeting opens on. Optional/additive. */
  payoffs?: StaffPayoffView[]
  /** What that page is headed, when it is not the usual. Optional/additive. */
  backTitle?: string
  /** Before a playoff game. Optional/additive. */
  series?: StaffSeriesView
}

/* ── The pre-draft war room (once a year, before the draft). Additive. ── */
export interface PreDraftBoardRowView {
  playerId: string
  name: string
  position: string
  age: number
  club: string
  ourRank: number
  consensusRank: number
  seen: boolean
  watchedBy: string[]
  /** What our coverage actually has on him, in one line. */
  evidence: string
  /** At our first pick: likely gone, a coin flip, or should be there. */
  availability: 'gone' | 'coinflip' | 'there'
  flag?: 'character' | 'medical' | 'unseen'
}
export interface PreDraftMeetingView {
  draftYear: number
  host: MeetingSpeaker
  opening: string
  picksLine: string
  needsLine: string
  board: PreDraftBoardRowView[]
  items: StaffMeetingProposalView[]
  /** The items somebody argues about, as arguments; answers go back under the item's id. Additive. */
  asks?: ScoutAskView[]
  /** Everybody who speaks in them. Additive. */
  people?: StaffMeetingPersonView[]
  /** Every prospect the room may name, for linking names to profiles. Additive. */
  named?: Array<{ playerId: string; name: string }>
  /** Pick swaps the AGM laid out; "make the call" loads one into the trade builder. Additive. */
  moves?: Array<{ kind: 'up' | 'down'; label: string; detail: string; teamId: string; teamAbbr: string; givePicks: string[]; receivePicks: string[] }>
  /** The plan card: one line per pick we hold (docs/DRAFT-PLAN-DESIGN.md). Additive. Submit "Adjust" through
   *  submitPreDraftMeeting choices: `pick:<overall>` -> playerId or 'bpa', `strike:<playerId>` -> '1'. */
  pickPlan?: PickPlan
  /** "Our {year} class": the GM's names and the staff's, by the pick each should be there at. Additive. */
  classList?: ClassList
}
/** The war room's calls as draft day reads them. Additive. */
export interface PreDraftPlanView {
  draftYear: number
  locked: string[]
  boosted: string[]
  dnd: string[]
  /** Moved down our list (sided with the low scout on a split). Additive. */
  sunk?: string[]
  plan: 'bpa' | 'need'
  needGroup?: 'F' | 'D' | 'G'
  delegated: boolean
  /** The plan, pick by pick. Additive. */
  byPick?: Array<{ overall: number; targets: string[]; bpa: boolean }>
}

/* ── Convened scout meeting (recurring recruitment briefing). Additive/optional. ── */
/** One prospect on the meeting's board summary. */
export interface ScoutBoardLineView {
  playerId: string
  name: string
  position: string
  note: string
}
export interface ScoutMeetingView {
  day: number
  year: number
  /** Who's hosting (top scout / Head of Scouting). */
  host: MeetingSpeaker
  /** Host's opening line. */
  opening: string
  /** Prospects your board rates above the public consensus. */
  risers: ScoutBoardLineView[]
  /** Prospects your board rates below the consensus. */
  fallers: ScoutBoardLineView[]
  /** Coverage gaps (positions/regions you're thin on), human-readable. */
  gaps: string[]
  /** Decisions — reuses the staff-meeting proposal/option shapes. */
  proposals: StaffMeetingProposalView[]
  /** The arguments behind the decisions, in the same order, with everything the screen needs to play them. Additive. */
  asks?: ScoutAskView[]
  /** Everybody at the table, with his record and how he leans. Additive. */
  people?: StaffMeetingPersonView[]
  /** Earlier calls that have been settled since. Additive. */
  payoffs?: StaffPayoffView[]
}

/** One argument between the scouts (scoutRoom.ts), the same shape in the war room. Additive. */
export interface ScoutAskView {
  /** The proposal it answers. */
  id: string
  title: string
  kind: import('./scoutRoom').ScoutAskKind
  why: string
  men: import('./staffRoom').AskManView[]
  /** Who has him where, for the ruler. */
  ranks?: import('./scoutRoom').ScoutRank[]
  /** What each side of the table wants. */
  sides: [string, string]
  takes: StaffTakeView[]
  /** What each man has left if the GM leans on him. */
  more: Record<string, string>
  options: Array<{ id: string; label: string; stake: string; result: string; side: 'for' | 'against' | 'none' }>
  /** What the room says to each answer. */
  after: Record<string, StaffTakeView[]>
}

export interface OfferSheetRowView extends PlayerBadge {
  /** Rival club that tendered the sheet. */
  fromTeamAbbr: string
  salary: number
  years: number
  /** Compensation rounds you'd receive if you let him walk (e.g. [1,3]). */
  compRounds: number[]
  /** §B3: days left on the match window. At 0 the calendar holds until the
   *  GM answers (it no longer decides itself). */
  matchDaysLeft?: number
  /** The staff's call: match or take the picks, with the reason in one line.
   *  A hint, never an action. Optional/additive. */
  advice?: { call: 'match' | 'decline'; line: string }
  /** The compensation in words ("a 1st + a 3rd"). Optional/additive. */
  compLabel?: string
}

/** A player an AI club has exposed on the in-season waiver wire, claimable by the
 *  user until the window closes (after which AI clubs get a worst-first crack). */
export interface WaiverWireRowView extends PlayerBadge {
  /** Club that placed him on waivers. */
  fromTeamAbbr: string
  fromTeamName: string
  salary: number
  yearsRemaining: number
  twoWay: boolean
  /** Match days left before the claim window closes. 0 = closes on the next sim. */
  claimDeadlineInDays: number
  /** False when claiming him would breach the cap or the 26-man roster. */
  canClaim: boolean
  /** Why the claim is blocked (when canClaim is false). */
  blockReason?: string
}

/** A pending owner directive awaiting the GM's response. Response to 'getOwnerRequest'. */
export interface OwnerRequestView {
  kind: string
  title: string
  body: string
  /** The ask in the owner's own first-person words, for the living phone. The
   *  `body` is card prose (third person + consequence hints) and must never be
   *  voiced. Optional/additive: absent on pre-existing saves, and the phone
   *  simply doesn't ring for those. */
  spoken?: string
  /** Human hint for the accept choice incl. the board-confidence consequence. */
  acceptHint: string
  declineHint: string
  /** ISO date after which the owner stops asking (an unanswered ask lapses
   *  with a small confidence nick). Optional/additive. */
  answerBy?: string
}

/** Club sponsorship deals + total annual revenue. Response to 'getSponsors'. */
export interface SponsorsView {
  total: number
  deals: Array<{
    kind: 'title' | 'jersey' | 'arena'
    kindLabel: string
    sponsor: string
    value: number
    yearsLeft: number
  }>
}

/** Fan engagement + its effect on the owner budget. Response to 'getFanbase'. */
export interface FanbaseView {
  interest: number
  label: string
  /** Owner-budget multiplier from fan interest, as a percentage (e.g. 105 = 1.05×). */
  budgetFactorPct: number
}

/** The GM's competitive stance + whether a rebuild can be sanctioned. Response to 'getClubDirection'. */
export interface ClubDirectionView {
  direction: 'compete' | 'retool' | 'rebuild'
  /** True when ownership has signed off on a rebuild this season. */
  rebuildSanctioned: boolean
  /** False when the board expects a contender and won't sanction a teardown. */
  canRebuild: boolean
  mandateText: string
}

/** Veteran→rookie mentorships + eligible players. Response to 'getMentorships'. */
export interface MentorshipView {
  pairs: Array<{ mentee: MentorBadge; mentor: MentorBadge }>
  eligibleMentors: MentorBadge[]
  eligibleMentees: MentorBadge[]
}
export interface MentorBadge {
  playerId: string
  name: string
  position: Position
  age: number
}

/** The user GM's standing with each rival club. Response to 'getGMRelationships'. */
export interface GMRelationshipsView {
  rows: Array<{ teamAbbr: string; teamName: string; standing: number; label: string; /** Consequences: what his GM remembers of your last deal. Additive. */ memory?: string }>
  /** GM reputation (anti-cheese): your name around the league. Optional/additive. */
  reputation?: {
    standing: number
    label: string
    /** Relationship points it adds or takes at every table. */
    tilt: number
    /** Calls past the line in the last 30 days. */
    strikes30: number
    notes: Array<{ dateISO: string; delta: number; text: string }>
    rules: string
  }
}

/** The user's GM identity, reputation, and career record. Response to 'getGMProfile'. */
export interface GMProfileView {
  name: string
  reputation: number
  tier: string
  seasons: number
  wins: number
  losses: number
  playoffApps: number
  cupWins: number
  presidentsTrophies: number
  /** Current club name, or null when between jobs (fired). */
  currentClub: string | null
  fired: boolean
  stints: Array<{
    teamAbbr: string
    teamName: string
    fromYear: number
    toYear: number | null
    seasons: number
    record: string
    cupWins: number
    endReason: 'fired' | 'moved' | 'resigned' | 'retired' | null
    /** Consequences phase 2: money earned at this club (salary, bonuses, payout). Additive. */
    earnings?: { salary: number; bonus: number; payout: number }
  }>
  /* ── Consequences layer (docs/CONSEQUENCES.md). All optional/additive. ── */
  /** Labels the GM has earned from his habits, with the reason in numbers. */
  identity?: Array<{ id: string; label: string; why: string }>
  /** The current contract, when employed. */
  contract?: {
    teamAbbr: string
    salary: number
    years: number
    yearsLeft: number
    bonuses: { playoffs: number; perRound: number; cup: number; exceeded: number }
    clauses: { coachFinalSay: boolean; budgetFloor: number | null; noMeddling: boolean }
  } | null
  /** Career money: total and the last lines (newest first). */
  earnings?: { total: number; lines: Array<{ year: number; teamAbbr: string; kind: 'salary' | 'bonus' | 'payout'; amount: number; note: string }> }
  legacy?: { score: number; label: string; turnarounds: number; clubsManaged: number }
  journeyman?: Array<{ id: string; label: string; done: boolean; progress: string }>
  /** What his career reputation does (docs/GM-CAREER-AUDIT.md). Additive. */
  nameEffects?: {
    /** Board patience added each September. */
    patience: number
    /** Free-agent preference for his club, % of an offer. */
    agentEdgePct: number
    /** Trust points at the trade table. */
    tradeTrust: number
    /** Always 0 since the staff market is one list for every club: his name does not make a coach better. */
    coachPull: number
    /** How much less men on the staff market ask of him, in % (additive). */
    staffAskPct?: number
    /** Contract ask points at a new club, and a nobody's. */
    askPoints: number
    askBase: number
  }
  /** Career setting: the board may dismiss the GM. */
  boardCanFire?: boolean
  /** Why the GM is between jobs, when he is. */
  betweenJobs?: 'fired' | 'resigned' | null
  /** Offers from clubs with an open seat (offseason, until the draft). */
  approaches?: Array<{ teamId: string; teamName: string; teamAbbr: string; projectedRank: number; salary: number; years: number }>
  /** The board's new contract for him, on the table until the draft opens. Additive. */
  extension?: {
    /** early = a year still to run; final = the old deal has run out. */
    kind: 'early' | 'final'
    owner: string
    salary: number
    years: number
    currentSalary: number
    clauses: { coachFinalSay: boolean; budgetFloor: number | null; noMeddling: boolean }
    bonuses: { playoffs: number; perRound: number; cup: number; exceeded: number }
    /** How many more times he may ask for something else (0 = take it or leave it). */
    asksLeft: number
    reply?: string
    deadline: string
    ifLeft: string
    ifDeclined: string
  }
  /** Whether resigning is possible right now, and what it costs. */
  resign?: { allowed: boolean; reason?: string; yearsLeft: number; forfeit: number }
  /** Whether retiring is possible right now (offseason only). Additive. */
  retire?: { allowed: boolean; reason?: string }
  /** He has retired: the farewell, and the career is over. Additive. */
  retired?: GMFarewellView
}

/** The GM's farewell when he retires (gmRetire.ts): the record, the trade and
 *  the pick they'll remember, and the Hall's verdict. Additive. */
export interface GMFarewellView {
  name: string
  /** "2031-32": the last season he ran. */
  lastSeason: string
  seasons: number
  record: string
  playoffApps: number
  cupWins: number
  presidentsTrophies: number
  clubs: Array<{ teamAbbr: string; teamName: string; fromYear: number; toYear: number | null; seasons: number; record: string; cupWins: number }>
  bestTrade: { name: string; year: number; partnerAbbr: string } | null
  bestDraftee: { name: string; gp: number } | null
  hall: {
    verdict: 'member' | 'firstBallot' | 'waits' | 'short'
    score: number
    bar: number
    /** Builders waiting with bigger records (when he clears the bar). */
    ahead: number
    classYear: number | null
    line: string
  }
  letter: { headline: string; body: string }
}

/** The user GM's legacy: every club, the players he drafted, the trades that
 *  aged, and where he stands with the Hall (docs/GM-CAREER-AUDIT.md). Response
 *  to 'getGMLegacy'. Additive. */
export interface GMLegacyView {
  name: string
  seasons: number
  record: string
  playoffApps: number
  cupWins: number
  presidentsTrophies: number
  legacy: { score: number; label: string; turnarounds: number }
  clubs: Array<{
    teamId: string
    teamAbbr: string
    teamName: string
    fromYear: number
    toYear: number | null
    seasons: number
    record: string
    playoffApps: number
    cupWins: number
    /** Best league finish there (1 = first); null before a season is done. */
    bestFinish: number | null
    endReason: 'fired' | 'moved' | 'resigned' | 'retired' | null
  }>
  /** His draft picks who have played NHL games, most games first. */
  draftees: Array<{ playerId: string; name: string; teamAbbr: string; year: number; pick: number; gp: number; pts: number }>
  /** Trades re-graded with hindsight. */
  trades: {
    judged: number
    won: number
    lost: number
    best: { name: string; year: number; partnerAbbr: string; verdict: string } | null
    worst: { name: string; year: number; partnerAbbr: string; verdict: string } | null
  }
  /** The builders' bar: seasons and Cups against it, and his class once named. */
  hall: { score: number; bar: number; perSeason: number; perCup: number; seasonsToBar: number; classYear: number | null; inducted: boolean; line: string }
}

/** The owner's job interview for a GM seat (consequences phase 2, F/G). */
export interface GMInterviewView {
  teamId: string
  teamName: string
  teamAbbr: string
  owner: string
  /** The club's real situation, in facts. */
  situation: string[]
  questions: Array<{ id: string; prompt: string; options: Array<{ id: string; label: string }> }>
  offer: { salary: number; years: number; bonuses: { playoffs: number; perRound: number; cup: number; exceeded: number } }
  reputation: number
  /** True when taking this job means leaving a current one. */
  employed: boolean
  leavingCost: { yearsLeft: number; forfeit: number } | null
  /* ── The decided interview (docs/GM-CAREER-AUDIT.md). All additive. ── */
  /** courting / approach / sure seats always offer; an open seat can be lost. */
  seat?: 'courting' | 'open' | 'sure' | 'approach'
  /** The other candidates in the room. */
  shortlist?: Array<{ name: string; line: string }>
  /** Plain words on where his name puts him before he answers. */
  standing?: string
  /** This summer's interview here, once he has sat it: replies and the call. */
  verdict?: { offered: boolean; lines: Array<{ speakerId: string; text: string }>; summary: string; answers: Record<string, string> } | null
}

/** The GM's answers and asks when taking a job (acceptGMJob terms). */
export interface GMJobTerms {
  /** question id → option id (the 'plan' answer becomes the season mandate). */
  answers?: Record<string, string>
  /** Contract ask; absent = the offer as written. */
  ask?: { salaryMult: number; years: number; coachFinalSay: boolean; budgetFloor: boolean; noMeddling: boolean }
}

/** Open GM vacancies the user can take. Response to 'getGMJobMarket'. */
export interface GMJobMarketView {
  reputation: number
  tier: string
  /** True when the user is between jobs and may accept an opening. */
  available: boolean
  openings: Array<{
    teamId: string
    teamName: string
    teamAbbr: string
    projectedRank: number
    interest: 'courting' | 'open' | 'longshot'
    blurb: string
    /** Will hire him whatever he says (never a dead end). Additive. */
    sure?: boolean
    /** This summer's interview here, once sat. Additive. */
    interviewed?: 'offered' | 'lost'
    /** Who got the job instead. Additive. */
    hired?: string
  }>
}

export interface OffseasonView {
  year: number
  stage: 'awards' | 'draft' | 'resign' | 'freeAgency' | 'preseason'
  stageLabel: string
  /** A new club's first summer: no season came before it, so no champion and no trophies. Additive. */
  firstJune?: true
  /** Every pick of this summer's draft is in. */
  draftDone?: boolean
  /** Awards stage: champion + league award winners. */
  awards: Array<{ award: string; winner: PlayerBadge & { teamAbbr: string } } > | null
  championTeamName: string | null
  /** Re-sign stage: the user's expiring contracts. */
  expiring: ResignRowView[]
  /** Re-sign stage: rival offer sheets on your RFAs — match or take compensation. */
  offerSheets?: OfferSheetRowView[]
  /** §B1: which day of the June window you're on, and how many it runs.
   *  Optional/additive — absent outside the re-sign stage. */
  resignDay?: number
  resignWindowDays?: number
  /** Work queue J (additive): the window's one day count, the same one the
   *  Continue label reads. Every day label on the screen uses it. */
  resignClock?: {
    camp: boolean
    campDay: number | null
    day: number
    total: number
    todayLabel: string
    pressesToJulyFirst: number
    nextLabel: string
  }
  /** Free-agency stage. */
  freeAgents: FreeAgentRowView[]
  /** Free-agency stage (additive): the market day. 0 = the morning of July 1,
   *  before the phones open at noon; 1 = July 1 itself, the frenzy. */
  faDay?: number
  /** Free-agency stage (additive): the July wire, newest first — every
   *  signing this summer with the bidding behind it. */
  faWire?: FaWireEntry[]
  /** Pending arbitration awards — accept or walk (M2). Optional/additive. */
  arbitration?: Array<{
    playerId: string; name: string; position: string; age: number; salary: number; years: number
    /** Offseason 3.0 (additive): false = filed, hearing still to come (the
     *  award is sealed; `salary` then shows the settlement figure). */
    heard?: boolean
    clubFiling?: number
    playerFiling?: number
    /** Settle at the door: the midpoint of the filings. */
    settleAt?: number
    /** Market day of the hearing (July N). */
    hearingDay?: number
    /** The club took him to the hearing (club-elected arbitration). */
    elected?: boolean
  }>
  /** NEXT season's books (expired deals off them): the figure the re-sign and
   *  free-agent gates check against. */
  capUsed: number
  /** This season's books, when they differ (expiring deals still on them).
   *  Optional/additive. */
  capUsedThisSeason?: number
  salaryCap: number
  /** What needs the GM's own decision today, in the order the summer runs.
   *  `anchor` names the section of the desk that holds it. Empty when nothing
   *  is waiting. Optional/additive. */
  decisions?: OffseasonDecisionView[]
  /** Unsigned draft picks whose rights run out this summer, with the staff's
   *  one-line call beside each. Optional/additive. */
  expiringRights?: Array<{
    playerId: string; name: string; position: string; age: number
    /** Where he plays. */
    club: string
    /** The day the rights run out, as the profile prints it. */
    date: string
    /** The staff's call, as a label ("Sign him now"). A hint, never an action. */
    advice: string
  }>
}

/** One thing on the offseason desk that is waiting on the GM. */
export interface OffseasonDecisionView {
  id: 'draft' | 'offerSheets' | 'counters' | 'qualifying' | 'unsigned' | 'rights' | 'arbitrationSettle' | 'arbitrationAward' | 'roster' | 'staff' | 'gmContract' | 'retiring'
  /** "2 qualifying offers undecided". */
  label: string
  count: number
  /** What happens if it is left alone, in a few words. */
  ifLeft: string
  /** Section of the desk: 'draft' | 'offerSheets' | 'resign' | 'rights' | 'arbitration' | 'market', or 'staffDeals' (its own screen). */
  anchor: string
}

export interface PayrollRowView extends PlayerBadge {
  salary: number
  yearsRemaining: number
  expiryYear: number
  noTradeClause: boolean
  twoWay: boolean
}

export interface FinanceView {
  salaryCap: number
  /** In the summer, NEXT season's books (expired deals off them). */
  capUsed: number
  capSpace: number
  /** Summer only: this season's figure with the expiring deals still on it.
   *  Optional/additive. */
  capUsedThisSeason?: number
  /** Buyout dead-cap charge counted against this club's cap (M2). Optional/additive. */
  deadCap?: number
  /** #157: LTIR cap relief currently in effect — lowers capUsed while a long-term
   *  injured player is on IR. Absent (0) when nobody is on LTIR. */
  ltirRelief?: number
  /** League salary floor (minimum payroll). */
  salaryFloor?: number
  /** True when this club's payroll sits below the floor. */
  underFloor?: boolean
  budget: number
  payroll: PayrollRowView[]
  /** Contracts expiring at season end. */
  expiring: PayrollRowView[]
  /** League average payroll for context. */
  leagueAvgPayroll: number
  /** Salary split by position group (Forwards / Defense / Goaltending). */
  byPosition?: Array<{ group: string; total: number; count: number }>
  /** Committed cap hit for the current season and the next few years. */
  commitments?: Array<{ year: number; committed: number; players: number }>
  /** Estimated revenue / sponsorship picture (market-derived, deterministic). */
  revenue?: {
    marketSizeLabel: string
    estimatedRevenue: number
    lines: Array<{ source: string; amount: number }>
    /** #173: live cadence — gate + merch now scale with fan interest (a winning,
     *  popular club fills the building) and the GM's ticket-pricing lever. */
    fanInterest?: number
    fanInterestLabel?: string
    /** Estimated attendance as a % of capacity (0–100+). */
    attendancePct?: number
    ticketPricing?: 'value' | 'standard' | 'premium'
    /** Season operating result estimate = revenue − payroll − staff pay. */
    operatingResult?: number
  }
  /** What the staff costs this season, settlements included. Additive. */
  staff?: { total: number; coach: number; rest: number; owed: number; budget: number; waiting: number }
}

/* ────────────────────────── playoffs ────────────────────────── */

export interface SeriesView {
  seriesId: string
  round: number
  highSeed: { teamId: string; name: string; abbr: string; seed: number; wins: number }
  lowSeed: { teamId: string; name: string; abbr: string; seed: number; wins: number }
  /** "BOS leads 3-2", "Series tied 1-1", "NYR wins 4-1". */
  statusLabel: string
  finished: boolean
  involvesUser: boolean
  games: Array<{
    gameNumber: number
    homeAbbr: string
    awayAbbr: string
    homeGoals: number
    awayGoals: number
    overtime: boolean
    /** Overtime periods it took (1 = OT, 2 = 2OT). Optional/additive: absent on
     *  games played before it was recorded, and on regulation games. */
    otPeriods?: number
    /** Who scored the game-winner ("C. Makar"). Optional/additive. */
    winnerGoal?: string
  }>
  /** The conference the series belongs to; absent for the final. Optional/additive. */
  conference?: string
  /** The games still to come and their dates, the next one first; `ifNeeded`: only if the series gets that far.
   *  Optional/additive: absent once it is over. */
  upcoming?: Array<{ gameNumber: number; date: string; homeAbbr: string; awayAbbr: string; ifNeeded?: true }>
  /** docs/PLAYOFFS.md — what the next game means ("Game 7", "Game 5 · Colorado can close it out"). */
  stakesLabel?: string
  /** "Colorado lead 3-1" in words, the clubs' short names. */
  seriesLine?: string
  /** The storylines the series has produced, most telling first. */
  storylines?: string[]
  /** Series leaders: points, hits, each club's goalie. */
  leaders?: Array<{ label: string; name: string; teamAbbr: string; line: string }>
}

export interface PlayoffBracketView {
  year: number
  bestOf: number
  rounds: Array<{ round: number; name: string; series: SeriesView[] }>
  championTeamName: string | null
  /** Null once the user's club is eliminated (or never qualified). */
  userAlive: boolean
  userQualified: boolean
  /** docs/PLAYOFFS.md — the user's live series id (for the screen to lead with it). */
  userSeriesId?: string
  /** What earlier springs left behind, newest first ("2026: came back from 3-1 against Dallas"). */
  memories?: string[]
  /** The pre-game playoff meeting is waiting (docs/PLAYOFFS.md §2). */
  meetingDue?: boolean
  /** The bracket as it would be seeded from today's standings (regular season).
   *  Optional/additive. */
  projected?: boolean
  /** The GM's club, for the bracket to mark. Optional/additive. */
  userTeamId?: string
  /** Conference names in league order, for the bracket's two sides. Optional/additive. */
  conferences?: string[]
}

/** One skater's playoff line (docs/PLAYOFFS.md §5). */
export interface PlayoffSkaterRow {
  playerId: string
  name: string
  teamAbbr: string
  position: string
  gp: number
  goals: number
  assists: number
  points: number
  plusMinus: number
  pim: number
  ppGoals: number
  shGoals: number
  gwGoals: number
  otGoals: number
  shots: number
  /** Seconds per game. */
  atoi: number
}

/** One goalie's playoff line. */
export interface PlayoffGoalieRow {
  playerId: string
  name: string
  teamAbbr: string
  gp: number
  wins: number
  losses: number
  savePct: number
  gaa: number
  shutouts: number
  saves: number
  shotsAgainst: number
  /** Goals he scored himself: there only when he has one. Additive. */
  goals?: number
}

/** Playoff statistics for one spring: the live one or an archived year. */
export interface PlayoffStatsView {
  /** The spring shown; null when no spring has been played yet. */
  year: number | null
  /** Every spring on file, newest first. */
  years: number[]
  /** True while that spring is still being played. */
  live: boolean
  skaters: PlayoffSkaterRow[]
  goalies: PlayoffGoalieRow[]
  userTeamAbbr: string
}

/* ────────────────────────── match center / box score ────────────────────────── */

export interface BoxScoreSkaterRow extends PlayerBadge {
  goals: number
  assists: number
  shots: number
  penaltyMinutes: number
  toi: number
}

export interface BoxScoreGoalieRow extends PlayerBadge {
  saves: number
  shotsAgainst: number
  goalsAgainst: number
}

export interface GoalLogRow {
  period: number
  /** "12:34" elapsed in period. */
  clock: string
  teamAbbr: string
  scorer: string
  assists: string[]
  strength: 'ev' | 'pp' | 'sh' | 'en'
  homeScore: number
  awayScore: number
}

export interface PenaltyLogRow {
  period: number
  clock: string
  teamAbbr: string
  player: string
  infraction: string
  minutes: number
}

export interface BoxScoreView {
  homeAbbr: string
  awayAbbr: string
  homeName: string
  awayName: string
  homeGoals: number
  awayGoals: number
  decidedBy: GameResult['decidedBy']
  /** Goals per period, index 0 = P1; OT periods appended. */
  homeByPeriod: number[]
  awayByPeriod: number[]
  homeShots: number
  awayShots: number
  goals: GoalLogRow[]
  penalties: PenaltyLogRow[]
  homeSkaters: BoxScoreSkaterRow[]
  awaySkaters: BoxScoreSkaterRow[]
  homeGoalies: BoxScoreGoalieRow[]
  awayGoalies: BoxScoreGoalieRow[]
}

/* ────────────────────────── match night (P6 B6.1/B6.2) ────────────────────────── */

/** One "key to the game" on the pregame frame — a real delta, with the numbers. */
export interface MatchKeyView {
  title: string
  detail: string
}

/** One club's side of the pregame lineup card. */
export interface MatchLineupSideView {
  teamId: string
  teamAbbr: string
  record: string
  /** Projected forward lines (names), L1 first. */
  forwardLines: string[][]
  /** Projected defense pairs (names), top pair first. */
  defensePairs: string[][]
  /** Projected starter and his season line (".914 · 12-6-2"), null if none dressed. */
  starter: { name: string; seasonLine: string } | null
}

/**
 * The compact match-day frame shown by Continue when the next day to sim has a
 * user game (B6.1, simmed-game path). Response to 'getMatchDayPreview'.
 */
export interface MatchDayPreviewView {
  day: number
  date: string
  home: boolean
  playoff: boolean
  opponentTeamId: string
  opponentName: string
  opponentAbbr: string
  opponentRank: number
  rivalryLabel: string | null
  /** Set when it is played outside. Additive. */
  outdoor?: OutdoorView
  /** All-time series line from the World Chronicle, when history exists. */
  allTime: string | null
  /** Pregame storyline (revenge game etc.) from the chronicle. */
  storyline: string | null
  /** 2–3 keys to the game derived from real state deltas. */
  keys: MatchKeyView[]
  user: MatchLineupSideView
  opponent: MatchLineupSideView
  /** The system matchup (docs/COUNTERS.md). Optional (absent on older builds / no coach systems). */
  matchup?: MatchupScoutView
}

/** Tonight's system matchup, as the coaching staff reads it before puck drop. */
export interface MatchupScoutView {
  /** Their system ("Low-Event Trap") and its forecheck ("1-3-1 Neutral-Zone Trap"). */
  oppSystem: string
  oppForecheck: string
  /** Additive (28 December): their coach has a plan for us tonight; `oppSystem` is that plan, not their usual game. */
  oppPlan?: boolean
  /** Ours tonight (a one-game plan when one is set). */
  userSystem: string
  /** What each rule that fires means for us: true = it helps us. */
  notes: Array<{ text: string; forUs: boolean }>
  /** 'edge' | 'even' | 'against': how the matchup leans for us with tonight's systems. */
  lean: 'edge' | 'even' | 'against'
  /** The coach's best one-game reply, when there is a real one: pass `direction` to suggestToCoach. */
  counter: { system: string; forecheck: string; direction: string; why: string } | null
  /** The one-game plan already agreed for tonight (its system name), if any; pass `cancelDirection` to drop it. */
  planSet: string | null
  cancelDirection: string
}

export interface ThreeStarView {
  playerId: string
  name: string
  teamAbbr: string
  /** "2 G, 1 A" / "31 sv on 33". */
  statLine: string
  /** Game rating 0–10. */
  rating: number
}

export interface TurningPointView {
  period: number
  clock: string
  scorerName: string
  /** Human line: "Period 3, 14:22 — Smith's go-ahead goal broke the 2–2 tie." */
  text: string
}

/**
 * Postgame receipts (B6.2): the result presented properly after a simmed or
 * watched user game. Response to 'getPostgameReceipt'; null when the latest
 * advance didn't play a user game.
 */
export interface PostgameReceiptView {
  day: number
  date: string
  /** Schedule game id (deep-link to the match center box score). */
  gameId: string
  playoff: boolean
  won: boolean
  decidedBy: GameResult['decidedBy']
  userHome: boolean
  homeAbbr: string
  awayAbbr: string
  homeGoals: number
  awayGoals: number
  /** Goals per period, index 0 = P1; OT appended. */
  homeByPeriod: number[]
  awayByPeriod: number[]
  homeShots: number
  awayShots: number
  /** Three stars of the game, first star first (both clubs eligible). */
  stars: ThreeStarView[]
  /** User club's player grades (game ratings), best first. */
  grades: Array<{ playerId: string; name: string; rating: number }>
  turningPoint: TurningPointView | null
  /**
   * A5: the short write-up of the game — shape, the man who decided it, and
   * (when the stream actually contained one) the low-percentage thing that
   * happened. Rendered as a lede above the turning point, which keeps its own
   * one-liner. Empty string when there is nothing to say.
   */
  matchReport: string
  /** Coach's postgame word, in his own demeanor. */
  quote: { speaker: string; text: string } | null
  /** B6.3: the persistent storyline written to the chronicle tonight, if any. */
  storyline: string | null
  /**
   * Postgame truth (docs/COUNTERS.md): what actually decided the game, measured
   * from the event stream and the box score. Optional (absent on older receipts).
   */
  why?: PostgameWhyView
}

/** The night's measured causes, biggest first, for the receipt and the assistant's read. */
export interface PostgameWhyView {
  /** The assistant coach's read: one clipped line per factor, biggest first (max 3). */
  read: string[]
  /** The decisive factor's kind ('specialTeams', 'oppGoalie', 'system', …), null on a night with nothing to say. */
  decisive: string | null
  /** Who it went for. */
  favours: 'us' | 'them' | null
  /** Both systems tonight, as the coaches call them ("Heavy Forecheck"). */
  userSystem: string | null
  oppSystem: string | null
  /** Shots, expected goals and good chances for each club. */
  us: { shots: number; xg: number; goodChances: number; ppGoals: number; ppChances: number }
  them: { shots: number; xg: number; goodChances: number; ppGoals: number; ppChances: number }
}

/* ────────────────────────── AHL farm system views ────────────────────────── */

/**
 * AHL standings for the league-wide affiliate league.
 * Response to 'getAhlStandings'.
 */
export interface AhlStandingsView {
  /** Sorted best-first. */
  rows: StandingRowView[]
}

/**
 * AHL affiliate roster for the user's organisation.
 * Reuses SquadRowView; the teamName is the affiliate's name.
 * Response to 'getAhlSquad'.
 */
/** One of the GM's men at the club one level under his farm (engine/league/lowerFarm.ts). */
export interface LowerFarmRow extends PlayerBadge {
  gp: number
  goals: number
  assists: number
  savePct?: number
  wins?: number
  /** More than a point a game over his last five, or .930 for a goalie over three or more. */
  hot: boolean
  sinceISO: string
  injury?: string
}

/** The club one level under the farm and the GM's men there. */
export interface LowerFarmView {
  hasClub: boolean
  teamId: string
  name: string
  league: string
  place: string
  /** The other big clubs that send men there. */
  sharedWith: string[]
  record: { wins: number; losses: number; otl: number; points: number; rank: number; of: number } | null
  seasonOver: boolean
  max: number
  rows: LowerFarmRow[]
  /** What the assistant GM would do, each one click away. */
  ideas: Array<{ playerId: string; name: string; position: Position; age: number; move: 'down' | 'up'; why: string }>
  /** Every man on the farm: may he go today, and why not. */
  farmGates: Array<{ playerId: string; ok: boolean; why: string }>
}

export interface AhlSquadView {
  /** AHL affiliate team name, e.g. "Springfield Falcons AHL". */
  teamName: string
  /** AHL team id. */
  teamId: string
  rows: SquadRowView[]
  rosterCount: number
  /** True when the user's NHL team has an AHL affiliate configured. */
  hasAffiliate: boolean
}

/* ────────────────────────── inbox ────────────────────────── */

/** One response choice the GM can pick for a player concern. */
export interface InteractionOptionView {
  id: string
  label: string
}

/** An open player→GM concern surfaced in the inbox for a response. */
export interface PlayerInteractionView {
  id: string
  playerId: string
  playerName: string
  faceId?: string
  kind: string
  severity: 'mild' | 'serious'
  message: string
  /** True when `message` is an authored office SCENE (narrated prose) rather than
   *  the player's own first-person words — the phone must lift the dialogue out
   *  of it, and must not ring at all if there is none. Optional/additive. */
  scene?: true
  /** Whose voice speaks the dialogue in a scene. Absent = the player. */
  speaker?: SceneSpeaker
  /** Raised in person in the office: the phone never rings for it. */
  inPerson?: true
  /** You asked HIM in (the Dynamics screen). Optional/additive. */
  byGm?: true
  /** Where the talk is held on the phone (docs/PHONE.md), and its id there. Optional/additive. */
  threadId?: string
  talkId?: string
  /** He is in your office, not on the phone. Optional/additive. */
  office?: true
  /** What he says when he rings, where `message` is a scene. Optional/additive. */
  spoken?: string
  /** You have heard him out or let him ring. Optional/additive. */
  heard?: true
  day: number
  year: number
  options: InteractionOptionView[]
}

/** Data-analyst hire screen: who's hired + the hiring market. */
export interface DataAnalystView {
  hired: { id: string; name: string; rating: number; judgment: number; specialty: string } | null
  candidates: Array<{ id: string; name: string; rating: number; judgment: number; specialty: string; salary: number; stars?: number }>
}

export interface InboxView {
  items: NewsItem[]
  /** The last talk of the week: a record line with a way to the thread. Optional/additive. */
  talked?: { threadId: string; name: string; faceId?: string; outcome?: string }
  unread: number
  /** Ids of unread HIGH-priority mail (a decision on your club, a big story),
   *  listed first by the inbox. Optional/additive. */
  important?: string[]
  /** QoL "Needs me": ids of unread mail asking the GM to DO something — a
   *  button to act, prospects or offers to answer, or contract/trade/injury
   *  news on his own club. Optional/additive. */
  needsMe?: string[]
  /**
   * Open player→GM concerns awaiting a response. Optional/additive for save
   * compat (absent = no interactions surfaced).
   */
  interactions?: PlayerInteractionView[]
  /**
   * Minimal player info keyed by playerId for items that reference a player.
   * Enables the inbox to show PlayerFace thumbnails and link to profiles.
   * Optional for backward compat (absent = no thumbnails).
   */
  playerInfo?: Record<string, { name: string; faceId?: string }>
  /**
   * Minimal team info keyed by teamId for items that reference a team.
   * Optional for backward compat.
   */
  teamInfo?: Record<string, { abbreviation: string; primaryColor: number }>
  /**
   * Playtest #10: the GM's current prospect-triage state, so digest cards can
   * reflect tracked/passed status when re-read. Present only when some item
   * carries embedded prospect cards. Optional/additive.
   */
  prospectTriage?: { shortlisted: string[]; dismissed: string[] }
}

/* ────────────────────────── snapshot (save format) ────────────────────────── */

/**
 * Career snapshot — the entire save game, version-enveloped. Built by
 * Career.exportSnapshot(), restored by Career.fromSnapshot(). MUST stay
 * JSON-serializable: Maps are flattened to entry arrays.
 */
export interface SerializedLeagueData {
  league: unknown
  /** [teamId, Team][] */
  teams: Array<[string, unknown]>
  /** [playerId, Player][] */
  players: Array<[string, unknown]>
}

export interface SeasonSummary {
  year: number
  championTeamId: string | null
  championTeamName: string | null
  /** User club's final regular-season rank. */
  userRank: number
  pointsLeader: { name: string; points: number } | null
}

export interface CareerSnapshot {
  version: 1
  savedAt: string
  /** Display-only: the in-game calendar date the save was written on (YYYY-MM-DD), for the save list. Absent on older saves. */
  gameDateISO?: string
  saveName: string
  seed: number
  userTeamId: string
  phase: CareerPhase
  currentDay: number
  year: number
  leagueData: SerializedLeagueData
  standings: Array<[string, unknown]>
  playerTotals: Array<[string, unknown]>
  gamesPlayed: Array<[string, number]>
  news: NewsItem[]
  newsCounter: number
  playoffs: PlayoffsState | null
  offseason: import('@domain').OffseasonState | null
  picks: DraftPick[]
  /** Rival offer sheets pending on the user's RFAs (re-sign window). Additive;
   *  absent on pre-offer-sheet saves → restored as empty. */
  offerSheets?: Array<{ playerId: string; fromTeamId: string; salary: number; years: number; decideDay?: number }>
  /** Built-in portraits worn by staff: faceId -> last season (career/faceDesk.ts). Additive; absent on old saves. */
  staffFaces?: Record<string, number>
  /** Portraits of players' agents, by name. Additive. */
  agentFaces?: Record<string, { faceId?: string; born?: number }>
  /** Player ids: whose built-in face the GM has seen, and who was given another one (career/faceDesk.ts). Additive; absent on old saves. */
  faceMemory?: { seen: string[]; moved: string[] }
  /** What fights have left on men's faces, player id -> marks with the day they happened, until they heal (domain/faceMarks.ts). Additive; absent on old saves and when nobody has any. */
  fightMarks?: Record<string, KeptMark[]>
  /** Built-in portraits of the made-up greats from before the career: name in lower case -> faceId (career/faceDesk.ts). Additive; absent on old saves. */
  pastFaces?: Record<string, string>
  /** Live in-season waiver-wire entries. Additive; absent on old saves → empty. */
  waiverWire?: Array<{ playerId: string; fromTeamId: string; placedDay: number }>
  /** Per-team hot/cold streak counters for ambient news. Additive; absent → empty. */
  teamStreaks?: Array<[string, number]>
  /** The user's GM identity + reputation + job history. Additive; absent → lazily created. */
  gmState?: import('@engine/league/gmCareer').GMState
  /** Open GM vacancies when the user is between jobs. Additive; absent → none. */
  gmJobMarket?: Array<import('@engine/league/gmCareer').GMJobOpening>
  /** Pending owner directive. Additive; absent → none. */
  ownerRequest?: import('@engine/league/ownerMeddling').OwnerRequest
  /** Feud arcs (story audit 2026-10 §4). Optional/additive. */
  feudState?: import('@engine/league/feudArc').FeudState
  /** Off-ice storylines (docs/STORYLINES.md). Optional/additive: an old save starts with none. */
  storylines?: import('@engine/story/storylines').StorylineState
  /** The phone: threads, open talks, what was said. Additive. */
  phone?: import('@engine/phone/types').PhoneState
  /** The first-season mentor (docs/MENTOR.md). Optional/additive: absent = mentor off (old save). */
  mentor?: import('./mentor').MentorState
  /** The mods the career runs with (docs/WORKSHOP.md): its database mod plus the facepacks/kits running when it was saved. Stamped by the renderer at save time, compared on load. Optional/additive: absent = saved before mods were tracked. */
  mods?: import('@domain/modManifest').SaveModRef[]
  /** Rivalry heat carried between meetings (league/heatLedger.ts). Optional/additive — absent = no history. */
  heatLedger?: import('@engine/league/heatLedger').HeatLedgerState
  /** The game version and rules edition the career was STARTED on (docs/YEARLY-UPDATES.md §4, item 4).
   *  Optional/additive: absent = started before stamps (unknown); never rewritten once set. */
  startedOn?: import('@data/buildStamp').BuildStamp
  /** Ironman: the career has one save file, named after this id, and every write goes there (lib/ironman.ts). Optional/additive. */
  ironman?: { id: string }
  /** The game version and rules edition this file was SAVED with. Optional/additive: absent = an older build. */
  savedWith?: import('@data/buildStamp').BuildStamp
  /** An international tournament in progress (loop audit F18). Optional/additive. */
  intlPending?: {
    kind: import('@domain').IntlEventKind
    year: number
    finalDay: number
    eventLabel: string
    record: import('@domain').IntlEventRecord
    lines: import('@domain').IntlPlayerLine[]
    injured: Array<{ playerId: string; nation: string; games: number }>
    beats: import('@engine/world/intlStages').IntlBeat[]
  }
  /** The GM retired: his farewell, and the career is over. Optional/additive. */
  gmRetired?: GMFarewellView
  /** World Juniors releases the GM decided for his NHL teenagers this season (playerId → loan / keep). Optional/additive. */
  wjRelease?: { year: number; decisions: Array<[string, 'loan' | 'keep']> }
  /** International squads named and waiting for their opening day. Optional/additive. */
  intlNamed?: Array<{
    kind: import('@domain').IntlEventKind
    year: number
    selectionDay: number
    eventLabel: string
    rosters: Array<[string, string[]]>
    squads: Array<[string, import('@domain').IntlSquadEntry[]]>
    declined: import('@domain').IntlDecline[]
  }>
  /** A tournament being played game by game (fixtures, results, lines). Optional/additive. */
  intlLive?: import('@engine/world/international').IntlLive & {
    eventLabel: string
    squadEntries: Array<[string, import('@domain').IntlSquadEntry[]]>
    declined: import('@domain').IntlDecline[]
    reportedDays: number[]
  }
  /** Hockey soul leftovers (docs/HOCKEY-SOUL.md). Additive; absent = starts fresh. */
  soul?: {
    netOwner?: Array<[string, string]>
    netMail?: { year: number; sent: number; lastDay: number }
    /** Every outdoor game this career has had, and the ones to come. */
    outdoor?: import('@engine/league/outdoorGames').OutdoorPick[]
    outdoorSince?: number
  }
  /** User GM's standing with each rival club (teamId → 0–100). Additive; absent → neutral. */
  gmRelationships?: Array<[string, number]>
  /** The consequences layer (trade trust, revenge, re-grades, coach grades, GM identity,
   *  GM contract/earnings/legacy, firing toggle). Additive; absent → fresh defaults
   *  (board can fire: on). Shape: engine/career/consequences.ts ConsequencesState. */
  consequences?: unknown
  /** Veteran→rookie mentorships (menteeId → mentorId). Additive; absent → none. */
  mentorships?: Array<[string, string]>
  /** GM's declared competitive stance. Additive; absent → 'compete'. */
  clubDirection?: 'compete' | 'retool' | 'rebuild'
  /** Fan engagement (0–100). Additive; absent → 60. */
  fanInterest?: number
  /** #173: ticket-pricing lever. Additive; absent → 'standard'. */
  ticketPricing?: 'value' | 'standard' | 'premium'
  /** Captured baseline owner budget for fan-scaling. Additive; absent → 0 (recapture). */
  baseBudget?: number
  history: SeasonSummary[]
  /**
   * Season counters not derivable from playerTotals (added after v1 froze;
   * optional so older saves load with empty counters).
   */
  extraStats?: {
    goalieWins: Array<[string, number]>
    goalieLosses: Array<[string, number]>
    ppGoals: Array<[string, number]>
    ppAssists: Array<[string, number]>
    /** #175: shorthanded splits — optional so pre-#175 saves load (absent → empty). */
    shGoals?: Array<[string, number]>
    shAssists?: Array<[string, number]>
    /** Per-season goalie shutouts — optional so older saves load (absent → empty). */
    shutouts?: Array<[string, number]>
    /** What each man has done for each club this season, in the order he joined them. Absent on older saves. */
    clubs?: Array<[string, import('@engine/story/careerRecord').ClubShare[]]>
  }
  /**
   * Scouting fog-of-war state (added after v1 froze; optional so older saves
   * load and get createInitialScouting applied as a fallback).
   */
  scouting?: ScoutingState
  /**
   * Story-layer states (all added after v1 froze; every field is optional and
   * additive so older saves load with sensible re-initialized fallbacks).
   */
  arcs?: ArcsState
  records?: RecordsState
  expectations?: ExpectationsState
  /** In-season fan mood + the pressure beats already told (E3). Optional/additive:
   *  an older save reseeds it from carry-over fan interest on the next check. */
  pressure?: PressureState
  /** Completed seasons each club's current head coach has served (E3 carousel).
   *  Optional/additive; an absent entry reads as a first-year bench. */
  coachTenure?: Array<[string, number]>
  /** Benches already changed league-wide this season (E3 carousel cap). */
  midSeasonCoachFirings?: number
  /** In-season extensions signed but not yet started (E2). Optional/additive. */
  pendingExtensions?: PendingExtension[]
  /** AI clubs' early extensions waiting to start (additive 2026-12-20). */
  aiPendingExtensions?: PendingExtension[]
  /** What every man believes about his club, and what he remembers (career/mindDesk.ts). Absent in older saves: each man
   *  starts from what the save already knows of him. */
  minds?: import('@engine/career/mindDesk').MindState
  /** Deals agreed in the spring that start next season. Optional/additive. */
  springDeals?: Array<{ playerId: string; kind: 'entryLevel' | 'freeAgent'; offer: import('../league/negotiation').ContractOffer; age: number; rolePitch?: import('../league/negotiation').NegotiationState['rolePitch'] }>
  /** This spring's college free-agent market (additive, 2026-12-20). */
  collegeMarket?: { year: number; ids: string[]; aiDay: number }
  /** The free-agent market as it stood. Without it a load rebuilt the list from
   *  `league.players`, which leaves out men who came up through a farm club. Optional/additive. */
  faPool?: string[]
  /** Live early-signing concessions from authored scenes (E2). Optional/additive. */
  extensionDiscounts?: ExtensionDiscount[]
  /** Farm/prospect beats already told + the cadence counters (E1). Optional/additive. */
  clubBeats?: {
    told: string[]
    lastDay: number
    thisSeason: number
    /** A newly acquired player owed a role conversation on the next quiet day. */
    queuedArrival?: string
    /** Season in which the affiliate's playoff trip was already offered. */
    farmTripYear?: number | null
    /** Promotion and relegation: the seasons the GM's own move, and the eve of the last night, were told. */
    tierTold?: number
    tierEve?: number
    /** Season the GM actually travelled to watch the farm's run. */
    farmTripAttended?: number | null
    /** Last resolved farm bracket (E1). */
    farmPlayoffs?: FarmPlayoffResult | null
  }
  /** World Chronicle — permanent event memory (Living World LW1). Optional/additive. */
  chronicle?: ChronicleState
  /** Season Wrapped — every year's built card sequence + its bookkeeping
   *  (docs/SEASON-WRAPPED.md). Optional/additive: absent on older saves. */
  wrapped?: import('@engine/story/wrapped').WrappedState
  /** Stories in the numbers: the tape, the public pieces, our analyst's reports. Optional: older saves start empty. */
  numbers?: import('@engine/story/numbers/desk').NumbersDesk
  /** Named AI GM personas per club (Living World LW2). Optional/additive. */
  gmPersonas?: Array<[string, GmPersona]>
  /** The AI-AI trade market's clock and the deals in talks, so a reloaded save
   *  keeps the same league trades (the market RNG is seeded by the clock).
   *  Optional/additive — absent = a fresh market (the old behaviour). */
  leagueMarket?: {
    clock: number
    dealCounter: number
    pending: Array<{
      id: string
      deal: import('@engine/league/aiMarket').LeagueDeal
      openedTick: number
      closeTick: number
      openedDay: number
      year: number
      window: import('@engine/league/aiMarket').MarketWindow
      willClose: boolean
    }>
    fizzled: Array<{ id: string; year: number; deal: import('@engine/league/aiMarket').LeagueDeal }>
  }
  /** GM reputation state (anti-cheese). Optional/additive — absent = a fresh name. */
  gmReputation?: import('./gmReputation').GmReputationState
  /** Hockey soul state (the code, named lines, Conn Smythe race, Cup summer,
   *  EBUG latch). Optional/additive — absent = a fresh start. */
  hockeySoul?: {
    codeDebts: Array<{ year: number; day: number; oppId: string; victimId: string; hitterId: string; raised: boolean; interactionId?: string; answered?: boolean }>
    codeHeat: { year: number; oppId: string } | null
    codeSettled?: Array<{ year: number }>
    lineTogether: Array<[string, { gp: number; pts: number }]>
    namedLines: Array<{ key: string; ids: string[]; name: string; year: number; active: boolean }>
    playoffLines: import('../story/hockeySoul').PlayoffLine[]
    cupSummer: string[]
    ebugYear: number
    cupTraditionsDone: boolean
    /** The night the Cup was won or lost, not watched yet. Additive. */
    cupNight?: import('../story/afterGame').CupNight
  }
  /** docs/PLAYOFFS.md — the spring's series lines, previews sent, the one
   *  rivalry mail per series, and the memories our springs left. Optional/additive. */
  playoffStory?: {
    tally: Record<string, { players: Record<string, import('../story/seriesStory').SeriesPlayerFact>; otGoals: import('../story/seriesStory').SeriesOtGoal[] }>
    previewed: string[]
    rivalryNoted: string[]
    memories: import('../story/seriesStory').PlayoffMemory[]
    /** Playoff meetings convened this spring: `${seriesId}:pre`, `${seriesId}:turn` (older saves: the game number). */
    meetings?: string[]
    /** Line matching set by a playoff meeting for one series, and what it goes back to. */
    match?: { seriesId: string; was: boolean; set: boolean }
  }
  /** Playoff stat book: this spring's lines and earlier springs'. Optional/additive;
   *  absent on saves from before it was kept. */
  playoffStatBook?: import('../league/playoffStats').PlayoffStatBook
  /** Draft report cards and their re-grades. Optional/additive; absent = no history. */
  draftGrades?: import('./draftGrades').DraftGradeLedger
  /** Season chronicle: the GM's club, one closed story per season, plus the
   *  facts of the season just finished (captured before the summer's moves). Additive. */
  seasonChronicle?: { stories: import('@engine/story/seasonChronicle').SeasonStory[]; pending?: import('@engine/story/seasonChronicle').SeasonFacts }
  /** Scout track record: each draft's calls on file. Optional/additive. */
  draftCallsLog?: DraftCallsEntryView[]
  /** Scout credit for finds (scoutFinds.ts): per prospect, which of our scouts
   *  found him, pushed him and was down on him. Optional/additive; absent = none. */
  scoutCredits?: ScoutCreditEntryView[]
  /** Nights our scouts were in the rink, by kid (scoutClues.ts). Optional/additive; absent = none on file. */
  scoutNights?: Array<[string, import('./scoutClues').ScoutViewLog[]]>
  /** The GM's own nights in the stands (gmVisits.ts). Optional/additive; absent = he has never gone. */
  gmVisits?: import('./gmVisits').GmVisits
  /** Payoff mails sent this season and the last one's date (myGuy.ts). Optional/additive. */
  payoffLog?: { year: number; n: number; last: string }
  /** The scout the GM leans on for the staff board. Optional/additive. */
  boardLeanScoutId?: string
  /** Draft-year junior playoff stock (scoutTrips.playoffStock). Optional/additive. */
  juniorPlayoffStock?: { year: number; bumps: Array<[string, number]> }
  /** Pending preseason board-meeting year (Season Rhythm M1). Optional/additive. */
  boardMeetingYear?: number | null
  /** Roles gate (T): season whose roles are set, a preseason-start arm, and the
   *  org + suggestions when last set. Optional/additive. */
  squadRolesConfirmedYear?: number | null
  squadRolesArmedYear?: number | null
  squadRolesLast?: { year: number; suggested: Record<string, import('@domain/player').SquadStatus>; org: string[] } | null
  /** M3 dev camp soft gate. Optional/additive. */
  devCampPending?: boolean
  /** PHASE 0: summer mail waiting for its dated beat. Optional/additive. */
  stagedNews?: Array<{ beat: number; item: NewsItem }>
  /** PHASE 0 staff-meeting Responsibilities + the cap's clock. Optional/additive. */
  staffMeetingMode?: 'weekly' | 'onDemand' | 'delegate'
  lastStaffMeeting?: { year: number; day: number } | null
  /** Staff V2: what the room said and decided at earlier meetings (follow-ups,
   *  no-repeat lines). Optional/additive — older saves start with a blank memory. */
  staffMeetingMemory?: import('./staffMeetingScene').StaffMeetingMemory
  /** The pre-draft war room, pending, and the plan it set. Optional/additive. */
  preDraftScene?: unknown
  preDraftPlan?: PreDraftPlanView | null
  preDraftLines?: string[]
  /** THE WEEK: the GM's load override, the dev-multiplier log since the last
   *  development pass, the last day the load was applied, the coach's read.
   *  Optional/additive — older saves start fresh. */
  theWeek?: {
    override: { year: number; week: number; load: 'push' | 'standard' | 'light' } | null
    devLog: number[]
    mark: { year: number; day: number } | null
    read: { year: number; week: number; coach: string; lines: string[] } | null
  }
  /** #182: the GM's curated dev-camp invite list (undefined ⇒ auto). Additive. */
  devCampRoster?: string[]
  /** #182: the GM's curated training-camp PTO invite list (undefined ⇒ AGM auto). Additive. */
  campPtoInvites?: string[]
  /** Dev-camp week progress (day + scrimmage lines). Optional/additive. */
  devCampState?: DevCampState | null
  /** M3 training-camp cut day (staged decisions). Optional/additive. */
  trainingCamp?: TrainingCampState | null
  /** Last season's story for the owner's meeting opener. Optional/additive. */
  lastSeasonMeta?: { predictedRank: number; actualRank: number; madePlayoffs: boolean; wonCup: boolean } | null
  /** Owner-investment perk in force this season. Optional/additive. */
  ownerPerk?: string | null
  /** What the GM told each owner in September, and what came of it (boardRoom.ts). Optional/additive. */
  boardMemory?: import('./boardRoom').BoardMemory[]
  /** Staged End-of-Season Review facts (Season Rhythm M4). Optional/additive. */
  reviewFacts?: SeasonReviewFacts | null
  /** Per-game box scores for the user's played games this season. Optional/additive. */
  boxScoreHistory?: Array<[string, BoxScoreView]>
  /** Pending arbitration awards for the user's RFAs (M2). Optional/additive. */
  arbitrationCases?: Array<{ playerId: string; salary: number; years: number; clubFiling?: number; playerFiling?: number; hearingDay?: number; heard?: boolean; farm?: boolean; elected?: boolean }>
  /** Deadline-day hold state. Optional/additive. */
  deadlineHold?: boolean
  deadlineHoldDone?: boolean
  /** The inside of deadline day, so a save at 1:30 reloads at 1:30. Optional/additive. */
  deadlineClock?: DeadlineClockState | null
  /** Deadline-day calls and what came of them. Optional/additive. */
  deadlineBets?: import('./deadlineRoom').DeadlineBet[]
  /** When each man on the GM's roster joined it (year * 1000 + day; 0 = from the start). Optional/additive. */
  hereSince?: Array<[string, number]>
  /** Answers given at staff meetings, open and judged. Optional/additive. */
  staffCalls?: import('./staffRoom').StaffCall[]
  /** Spots the GM settled that the coach must leave alone for now. Optional/additive. */
  staffHolds?: import('./staffRoom').StaffHold[]
  /** Arguments settled between the scouts, open and judged; who is away on one; whose word is on our board. Optional/additive. */
  scoutCalls?: import('./scoutRoom').ScoutCall[]
  scoutErrands?: import('./scoutRoom').ScoutErrand[]
  scoutBackings?: import('./scoutRoom').ScoutBacking[]
  /** Offers on the desk, saved only while deadline day is held. Optional/additive. */
  deadlineDesk?: { offers: StoredTradeOffer[]; offerCounter: number }
  /** Standing trade offers outside deadline day: incoming offers and the
   *  rival's counters the GM still owes an answer (a counter is a hard gate,
   *  so losing it on load lost the gate too: playtest 2026-12-14).
   *  Optional/additive: an old save loads with none, as before. */
  standingOffers?: { offers: StoredTradeOffer[]; offerCounter: number }
  /** Buyout dead-cap charge on next season's books (M2). Optional/additive. */
  userDeadCap?: number
  /** Full buyout dead-cap tail (2× term): season → dead-cap slice. Optional/additive. */
  deadCapSchedule?: Array<{ year: number; amount: number }>
  /** Players bought out mid-resign-stage, pending the FA pool. Optional/additive. */
  buyoutFas?: string[]
  /** [teamId, LockerRoomState][] — one per club. */
  lockerRooms?: Array<[string, LockerRoomState]>
  /** Player→GM concerns (open + recently resolved). Optional/additive. */
  interactions?: PlayerInteraction[]
  interactionCounter?: number
  /** LW5 promise ledger — tracked debts from promise-tone answers. Optional/additive. */
  playerPromises?: PlayerPromise[]
  /** Living Ledger (Narrative Engine layer 0): recorded GM actions, scheduled
   *  in-character reactions, and permanent residue. All optional/additive. */
  worldActions?: import('./livingLedger').WorldAction[]
  ledgerReactions?: import('./livingLedger').PendingLedgerReaction[]
  residueFlags?: import('./livingLedger').ResidueFlag[]
  ledgerCounter?: number
  /** Content Engine no-repeat ledger (B4.5). Optional/additive. */
  contentLedger?: import('@engine/story/contentEngine').ContentUse[]
  /** Live trade conversations — round, positions, movement, patience — so a
   *  negotiation in progress survives a reload. Optional/additive. */
  tradeThreads?: import('./tradeThread').TradeThread[]
  /** Questions put to rival GMs and their texted answers. Optional/additive. */
  tradeEnquiries?: TradeEnquiryRecord[]
  /** Rounds of calls made shopping the GM's own men. Optional/additive. */
  shopCalls?: Array<{ playerId: string; year: number; day: number; phase: string }>
  /** Calls clubs made about the GM's men this season (docs/VALUE.md §6). Additive. */
  blockCalls?: Array<{ playerId: string; teamId: string; year: number; day: number; offerId: string }>
  /** Open decision events: interactionId → event id, so a dilemma saved
   *  mid-scene still applies its AUTHORED effects on load rather than
   *  silently falling back to the generic tone model. Optional/additive. */
  decisionEventFor?: Array<[string, string]>
  /** Playtest #14: prospect call-ups the GM declined, keyed to the season he
   *  said it, so staff stop re-pitching the same kid. Optional/additive. */
  declinedCallups?: Array<[string, number]>
  lastDecisionDay?: number
  /** What the GM said in decision scenes, for callbacks (decisionEvents.ts
   *  DecisionMemory). Optional/additive. */
  decisionMemory?: import('@engine/story/decisionEvents').DecisionMemory[]
  /** Open decision scenes that name a linemate ({mate}): interactionId → his id. Additive. */
  decisionMateFor?: Array<[string, string]>
  /** One-game scratches a scene ordered: playerId → the day. Additive. */
  oneGameScratches?: Array<[string, number]>
  /** Feed Phase A: priors ledger + novelty memory. Optional/additive. */
  storyPriors?: StoryPriors
  /** Social-feed posts (separate from inbox news). Optional/additive. */
  feedPosts?: NewsItem[]
  feedCounter?: number
  /** Highlights in the Feed: the season's moments, lineups for re-enactment, real tape (src/engine/highlights/desk.ts). Optional/additive. */
  highlightDesk?: import('@engine/highlights/desk').HighlightDeskState
  /** FEED-V2-1: real events awaiting their player/GM voice post on the next
   *  story tick. Optional/additive. */
  pendingVoiceEvents?: import('@engine/story/voices').VoiceEvent[]
  /** FEED-V2-1: the voices' own per-man no-repeat ledger. Optional/additive. */
  voiceLedger?: import('@engine/story/contentEngine').ContentUse[]
  /** The Wire (WORK-QUEUE O): insider reports, records, call log. Optional/additive. */
  wireDesk?: import('@engine/story/wire').WireState
  /** Followed feed accounts (Phase B curation). Optional/additive. */
  followedFeedAuthors?: string[]
  /** Saved (bookmarked) Feed posts, newest save first. Optional/additive. */
  savedFeedPosts?: NewsItem[]
  /** DEPTH 1: open/paused contract negotiation sessions by playerId. Optional/additive. */
  negotiations?: Array<[string, NegotiationState]>
  /** Persistent GM↔contract-agent rapport (keyed by agent name). Optional/additive. */
  agentRapport?: AgentRapportState
  /** A pending convened staff meeting (JSON-safe scene). Optional/additive. */
  staffMeetingScene?: unknown
  /** A pending convened scout meeting (JSON-safe scene). Optional/additive. */
  scoutMeetingScene?: unknown
  /** Playtest #10: the weekly scout digest is holding the day. Optional/additive. */
  scoutDigestPending?: boolean
  /** Inbox id of the gating digest (deep-link target). Optional/additive. */
  scoutDigestNewsId?: string
  /** Prospects already presented in a gated digest (no weekly re-nag). Optional/additive. */
  scoutDigestShown?: string[]
  /** DEPTH 2: free agents the GM is tracking. Optional/additive. */
  faShortlist?: string[]
  /** Old saves only: prospects told "leave him". Read by nothing since the AGM
   *  route became opt-in. Optional/additive. */
  elcPass?: string[]
  /** Prospects the GM has told the AGM to close. Optional/additive. */
  elcAgmSigns?: string[]
  /** Work queue L: the GM's pencil marks on next season's lineup board. Optional/additive. */
  rosterPlan?: { pencilIn: string[]; pencilOut: string[]; slots: Record<string, string> }
  /** The season's one 19-year-old major-junior player in the AHL. Optional/additive. */
  teenAhlSlot?: { year: number; playerId: string }
  /** Kids brought up after their amateur season ended; back to junior in the summer. Optional/additive. */
  lateSeasonMoves?: Array<{ playerId: string; teamId: string; year: number }>
  /** Prospects already announced as done for the season. Optional/additive. */
  prospectSeasonOverNoted?: string[]
  /** The summer the GM's camp broke. Optional/additive. */
  campBrokeYear?: number
  /** Work queue 11f: where the GM's drafted kids could play next season, and his view on each. Optional/additive. */
  prospectSummer?: { year: number; plans: Array<{ playerId: string; offers: import('@engine/world/prospectChoice').ProgramOffer[]; advice?: string; /** The case you made on the phone, and what it is worth to him. */ call?: { teamId: string; weight: number } }> }
  /** Written by every save from the "only the GM signs" rule on. Its absence
   *  is what tells the loader to migrate an old save's defaults. */
  gmSignsRule?: boolean
  /** Written by every save since world clubs stopped shedding lapsed stubs. Its
   *  absence tells the loader to find clubs for the amateurs an old save stranded. */
  worldMarketRule?: boolean
  /** Written by every save since signed juniors report to the GM's camp. Its
   *  absence tells the loader to bring an old save's signed juniors up to date. */
  juniorCampRule?: boolean
  /** Written by every save since scouts file a few graded reports a week. Its
   *  absence tells the loader to cut an old save's backlog down to a desk. */
  scoutSupplyRule?: boolean
  /** Farm depth the GM has cleared off this summer's re-sign list. */
  resignDismissed?: string[]
  /** Rights mail already sent. Optional/additive. */
  elcWarned?: string[]
  /** Roster shots promised at the table, to be judged. Optional/additive. */
  campPromises?: Array<{ playerId: string; year: number }>
  /** The three async pending queues (#167 FA offers, #183 offer sheets, #184
   *  trades). They were already written and read by the snapshot code but never
   *  declared here, so the type claimed a save carried less than it does — the
   *  kind of lie that gets a queue dropped by a later migration that trusts it.
   *  Optional/additive. */
  faPendingOffers?: Array<FaOpenOffer>
  pendingOfferSheets?: Array<{ playerId: string; ownerTeamId: string; salary: number; years: number; decideDay: number }>
  /** Playtest §B: the June re-signing window's own async queues — offers the
   *  camps are still weighing, their patience, and the qualifying-offer
   *  decisions. All optional/additive; a save written before the window
   *  existed loads with an empty queue on day 0. */
  resignOffers?: Array<{
    playerId: string
    salary: number
    years: number
    decideDay: number
    status: 'pending' | 'countered' | 'refused'
    counterSalary?: number
    counterYears?: number
    note?: string
  }>
  resignPatience?: Array<[string, number]>
  qualifyingOffers?: Array<[string, 'tendered' | 'declined']>
  pendingTrades?: Array<{ proposal: TradeProposal; verdict: 'accept' | 'counter'; counterAskValue: number; daysLeft: number }>
  /** [playerId, askedQuestionIds][] — interview questions asked. Optional/additive. */
  interviews?: Array<[string, string[]]>
  /** Scheduled (not-yet-resolved) interviews. Optional/additive. */
  pendingInterviews?: Array<{ playerId: string; dueDay: number; year: number }>
  /** Previous-phase analyst draft board ranks (for movement arrows). Optional/additive. */
  prevDraftBoard?: Array<[string, number]>
  /** Draft-rank phase last observed. Optional/additive. */
  draftPhaseSeen?: 'preliminary' | 'midseason' | 'final'
  /** Hired data analyst (unlocks the Data Hub). Optional/additive. */
  dataAnalyst?: { id: string; name: string; role: string; rating: number; judgment: number; specialty?: string; demeanor?: string } | null
  /** [teamId, ClubLegend[]][] — per-club legends registry. Optional/additive. */
  legends?: Array<[string, ClubLegend[]]>
  /** Club status (fan favourites / icons / legends), club-season log, number
   *  retirements. Optional/additive: an old save rebuilds it from history on load. */
  clubStatus?: ClubStatusState
  /** Staff-meeting agenda items. Optional/additive. */
  agenda?: AgendaItem[]
  agendaCounter?: number
  tentpoles?: TentpolesState
  /** Small story-layer counters not derivable from the states above. */
  storyMisc?: {
    /** [playerId, consecutive games with a point]. */
    pointStreaks: Array<[string, number]>
    /** [playerId, consecutive scoreless games] (forwards). */
    scorelessStreaks: Array<[string, number]>
    /** [teamId, current losing streak]. */
    losingStreaks: Array<[string, number]>
    /** User team current consecutive wins (for coach win-streak quotes). Optional; older saves default to 0. */
    userWinStreak?: number
    /** Latch so the mathematical playoff clinch / elimination headline fires
     *  once per season. Optional; older saves default to null (may re-announce
     *  once after loading a stretch-run save, which is harmless). */
    playoffBerthAnnounced?: 'clinched' | 'eliminated' | null
    lastDeadlineRecap: ExecutedTradeSummary[] | null
    lastLottery: {
      orderAbbrs: string[]
      movedUp: { teamAbbr: string; from: number; to: number } | null
      /** The draw itself, for the lottery show. Optional/additive. */
      year?: number
      orderTeamIds?: string[]
      seedTeamIds?: string[]
      winnerTeamId?: string
      pool?: Array<{ teamId: string; odds: number; first?: number; second?: number }>
      draws?: Array<{ teamId: string; seed: number; pick: number }>
      playoffTeamIds?: string[]
    } | null
    /** Persisted press schedule state (Task #39); optional for older saves. */
    pressSchedule?: import('@engine/story/pressSchedule').PressScheduleState
  }
  /**
   * Press corps state (added after v1 froze; optional for save compat).
   * Stores the rolling saga, pending job, press conference, and counters.
   */
  pressState?: {
    sagaSoFar: string
    pressCounter: number
    pressJob: import('@engine/story/factSheet').PressJob | null
    pressConference: import('@engine/story/factSheet').PressConferenceState | null
    /** #90: the GM's persistent pundit relationships (optional — old saves seed neutral). */
    pundits?: import('@engine/story/pundits').PunditState
  }
  /**
   * The media layer (docs/MEDIA-BEAT.md): the user club's beat articles, the
   * injury disclosures the press is working, the GM's public claims, the coach
   * hot seat. ADDITIVE (added 2026-09, frozen-contract rule): optional, and an
   * old save loads with an empty state.
   */
  media?: import('@engine/story/mediaState').MediaState
  /**
   * Staff (head coach + AGM) for the user's team.
   * Optional for backward compat; older saves re-generate on load.
   */
  staff?: {
    headCoach: StaffMember
    assistantGM: StaffMember
  }
  /**
   * Per-team full staff complements — [teamId, TeamStaff][] entry array.
   * Optional for backward compat; older saves regenerate on load.
   * Includes every NHL-tier team; AHL teams share/skip.
   */
  teamStaff?: Array<[string, import('@engine/league/staff').TeamStaff]>
  /** The mod's own staff of farms and other leagues' clubs. Additive. */
  clubStaff?: Array<[string, import('@engine/league/staff').TeamStaff]>
  /**
   * Per-player rolling game ratings (last up to 10 per player).
   * [playerId, number[]][] — JSON-safe entry array.
   */
  playerRatings?: Array<[string, number[]]>
  /** Per-player recent game log (last up to 15 this season). Optional. */
  playerGameLog?: Array<[string, PlayerGameLogEntry[]]>
  /** Cumulative season match-rating accumulator (true season Avr). JSON-safe. */
  seasonRatingTotals?: Array<[string, { sum: number; n: number }]>
  /**
   * Team practice state for the user's team.
   * Optional for backward compat; defaults to balanced on load.
   */
  practiceState?: TeamPracticeState
  /**
   * Hireable retired player pool — ids of retired players eligible for staff roles.
   * Optional for backward compat.
   */
  hireableStaff?: string[]
  /** The league's median drive, read once, so a retiree's answer never changes. Additive. */
  retireeBaseline?: number
  /** Saved named line-board presets for the user club. Optional (back-compat). */
  lineSetups?: Array<{ name: string; lines: Lines; shootoutOrder?: string[] }>
  /** The line board as the GM last set it himself ('fillGaps' restores to it
   *  as injured men return). Optional/additive. */
  gmBoard?: Lines
  /** The user's lines are still the coach's (the GM has not drawn his own
   *  board since the coach last built it): in 'coach' mode they are rebuilt
   *  weekly with every other club's. Optional/additive; absent → !gmBoard. */
  coachOwnsLines?: boolean
  /** The special-teams units have a centre and no three defencemen (specialUnits.ts); absent on saves from before 2026-12-27. */
  unitsShaped?: boolean
  /** The mood desk: reactions waiting for a word, last game's board and letters
   *  (moodDesk.ts). Optional/additive. */
  moodDesk?: import('./moodDesk').MoodDeskState
  /** This week's read of each club's need, as the insiders hold it. Optional/additive. */
  /** What the AGM has said about men for the club one level under the farm. Optional/additive. */
  lowerAdvice?: { year: number; day: number; told: string[] }
  wireNeeds?: Array<[string, { key: string; need: { label: string; group: 'F' | 'D' | 'G' } | null }]>
  /** How the user's lines are managed each matchday. Optional (back-compat). */
  lineManagementMode?: 'coach' | 'fillGaps'
  /** Injury call-ups still up with the big club. Optional (back-compat). */
  emergencyCallups?: Array<[string, EmergencyCallup]>
  /** The AGM's open call-up note, still taking lines. Optional (back-compat). */
  callupNote?: CallupNote
  /** The week's routine trade calls the AGM passed on, until his Monday note. Optional (back-compat). */
  tradeDeskLog?: Array<{ day: number; club: string; target: string }>
  /** Positions the GM has been told are empty. Optional (back-compat). */
  outOfBodies?: string
  /**
   * Coach hiring market — available head coaches with profiles. Optional for
   * backward compat; regenerated deterministically when absent.
   */
  coachMarket?: CoachMarketEntry[]
  /** Staff deals: open talks, budget, men between jobs. Absent on saves from before them. */
  staffDesk?: import('./staffDeals').StaffDesk
  /** Former players on staffs: every job they have had, and what they said when the GM rang. Absent on older saves (read off the staffs on load). */
  secondCareers?: import('@engine/league/retireeCareer').SecondCareer[]
  /** The season former players last looked for work abroad. Additive. */
  worldJobsSeason?: number
  oldPlayerCalls?: import('@engine/league/retireeCareer').OldPlayerCall[]
  /** The GM's club adviser. Absent: he has none. */
  adviser?: import('@engine/league/adviser').AdviserState
  /**
   * Owner/board expectations state (franchise drama). Optional for backward compat.
   */
  boardState?: BoardState
  /**
   * Rivalries state — pair-wise intensity. Optional for backward compat.
   */
  rivalriesState?: RivalriesState
  /**
   * Special-teams accumulator. JSON-safe entry array. Optional for backward compat.
   */
  specialTeams?: SpecialTeamsEntries
  /**
   * Transactions ledger. Optional for backward compat.
   */
  transactionLedger?: TransactionLedger
  /**
   * AHL standings — [teamId, Standing][] entry array. Optional for backward compat
   * (old saves re-initialize from league.ahlTeams on load).
   */
  ahlStandings?: Array<[string, unknown]>
  /**
   * AHL player games-played counters — [playerId, number][] entry array.
   * Optional for backward compat.
   */
  ahlGp?: Array<[string, number]>
  /** AHL season totals, kept separate from NHL playerTotals. Optional. */
  ahlTotals?: Array<[string, unknown]>
  /** Wider-world (other leagues') player games-played counters. Optional;
   *  standings persist on leagueData.league.competitions. */
  worldGp?: Array<[string, number]>
  /** Wider-world player season totals. Optional. */
  worldTotals?: Array<[string, unknown]>
  /** Per-player opinion timeline (rating/stars/knowledge over time). Optional. */
  opinionHistory?: Array<[string, import('@engine/career/opinionTracker').OpinionSnapshot[]]>
  /** The Office (docs/THE-OFFICE.md): collectibles, challenges and the room's ledgers.
   *  Optional/additive — an older save opens with an empty office. */
  office?: import('./office').OfficeState
  /** Card packs (docs/CARD-PACKS.md): sealed packs, the binder, missions. Optional/additive: an older
   *  save opens with an empty collection. */
  cards?: import('./cardPacks').CardState
  /** Achievements (docs/STEAM-DECK.md): what this career has unlocked. Optional/additive: an older save is read
   *  once on load and records what it had already earned, quietly. */
  achievements?: import('./achievements').AchievementsState
}

/* ────────────────────────── card packs (docs/CARD-PACKS.md), additive ────────────────────────── */

/** One printed stat line. `label` is the season or "Career"; goalies carry w/so/sv. */
export interface CardLineView {
  label: string
  league?: string
  gp: number
  g?: number
  a?: number
  w?: number
  so?: number
  /** ".921" */
  sv?: string
  /** points, when the record has them but not how they split; gp 0 = games unknown */
  pts?: number
}

/** One card as the binder and the opening draw it. Everything printed on it was fixed when it was made. */
export interface CardView {
  id: string
  playerId: string
  /** the player still has a profile in this save */
  hasProfile: boolean
  name: string
  pos: string
  age?: number
  number?: number
  faceId?: string
  teamId?: string
  team?: string
  teamAbbr?: string
  colors?: { primary: number; secondary: number }
  year: number
  seasonLabel: string
  tier: 0 | 1 | 2 | 3
  tierName: string
  print: 'base' | 'draft' | 'rookie' | 'playoff' | 'foil' | 'legend' | 'auto' | 'one'
  printLabel: string
  setId: string
  setLabel: string
  note: string
  /** bio line for the back: height, weight, nation */
  bio: string[]
  shoots?: 'L' | 'R'
  lines: CardLineView[]
  /** which pack it came out of */
  fromLabel: string
  /** book value today, its change since the last mark, and the marks (printed first) */
  value: number
  trend: number
  marks: number[]
  /** printing finish (docs/CARD-PACKS.md): luck, separate from tier */
  finish?: 'holo' | 'prism' | 'gold' | 'one'
  finishName?: string
  /** "07/25" on numbered finishes */
  serial?: string
  /** a true Rookie Card */
  rc?: true
  /** his rookie season in the league; absent until he has played in it */
  rookieLine?: CardLineView
  /** "2026 draft, round 1, 1st overall" */
  draftLine?: string
  /** the scouting line from the club's read of him when it was printed */
  scout?: string
  /** small print on the back: [label, value] */
  details?: Array<[string, string]>
  legend?: { years?: string; hall?: number; inHall?: true; rafters?: number; honours: string[] }
  /** where he is now, when that is known */
  today?: string
  isNew: boolean
  /** [what, the day it was printed, today]: only on cards from an earlier season (additive) */
  since?: Array<[string, string, string]>
  /** a one of one's own story, a line at a time (additive) */
  story?: string[]
}

/** One man of a collection: the card you have of him, or how he can still turn up. */
export interface CardSlotView {
  playerId: string
  name: string
  pos: string
  /** what put him in the set */
  why?: string
  /** your newest card of him */
  cardId?: string
  hint?: string
  /** no card of him can be printed any more; not needed */
  gone?: true
}

export interface CardPackView {
  id: string
  theme: string
  name: string
  blurb: string
  date: string
  seasonLabel: string
  reason: string
  colors: { primary: number; secondary: number }
  teamId: string
  teamAbbr: string
}

export interface CardMissionView {
  id: string
  name: string
  blurb: string
  reward: string
  have: number
  need: number
  missing: string[]
  done: boolean
  doneLabel?: string
  /** the men of it, when it is a list of names (additive) */
  slots?: CardSlotView[]
  /** a curated set from a real season */
  curated?: true
  /** the GM is chasing it / nothing is picked and the printer leans to it */
  chased?: true
  lean?: true
  /** finished, and its pack comes next season */
  owed?: true
}

/** Response to 'getCardReport': this career's cards for the All Careers binder. */
export type CardReportView = import('@domain/cardCollection').CollectionReport

/** Response to 'getCards' (and part of 'openCardPack'). */
export interface CardBinderView {
  album?: import('./cardAlbum').AlbumPage[]
  board?: import('./cardGoals').Board
  swapReady?: boolean
  stamps?: number
  clubName: string
  clubId: string
  colors: { primary: number; secondary: number }
  packs: CardPackView[]
  cards: CardView[]
  totalValue: number
  /** change in the whole collection since each card's last mark */
  totalTrend: number
  bestId: string | null
  byTier: [number, number, number, number]
  sets: Array<{ id: string; label: string; count: number }>
  missions: CardMissionView[]
  /** this career's id in the All Careers binder */
  careerId?: string
  /** packs earned this season */
  packsThisSeason: number
  /** card ids on the showcase page, in order (additive) */
  showcase?: string[]
}

/* ────────────────────────── The Office (docs/THE-OFFICE.md) — additive ────────────────────────── */

/** One collectible as the office draws it. Plaque/card text was written once, when it was earned. */
export interface OfficeItemView {
  id: string
  kind: string
  /** procedural model the renderer draws ('puck', 'cup', 'pennant', 'frame', …) */
  model: string
  year: number
  seasonLabel: string
  plaque: string
  card: string
  /** where it sits on the wall/desk/shelves, or null = in the archive binder */
  slotId: string | null
  /** earned since the GM last looked (the box on the desk) */
  isNew: boolean
  playerIds: string[]
  challengeId?: string
  sticker?: { verdict: 'won' | 'lost'; text: string; gold: boolean }
  colors?: { primary: number; secondary: number }
  /** short label for the renderer's engraving (a number, a year, an abbreviation) */
  badge?: string
  /** model variant (award family: 'mvp', 'scoring', 'goals', 'playmaker', 'defence', 'goalie', 'rookie') */
  variant?: string
}

export interface OfficeChallengeView {
  id: string
  name: string
  blurb: string
  reward: string
  done: boolean
  year?: number
  seasonLabel?: string
  itemId?: string
}

export interface OfficeView {
  gmName: string
  clubName: string
  clubColors?: { primary: number; secondary: number }
  items: OfficeItemView[]
  /** slotId → itemId */
  slots: Record<string, string>
  /** item ids not on the wall (overflow), newest first */
  binder: string[]
  challenges: OfficeChallengeView[]
  challengesDone: number
  evolution: { tier: 1 | 2 | 3; tierLabel: string; boxes: number; dynasty: boolean; seasons: number }
  /** niche id ('00'…'23') → engraved category, for niches that hold something */
  nameplates: Record<string, string>
  /** the arena through the window: lit and full on a home game day */
  gameDay: boolean
  playoffs: boolean
  /** the owner's letter sits unopened on the desk */
  hotSeat: boolean
  /** every puck that belongs in the puck case, best first (the case shows the first 32) */
  puckCase?: string[]
  /** the club's banners in its arena's rafters (titles by season year, retired numbers), as on game night */
  rafters?: { titles: number[]; retired: Array<{ number: number; player: string }> }
  /** the club, for the crest, the city through the street window and its weather. Additive. */
  teamId?: string
  city?: string
  /** the sweater framed on the lounge wall: the newest retired number, else the captain's. Additive. */
  jersey?: { number: number; name: string; why: 'retired' | 'captain'; playerId?: string }
  /** the paper on the coffee table: the newest story on the desk about the club, as the GM's inbox carries it. Additive. */
  paper?: { outlet: string; headline: string; newsId: string; date: string }
}

export interface SaveSlotInfo {
  slot: string
  saveName: string
  savedAt: string
  teamName: string
  year: number
  phase: CareerPhase
}

/* ────────────────────────── scouting view ────────────────────────── */

export interface ScoutCardView {
  scoutId: string
  name: string
  rating: number
  /** 0–100 judgment of the qualitative read. */
  judgment?: number
  /** Nation the scout knows best. */
  specialtyNation?: string
  /** Annual salary. */
  salary?: number
  /** Human-readable label for current assignment scope. */
  assignmentLabel: string
  /** Human-readable focus ('Youth' / 'Senior' / 'All players'). */
  focusLabel: string
  target: ScoutAssignment['target']
  focus: 'youth' | 'senior' | 'all'
  /** Position brief: 'any' | 'F' | 'D' | 'G'. */
  positionFilter: 'any' | 'F' | 'D' | 'G'
  /** Only surface prospects projecting ≥ this many stars (0 = any). */
  minPotentialStars: number
  /** How many players currently fall under his assignment (post-focus+position). */
  coverage: number
  /** Read speed given the scope size — Fast (focused) / Steady / Thin (spread). */
  readSpeed: 'Fast' | 'Steady' | 'Thin'
  /** Nation his scope maps to (for the map + flag), or null if global/unassigned. */
  focusNation: string | null
  /** His record on finds in one line ("3 finds, 1 miss in 4 drafts."), for
   *  the keep-or-replace call. Additive. */
  findsLine?: string
}

/** A surfaced prospect/target in the Scouting Centre (fills over the career). */
export interface ScoutFindView {
  playerId: string
  name: string
  age: number
  position: string
  teamAbbr: string
  nationality?: string
  faceId?: string
  currentStars: number
  potentialStars: number
  knowledge: number
  grade: 'A+' | 'A' | 'B' | 'C'
  reason: string
  scoutName: string
  foundDate: string
  /** True if he plays a position your roster is currently thin at. */
  fitsNeed: boolean
  /** True if he's a current-class draft-eligible amateur (for filtering). */
  draftEligible: boolean
  /** Compact analyst draft standing, e.g. "R1 · #11"; absent if not on the board. */
  draftLabel?: string
  /** True when the GM has tracked him — he sits on the shortlist, not the queue. */
  shortlisted?: boolean
  /** Back on the desk after a second look the GM asked for. Optional/additive. */
  secondLook?: boolean
  /** Days this report still waits for an answer before it leaves the desk on
   *  its own. Absent once shortlisted. Optional/additive. */
  expiresInDays?: number
  /** WHY the scout graded him this way — standout strengths, in the scout's own
   *  words (fog-hedged; fewer at low knowledge). Additive, playtest #17. */
  pros?: string[]
  /** The flip side — flagged holes in his game (often empty at low knowledge). */
  cons?: string[]
  /** 1–2 notes judging him against the USER'S squad: roster friction, runway to
   *  minutes, coach-system fit. Speak in roles/depth, never hidden numbers. */
  fitNotes?: Array<{ tone: 'plus' | 'minus' | 'note'; text: string }>
}

/** A scope option for the assignment dropdowns. */
export interface ScoutScopeOption {
  /** 'nation' | 'competition' | 'team' | 'nextOpponent' | 'draftClass' | 'freeAgents' */
  kind: string
  /** Stable id (nation name, competition id, team id) — empty for singletons. */
  id: string
  label: string
}

/** Average scouting knowledge across a league/nation, with a youth split. */
export interface ScoutCoverageRow {
  id: string
  label: string
  nation?: string
  avgKnowledge: number
  youthAvgKnowledge: number
  playerCount: number
  /** Draft-age (U24) players in the pool — what a blind spot actually costs. */
  youthCount: number
  /** Scouts whose current brief reaches this beat (empty = nobody is watching). */
  scoutNames: string[]
}

/** A hireable scout in the job market. */
export interface ScoutMarketRow {
  /** Reputation in half stars. Additive. */
  stars?: number
  id: string
  name: string
  rating: number
  judgment: number
  specialtyNation?: string
  salary: number
}

/** Full scout profile — attributes, current assignment, and who he's watching. */
export interface ScoutProfileView {
  scoutId: string
  name: string
  faceId?: string
  rating: number
  judgment: number
  specialtyNation?: string
  salary?: number
  demeanor?: string
  /** Discipline attributes (label/value out of 20), display-only. */
  attributes: Array<{ label: string; value: number }>
  assignmentLabel: string
  focusLabel: string
  /** Players currently in his scope (post-focus). */
  coverage: number
  /** Players he has real intel on (in his scope), most-known first. */
  scouted: Array<{
    playerId: string; name: string; position: string; age: number
    teamAbbr: string; nationality?: string; knowledge: number
    currentStars: number; potentialStars: number; faceId?: string
  }>
  /** Prospects he has surfaced to the Scouting Centre. */
  finds: Array<{ playerId: string; name: string; grade: string; reason: string; foundDate: string }>
  /** How he watches hockey (scoutEye.ts): the trait he pays for, the one he
   *  doesn't buy, the patch he knows best. Additive. */
  eye?: ScoutEyeView
  /** How his past calls aged (the reveal). Additive. */
  trackRecord?: ScoutTrackRecordView
  /** Scout credit: the kids he found, pushed or was down on, and how they
   *  turned out (scoutFinds.ts). Additive. */
  credit?: ScoutCreditView
  /** What the GM has learned from the arguments he has settled with him. Additive. */
  notes?: StaffNotesView
  /** He used to play. Additive. */
  former?: StaffFormerPlayerView
}

/** A scout's eye, in words. */
export interface ScoutEyeView {
  loves: string
  doubts: string
  home: string
  line: string
}

/** Per-team knowledge summary for the scouting overview panel. */
export interface TeamKnowledgeSummary {
  teamId: string
  teamName: string
  teamAbbr: string
  /** Mean knowledge across that team's roster, 0–100. */
  avgKnowledge: number
}

/**
 * Full scouting hub view — scout cards, assignment options, knowledge summaries.
 * Carried as the response to a 'getScouting' request.
 */
/* ── whole-database player search (C3) ── */

/** What the department's read of a player is worth, in bands. */
export type PlayerReadBand = 'exact' | 'strong' | 'partial' | 'glimpse' | 'unscouted'

/** A query the GM drives — every field optional, all of them ANDed. */
export interface PlayerSearchQuery {
  /** Only these players (the free-agent market's own list). Optional/additive. */
  ids?: string[]
  /** Name substring, case-insensitive. */
  text?: string
  /** Position tokens: exact ('C','LW','RW','D','G') or groups ('F','W','D'). */
  positions?: string[]
  ageMin?: number
  ageMax?: number
  nations?: string[]
  /** Competition ids (incl. the synthetic 'nhl' / 'ahl'). */
  leagueIds?: string[]
  handedness?: string
  /** Contract situations to keep. */
  contracts?: Array<'signed' | 'expiring' | 'freeAgent' | 'unsigned'>
  maxSalary?: number
  /** Floors on OUR read — a player we can't see can never pass these. */
  minCurrentStars?: number
  minPotentialStars?: number
  minKnowledge?: number
  /** Only players the department actually has a read on. */
  scoutedOnly?: boolean
  /** Only players on the GM's watch list. */
  watchedOnly?: boolean
  /** Only the GM's shortlist: reports he chose to pursue and players he pinned.
   *  The Shortlist tab runs the same search with this set. Optional/additive. */
  shortlistOnly?: boolean
  /** Only current-class draft eligibles. */
  draftEligibleOnly?: boolean
  /** Drop our own org from the results. */
  excludeOwn?: boolean
  /** This season's games played / points, inclusive bounds. */
  gpMin?: number
  gpMax?: number
  pointsMin?: number
  pointsMax?: number
  /** Archetype keys (see engine/league/archetypes). Read-gated like the badge:
   *  only players we know well enough to classify can pass. */
  archetypes?: string[]
  /** Contract years left, at most N (0 = expiring this season). */
  yearsLeftMax?: number
  /** Only men his club would move: on the trade block, or surplus to a
   *  seller / retooler / anyone's depth. */
  tradeAvailable?: boolean
  /** Injury status. */
  health?: 'injured' | 'healthy'
  /** Only players who can be sent down without waivers. */
  waiverExemptOnly?: boolean
  /** His status when the current deal runs out. */
  expiryStatus?: 'RFA' | 'UFA'
  /** Height in cm / weight in kg, inclusive. Players without the field fail. */
  heightMin?: number
  heightMax?: number
  weightMin?: number
  weightMax?: number
  /** Attribute floors/ceilings on the profile's 1–20 scale, on OUR read (the
   *  number the profile shows, starred estimate included). A player we have
   *  not seen (below the scouted threshold) never passes. */
  attributes?: PlayerSearchAttrFilter[]
  /** Keep players matching ANY of these (the "fills a need" toggle). */
  anyOf?: Array<{ positions?: string[]; handedness?: string; minCurrentStars?: number }>
  sort?: 'name' | 'age' | 'current' | 'potential' | 'knowledge' | 'salary' | 'points'
  /** Descending by default; pass false for ascending. */
  desc?: boolean
  limit?: number
  offset?: number
}

/** One result row. Ability fields are `null` when we have no read — never a
 *  plausible-looking guess. Public facts are always present. */
export interface PlayerSearchRow {
  playerId: string
  name: string
  position: string
  age: number
  handedness: string
  nationality?: string
  faceId?: string
  teamId?: string
  teamAbbr: string
  teamName: string
  leagueAbbr?: string
  /** NCAA class year (1 freshman … 4 senior) when he plays college hockey. Additive. */
  collegeClass?: number
  knowledge: number
  read: PlayerReadBand
  readLabel: string
  /** Fog-aware current ability in stars; null when unscouted. */
  currentStars: number | null
  /** Fog-aware ceiling in stars; null when unscouted. */
  potentialStars: number | null
  salary: number
  contractLabel: string
  contractBucket: 'signed' | 'expiring' | 'freeAgent' | 'unsigned'
  gp: number
  goals: number
  assists: number
  points: number
  draftEligible: boolean
  watched: boolean
  /** On the GM's Watching list (uncapped stash; pins included). Additive. */
  onWatching?: boolean
  /** Asset value once we have a read; null otherwise. */
  value: number | null
  /** Our read (1–20, as the profile shows it) of each attribute the query
   *  filtered on, keyed by attribute. */
  attrs?: Record<string, number>
  /** Archetype label, when we know him well enough to classify. */
  archetype?: string
}

/** One attribute condition on a profile attribute (wristShot, speed,
 *  checking, reflexes…; see profileAttributes.ts), value on the 1–20 scale. */
export interface PlayerSearchAttrFilter {
  key: string
  op: 'gte' | 'lte'
  value: number
}

/** Filter options derived from the live database (so the UI offers real values). */
export interface PlayerSearchFacets {
  nations: string[]
  leagues: Array<{ id: string; label: string }>
}

export interface PlayerSearchView {
  rows: PlayerSearchRow[]
  /** Matches before paging. */
  total: number
  /** How many matches the department actually has a read on. */
  scoutedCount: number
  facets: PlayerSearchFacets
  /** One sentence naming the fog over this result set. */
  fogNote: string
  offset: number
  limit: number
  /** Players dropped only because we have no read for an attribute filter. */
  attrUnread?: number
  /** Stable id of this career (seed + club), for per-save UI storage such as
   *  saved searches. */
  careerKey?: string
  /** Every match's id, best first (live lists only). Additive. */
  ids?: string[]
}

/* ── the GM's watch list (C1) ── */

/** One pinned player, as the Scouting overview renders him. */
export interface WatchListRow {
  playerId: string
  name: string
  position: string
  age: number
  teamAbbr: string
  nationality?: string
  faceId?: string
  /** Fog-aware read; null when we still have nothing on him. */
  currentStars: number | null
  potentialStars: number | null
  knowledge: number
  /** Knowledge the day he was pinned — the delta is what watching has bought. */
  knowledgeAtAdd: number
  addedDate: string
  /** GM's own note. */
  note?: string
  /** Which of your scouts have personally filed on him. */
  scoutNames: string[]
  contractLabel: string
  draftEligible: boolean
  /** Compact analyst draft standing, e.g. "R1 · #11". */
  draftLabel?: string
  /** One line on what watching him has produced so far. */
  progressNote: string
}

/* ── Watching: stash-and-check (docs/LISTS-DESIGN.md) ── */

/** One thing that changed on a watched player since the GM last looked. */
export interface WatchChangeView {
  kind: 'stats' | 'injury' | 'team' | 'level' | 'contract' | 'block' | 'scouts' | 'read' | 'value' | 'match'
  text: string
  tone: 'good' | 'bad' | 'neutral'
  /** How much it matters (drives the triage sort). */
  weight: number
}

/** One name on the Watching list. */
export interface WatchingRow {
  playerId: string
  name: string
  position: string
  age: number
  teamAbbr: string
  leagueAbbr?: string
  nationality?: string
  faceId?: string
  /** Our read (null = nobody has a read on him yet). */
  currentStars: number | null
  potentialStars: number | null
  readLabel: string
  knowledge: number
  gp: number
  goals: number
  assists: number
  points: number
  /** Goalies: this season's save percentage (null = no shots faced). */
  savePct?: number | null
  contractLabel: string
  salary: number
  /** "Out, about 6 games" while hurt. */
  injury?: string
  onBlock: boolean
  /** Also pinned for the scouts (capped list). */
  pinned: boolean
  addedDate: string
  /** Date of the look the changes are measured from. */
  seenDate: string
  changes: WatchChangeView[]
  /** Triage: worth a look now / keep watching / probably drop. */
  triage: 'look' | 'watch' | 'drop'
  triageWhy: string
  /** Sort key for the triage view (higher = nearer the top). */
  score: number
}

/** A name that has left the board: retired, signed or drafted elsewhere, now ours. */
export interface WatchingGoneRow {
  playerId: string
  name: string
  position: string
  age: number
  why: string
  /** Already folded (the GM has seen it) vs. just happened. */
  folded: boolean
  /** Can come back to the live list (not retired, still in the game). */
  canRestore: boolean
}

/** The Watching list as it opens: what changed first, quiet names below. */
export interface WatchingView {
  rows: WatchingRow[]
  gone: WatchingGoneRow[]
  /** Names with at least one change since the GM last looked. */
  changedCount: number
  /** The biggest changes, one line each, for the top of the list. */
  summary: Array<{ playerId: string; name: string; text: string; tone: 'good' | 'bad' | 'neutral' }>
  /** When the GM last marked everything seen. */
  lastLookedDate?: string
  pinCount: number
  pinCap: number
  /** The weekly inbox line is on (off by default). */
  weeklyMail: boolean
}

/* ── Lists (docs/LISTS-DESIGN.md) ── */

/** A read of one attribute on the profile's 1–20 scale, with its range. */
export interface ListAttrRead { v: number; lo: number; hi: number }

/** One name on a list: the Watching row plus everything a column can show. Every ability field is our scouts' read
 *  (stars or 1–20, as the screen prints them); null or absent = nobody has a read. */
export interface ListRow extends WatchingRow {
  /** Place in the GM's own order. */
  order: number
  /** 0 = not sorted into a tier. */
  tier: 0 | 1 | 2 | 3
  tags: string[]
  note?: string
  by?: string
  why?: string
  own: boolean
  handedness: string
  heightCm?: number
  weightKg?: number
  /** Range of the read on what he is now, in stars. */
  curLo?: number
  curHi?: number
  /** Range of the ceiling read, in stars. */
  potLo?: number
  potHi?: number
  /** How many of our scouts have seen him. */
  eyes: number
  report?: { grade: string; scout: string; date: string }
  valueLabel?: string
  /** 0–6, the tier behind `valueLabel`. */
  valueTier?: number
  plusMinus: number
  penaltyMinutes: number
  shots: number
  toiPerGame: number
  yearsLeft: number
  expiryYear?: number
  /** What he is when the deal ends. */
  expiryStatus?: 'RFA' | 'UFA'
  noTrade: boolean
  draftEligible: boolean
  /** Attributes the request asked for. */
  attrs?: Record<string, ListAttrRead>
  /** Points in each of his last games (save percentage for a goalie), oldest first. */
  form?: number[]
  /** Our ceiling read over time, in stars, oldest first. */
  readTrend?: number[]
  draft?: {
    ourRank?: number
    publicRank?: number
    scoutRanks: Array<{ name: string; rank: number }>
    /** Places between our highest scout and our lowest. */
    spread?: number
    /** "Our 1st (about 18th)", "Gone before we pick". */
    lastsTo: string
    /** Index of that pick (0 = our first), -1 gone before it, 99 late or never. */
    lastsKey: number
  }
  trade?: {
    /** "Rebuilding". */
    stance?: string
    /** Why his club is shopping him. */
    blockReason?: string
    /** The hole of ours he fills ("centre"). */
    fits?: string
    /** What his club is after. */
    clubWants?: string
  }
  fa?: {
    /** He is on the market today (else he is still under contract). */
    onMarket: boolean
    askSalary?: number
    askYears?: number
    interest?: 'keen' | 'warm' | 'cold'
    /** Clubs with a live offer. */
    rivals?: string[]
    fits?: string
  }
}

/** One list in the rail. */
export interface ListSummaryView {
  /** 'watching', or the list's id. */
  id: string
  name: string
  purpose: ListPurpose | 'watching'
  count: number
  /** Names with news since he last looked (a live search: new matches). */
  changed: number
  draftYear?: number
  /** A past draft's list: a record now. */
  past?: boolean
}

/** One move the staff's sort proposes. */
export interface ListMoveView {
  playerId: string
  name: string
  from: 0 | 1 | 2 | 3
  to: 1 | 2 | 3
  reason: string
}

/** "31 of these are in this June's draft": a list the game can start from Watching. */
export interface ListOfferView {
  purpose: 'draft' | 'trade' | 'freeAgents'
  name: string
  playerIds: string[]
  text: string
}

export interface ListSuggestionView { playerId: string; name: string; position: string; by: string; why: string }

/** How a past draft list did. */
export interface ListRecordView {
  line: string
  rows: Array<{ playerId: string; name: string; tier: 0 | 1 | 2 | 3; pick?: number; club?: string; ours: boolean }>
}

/** The Lists screen: the rail, and the open list. */
export interface PlayerListsView {
  lists: ListSummaryView[]
  /** The open list: Watching's shape, with the full rows. */
  open: Omit<WatchingView, 'rows'> & {
    id: string
    name: string
    purpose: ListPurpose | 'watching'
    rows: ListRow[]
    draftYear?: number
    /** Live searches: every match in the world (the rows are the first of them). */
    total?: number
    log: ListLogLine[]
    suggestions: ListSuggestionView[]
    offers: ListOfferView[]
    record?: ListRecordView
  }
  /** Every tag he has used, for the pickers. */
  tags: string[]
  /** Stable id of the career. */
  careerKey: string
}

/** Everything the GM can do to a list. */
export type ListAct =
  | { do: 'create'; purpose: 'draft' | 'trade' | 'freeAgents' | 'custom'; name?: string; playerIds?: string[] }
  | { do: 'createLive'; name: string; query: PlayerSearchQuery }
  | { do: 'rename'; listId: string; name: string }
  | { do: 'delete'; listId: string }
  | { do: 'add'; listId: string; playerIds: string[]; by?: string; why?: string }
  | { do: 'remove'; listId: string; playerIds: string[] }
  | { do: 'restore'; listId: string; playerId: string }
  | { do: 'seen'; listId: string; playerIds?: string[] }
  | { do: 'tier'; listId: string; playerIds: string[]; tier: 0 | 1 | 2 | 3 }
  /** Put one man in a tier, ahead of another (or last in it). */
  | { do: 'place'; listId: string; playerId: string; tier: 0 | 1 | 2 | 3; before?: string }
  /** Accept a sort, or undo one: these men, in this order, with these tiers. */
  | { do: 'arrange'; listId: string; order: Array<{ playerId: string; tier: 0 | 1 | 2 | 3 }>; logText?: string }
  | { do: 'tag'; playerIds: string[]; tag: string; on: boolean }
  | { do: 'note'; playerId: string; note: string }
  | { do: 'wave'; listId: string; playerId: string }
  /** Pins: the scouts' time, capped. Says how many fitted. */
  | { do: 'pin'; playerIds: string[]; on: boolean }

/** Which heavier columns the screen needs. */
export interface ListQuery {
  listId: string
  /** Attribute keys (profileAttributes.ts). */
  attrs?: string[]
  /** Column groups beyond the list's own purpose. */
  groups?: Array<'draft' | 'trade' | 'fa' | 'trend'>
}

/* ── Scouting Centre briefing (C2) ── */

/** A league/nation the department covers, or conspicuously does not. */
export interface CoverageBeatRow {
  id: string
  label: string
  nation?: string
  playerCount: number
  knowledge: number
  /** Knowledge delta since the last month-start snapshot (0 when no history). */
  delta: number
  /** Scouts whose brief currently covers this beat. */
  scoutNames: string[]
}

/** Two of your scouts, far apart on the same prospect. */
export interface ScoutDisagreementRow {
  playerId: string
  name: string
  position: string
  age: number
  teamAbbr: string
  highScout: string
  highRank: number
  lowScout: string
  lowRank: number
  /** Rank spread between them. */
  spread: number
  line: string
}

/** Something that actually changed since the last month-start snapshot. */
export interface ScoutingChangeRow {
  kind: 'finds' | 'coverage' | 'knowledge' | 'watch' | 'board'
  text: string
  /** Signed magnitude, for the arrow/colour. */
  delta?: number
}

/**
 * The Scouting Centre's real briefing: what the department covers, what it is
 * blind to, who it argues about, and what moved since last month. Replaces the
 * single "your roster is thin at X" line.
 */
export interface ScoutingBriefingView {
  /** Headline sentence on department bandwidth. */
  headline: string
  /** Supporting sentence — the load each scout is carrying. */
  strain: string
  /** How much of the current draft class the department has filed on. */
  classCoverage: { filed: number; total: number; pct: number; line: string }
  /** Beats we cover best. */
  covering: CoverageBeatRow[]
  /** Big talent pools nobody is watching. */
  blindSpots: CoverageBeatRow[]
  /** Prospects our own scouts rank very differently. */
  disagreements: ScoutDisagreementRow[]
  /** Month-over-month movement. */
  changes: ScoutingChangeRow[]
  /** Position groups: roster need vs how much intel we hold there. */
  needCoverage: Array<{ group: string; need: boolean; tracked: number; knowledge: number; line: string }>
  /** Date of the snapshot the deltas are measured against, if any. */
  since?: string
}

export interface ScoutingView {
  scouts: ScoutCardView[]
  /** All teams as assignment options. */
  teams: Array<{ teamId: string; teamName: string; teamAbbr: string }>
  /** All divisions as assignment options. */
  divisions: Array<{ divisionId: string; divisionName: string }>
  /** Nations (regions) you can assign a scout to cover. */
  nations: ScoutScopeOption[]
  /** Leagues/competitions you can assign a scout to (incl. NHL/AHL). */
  competitions: ScoutScopeOption[]
  /** The user's next opponent's name (for the Next Opponent scope label), or null. */
  nextOpponentName: string | null
  /** Nations currently covered by at least one scout (for the world map). */
  scoutedNations: string[]
  /** Average knowledge across all non-trivially-known players, 0–100. */
  worldKnowledge: number
  /** Scouts currently on a concrete assignment (vs idle). */
  activeScouts: number
  /** Scouts the surfaced recommendations came from + the finds themselves. */
  recommendations: ScoutFindView[]
  /** How many flagged prospects the GM has passed on all-time — lets the Centre
   *  close the triage stack with a real tally. Additive, playtest #17. */
  dismissedCount?: number
  /** How the desk is supplied: scouts whose brief produces reports, the most the
   *  department files in a week, and reports out for a second look (off the
   *  desk until the scout is back). Optional/additive. */
  reportSupply?: { filing: number; scouts: number; perWeek: number; deskRoom: number; secondLooks: Array<{ playerId: string; name: string; dueInDays: number }> }
  /** Position groups your roster is currently thin at (e.g. ['Defense','Centre']). */
  rosterNeeds: string[]
  /** Whether draft-class assignment is currently meaningful (draft class exists). */
  hasDraftClass: boolean
  /** Knowledge coverage by league (avg + youth split). */
  leagueCoverage: ScoutCoverageRow[]
  /** Knowledge coverage by nation (avg + youth split). */
  nationCoverage: ScoutCoverageRow[]
  /** Per-team knowledge summary. */
  teamKnowledge: TeamKnowledgeSummary[]
  /** The GM's OWN watch list — empty until he pins someone (C1). */
  watchList: WatchListRow[]
  /** Cap on the watch list, so the UI can say when it's full. */
  watchCap: number
  /** The department briefing that replaced the one-line Scouting Centre note (C2). */
  briefing: ScoutingBriefingView
  /** Hireable scouts on the market. */
  scoutMarket: ScoutMarketRow[]
  /** Cap on active scouts. */
  maxScouts: number
  /** Scouting trips: what can be booked, what is booked, and the season's
   *  travel money. Additive (scoutTrips.ts). */
  trips?: ScoutTripsView
}

/** A tournament a scout can be sent to. */
export interface ScoutTripOptionView {
  event: 'worldJuniors' | 'u18Worlds' | 'u18Summer' | 'combine' | 'playoffs'
  competitionId?: string
  label: string
  /** "Dec 26 – Jan 5" or "When the NHL playoffs start". */
  when: string
  cost: number
  /** Roughly how many players he would see there. */
  field: number
}

/** A booked, running or finished trip. */
export interface ScoutTripView {
  scoutId: string
  scoutName: string
  event: ScoutTripOptionView['event']
  competitionId?: string
  label: string
  cost: number
  status: 'booked' | 'away' | 'done'
  seen: number
  backDate?: string
}

export interface ScoutTripsView {
  budget: number
  spent: number
  options: ScoutTripOptionView[]
  trips: ScoutTripView[]
}

/* ────────────────────────── story layer: history / locker room / tentpoles ────────────────────────── */

/**
 * League history hub — all-time record boards, archived seasons, award history
 * and retired legends / Hall of Fame. Response to 'getHistory'.
 */
/* ── Trade trees (docs/CHRONICLE.md). Additive. ── */

export interface TradeTreeNodeView {
  /** The man's name, or the pick in words ("PHI's 2028 first-round pick"). */
  label: string
  playerId?: string
  position?: string
  /** What it became, one factual line ("212 points in 340 games for BOS, and still there."). */
  line: string
  /** Over the children when it was flipped ("BOS got back:"). */
  via?: string
  children?: TradeTreeNodeView[]
}

export interface TradeTreeSideView {
  teamId: string
  abbr: string
  name: string
  /** "BOS got 312 points and 41 goalie wins from it, one flip deep." */
  summary: string
  /** What this side received in the deal, each with its branch. */
  nodes: TradeTreeNodeView[]
}

export interface TradeTreeView {
  eventId: string
  /** "in the summer of 2028" / "during the 2027–28 season". */
  when: string
  year: number
  headline: string
  userInvolved: boolean
  /** Who has had the better of it, in words, or "too early to call". */
  verdict: string
  sides: TradeTreeSideView[]
}

export interface SeasonStoryBeatView {
  when: string
  kind: string
  text: string
  playerId?: string
  teamId?: string
}

/** One season of the GM's club told from what happened (seasonChronicle.ts). */
export interface SeasonStoryView {
  year: number
  label: string
  live: boolean
  headline: string
  summary: string
  beats: SeasonStoryBeatView[]
}

export interface HistoryView {
  /** Top-10 single-season boards (value descending). */
  singleSeason: {
    goals: RecordEntry[]
    assists: RecordEntry[]
    points: RecordEntry[]
    wins: RecordEntry[]
    savePct: RecordEntry[]
    /** Optional so older view consumers ignore it; absent → treat as empty. */
    shutouts?: RecordEntry[]
  }
  /** Top-10 career boards. */
  career: {
    goals: RecordEntry[]
    assists: RecordEntry[]
    points: RecordEntry[]
    gamesPlayed: RecordEntry[]
    wins?: RecordEntry[]
    shutouts?: RecordEntry[]
  }
  /** 'club' = the career boards measure what a man did for one club (all an imported book knows). Additive. */
  careerScope?: 'club'
  /** Whole careers, every club, of every man the save holds a record of. Additive. */
  careersOnFile?: Record<'points' | 'goals' | 'assists' | 'gamesPlayed' | 'wins' | 'shutouts', RecordEntry[]>
  /** Seasons no book has: neither the database nor the save (start years). Additive. */
  missingSeasons?: number[]
  /** One archive per completed season, oldest first. */
  seasons: SeasonArchive[]
  /** Every award handed out, newest season last. */
  awards: Array<AwardRecord & { /** The trophy's own name in this league. Additive. */ awardName?: string }>
  /** Retired greats; hallOfFame=true once inducted. */
  legends: Array<LegendRecord & { faceId?: string }>
  /** Per-franchise championship pedigree (banner rafters), most titles first. */
  franchises: FranchiseHistoryView[]
  /** The Hall: its members, the class waiting for November, the ballot. Additive. */
  hall?: HallView
  /** Draft report cards and their re-grades, newest class first. Optional/additive. */
  draftGrades?: DraftClassHistoryView[]
  /** Trade trees: the GM's deals newest first, then the league's that grew most. Additive. */
  tradeTrees?: TradeTreeView[]
  /** The GM's club, one story per season (current season first, live). Additive. */
  seasonStories?: SeasonStoryView[]
}

export interface HallMemberView {
  id: string
  name: string
  category: 'player' | 'builder' | 'official'
  classYear: number
  /** Set when the save holds a record of the man. Others show by name and year. */
  playerId?: string
  position?: string
  line?: string
  yearsOnBallot?: number
  faceId?: string
  /** Where he works today, when a staff in the game has him. */
  nowWith?: string
  /** His page: numbers, clubs, honours and why he is in. Absent for a man the save holds no seasons of. */
  plaque?: {
    why: string
    numbers: Array<{ label: string; value: string }>
    clubs: Array<{ teamId?: string; club: string; years: string; line: string }>
    honours: string[]
    best?: string
  }
}

export interface HallBallotRow {
  name: string
  playerId?: string
  position: string
  lastSeason: string
  eligibleYear: number
  yearsOnBallot: number
  line: string
}

export interface HallView {
  members: HallMemberView[]
  /** Elected in June, going in this November. */
  pendingClass: {
    year: number
    voteISO: string
    inductionISO: string
    entries: Array<{ name: string; playerId?: string; category: 'player' | 'builder'; line: string; yearsOnBallot: number }>
  } | null
  nextVoteISO: string
  nextInductionISO: string
  /** Who the committee can name at its next meeting, strongest case first. */
  ballot: HallBallotRow[]
  /** Men with a case, still serving the wait. */
  waiting: HallBallotRow[]
  classes: Array<{ year: number; players: number; builders: number }>
}

/** A retired man's next chapter, for his profile. */
export interface RetireeProfileView {
  /** "2030-31". */
  lastSeason: string
  lastClub?: string
  /** "Wants to coach". */
  wants: string
  reason: string
  status: 'open' | 'out' | 'hired'
  /** "Assistant coach, Boston". Set when status is 'hired'. */
  job?: string
  onYourStaff: boolean
  /** The jobs he would take from you, empty unless status is 'open'. */
  roles: Array<{ role: RetireeRoleId; label: string; replaces?: string; shutReason?: string }>
  /** Where he stands with the Hall. Absent for a man it never considers. */
  hallStatus?: string
  /** The jobs he has had since, the latest first: "Scout, Boston, 2031-32 to 2034-35". Additive. */
  path?: string[]
  /** What he said the last time the GM rang him, this season. Additive. */
  said?: string
  /** He has not asked for work: a call, and he may say no. Additive. */
  mayRefuse?: true
  /** What he is worth to a staff, in the job he has or the one that suits him best: this replaces his playing attributes. Additive. */
  sheet?: { roleLabel: string; stars: number; attributes: import('@engine/league/staff').StaffAttributes; /** Has not worked for you: what the league says of him. */ heard?: true }
}

/** A staff man who used to play: his career on the ice and what he has done since. */
export interface StaffFormerPlayerView {
  playerId: string
  position: string
  games: number
  points: number
  lastSeason: string
  /** Clubs he played for in this league, the one with the most games first. */
  clubs: string[]
  /** Games for the GM's club. */
  forUs: number
  captainYears: number
  /** Seasons on a staff before this one, and the jobs, latest first. */
  seasonsOnStaff: number
  path: string[]
  /** Men on the GM's roster who played with him. */
  mates: Array<{ playerId: string; name: string }>
  /** The best card of him in the GM's collection, when there is one. */
  card?: CardView
}

export type RetireeRoleId = 'headCoach' | 'assistantCoach' | 'assistantGM' | 'scout' | 'adviser'

/** A man the adviser can be sent to. */
export interface AdviserManView {
  playerId: string
  name: string
  position: string
  age: number
  /** What the two have in common. */
  tie?: 'mates' | 'town' | 'city' | 'country' | 'position'
  /** Why he is a good man to send, the strongest first; `season` is the last one they shared. */
  reasons?: Array<{ key: import('@engine/league/adviser').AdviserReason; season?: string }>
  /** A young player who has a mentor on the roster already: the two do not add up. */
  mentored?: true
  /** Talk: one of our own, or a free agent. */
  own?: boolean
  /** Word: what he is sore about, off his own page. */
  sore?: string
}
/** The GM's club adviser: a legend of this club with work to do (league/adviser.ts). */
export interface AdviserView {
  playerId: string
  name: string
  faceId?: string
  position: string
  /** Games for the GM's club. */
  forUs: number
  pay: number
  /** The day his deal ends. */
  untilISO: string
  /** The last season of his deal: the GM can ask him to stay on. */
  canAsk: boolean
  /** Jobs he can still be given this season. */
  left: number
  now?: { kind: 'kid' | 'talk' | 'word'; playerId: string; name: string; untilISO: string }
  jobs: Array<{ kind: 'kid' | 'talk' | 'word'; men: AdviserManView[]; shut?: string }>
  done: Array<{ kind: 'kid' | 'talk' | 'word'; playerId: string; name: string; dateISO: string; text: string }>
}

export interface RetireeMarketRow {
  playerId: string
  name: string
  faceId?: string
  position: string
  age: number
  lastSeason: string
  lastClub?: string
  careerGames: number
  wants: string
  reason: string
  playedForYou: boolean
  roles: Array<{ role: Exclude<RetireeRoleId, 'adviser'>; label: string; rating: number; replaces?: string; shutReason?: string }>
}

export interface RetireeMarketView {
  rows: RetireeMarketRow[]
}

/** One graded draft class for the History screen. */
export interface DraftClassHistoryView {
  year: number
  /** True when the grades ran off the writer's own list, not a published board. */
  ownList: boolean
  writer: string
  clubs: Array<{
    teamId: string
    abbr: string
    name: string
    isUser: boolean
    letter: string
    picks: number
    firstPick: { playerId: string; name: string; overall: number } | null
    steal: { playerId: string; name: string } | null
    reach: { playerId: string; name: string } | null
    /** Letters from the re-grades that have run so far. */
    regrades: Array<{ years: number; letter: string }>
  }>
  pieces: Array<{ kind: string; years: number; headline: string; body: string; byline: string }>
}

/** One NHL club's all-time championship record for the History screen. */
export interface FranchiseHistoryView {
  teamId: string
  name: string
  abbreviation: string
  championships: number
  /** Years the banner was raised, newest first. */
  championYears: number[]
  isUser: boolean
}

export interface RelationshipView {
  a: PlayerBadge
  b: PlayerBadge
  kind: 'friendship' | 'mentorship' | 'feud'
  /** 0–100. */
  strength: number
  /** Human label, e.g. "Close friends", "Mentoring", "Bad blood". */
  label: string
}

export type { TeamDynamicsView, DynamicsPlayerView, DynamicsBar, DynamicsSocialGroup } from '@engine/career/dynamics'

/** One row in the Medical Center risk table. */
export interface MedicalRow {
  playerId: string
  name: string
  faceId?: string
  position: string
  /** 0–100 condition (higher = fresher). */
  condition: number
  /** 0–100 fatigue. */
  fatigue: number
  /** Injury description if currently injured. */
  injuryDescription?: string
  /** The raw healing clock (league days), for rules. Screens say {@link injuryDays}. */
  injuryGamesRemaining?: number
  /** Calendar days until he is fit; the screen turns it into the club's words. */
  injuryDays?: number
  /** Injury body region, for the medical body diagram. */
  injuryKind?: 'upperBody' | 'lowerBody' | 'concussion' | 'illness'
  /** #171: estimated return date (ISO) — the date of the next club game he can
   *  play after sitting out his remaining games. Absent if not injured or no
   *  scheduled game far enough out. */
  estReturn?: string
  /** #171: severity band from the timeline. */
  severity?: 'day-to-day' | 'weeks' | 'long-term'
  /** #171: GM has this healthy player on load-management rest. */
  resting?: boolean
  /** Injury-risk band + 0–100 score. */
  riskLabel: 'Low' | 'Increased' | 'High'
  risk: number
  /** #157: currently on Long-Term Injured Reserve (cap hit relieved). */
  ltir?: boolean
  /** #157: eligible to be placed on LTIR right now (long-term injury, not yet on IR). */
  ltirEligible?: boolean
  /** #157: his cap hit — the relief amount if placed on LTIR. Present when injured. */
  capHit?: number
}

/** Response to 'getMedical' — the user club's medical/risk picture. */
export interface MedicalView {
  teamName: string
  injuredCount: number
  /** #171: total club games still to be missed across all current injuries. */
  gamesToReturnTotal: number
  /** #171: head physio (name + 0–100 quality) — better staff shorten recoveries. */
  physioName?: string
  physioRating?: number
  /** #157: total LTIR cap relief in effect (0 when nobody is on LTIR). */
  ltirRelief?: number
  rows: MedicalRow[]
}

/** Development Center re-exports (builder owns the shapes). Response to 'getDevelopment'. */
export type { DevelopmentRow, DevelopmentCenterView } from './developmentCenter'

/** Squad Planner re-exports (builder owns the shapes). Response to 'getSquadPlanner'. */
export type {
  SquadPlannerView,
  PlannerPlayer,
  PositionDepth,
  CareerStage,
  PosGroup,
} from './squadPlanner'

/** One league-wide leaderboard the user's club is ranked within. */
export interface LeagueComparisonCard {
  key: string
  label: string
  /** Plain-English explanation of what the metric measures. */
  blurb: string
  /** User club's rank, 1 = best. */
  rank: number
  /** League size ranked against. */
  outOf: number
  /** 0–1 fraction of the league the user outranks (1 = top). */
  percentile: number
  /** User club's value, preformatted for display. */
  display: string
  /** League leader for this metric. */
  leaderTeamId: string
  leaderAbbr: string
  leaderDisplay: string
  /** True when the user's club is itself the leader. */
  isUserLeader: boolean
}

/** "How your club stacks up" — dashboard comparison card. Response to 'getLeagueComparison'. */
export interface LeagueComparisonView {
  teamName: string
  cards: LeagueComparisonCard[]
}

/** A player the coach is likely to act on (form/morale/condition) — staff meeting. */
export interface StaffMeetingFlaggedPlayer {
  playerId: string
  name: string
  faceId?: string
  issue: 'slumping' | 'unhappy' | 'tired'
  detail: string
}

/** Head-coach tactical identity + roster fit + flagged players. Response to 'getStaffMeetingSummary'. */
export interface StaffMeetingSummaryView {
  coachName: string
  coachFaceId?: string
  /** Named system, e.g. "Low-Event Trap". */
  systemLabel: string
  /** One-line description of how the system plays. */
  systemBlurb: string
  /** What roster composition the system favours. */
  systemFavors: string
  /** Trap and shell only: whether the lineup is built for it, and how many of the dressed skaters suit it. Additive. */
  built?: { level: 'built' | 'partly' | 'not'; fits: number; of: number }
  philosophy: string
  forecheckName: string
  breakoutName: string
  nzName: string
  dZoneName: string
  ppName: string
  pkName: string
  paceName: string
  /** 0–100 roster fit (styleMatch). */
  rosterFit: number
  fitLabel: string
  fitAdvice: string[]
  flagged: StaffMeetingFlaggedPlayer[]
}

/** A stored available coach in the hiring market (snapshot-serialised). */
export interface CoachMarketEntry {
  coach: StaffMember
  /** Quality the coach is asking to be measured by (~rating). */
  askingRating: number
}

/** One candidate row in the coach hiring market. */
export interface CoachMarketCandidateView {
  coachId: string
  name: string
  faceId?: string
  rating: number
  /** Demeanour label, e.g. "analytical". */
  demeanor: string
  systemLabel: string
  philosophy: string
  /** Roster fit vs the USER's current roster (0–100). */
  rosterFit: number
  fitLabel: string
  fitBlurb: string
  /** Reputation in half stars, and what he costs a season. Additive. */
  stars?: number
  salary?: number
}

/** Coach hiring market. Response to 'getCoachMarket'. */
export interface CoachMarketView {
  currentCoachName: string
  currentSystemLabel: string
  currentRosterFit: number
  entries: CoachMarketCandidateView[]
}

/** One team's Monte-Carlo playoff projection. */
export interface PlayoffOddsRow {
  teamId: string
  name: string
  abbreviation: string
  conference: string
  /** Current standings points. */
  points: number
  gamesPlayed: number
  gamesRemaining: number
  /** Mean simulated final points. */
  projectedPoints: number
  /** 0–100 chance of making the playoffs. */
  playoffPct: number
  isUser: boolean
}

/** Monte-Carlo playoff odds for the league. Response to 'getPlayoffOdds'. */
export interface PlayoffOddsView {
  /** False outside the regular season (no projection to make). */
  available: boolean
  /** Number of season simulations run. */
  simulations: number
  userTeamId: string
  /** Playoff qualifiers per conference (the cut line): 8 (big league) or 4. */
  qualifiers?: number
  /** All teams, best projected points first. */
  rows: PlayoffOddsRow[]
}

/** The user club's locker room. Response to 'getLockerRoom'. */
export interface LockerRoomView {
  /** Captain badge, null during a leadership vacancy. */
  captain: PlayerBadge | null
  alternates: PlayerBadge[]
  /** 0–100 room mood. */
  roomMorale: number
  /** Most influential players first (top 8). */
  influence: Array<PlayerBadge & { influence: number }>
  relationships: RelationshipView[]
  /** Mean familiarity (0–100) of each current EV unit. */
  lineFamiliarity: Array<{ label: string; players: string[]; familiarity: number }>
}

export interface TradeRumorView {
  playerId: string
  playerName: string
  teamId: string
  teamAbbr: string
  teamName?: string
  /** 0–100 rumor heat. */
  heat: number
  sinceDay: number
  /* additive display fields for the trade block */
  position?: string
  age?: number
  faceId?: string
  /* ── §D3: what a GM actually browses the block on. All additive, so old
     snapshots and any other view builder stay valid. ── */
  /** Cap hit. The first question about any name on the block. */
  salary?: number
  /** Contract years left, this one included. */
  yearsRemaining?: number
  /** True when the deal expires this summer — a rental, not an acquisition. */
  expiring?: boolean
  /** Fog-aware ability, for the star read. */
  overall?: number
  scouted?: { knowledge: number; overallLo: number; overallHi: number; exact: boolean }
  /** Asset value on the shared trade currency (an estimate under fog). */
  tradeValue?: number
  valueEstimated?: boolean
  /** True when his position is one the user's own club is thin at. */
  fitsNeed?: boolean
  /** Ceiling stars (your scouts' read; exact for your own men). Additive. */
  potentialStars?: number
}

export interface CombineRowView {
  playerId: string
  name: string
  position: string
  /** Pre-combine scouting rank. */
  rank: number
  sprint: number
  agility: number
  strength: number
  interview: 'impressive' | 'solid' | 'concerning'
  riser: boolean
  faller: boolean
}

/** One club in the draft lottery show. */
export interface LotteryClubView {
  teamId: string
  name: string
  abbr: string
  colors: { primary: number; secondary: number }
  isUser: boolean
  /** Where its record put it: 1 = worst record. */
  seed: number
  /** Where it picks after the draw. */
  pick: number
  /** Share of the draw, percent. Absent for a club outside the draw. */
  odds?: number
  /** True chance of leaving the lottery with the first / second overall pick, percent. */
  oddsFirst?: number
  oddsSecond?: number
  /** The club that holds this one's first-round pick, when it was traded: it makes the selection. Additive. */
  owner?: { teamId: string; name: string; abbr: string; colors: { primary: number; secondary: number }; isUser: boolean }
}

/** The draft lottery, as the sim drew it. The show only reveals this. */
export interface DraftLotteryView {
  year: number
  /** Every club in the lottery, by final pick (index 0 picks first). Lottery
   *  clubs only: a club that made the playoffs is never in this list. */
  order: LotteryClubView[]
  /** The clubs in the draw, worst record first. The same clubs as `order`. */
  pool: LotteryClubView[]
  /** The winner of the first draw. */
  winnerTeamId: string
  userTeamId: string
  /** The draws as made, first draw first. `seed` = where its record had the
   *  winner (1 = worst), `pick` = where it picks. Additive. */
  draws?: Array<{ teamId: string; seed: number; pick: number }>
  /** A winner moves up at most this many places. */
  maxJump?: number
  /** Set when the user's club made the playoffs and is not in the lottery:
   *  the first-round slot its record gives it, and whether it still holds
   *  that pick. */
  userOutside?: { name: string; abbr: string; slot: number; ownsPick: boolean }
  /** The class's top-ranked prospect on the public lists. */
  topProspect?: { playerId: string; name: string; position: string; club?: string }
  /** The result has not been shown to the GM yet. Additive. */
  unseen?: boolean
  /** A new club was given its place in the draw, so the seeds are odds and not records. Additive. */
  seeded?: boolean
}

/** One prospect at the scouting combine. */
export interface CombineEventRowView {
  playerId: string
  name: string
  position: string
  age: number
  faceId?: string
  nationality?: string
  club?: string
  leagueAbbr?: string
  /** Public rank going in. */
  rank: number
  heightCm?: number
  weightKg?: number
  sprint: number
  agility: number
  strength: number
  /** Place in the testing, 1 = best. */
  testRank: number
  interview: 'impressive' | 'solid' | 'concerning'
  riser: boolean
  faller: boolean
  /** Why he moved, from the numbers that moved him. */
  moveWhy?: string
  /** One of the GM's own: shortlisted, pinned, or high on his scouts' board. */
  target?: 'shortlist' | 'pinned' | 'board'
  /** Our knowledge of him before and after the week (0-100), and the read
   *  that makes ("Name only" to "Partial read"). */
  knowBefore: number
  knowAfter: number
  readBefore: string
  readAfter: string
  /** Our own sit-down with him this week, when there was one. */
  answers?: InterviewAnswerView[]
  /** Questions still unasked (0 = nothing left to learn in the room). */
  questionsLeft: number
}

/** The scouting combine event screen. Everything is the sim's own data. */
export interface CombineEventView {
  year: number
  attendees: number
  rows: CombineEventRowView[]
  interviewSlots: number
  interviewsLeft: number
  gains: { players: number; avgGain: number; movedUpABand: number; firstRealRead: number }
  /** Our scouts who were in the room (a booked combine trip). Empty = we had
   *  the published numbers only. Additive. */
  attendedBy?: string[]
}

/** Season tentpole events: rumor mill, deadline recap, lottery, combine, worlds. */
export interface TentpoleView {
  rumors: TradeRumorView[]
  deadlineDay: number
  /** Additive (2026-12-20): today's day index, for the deadline countdown and
   *  offer expiry on the trade screen (it had used 0). */
  currentDay?: number
  deadlinePassed: boolean
  /** AI-AI deadline-day trades (team abbreviations + asset names), once run. */
  lastDeadlineRecap: Array<{
    teamAAbbr: string
    teamBAbbr: string
    aGave: string[]
    bGave: string[]
  }> | null
  /** Draft lottery result, once drawn (offseason). */
  lottery: {
    /** First overall at index 0 (team abbreviations). */
    orderAbbrs: string[]
    movedUp: { teamAbbr: string; from: number; to: number } | null
    /** Who makes each of those picks (same order), when a club traded its own. Additive. */
    ownerAbbrs?: string[]
  } | null
  /** Pre-draft combine results, once run. */
  combine: CombineRowView[] | null
  /** Post-season world tournament summary, once run. */
  tournament: {
    year: number
    teamA: string
    teamB: string
    medalResult: 'teamA' | 'teamB' | 'draw'
    /** User-club players selected. */
    userSelected: string[]
    /** User-club players snubbed. */
    userSnubbed: string[]
    returnEffects: Array<{ playerName: string; effect: 'inspired' | 'fatigued' | 'injured' }>
  } | null
}

/* ────────────────────────── staff / personnel view ────────────────────────── */

/** One row in the Personnel screen — a single staff member. */
export interface StaffRowView {
  id: string
  /** Nobody is named for this chair: leave it off the page. Additive. */
  unlisted?: true
  name: string
  /** Human-readable role label, e.g. "Head Coach", "Assistant Coach". */
  roleLabel: string
  /** 40–90 quality rating. */
  rating: number
  /** 0–100 scouting/evaluation accuracy. */
  judgment: number
  /** Optional specialty, e.g. "Power Play", "Prospects". */
  specialty?: string
  /** Demeanor tag for the UI, e.g. "Analytical", "Fiery". */
  demeanorLabel?: string
  /** Facepack image key (faces/<faceId>.png). Absent when no facepack. */
  faceId?: string
  /** Per-discipline attributes (EHM 1–20) from the source DB. */
  attributes?: import('@engine/league/staff').StaffAttributes
  /**
   * A1: prose sketch of the man — what he is good at, how he wants the game
   * played, what he did before this. Written by the content engine over
   * recorded facts only (src/engine/story/staffBiography.ts); absent when the
   * game holds nothing honest to say about him.
   */
  biography?: string[]
  /** A scout's record on finds, one line (our club's scouts only). Additive. */
  findsLine?: string
  /** What the calls made with him so far have shown (our own staff only). Additive. */
  notes?: StaffNotesView
  /** Quality in half stars, 1 to 5: what the screens show. Additive. */
  stars?: number
  /** Pay and term (our own staff only). Additive. */
  deal?: { pay: number; term: string; open: boolean }
  /** He used to play. Additive. */
  former?: StaffFormerPlayerView
}

export type StaffDealRole = import('./staffDeals').StaffRole

/** One man on the Staff Deals screen. */
export interface StaffDealRowView {
  id: string
  name: string
  faceId?: string
  role: StaffDealRole
  job: string
  specialty?: string
  demeanor?: string
  stars: number
  pay: number
  /** "To June 2028", "No deal", "Covering the season". */
  term: string
  /** The season he joined, when the game saw it. */
  since?: string
  status: 'open' | 'noDeal' | 'cover' | 'set'
  /** A scout's finds and misses in one line. */
  record?: string
  forHim: string[]
  against: string[]
  leans: string[]
  /** The assistant GM's view of him. */
  agm?: string
  /** The talks, while his deal is open. */
  talk?: { ask: number; years: number; step: number; offersLeft: number; final: boolean; said?: string; suitor?: string }
  canLetGo: boolean
  /** What letting him go now costs. */
  owedIfLetGo?: string
}

/** A man who could be hired. Stars are his reputation, not a measurement. */
export interface StaffHireView {
  id: string
  name: string
  faceId?: string
  stars: number
  pay: number
  years: number
  specialty?: string
  demeanor?: string
  /** The club he left. */
  was?: string
  note?: string
}

/** The Staff Deals screen: response to 'getStaffDeals'. */
/** One man on the staff Job Market. What he is worth is what the league says: it can be a step or two off. */
export interface StaffMarketRowView {
  id: string
  name: string
  faceId?: string
  role: StaffDealRole
  job: string
  stars: number
  ask: number
  years: number
  step: number
  /** Scouts: seasons in the game, and the country he knows ('' for all of them). */
  seasons?: number
  region?: string
  specialty?: string
  demeanor?: string
  was?: string
  /** Head coaches: what he plays, and how it suits the roster (0 to 100, shown in words). */
  system?: string
  fit?: number
  former?: { playerId: string; position: string; age: number; games: number; lastSeason: string; playedForYou: boolean; reason: string }
  attributes: Record<string, number>
  /** `rival` (additive): another club wants him too; he waits for the GM until `by` (ISO), and says so in `line`. */
  talk?: { offersLeft: number; final: boolean; said: string; rival?: { club: string; by: string; line: string } }
  /** The GM starred him (additive). */
  starred?: true
}

export interface StaffMarketView {
  /** Who signed with another club in the last three weeks, latest first (additive). `ours`: he worked for the GM before. `retired`: he stopped; `club` was his last. */
  taken?: Array<{ id: string; name: string; role: StaffDealRole; club: string; on: string; was?: string; ours?: true; retired?: true }>
  /** How much less these men ask because of the GM's name, in % (additive). Already in `ask`. */
  askPct?: number
  rows: StaffMarketRowView[]
  mine: Array<{ id: string; name: string; role: StaffDealRole; stars: number; pay: number; term: string; owed?: string; fit?: number; system?: string }>
  max: Record<StaffDealRole, number>
  season: string
  coachCeiling: number
  budget: number
  left: number
}

export interface StaffDealsView {
  /** The May and June window. */
  open: boolean
  waiting: number
  mode: 'gm' | 'agm'
  agmName: string
  /** The season new deals start in, "2027-28". */
  season: string
  deadline: string
  money: { budget: number; staff: number; owed: number; coach: number; owedCoach: number; total: number }
  rows: StaffDealRowView[]
  owed: Array<{ name: string; pay: number; until: string }>
  emptyDesks: Array<{ role: StaffDealRole; job: string; who: string }>
  done: string[]
  market: Partial<Record<StaffDealRole, StaffHireView[]>>
}

/** One man who can hold a job for the GM. Stars only: the number behind them stays in the engine. */
export interface DelegateView {
  id: string
  name: string
  role: 'headCoach' | 'assistantGM' | 'headScout'
  faceId?: string
  stars: number
}

/** A job that comes up once and can be handed over when it does. */
export type HandOverId =
  | 'camp' | 'devCamp' | 'squadRoles' | 'captain' | 'staffMeeting' | 'scoutMeeting' | 'warRoom' | 'draft' | 'deadline'
  | 'scoutJobs' | 'trainingPlans'

/** The Delegation tab under Staff: who holds each job, and the last thing done with it. Response to 'getDelegation'. */
export interface DelegationView {
  coach: DelegateView
  agm: DelegateView
  /** The senior scout, who chairs the scouts' room. Null when the club has no scouts. */
  scout: DelegateView | null
  /** `ownBoard`: the GM has drawn lines himself, so the coach works from them instead of making his own each week. */
  lines: { mode: 'coach' | 'fillGaps'; ownBoard: boolean }
  /** `last`: the last call the staff made at a meeting left to them. */
  meetings: { mode: 'weekly' | 'onDemand' | 'delegate'; last?: string }
  /** This week's practice. `open` is false in camp and out of season. */
  practice: { open: boolean; load: 'push' | 'standard' | 'light'; staffLoad: 'push' | 'standard' | 'light'; source: 'staff' | 'gm'; why: string }
  staffDeals: { mode: 'gm' | 'agm'; last?: string }
  handOvers: Array<{ id: HandOverId; holder: 'coach' | 'agm' | 'scout'; live: boolean }>
  /** What the assistant GM handles without being asked. */
  handled: { calls: Array<{ club: string; target: string }>; moves: string[] }
}

/**
 * Full staff complement for one team, grouped by role.
 * Response to 'getTeamStaff'.
 */
export interface StaffView {
  teamName: string
  headCoach: StaffRowView
  assistantCoaches: StaffRowView[]
  assistantGM: StaffRowView
  scouts: StaffRowView[]
  physios: StaffRowView[]
  owner: StaffRowView
  /** The GM's own analyst, when he has hired one. Additive. */
  dataAnalyst?: StaffRowView
  /** The GM's own club legend at work, when he has one. Additive. */
  adviser?: AdviserView
  /** Legends of this club who would take the call, when nobody has the job. Additive. */
  adviserMen?: Array<{ playerId: string; name: string }>
}

/* ────────────────────────── AGM report view ────────────────────────── */

/** A player entry in the AGM depth chart with display colour tier. */
export interface AgmRankedPlayerView {
  playerId: string
  name: string
  position: string
  age: number
  judgedOverall: number
  judgedPotential: number
  tier: 'nhl' | 'reserve' | 'prospect'
  /** Colour band for the UI: 'elite' ≥82, 'good' ≥70, 'solid' ≥60, 'fringe' else. */
  colorTier: 'elite' | 'good' | 'solid' | 'fringe'
  /** Where the player currently plays (prospect rows), e.g. "NHL" / "AHL". */
  location?: string
}

/**
 * The AGM Report — EHM Team > Report tab equivalent.
 * Response to 'getReport'.
 */
export interface AgmReportView {
  agmName: string
  agmRating: number
  agmJudgment: number
  agmSpecialty: string | undefined
  depthChart: {
    goalies: AgmRankedPlayerView[]
    defensemen: AgmRankedPlayerView[]
    leftWings: AgmRankedPlayerView[]
    centers: AgmRankedPlayerView[]
    rightWings: AgmRankedPlayerView[]
  }
  categoryBests: Array<{ category: string; playerId: string; playerName: string }>
  topProspects: AgmRankedPlayerView[]
}

/* ────────────────────────── the week ────────────────────────── */

/** How hard the club skates between games this week (THE WEEK). */
export type WeekLoadView = 'push' | 'standard' | 'light'

/** One game in the week ahead. */
export interface WeekGameView {
  dateISO: string
  opponentId: string
  opponentName: string
  opponentAbbr: string
  home: boolean
  /** The second night of a back-to-back. */
  backToBack: boolean
  /** Opponent's league rank by points (1 = best). */
  opponentRank: number
  /** Opponent's last ten, e.g. "6-3-1". */
  opponentLastTen: string
  /** A game with history: a rivalry, or a player facing his old club. */
  tag?: string
}

/** The week-ahead plan on the dashboard (THE WEEK). Pure data; Continue never waits on it. */
export interface WeekPlanView {
  startISO: string
  endISO: string
  games: WeekGameView[]
  /** Days this week without a game (practice or rest days). */
  trainingDays: number
  /** The load in force this week, who set it, and why. */
  load: WeekLoadView
  loadSource: 'staff' | 'gm'
  loadWhy: string
  /** What the staff would pick (shown when the GM overrides). */
  staffLoad: WeekLoadView
  loadOptions: Array<{ load: WeekLoadView; label: string; effect: string }>
  /** The team practice focus in force (the Training screen sets it). */
  focusLabel: string
  /** What this week is about. */
  storyline: { title: string; text: string } | null
  /** The head coach's weekly read (written at the start of each week). */
  staffRead: { coach: string; lines: string[] } | null
  /** The race to the cut line, once the season is far enough along. */
  race?: {
    inSpot: boolean
    /** Points clear of (positive) or behind (negative) the line. */
    gap: number
    magic?: number
    tragic?: number
    /** The club on the other side of the line. */
    vsTeam: string
    status: 'alive' | 'clinched' | 'eliminated'
  }
}

/* ────────────────────────── practice view ────────────────────────── */

/**
 * Practice + scratches hub. Response to 'getPractice'.
 */
export interface PracticeView {
  state: TeamPracticeState
  /** AGM-style coaching suggestion for team focus. */
  suggestion: { teamFocus: PracticeFocus; rationale: string }
  /** #170: the effect preview for the active team focus — the tradeoff made
   *  visible (which attributes it grows, how well the coach delivers it, and the
   *  weekly fatigue swing). Optional so old snapshots/view builders stay valid. */
  plan?: PracticePlanView
}

/** #170: what a practice focus actually does, for the Training screen. */
export interface PracticePlanView {
  focus: PracticeFocus
  /** Top targeted attributes with their coach-scaled growth boost (as a %). */
  targeted: Array<{ attr: string; boost: number }>
  /** Signed fatigue points per practice week (negative = recovery). */
  fatiguePerWeek: number
  coachName: string
  /** Coach's delivery effectiveness as a % (100 = neutral). */
  coachMult: number
  coachTier: 'elite' | 'strong' | 'adequate' | 'weak'
  /** How much slower non-targeted attributes develop (opportunity cost, %). */
  opportunityCostPct: number
  /**
   * #154: who the regimen actually reaches, and how much room those players
   * have left to grow. The lever audit found the focus was pointed only at the
   * NHL club — the one group of young players with nothing left to learn — so
   * the GM deserves to see that it now covers the farm too, and roughly what
   * that is worth. Optional (absent on older views).
   */
  reach?: {
    /** Skaters and goalies the regimen currently applies to. */
    players: number
    /** How many of them are U24 with real room to their ceiling. */
    developing: number
    /** Mean overall points those developing players have left to gain. */
    headroom: number
    /** Human summary, e.g. "NHL club + Harbor Seals (AHL)". */
    label: string
  }
}

/* ────────────────────────── league leaders view ────────────────────────── */

export interface LeagueLeaderEntry {
  playerId: string
  name: string
  teamAbbr: string
  position: Position
  gamesPlayed: number
  /** The ranked stat value. */
  value: number
  /** Facepack image key (for the headshot on the League Overview leader cards). */
  faceId?: string
}

/**
 * Top-N league-wide leaderboards.
 * Response to 'getLeagueLeaders'.
 */
export interface LeagueLeadersView {
  points: LeagueLeaderEntry[]
  goals: LeagueLeaderEntry[]
  assists: LeagueLeaderEntry[]
  plusMinus: LeagueLeaderEntry[]
  savePct: LeagueLeaderEntry[]
  goalsAgainstAvg: LeagueLeaderEntry[]
  wins: LeagueLeaderEntry[]
  /** Promotion and relegation: the division these men play in, the GM's own. Optional/additive. */
  division?: string
}

/* ────────────────────────── board (owner expectations) view ────────────────────────── */

/**
 * Full owner/board view for the GM Status screen.
 * Response to 'getBoard'.
 */
export interface BoardView {
  mandate: string
  mandateText: string
  targetRank: number
  confidence: number
  confidenceLabel: string
  patience: number
  warnings: number
  firedAtYear: number | null
  statusLabel: string
  /** Current league rank of the user team. */
  currentRank: number
  /** Nobody has played a game yet, so `currentRank` means nothing. Optional/additive. */
  rankPending?: true
  /** True when the GM has been fired. */
  fired: boolean
  /** Consecutive disappointing seasons before this one (E3). */
  missStreak: number
  /** Plain sentence describing how exposed the job is right now (E3). */
  jeopardyLabel: string
  /** 0–100 in-season fan mood (E3). */
  fanMood: number
  /** Human phrase for the mood — "Restless — the grumbling has started". */
  fanMoodLabel: string
  /** Benches changed elsewhere in the league this season (E3 carousel). */
  benchChanges: number
  /** Club Vision depth: identity, objectives with progress, the long plan,
   *  the confidence trend. Optional/additive. */
  vision?: ClubVisionView
  /** The rebuild plan the owner agreed: its clock, stage and marks
   *  (src/engine/league/rebuildPlan.ts). Absent = no plan. Additive. */
  plan?: RebuildPlanView
}

/** The rebuild plan on the Club Vision screen. Numbers only; the renderer words them. */
export interface RebuildPlanView {
  /** The first season the plan covers. */
  startYear: number
  /** Seasons agreed. */
  length: number
  /** Seasons added because the marks were met (0 or 1). */
  extensions: number
  /** Which season of the plan this is (past the length when overdue). */
  seasonIn: number
  /** Agreed seasons still to come after this one. */
  seasonsLeft: number
  stage: 'onPlan' | 'extended' | 'overdue' | 'hotSeat'
  /** Where the club stood when the plan was agreed. */
  baseRank: number
  /** The finish that counts as the climb. */
  climbTarget: number
  /** League rank today, or null before a game is played. */
  currentRank: number | null
  /** The four marks with today's numbers: young regulars, picks held, % of next
   *  year's cap committed, points (with last season's when there was one). */
  marks: Array<{ mark: 'youngCore' | 'picks' | 'capRoom' | 'points'; met: boolean; pending: boolean; value: number; last?: number }>
  /** Seasons judged under the plan, oldest first. */
  seasons: Array<{ year: number; rank: number; points: number; met: number; outcome: string }>
  /** Earlier plans at this club. */
  past: Array<{ startYear: number; endYear: number; outcome: 'climbed' | 'fired' | 'left' }>
}

/** One objective the board has set, with where the club stands on it today. */
export interface VisionObjectiveView {
  key: string
  label: string
  /** The plain-English bar ("Finish 8th or better"). */
  target: string
  /** Where the club is now ("11th today"). */
  current: string
  /** 0..1 toward the bar, when it can be measured. */
  progress?: number
  status: 'ahead' | 'onTrack' | 'behind' | 'atRisk' | 'info'
  /** True when the season review actually judges it; false = the board watches it. */
  judged: boolean
  horizon: 'season' | 'longTerm'
  detail?: string
}

export interface ClubVisionView {
  ownerName: string
  ownerFaceId?: string
  /** What this club stands for, each backed by a sim fact. */
  identity: Array<{ key: string; label: string; detail: string }>
  objectives: VisionObjectiveView[]
  /** The 3-5 year plan, one step per horizon. */
  plan: Array<{ year: number; label: string; detail: string }>
  /** Board confidence samples, oldest first. */
  confidenceTrend: number[]
  /** Change since the start of this season's samples (absent with < 2). */
  confidenceDelta?: number
  /** The user's completed seasons at this club, newest first. */
  history: Array<{ year: number; rank: number; playoff: string; confidence?: number }>
  direction: 'compete' | 'retool' | 'rebuild'
  /** Organisation facts the plan is built on. */
  facts: {
    coreAge: number
    prospects: number
    homegrownOnRoster: number
    rosterSize: number
    payroll: number
    budget: number
    salaryCap: number
    committedNextSeason: number
    fanInterest: number
  }
}

/* ────────────────────────── club info view ────────────────────────── */

/**
 * FM-style Club Info: profile (city, conference/division, affiliate) plus the
 * board's vision/mandate and the club's fiercest rivals. Response to 'getClubInfo'.
 */
export interface ClubInfoView {
  teamId: string
  name: string
  abbreviation: string
  city: string
  conferenceName: string
  divisionName: string
  /** Overall league rank (1 = first). */
  leagueRank: number
  /** Rank within the team's division (1 = first). */
  divisionRank: number
  record: { wins: number; losses: number; overtimeLosses: number; points: number; gamesPlayed: number }
  affiliate: { teamId: string; name: string; abbreviation: string } | null
  /** The club one level under the farm it sends men to. Optional/additive. */
  lowerAffiliate?: { teamId: string; name: string; league: string }
  /** Board vision / objectives. */
  mandate: string
  mandateText: string
  targetRank: number
  confidenceLabel: string
  /** Top rivals (most intense first). */
  rivals: Array<{ teamId: string; abbreviation: string; label: string }>
  /** Home arena (from the source DB). */
  arena?: string
  arenaCapacity?: number
  /** Retired jersey numbers (from the source DB, plus numbers retired in-save). */
  retiredNumbers?: Array<{ number: number; player: string; playerId?: string; year?: number }>
  /* ── Club Info depth (all optional/additive) ── */
  /** True when this is the GM's own club (vision fields are his board's). */
  isUser?: boolean
  colors?: { primary: number; secondary: number }
  /** Legends and icons, all time (current and former), best first. */
  wall?: ClubStatusCardView[]
  /** Men on the books today with a standing: favourites, key players, icons. */
  current?: ClubStatusCardView[]
  /** Former fan favourites (no longer here). */
  formerFavourites?: ClubStatusCardView[]
  honours?: ClubHonoursView
  clubRecords?: {
    career: ClubRecordRowView[]
    singleSeason: ClubRecordRowView[]
    longestServing: ClubRecordRowView[]
  }
  recentSeasons?: ClubSeasonView[]
  captains?: Array<{ playerId?: string; name: string; from: number; to: number }>
  rivalsDetail?: ClubRivalView[]
  staffHeadline?: {
    gm?: { name: string; faceId?: string }
    coach?: { name: string; faceId?: string }
    owner?: { name: string; faceId?: string }
  }
  finance?: { payroll: number; salaryCap: number; budget: number; fanInterest?: number; fanLabel?: string }
}

export type ClubTierView = 'fanFavourite' | 'keyPlayer' | 'icon' | 'legend'

export interface ClubStatusCardView {
  playerId: string
  name: string
  position: string
  faceId?: string
  tier: ClubTierView
  tierLabel: string
  /** "2025–2034" (or "2031–" while he is still here). */
  years: string
  seasons: number
  games: number
  goals: number
  assists: number
  points: number
  wins: number
  shutouts: number
  /** Terse stat line, "804 PTS · 12 SEASONS". */
  headline: string
  story: string
  current: boolean
  captainYears: number
  cupYears: number[]
  homegrown: boolean
  /** A franchise great from the imported record book (no profile to open). */
  historical?: boolean
  numberRetired?: number
  /** How he left: "Traded 2031", "Retired 2034". */
  departed?: string
  earnedYear?: number
}

/** A player's standing at one club, for his profile. */
export interface PlayerClubStatusView {
  teamId: string
  teamName: string
  abbreviation: string
  tier: ClubTierView
  tierLabel: string
  story: string
  years: string
  earnedYear?: number
}

export interface ClubHonoursView {
  cups: number[]
  /** Final appearances (conference titles), Cups included. */
  finals: number[]
  presidents: number[]
  divisions: number[]
}

export interface ClubRecordRowView {
  label: string
  value: string
  name: string
  playerId?: string
  year?: number
}

export interface ClubSeasonView {
  year: number
  rank: number
  divRank: number
  points: number
  record: string
  playoff: 'missed' | 'round1' | 'round2' | 'semi' | 'final' | 'champion' | 'lastFour' | 'd2round1' | 'd2semi' | 'd2final' | 'd2title'
  playoffLabel: string
  captainName?: string
}

export interface ClubRivalView {
  teamId: string
  name: string
  abbreviation: string
  label: string
  intensity: number
  meetings: number
  /** All-time head to head from this club's side (games + playoff series). */
  wins: number
  losses: number
  seriesWon: number
  seriesLost: number
}

/* ────────────────────────── rivalries view ────────────────────────── */

export interface RivalryView {
  teamAId: string
  teamAAbbr: string
  teamBId: string
  teamBAbbr: string
  /** 0–100 intensity. */
  intensity: number
  reasons: string[]
  meetings: number
  /** Human label at this intensity level. */
  label: string
}

/**
 * All current rivalries, sorted by intensity descending.
 * Response to 'getRivalries'.
 */
export interface RivalriesView {
  rivalries: RivalryView[]
}

/* ────────────────────────── league stats views ────────────────────────── */

/**
 * Team special-teams table — PP% / PK% — for the League hub.
 * Response to 'getLeagueStats'.
 */
export interface LeagueStatsView {
  specialTeams: (TeamSpecialTeams & { teamName: string; teamAbbr: string })[]
}

/**
 * Recent transactions (most recent first).
 * Response to 'getTransactions'.
 */
export interface TransactionsView {
  items: (Transaction & { teamNames: string[] })[]
}

/**
 * Leaguewide "wire" feed for the ticker — recent transactions plus current
 * notable hot/cold team streaks. The LEAGUE's voice (distinct from the club
 * inbox). Response to 'getLeagueWire'.
 */
export interface LeagueWireView {
  items: Array<{
    kind: 'transaction' | 'streak'
    text: string
    /** Team this item is about, for deep-linking / accenting. */
    teamAbbr?: string
    /** True for marquee items (trades, long streaks) — the ticker can highlight. */
    accent?: boolean
  }>
}

/**
 * Daily scoreboard.
 * Response to 'getScoreboard'.
 */
export interface ScoreboardView {
  day: number
  entries: Array<{
    gameId: string
    homeAbbr: string
    awayAbbr: string
    homeGoals: number
    awayGoals: number
    final: boolean
  }>
}

/* ────────────────────────── calendar view ────────────────────────── */

/**
 * A single entry on the calendar grid.
 * - 'game': user-club fixture (scheduled or played).
 * - 'keydate': notable season milestone (deadline, playoffs start, draft, etc.).
 */
export type CalendarEntry =
  | {
      kind: 'game'
      dateISO: string
      day: number
      gameId: string
      opponentAbbr: string
      opponentName: string
      /** True = home, false = away. */
      home: boolean
      /** Null when game not yet played. */
      result: {
        homeGoals: number
        awayGoals: number
        won: boolean
        decidedBy: GameResult['decidedBy']
      } | null
      /** True when this is the user's next unplayed fixture. */
      isNext: boolean
      /** Played outside. Additive. */
      outdoor?: true
    }
  | {
      kind: 'keydate'
      dateISO: string
      /** Human-readable label, e.g. 'Trade Deadline', 'Playoffs Begin'. */
      label: string
    }

/**
 * Season laid out for calendar rendering.
 * Response to 'getCalendar'.
 */
export interface CalendarView {
  year: number
  entries: CalendarEntry[]
  /** Current in-world date (offseason-aware). Optional/additive. */
  todayISO?: string
  /** Multi-day windows (dev camp, training camp, the July market, the
   *  freezes, the international breaks), painted on every day they cover.
   *  Additive; built by engine/career/seasonSpans (the stage machine's source). */
  spans?: CalendarSpan[]
}

/** A multi-day window of the hockey year. */
export interface CalendarSpan {
  id: string
  kind: 'camp' | 'market' | 'window' | 'preseason' | 'freeze' | 'international'
  label: string
  /** Inclusive. */
  startISO: string
  endISO: string
}

/* ────────────────────────── data hub (xG analytics) ────────────────────────── */

/**
 * Per-team analytics row for the Data Hub.
 * All rates are per-60 minutes of ice time (TOI-adjusted) unless noted.
 * Percentile fields are 0–100, where 100 = best in league.
 */
export interface TeamAnalyticsRow {
  teamId: string
  teamName: string
  teamAbbr: string
  gamesPlayed: number
  /** Goals for per 60 minutes (GF/60). */
  gfPer60: number
  /** Goals against per 60 minutes (GA/60). */
  gaPer60: number
  /** Expected goals for per 60 minutes (xGF/60). */
  xgfPer60: number
  /** Expected goals against per 60 minutes (xGA/60). */
  xgaPer60: number
  /** Shots on goal for per 60 minutes. */
  shotsPer60: number
  /** Shots on goal against per 60 minutes. */
  shotsAgainstPer60: number
  /** Power-play percentage (0–1). */
  ppPct: number
  /** Penalty-kill percentage (0–1). */
  pkPct: number
  /** GF/60 league percentile (100 = highest GF/60 in the NHL tier). */
  gfPctile: number
  /** GA/60 league percentile (100 = lowest GA/60 — best defence). */
  gaPctile: number
  /** xGF/60 percentile. */
  xgfPctile: number
  /** xGA/60 percentile (100 = lowest xGA/60). */
  xgaPctile: number
  /** Shot volume percentile. */
  shotsPctile: number
  /** Shot suppression percentile (100 = fewest shots allowed). */
  shotsAgainstPctile: number
  /** PP% percentile. */
  ppPctile: number
  /** PK% percentile. */
  pkPctile: number
}

/**
 * Per-player analytics row (skaters only) for the Data Hub leaders tables.
 */
export interface PlayerAnalyticsRow {
  playerId: string
  name: string
  teamAbbr: string
  position: Position
  gamesPlayed: number
  /** xG generated as shooter per 60 minutes. */
  xgPer60: number
  /** xA generated as primary assister per 60 minutes. */
  xAPer60: number
  /** Actual goals per 60 minutes. */
  goalsPer60: number
  /** Shooting % (goals / shots on goal). */
  shootingPct: number
  /** Finishing: goals – xG (positive = over-performing). */
  finishing: number
}

/**
 * Data Hub view — SciSports/StatsCentre-style analytics for the user team
 * plus league-wide context.
 *
 * Response to 'getDataHub'. NHL-tier only (AHL excluded).
 */
export interface DataHubView {
  /** Analytics row for the user's team (NHL tier). */
  userTeam: TeamAnalyticsRow
  /** All NHL-tier teams sorted by xGF/60 descending. */
  allTeams: TeamAnalyticsRow[]
  /**
   * Top-20 skaters by xG/60 (minimum 5 GP filter to exclude cameo appearances).
   * Sorted xG/60 descending.
   */
  xgLeaders: PlayerAnalyticsRow[]
  /**
   * Top-20 skaters by finishing (goals – xG), sorted descending.
   * Identifies over/under-performers vs their shot quality.
   */
  finishingLeaders: PlayerAnalyticsRow[]
}

/**
 * Extended player analytics row including special-teams and plus/minus.
 * Used by the Team Data Hub category views.
 */
export interface TeamPlayerAnalyticsRow extends PlayerAnalyticsRow {
  /** Plus/minus (raw count, not per-60). */
  plusMinus: number
  /** Power-play goals. */
  ppGoals: number
  /** Power-play assists. */
  ppAssists: number
  /** Power-play points (ppGoals + ppAssists). */
  ppPoints: number
  /** Shorthanded points, and seconds a game on the kill. Additive. */
  shPoints?: number
  pkToiPerGame?: number
  /** Blocked shots. */
  blockedShots: number
  /** Takeaways. */
  takeaways: number
}

/**
 * Goalie analytics row for the team Data Hub.
 */
export interface GoalieAnalyticsRow {
  playerId: string
  name: string
  teamAbbr: string
  gamesPlayed: number
  wins: number
  losses: number
  /** Save percentage (0–1). */
  savePct: number
  /** Goals-against average (per 60 min). */
  gaa: number
  /** Total saves. */
  saves: number
  /** Shots against. */
  shotsAgainst: number
}

/**
 * Team Data Hub — deep-dive analytics for one club with category breakdown.
 *
 * Response to 'getTeamDataHub'. Covers Offense/Defence/PP/PK/Goaltending.
 */
export interface TeamDataHubView {
  /** The team being profiled. */
  team: TeamAnalyticsRow
  /** Special-teams raw data for this team. */
  specialTeams: {
    ppGoals: number
    ppOpportunities: number
    ppPct: number
    pkKills: number
    timesShorthanded: number
    pkPct: number
    /** League rank for PP% (1 = best). */
    ppRank: number
    /** League rank for PK% (1 = best). */
    pkRank: number
  }
  /** All players on this team with extended stats (skaters only, min 1 GP). */
  players: TeamPlayerAnalyticsRow[]
  /** Goalie rows for this team (min 1 GP). */
  goalies: GoalieAnalyticsRow[]
  /**
   * All NHL-tier team rows (with percentiles) for league-rank context.
   * Same as DataHubView.allTeams but included here so the UI can show
   * rank columns without a second request.
   */
  allTeams: TeamAnalyticsRow[]
  /** All goalies across the league (for goalie rank context). */
  allGoalies: GoalieAnalyticsRow[]
}

/* ────────────────────────── media circuit (#90) ────────────────────────── */

/** The GM's standing with one named pundit, for the Media Circuit screen. */
export interface MediaCircuitRowView {
  personaId: 'beat' | 'national' | 'homer'
  name: string
  outlet: string
  /** -100 (feud) … +100 (ally). */
  rapport: number
  standing: 'Ally' | 'Friendly' | 'Neutral' | 'Critic' | 'Feud'
  /** One-line human read on the relationship. */
  read: string
  /** Number of press exchanges with this pundit. */
  interactions: number
  /** Short verb for the most recent exchange (e.g. "came out swinging"). */
  lastExchange?: string
}

/** The GM's press relationships plus who leads for/against him. */
export interface MediaCircuitView {
  teamName: string
  rows: MediaCircuitRowView[]
  /** Strongest ally's display name, when any pundit is friendly or better. */
  allyName?: string
  /** Chief critic's display name, when any pundit is a critic or worse. */
  criticName?: string
}

/* ────────────────────────── achievements (docs/STEAM-DECK.md), additive ────────────────────────── */

export type { AchievementsViewData as AchievementsView, AchievementViewRow, AchievementCategory } from './achievements'

/** One season on a man's career table (careerRecordView.ts). */
export interface CareerRecordRowView {
  year: number
  league: string
  /** Played in the league this save manages. */
  top: boolean
  club?: string
  teamId?: string
  live?: true
  gamesPlayed: number
  goals: number
  assists: number
  points: number
  plusMinus: number
  penaltyMinutes: number
  wins: number
  losses: number
  shutouts: number
  savePct: number | null
  gaa: number | null
  /** Only for seasons the save played. */
  toiPerGame?: number
  ppPoints?: number
  shPoints?: number
  avgRating?: number
  /** Two clubs or more that season, in the order he joined them. */
  split?: Array<{ teamId: string; club: string; gamesPlayed: number; goals: number; assists: number; points: number; wins: number; shutouts: number }>
  /** Trophies and titles of that season, by the league's own names. */
  honours?: string[]
}

export interface CareerPlayoffRowView {
  year: number
  teamId: string
  club: string
  gamesPlayed: number
  goals: number
  assists: number
  points: number
  plusMinus: number
  penaltyMinutes: number
  wins: number
  losses: number
  shutouts: number
  savePct: number | null
  gameWinners: number
}

export interface CareerRecordView {
  /** The top league's name on this table. */
  league: string
  /** Newest first. */
  rows: CareerRecordRowView[]
  /** The top league only. Absent when he has never played in it. */
  totals?: { seasons: number; gamesPlayed: number; goals: number; assists: number; points: number; plusMinus: number; penaltyMinutes: number; wins: number; losses: number; shutouts: number; savePct: number | null }
  /** His clubs in the top league, in order. */
  clubs: Array<{ teamId?: string; club: string; from: number; to: number; seasons: number; gamesPlayed: number; goals: number; points: number; wins: number; shutouts: number }>
  /** Seasons inside his career that no book has (start years). */
  missing: number[]
  /** This save's playoffs, newest first; the database has none. */
  playoffs: CareerPlayoffRowView[]
  playoffTotals?: { springs: number; gamesPlayed: number; goals: number; assists: number; points: number; wins: number; shutouts: number }
}
