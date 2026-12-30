/// <reference lib="webworker" />
/**
 * The sim worker owns the live Career and dispatches every protocol v2
 * message to it. It stays a thin switch: no game logic lives here. Errors
 * thrown by the Career surface as { type: 'error' } responses, which the UI
 * renders as notices/toasts.
 */
import type { LeagueData } from '@data/generate'
import { generateFictionalWorld } from '@data/fictionalWorld'
import { databaseFromLeague, loadDatabase } from '@data/leagueDatabase'
import { applyCareerRules, type CareerRules } from '@data/careerRules'
import { validateModDatabase, modCareerStartYear, type ModDatabase } from '@data/modSchema'
import { FantasyDraft } from '@engine/league/fantasyDraft'
import { EXPANSION_TEAM_ID, ExpansionDraft, addExpansionClub } from '@engine/league/expansion'
import { Career, buildTeamList } from '@engine/career/career'
import { validateSnapshot } from '@engine/career/serialize'
import { asTeamId } from '@domain'
import { planLiveStory } from '@engine/story/liveStory'
import { setProseLanguage } from '@engine/story/l10n/lang'
import { readFacePool, type PoolFace } from '@domain/facePool'
import type { WorkerRequest, WorkerResponse } from './protocol'
import {
  SCENARIO_KINDS, SCENARIO_META, bestPerKind, findScenarios, streamFingerprint,
  type PinnedScenario, type ScenarioKind,
} from '@engine/analysis/goldenScenarios'

const ENGINE_VERSION = '0.2.0'

// The worker owns the live session state across messages.
let pendingData: LeagueData | null = null
let pendingSeed = 0
/** The validated mod behind `pendingData`, kept so a summer takeover can reload it a year earlier. */
let pendingMod: ModDatabase | null = null
let career: Career | null = null
/** The fantasy draft on the table, and the league it is drafting. */
let fantasy: { draft: FantasyDraft; data: LeagueData; teamId: string } | null = null
/** The new club's expansion draft, and the league it joins. */
let expansion: { draft: ExpansionDraft; data: LeagueData } | null = null
let pendingTeamCount: number | undefined

/** The league just built, made again from its seed for a summer takeover: a draft writes into it, so a second try
 *  needs a clean one. */
function freshSummerLeague(): LeagueData {
  if (pendingMod) return loadDatabase(pendingMod, { seed: pendingSeed, startYear: modCareerStartYear(pendingMod, 'offseason') })
  return generateFictionalWorld(pendingTeamCount ? { seed: pendingSeed, teamCount: pendingTeamCount } : { seed: pendingSeed })
}

/** The built-in portraits, once the renderer has sent the index; empty = no face pack installed. */
let facePool: PoolFace[] = []

/** Two divisions of sixteen leave no room for a 33rd club. */
function withoutTiers(rules: CareerRules): CareerRules {
  const { tiers: _tiers, ...rest } = rules
  return rest
}

function must(): Career {
  if (!career) throw new Error('no career in progress; call startCareer first')
  // Before anything is read: whoever turned up since the last request (a draft class, a new hire) gets his portrait.
  faces()
  return career
}

/** How long portraits may hold up an answer, in ms. An old save meets the pack with ten thousand men who have none: together half a second and more, and every screen waits for it. */
const FACES_MS = 60
let facesWaiting = false
/** Those the GM meets are first in line; the rest get theirs between one request and the next. */
function faces(): void {
  if (!career?.handOutFaces(facePool, FACES_MS) || facesWaiting) return
  facesWaiting = true
  setTimeout(() => { facesWaiting = false; faces() }, 0)
}

/**
 * DEV ONLY (viewer-truth reel): sim the user club against opponents over
 * pinned seeds until every golden scenario has a clean instance. The user club
 * is always home (the owner watches his own team); its moments rank first.
 */
function devFindScenarios(
  c: Career, engine: 'classic' | 'agent', seeds: number[], opponents?: string[],
): { type: 'devScenarios'; scenarios: PinnedScenario[]; games: number; missing: string[] } {
  const { user, others } = c.devClubIds()
  const opps = opponents && opponents.length > 0 ? opponents : others
  const best = new Map<ScenarioKind, PinnedScenario>()
  let games = 0
  for (const [i, seed] of seeds.entries()) {
    const opp = opps[i % opps.length]!
    const g = c.devExhibition(user, opp, seed, engine)
    games++
    const home = new Set(g.homePlayerIds)
    const isHome = (id: string): boolean => home.has(id)
    const fp = streamFingerprint(g.stream, isHome)
    for (const [kind, hit] of bestPerKind(findScenarios(g.stream, isHome, 'home', user))) {
      const cur = best.get(kind)
      if (cur && cur.quality >= hit.quality) continue
      const meta = SCENARIO_META[kind]
      best.set(kind, {
        ...hit, label: meta.label, engine, homeId: user, awayId: opp, homeAbbr: g.homeAbbr, awayAbbr: g.awayAbbr,
        seed, fingerprint: fp, clipFrom: Math.max(0, hit.absT - meta.lead), clipTo: hit.absT + meta.tail,
      })
    }
    // stop once every kind has a user-side instance
    if (SCENARIO_KINDS.every((k) => best.get(k)?.side === 'home')) break
  }
  // Rivalry heat: a rematch of the user club against an opponent it met (an
  // earlier exhibition, its own seed) — kept when the rematch puts a BAD BLOOD
  // card up about the two men from that first meeting.
  for (const [i, seed] of seeds.slice(0, 10).entries()) {
    if (best.has('rivalryHeat')) break
    const opp = opps[(i * 7 + 3) % opps.length]!
    const priorSeed = seed + 50_000
    const g = c.devExhibition(user, opp, seed, engine, priorSeed)
    games += 2
    const f = c.getBroadcastContext()?.liveStory
    if (!f) continue
    const beat = planLiveStory(g.stream, f).beats.find((b) => b.kind === 'badBlood')
    if (!beat) continue
    const home = new Set(g.homePlayerIds)
    const meta = SCENARIO_META.rivalryHeat
    best.set('rivalryHeat', {
      kind: 'rivalryHeat', absT: beat.at, period: beat.at < 1200 ? 1 : beat.at < 2400 ? 2 : 3, side: 'home', note: beat.text, quality: 1,
      label: meta.label, engine, homeId: user, awayId: opp, homeAbbr: g.homeAbbr, awayAbbr: g.awayAbbr,
      seed, priorSeed, fingerprint: streamFingerprint(g.stream, (id) => home.has(id)),
      clipFrom: Math.max(0, beat.at - meta.lead), clipTo: beat.at + meta.tail,
    })
  }
  const scenarios = SCENARIO_KINDS.flatMap((k) => (best.has(k) ? [best.get(k)!] : []))
  return { type: 'devScenarios', scenarios, games, missing: SCENARIO_KINDS.filter((k) => !best.has(k)) }
}

function dashboard(id: number): WorkerResponse {
  return { id, type: 'dashboard', dashboard: must().getDashboard() }
}

function handle(req: WorkerRequest): WorkerResponse {
  switch (req.type) {
    case 'ping':
      return { id: req.id, type: 'pong', at: Date.now() }
    case 'version':
      return { id: req.id, type: 'version', engine: ENGINE_VERSION }
    case 'setLanguage':
      return { id: req.id, type: 'ok', note: setProseLanguage(req.lang) }
    case 'newLeague': {
      pendingData = generateFictionalWorld(
        req.teamCount ? { seed: req.seed, teamCount: req.teamCount } : { seed: req.seed }
      )
      pendingSeed = req.seed
      pendingTeamCount = req.teamCount
      pendingMod = null
      fantasy = null
      expansion = null
      career = null
      return { id: req.id, type: 'teamList', teams: buildTeamList(pendingData) }
    }
    case 'newLeagueFromMod': {
      const db = validateModDatabase(req.mod)
      // The career opens in the mod's own season (docs/YEARLY-UPDATES.md §4, item 2), not the shipped default.
      pendingData = loadDatabase(db, { seed: req.seed, startYear: modCareerStartYear(db, 'season') })
      pendingSeed = req.seed
      pendingMod = db
      fantasy = null
      expansion = null
      career = null
      return { id: req.id, type: 'teamList', teams: buildTeamList(pendingData) }
    }
    case 'previewRules': {
      if (!pendingData) throw new Error('no league generated; call newLeague first')
      const data = freshSummerLeague()
      applyCareerRules(data, req.rules)
      return { id: req.id, type: 'teamList', teams: buildTeamList(data) }
    }
    case 'fantasyStart': {
      if (!pendingData) throw new Error('no league generated; call newLeague first')
      const data = freshSummerLeague()
      applyCareerRules(data, req.rules)
      fantasy = { draft: new FantasyDraft(data, asTeamId(req.teamId), req.settings, pendingSeed), data, teamId: req.teamId }
      if (req.resume && !fantasy.draft.resume(req.resume)) {
        fantasy = null
        throw new Error('This draft was made from another version of the player database.')
      }
      return { id: req.id, type: 'fantasyDraft', draft: fantasy.draft.view(true) }
    }
    case 'fantasyAct': {
      if (!fantasy) throw new Error('no fantasy draft is open')
      const res = fantasy.draft.act(req.act)
      return { id: req.id, type: 'fantasyDraft', draft: fantasy.draft.view(), ...(res.message ? { refused: res.message } : {}) }
    }
    case 'expansionStart': {
      if (!pendingData) throw new Error('no league generated; call newLeague first')
      const data = freshSummerLeague()
      if (req.rules) applyCareerRules(data, withoutTiers(req.rules))
      const { team } = addExpansionClub(data, req.club)
      const club = buildTeamList(data).find((t) => t.teamId === (team.id as string))!
      // A database's June draft has been held; the game's own league still has its draft to come.
      expansion = { draft: new ExpansionDraft(data, team, pendingSeed, data.league.season.year + (pendingMod ? 2 : 1)), data }
      if (req.resume && !expansion.draft.resume(req.resume)) {
        expansion = null
        throw new Error('This draft was made from another version of the player database.')
      }
      return { id: req.id, type: 'expansionDraft', draft: expansion.draft.view(true), club }
    }
    case 'expansionAct': {
      if (!expansion) throw new Error('no expansion draft is open')
      const res = expansion.draft.act(req.act)
      return { id: req.id, type: 'expansionDraft', draft: expansion.draft.view(), ...(res.message ? { refused: res.message } : {}) }
    }
    case 'startCareer': {
      if (!pendingData) throw new Error('no league generated; call newLeague first')
      if (req.expansion) {
        if (!expansion) throw new Error('no expansion draft is open')
        const { draft, data } = expansion
        draft.finish()
        expansion = null
        career = new Career(data, pendingSeed, asTeamId(EXPANSION_TEAM_ID))
        if (req.boardCanFire === false) career.setBoardCanFire(false)
        if (req.ironmanId) career.setIronman(req.ironmanId)
        career.startAtOffseason(undefined, !pendingMod)
        career.startMentor(req.mentor === true)
        faces()
        return { id: req.id, type: 'view', view: career.view() }
      }
      if (req.fantasy) {
        if (!fantasy || fantasy.teamId !== req.teamId) throw new Error('no fantasy draft for this club')
        const { draft, data } = fantasy
        const { freeAgents } = draft.finish()
        fantasy = null
        career = new Career(data, pendingSeed, asTeamId(req.teamId))
        if (req.boardCanFire === false) career.setBoardCanFire(false)
        if (req.ironmanId) career.setIronman(req.ironmanId)
        career.startAtOffseason({ freeAgents })
        career.startMentor(req.mentor === true)
        faces()
        return { id: req.id, type: 'view', view: career.view() }
      }
      // A summer takeover of a mod that names its season arrives the summer BEFORE that season: same clubs and
      // players (same seed), loaded a year earlier so the summer leads into the named season.
      if (req.startAt === 'offseason' && pendingMod) {
        const y = modCareerStartYear(pendingMod, 'offseason')
        if (y !== modCareerStartYear(pendingMod, 'season')) pendingData = loadDatabase(pendingMod, { seed: pendingSeed, startYear: y })
      }
      applyCareerRules(pendingData, req.rules)
      career = new Career(pendingData, pendingSeed, asTeamId(req.teamId))
      if (req.boardCanFire === false) career.setBoardCanFire(false)
      if (req.ironmanId) career.setIronman(req.ironmanId)
      // Summer takeover: the game begins the day after the draft the database
      // already reflects — instant, rosters exactly as imported.
      if (req.startAt === 'offseason') career.startAtOffseason()
      // A preseason start has no camp to break: its first season still gets the roles stop.
      else career.armSquadRolesGate()
      // The mentor's year starts with the career; off unless the GM chose it.
      career.startMentor(req.mentor === true)
      faces()
      return { id: req.id, type: 'view', view: career.view() }
    }

    case 'leagueDatabase':
      return { id: req.id, type: 'leagueDatabase', db: databaseFromLeague(generateFictionalWorld({ seed: req.seed }), req.seed) }
    case 'careerRules':
      return { id: req.id, type: 'careerRules', rules: must().careerRules() }

    /* ── calendar ── */
    case 'advance':
      must().advance(req.days ?? 1)
      return dashboard(req.id)
    case 'simDay':
      return { id: req.id, type: 'simDay', day: must().simDay(req.stops, { ...(req.first ? { first: true } : {}), ...(req.toGame ? { toGame: true } : {}) }) }
    case 'advanceToNextGame':
      must().advanceToNextGame()
      return dashboard(req.id)
    case 'skipFreeAgency': {
      const res = must().skipFreeAgency()
      if (!res.ok) throw new Error(res.message ?? 'Free agency is not open.')
      return dashboard(req.id)
    }
    case 'skipPlayoffs': {
      const res = must().skipPlayoffs(req.to)
      if (!res.ok) throw new Error(res.message ?? 'Cannot skip the playoffs now.')
      return dashboard(req.id)
    }
    case 'continue':
      must().step()
      return dashboard(req.id)
    case 'watch': {
      const c = must()
      c.watchOpening = (o) => self.postMessage({ id: req.id, type: 'watchOpening', ...o } satisfies WorkerResponse)
      try {
        const game = c.watchNext()
        return { id: req.id, type: 'watch', view: c.view(), game }
      } finally {
        c.watchOpening = null
      }
    }
    case 'devWatchFixture': {
      const c = must()
      return { id: req.id, type: 'watch', view: c.view(), game: c.devExhibition(req.homeId, req.awayId, req.seed, req.engine, req.priorSeed) }
    }
    case 'devFindScenarios':
      return { id: req.id, ...devFindScenarios(must(), req.engine, req.seeds, req.opponents) }

    /* ── screens ── */
    case 'getDashboard':
      return dashboard(req.id)
    case 'getSquad':
      return { id: req.id, type: 'squad', squad: must().getSquad() }
    case 'getPlayer':
      return { id: req.id, type: 'player', player: must().getPlayer(req.playerId) }
    case 'getTactics':
      return { id: req.id, type: 'tactics', tactics: must().getTactics() }
    case 'getCalendar':
      return { id: req.id, type: 'calendar', calendar: must().getCalendarView() }
    case 'getSchedule':
      return { id: req.id, type: 'schedule', schedule: must().getSchedule() }
    case 'getStandings':
      return { id: req.id, type: 'standings', standings: must().getStandings() }
    case 'getCompetitions':
      return { id: req.id, type: 'competitions', competitions: must().getCompetitions() }
    case 'getInternational':
      return { id: req.id, type: 'international', international: must().getInternational() }
    case 'getNation':
      return { id: req.id, type: 'nation', nation: must().getNation(req.nation) }
    case 'getWorldHistory':
      return { id: req.id, type: 'worldHistory', worldHistory: must().getWorldHistory() }
    case 'watchIntlGame': {
      const c = must()
      const game = c.watchIntlGame(req.fixtureId)
      return { id: req.id, type: 'watch', view: c.view(), game }
    }
    case 'simIntlDay': {
      const c = must()
      c.simIntlDay()
      return { id: req.id, type: 'worldHistory', worldHistory: c.getWorldHistory() }
    }
    case 'getDraftRankings':
      return { id: req.id, type: 'draftRankings', draftRankings: must().getDraftRankings() }
    case 'getDataAnalyst':
      return { id: req.id, type: 'dataAnalyst', dataAnalyst: must().getDataAnalyst() }
    case 'hireDataAnalyst': {
      const res = must().hireDataAnalyst(req.candidateId)
      if (!res.ok) throw new Error(res.message ?? 'Could not hire analyst.')
      return { id: req.id, type: 'dataAnalyst', dataAnalyst: must().getDataAnalyst() }
    }
    case 'getStats':
      return { id: req.id, type: 'stats', stats: must().getStats() }
    case 'getTrades':
      return { id: req.id, type: 'trades', trades: must().getTrades() }
    case 'getDraft': {
      const draft = must().getDraft()
      if (!draft) throw new Error('no draft in progress')
      return { id: req.id, type: 'draft', draft }
    }
    case 'getFinances':
      return { id: req.id, type: 'finances', finances: must().getFinances() }
    case 'setTicketPricing': {
      must().setTicketPricing(req.tier)
      return { id: req.id, type: 'finances', finances: must().getFinances() }
    }
    case 'getInbox':
      return { id: req.id, type: 'inbox', inbox: must().getInbox() }
    case 'getPlayoffs':
      return { id: req.id, type: 'playoffs', playoffs: must().getPlayoffs() }
    case 'getProjectedPlayoffs':
      return { id: req.id, type: 'playoffs', playoffs: must().getProjectedPlayoffs() }
    case 'getPlayoffStats':
      return { id: req.id, type: 'playoffStats', stats: must().getPlayoffStats(req.year) }
    case 'getOffseason':
      return { id: req.id, type: 'offseason', offseason: must().getOffseason() }
    case 'getDraftLottery':
      return { id: req.id, type: 'draftLottery', lottery: must().getDraftLottery() }
    case 'revealLottery': {
      const c = must()
      c.revealLottery()
      return { id: req.id, type: 'draftLottery', lottery: c.getDraftLottery() }
    }
    case 'getCombine':
      return { id: req.id, type: 'combine', combine: must().getCombine() }
    case 'combineInterview': {
      const c = must()
      const res = c.combineInterview(req.playerId)
      if (!res.ok) throw new Error(res.message ?? 'That interview could not be held.')
      return { id: req.id, type: 'combine', combine: c.getCombine() }
    }
    case 'getLastBoxScore':
      return { id: req.id, type: 'boxScore', boxScore: must().getLastBoxScore() }
    case 'getMatchDayPreview':
      return { id: req.id, type: 'matchDayPreview', preview: must().getMatchDayPreview() }
    case 'getPostgameReceipt':
      return { id: req.id, type: 'postgameReceipt', receipt: must().getPostgameReceipt() }
    case 'getBroadcastContext':
      return { id: req.id, type: 'broadcastContext', context: must().getBroadcastContext() }

    /* ── mutations ── */
    case 'setLines':
      must().setLines(req.lines)
      return { id: req.id, type: 'ok' }
    case 'setTactics':
      must().setTactics(req.tactics)
      return { id: req.id, type: 'ok' }
    case 'saveLineSetup': {
      const r = must().saveLineSetup(req.name)
      return r.ok ? { id: req.id, type: 'tactics', tactics: must().getTactics() } : { id: req.id, type: 'error', message: 'Could not save the setup.' }
    }
    case 'applyLineSetup': {
      const r = must().applyLineSetup(req.name)
      return r.ok ? { id: req.id, type: 'tactics', tactics: must().getTactics() } : { id: req.id, type: 'error', message: 'That setup is no longer available.' }
    }
    case 'deleteLineSetup':
      must().deleteLineSetup(req.name)
      return { id: req.id, type: 'tactics', tactics: must().getTactics() }
    case 'setMatchEngine':
      // retired (W2): the user's games always play on the agent engine
      return { id: req.id, type: 'ok' }
    case 'setLineManagementMode':
      must().setLineManagementMode(req.mode)
      return { id: req.id, type: 'tactics', tactics: must().getTactics() }
    case 'markNewsRead':
      must().markNewsRead(req.ids)
      return { id: req.id, type: 'ok' }
    case 'remindNews':
      must().remindNews(req.id, req.days)
      return { id: req.id, type: 'ok' }
    case 'getTeamLegends':
      return { id: req.id, type: 'teamLegends', legends: must().getTeamLegends(req.teamId) }
    case 'getWrapped': {
      const c = must()
      return { id: req.id, type: 'wrapped', wrapped: req.year === undefined ? c.getWrappedPending() : c.getWrappedYear(req.year) }
    }
    case 'getYearbook':
      return { id: req.id, type: 'yearbook', yearbook: must().getWrappedYearbook() }
    case 'markWrappedSeen':
      must().markWrappedSeen(req.year)
      return { id: req.id, type: 'ok' }
    case 'getCupNight':
      return { id: req.id, type: 'cupNight', night: must().getCupNight() }
    case 'markCupNightSeen':
      must().markCupNightSeen()
      return { id: req.id, type: 'ok' }
    case 'getOffice':
      return { id: req.id, type: 'office', office: must().getOfficeView() }
    case 'markOfficeSeen': {
      const c = must()
      c.markOfficeSeen(req.itemIds)
      return { id: req.id, type: 'office', office: c.getOfficeView() }
    }
    case 'getAchievements':
      return { id: req.id, type: 'achievements', achievements: must().getAchievementsView() }
    case 'markAchievementsSeen': {
      const c = must()
      c.markAchievementsSeen(req.ids)
      return { id: req.id, type: 'achievements', achievements: c.getAchievementsView() }
    }
    case 'getCards':
      return { id: req.id, type: 'cards', cards: must().getCardsView() }
    case 'getCardReport':
      return { id: req.id, type: 'cardReport', report: must().getCardReport() }
    case 'openCardPack': {
      const c = must()
      const r = c.openCardPack(req.packId)
      if (!r) throw new Error('That pack has already been opened.')
      return { id: req.id, type: 'cardPack', pack: r.pack, opened: r.opened, cards: c.getCardsView() }
    }
    case 'markCardsSeen': {
      const c = must()
      c.markCardsSeen(req.cardIds)
      return { id: req.id, type: 'cards', cards: c.getCardsView() }
    }
    case 'swapCardGoal': {
      const c = must()
      c.swapCardGoal(req.slot)
      return { id:req.id,type:'cards',cards:c.getCardsView() }
    }
    case 'chaseCardSet': {
      const c = must()
      c.chaseCardSet(req.setId)
      return { id: req.id, type: 'cards', cards: c.getCardsView() }
    }
    case 'setCardShowcase': {
      const c = must()
      c.setCardShowcase(req.cardIds)
      return { id: req.id, type: 'cards', cards: c.getCardsView() }
    }
    case 'getTeamDynamics':
      return { id: req.id, type: 'teamDynamics', dynamics: must().getTeamDynamics(req.teamId) }
    case 'getDevCamp':
      return { id: req.id, type: 'devCamp', devCamp: must().getDevCamp() }
    case 'getDevCampInvites':
      return { id: req.id, type: 'devCampInvites', invites: must().getDevCampInvites() }
    case 'toggleDevCampInvite': {
      const r = must().toggleDevCampInvite(req.playerId)
      return { id: req.id, type: 'devCampInviteResult', ok: r.ok, invited: r.invited, ...(r.message !== undefined ? { message: r.message } : {}), invites: must().getDevCampInvites() }
    }
    case 'getCampInvites':
      return { id: req.id, type: 'campInvites', invites: must().getCampInvites() }
    case 'toggleCampInvite': {
      const r = must().toggleCampInvite(req.playerId)
      return { id: req.id, type: 'campInviteResult', ok: r.ok, invited: r.invited, ...(r.message !== undefined ? { message: r.message } : {}), invites: must().getCampInvites() }
    }
    case 'submitDevCamp': {
      const res = must().submitDevCamp(req.standoutId)
      if (!res.ok) throw new Error(res.message ?? 'Could not resolve development camp.')
      return { id: req.id, type: 'devCamp', devCamp: null }
    }
    case 'setDevCampChoice': {
      const r = must().setDevCampChoice(req.playerId, req.choice)
      if (!r.ok) throw new Error(r.message ?? 'That call is not available.')
      return { id: req.id, type: 'devCamp', devCamp: must().getDevCamp() }
    }
    case 'setDevCampFocus': {
      const r = must().setDevCampFocus(req.playerId, req.focus as Parameters<ReturnType<typeof must>['setDevCampFocus']>[1])
      if (!r.ok) throw new Error(r.message ?? 'Could not set the programme.')
      return { id: req.id, type: 'devCamp', devCamp: must().getDevCamp() }
    }
    case 'skipDevCamp':
      must().autoResolveDevCamp()
      return { id: req.id, type: 'devCamp', devCamp: null }
    case 'getTrainingCamp':
      return { id: req.id, type: 'trainingCamp', camp: must().getTrainingCamp() }
    case 'submitTrainingCamp': {
      const res = must().submitTrainingCamp(req.placements)
      return { id: req.id, type: 'trainingCamp', camp: null, notes: res.notes }
    }
    case 'setCampLook': {
      const res = must().setCampLook(req.playerIds)
      if (!res.ok) throw new Error(res.message ?? 'Could not set the look.')
      return { id: req.id, type: 'trainingCamp', camp: must().getTrainingCamp() }
    }
    case 'getOffseasonNeeds':
      return { id: req.id, type: 'offseasonNeeds', needs: must().getOffseasonNeeds() }
    case 'delegateTrainingCamp': {
      const res = must().delegateTrainingCamp()
      return { id: req.id, type: 'trainingCamp', camp: null, notes: res.notes }
    }
    case 'getFeed':
      return { id: req.id, type: 'feed', feed: must().getFeed() }
    case 'toggleFollowAuthor': {
      must().toggleFollowAuthor(req.authorId)
      return { id: req.id, type: 'feed', feed: must().getFeed() }
    }
    case 'toggleSaveFeedPost': {
      must().toggleSaveFeedPost(req.postId)
      return { id: req.id, type: 'feed', feed: must().getFeed() }
    }
    case 'getNegotiation':
      return { id: req.id, type: 'negotiation', negotiation: must().getNegotiation(req.playerId) }
    case 'startNegotiation':
      return { id: req.id, type: 'negotiation', negotiation: must().startNegotiation(req.playerId) }
    case 'submitNegotiationOffer': {
      const res = must().submitNegotiationOffer(req.playerId, req.offer)
      return { id: req.id, type: 'negotiation', negotiation: res.view, signed: res.signed, message: res.message }
    }
    case 'readNegotiationOffer':
      return { id: req.id, type: 'negotiationOfferRead', read: must().readNegotiationOffer(req.playerId, req.offer) }
    case 'delegateNegotiation': {
      const res = must().delegateNegotiation(req.playerId)
      return { id: req.id, type: 'negotiation', negotiation: res.view, signed: res.signed, message: res.message }
    }
    case 'setProspectLeftUnsigned': {
      const res = must().setProspectLeftUnsigned(req.playerId, req.left)
      return { id: req.id, type: 'ok', note: res.message }
    }
    case 'setNegotiationRole': {
      const res = must().setNegotiationRole(req.playerId, req.pitch)
      return { id: req.id, type: 'negotiation', negotiation: res.view, signed: false, message: res.message }
    }
    case 'setNegotiationHelp': {
      const res = must().setNegotiationHelp(req.playerId, req.on)
      return { id: req.id, type: 'negotiation', negotiation: res.view, signed: false, message: res.message }
    }
    case 'askStance': {
      const res = must().askStance(req.playerId)
      return res.ok ? { id: req.id, type: 'ok', note: res.message } : { id: req.id, type: 'error', message: res.message }
    }
    case 'getFaHub':
      return { id: req.id, type: 'faHub', faHub: must().getFaHub() }
    case 'askFaAgent':
      return { id: req.id, type: 'agentRead', text: must().askFaAgent(req.playerId).text }
    case 'submitFaOffer': {
      const r = must().submitFaOffer(req.playerId, req.salary, req.years)
      return { id: req.id, type: 'faOfferResult', ok: r.ok, message: r.message, faHub: must().getFaHub() }
    }
    case 'withdrawFaOffer': {
      const r = must().withdrawFaOffer(req.playerId)
      return { id: req.id, type: 'faOfferResult', ok: r.ok, message: r.message, faHub: must().getFaHub() }
    }
    case 'getRfaBoard':
      return { id: req.id, type: 'rfaBoard', board: must().getRfaBoard() }
    case 'submitOfferSheet': {
      const r = must().submitOfferSheet(req.playerId, req.salary, req.years)
      return { id: req.id, type: 'offerSheetResult', ok: r.ok, matched: r.matched, pending: r.pending, message: r.message, board: must().getRfaBoard() }
    }
    case 'setLineRole': {
      const r = must().setLineRole(req.playerId, req.role, req.duty)
      if (!r.ok) return { id: req.id, type: 'error', message: r.message ?? 'Could not set that role.' }
      return { id: req.id, type: 'lineRole', result: r.result ?? 'applied', ...(r.message ? { message: r.message } : {}), player: must().getPlayer(req.playerId) }
    }
    case 'setSquadStatus': {
      const r = must().setSquadStatus(req.playerId, req.status)
      if (!r.ok) return { id: req.id, type: 'error', message: r.message ?? 'Could not set that role.' }
      return { id: req.id, type: 'player', player: must().getPlayer(req.playerId) }
    }
    case 'getRoleBoard':
      return { id: req.id, type: 'roleBoard', roleBoard: must().getRoleBoard() }
    case 'getProspectSystem':
      return { id: req.id, type: 'prospectSystem', prospectSystem: must().getProspectSystem() }
    case 'callProspect': {
      const r = must().callProspect(req.playerId)
      if (!r.ok) return { id: req.id, type: 'error', message: r.message ?? '' }
      return { id: req.id, type: 'phoneThread', thread: must().getPhoneThread(r.threadId!) }
    }
    case 'adviseProspect': {
      const r = must().adviseProspect(req.playerId, req.teamId)
      if (!r.ok) return { id: req.id, type: 'error', message: r.reason }
      return { id: req.id, type: 'ok', note: r.note }
    }
    case 'moveProspect': {
      const r = must().moveProspect(req.playerId, req.to)
      if (!r.ok) return { id: req.id, type: 'error', message: r.reason }
      return { id: req.id, type: 'ok', note: r.note }
    }
    case 'getRosterPlan':
      return { id: req.id, type: 'rosterPlan', rosterPlan: must().getRosterPlan() }
    case 'setRosterPlan':
      return { id: req.id, type: 'rosterPlan', rosterPlan: must().setRosterPlan(req.change) }
    case 'autoAssignSquadRoles': {
      const r = must().autoAssignSquadRoles(req.overwrite ?? false)
      return { id: req.id, type: 'roleBoard', roleBoard: must().getRoleBoard(), assigned: r.assigned }
    }
    case 'confirmSquadRoles': {
      const r = must().confirmSquadRoles(req.fillUnset ?? false)
      return { id: req.id, type: 'roleBoard', roleBoard: must().getRoleBoard(), assigned: r.assigned }
    }
    case 'setTradeStatus': {
      must().setTradeStatus(req.playerId, req.status)
      return { id: req.id, type: 'player', player: must().getPlayer(req.playerId) }
    }
    case 'getLeadership':
      return { id: req.id, type: 'leadership', leadership: must().getLeadership() }
    case 'getMediaCircuit':
      return { id: req.id, type: 'mediaCircuit', mediaCircuit: must().getMediaCircuit() }
    case 'setCaptain': {
      const r = must().setCaptain(req.playerId)
      return { id: req.id, type: 'leadership', leadership: must().getLeadership(), ok: r.ok, ...(r.message !== undefined ? { message: r.message } : {}) }
    }
    case 'nameCaptainByCoach': {
      const r = must().nameCaptainByCoach()
      const msg = r.ok ? `${r.name} takes the C — the coach's call.` : r.message
      return {
        id: req.id, type: 'leadership', leadership: must().getLeadership(), ok: r.ok,
        ...(msg !== undefined ? { message: msg } : {}),
      }
    }
    case 'toggleAlternate': {
      const r = must().toggleAlternate(req.playerId)
      return { id: req.id, type: 'leadership', leadership: must().getLeadership(), ok: r.ok, ...(r.message !== undefined ? { message: r.message } : {}) }
    }
    case 'setJerseyNumber': {
      const r = must().setJerseyNumber(req.playerId, req.number)
      return { id: req.id, type: 'leadership', leadership: must().getLeadership(), ok: r.ok, ...(r.message !== undefined ? { message: r.message } : {}) }
    }
    case 'askClubApproachNtc': {
      const r = must().askClubApproachNtc(req.playerId)
      return { id: req.id, type: 'ntcNegotiation', player: must().getPlayer(req.playerId), ok: r.ok, message: r.message, verdict: r.verdict }
    }
    case 'askAgentWaiveNtc': {
      const r = must().askAgentWaiveNtc(req.playerId)
      return { id: req.id, type: 'ntcNegotiation', player: must().getPlayer(req.playerId), ok: r.ok, message: r.message, verdict: r.verdict }
    }
    case 'askPlayerTradeList': {
      const r = must().askPlayerTradeList(req.playerId)
      return { id: req.id, type: 'ntcNegotiation', player: must().getPlayer(req.playerId), ok: r.ok, message: r.message, teams: r.teams }
    }
    case 'toggleFaShortlist': {
      must().toggleFaShortlist(req.playerId)
      return { id: req.id, type: 'faHub', faHub: must().getFaHub() }
    }
    case 'getMedical':
      return { id: req.id, type: 'medical', medical: must().getMedical() }
    case 'restPlayer': {
      const r = must().restPlayer(req.playerId)
      return { id: req.id, type: 'medical', medical: must().getMedical(), ok: r.ok, ...(r.message !== undefined ? { message: r.message } : {}) }
    }
    case 'placeOnLtir': {
      const r = must().placeOnLtir(req.playerId)
      return { id: req.id, type: 'medical', medical: must().getMedical(), ok: r.ok, ...(r.message !== undefined ? { message: r.message } : {}) }
    }
    case 'activateFromLtir': {
      const r = must().activateFromLtir(req.playerId)
      return { id: req.id, type: 'medical', medical: must().getMedical(), ok: r.ok, ...(r.message !== undefined ? { message: r.message } : {}) }
    }
    case 'getDevelopment':
      return { id: req.id, type: 'development', development: must().getDevelopment() }
    case 'getSquadPlanner':
      return { id: req.id, type: 'squadPlanner', squadPlanner: must().getSquadPlanner() }
    case 'getLeagueComparison':
      return { id: req.id, type: 'leagueComparison', comparison: must().getLeagueComparison() }
    case 'getPlayoffOdds':
      return { id: req.id, type: 'playoffOdds', odds: must().getPlayoffOdds() }
    case 'getStaffMeetingSummary':
      return { id: req.id, type: 'staffMeetingSummary', summary: must().getStaffMeetingSummary() }
    case 'getStaffMeeting':
      return { id: req.id, type: 'staffMeeting', staffMeeting: must().getStaffMeeting() }
    case 'submitStaffMeeting': {
      const res = must().submitStaffMeeting(req.choices)
      return { id: req.id, type: 'staffMeetingResult', applied: res.applied, summary: res.summary }
    }
    case 'delegateStaffMeeting': {
      const res = must().delegateStaffMeeting()
      return { id: req.id, type: 'staffMeetingResult', applied: res.applied, summary: res.summary }
    }
    case 'answerStaffQuestion':
      must().answerStaffQuestion(req.proposalId, req.optionId)
      return { id: req.id, type: 'staffMeeting', staffMeeting: must().getStaffMeeting() }
    case 'pressStaff':
      must().pressStaff(req.proposalId, req.speakerId)
      return { id: req.id, type: 'staffMeeting', staffMeeting: must().getStaffMeeting() }
    case 'setStaffMeetingMode':
      must().setStaffMeetingMode(req.mode)
      return { id: req.id, type: 'dashboard', dashboard: must().getDashboard() }
    case 'setWeekLoad': {
      const r = must().setWeekLoad(req.load)
      if (!r.ok) throw new Error(r.message ?? 'The week is already planned.')
      return { id: req.id, type: 'dashboard', dashboard: must().getDashboard() }
    }
    case 'getScoutMeeting':
      return { id: req.id, type: 'scoutMeeting', scoutMeeting: must().getScoutMeeting() }
    case 'submitScoutMeeting': {
      const res = must().submitScoutMeeting(req.choices)
      return { id: req.id, type: 'scoutMeetingResult', applied: res.applied, summary: res.summary }
    }
    case 'getPreDraftMeeting':
      return { id: req.id, type: 'preDraftMeeting', preDraftMeeting: must().getPreDraftMeeting() }
    case 'submitPreDraftMeeting': {
      const res = must().submitPreDraftMeeting(req.choices)
      return { id: req.id, type: 'preDraftMeetingResult', applied: res.applied, summary: res.summary }
    }
    case 'delegatePreDraftMeeting': {
      const res = must().delegatePreDraftMeeting()
      return { id: req.id, type: 'preDraftMeetingResult', applied: res.applied, summary: res.summary }
    }
    case 'delegateScoutMeeting': {
      const res = must().delegateScoutMeeting()
      return { id: req.id, type: 'scoutMeetingResult', applied: res.applied, summary: res.summary }
    }
    case 'getCoachMarket':
      return { id: req.id, type: 'coachMarket', market: must().getCoachMarket() }
    case 'fireCoach': {
      const r = must().fireCoach()
      return { id: req.id, type: 'coachHireResult', ok: r.ok, message: r.message }
    }
    case 'getDelegation':
      return { id: req.id, type: 'delegation', delegation: must().getDelegation() }
    case 'getStaffDeals':
      return { id: req.id, type: 'staffDeals', deals: must().getStaffDeals() }
    case 'offerStaffDeal': {
      const r = must().offerStaffDeal(req.staffId, req.salary, req.years)
      return { id: req.id, type: 'staffDeals', deals: must().getStaffDeals(), ok: r.ok, message: r.message }
    }
    case 'letStaffGo': {
      const r = must().letStaffGo(req.staffId)
      return { id: req.id, type: 'staffDeals', deals: must().getStaffDeals(), ok: r.ok, message: r.message }
    }
    case 'hireStaff': {
      const r = must().hireStaff(req.role, req.candidateId, req.replacesId)
      return { id: req.id, type: 'staffDeals', deals: must().getStaffDeals(), ok: r.ok, message: r.message }
    }
    case 'agmStaffDeals': {
      const r = must().agmDoStaffDeals(req.staffId)
      return { id: req.id, type: 'staffDeals', deals: must().getStaffDeals(), ok: r.ok, message: r.message }
    }
    case 'setStaffDealsMode': {
      const r = must().setStaffDealsMode(req.mode)
      return { id: req.id, type: 'staffDeals', deals: must().getStaffDeals(), ok: r.ok, message: r.message }
    }
    case 'closeStaffDesk': {
      const r = must().closeStaffDesk(req.role)
      return { id: req.id, type: 'staffDeals', deals: must().getStaffDeals(), ok: r.ok, message: r.message }
    }
    case 'hireCoach': {
      const r = must().hireCoach(req.coachId)
      return { id: req.id, type: 'coachHireResult', ok: r.ok, message: r.message }
    }
    case 'getStaffMarket':
      return { id: req.id, type: 'staffMarket', market: must().getStaffMarket() }
    case 'offerStaffJob': {
      const r = must().offerStaffJob(req.candidateId, req.salary, req.years, req.replacesId)
      return { id: req.id, type: 'staffMarket', market: must().getStaffMarket(), ok: r.ok, signed: r.signed, message: r.message }
    }
    case 'starStaffMan': {
      const r = must().starStaffMan(req.candidateId)
      return { id: req.id, type: 'staffMarket', market: must().getStaffMarket(), ok: r.ok, message: r.message }
    }
    case 'getRetireeMarket':
      return { id: req.id, type: 'retireeMarket', market: must().getRetireeMarket() }
    case 'callOldPlayer': {
      const r = must().callOldPlayer(req.playerId)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'phoneThread', thread: must().getPhoneThread(r.threadId!) }
    }
    case 'hireRetiree': {
      const r = req.role === 'adviser' ? must().hireAdviser(req.playerId) : must().hireRetiree(req.playerId, req.role)
      return { id: req.id, type: 'coachHireResult', ok: r.ok, message: r.message }
    }
    case 'adviserJob': {
      const r = must().giveAdviserJob(req.kind, req.playerId)
      return { id: req.id, type: 'coachHireResult', ok: r.ok, message: r.message }
    }
    case 'adviserStay': {
      const r = must().askAdviserToStay()
      return { id: req.id, type: 'coachHireResult', ok: r.ok, message: r.message }
    }
    case 'adviserLetGo': {
      const r = must().letAdviserGo()
      return { id: req.id, type: 'coachHireResult', ok: r.ok, message: r.message }
    }
    case 'getLeagueStatTable':
      return { id: req.id, type: 'leagueStatTable', table: must().getLeagueStatTable(req.teamId) }
    case 'suggestToCoach': {
      const res = must().suggestToCoach(req.direction)
      return { id: req.id, type: 'coachResponse', accepted: res.accepted, response: res.response }
    }
    case 'getAgenda':
      return { id: req.id, type: 'agenda', items: must().getAgenda() }
    case 'markForMeeting': {
      const res = must().markForMeeting(req.playerId, req.topic)
      if (!res.ok) throw new Error(res.message ?? 'Could not mark for meeting.')
      return { id: req.id, type: 'ok' }
    }
    case 'discussAgendaItem': {
      const res = must().discussAgendaItem(req.itemId)
      if (!res.ok || !res.result) throw new Error(res.message ?? 'Could not discuss item.')
      return { id: req.id, type: 'discussion', result: res.result }
    }
    case 'haveWord': {
      const res = must().haveWord(req.playerId)
      const conversation = res.ok ? must().getInbox().interactions?.find((i) => i.id === res.interactionId) : undefined
      if (!conversation) throw new Error(res.message ?? 'He could not make it.')
      return { id: req.id, type: 'conversation', conversation }
    }
    case 'respondToInteraction': {
      const res = must().respondToInteraction(req.interactionId, req.optionId)
      if (!res.ok) throw new Error(res.message ?? 'Could not respond.')
      return {
        id: req.id,
        type: 'ok',
        ...(res.message ? { note: res.message } : {}),
        ...(res.reaction ? { reaction: res.reaction } : {}),
      }
    }
    case 'requestInterview': {
      const res = must().requestInterview(req.playerId)
      if (!res.ok) throw new Error(res.message ?? 'Could not schedule interview.')
      return { id: req.id, type: 'ok' }
    }
    case 'requestCoachReport': {
      const res = must().requestCoachReports(req.playerId)
      if (!res.ok) throw new Error(res.message ?? 'Could not request coach reports.')
      return { id: req.id, type: 'ok' }
    }
    case 'proposeTrade':
      return { id: req.id, type: 'tradeEvaluation', evaluation: must().proposeTrade(req.proposal) }
    case 'assessTrade':
      return { id: req.id, type: 'tradeAssessment', assessment: must().assessTrade(req.proposal) }
    case 'evaluateTradeDraft':
      return { id: req.id, type: 'tradeDraft', draft: must().evaluateTradeDraft(req.proposal) }
    case 'gaugeTradeInterest':
      return { id: req.id, type: 'tradeInterestRead', read: must().gaugeTradeInterest(req.proposal) }
    case 'askAboutPlayer':
      return { id: req.id, type: 'tradeTexts', thread: must().askAboutPlayer(req.playerId) }
    case 'shopAround':
      return { id: req.id, type: 'tradeTexts', thread: must().shopAround(req.playerId) }
    case 'getTradeTexts':
      return { id: req.id, type: 'tradeTexts', thread: must().getTradeTexts(req.teamId) }
    case 'getPhone':
      return { id: req.id, type: 'phone', phone: must().getPhone() }
    case 'getPhoneThread':
      return { id: req.id, type: 'phoneThread', thread: must().getPhoneThread(req.threadId) }
    case 'getPhoneBook':
      return { id: req.id, type: 'phoneBook', book: must().getPhoneBook() }
    case 'phoneAnswer':
      return { id: req.id, type: 'phoneThread', thread: must().phoneAnswer(req.talkId, req.optionId) }
    case 'phoneStart':
      return { id: req.id, type: 'phoneThread', thread: must().phoneStart(req.threadId, req.story) }
    case 'phoneCall':
      return { id: req.id, type: 'phoneThread', thread: must().phoneCall(req.talkId, req.act) }
    case 'phoneRead': {
      must().phoneRead(req.threadId)
      return { id: req.id, type: 'phone', phone: must().getPhone() }
    }
    case 'setPhoneRules':
      return { id: req.id, type: 'phone', phone: must().setPhoneRules(req.reach, req.agmTakesCalls) }
    case 'phoneRemind':
      return { id: req.id, type: 'phoneThread', thread: must().phoneRemind(req.threadId, req.days) }
    case 'phoneKeep':
      return { id: req.id, type: 'phone', phone: must().phoneKeep(req.act, req.threadId) }
    case 'getLineupRules':
      return { id: req.id, type: 'lineupRules', rules: must().getLineupRules() }
    case 'phoneRule':
      return { id: req.id, type: 'phoneThread', thread: must().phoneRule(req.ask) }
    case 'getCoachWhy':
      return { id: req.id, type: 'coachWhy', why: must().getCoachWhy() }
    case 'phoneWhy':
      return { id: req.id, type: 'phoneThread', thread: must().phoneWhy(req.playerId) }
    case 'coachTry':
      return { id: req.id, type: 'phoneThread', thread: must().coachTry(req.playerId, req.once) }
    case 'undoCoachLines':
      must().undoCoachLines()
      return { id: req.id, type: 'coachWhy', why: must().getCoachWhy() }
    case 'phoneRuleOff':
      return { id: req.id, type: 'phoneThread', thread: must().phoneRuleOff(req.ruleId) }
    case 'shopPlayer': {
      const r = must().shopPlayer(req.playerId)
      return { id: req.id, type: 'shopResult', count: r.count, message: r.message }
    }
    case 'acceptTrade': {
      // The engine reports a dead/illegal offer rather than throwing; the UI
      // still wants it as an error banner, same as a signing that doesn't fit.
      const res = must().acceptTrade(req.offerId)
      if (!res.ok) throw new Error(res.message ?? 'That offer could not be completed.')
      return { id: req.id, type: 'ok' }
    }
    case 'rejectTrade':
      must().rejectTrade(req.offerId)
      return { id: req.id, type: 'ok' }
    case 'declineAllTradeOffers': {
      const r = must().declineAllTradeOffers()
      return { id: req.id, type: 'shopResult', count: r.declined, message: r.message }
    }
    case 'resignPlayer': {
      const res = must().resignPlayer(req.playerId, req.salary, req.years)
      if (!res.signed) throw new Error(res.message)
      return { id: req.id, type: 'ok' }
    }
    case 'releasePlayer':
      must().releasePlayer(req.playerId)
      return { id: req.id, type: 'ok' }
    case 'signFreeAgent': {
      const res = must().signFreeAgent(req.playerId, req.salary, req.years)
      if (!res.signed) throw new Error(res.message)
      return { id: req.id, type: 'ok' }
    }
    case 'matchOfferSheet': {
      const r = must().matchOfferSheet(req.playerId)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'declineOfferSheet': {
      const r = must().declineOfferSheet(req.playerId)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'submitResignOffer': {
      const r = must().submitResignOffer(req.playerId, req.salary, req.years)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'acceptResignCounter': {
      const r = must().acceptResignCounter(req.playerId)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'tenderQualifyingOffer': {
      const r = must().tenderQualifyingOffer(req.playerId)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'declineQualifyingOffer': {
      const r = must().declineQualifyingOffer(req.playerId)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'dismissFarmDepth': {
      const r = must().dismissFarmDepth()
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'getWaiverWire':
      return { id: req.id, type: 'waiverWire', waiverWire: must().getWaiverWire() }
    case 'getLeagueWire':
      return { id: req.id, type: 'leagueWire', leagueWire: must().getLeagueWire() }
    case 'getGMProfile':
      return { id: req.id, type: 'gmProfile', gmProfile: must().getGMProfile() }
    case 'getGMJobMarket':
      return { id: req.id, type: 'gmJobMarket', gmJobMarket: must().getGMJobMarket() }
    case 'getGMRelationships':
      return { id: req.id, type: 'gmRelationships', gmRelationships: must().getGMRelationships() }
    case 'getGMLegacy':
      return { id: req.id, type: 'gmLegacy', gmLegacy: must().getGMLegacy() }
    case 'setMentorEnabled':
      must().setMentorEnabled(req.on)
      return dashboard(req.id)
    case 'dismissMentorTip':
      must().dismissMentorTip(req.tipId)
      return dashboard(req.id)
    case 'getStorylines':
      return { id: req.id, type: 'storylines', storylines: must().getStorylines() }
    case 'getMentorships':
      return { id: req.id, type: 'mentorships', mentorships: must().getMentorships() }
    case 'assignMentor': {
      const r = must().assignMentor(req.menteeId, req.mentorId)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'clearMentor': {
      const r = must().clearMentor(req.menteeId)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'getClubDirection':
      return { id: req.id, type: 'clubDirection', clubDirection: must().getClubDirection() }
    case 'setClubDirection': {
      const r = must().setClubDirection(req.direction)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'getFanbase':
      return { id: req.id, type: 'fanbase', fanbase: must().getFanbase() }
    case 'getSponsors':
      return { id: req.id, type: 'sponsors', sponsors: must().getSponsors() }
    case 'acceptGMJob': {
      const r = must().acceptGMJob(req.teamId, req.terms)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'getGMInterview':
      return { id: req.id, type: 'gmInterview', gmInterview: must().getGMInterview(req.teamId) }
    case 'interviewGMJob': {
      const r = must().interviewGMJob(req.teamId, req.answers)
      if (!r.ok) return { id: req.id, type: 'error', message: r.message }
      return { id: req.id, type: 'gmInterview', gmInterview: must().getGMInterview(req.teamId) }
    }
    case 'answerGMExtension': {
      const r = must().answerGMExtension(req.action, req.ask)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'resignGM': {
      const r = must().resignGM()
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'retireGM': {
      const r = must().retireGM()
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'setWjRelease': {
      const r = must().setWjRelease(req.playerId, req.decision)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'setBoardCanFire': {
      const r = must().setBoardCanFire(req.on)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'leaveIronman':
      must().setIronman(null)
      return { id: req.id, type: 'ok' }
    case 'getOwnerRequest':
      return { id: req.id, type: 'ownerRequest', ownerRequest: must().getOwnerRequest() }
    case 'respondOwnerRequest': {
      const r = must().respondToOwnerRequest(req.accept)
      if (!r.ok) throw new Error(r.message)
      return { id: req.id, type: 'ok', note: r.message }
    }
    case 'claimWaiver': {
      const r = must().claimWaiver(req.playerId)
      if (!r.ok) throw new Error(r.reason)
      return { id: req.id, type: 'ok', note: r.note }
    }
    case 'draftPlayer':
      must().draftPlayer(req.playerId)
      return { id: req.id, type: 'ok' }
    case 'simNextPick':
      must().simNextPick()
      return { id: req.id, type: 'ok' }
    case 'advanceDraft':
      must().advanceDraft()
      return { id: req.id, type: 'ok' }
    case 'autoDraft':
      must().autoDraft()
      return { id: req.id, type: 'ok' }
    case 'advanceOffseason':
      must().advanceOffseason()
      return { id: req.id, type: 'ok' }

    /* ── persistence ── */
    case 'exportSave': {
      // Wall-clock is allowed here: it only ever lands in save metadata.
      const snapshot = must().exportSnapshot(req.saveName, new Date().toISOString())
      return { id: req.id, type: 'save', snapshot }
    }
    case 'importSave': {
      const snap = validateSnapshot(req.snapshot)
      career = Career.fromSnapshot(snap)
      pendingData = career.data
      pendingSeed = career.seed
      pendingMod = null
      return dashboard(req.id)
    }

    /* ── scouting ── */
    case 'getScouting':
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    case 'getScoutProfile':
      return { id: req.id, type: 'scoutProfile', scoutProfile: must().getScoutProfile(req.scoutId) }
    case 'assignScout':
      must().assignScoutTarget(req.scoutId, req.target, req.focus, req.positionFilter, req.minPotentialStars)
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    case 'getBoxScoreFor':
      return { id: req.id, type: 'boxScore', boxScore: must().getBoxScoreFor(req.gameId) }
    case 'getHighlightClip':
      return { id: req.id, type: 'highlightClip', clip: must().getHighlightClip(req.momentId) }
    case 'acceptArbitration': {
      const res = must().acceptArbitration(req.playerId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message }
      return { id: req.id, type: 'ok', note: res.message }
    }
    case 'settleArbitration': {
      const res = must().settleArbitration(req.playerId, req.years)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message }
      return { id: req.id, type: 'ok', note: res.message }
    }
    case 'electArbitration': {
      const res = must().electArbitration(req.playerId, req.years)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message }
      return { id: req.id, type: 'ok', note: res.message }
    }
    case 'walkArbitration': {
      const res = must().walkAwayArbitration(req.playerId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message }
      return { id: req.id, type: 'ok', note: res.message }
    }
    case 'buyoutPlayer': {
      const res = must().buyoutContract(req.playerId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message }
      return { id: req.id, type: 'ok', note: res.message }
    }
    case 'searchAll':
      return { id: req.id, type: 'searchResults', results: must().searchAll(req.query) }
    case 'getNameIndex':
      return { id: req.id, type: 'nameIndex', entries: must().getNameIndex() }
    case 'getWarRoom':
      return { id: req.id, type: 'warRoom', warRoom: must().getWarRoom() }
    case 'getDeadlineDay':
      return { id: req.id, type: 'deadlineDay', deadlineDay: must().getDeadlineDay() }
    case 'deadlineAdvance': {
      const c = must()
      c.advanceDeadlineClock(req.to, { stopForRoom: true, ...(req.delegate ? { delegate: true } : {}) })
      return { id: req.id, type: 'deadlineDay', deadlineDay: c.getDeadlineDay() }
    }
    case 'deadlineAnswer': {
      const c = must()
      c.answerDeadlineQuestion(req.questionId, req.choice)
      return { id: req.id, type: 'deadlineDay', deadlineDay: c.getDeadlineDay() }
    }
    case 'deadlineWatch': {
      const c = must()
      c.setDeadlineWatch(req.playerId, req.on)
      return { id: req.id, type: 'deadlineDay', deadlineDay: c.getDeadlineDay() }
    }
    case 'getSeasonReview':
      return { id: req.id, type: 'boardMeeting', scene: must().getSeasonReview() }
    case 'submitSeasonReview': {
      const res = must().submitSeasonReview(req.choice)
      return { id: req.id, type: 'boardMeetingResult', ok: res.ok, lines: res.lines, summary: res.summary }
    }
    case 'getBoardMeeting':
      return { id: req.id, type: 'boardMeeting', scene: must().getBoardMeeting() }
    case 'submitBoardMeeting': {
      const res = must().submitBoardMeeting(req.choices)
      return { id: req.id, type: 'boardMeetingResult', ok: res.ok, lines: res.lines, summary: res.summary }
    }
    case 'autoAssignScouts':
      must().autoAssignScouts()
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    case 'hireScout': {
      const res = must().hireScoutFromMarket(req.candidateId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not hire scout' }
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    }
    case 'bookScoutTrip': {
      const res = must().bookScoutTrip(req.scoutId, req.event, req.competitionId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not book the trip' }
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    }
    case 'goSeeProspect': {
      const res = must().goSeeProspect(req.playerId, req.on)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not do that' }
      return { id: req.id, type: 'ok', ...(res.message ? { note: res.message } : {}) }
    }
    case 'backProspect': {
      const res = must().backProspect(req.playerId, req.on)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not do that' }
      return { id: req.id, type: 'ok', ...(res.message ? { note: res.message } : {}) }
    }
    case 'setBoardLean': {
      const res = must().setBoardLean(req.scoutId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not change the board' }
      return { id: req.id, type: 'draftRankings', draftRankings: must().getDraftRankings() }
    }
    case 'cancelScoutTrip': {
      const res = must().cancelScoutTrip(req.scoutId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not cancel the trip' }
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    }
    case 'fireScout': {
      const res = must().fireScoutFromStaff(req.scoutId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not release scout' }
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    }
    case 'shortlistProspect':
      must().shortlistProspect(req.playerId)
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    case 'unshortlistProspect':
      must().unshortlistProspect(req.playerId)
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    case 'dismissProspect':
      must().dismissProspect(req.playerId)
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    case 'rescoutProspect': {
      const res = must().rescoutProspect(req.playerId)
      if (!res.ok) return { id: req.id, type: 'error', message: 'No scout available to send.' }
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    }
    case 'toggleWatchPlayer': {
      const res = must().toggleWatchPlayer(req.playerId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not update your watch list.' }
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    }
    case 'setWatchNote': {
      const res = must().setWatchNote(req.playerId, req.note)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not save that note.' }
      return { id: req.id, type: 'scouting', scouting: must().getScouting() }
    }
    case 'searchPlayers':
      return { id: req.id, type: 'playerSearch', playerSearch: must().searchPlayers(req.query) }
    case 'getWatching':
      return { id: req.id, type: 'watching', watching: must().getWatching() }
    case 'toggleWatching': {
      const res = must().toggleWatching(req.playerId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not update your list.' }
      return { id: req.id, type: 'watching', watching: must().getWatching(), onList: res.watching, ...(res.message ? { message: res.message } : {}) }
    }
    case 'removeWatching':
      must().removeFromWatching(req.playerIds)
      return { id: req.id, type: 'watching', watching: must().getWatching() }
    case 'markWatchingSeen':
      must().markWatchingSeen(req.playerIds)
      return { id: req.id, type: 'watching', watching: must().getWatching() }
    case 'restoreWatching': {
      const res = must().addToWatching(req.playerId)
      if (!res.ok) return { id: req.id, type: 'error', message: res.message ?? 'Could not bring him back.' }
      return { id: req.id, type: 'watching', watching: must().getWatching() }
    }
    case 'setWatchingMail':
      must().setWatchingMail(req.on)
      return { id: req.id, type: 'watching', watching: must().getWatching() }
    case 'getPlayerLists':
      return { id: req.id, type: 'playerLists', playerLists: must().getPlayerLists(req.query) }
    case 'listAct': {
      const res = must().listAct(req.act)
      const said = { ok: res.ok, ...(res.message ? { message: res.message } : {}), ...(res.listId ? { listId: res.listId } : {}) }
      return req.view
        ? { id: req.id, type: 'playerLists', playerLists: must().getPlayerLists(req.view), ...said }
        : { id: req.id, type: 'listActed', ...said }
    }
    case 'getListMenu':
      return { id: req.id, type: 'listMenu', listMenu: must().getListMenu(req.playerId) }
    case 'getListCompare':
      return { id: req.id, type: 'listCompare', listCompare: must().getListCompare(req.playerIds) }
    case 'resolveScoutDigest':
      must().resolveScoutDigest()
      return { id: req.id, type: 'ok' }

    /* ── story layer ── */
    case 'getHistory':
      return { id: req.id, type: 'history', history: must().getHistory() }
    case 'getLockerRoom':
      return { id: req.id, type: 'lockerRoom', lockerRoom: must().getLockerRoom() }
    case 'getTentpoles':
      return { id: req.id, type: 'tentpoles', tentpoles: must().getTentpoles() }

    /* ── press corps ── */
    case 'getPressJob':
      return { id: req.id, type: 'pressJob', pressJob: must().getPressJob() }
    case 'submitPressArticle':
      must().submitPressArticle({
        jobId: req.jobId,
        headline: req.headline,
        body: req.body,
        byline: req.byline,
        model: req.model,
      })
      return { id: req.id, type: 'ok' }
    case 'skipPressJob':
      must().skipPressJob(req.jobId)
      return { id: req.id, type: 'ok' }
    case 'getPresser':
      return { id: req.id, type: 'presser', presser: must().getPressConference() }
    case 'answerPresser':
      must().answerPressConference(req.answer, req.tone, req.optionId)
      return { id: req.id, type: 'ok' }
    case 'getBeat':
      return { id: req.id, type: 'beat', beat: must().getBeat(req.teamId) }

    /* ── EHM plumbing modules (Wave 3) ── */
    case 'getReport':
      return { id: req.id, type: 'report', report: must().getReport() }
    case 'getPractice':
      return { id: req.id, type: 'practice', practice: must().getPractice() }
    case 'setPractice':
      must().setPractice(req.state)
      return { id: req.id, type: 'ok' }
    case 'toggleScratch':
      must().toggleScratchPlayer(req.playerId)
      return { id: req.id, type: 'ok' }
    case 'setPlayerFocusDrill':
      must().setPlayerFocusDrill(req.playerId, req.focus)
      return { id: req.id, type: 'ok' }
    case 'recommendPlayerFocuses': {
      const r = must().recommendPlayerFocuses()
      return { id: req.id, type: 'ok', note: `Set individual focuses for ${r.count} players.` }
    }
    case 'getLeagueLeaders':
      return { id: req.id, type: 'leagueLeaders', leaders: must().getLeagueLeaders(req.topN) }
    case 'getTeamLeaders': {
      const dash = must().getDashboard()
      return { id: req.id, type: 'teamLeaders', leaders: dash.teamLeaders! }
    }
    case 'applyCoachSuggestion':
      must().applyCoachSuggestion(req.suggestedTactics)
      return { id: req.id, type: 'ok' }
    case 'coachSetLines':
      return { id: req.id, type: 'coachLines', lines: must().coachSetLines() }

    /* ── franchise drama + League hub (Wave 4) ── */
    case 'getBoard':
      return { id: req.id, type: 'board', board: must().getBoard() }
    case 'getClubInfo':
      return { id: req.id, type: 'clubInfo', clubInfo: must().getClubInfo(req.teamId) }
    case 'getRivalries':
      return { id: req.id, type: 'rivalries', rivalries: must().getRivalries() }
    case 'getLeagueStats':
      return { id: req.id, type: 'leagueStats', stats: must().getLeagueStats() }
    case 'getTransactions':
      return { id: req.id, type: 'transactions', transactions: must().getTransactions(req.limit) }
    case 'getScoreboard':
      return { id: req.id, type: 'scoreboard', scoreboard: must().getScoreboard(req.day) }

    /* ── AHL farm system ── */
    case 'getAhlStandings':
      return { id: req.id, type: 'ahlStandings', standings: must().getAhlStandingsView() }
    case 'getAhlSquad':
      return { id: req.id, type: 'ahlSquad', squad: must().getAhlSquadView() }
    case 'callUp': {
      const res = must().callUp(req.playerId)
      if (!res.ok) throw new Error(res.reason)
      return { id: req.id, type: 'ok' }
    }
    case 'sendDown': {
      const res = must().sendDown(req.playerId)
      if (!res.ok) throw new Error(res.reason)
      return res.note ? { id: req.id, type: 'ok', note: res.note } : { id: req.id, type: 'ok' }
    }
    case 'getLowerFarm':
      return { id: req.id, type: 'lowerFarm', lowerFarm: must().getLowerFarmView() }
    case 'sendLower':
    case 'recallLower': {
      const res = req.type === 'sendLower' ? must().sendLower(req.playerId) : must().recallLower(req.playerId)
      if (!res.ok) throw new Error(res.reason)
      return { id: req.id, type: 'ok', note: res.note }
    }
    case 'signEmergencyRoster': {
      const res = must().signEmergencyRoster()
      if (!res.ok) throw new Error(res.message)
      return { id: req.id, type: 'emergencyCoverSigned', signed: res.signed, message: res.message }
    }
    case 'answerJulyFirstPrompt':
      must().answerJulyFirstPrompt()
      return { id: req.id, type: 'ok' }
    case 'signEmergencyCover': {
      const res = must().signEmergencyCover()
      if (!res.ok) throw new Error(res.message)
      return { id: req.id, type: 'emergencyCoverSigned', signed: res.signed, message: res.message }
    }
    case 'setCoachRoster': {
      const res = must().applyCoachRoster()
      return { id: req.id, type: 'coachRosterSet', promoted: res.promoted, demoted: res.demoted }
    }
    case 'undoCoachRoster': {
      const res = must().undoCoachRoster()
      return res.ok ? { id: req.id, type: 'ok' } : { id: req.id, type: 'ok', note: 'nothing to undo' }
    }

    /* ── Phase B: player profile view layer ── */
    case 'compareRadar':
      return { id: req.id, type: 'compareRadar', comparison: must().compareRadar(req.playerIdA, req.playerIdB) }

    /* ── Data Hub: xG analytics ── */
    case 'getNumbersHub':
      return { id: req.id, type: 'numbersHub', numbersHub: must().getNumbersHub() }
    case 'requestNumbersReport': {
      const said = must().requestNumbersReport(req.kind, req.ids)
      return { id: req.id, type: 'numbersHub', numbersHub: must().getNumbersHub(), ...said }
    }
    case 'getDataHub':
      return { id: req.id, type: 'dataHub', dataHub: must().getDataHubView() }
    case 'getTeamDataHub':
      return { id: req.id, type: 'teamDataHub', teamDataHub: must().getTeamDataHubView(req.teamId) }

    /* ── Team browser (task #31) ── */
    case 'getLeagueTeams':
      return { id: req.id, type: 'leagueTeams', teams: must().getLeagueTeams() }
    case 'setFacePool':
      facePool = readFacePool(req.index)
      return { id: req.id, type: 'ok', note: String(facePool.length) }
    case 'getFaceClubs':
      return { id: req.id, type: 'faceClubs', clubs: must().getFaceClubs(), ...must().getFaceAges() }
    case 'getTeamSquad':
      return { id: req.id, type: 'squad', squad: must().getSquadFor(req.teamId) }
    case 'getTeamSchedule':
      return { id: req.id, type: 'schedule', schedule: must().getScheduleFor(req.teamId) }
    case 'getTeamPlayerStats':
      return { id: req.id, type: 'teamPlayerStats', stats: must().getTeamPlayerStats(req.teamId) }
    case 'getTeamStaff':
      return { id: req.id, type: 'teamStaff', staff: must().getTeamStaffView(req.teamId) }
  }
}

/** The engine says no with a plain Error; a TypeError, RangeError or the like is the engine breaking. */
function brokenStack(err: unknown): string | undefined {
  return err instanceof Error && err.name !== 'Error' ? err.stack ?? `${err.name}: ${err.message}` : undefined
}

self.onmessage = (ev: MessageEvent<WorkerRequest>): void => answer(ev)
function answer(ev: MessageEvent<WorkerRequest>): void {
  try {
    // (a hat trick is re-created a goal at a time, and whatever else is asked in between is answered first)
    if (ev.data.type === 'getHighlightClip' && career?.warmHighlight(ev.data.momentId)) {
      setTimeout(() => answer(ev), 0)
      return
    }
    const answered = handle(ev.data)
    // (how old everybody with a face is: worth an answer once everybody has one)
    if (ev.data.type === 'getFaceClubs' && facesWaiting) { setTimeout(() => answer(ev), 0); return }
    self.postMessage(answered)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const stack = brokenStack(err)
    self.postMessage({ id: ev.data.id, type: 'error', message, ...(stack ? { stack } : {}) } satisfies WorkerResponse)
  }
}
