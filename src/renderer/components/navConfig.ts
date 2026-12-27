import type { DashboardView } from '../../worker/protocol'
import type { ScreenId } from './NavContext'
import { t } from '../i18n'

/** Icon keys resolved to Phosphor glyphs by <NavIcon>. */
export type IconKey =
  | 'home' | 'inbox' | 'phone' | 'feed' | 'squad' | 'squadPlanner' | 'dynamics' | 'tactics'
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
  badge?: 'unread' | 'offseason' | 'cards' | 'phone'
}

/** Build the full FM-style sidebar (labels in the active language — call from a component that uses useT()) (phase adds Draft/Offseason/Playoffs to Competitions). */
export function buildNav(phase: DashboardView['phase']): NavItem[] {
  // Spring (docs/PLAYOFFS.md §4): the playoffs get their own item in the rail,
  // right under the inbox, for as long as they run. They used to be the last
  // sub-tab of Competitions.
  const spring: NavItem[] = phase === 'playoffs'
    ? [{ id: 'playoffs', label: t('nav.playoffs'), icon: 'competitions', section: 'overview', screen: 'playoffs', match: ['playoffs', 'playoffStats'],
        subTabs: [{ id: 'playoffs', label: t('nav.bracket') }, { id: 'playoffStats', label: t('nav.playoffStats') }] }]
    : []
  // The summer has its own place in the rail, right under the inbox, for as
  // long as it runs: the desk and the draft. (It used to be the last sub-tab
  // of Competitions, which is where nobody looks for a contract decision.)
  const summer: NavItem[] = phase === 'offseason'
    ? [{ id: 'offseason', label: t('nav.offseason'), icon: 'offseason', section: 'overview', screen: 'offseason', match: ['offseason', 'draftLottery', 'combine', 'draft'], badge: 'offseason',
        subTabs: [{ id: 'offseason', label: t('nav.desk') }, { id: 'draftLottery', label: t('nav.lottery') }, { id: 'combine', label: t('nav.combine') }, { id: 'draft', label: t('nav.draft') }] }]
    : []
  const compSummer: ScreenId[] = phase === 'offseason' ? [] : ['draft', 'offseason']
  return [
    { id: 'home', label: t('nav.home'), icon: 'home', section: 'overview', screen: 'dashboard', match: ['dashboard', 'staffMeeting'],
      subTabs: [{ id: 'dashboard', label: t('nav.overview') }, { id: 'staffMeeting', label: t('nav.staffMeeting') }] },
    { id: 'inbox', label: t('nav.inbox'), icon: 'inbox', section: 'overview', screen: 'inbox', match: ['inbox'], badge: 'unread' },
    ...summer,
    ...spring,
    { id: 'phone', label: t('nav.phone'), icon: 'phone', section: 'overview', screen: 'phone', match: ['phone'], badge: 'phone' },
    // Playtest #9 — the Feed used to be a SUB-TAB of the Inbox, which framed it
    // as exactly the thing it must not be: a second inbox. It isn't your mail;
    // it's the league talking, and you browse it because you want to, not
    // because something is owed a reply. Its own destination, no unread badge —
    // a badge would re-impose the obligation the tab placement implied.
    { id: 'feed', label: t('nav.feed'), icon: 'feed', section: 'overview', screen: 'feed', match: ['feed'] },
    { id: 'squad', label: t('nav.roster'), icon: 'squad', section: 'team', screen: 'squad', match: ['squad', 'teamStats', 'report'],
      subTabs: [{ id: 'squad', label: t('nav.roster') }, { id: 'teamStats', label: t('nav.statistics') }, { id: 'report', label: t('nav.report') }] },
    { id: 'planner', label: t('nav.rosterPlanner'), icon: 'squadPlanner', section: 'team', screen: 'teamPlanner', match: ['teamPlanner'] },
    { id: 'dynamics', label: t('nav.dynamics'), icon: 'dynamics', section: 'team', screen: 'teamDynamics', match: ['teamDynamics'] },
    { id: 'tactics', label: t('nav.tactics'), icon: 'tactics', section: 'team', screen: 'tactics', match: ['tactics'] },
    { id: 'dataHub', label: t('nav.dataHub'), icon: 'dataHub', section: 'development', screen: 'teamDataHub', match: ['teamDataHub'] },
    { id: 'staff', label: t('nav.staff'), icon: 'staff', section: 'development', screen: 'personnel', match: ['personnel', 'delegation', 'staffDeals', 'jobMarket'],
      subTabs: [{ id: 'personnel', label: t('nav.staff') }, { id: 'delegation', label: t('nav.delegation') }, { id: 'staffDeals', label: t('nav.staffDeals') }, { id: 'jobMarket', label: t('nav.jobMarket') }] },
    { id: 'training', label: t('nav.training'), icon: 'training', section: 'development', screen: 'practice', match: ['practice'] },
    { id: 'medical', label: t('nav.medical'), icon: 'medical', section: 'development', screen: 'teamMedical', match: ['teamMedical'] },
    { id: 'dev', label: t('nav.devCenter'), icon: 'devCenter', section: 'development', screen: 'teamDevelopment', match: ['teamDevelopment', 'mentorship'],
      subTabs: [{ id: 'teamDevelopment', label: t('nav.development') }, { id: 'mentorship', label: t('nav.mentorship') }] },
    { id: 'schedule', label: t('nav.schedule'), icon: 'schedule', section: 'competition', screen: 'calendar', match: ['calendar', 'matchcenter'],
      subTabs: [{ id: 'calendar', label: t('nav.calendar') }, { id: 'matchcenter', label: t('nav.match') }] },
    { id: 'competitions', label: t('nav.competitions'), icon: 'competitions', section: 'competition', screen: 'leagueOverview',
      match: ['leagueOverview', 'standings', 'stats', 'leagueLeaders', 'leagueTeamStats', 'leagueTransactions', 'leagueScoreboard', 'leagueHistory', 'yearbook', 'dataHub', 'leagueSchedule', ...(phase === 'playoffs' ? [] : ['playoffs' as ScreenId, 'playoffStats' as ScreenId]), ...compSummer],
      subTabs: [
        { id: 'leagueOverview', label: t('nav.overview') },
        { id: 'standings', label: t('nav.standings') },
        { id: 'stats', label: t('nav.statistics') },
        { id: 'leagueLeaders', label: t('nav.leaders') },
        { id: 'leagueTeamStats', label: t('nav.teamStats') },
        { id: 'leagueTransactions', label: t('nav.transactions') },
        { id: 'leagueScoreboard', label: t('nav.scoreboard') },
        { id: 'leagueHistory', label: t('nav.history') },
        { id: 'yearbook', label: t('nav.yearbook') },
        // In season the bracket today's standings would draw; in the summer the
        // finished bracket, the run's story and the spring's numbers.
        ...(phase === 'regularSeason' ? [{ id: 'playoffs' as ScreenId, label: t('nav.playoffs') }] : []),
        ...(phase === 'offseason' ? [{ id: 'playoffs' as ScreenId, label: t('nav.playoffs') }, { id: 'playoffStats' as ScreenId, label: t('nav.playoffStats') }] : []),
      ] },
    { id: 'world', label: t('nav.world'), icon: 'world', section: 'competition', screen: 'world', match: ['world', 'worldInternational', 'nation'],
      subTabs: [
        { id: 'world', label: t('nav.leagues') },
        { id: 'worldInternational', label: t('nav.international') },
      ] },
    // Recruitment (depth audit §1): one home per question — the desk, the
    // reports, the shortlist, search, the scouts and where they are looking,
    // and the draft board your scouts built. Route ids are unchanged so every
    // deep link still lands; 'scoutingCoverage' now opens Scouts & Coverage.
    { id: 'scouting', label: t('nav.recruitment'), icon: 'scouting', section: 'competition', screen: 'scouting',
      match: ['scouting', 'scoutingCentre', 'scoutingShortlist', 'scoutingPlayers', 'scoutingFocus', 'scoutingCoverage', 'scoutingDraft'],
      subTabs: [
        { id: 'scouting', label: t('nav.deskShort') },
        { id: 'scoutingCentre', label: t('nav.reports') },
        { id: 'scoutingShortlist', label: t('nav.lists') },
        { id: 'scoutingPlayers', label: t('nav.search') },
        { id: 'scoutingFocus', label: t('nav.scoutsCoverage') },
        { id: 'scoutingDraft', label: t('nav.draftBoard') },
      ] },
    { id: 'transfers', label: t('nav.transfers'), icon: 'transfers', section: 'competition', screen: 'trades', match: ['trades', 'waivers'],
      subTabs: [{ id: 'trades', label: t('nav.tradeBlock') }, { id: 'waivers', label: t('nav.waiverWire') }] },
    { id: 'faMarket', label: t('nav.freeAgents'), icon: 'freeAgents', section: 'competition', screen: 'faMarket', match: ['faMarket', 'negotiation'] },
    { id: 'clubInfo', label: t('nav.clubInfo'), icon: 'clubInfo', section: 'club', screen: 'teamInfo', match: ['teamInfo', 'teamHistory'],
      subTabs: [{ id: 'teamInfo', label: t('nav.profile') }, { id: 'teamHistory', label: t('nav.history') }] },
    { id: 'clubVision', label: t('nav.clubVision'), icon: 'clubVision', section: 'club', screen: 'board', match: ['board'] },
    { id: 'gmCareer', label: t('nav.gmCareer'), icon: 'gmCareer', section: 'club', screen: 'gmCareer', match: ['gmCareer', 'mediaCircuit', 'achievements'],
      subTabs: [{ id: 'gmCareer', label: t('nav.career') }, { id: 'mediaCircuit', label: t('nav.media') }, { id: 'achievements', label: t('nav.achievements') }] },
    { id: 'cards', label: t('nav.cardBinder'), icon: 'cards', section: 'club', screen: 'cards', match: ['cards'], badge: 'cards' },
    { id: 'finances', label: t('nav.finances'), icon: 'finances', section: 'club', screen: 'finances', match: ['finances'] },
  ]
}
