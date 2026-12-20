import type { DashboardView } from '../../worker/protocol'
import type { ScreenId } from './NavContext'

/** Icon keys resolved to Phosphor glyphs by <NavIcon>. */
export type IconKey =
  | 'home' | 'inbox' | 'feed' | 'squad' | 'squadPlanner' | 'dynamics' | 'tactics'
  | 'dataHub' | 'staff' | 'training' | 'medical' | 'devCenter'
  | 'schedule' | 'competitions' | 'world' | 'scouting' | 'transfers'
  | 'clubInfo' | 'clubVision' | 'finances' | 'match' | 'cards' | 'freeAgents' | 'gmCareer' | 'offseason'

export interface SubTab { id: ScreenId; label: string }

/** Sidebar grouping — a divider is drawn whenever the section changes. */
export type NavSection = 'overview' | 'team' | 'development' | 'competition' | 'club'

/** One top-level sidebar destination (FM-style flat list). */
export interface NavItem {
  id: string
  label: string
  icon: IconKey
  /** Grouping section (drives sidebar dividers). */
  section: NavSection
  /** Primary screen this item opens. */
  screen: ScreenId
  /** All screens that count as "inside" this item (drives active state + sub-tabs). */
  match: ScreenId[]
  /** Optional in-page tabs shown under the topbar. */
  subTabs?: SubTab[]
  /** Render a badge: unread mail (dashboard.unreadNews), or how many things on
   *  the offseason desk wait on the GM (dashboard.offseasonDecisions), or sealed
   *  card packs (dashboard.cardPacks). */
  badge?: 'unread' | 'offseason' | 'cards'
}

/** Build the full FM-style sidebar (phase adds Draft/Offseason/Playoffs to Competitions). */
export function buildNav(phase: DashboardView['phase']): NavItem[] {
  // Spring (docs/PLAYOFFS.md §4): the playoffs get their own item in the rail,
  // right under the inbox, for as long as they run. They used to be the last
  // sub-tab of Competitions.
  const spring: NavItem[] = phase === 'playoffs'
    ? [{ id: 'playoffs', label: 'Playoffs', icon: 'competitions', section: 'overview', screen: 'playoffs', match: ['playoffs'] }]
    : []
  // The summer has its own place in the rail, right under the inbox, for as
  // long as it runs: the desk and the draft. (It used to be the last sub-tab
  // of Competitions, which is where nobody looks for a contract decision.)
  const summer: NavItem[] = phase === 'offseason'
    ? [{ id: 'offseason', label: 'Offseason', icon: 'offseason', section: 'overview', screen: 'offseason', match: ['offseason', 'draftLottery', 'combine', 'draft'], badge: 'offseason',
        subTabs: [{ id: 'offseason', label: 'The desk' }, { id: 'draftLottery', label: 'Lottery' }, { id: 'combine', label: 'Combine' }, { id: 'draft', label: 'Draft' }] }]
    : []
  const compSummer: ScreenId[] = phase === 'offseason' ? [] : ['draft', 'offseason']
  return [
    { id: 'home', label: 'Home', icon: 'home', section: 'overview', screen: 'dashboard', match: ['dashboard', 'staffMeeting'],
      subTabs: [{ id: 'dashboard', label: 'Overview' }, { id: 'staffMeeting', label: 'Staff Meeting' }] },
    { id: 'inbox', label: 'Inbox', icon: 'inbox', section: 'overview', screen: 'inbox', match: ['inbox'], badge: 'unread' },
    ...summer,
    ...spring,
    // Playtest #9 — the Feed used to be a SUB-TAB of the Inbox, which framed it
    // as exactly the thing it must not be: a second inbox. It isn't your mail;
    // it's the league talking, and you browse it because you want to, not
    // because something is owed a reply. Its own destination, no unread badge —
    // a badge would re-impose the obligation the tab placement implied.
    { id: 'feed', label: 'The Feed', icon: 'feed', section: 'overview', screen: 'feed', match: ['feed'] },
    { id: 'squad', label: 'Roster', icon: 'squad', section: 'team', screen: 'squad', match: ['squad', 'teamStats', 'report'],
      subTabs: [{ id: 'squad', label: 'Roster' }, { id: 'teamStats', label: 'Statistics' }, { id: 'report', label: 'Report' }] },
    { id: 'planner', label: 'Roster Planner', icon: 'squadPlanner', section: 'team', screen: 'teamPlanner', match: ['teamPlanner'] },
    { id: 'dynamics', label: 'Dynamics', icon: 'dynamics', section: 'team', screen: 'teamDynamics', match: ['teamDynamics'] },
    { id: 'tactics', label: 'Tactics', icon: 'tactics', section: 'team', screen: 'tactics', match: ['tactics'] },
    { id: 'dataHub', label: 'Data Hub', icon: 'dataHub', section: 'development', screen: 'teamDataHub', match: ['teamDataHub'] },
    { id: 'staff', label: 'Staff', icon: 'staff', section: 'development', screen: 'personnel', match: ['personnel', 'jobMarket'],
      subTabs: [{ id: 'personnel', label: 'Staff' }, { id: 'jobMarket', label: 'Job Market' }] },
    { id: 'training', label: 'Training', icon: 'training', section: 'development', screen: 'practice', match: ['practice'] },
    { id: 'medical', label: 'Medical Center', icon: 'medical', section: 'development', screen: 'teamMedical', match: ['teamMedical'] },
    { id: 'dev', label: 'Dev. Center', icon: 'devCenter', section: 'development', screen: 'teamDevelopment', match: ['teamDevelopment', 'mentorship'],
      subTabs: [{ id: 'teamDevelopment', label: 'Development' }, { id: 'mentorship', label: 'Mentorship' }] },
    { id: 'schedule', label: 'Schedule', icon: 'schedule', section: 'competition', screen: 'calendar', match: ['calendar', 'matchcenter'],
      subTabs: [{ id: 'calendar', label: 'Calendar' }, { id: 'matchcenter', label: 'Match' }] },
    { id: 'competitions', label: 'Competitions', icon: 'competitions', section: 'competition', screen: 'leagueOverview',
      match: ['leagueOverview', 'standings', 'stats', 'leagueLeaders', 'leagueTeamStats', 'leagueTransactions', 'leagueScoreboard', 'leagueHistory', 'yearbook', 'dataHub', 'leagueSchedule', ...(phase === 'playoffs' ? [] : ['playoffs' as ScreenId]), ...compSummer],
      subTabs: [
        { id: 'leagueOverview', label: 'Overview' },
        { id: 'standings', label: 'Standings' },
        { id: 'stats', label: 'Statistics' },
        { id: 'leagueLeaders', label: 'Leaders' },
        { id: 'leagueTeamStats', label: 'Team Stats' },
        { id: 'leagueTransactions', label: 'Transactions' },
        { id: 'leagueScoreboard', label: 'Scoreboard' },
        { id: 'leagueHistory', label: 'History' },
        { id: 'yearbook', label: 'Yearbook' },
        // The summer: the finished bracket and the run's story stay a tab away.
        ...(phase === 'offseason' ? [{ id: 'playoffs' as ScreenId, label: 'Playoffs' }] : []),
      ] },
    { id: 'world', label: 'World', icon: 'world', section: 'competition', screen: 'world', match: ['world', 'worldInternational'],
      subTabs: [
        { id: 'world', label: 'Leagues' },
        { id: 'worldInternational', label: 'International' },
      ] },
    // Recruitment (depth audit §1): one home per question — the desk, the
    // reports, the shortlist, search, the scouts and where they are looking,
    // and the draft board your scouts built. Route ids are unchanged so every
    // deep link still lands; 'scoutingCoverage' now opens Scouts & Coverage.
    { id: 'scouting', label: 'Recruitment', icon: 'scouting', section: 'competition', screen: 'scouting',
      match: ['scouting', 'scoutingCentre', 'scoutingShortlist', 'scoutingPlayers', 'scoutingFocus', 'scoutingCoverage', 'scoutingDraft'],
      subTabs: [
        { id: 'scouting', label: 'Desk' },
        { id: 'scoutingCentre', label: 'Reports' },
        { id: 'scoutingShortlist', label: 'Shortlist' },
        { id: 'scoutingPlayers', label: 'Search' },
        { id: 'scoutingFocus', label: 'Scouts & Coverage' },
        { id: 'scoutingDraft', label: 'Draft Board' },
      ] },
    { id: 'transfers', label: 'Transfers', icon: 'transfers', section: 'competition', screen: 'trades', match: ['trades', 'waivers'],
      subTabs: [{ id: 'trades', label: 'Trade Block' }, { id: 'waivers', label: 'Waiver Wire' }] },
    { id: 'faMarket', label: 'Free Agents', icon: 'freeAgents', section: 'competition', screen: 'faMarket', match: ['faMarket', 'negotiation'] },
    { id: 'clubInfo', label: 'Club Info', icon: 'clubInfo', section: 'club', screen: 'teamInfo', match: ['teamInfo', 'teamHistory'],
      subTabs: [{ id: 'teamInfo', label: 'Profile' }, { id: 'teamHistory', label: 'History' }] },
    { id: 'clubVision', label: 'Club Vision', icon: 'clubVision', section: 'club', screen: 'board', match: ['board'] },
    { id: 'gmCareer', label: 'GM Career', icon: 'gmCareer', section: 'club', screen: 'gmCareer', match: ['gmCareer', 'mediaCircuit'],
      subTabs: [{ id: 'gmCareer', label: 'Career' }, { id: 'mediaCircuit', label: 'Media' }] },
    { id: 'cards', label: 'Card Binder', icon: 'cards', section: 'club', screen: 'cards', match: ['cards'], badge: 'cards' },
    { id: 'finances', label: 'Finances', icon: 'finances', section: 'club', screen: 'finances', match: ['finances'] },
  ]
}
