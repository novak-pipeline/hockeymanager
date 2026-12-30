/**
 * Message contract between the React UI thread and the sim Web Worker.
 *
 * The worker holds the live Career (the league + calendar position) so the UI
 * stays a thin view. Every message carries an `id` so the client can match a
 * response to the request that produced it. Error responses RESOLVE (callers
 * check `res.type === 'error'`).
 *
 * v2: full management surface — every screen has a `get*` request returning its
 * view model from @engine/career/views, plus mutations (lines, tactics, trades,
 * contracts, draft) and save/load via CareerSnapshot. Payloads must survive
 * structured clone.
 */
export type { ManagerView, TeamInfo, WatchedGame } from '@engine/career/career'
export type { BoardMeetingScene, MeetingAgendaItem, MeetingLine, MeetingOption, MeetingSpeaker } from '@engine/career/boardMeeting'
import type { BoardMeetingScene } from '@engine/career/boardMeeting'
import type { NationPageView } from '@engine/career/nationPage'
import type { WorldHistoryView } from '@engine/career/worldHistoryView'
import type { ManagerView, TeamInfo, WatchedGame } from '@engine/career/career'
import type { PinnedScenario } from '@engine/analysis/goldenScenarios'
export type { BroadcastContext } from '@engine/story/broadcastStorylines'
import type { BroadcastContext } from '@engine/story/broadcastStorylines'
export type { PressJob, PressConferenceState, PressTone } from '@engine/story/factSheet'
import type { PressJob, PressConferenceState, PressTone } from '@engine/story/factSheet'
/* MEDIA-BEAT (2026-09, additive): the daily beat outlet's reader view. */
export type { BeatView, BeatArticle, BeatKind, BeatSection, BeatGrade, BeatQA } from '@engine/story/beatDesk'
import type { BeatView } from '@engine/story/beatDesk'
export type {
  AgmReportView,
  AhlSquadView,
  LowerFarmView,
  LeagueTeamRow,
  LeagueTeamsView,
  AhlStandingsView,
  BoardView,
  BoxScoreView,
  MatchDayPreviewView,
  PostgameReceiptView,
  ClubInfoView,
  CalendarView,
  CareerPhase,
  CareerSnapshot,
  CompareRadarView,
  DataHubView,
  NumbersHubView,
  DataAnalystView,
  TeamDataHubView,
  TeamPlayerAnalyticsRow,
  GoalieAnalyticsRow,
  DashboardView,
  DraftView,
  FinanceView,
  HistoryView,
  InboxView,
  LeagueLeadersView,
  LeagueStatsView,
  LinesUpdate,
  LinesView,
  LockerRoomView,
  OffseasonView,
  WaiverWireRowView,
  LeagueWireView,
  GMProfileView,
  GMInterviewView,
  GMJobTerms,
  GMJobMarketView,
  GMRelationshipsView,
  GMLegacyView,
  MentorshipView,
  ClubDirectionView,
  FanbaseView,
  SponsorsView,
  OwnerRequestView,
  PersonalityReadView,
  PersonalityTraitRead,
  PlayerAnalyticsRow,
  PlayerBioView,
  PlayerHonoursView,
  PlayerProfileView,
  PlayoffBracketView,
  PracticePlanView,
  PracticeView,
  ProfileContractView,
  RadarAxes,
  RadarView,
  RivalriesView,
  ScheduleView,
  ScoreboardView,
  ScoutingView,
  ScoutProfileView,
  SquadView,
  LeadershipView,
  MediaCircuitView,
  RoleBoardView,
  CompetitionsView,
  InternationalView,
  DraftRankingsView,
  StandingsView,
  StatsView,
  TacticsView,
  TeamAnalyticsRow,
  TentpoleView,
  TradeAssessmentView,
  TradeDraftView,
  TradeInterestView,
  TradeTextThreadView,
  TradeEvaluation,
  TradeProposal,
  TradesView,
  DeadlineDayView,
  TransactionsView,
  TeamLeadersView,
  TeamPlayerStatRow,
  TeamPlayerStatsView,
} from '@engine/career/views'
export type { PlayerInteractionView, InteractionOptionView } from '@engine/career/views'
export type { InterviewView, InterviewAnswerView } from '@engine/career/views'
export type { TeamLegendsView, ClubLegend } from '@engine/career/views'
// Season Wrapped — NEW view types, added alongside (no existing shape touched).
export type {
  WrappedCard,
  WrappedListRow,
  WrappedPlayerChip,
  WrappedSection,
  WrappedStat,
  WrappedTeamChip,
  WrappedYear,
  WrappedYearbookRow,
  WrappedYearbookView,
} from '@engine/story/wrapped'
import type { WrappedYear, WrappedYearbookView } from '@engine/story/wrapped'
// The Office (docs/THE-OFFICE.md) — NEW view types, added alongside (additive).
export type { OfficeView, OfficeItemView, OfficeChallengeView } from '@engine/career/views'
import type { OfficeView } from '@engine/career/views'
// Achievements (docs/STEAM-DECK.md) — NEW view types, additive.
export type { AchievementsView, AchievementViewRow, AchievementCategory } from '@engine/career/views'
import type { AchievementsView } from '@engine/career/views'
// Card packs (docs/CARD-PACKS.md) — additive.
export type { CardBinderView, CardView, CardPackView, CardMissionView, CardSlotView, CardLineView, CardReportView } from '@engine/career/views'
import type { CardBinderView, CardPackView, CardReportView, CardView } from '@engine/career/views'
import type { TeamLegendsView } from '@engine/career/views'
export type { TeamDynamicsView, DynamicsPlayerView, DynamicsBar, DynamicsSocialGroup } from '@engine/career/views'
import type { PlayerInteractionView, TeamDynamicsView } from '@engine/career/views'
export type { FeedView, FeedAuthor } from '@engine/career/views'
import type { FeedView } from '@engine/career/views'
export type { HighlightClip } from '@engine/career/views'
import type { HighlightClip } from '@engine/career/views'
export type { DevCampView, DevCampInvitesView, CampInvitesView, TrainingCampView, TrainingCampState, OffseasonNeedsView } from '@engine/career/views'
import type { DevCampView, DevCampInvitesView, CampInvitesView, TrainingCampView, OffseasonNeedsView, DevCampChoice } from '@engine/career/views'
export type { NegotiationView, NegotiationRoundView, NegotiationOfferRead, ContractDetailView, ProspectRightsView, ContractOffer, ClauseLevel } from '@engine/career/views'
import type { NegotiationView, NegotiationOfferRead, ContractOffer } from '@engine/career/views'
// Renderer screens already import these from the protocol barrel, but they were
// never re-exported here — so those imports silently failed to resolve and the
// screens lost their view typing. Purely ADDITIVE re-exports (no existing shape
// is touched), which the frozen-contract rule allows.
export type {
  CalendarEntry,
  BoxScoreGoalieRow,
  BoxScoreSkaterRow,
  GoalLogRow,
  PenaltyLogRow,
  SeriesView,
  LeaderRowView,
  PayrollRowView,
} from '@engine/career/views'
export type { NewsItem } from '@domain'
export type { BoardSummaryView } from '@engine/league/board'

// These eleven were REFERENCED by response messages below but never imported —
// so those messages (waiver wire, league wire, GM profile/job market/relations,
// mentorship, owner requests, sponsors, fanbase, club direction, compare radar)
// were silently untyped and worker/renderer could drift apart unchecked.
import type {
  ClubDirectionView,
  CompareRadarView,
  FanbaseView,
  GMJobMarketView,
  GMProfileView,
  GMRelationshipsView,
  GMLegacyView,
  GMInterviewView,
  GMJobTerms,
  LeagueWireView,
  MentorshipView,
  OwnerRequestView,
  SponsorsView,
  WaiverWireRowView,
} from '@engine/career/views'

export type { ReactionSpec } from '@engine/league/interactions'
import type { ReactionSpec } from '@engine/league/interactions'
export type { FaHubView, FaHubRowView, RfaBoardView, RfaTargetView } from '@engine/career/views'
import type { FaHubView, RfaBoardView } from '@engine/career/views'
export type { MedicalView, MedicalRow } from '@engine/career/views'
import type { MedicalView } from '@engine/career/views'
export type { DevelopmentCenterView, DevelopmentRow } from '@engine/career/views'
import type { DevelopmentCenterView } from '@engine/career/views'
export type { SquadPlannerView, PlannerPlayer, PositionDepth, CareerStage, PosGroup } from '@engine/career/views'
import type { SquadPlannerView } from '@engine/career/views'
export type { LeagueComparisonView, LeagueComparisonCard } from '@engine/career/views'
import type { LeagueComparisonView } from '@engine/career/views'
export type { StaffMeetingSummaryView, StaffMeetingFlaggedPlayer } from '@engine/career/views'
import type { StaffMeetingSummaryView } from '@engine/career/views'
export type { StaffMeetingView, StaffMeetingProposalView, StaffMeetingOptionView } from '@engine/career/views'
import type { StaffMeetingView } from '@engine/career/views'
export type { ScoutMeetingView, ScoutBoardLineView } from '@engine/career/views'
export type { PlayerSearchQuery, PlayerSearchRow, PlayerSearchView, PlayerSearchFacets, PlayerReadBand, WatchListRow, ScoutingBriefingView } from '@engine/career/views'
export type { WatchingView, WatchingRow, WatchingGoneRow, WatchChangeView } from '@engine/career/views'
import type { WatchingView } from '@engine/career/views'
export type { ClubColors } from '@engine/career/views'
export type { NumbersFinding } from '@engine/story/numbers/types'
export type { NumbersReport } from '@engine/story/numbers/reports'
export type { PlayerListsView, ListRow, ListAct, ListQuery, ListSummaryView, ListMoveView, ListOfferView, ListSuggestionView, ListRecordView, ListAttrRead } from '@engine/career/views'
export type { ListPurpose, ListTier } from '@domain/scouting'
import type { PlayerListsView, ListRow, ListAct, ListQuery } from '@engine/career/views'
import type { ListPurpose } from '@domain/scouting'
import type { ScoutMeetingView } from '@engine/career/views'
export type { PreDraftMeetingView, PreDraftBoardRowView } from '@engine/career/views'
import type { PreDraftMeetingView } from '@engine/career/views'
export type { CoachMarketView, CoachMarketCandidateView, RetireeMarketView, RetireeMarketRow, RetireeRoleId, HallView } from '@engine/career/views'
import type { CoachMarketView, RetireeMarketView, RetireeRoleId } from '@engine/career/views'
export type { PlayoffOddsView, PlayoffOddsRow } from '@engine/career/views'
import type { PlayoffOddsView } from '@engine/career/views'
export type { LeagueStatTableView, LeagueSkaterStatRow, LeagueGoalieStatRow } from '@engine/career/views'
export type { PlayoffStatsView, PlayoffSkaterRow, PlayoffGoalieRow } from '@engine/career/views'
import type { LeagueStatTableView } from '@engine/career/views'
export type { AgendaItem, AgendaTopic, AgendaTopicOption, DiscussionResult } from '@engine/career/views'
import type { AgendaItem, DiscussionResult } from '@engine/career/views'
export { RADAR_AXES } from '@engine/career/views'
import type {
  AgmReportView,
  AhlSquadView,
  LowerFarmView,
  AhlStandingsView,
  BoardView,
  BoxScoreView,
  MatchDayPreviewView,
  PostgameReceiptView,
  ClubInfoView,
  CalendarView,
  CareerSnapshot,
  NumbersHubView,
  DataHubView,
  DataAnalystView,
  TeamDataHubView,
  DashboardView,
  DraftView,
  FinanceView,
  HistoryView,
  InboxView,
  LeagueLeadersView,
  LeagueStatsView,
  LinesUpdate,
  LinesView,
  LockerRoomView,
  OffseasonView,
  PlayerProfileView,
  PlayoffBracketView,
  PlayoffStatsView,
  PracticeView,
  LeagueTeamsView,
  RivalriesView,
  ScheduleView,
  ScoreboardView,
  ScoutingView,
  ScoutProfileView,
  SquadView,
  LeadershipView,
  MediaCircuitView,
  RoleBoardView,
  CompetitionsView,
  InternationalView,
  DraftRankingsView,
  StandingsView,
  StatsView,
  TacticsView,
  TentpoleView,
  TradeAssessmentView,
  TradeDraftView,
  TradeInterestView,
  TradeTextThreadView,
  TradeEvaluation,
  TradeProposal,
  TradesView,
  DeadlineDayView,
  TransactionsView,
  TeamPlayerStatsView,
} from '@engine/career/views'
export type { ShoppedPlayerView, DeadlineFeedItemView } from '@engine/career/views'
import type { TeamTactics } from '@domain'
import type { ScoutTarget, ScoutFocus } from '@domain/scouting'
import type { PlayerSearchQuery, PlayerSearchView } from '@engine/career/views'
import type { TeamPracticeState, PracticeFocus } from '@engine/league/practice'
export type { TeamPracticeState, PracticeFocus } from '@engine/league/practice'
export type { ArchetypeInfo, LineSynergyView, CoachSuggestionView, StyleFitView, StaffView, StaffRowView } from '@engine/career/views'

/** A request without its correlation id; the client stamps the id on send. */
export type WorkerRequestBody =
  /* ── session ── */
  | { type: 'ping' }
  | { type: 'version' }
  /** The prose language for text written from now on (inbox, news, reports); app setting, never saved. Additive. */
  | { type: 'setLanguage'; lang: string }
  | { type: 'newLeague'; seed: number; teamCount?: number }
  /** Load a real-roster mod database (parsed JSON from the mod bridge). */
  | { type: 'newLeagueFromMod'; mod: unknown; seed: number }
  | { type: 'startCareer'; teamId: string; startAt?: 'seasonStart' | 'offseason'
      /** Career setting: the board may fire the GM (default true). Additive. */
      boardCanFire?: boolean
      /** Ironman: the id of the career's one save file. Absent = a normal career. Additive. */
      ironmanId?: string
      /** First-season mentor (docs/MENTOR.md): the GM's choice at signing. Absent = off. */
      mentor?: boolean
      /** Custom league rules chosen for this career (src/data/careerRules.ts). Absent = the real ones. Additive. */
      rules?: import('@data/careerRules').CareerRules
      /** Take the clubs as the finished fantasy draft left them (fantasyStart first). Additive. */
      fantasy?: boolean
      /** Start as the brand new club whose finished expansion draft is on the table (expansionStart first). Additive. */
      expansion?: boolean }
  /** The clubs of the league just built, as these rules leave them (who starts in which division). Additive. */
  | { type: 'previewRules'; rules: import('@data/careerRules').CareerRules }
  /** Open a fantasy draft on the league just built: every man in one pool, the GM's club as named. Additive. */
  | { type: 'fantasyStart'; teamId: string; settings: import('@engine/league/fantasyDraft').FantasySettings; rules?: import('@data/careerRules').CareerRules
      /** Take up a draft that was left. Additive. */
      resume?: import('@engine/league/fantasyDraft').FantasyResume }
  | { type: 'fantasyAct'; act: import('@engine/league/fantasyDraft').FantasyAct }
  /** Put a brand new club into the league just built and open its expansion draft. Additive. */
  | { type: 'expansionStart'; club: import('@engine/league/expansion').ExpansionClubSpec; rules?: import('@data/careerRules').CareerRules
      /** What was done in a draft that was left; refused when the board isn't the same. */
      resume?: import('@engine/league/expansion').ExpansionResume }
  | { type: 'expansionAct'; act: import('@engine/league/expansion').ExpansionAct }
  /** The game's own league of a seed as a mod database, for the roster editor. Touches no pending league or career. Additive. */
  | { type: 'leagueDatabase'; seed: number }
  /** The open career's own league rules, or null when it plays the real ones. Additive. */
  | { type: 'careerRules' }
  /* ── calendar ── */
  | { type: 'advance'; days?: number }
  /** One day of a watched run of days, and whether it should end there (engine/career/simStops.ts). Additive. */
  | { type: 'simDay'; stops: import('@engine/career/simStops').SimStops; first?: boolean; toGame?: boolean }
  /** Advance through match days until the user's next fixture has been played. */
  | { type: 'advanceToNextGame' }
  /** The GM's own choice once his club is out of the playoffs: skip to the end
   *  of the round, to the Cup (the lottery is next), or to the entry draft. */
  | { type: 'skipPlayoffs'; to: 'round' | 'cup' | 'draft' }
  /** Free agency: play the market days to July 8 in one press (stops early for anything his to answer). */
  | { type: 'skipFreeAgency' }
  /** Smart continue: next meaningful stop (game day, playoff game, offseason stage). */
  | { type: 'continue' }
  /** Play the user's next fixture with the full engine and return its stream. */
  | { type: 'watch' }
  /**
   * DEV ONLY (viewer-truth runner, W1): sim one pinned exhibition on the
   * chosen engine WITHOUT applying it, and return it as a watched game; and
   * search pinned seeds for the ten golden scenarios. The renderer only sends
   * these when the main process enabled the dev probe (never when packaged).
   */
  | { type: 'devWatchFixture'; homeId: string; awayId: string; seed: number; engine: 'classic' | 'agent'; priorSeed?: number }
  | { type: 'devFindScenarios'; engine: 'classic' | 'agent'; seeds: number[]; opponents?: string[] }
  /* ── screens ── */
  | { type: 'getDashboard' }
  | { type: 'getSquad' }
  | { type: 'getPlayer'; playerId: string }
  | { type: 'getTactics' }
  | { type: 'getCalendar' }
  | { type: 'getSchedule' }
  | { type: 'getStandings' }
  | { type: 'getCompetitions' }
  | { type: 'getInternational' }
  /** World Renewal (additive): world champions/awards + international tournaments. */
  | { type: 'getWorldHistory' }
  /** One country's national-team page (additive). */
  | { type: 'getNation'; nation: string }
  /** Watch one game of the tournament being played (additive). Answers 'watch'. */
  | { type: 'watchIntlGame'; fixtureId: number }
  /** Quick-sim the tournament's next day (additive). Answers 'worldHistory'. */
  | { type: 'simIntlDay' }
  | { type: 'getDraftRankings' }
  | { type: 'getDataAnalyst' }
  | { type: 'hireDataAnalyst'; candidateId: string }
  | { type: 'getStats' }
  | { type: 'getTrades' }
  | { type: 'getDraft' }
  | { type: 'getFinances' }
  /** #173: set the club's ticket-pricing lever. */
  | { type: 'setTicketPricing'; tier: 'value' | 'standard' | 'premium' }
  | { type: 'getInbox' }
  | { type: 'getTeamLegends'; teamId: string }
  /* ── Season Wrapped (additive; docs/SEASON-WRAPPED.md) ── */
  /** One year's card sequence; omit `year` for the one pending as an event. */
  | { type: 'getWrapped'; year?: number }
  | { type: 'getYearbook' }
  /** The GM watched or skipped the pending sequence. */
  | { type: 'markWrappedSeen'; year: number }
  /** The night the Cup was won or lost, if it has not been watched (additive; render3d/cup). */
  | { type: 'getCupNight' }
  | { type: 'markCupNightSeen' }
  /* ── The Office (additive; docs/THE-OFFICE.md) ── */
  /** The GM's office: collectibles, slots, challenges, the room's state. */
  | { type: 'getOffice' }
  /** The GM looked at new arrivals (omit ids = all of them). Returns the office. */
  | { type: 'markOfficeSeen'; itemIds?: string[] }
  /* ── Achievements (additive; docs/STEAM-DECK.md) ── */
  /** Every achievement, locked or not, and the ones not yet announced. */
  | { type: 'getAchievements' }
  /** The renderer announced these (omit ids = all). Returns the list. */
  | { type: 'markAchievementsSeen'; ids?: string[] }
  /* ── Card packs (additive; docs/CARD-PACKS.md) ── */
  /** The binder: sealed packs, every card, missions. */
  | { type: 'getCards' }
  /** Break a seal. The five cards were printed when the pack was earned. */
  | { type: 'openCardPack'; packId: string }
  /** This career's cards as the All Careers binder files them. */
  | { type: 'getCardReport' }
  /** The GM looked at new cards (omit ids = all of them). */
  | { type: 'markCardsSeen'; cardIds?: string[] }
  /** Chase one collection (null = let the printer pick). Answers with 'cards'. */
  | { type: 'swapCardGoal'; slot: number }
  | { type: 'chaseCardSet'; setId: string | null }
  /** The showcase page, in order. Answers with 'cards'. */
  | { type: 'setCardShowcase'; cardIds: string[] }
  | { type: 'getTeamDynamics'; teamId: string }
  | { type: 'getDevCamp' }
  | { type: 'getDevCampInvites' }
  | { type: 'toggleDevCampInvite'; playerId: string }
  | { type: 'getCampInvites' }
  | { type: 'toggleCampInvite'; playerId: string }
  | { type: 'submitDevCamp'; standoutId?: string }
  | { type: 'skipDevCamp' }
  /** Dev camp 2.0 (additive): make (or, with null, undo) a call on one
   *  prospect — sign his ELC, send him back, assign him to the AHL, sign or
   *  release a tryout. Returns the camp. */
  | { type: 'setDevCampChoice'; playerId: string; choice: DevCampChoice | null }
  /** Dev camp 2.0 (additive): set or clear one prospect's summer development
   *  programme (max three). Returns the camp. */
  | { type: 'setDevCampFocus'; playerId: string; focus: string | null }
  | { type: 'getTrainingCamp' }
  | { type: 'submitTrainingCamp'; placements: Array<{ playerId: string; place: 'nhl' | 'ahl' }> }
  /** Camp Battles (additive): give up to two battle contenders the look (top
   *  six / the start in goal) in the next camp games. Returns the camp. */
  | { type: 'setCampLook'; playerIds: string[] }
  /** Camp Battles (additive): let the coach run the rest of camp — the
   *  remaining games are played and his calls applied. Returns the cut notes. */
  | { type: 'delegateTrainingCamp' }
  /** Offseason 3.0 (additive): next season's needs, each with real answers. */
  | { type: 'getOffseasonNeeds' }
  | { type: 'getFeed' }
  | { type: 'toggleFollowAuthor'; authorId: string }
  /** Save or unsave a Feed post (bookmark). Answers with the feed. Additive. */
  | { type: 'toggleSaveFeedPost'; postId: string }
  | { type: 'getNegotiation'; playerId: string }
  | { type: 'startNegotiation'; playerId: string }
  | { type: 'submitNegotiationOffer'; playerId: string; offer: ContractOffer }
  /** E1: tell his camp what role he'll have here — priced at the table. */
  | { type: 'setNegotiationRole'; playerId: string; pitch: 'star' | 'topSix' | 'middleSix' | 'specialist' | 'depth' | 'none' | 'path' }
  /** Tell his camp the club will add a real player (a checked promise once he signs). */
  | { type: 'setNegotiationHelp'; playerId: string; on: boolean }
  /** Ask one of your own men where he stands on a new deal. */
  | { type: 'askStance'; playerId: string }
  /** The live read on an offer that hasn't been tabled. */
  | { type: 'readNegotiationOffer'; playerId: string; offer: ContractOffer }
  /** "Let the AGM handle it": he closes at the camp's current number. */
  | { type: 'delegateNegotiation'; playerId: string }
  /** The AGM route for one prospect. left=false is the deliberate call that has the AGM close him; left=true (the default) keeps him on the GM's desk. */
  | { type: 'setProspectLeftUnsigned'; playerId: string; left: boolean }
  | { type: 'getFaHub' }
  | { type: 'toggleFaShortlist'; playerId: string }
  | { type: 'askFaAgent'; playerId: string }
  | { type: 'submitFaOffer'; playerId: string; salary: number; years: number }
  | { type: 'withdrawFaOffer'; playerId: string }
  | { type: 'getRfaBoard' }
  | { type: 'submitOfferSheet'; playerId: string; salary: number; years: number }
  /** #188: GM sets a player's squad status / trade posture (null clears). */
  | { type: 'setSquadStatus'; playerId: string; status: import('@domain/player').SquadStatus | null }
  | { type: 'setTradeStatus'; playerId: string; status: import('@domain/player').TradeStatus | null }
  /** docs/ROLES.md: set a skater's on-ice role (null = his natural role) and/or duty (null = support). Omitted = unchanged. */
  | { type: 'setLineRole'; playerId: string; role?: import('@domain').SkaterRole | null; duty?: import('@domain').Duty | null }
  /** #188 roles tab: bulk role board + auto-assign. */
  | { type: 'getRoleBoard' }
  /** Work queue L: every prospect in the system, a rules-checked move, and the next-season lineup board. Additive. */
  | { type: 'getProspectSystem' }
  | { type: 'moveProspect'; playerId: string; to: 'nhl' | 'ahl' }
  /** Tell a prospect which club you would pick for next season; null takes it back. */
  | { type: 'adviseProspect'; playerId: string; teamId: string | null }
  /** Ring a prospect who is deciding where to play: opens the call on the phone. Once a summer each. */
  | { type: 'callProspect'; playerId: string }
  | { type: 'getRosterPlan' }
  | { type: 'setRosterPlan'; change: import('@engine/career/prospectSystem').RosterPlanChange }
  | { type: 'autoAssignSquadRoles'; overwrite?: boolean }
  /** Roles gate (T): set this season's roles; `fillUnset` lets the staff fill the empty ones first. Additive. */
  | { type: 'confirmSquadRoles'; fillUnset?: boolean }
  /** #171 load management: toggle a healthy player's rest directive. */
  | { type: 'restPlayer'; playerId: string }
  | { type: 'placeOnLtir'; playerId: string }
  | { type: 'activateFromLtir'; playerId: string }
  /** #189: captains + jersey numbers for the user's club. */
  | { type: 'getLeadership' }
  | { type: 'getMediaCircuit' }
  | { type: 'setCaptain'; playerId: string | null }
  | { type: 'nameCaptainByCoach' }
  | { type: 'toggleAlternate'; playerId: string }
  | { type: 'setJerseyNumber'; playerId: string; number: number | null }
  /** #186: no-trade-clause waive negotiation. */
  | { type: 'askAgentWaiveNtc'; playerId: string }
  | { type: 'askPlayerTradeList'; playerId: string }
  /** Additive (2026-12-20): ask the club holding a no-trade player to take it
   *  to his agent (would he waive to come to us?). Answers with ntcNegotiation. */
  | { type: 'askClubApproachNtc'; playerId: string }
  | { type: 'getMedical' }
  | { type: 'getDevelopment' }
  | { type: 'getSquadPlanner' }
  | { type: 'getLeagueComparison' }
  | { type: 'getPlayoffOdds' }
  | { type: 'getStaffMeetingSummary' }
  | { type: 'getStaffMeeting' }
  | { type: 'submitStaffMeeting'; choices: Record<string, string> }
  | { type: 'delegateStaffMeeting' }
  /** Answer one question in the room (done on the spot), or push one man for what else he has. Both reply with the meeting. Additive. */
  | { type: 'answerStaffQuestion'; proposalId: string; optionId: string }
  | { type: 'pressStaff'; proposalId: string; speakerId: string }
  /** PHASE 0: staff-meeting Responsibilities (weekly / on demand / delegate). */
  | { type: 'setStaffMeetingMode'; mode: 'weekly' | 'onDemand' | 'delegate' }
  /** THE WEEK: set this week's practice load (null = back to the staff's call). Additive. */
  | { type: 'setWeekLoad'; load: 'push' | 'standard' | 'light' | null }
  | { type: 'getScoutMeeting' }
  | { type: 'submitScoutMeeting'; choices: Record<string, string> }
  | { type: 'delegateScoutMeeting' }
  | { type: 'getPreDraftMeeting' }
  | { type: 'submitPreDraftMeeting'; choices: Record<string, string> }
  | { type: 'delegatePreDraftMeeting' }
  | { type: 'getCoachMarket' }
  | { type: 'fireCoach' }
  | { type: 'hireCoach'; coachId: string }
  /** Staff deals (docs/STAFF-CONTRACTS.md). Every action answers with the refreshed screen. Additive. */
  | { type: 'getStaffDeals' }
  | { type: 'offerStaffDeal'; staffId: string; salary: number; years: number }
  | { type: 'letStaffGo'; staffId: string }
  | { type: 'hireStaff'; role: import('@engine/career/views').StaffDealRole; candidateId: string; replacesId?: string }
  | { type: 'agmStaffDeals'; staffId?: string }
  | { type: 'setStaffDealsMode'; mode: 'gm' | 'agm' }
  /** The Delegation tab (additive). Its switches use the setters the other screens use. */
  | { type: 'getDelegation' }
  | { type: 'closeStaffDesk'; role: import('@engine/career/views').StaffDealRole }
  /** The staff Job Market (queue 11b): one list, offers answered with the refreshed list. Additive. */
  | { type: 'getStaffMarket' }
  | { type: 'offerStaffJob'; candidateId: string; salary: number; years: number; replacesId?: string }
  /** A star next to a man on the market, on or off. Answered with the refreshed list. Additive. */
  | { type: 'starStaffMan'; candidateId: string }
  | { type: 'getRetireeMarket' }
  | { type: 'hireRetiree'; playerId: string; role: RetireeRoleId }
  /** The club adviser: a job for him, another season, or the end of it. Answered with coachHireResult. */
  | { type: 'adviserJob'; kind: 'kid' | 'talk' | 'word'; playerId: string }
  | { type: 'adviserStay' }
  | { type: 'adviserLetGo' }
  /** Ring a retired man who played for you: opens the call on the phone. */
  | { type: 'callOldPlayer'; playerId: string }
  | { type: 'getLeagueStatTable'; teamId?: string }
  | { type: 'getAgenda' }
  | { type: 'markForMeeting'; playerId: string; topic: string }
  | { type: 'discussAgendaItem'; itemId: string }
  | { type: 'getPlayoffs' }
  /** The bracket as today's standings would seed it (answers 'playoffs'; null once the real one exists). */
  | { type: 'getProjectedPlayoffs' }
  /** Playoff statistics: this spring, or an archived one by year. */
  | { type: 'getPlayoffStats'; year?: number }
  | { type: 'getOffseason' }
  /** The draft lottery as drawn, for its event screen (null before the draw). */
  | { type: 'getDraftLottery' }
  /** The lottery show has been watched or skipped: its result goes out (mail, order, pick slots). Answers 'draftLottery'. */
  | { type: 'revealLottery' }
  /** The scouting combine, for its event screen (null before it is held). */
  | { type: 'getCombine' }
  /** Sit down with a prospect at the combine (rationed). */
  | { type: 'combineInterview'; playerId: string }
  /** Box score of the most recently played user game, if any. */
  | { type: 'getLastBoxScore' }
  /** B6.1: the compact match-day frame when the next day to sim has a user game. */
  | { type: 'getMatchDayPreview' }
  /** B6.2: postgame receipts for the latest user game (score, stars, turning point). */
  | { type: 'getPostgameReceipt' }
  /** Broadcast package (additive): the watched game's pregame context —
   *  lineups, season lines and earned storylines, built before the sim ran. */
  | { type: 'getBroadcastContext' }
  /* ── mutations ── */
  | { type: 'setLines'; lines: LinesUpdate }
  | { type: 'setTactics'; tactics: TeamTactics }
  | { type: 'saveLineSetup'; name: string }
  | { type: 'applyLineSetup'; name: string }
  | { type: 'deleteLineSetup'; name: string }
  | { type: 'setLineManagementMode'; mode: 'coach' | 'fillGaps' }
  /** Additive: which engine plays the user's games (app preference; applied to every career the worker holds). */
  | { type: 'setMatchEngine'; engine: 'classic' | 'agent' }
  | { type: 'markNewsRead'; ids: string[] }
  /** QoL: file a mail away for N days; it returns unread at the top. */
  | { type: 'remindNews'; id: string; days: number }
  | { type: 'respondToInteraction'; interactionId: string; optionId: string }
  /** You ask one of your men in (Dynamics); answers with `conversation`. Additive. */
  | { type: 'haveWord'; playerId: string }
  | { type: 'requestInterview'; playerId: string }
  | { type: 'requestCoachReport'; playerId: string }
  | { type: 'suggestToCoach'; direction: string }
  | { type: 'proposeTrade'; proposal: TradeProposal }
  | { type: 'assessTrade'; proposal: TradeProposal }
  | { type: 'evaluateTradeDraft'; proposal: TradeProposal }
  | { type: 'gaugeTradeInterest'; proposal: TradeProposal }
  | { type: 'shopPlayer'; playerId: string }
  /** Ask a rival GM about one of his men; he texts back. Additive (2026-12). */
  | { type: 'askAboutPlayer'; playerId: string }
  /** The assistant GM shops one of the GM's men round the league. Additive. */
  | { type: 'shopAround'; playerId: string }
  | { type: 'getTradeTexts'; teamId: string }
  // The phone (docs/PHONE.md): threads, one conversation, the phone book, and what you do on it.
  | { type: 'getPhone' }
  | { type: 'getPhoneThread'; threadId: string }
  | { type: 'getPhoneBook' }
  | { type: 'phoneAnswer'; talkId: string; optionId: string }
  | { type: 'phoneStart'; threadId: string; story: string }
  | { type: 'phoneCall'; talkId: string; act: 'take' | 'letGo' }
  | { type: 'phoneRead'; threadId: string }
  | { type: 'setPhoneRules'; reach: 'all' | 'work' | 'urgent'; agmTakesCalls: boolean }
  /** Tidy the phone: pin, put away, bring back, all read. Additive (2026-12). */
  | { type: 'phoneRemind'; threadId: string; days: number }
  | { type: 'phoneKeep'; act: 'pin' | 'unpin' | 'archive' | 'restore' | 'readAll' | 'archiveOld'; threadId?: string }
  /** The standing lineup rules you gave your coach, and a new one or one less. Additive (2026-12). */
  | { type: 'getLineupRules' }
  | { type: 'phoneRule'; ask: import('@engine/league/lineupRules').LineupRuleAsk }
  | { type: 'phoneRuleOff'; ruleId: string }
  /** Why your coach's lines look the way they do: what he changed and the reason, on the board or in his thread. Additive (2026-12). */
  | { type: 'getCoachWhy' }
  | { type: 'phoneWhy'; playerId?: string }
  | { type: 'coachTry'; playerId: string; once: boolean }
  | { type: 'undoCoachLines' }
  | { type: 'acceptTrade'; offerId: string }
  | { type: 'rejectTrade'; offerId: string }
  /** Playtest A6: the one-click escape from the trade-offer gate — the AGM
   *  works the phones and passes on every standing offer. */
  | { type: 'declineAllTradeOffers' }
  | { type: 'resignPlayer'; playerId: string; salary: number; years: number }
  | { type: 'releasePlayer'; playerId: string }
  | { type: 'signFreeAgent'; playerId: string; salary: number; years: number }
  /** Match a rival offer sheet on one of your RFAs (re-sign at the offered terms). */
  | { type: 'matchOfferSheet'; playerId: string }
  /** Let an offer-sheeted RFA walk and take the draft-pick compensation. */
  | { type: 'declineOfferSheet'; playerId: string }
  /** Playtest §B1: table an offer to one of your own expiring players. It is
   *  answered over DAYS, not on the spot — the response arrives by inbox. */
  | { type: 'submitResignOffer'; playerId: string; salary: number; years: number }
  /** §B1: sign the terms his camp countered with, as written. */
  | { type: 'acceptResignCounter'; playerId: string }
  /** §B2: tender / walk away from an expiring RFA's qualifying offer. */
  | { type: 'tenderQualifyingOffer'; playerId: string }
  | { type: 'declineQualifyingOffer'; playerId: string }
  | { type: 'dismissFarmDepth' }
  /** Read the live in-season waiver wire (AI castoffs claimable by the user). */
  | { type: 'getWaiverWire' }
  /** Read the leaguewide ticker feed (recent transactions + notable streaks). */
  | { type: 'getLeagueWire' }
  /** Read the user's GM profile (identity, reputation, career record). */
  | { type: 'getGMProfile' }
  /** Read open GM vacancies (populated when the user is fired). */
  | { type: 'getGMJobMarket' }
  /** Read the user GM's standing with rival clubs. */
  | { type: 'getGMRelationships' }
  | { type: 'getGMLegacy' }
  /** Read veteran/rookie mentorships + eligible players. */
  | { type: 'getMentorships' }
  /** Pair a veteran mentor with a young mentee. */
  | { type: 'assignMentor'; menteeId: string; mentorId: string }
  /** Dissolve a mentorship. */
  | { type: 'clearMentor'; menteeId: string }
  /** First-season mentor switch (Settings). Returns the dashboard. */
  | { type: 'setMentorEnabled'; on: boolean }
  /** "Got it" on a mentor note. Returns the dashboard. */
  | { type: 'dismissMentorTip'; tipId: string }
  /** Every off-ice storyline this season and last (docs/STORYLINES.md). */
  | { type: 'getStorylines' }
  /** Read the GM's competitive stance + whether a rebuild can be sanctioned. */
  | { type: 'getClubDirection' }
  /** Set the GM's competitive stance (compete / retool / rebuild). */
  | { type: 'setClubDirection'; direction: 'compete' | 'retool' | 'rebuild' }
  /** Read fan engagement + its effect on the owner budget. */
  | { type: 'getFanbase' }
  /** Read the club's sponsorship deals + revenue. */
  | { type: 'getSponsors' }
  /** Accept a GM vacancy and move clubs. */
  | { type: 'acceptGMJob'; teamId: string; /** Consequences phase 2: the interview answers and the contract ask. Additive. */ terms?: GMJobTerms }
  /** The owner's interview for a GM seat (an approach, or a vacancy while between jobs). */
  | { type: 'getGMInterview'; teamId: string }
  /** Sit the interview: the answers go in, the owner decides (one per club per summer). Responds 'gmInterview'. */
  | { type: 'interviewGMJob'; teamId: string; answers: Record<string, string> }
  /** Resign as GM (offseason only); forfeits the rest of the contract. */
  | { type: 'resignGM' }
  /** The GM answers the board's contract offer (GMProfileView.extension). 'rollover' = one more year on the old money. */
  | { type: 'answerGMExtension'; action: 'sign' | 'ask' | 'decline' | 'rollover'; ask?: NonNullable<GMJobTerms['ask']> }
  /** Retire as a general manager (offseason): the farewell, the Hall's verdict, the career ends. */
  | { type: 'retireGM' }
  | { type: 'setWjRelease'; playerId: string; decision: 'loan' | 'keep' }
  /** Career setting: may the board dismiss the GM? */
  | { type: 'setBoardCanFire'; on: boolean }
  /** Leave Ironman for good. Additive. */
  | { type: 'leaveIronman' }
  /** Read the pending owner directive, if any. */
  | { type: 'getOwnerRequest' }
  /** Respond to the pending owner directive. */
  | { type: 'respondOwnerRequest'; accept: boolean }
  /** Claim a player off the in-season waiver wire onto the user's roster. */
  | { type: 'claimWaiver'; playerId: string }
  /** User makes their selection while on the clock. */
  | { type: 'draftPlayer'; playerId: string }
  /** Sim exactly one AI pick (pick-by-pick stepping). */
  | { type: 'simNextPick' }
  /** Sim AI picks until the user is on the clock or the draft ends. */
  | { type: 'advanceDraft' }
  /** Sim the ENTIRE remaining draft, auto-picking best-available for the user. */
  | { type: 'autoDraft' }
  /** Move the offseason to its next stage (awards → draft → resign → FA → preseason). */
  | { type: 'advanceOffseason' }
  /* ── persistence ── */
  | { type: 'exportSave'; saveName: string }
  | { type: 'importSave'; snapshot: CareerSnapshot }
  /* ── scouting ── */
  | { type: 'getScouting' }
  | { type: 'getScoutProfile'; scoutId: string }
  | { type: 'assignScout'; scoutId: string; target: ScoutTarget; focus?: ScoutFocus; positionFilter?: 'any' | 'F' | 'D' | 'G'; minPotentialStars?: number }
  | { type: 'autoAssignScouts' }
  | { type: 'hireScout'; candidateId: string }
  | { type: 'fireScout'; scoutId: string }
  /** Send a scout to a tournament / cancel a booked trip (scoutTrips.ts). Additive. */
  | { type: 'bookScoutTrip'; scoutId: string; event: 'worldJuniors' | 'u18Worlds' | 'u18Summer' | 'combine' | 'playoffs'; competitionId?: string }
  | { type: 'cancelScoutTrip'; scoutId: string }
  /** Lean on one scout's eye for the staff board (null = the whole room). Additive. */
  | { type: 'setBoardLean'; scoutId: string | null }
  /** Put the GM's own name beside a draft kid, or take it off. */
  | { type: 'backProspect'; playerId: string; on: boolean }
  /** The GM goes to a draft kid's next game himself, or calls it off. Additive. */
  | { type: 'goSeeProspect'; playerId: string; on: boolean }
  /** Scouting Centre triage (FM-style): track / un-track / pass / re-scout a find. */
  | { type: 'shortlistProspect'; playerId: string }
  | { type: 'unshortlistProspect'; playerId: string }
  | { type: 'dismissProspect'; playerId: string }
  | { type: 'rescoutProspect'; playerId: string }
  /** The GM's own watch list (C1) — pin / un-pin / annotate. */
  | { type: 'toggleWatchPlayer'; playerId: string }
  | { type: 'setWatchNote'; playerId: string; note: string }
  /** Watching: the uncapped stash-and-check list (docs/LISTS-DESIGN.md). */
  | { type: 'getWatching' }
  | { type: 'toggleWatching'; playerId: string }
  | { type: 'removeWatching'; playerIds: string[] }
  /** Mark names seen (all when playerIds is absent). */
  | { type: 'markWatchingSeen'; playerIds?: string[] }
  /** Bring a folded name back to the live list. */
  | { type: 'restoreWatching'; playerId: string }
  /** The weekly inbox line about the list (off by default). */
  | { type: 'setWatchingMail'; on: boolean }
  /** The GM's lists (docs/LISTS-DESIGN.md): the rail with the open list, one door for every change
   *  (answered with the lists again when `view` is given), the "Add to list" menu, and compare. Additive. */
  | { type: 'getPlayerLists'; query: ListQuery }
  | { type: 'listAct'; act: ListAct; view?: ListQuery }
  | { type: 'getListMenu'; playerId: string }
  | { type: 'getListCompare'; playerIds: string[] }
  /** Whole-database player search (C3) — the Players tab is a tool, not a list. */
  | { type: 'searchPlayers'; query: PlayerSearchQuery }
  /** Playtest #10: release the scout-digest hold (GM interacted or delegated). */
  | { type: 'resolveScoutDigest' }
  /** Global search for the command palette (players + teams by name). */
  | { type: 'searchAll'; query: string }
  /** [id, name] index of every player, for linkifying names in prose. */
  | { type: 'getNameIndex' }
  /** Buy out a contract during the offseason window (M2). */
  | { type: 'buyoutPlayer'; playerId: string }
  /** Arbitration ultimatum: accept the award or walk away (M2). */
  | { type: 'acceptArbitration'; playerId: string }
  | { type: 'walkArbitration'; playerId: string }
  /** Offseason 3.0 (additive): settle an arbitration case at the door, before
   *  the hearing, at the midpoint of the filings. */
  | { type: 'settleArbitration'; playerId: string; years: 1 | 2 }
  | { type: 'electArbitration'; playerId: string; years: 1 | 2 }
  /** Box score of a specific played user game (calendar/schedule click-through). */
  | { type: 'getBoxScoreFor'; gameId: string }
  /** Highlights in the Feed (additive): a moment's clip, real tape or re-created from the game sheet. */
  | { type: 'getHighlightClip'; momentId: string }
  /* ── season rhythm: meetings (M1) ── */
  /** The pending preseason board-meeting scene (null once attended). */
  | { type: 'getBoardMeeting' }
  /** Attend the meeting with your chosen answers per agenda item. */
  | { type: 'submitBoardMeeting'; choices: Record<string, string> }
  /** The deadline war-room briefing (only while the deadline hold is active). */
  | { type: 'getWarRoom' }
  /** The deadline-day hub — offers, block, live wire (only during the hold). */
  | { type: 'getDeadlineDay' }
  /** Move the deadline clock: one block, the buzzer, or a clock minute. */
  | { type: 'deadlineAdvance'; to: 'block' | 'buzzer' | number; /** Leave the rest of the day to the assistant GM. */ delegate?: boolean }
  /** Answer a question in the deadline room. */
  | { type: 'deadlineAnswer'; questionId: string; choice: import('@engine/career/deadlineRoom').RoomChoice }
  /** Flag a man on the board so he cannot go without a warning. */
  | { type: 'deadlineWatch'; playerId: string; on: boolean }
  /** The staged End-of-Season Review scene (M4), or null. */
  | { type: 'getSeasonReview' }
  /** Answer for the season (single 'answer' agenda choice). */
  | { type: 'submitSeasonReview'; choice: string }
  /* ── story layer ── */
  /** All-time record boards, season archive, awards, legends/Hall of Fame. */
  | { type: 'getHistory' }
  /** The user club's locker room: captaincy, influence, relationships, familiarity. */
  | { type: 'getLockerRoom' }
  /** Season tentpoles: trade rumors, deadline recap, lottery, combine, tournament. */
  | { type: 'getTentpoles' }
  /* ── press corps ── */
  /** Poll for the pending press writing job, if any. */
  | { type: 'getPressJob' }
  /** Submit a finished article (LLM or wire report) to the career inbox. */
  | { type: 'submitPressArticle'; jobId: string; headline: string; body: string; byline: string; model: string }
  /** Discard the pending job (feature toggled off or skip). */
  | { type: 'skipPressJob'; jobId: string }
  /** Poll for a pending press-conference question, if any. */
  | { type: 'getPresser' }
  /** Submit the user's press-conference answer. `optionId` (additive,
   *  MEDIA-BEAT) picks one of the presser's authored answers; 'delegate'
   *  sends the PR director instead (no quote, no effect). */
  | { type: 'answerPresser'; answer: string; tone: PressTone; optionId?: string }
  /** MEDIA-BEAT (additive): a club's beat outlet — the user's persisted archive,
   *  or lighter on-demand coverage of any other NHL club. */
  | { type: 'getBeat'; teamId?: string }
  /* ── EHM plumbing modules (Wave 3) ── */
  /** AGM depth chart and category bests (EHM Team > Report tab). */
  | { type: 'getReport' }
  /** Practice state + auto-suggestion. */
  | { type: 'getPractice' }
  /** Overwrite the team practice state. */
  | { type: 'setPractice'; state: TeamPracticeState }
  /** Toggle a player's healthy-scratch status. */
  | { type: 'toggleScratch'; playerId: string }
  /** Set (or clear) a per-player individual focus override (null = revert to team focus). */
  | { type: 'setPlayerFocusDrill'; playerId: string; focus: PracticeFocus | null }
  /** Auto-assign each roster player a focus targeting his weakest area. */
  | { type: 'recommendPlayerFocuses' }
  /** League-wide top-N leaderboards for the League hub. */
  | { type: 'getLeagueLeaders'; topN?: number }
  /** Team leaders panel (goals/assists/points/+-/AvR/GAA/SV%). */
  | { type: 'getTeamLeaders' }
  /**
   * Apply the coach's style suggestion: merge Partial<TeamTactics> onto the
   * user team's current tactics (additive — only supplied fields are changed).
   */
  | { type: 'applyCoachSuggestion'; suggestedTactics: Partial<TeamTactics> }
  /**
   * Ask the head coach to build the full lineup (who dresses, who sits,
   * line ordering). Returns a LinesView for the UI draft — does NOT persist.
   */
  | { type: 'coachSetLines' }
  /* ── franchise drama + League hub (Wave 4) ── */
  /** Owner/board mandate, confidence, patience, hot-seat status. */
  | { type: 'getBoard' }
  | { type: 'getClubInfo'; teamId?: string }
  /** All current rivalries sorted by intensity. */
  | { type: 'getRivalries' }
  /** Team special-teams table (PP% / PK%). */
  | { type: 'getLeagueStats' }
  /** Recent transactions, most recent first. */
  | { type: 'getTransactions'; limit?: number }
  /** Scoreboard for a given day (defaults to current day). */
  | { type: 'getScoreboard'; day?: number }
  /* ── AHL farm system ── */
  /** League-wide AHL standings. */
  | { type: 'getAhlStandings' }
  /** User's AHL affiliate roster. */
  | { type: 'getAhlSquad' }
  /** Recall an AHL player to the user's NHL roster. */
  | { type: 'callUp'; playerId: string }
  /** Assign an NHL player to the user's AHL affiliate. */
  | { type: 'sendDown'; playerId: string }
  /** The club one level under the farm: the GM's men there, and moving one there or back to the farm. */
  | { type: 'getLowerFarm' }
  | { type: 'sendLower'; playerId: string }
  | { type: 'recallLower'; playerId: string }
  /** Auto-apply the coach's recommended NHL roster (call-ups + send-downs). */
  | { type: 'setCoachRoster' }
  | { type: 'signEmergencyCover' }
  /** The GM's own button at the free-agency roster stop. */
  | { type: 'signEmergencyRoster' }
  /** The GM has read the undecided-RFA list and is moving on to July 1. */
  | { type: 'answerJulyFirstPrompt' }
  /** Revert the most recent coach roster auto-set. */
  | { type: 'undoCoachRoster' }
  /* ── Phase B: player profile view layer ── */
  /** Six-axis radar comparison for two players (Phase C compare UI). */
  | { type: 'compareRadar'; playerIdA: string; playerIdB: string }
  /* ── Data Hub: xG analytics ── */
  /** League-wide xG model analytics: per-team rates + percentiles, player leaders. */
  | { type: 'getDataHub' }
  /** Stories in the numbers: findings, the public column, reports; and asking our analyst for one. Additive. */
  | { type: 'getNumbersHub' }
  | { type: 'requestNumbersReport'; kind: 'team' | 'player' | 'compare'; ids: string[] }
  /** Team-focused Data Hub with category breakdowns (Offense/Defence/PP/PK/Goaltending). */
  | { type: 'getTeamDataHub'; teamId: string }
  /* ── Team browser (EHM team-nav arrows, task #31) ── */
  /** Full list of NHL teams + AHL affiliates for the team-nav dropdown. */
  | { type: 'getLeagueTeams' }
  /** The built-in face pack's index (faces.json), sent once by the renderer: from then on made-up men get portraits from it. */
  | { type: 'setFacePool'; index: unknown }
  /** faceId -> current club, for portraits in the club's sweater. */
  | { type: 'getFaceClubs' }
  /** Squad view for an arbitrary team (read-only; falls back to user team when teamId absent). */
  | { type: 'getTeamSquad'; teamId: string }
  /** Schedule view for an arbitrary team. */
  | { type: 'getTeamSchedule'; teamId: string }
  /** Per-player season stats for a specific team (Team > Statistics tab). */
  | { type: 'getTeamPlayerStats'; teamId: string }
  /** Full staff complement for a team (own team when teamId absent). */
  | { type: 'getTeamStaff'; teamId?: string }

/** Intersecting with the union distributes, preserving the discriminants. */
export type WorkerRequest = WorkerRequestBody & { id: number }

export type WorkerResponse = { id: number } & (
  | { type: 'pong'; at: number }
  | { type: 'version'; engine: string }
  | { type: 'teamList'; teams: TeamInfo[] }
  /** The fantasy draft as it stands; `refused` when the last act could not be done. Additive. */
  | { type: 'fantasyDraft'; draft: import('@engine/league/fantasyDraft').FantasyDraftView; refused?: import('@engine/league/fantasyDraft').FantasyRefusal }
  /** The expansion draft as it stands; `club` with the first answer: the new club as the picker shows clubs. Additive. */
  | { type: 'expansionDraft'; draft: import('@engine/league/expansion').ExpansionDraftView; club?: TeamInfo; refused?: import('@engine/league/expansion').ExpansionRefusal }
  | { type: 'careerRules'; rules: import('@data/careerRules').CareerRules | null }
  | { type: 'leagueDatabase'; db: import('@data/modSchema').ModDatabase }
  /** Legacy v1 view — kept while the old hub still exists. */
  | { type: 'view'; view: ManagerView }
  | { type: 'watch'; view: ManagerView; game: WatchedGame | null }
  /** Sent on the way to a 'watch' answer, under the same id: how far the game is, and who plays once it is known. Additive. */
  | { type: 'watchOpening'; share: number; context?: BroadcastContext; clubs?: import('@engine/career/career').MatchClubs }
  /** DEV ONLY: golden scenarios found by devFindScenarios. */
  | { type: 'devScenarios'; scenarios: PinnedScenario[]; games: number; missing: string[] }
  /* ── v2 screens ── */
  | { type: 'dashboard'; dashboard: DashboardView }
  | { type: 'storylines'; storylines: import('@engine/story/storylines').StorylineView[] }
  | { type: 'squad'; squad: SquadView }
  | { type: 'leadership'; leadership: LeadershipView; ok?: boolean; message?: string }
  | { type: 'mediaCircuit'; mediaCircuit: MediaCircuitView }
  | { type: 'roleBoard'; roleBoard: RoleBoardView; assigned?: number }
  /** Work queue L. Additive. */
  | { type: 'lowerFarm'; lowerFarm: LowerFarmView }
  | { type: 'prospectSystem'; prospectSystem: import('@engine/career/prospectSystem').ProspectSystemView }
  | { type: 'rosterPlan'; rosterPlan: import('@engine/career/prospectSystem').RosterPlanView }
  | { type: 'player'; player: PlayerProfileView }
  /** docs/ROLES.md: how he took it (applied / pleased / accepts / talk / refuses / forced), his words, and the refreshed profile. */
  | { type: 'lineRole'; result: string; message?: string; player: PlayerProfileView }
  /** #186: result of a no-trade-clause waive negotiation + the refreshed player. */
  | { type: 'ntcNegotiation'; player: PlayerProfileView; ok: boolean; message: string
      verdict?: 'granted' | 'conditional' | 'refused'
      teams?: Array<{ teamId: string; name: string }> }
  | { type: 'tactics'; tactics: TacticsView }
  | { type: 'calendar'; calendar: CalendarView }
  | { type: 'schedule'; schedule: ScheduleView }
  | { type: 'standings'; standings: StandingsView }
  | { type: 'competitions'; competitions: CompetitionsView }
  | { type: 'international'; international: InternationalView }
  | { type: 'worldHistory'; worldHistory: WorldHistoryView }
  | { type: 'nation'; nation: NationPageView }
  | { type: 'draftRankings'; draftRankings: DraftRankingsView }
  | { type: 'dataAnalyst'; dataAnalyst: DataAnalystView }
  | { type: 'stats'; stats: StatsView }
  | { type: 'trades'; trades: TradesView }
  | { type: 'draft'; draft: DraftView }
  | { type: 'finances'; finances: FinanceView }
  | { type: 'waiverWire'; waiverWire: WaiverWireRowView[] }
  | { type: 'leagueWire'; leagueWire: LeagueWireView }
  | { type: 'gmProfile'; gmProfile: GMProfileView }
  | { type: 'gmJobMarket'; gmJobMarket: GMJobMarketView }
  | { type: 'gmInterview'; gmInterview: GMInterviewView | null }
  | { type: 'gmRelationships'; gmRelationships: GMRelationshipsView }
  | { type: 'gmLegacy'; gmLegacy: GMLegacyView }
  | { type: 'mentorships'; mentorships: MentorshipView }
  | { type: 'clubDirection'; clubDirection: ClubDirectionView }
  | { type: 'fanbase'; fanbase: FanbaseView }
  | { type: 'sponsors'; sponsors: SponsorsView }
  | { type: 'ownerRequest'; ownerRequest: OwnerRequestView | null }
  | { type: 'inbox'; inbox: InboxView }
  | { type: 'teamLegends'; legends: TeamLegendsView }
  | { type: 'wrapped'; wrapped: WrappedYear | null }
  | { type: 'cupNight'; night: import('@engine/story/afterGame').CupNight | null }
  | { type: 'yearbook'; yearbook: WrappedYearbookView }
  | { type: 'office'; office: OfficeView }
  | { type: 'achievements'; achievements: AchievementsView }
  | { type: 'cards'; cards: CardBinderView }
  | { type: 'cardReport'; report: CardReportView }
  | { type: 'cardPack'; pack: CardPackView; opened: CardView[]; cards: CardBinderView }
  | { type: 'teamDynamics'; dynamics: TeamDynamicsView }
  | { type: 'conversation'; conversation: PlayerInteractionView }
  | { type: 'feed'; feed: FeedView }
  | { type: 'highlightClip'; clip: HighlightClip | null }
  | { type: 'beat'; beat: BeatView }
  | { type: 'negotiation'; negotiation: NegotiationView | null; signed?: boolean; message?: string }
  | { type: 'negotiationOfferRead'; read: NegotiationOfferRead }
  | { type: 'faHub'; faHub: FaHubView }
  | { type: 'devCamp'; devCamp: DevCampView | null }
  | { type: 'devCampInvites'; invites: DevCampInvitesView }
  | { type: 'devCampInviteResult'; ok: boolean; invited: boolean; message?: string; invites: DevCampInvitesView }
  | { type: 'campInvites'; invites: CampInvitesView }
  | { type: 'campInviteResult'; ok: boolean; invited: boolean; message?: string; invites: CampInvitesView }
  | { type: 'trainingCamp'; camp: TrainingCampView | null; notes?: string[] }
  | { type: 'offseasonNeeds'; needs: OffseasonNeedsView }
  | { type: 'medical'; medical: MedicalView; ok?: boolean; message?: string }
  | { type: 'development'; development: DevelopmentCenterView }
  | { type: 'squadPlanner'; squadPlanner: SquadPlannerView }
  | { type: 'leagueComparison'; comparison: LeagueComparisonView }
  | { type: 'playoffOdds'; odds: PlayoffOddsView }
  | { type: 'staffMeetingSummary'; summary: StaffMeetingSummaryView }
  | { type: 'staffMeeting'; staffMeeting: StaffMeetingView | null }
  | { type: 'staffMeetingResult'; applied: string[]; summary: string }
  | { type: 'scoutMeeting'; scoutMeeting: ScoutMeetingView | null }
  | { type: 'scoutMeetingResult'; applied: string[]; summary: string }
  | { type: 'preDraftMeeting'; preDraftMeeting: PreDraftMeetingView | null }
  | { type: 'preDraftMeetingResult'; applied: string[]; summary: string }
  | { type: 'coachMarket'; market: CoachMarketView }
  | { type: 'coachHireResult'; ok: boolean; message: string }
  | { type: 'delegation'; delegation: import('@engine/career/views').DelegationView }
  | { type: 'simDay'; day: import('@engine/career/simStops').SimDayResult }
  | { type: 'staffDeals'; deals: import('@engine/career/views').StaffDealsView; ok?: boolean; message?: string }
  | { type: 'staffMarket'; market: import('@engine/career/views').StaffMarketView; ok?: boolean; signed?: boolean; message?: string }
  | { type: 'retireeMarket'; market: RetireeMarketView }
  | { type: 'leagueStatTable'; table: LeagueStatTableView }
  | { type: 'coachResponse'; accepted: boolean; response: string }
  | { type: 'agenda'; items: AgendaItem[] }
  | { type: 'discussion'; result: DiscussionResult }
  | { type: 'playoffs'; playoffs: PlayoffBracketView | null }
  | { type: 'playoffStats'; stats: PlayoffStatsView }
  | { type: 'offseason'; offseason: OffseasonView | null }
  | { type: 'draftLottery'; lottery: import('../engine/career/views').DraftLotteryView | null }
  | { type: 'combine'; combine: import('../engine/career/views').CombineEventView | null; message?: string }
  | { type: 'boxScore'; boxScore: BoxScoreView | null }
  /** B6.1: null when the next day to sim has no user game. */
  | { type: 'matchDayPreview'; preview: MatchDayPreviewView | null }
  /** B6.2: null when the latest advance didn't play a user game. */
  | { type: 'postgameReceipt'; receipt: PostgameReceiptView | null }
  /** Broadcast package: null when no watched game has been played. */
  | { type: 'broadcastContext'; context: BroadcastContext | null }
  /** Result of a trade proposal: AI verdict, possibly a counter-offer. */
  | { type: 'tradeEvaluation'; evaluation: TradeEvaluation }
  /** Your assistant GM's live read as you build a package (advice, not an answer). */
  | { type: 'tradeAssessment'; assessment: TradeAssessmentView }
  /** Live per-asset value breakdown + verdicts for the trade builder. */
  | { type: 'tradeDraft'; draft: TradeDraftView }
  /** The partner GM's NON-BINDING interest read (gauge interest before proposing). */
  | { type: 'tradeInterestRead'; read: TradeInterestView }
  /** Result of shopping a player: how many offers came in + a summary line. */
  | { type: 'shopResult'; count: number; message: string }
  | { type: 'tradeTexts'; thread: TradeTextThreadView }
  | { type: 'phone'; phone: import('@engine/phone/view').PhoneView }
  | { type: 'phoneThread'; thread: import('@engine/phone/view').PhoneConversation | null }
  | { type: 'coachWhy'; why: import('@engine/career/coachLines').CoachWhyView | null }
  | { type: 'lineupRules'; rules: import('@engine/career/coachDesk').LineupRulesView }
  | { type: 'phoneBook'; book: import('@engine/phone/view').PhoneBookRow[] }
  /** A free agent's agent's read on the market (may deflect). */
  | { type: 'agentRead'; text: string }
  /** Result of tabling a standing offer to a free agent. */
  | { type: 'faOfferResult'; ok: boolean; message: string; faHub: FaHubView }
  /** Rival RFAs available to offer-sheet. */
  | { type: 'rfaBoard'; board: RfaBoardView }
  /** Result of an offer sheet: matched (kept) or landed (yours). */
  | { type: 'offerSheetResult'; ok: boolean; matched: boolean; pending?: boolean; message: string; board: RfaBoardView }
  /** Generic acknowledgement for mutations; screens refetch what they need. */
  | { type: 'ok'; note?: string; reaction?: ReactionSpec }
  /** Result of an auto-applied coach roster: the player names moved each way. */
  | { type: 'coachRosterSet'; promoted: string[]; demoted: string[] }
  | { type: 'emergencyCoverSigned'; signed: string[]; message: string }
  | { type: 'save'; snapshot: CareerSnapshot }
  | { type: 'scouting'; scouting: ScoutingView }
  | { type: 'playerSearch'; playerSearch: PlayerSearchView }
  | { type: 'watching'; watching: WatchingView; message?: string; onList?: boolean }
  | { type: 'playerLists'; playerLists: PlayerListsView; message?: string; ok?: boolean; listId?: string }
  | { type: 'listActed'; ok: boolean; message?: string; listId?: string }
  | { type: 'listMenu'; listMenu: Array<{ id: string; name: string; purpose: ListPurpose; on: boolean; exists: boolean }> }
  | { type: 'listCompare'; listCompare: ListRow[] }
  | { type: 'scoutProfile'; scoutProfile: ScoutProfileView | null }
  | {
      type: 'searchResults'
      results: {
        players: Array<{ playerId: string; name: string; position: string; age: number; teamAbbr: string; faceId?: string }>
        teams: Array<{ teamId: string; name: string; abbr: string }>
      }
    }
  | { type: 'nameIndex'; entries: Array<[string, string]> }
  | {
      type: 'warRoom'
      warRoom: {
        stance: string
        capLine: string
        coachLine: string
        agmLine: string
        targets: Array<{ playerId: string; name: string; position: string; age: number; teamAbbr: string; gmName: string; gmStyle: string }>
        suitors: Array<{ teamAbbr: string; gmName: string; gmStyle: string; wantsName: string }>
        cast: Array<{ id: string; name: string; title: string; faceId?: string }>
      } | null
    }
  | { type: 'deadlineDay'; deadlineDay: DeadlineDayView | null }
  /* ── season rhythm: meetings (M1) ── */
  | { type: 'boardMeeting'; scene: BoardMeetingScene | null }
  | { type: 'boardMeetingResult'; ok: boolean; lines: Array<{ speakerId: string; text: string }>; summary: string }
  /* ── story layer ── */
  | { type: 'history'; history: HistoryView }
  | { type: 'lockerRoom'; lockerRoom: LockerRoomView }
  | { type: 'tentpoles'; tentpoles: TentpoleView }
  /* ── press corps ── */
  | { type: 'pressJob'; pressJob: PressJob | null }
  | { type: 'presser'; presser: PressConferenceState | null }
  /* ── EHM plumbing modules (Wave 3) ── */
  | { type: 'report'; report: AgmReportView }
  | { type: 'practice'; practice: PracticeView }
  | { type: 'leagueLeaders'; leaders: LeagueLeadersView }
  | { type: 'teamLeaders'; leaders: import('@engine/league/playerRating').TeamLeadersView }
  /* ── franchise drama + League hub (Wave 4) ── */
  | { type: 'board'; board: BoardView }
  | { type: 'clubInfo'; clubInfo: ClubInfoView }
  | { type: 'rivalries'; rivalries: RivalriesView }
  | { type: 'leagueStats'; stats: LeagueStatsView }
  | { type: 'transactions'; transactions: TransactionsView }
  | { type: 'scoreboard'; scoreboard: ScoreboardView }
  /** Coach-built lineup ready to load into the UI draft. */
  | { type: 'coachLines'; lines: LinesView }
  /* ── AHL farm system ── */
  | { type: 'ahlStandings'; standings: AhlStandingsView }
  | { type: 'ahlSquad'; squad: AhlSquadView }
  /* ── Phase B: player profile view layer ── */
  | { type: 'compareRadar'; comparison: CompareRadarView }
  /* ── Data Hub: xG analytics ── */
  | { type: 'dataHub'; dataHub: DataHubView }
  | { type: 'numbersHub'; numbersHub: NumbersHubView; ok?: boolean; message?: string }
  | { type: 'teamDataHub'; teamDataHub: TeamDataHubView }
  /* ── Team browser (task #31) ── */
  | { type: 'leagueTeams'; teams: LeagueTeamsView }
  /** `ages`: how old each man with a face is today (which age stage he shows). `staff`: staff faceId -> his club; they wear its colours, not the sweater. Additive. */
  | { type: 'faceClubs'; clubs: Record<string, string>; ages?: Record<string, number>; staff?: Record<string, string> }
  | { type: 'teamPlayerStats'; stats: TeamPlayerStatsView }
  | { type: 'teamStaff'; staff: import('@engine/career/views').StaffView }
  /** `stack` only when the engine broke; a plain refusal ('the trade market is closed') has none. */
  | { type: 'error'; message: string; stack?: string }
)
