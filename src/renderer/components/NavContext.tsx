import { createContext, useContext, type ReactNode } from 'react'
import { openPlayerMenu } from './playerMenuStore'
import { isSyntheticPlayerId } from '@engine/story/records'
import type { SearchPreset } from '../lib/playerSearchFilters'

/**
 * Screen routing — a plain state machine, no router lib. App owns the nav
 * state and provides this context; screens call `navigate`. Player names
 * anywhere in the UI must be clickable via <PlayerLink> so every roster,
 * leaderboard and news item can jump to the player profile.
 *
 * v2: EHM four-section IA — sections (frontOffice / news / team / league) each
 * own a set of sub-tabs. `navigate(screenId)` still works from anywhere.
 * Player profile is always reachable as an overlay route.
 */

export type ScreenId =
  // Front Office section
  | 'dashboard'
  | 'board'
  | 'boardMeeting'
  | 'seasonReview'
  | 'warRoom'
  | 'deadlineDay'
  | 'draftLottery'
  | 'combine'
  | 'gmCareer'
  | 'mediaCircuit'
  /** Achievements (docs/STEAM-DECK.md), a tab of GM Career. */
  | 'achievements'
  /** The card binder: sealed packs, cards, missions, the Office archive (docs/CARD-PACKS.md). */
  | 'cards'
  | 'staffMeeting'
  | 'staffBriefing'
  | 'scoutMeeting'
  | 'preDraftMeeting'
  // News section
  | 'inbox'
  /** The phone: a thread per person, calls, the phone book (docs/PHONE.md). */
  | 'phone'
  // Team section
  | 'squad'
  | 'teamStats'
  | 'report'
  | 'personnel'
  | 'jobMarket'
  /** Pay and term for everyone on the staff; params.staffId opens on one man. */
  | 'staffDeals'
  /** Who holds each job the GM can give away. */
  | 'delegation'
  | 'practice'
  | 'tactics'
  | 'finances'
  | 'teamInfo'
  | 'teamHistory'
  | 'teamDataHub'
  | 'teamDynamics'
  | 'teamMedical'
  | 'teamDevelopment'
  | 'mentorship'
  | 'teamPlanner'
  // League section
  | 'leagueOverview'
  | 'standings'
  | 'leagueSchedule'
  | 'stats'
  | 'leagueLeaders'
  | 'leagueTeamStats'
  | 'leagueTransactions'
  | 'leagueScoreboard'
  | 'leagueHistory'
  /** Season Wrapped yearbook — every wrapped season, replayable. */
  | 'yearbook'
  | 'world'
  | 'worldInternational'
  /** One country's national teams; params.nation. */
  | 'nation'
  | 'scouting'
  | 'scoutingCentre'
  | 'scoutingShortlist'
  | 'scoutingPlayers'
  | 'scoutingFocus'
  | 'scoutingCoverage'
  | 'scoutingDraft'
  | 'scoutProfile'
  | 'staffProfile'
  | 'dataHub'
  // Contextual (phase-gated)
  | 'draft'
  | 'offseason'
  | 'negotiation'
  | 'playoffs'
  /** The playoffs' own statistics table (PlayoffStatsScreen). */
  | 'playoffStats'
  // Shared / overlay
  | 'player'
  | 'matchcenter'
  | 'trades'
  | 'waivers'
  | 'faMarket'
  | 'lockerRoom'
  | 'calendar'
  | 'feed'
  | 'devCamp'
  | 'trainingCamp'
  | 'leadership'
  | 'settings'
  /** The GM encyclopedia (screens/EncyclopediaScreen.tsx); params.topic picks the article. */
  | 'encyclopedia'
  // Legacy aliases kept for backward compat (redirect to new equivalents)
  | 'schedule'
  | 'history'

/** Which top-level section a screen belongs to (drives TopNav highlight). */
export type SectionId = 'frontOffice' | 'news' | 'team' | 'league'

export function sectionOf(screen: ScreenId): SectionId {
  switch (screen) {
    case 'inbox':
    case 'phone':
    case 'feed':
      return 'news'
    case 'squad':
    case 'teamStats':
    case 'report':
    case 'personnel':
    case 'staffProfile':
    case 'jobMarket':
    case 'staffDeals':
    case 'delegation':
    case 'practice':
    case 'tactics':
    case 'finances':
    case 'teamInfo':
    case 'teamHistory':
    case 'teamDataHub':
    case 'teamDynamics':
    case 'teamMedical':
    case 'teamDevelopment':
    case 'teamPlanner':
    case 'devCamp':
    case 'trainingCamp':
    case 'leadership':
      return 'team'
    case 'leagueOverview':
    case 'standings':
    case 'leagueSchedule':
    case 'stats':
    case 'leagueLeaders':
    case 'leagueTeamStats':
    case 'leagueTransactions':
    case 'leagueScoreboard':
    case 'leagueHistory':
    case 'yearbook':
    case 'world':
    case 'worldInternational':
    case 'nation':
    case 'scouting':
    case 'scoutingCentre':
    case 'scoutingShortlist':
    case 'scoutingPlayers':
    case 'scoutingFocus':
    case 'scoutingCoverage':
    case 'scoutingDraft':
    case 'scoutProfile':
    case 'dataHub':
    case 'draft':
    case 'draftLottery':
    case 'combine':
    case 'offseason':
    case 'negotiation':
    case 'faMarket':
    case 'playoffs':
    case 'playoffStats':
      return 'league'
    case 'board':
    case 'staffMeeting':
      return 'frontOffice'
    default:
      return 'frontOffice'
  }
}

export interface NavParams {
  /** Phone deep-link: open this person's thread. */
  threadId?: string
  playerId?: string
  /** Team being browsed in the Team section. Absent = user's own club. */
  teamId?: string
  /** Scout being viewed in the scout profile screen. */
  scoutId?: string
  /** The country being viewed on its national-team page. */
  nation?: string
  /** One of the GM's own staff, on his page. */
  staffId?: string
  /** Inbox deep-link: open this message on arrival (dashboard click-through). */
  newsId?: string
  /** Match Center deep-link: open this game's box score (Calendar/Schedule). */
  gameId?: string
  /** Development Center deep-link: open on this tab (Roster Planner: 'roles', the roles stop). */
  tab?: 'system' | 'chronicle' | 'roles' | 'plan'
  /** Recruitment → Search deep-link: open with these filters applied (the
   *  needs board's "See more"). */
  searchPreset?: SearchPreset
  /** Trades deep-link: open the builder with these of MY players and picks
   *  already on the table (comma-separated ids): the package a rival GM named. */
  give?: string
  givePicks?: string
  /** Picks to ask for on THEIR side (comma-separated ids): the war room's pick swap. */
  receivePicks?: string
  /** Trades deep-link: lay this incoming offer out in the builder to counter it. */
  counterOffer?: string
  /** Encyclopedia deep-link: the article to open (lib/encyclopedia.ts ENCYCLOPEDIA_TOPICS). */
  topic?: string
}

export interface NavApi {
  screen: ScreenId
  params: NavParams
  navigate: (screen: ScreenId, params?: NavParams) => void
  /** Go back to the previous history entry. No-op when canGoBack is false. */
  goBack: () => void
  /** True when there is at least one entry to go back to. */
  canGoBack: boolean
}

export const NavContext = createContext<NavApi | null>(null)

export function useNav(): NavApi {
  const nav = useContext(NavContext)
  if (!nav) throw new Error('useNav must be used inside <NavContext.Provider>')
  return nav
}

/** Clickable player name → player profile screen. */
export function PlayerLink(props: {
  playerId: string
  name: string
  className?: string
}): JSX.Element {
  const nav = useNav()
  // A name off the record book (fabricated past, retired legend, imported
  // name not in the DB) has no profile: plain text, never a broken link.
  if (isSyntheticPlayerId(props.playerId)) return <span className={props.className}>{props.name}</span>
  return (
    <button
      type="button"
      className={props.className ? `player-link ${props.className}` : 'player-link'}
      onClick={() => nav.navigate('player', { playerId: props.playerId })}
      onContextMenu={(e) => openPlayerMenu(e, props.playerId, props.name)}
    >
      {props.name}
    </button>
  )
}

/** Clickable team name → that club's Squad page (any league). When `teamId` is
 *  absent (e.g. a historical club not in the current world) it renders plain
 *  text so callers can pass through unresolved names safely. */
export function TeamLink(props: {
  teamId?: string | undefined
  name: string
  className?: string
}): JSX.Element {
  const nav = useNav()
  if (!props.teamId) return <span className={props.className}>{props.name}</span>
  const teamId = props.teamId
  return (
    <button
      type="button"
      className={props.className ? `player-link ${props.className}` : 'player-link'}
      onClick={() => nav.navigate('squad', { teamId })}
    >
      {props.name}
    </button>
  )
}

/** Clickable country → its national-team page. Safe inside a row that has its own click. */
export function NationLink(props: { nation: string; children?: ReactNode; className?: string }): JSX.Element {
  const nav = useNav()
  if (!props.nation) return <>{props.children ?? ''}</>
  return (
    <button
      type="button"
      className={props.className ? `player-link ${props.className}` : 'player-link'}
      title={`${props.nation}: national teams`}
      onClick={(e) => { e.stopPropagation(); nav.navigate('nation', { nation: props.nation }) }}
    >
      {props.children ?? props.nation}
    </button>
  )
}
